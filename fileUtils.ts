import JSZip from "jszip";
import { storagePut } from "./storage";
import { exec } from "child_process";
import { promisify } from "util";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";

const execAsync = promisify(exec);

// ===== SUPPORTED FILE TYPES =====

const SUPPORTED_MIME_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".bmp": "image/bmp",
  ".tiff": "image/tiff",
  ".tif": "image/tiff",
};

const IGNORED_FILES = [
  "__MACOSX",
  ".DS_Store",
  "Thumbs.db",
  "desktop.ini",
];

export function isSupportedFile(fileName: string): boolean {
  const ext = getExtension(fileName);
  return ext in SUPPORTED_MIME_TYPES;
}

export function getMimeType(fileName: string, fallback = "application/octet-stream"): string {
  const ext = getExtension(fileName);
  return SUPPORTED_MIME_TYPES[ext] || fallback;
}

export function isImageMime(mime: string): boolean {
  return mime.startsWith("image/");
}

export function isPdfMime(mime: string): boolean {
  return mime === "application/pdf";
}

function getExtension(fileName: string): string {
  const lastDot = fileName.lastIndexOf(".");
  if (lastDot < 0) return "";
  return fileName.slice(lastDot).toLowerCase();
}

function isIgnoredFile(filePath: string): boolean {
  return IGNORED_FILES.some(ignored => filePath.includes(ignored));
}

// ===== ZIP HANDLING =====

export interface ExtractedFile {
  fileName: string;
  buffer: Buffer;
  contentType: string;
}

/**
 * Extract all supported files from a ZIP archive.
 * Returns an array of files with their buffers and detected MIME types.
 */
export async function extractFilesFromZip(zipBuffer: Buffer): Promise<ExtractedFile[]> {
  const zip = await JSZip.loadAsync(zipBuffer);
  const extractedFiles: ExtractedFile[] = [];

  for (const [relativePath, zipEntry] of Object.entries(zip.files)) {
    // Skip directories and system files
    if (zipEntry.dir) continue;
    if (isIgnoredFile(relativePath)) continue;

    const fileName = relativePath.split("/").pop() || relativePath;
    if (!isSupportedFile(fileName)) continue;

    const buffer = Buffer.from(await zipEntry.async("arraybuffer"));
    const contentType = getMimeType(fileName);

    extractedFiles.push({ fileName, buffer, contentType });
  }

  return extractedFiles;
}

/**
 * Upload a file buffer to S3 and return the URL.
 */
export async function uploadFileToS3(buffer: Buffer, fileName: string, contentType: string): Promise<{ url: string; fileKey: string }> {
  const fileKey = `cvs/direct-${Date.now()}-${Math.random().toString(36).slice(2)}-${fileName}`;
  const { url } = await storagePut(fileKey, buffer, contentType);
  return { url, fileKey };
}

// ===== DOCX TO PDF CONVERSION =====

/**
 * Check if a buffer contains a DOCX file (or DOC).
 */
export function isDocxBuffer(buffer: Buffer, fileName?: string): boolean {
  const lower = (fileName || "").toLowerCase();
  const hasDocxExt = lower.endsWith(".docx") || lower.endsWith(".doc");

  // Check by extension first (most reliable for named files)
  if (hasDocxExt) {
    return true;
  }

  // Check magic bytes: PK header (ZIP-based format = DOCX)
  if (buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4B) {
    // Try to detect DOCX by checking for [Content_Types].xml inside the ZIP
    const headerStr = buffer.toString("utf-8", 0, Math.min(buffer.length, 2000));
    return headerStr.includes("Content_Types") || headerStr.includes("word/");
  }

  // Check magic bytes: OLE2 Compound Document (DOC format)
  if (buffer.length >= 4 && buffer[0] === 0xD0 && buffer[1] === 0xCF && buffer[2] === 0x11 && buffer[3] === 0xE0) {
    return true;
  }

  return false;
}

/**
 * Convert a DOCX/DOC buffer to PDF using LibreOffice headless.
 * Returns the PDF buffer.
 * Falls back to returning the original buffer if conversion fails.
 */
export async function convertDocxToPdf(docxBuffer: Buffer, fileName?: string): Promise<{ buffer: Buffer; contentType: string; fileName: string }> {
  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "docx2pdf-"));
  const inputName = fileName || "document.docx";
  const inputPath = path.join(tmpDir, inputName);
  const baseName = path.basename(inputName, path.extname(inputName));
  const outputPath = path.join(tmpDir, `${baseName}.pdf`);

  try {
    // Write the DOCX buffer to a temp file
    await fs.promises.writeFile(inputPath, docxBuffer);

    // Convert using LibreOffice headless
    try {
      await execAsync(
        `libreoffice --headless --convert-to pdf "${inputPath}" --outdir "${tmpDir}"`,
        { timeout: 60_000 } // 60 second timeout
      );
    } catch (loErr: any) {
      console.warn(`[convertDocxToPdf] LibreOffice command failed for ${inputName}: ${loErr.message}`);
      // Try alternative: soffice command
      try {
        await execAsync(
          `soffice --headless --convert-to pdf "${inputPath}" --outdir "${tmpDir}"`,
          { timeout: 60_000 }
        );
      } catch (soErr: any) {
        console.warn(`[convertDocxToPdf] soffice fallback also failed for ${inputName}: ${soErr.message}`);
      }
    }

    // Check if the PDF was created
    const pdfExists = await fs.promises.access(outputPath).then(() => true).catch(() => false);
    if (!pdfExists) {
      // Try to find any PDF file in the temp dir (LibreOffice sometimes uses different naming)
      const files = await fs.promises.readdir(tmpDir);
      const pdfFile = files.find(f => f.toLowerCase().endsWith(".pdf"));
      if (pdfFile) {
        const altPdfPath = path.join(tmpDir, pdfFile);
        const pdfBuffer = await fs.promises.readFile(altPdfPath);
        console.log(`[convertDocxToPdf] Found PDF with alt name: ${pdfFile} (${pdfBuffer.length} bytes)`);
        return { buffer: pdfBuffer, contentType: "application/pdf", fileName: pdfFile };
      }
      console.warn(`[convertDocxToPdf] PDF not created for ${inputName}, returning original`);
      return { buffer: docxBuffer, contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", fileName: inputName };
    }

    // Read the PDF buffer
    const pdfBuffer = await fs.promises.readFile(outputPath);
    const pdfFileName = `${baseName}.pdf`;

    console.log(`[convertDocxToPdf] Converted ${inputName} (${docxBuffer.length} bytes) → ${pdfFileName} (${pdfBuffer.length} bytes)`);

    return { buffer: pdfBuffer, contentType: "application/pdf", fileName: pdfFileName };
  } catch (error: any) {
    console.warn(`[convertDocxToPdf] Conversion failed for ${inputName}: ${error.message}`);
    // Return original buffer as fallback
    return { buffer: docxBuffer, contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", fileName: inputName };
  } finally {
    // Cleanup temp files
    try {
      await fs.promises.rm(tmpDir, { recursive: true, force: true });
    } catch { /* ignore cleanup errors */ }
  }
}

// ===== DOCX TEXT EXTRACTION (MAMMOTH) =====

/**
 * Extract text content from a DOCX buffer using mammoth.
 * This is a reliable fallback when LibreOffice conversion fails.
 * Returns the raw text content of the DOCX file.
 */
export async function extractTextFromDocx(docxBuffer: Buffer): Promise<string | null> {
  try {
    const mammoth = await import("mammoth");
    const result = await mammoth.default.extractRawText({ buffer: docxBuffer });
    const text = result.value?.trim();
    if (!text || text.length < 10) {
      console.warn(`[extractTextFromDocx] Extracted text too short: ${text?.length || 0} chars`);
      return null;
    }
    console.log(`[extractTextFromDocx] Extracted ${text.length} chars from DOCX`);
    return text;
  } catch (err: any) {
    console.warn(`[extractTextFromDocx] Failed: ${err.message}`);
    return null;
  }
}

// ===== GOOGLE DRIVE FOLDER SUPPORT =====

/**
 * Check if a URL points to a Google Drive folder.
 */
export function isGoogleDriveFolder(url: string): boolean {
  const trimmed = url.trim();
  return /drive\.google\.com\/drive\/folders\//.test(trimmed) ||
    /drive\.google\.com\/drive\/u\/\d+\/folders\//.test(trimmed);
}

/**
 * Extract the folder ID from a Google Drive folder URL.
 */
export function extractGoogleDriveFolderId(url: string): string | null {
  const trimmed = url.trim();
  const match = trimmed.match(/drive\.google\.com\/drive(?:\/u\/\d+)?\/folders\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : null;
}

export interface GoogleDriveFileInfo {
  name: string;
  id: string;
  mimeType: string;
  downloadUrl: string;
}

/**
 * List files in a public Google Drive folder by scraping the folder page.
 * Returns file IDs and names that can be used to construct direct download URLs.
 */
export async function listGoogleDriveFolderFiles(folderUrl: string): Promise<GoogleDriveFileInfo[]> {
  const folderId = extractGoogleDriveFolderId(folderUrl);
  if (!folderId) {
    throw new Error("URL de dossier Google Drive invalide. Vérifiez le lien.");
  }

  // Fetch the folder page
  const response = await fetch(`https://drive.google.com/drive/folders/${folderId}`, {
    redirect: "follow",
    signal: AbortSignal.timeout(30_000),
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    },
  });

  if (!response.ok) {
    throw new Error(
      `Impossible d'accéder au dossier Google Drive (HTTP ${response.status}). ` +
      `Assurez-vous que le dossier est partagé en accès public.`
    );
  }

  const html = await response.text();
  const files: GoogleDriveFileInfo[] = [];

  // Method 1: Parse file IDs from the HTML page using data attributes and script data
  // Google Drive embeds file info in various formats in the HTML
  
  // Pattern: Look for file entries in the page - Google Drive uses data-id attributes
  // and also embeds file info in inline scripts
  const fileIdPattern = /\["([a-zA-Z0-9_-]{20,})",\["([^"]+)"\]/g;
  let match;
  while ((match = fileIdPattern.exec(html)) !== null) {
    const fileId = match[1];
    const fileName = match[2];
    if (fileName && !files.some(f => f.id === fileId)) {
      const ext = fileName.split(".").pop()?.toLowerCase() || "";
      let mimeType = "application/octet-stream";
      if (ext === "pdf") mimeType = "application/pdf";
      else if (ext === "docx") mimeType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
      else if (ext === "doc") mimeType = "application/msword";
      else if (ext === "zip") mimeType = "application/zip";
      else if (ext === "png") mimeType = "image/png";
      else if (ext === "jpg" || ext === "jpeg") mimeType = "image/jpeg";
      
      files.push({
        name: fileName,
        id: fileId,
        mimeType,
        downloadUrl: `https://drive.google.com/uc?export=download&id=${fileId}`,
      });
    }
  }

  // Method 2: Alternative pattern - look for file IDs near filenames in different format
  if (files.length === 0) {
    // Try another pattern: Google Drive sometimes uses different JS data structures
    const altPattern = /data-id="([a-zA-Z0-9_-]{20,})"[\s\S]*?([\w\s\-_.()\[\]{}\u00e0-\u00ff]+\.(?:pdf|docx?|zip|png|jpe?g))/gi;
    while ((match = altPattern.exec(html)) !== null) {
      const fileId = match[1];
      const fileName = match[2].trim();
      if (fileName && !files.some(f => f.id === fileId)) {
        const ext = fileName.split(".").pop()?.toLowerCase() || "";
        let mimeType = "application/octet-stream";
        if (ext === "pdf") mimeType = "application/pdf";
        else if (ext === "docx") mimeType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
        else if (ext === "zip") mimeType = "application/zip";
        
        files.push({
          name: fileName,
          id: fileId,
          mimeType,
          downloadUrl: `https://drive.google.com/uc?export=download&id=${fileId}`,
        });
      }
    }
  }

  // Method 3: Brute force - extract all potential file IDs and try to match with filenames
  if (files.length === 0) {
    // Extract all unique IDs that look like Google Drive file IDs
    const allIds = new Set<string>();
    const idPattern = /["']([a-zA-Z0-9_-]{25,45})["']/g;
    while ((match = idPattern.exec(html)) !== null) {
      const id = match[1];
      // Filter out the folder ID itself and common non-file IDs
      if (id !== folderId && !id.includes("__") && !id.startsWith("0")) {
        allIds.add(id);
      }
    }

    // Extract filenames from the page
    const namePattern = /([\w\s\-_.()\[\]{}àâäéèêëïîôùûüÿçÀÂÄÉÈÊËÏÎÔÙÛÜŸÇ]+\.(?:pdf|docx?|zip|png|jpe?g|webp|tiff?))/gi;
    const fileNames: string[] = [];
    while ((match = namePattern.exec(html)) !== null) {
      const name = match[1].trim();
      if (name.length > 3 && !fileNames.includes(name)) {
        fileNames.push(name);
      }
    }

    // If we found both IDs and filenames, try to pair them
    // This is a heuristic approach - we'll verify each ID by trying to download
    const idsArray = Array.from(allIds);
    for (const id of idsArray.slice(0, 100)) { // Limit to 100 IDs
      files.push({
        name: `file-${id.slice(0, 8)}`,
        id,
        mimeType: "application/octet-stream",
        downloadUrl: `https://drive.google.com/uc?export=download&id=${id}`,
      });
    }
  }

  return files;
}

/**
 * Download a single file from Google Drive by its file ID.
 * Handles the virus scan confirmation page for large files.
 */
export async function downloadGoogleDriveFile(fileId: string, fileName?: string): Promise<{ buffer: Buffer; contentType: string; fileName: string }> {
  const downloadUrl = `https://drive.google.com/uc?export=download&id=${fileId}`;
  
  const response = await fetch(downloadUrl, {
    redirect: "follow",
    signal: AbortSignal.timeout(120_000), // 2 min timeout for large files
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    },
  });

  if (!response.ok) {
    throw new Error(`Impossible de télécharger le fichier Google Drive (HTTP ${response.status}).`);
  }

  let buffer = Buffer.from(await response.arrayBuffer());
  let respContentType = response.headers.get("content-type") || "";

  // Check if we got the virus scan confirmation page
  if (respContentType.includes("html") && buffer.length < 200_000) {
    const htmlContent = buffer.toString("utf-8");
    // Look for the confirmation link
    const confirmMatch = htmlContent.match(/confirm=([a-zA-Z0-9_-]+)/) ||
                         htmlContent.match(/id=\"uc-download-link\"[^>]*href=\"([^\"]+)\"/);
    if (confirmMatch) {
      // Try with confirm parameter
      const confirmUrl = `https://drive.google.com/uc?export=download&id=${fileId}&confirm=${confirmMatch[1]}`;
      const confirmResponse = await fetch(confirmUrl, {
        redirect: "follow",
        signal: AbortSignal.timeout(120_000),
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
          "Cookie": response.headers.get("set-cookie") || "",
        },
      });
      if (confirmResponse.ok) {
        buffer = Buffer.from(await confirmResponse.arrayBuffer());
        respContentType = confirmResponse.headers.get("content-type") || "";
      }
    }
  }

  if (buffer.length === 0) {
    throw new Error("Le fichier téléchargé est vide.");
  }

  // Detect content type from magic bytes
  const magicType = detectContentTypeFromMagicBytes(buffer);
  let contentType = "application/pdf";
  let detectedName = fileName || "downloaded-file";

  // Try to get filename from Content-Disposition
  const disposition = response.headers.get("content-disposition");
  if (disposition) {
    const filenameMatch = disposition.match(/filename[*]?=(?:UTF-8'')?["']?([^"';\n]+)/i);
    if (filenameMatch) {
      detectedName = decodeURIComponent(filenameMatch[1].trim());
    }
  }

  if (magicType && magicType !== "application/zip-or-docx") {
    contentType = magicType;
  } else if (magicType === "application/zip-or-docx") {
    const lowerName = detectedName.toLowerCase();
    if (lowerName.endsWith(".docx") || lowerName.endsWith(".doc")) {
      contentType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    } else {
      contentType = "application/zip";
    }
  } else if (detectedName !== "downloaded-file" && isSupportedFile(detectedName)) {
    contentType = getMimeType(detectedName);
  } else if (respContentType.includes("pdf")) {
    contentType = "application/pdf";
  } else if (respContentType.includes("zip")) {
    contentType = "application/zip";
  }

  if (detectedName !== "downloaded-file" && isSupportedFile(detectedName)) {
    contentType = getMimeType(detectedName, contentType);
  }

  return { buffer, contentType, fileName: detectedName };
}

// ===== LINK URL CONVERSION =====

/**
 * Convert sharing URLs from various cloud services to direct download URLs.
 * Supports Google Drive, Dropbox, OneDrive, and passes through direct links.
 */
export function convertToDirectDownloadUrl(url: string): string {
  const trimmed = url.trim();

  // Google Drive: multiple URL patterns
  // Pattern 1: https://drive.google.com/file/d/FILE_ID/view?...
  const gdriveFileMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (gdriveFileMatch) {
    return `https://drive.google.com/uc?export=download&id=${gdriveFileMatch[1]}`;
  }

  // Pattern 2: https://drive.google.com/open?id=FILE_ID
  const gdriveOpenMatch = trimmed.match(/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/);
  if (gdriveOpenMatch) {
    return `https://drive.google.com/uc?export=download&id=${gdriveOpenMatch[1]}`;
  }

  // Pattern 3: https://docs.google.com/document/d/FILE_ID/... (Google Docs)
  const gdocsMatch = trimmed.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/);
  if (gdocsMatch) {
    return `https://docs.google.com/document/d/${gdocsMatch[1]}/export?format=pdf`;
  }

  // Pattern 4: https://docs.google.com/spreadsheets/d/FILE_ID/... (Google Sheets)
  const gsheetsMatch = trimmed.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (gsheetsMatch) {
    return `https://docs.google.com/spreadsheets/d/${gsheetsMatch[1]}/export?format=pdf`;
  }

  // Dropbox: replace dl=0 with dl=1, or add dl=1
  if (trimmed.includes("dropbox.com")) {
    let directUrl = trimmed.replace("www.dropbox.com", "dl.dropboxusercontent.com");
    directUrl = directUrl.replace(/[?&]dl=0/, "");
    if (!directUrl.includes("dl=1")) {
      directUrl += (directUrl.includes("?") ? "&" : "?") + "dl=1";
    }
    return directUrl;
  }

  // OneDrive: convert share link to direct download
  if (trimmed.includes("1drv.ms") || trimmed.includes("onedrive.live.com")) {
    // For OneDrive, append download=1 parameter
    if (trimmed.includes("?")) {
      return trimmed + "&download=1";
    }
    return trimmed + "?download=1";
  }

  // Default: return as-is (assume direct link)
  return trimmed;
}

/**
 * Download a file from a URL and return the buffer.
 * Handles redirects, timeouts, and provides meaningful error messages.
 */
/**
 * Detect content type from file magic bytes (first few bytes of the buffer).
 * This is more reliable than relying on HTTP headers alone.
 */
function detectContentTypeFromMagicBytes(buffer: Buffer): string | null {
  if (buffer.length < 4) return null;

  // PDF: starts with %PDF
  if (buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46) {
    return "application/pdf";
  }
  // PNG: starts with \x89PNG
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47) {
    return "image/png";
  }
  // JPEG: starts with \xFF\xD8\xFF
  if (buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) {
    return "image/jpeg";
  }
  // ZIP/DOCX: starts with PK (0x50 0x4B)
  if (buffer[0] === 0x50 && buffer[1] === 0x4B) {
    // Check if it's a DOCX (ZIP containing word/document.xml)
    // For now, check the URL or filename for .docx hint
    return "application/zip-or-docx";
  }
  // WEBP: starts with RIFF....WEBP
  if (buffer.length >= 12 && buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46
      && buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50) {
    return "image/webp";
  }
  return null;
}

/**
 * Get file extension from content type for naming.
 */
function getExtensionFromContentType(contentType: string): string {
  const map: Record<string, string> = {
    "application/pdf": ".pdf",
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/webp": ".webp",
    "application/zip": ".zip",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
  };
  return map[contentType] || "";
}

export async function downloadFileFromUrl(url: string): Promise<{ buffer: Buffer; contentType: string; fileName: string }> {
  const directUrl = convertToDirectDownloadUrl(url);

  try {
    const response = await fetch(directUrl, {
      redirect: "follow",
      signal: AbortSignal.timeout(60_000), // 60 second timeout
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; RACOJ-Recruiter/1.0)",
      },
    });

    if (!response.ok) {
      throw new Error(
        `Impossible de télécharger le fichier (HTTP ${response.status}). ` +
        `Vérifiez que le lien est accessible publiquement.`
      );
    }

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (buffer.length === 0) {
      throw new Error("Le fichier téléchargé est vide. Vérifiez le lien.");
    }

    // Step 1: Detect content type from magic bytes (most reliable)
    const magicType = detectContentTypeFromMagicBytes(buffer);

    // Step 2: Detect from response headers
    const respContentType = response.headers.get("content-type") || "";

    // Step 3: Try to extract filename from Content-Disposition header
    let fileName = "downloaded-file";
    const disposition = response.headers.get("content-disposition");
    if (disposition) {
      const filenameMatch = disposition.match(/filename[*]?=(?:UTF-8'')?["']?([^"';\n]+)/i);
      if (filenameMatch) {
        fileName = decodeURIComponent(filenameMatch[1].trim());
      }
    }

    // Step 4: Determine final content type using all available signals
    let contentType = "application/pdf"; // default fallback

    if (magicType && magicType !== "application/zip-or-docx") {
      // Magic bytes give us a definitive answer
      contentType = magicType;
      if (fileName === "downloaded-file") {
        fileName = `cv-download${getExtensionFromContentType(contentType)}`;
      }
    } else if (magicType === "application/zip-or-docx") {
      // PK header: could be ZIP or DOCX
      const lowerFileName = fileName.toLowerCase();
      const lowerUrl = url.toLowerCase();
      if (lowerFileName.endsWith(".docx") || lowerFileName.endsWith(".doc") || lowerUrl.includes(".docx")) {
        contentType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
        if (fileName === "downloaded-file") fileName = "cv-download.docx";
      } else {
        contentType = "application/zip";
        if (fileName === "downloaded-file") fileName = "cv-download.zip";
      }
    } else {
      // No magic bytes match, fall back to HTTP headers
      if (respContentType.includes("pdf")) {
        contentType = "application/pdf";
        if (fileName === "downloaded-file") fileName = "cv-download.pdf";
      } else if (respContentType.includes("image/png")) {
        contentType = "image/png";
        if (fileName === "downloaded-file") fileName = "cv-download.png";
      } else if (respContentType.includes("image/jpeg") || respContentType.includes("image/jpg")) {
        contentType = "image/jpeg";
        if (fileName === "downloaded-file") fileName = "cv-download.jpg";
      } else if (respContentType.includes("image/webp")) {
        contentType = "image/webp";
        if (fileName === "downloaded-file") fileName = "cv-download.webp";
      } else if (respContentType.includes("word") || respContentType.includes("docx")) {
        contentType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
        if (fileName === "downloaded-file") fileName = "cv-download.docx";
      } else if (respContentType.includes("zip")) {
        contentType = "application/zip";
        if (fileName === "downloaded-file") fileName = "cv-download.zip";
      } else if (respContentType.includes("octet-stream")) {
        // Binary stream: try to detect from URL or filename
        const lowerUrl = url.toLowerCase();
        if (lowerUrl.includes(".pdf")) { contentType = "application/pdf"; fileName = fileName === "downloaded-file" ? "cv-download.pdf" : fileName; }
        else if (lowerUrl.includes(".docx")) { contentType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"; fileName = fileName === "downloaded-file" ? "cv-download.docx" : fileName; }
        else if (lowerUrl.includes(".zip")) { contentType = "application/zip"; fileName = fileName === "downloaded-file" ? "cv-download.zip" : fileName; }
        else if (lowerUrl.includes(".png")) { contentType = "image/png"; fileName = fileName === "downloaded-file" ? "cv-download.png" : fileName; }
        else if (lowerUrl.includes(".jpg") || lowerUrl.includes(".jpeg")) { contentType = "image/jpeg"; fileName = fileName === "downloaded-file" ? "cv-download.jpg" : fileName; }
        else { contentType = "application/pdf"; fileName = fileName === "downloaded-file" ? "cv-download.pdf" : fileName; }
      } else if (respContentType.includes("html")) {
        // HTML response: the link likely points to a web page, not a file
        // Check for Google Drive virus scan confirmation page
        const htmlContent = buffer.toString("utf-8", 0, Math.min(buffer.length, 5000));
        if (htmlContent.includes("download_warning") || htmlContent.includes("confirm=")) {
          // Google Drive large file confirmation page
          const confirmMatch = htmlContent.match(/confirm=([a-zA-Z0-9_-]+)/);
          if (confirmMatch) {
            throw new Error(
              "Le fichier Google Drive est trop volumineux pour un téléchargement direct. " +
              "Essayez de réduire la taille du fichier ou utilisez l'upload direct."
            );
          }
        }
        throw new Error(
          "Le lien renvoie une page HTML au lieu d'un fichier. " +
          "Assurez-vous que le fichier est partagé en accès public (pas de connexion requise). " +
          "Pour Google Drive, utilisez le lien de partage direct (pas le lien du dossier)."
        );
      }
    }

    // If filename was extracted from Content-Disposition, re-detect content type from it
    if (fileName !== "downloaded-file" && isSupportedFile(fileName)) {
      contentType = getMimeType(fileName, contentType);
    }

    return { buffer, contentType, fileName };
  } catch (error: any) {
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      throw new Error(
        "Le téléchargement a pris trop de temps (timeout 60s). " +
        "Vérifiez que le lien est valide et que le fichier n'est pas trop volumineux."
      );
    }
    if (error.message?.includes("fetch") && !error.message?.includes("fichier")) {
      throw new Error(
        "Impossible d'accéder au lien fourni. Vérifiez l'URL et assurez-vous qu'elle est correcte."
      );
    }
    throw error;
  }
}

// ===== MERGE EXTRACTED DATA =====

/**
 * Merge multiple AI extraction results into a single consolidated result.
 * Takes the best (highest) score for each criterion and combines personal info.
 */
export function mergeExtractionResults(results: any[]): any {
  if (results.length === 0) return null;
  if (results.length === 1) return results[0];

  const merged: any = { ...results[0] };

  for (let i = 1; i < results.length; i++) {
    const r = results[i];

    // Personal info: take first non-empty value
    if (!merged.fullName && r.fullName) merged.fullName = r.fullName;
    if ((!merged.gender || merged.gender === "") && r.gender) merged.gender = r.gender;
    if ((!merged.phone || merged.phone === "") && r.phone) merged.phone = r.phone;
    if ((!merged.phone2 || merged.phone2 === "") && r.phone2) merged.phone2 = r.phone2;
    if ((!merged.email || merged.email === "") && r.email) merged.email = r.email;
    if ((!merged.zoneSante || merged.zoneSante === "") && r.zoneSante) merged.zoneSante = r.zoneSante;
    if ((!merged.educationLevel || merged.educationLevel === "") && r.educationLevel) merged.educationLevel = r.educationLevel;

    // Arrays: merge unique values
    if (r.languages?.length) {
      const existing = new Set((merged.languages || []).map((l: string) => l.toLowerCase()));
      for (const lang of r.languages) {
        if (!existing.has(lang.toLowerCase())) {
          merged.languages = [...(merged.languages || []), lang];
        }
      }
    }
    if (r.digitalTools?.length) {
      const existing = new Set((merged.digitalTools || []).map((t: string) => t.toLowerCase()));
      for (const tool of r.digitalTools) {
        if (!existing.has(tool.toLowerCase())) {
          merged.digitalTools = [...(merged.digitalTools || []), tool];
        }
      }
    }

    // Text fields: concatenate if different
    for (const field of ["healthCampaignExperience", "supervisionExperience", "communityExperience", "summary"]) {
      if (r[field] && r[field] !== merged[field]) {
        merged[field] = merged[field] ? `${merged[field]}. ${r[field]}` : r[field];
      }
    }

    // Scores: take the maximum
    for (const scoreField of [
      "diplomaScore", "campaignExpScore", "digitalSkillsScore",
      "zoneKnowledgeScore", "languageScore", "supervisionScore",
      "communityRelayScore", "siAdsScore", "otherFieldExpScore"
    ]) {
      merged[scoreField] = Math.max(merged[scoreField] ?? 0, r[scoreField] ?? 0);
    }

    // Exclusion criteria: take the maximum (1 = present)
    for (const exField of ["cvWithReferences", "motivationLetter", "diplomaCopy", "requiredDocs", "validZoneSante"]) {
      merged[exField] = Math.max(merged[exField] ?? 0, r[exField] ?? 0);
    }
  }

  return merged;
}
