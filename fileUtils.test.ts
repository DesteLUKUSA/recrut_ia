import { describe, expect, it } from "vitest";
import { convertToDirectDownloadUrl, mergeExtractionResults, isSupportedFile, getMimeType, isImageMime, isPdfMime } from "./fileUtils";

describe("convertToDirectDownloadUrl", () => {
  it("converts Google Drive file/d/ URL to direct download", () => {
    const url = "https://drive.google.com/file/d/1aBcDeFgHiJkLmNoPqRsTuVwXyZ/view?usp=sharing";
    const result = convertToDirectDownloadUrl(url);
    expect(result).toBe("https://drive.google.com/uc?export=download&id=1aBcDeFgHiJkLmNoPqRsTuVwXyZ");
  });

  it("converts Google Drive open?id= URL to direct download", () => {
    const url = "https://drive.google.com/open?id=1aBcDeFgHiJkLmNoPqRsTuVwXyZ";
    const result = convertToDirectDownloadUrl(url);
    expect(result).toBe("https://drive.google.com/uc?export=download&id=1aBcDeFgHiJkLmNoPqRsTuVwXyZ");
  });

  it("converts Google Docs URL to PDF export", () => {
    const url = "https://docs.google.com/document/d/1aBcDeFgHiJkLmNoPqRsTuVwXyZ/edit";
    const result = convertToDirectDownloadUrl(url);
    expect(result).toBe("https://docs.google.com/document/d/1aBcDeFgHiJkLmNoPqRsTuVwXyZ/export?format=pdf");
  });

  it("converts Google Sheets URL to PDF export", () => {
    const url = "https://docs.google.com/spreadsheets/d/1aBcDeFgHiJkLmNoPqRsTuVwXyZ/edit";
    const result = convertToDirectDownloadUrl(url);
    expect(result).toBe("https://docs.google.com/spreadsheets/d/1aBcDeFgHiJkLmNoPqRsTuVwXyZ/export?format=pdf");
  });

  it("converts Dropbox www.dropbox.com URL to direct download", () => {
    const url = "https://www.dropbox.com/s/abc123/cv.pdf?dl=0";
    const result = convertToDirectDownloadUrl(url);
    expect(result).toContain("dl.dropboxusercontent.com");
    expect(result).toContain("dl=1");
    expect(result).not.toContain("dl=0");
  });

  it("handles Dropbox URL without dl parameter", () => {
    const url = "https://www.dropbox.com/s/abc123/cv.pdf";
    const result = convertToDirectDownloadUrl(url);
    expect(result).toContain("dl=1");
  });

  it("adds download=1 to OneDrive URLs", () => {
    const url = "https://onedrive.live.com/redir?resid=abc123";
    const result = convertToDirectDownloadUrl(url);
    expect(result).toContain("download=1");
  });

  it("handles 1drv.ms short URLs", () => {
    const url = "https://1drv.ms/b/s!abc123";
    const result = convertToDirectDownloadUrl(url);
    expect(result).toContain("download=1");
  });

  it("returns direct URLs unchanged", () => {
    const url = "https://example.com/files/cv.pdf";
    const result = convertToDirectDownloadUrl(url);
    expect(result).toBe(url);
  });

  it("trims whitespace from URLs", () => {
    const url = "  https://example.com/cv.pdf  ";
    const result = convertToDirectDownloadUrl(url);
    expect(result).toBe("https://example.com/cv.pdf");
  });
});

describe("mergeExtractionResults", () => {
  it("returns null for empty array", () => {
    expect(mergeExtractionResults([])).toBeNull();
  });

  it("returns single result unchanged", () => {
    const single = { fullName: "Jean Dupont", diplomaScore: 8 };
    expect(mergeExtractionResults([single])).toEqual(single);
  });

  it("takes first non-empty personal info", () => {
    const r1 = { fullName: "Jean Dupont", gender: "", phone: "0812345678", email: "" };
    const r2 = { fullName: "Jean D.", gender: "M", phone: "", email: "jean@test.com" };
    const merged = mergeExtractionResults([r1, r2]);
    expect(merged.fullName).toBe("Jean Dupont");
    expect(merged.gender).toBe("M");
    expect(merged.phone).toBe("0812345678");
    expect(merged.email).toBe("jean@test.com");
  });

  it("takes maximum scores from multiple results", () => {
    const r1 = { fullName: "Test", diplomaScore: 5, campaignExpScore: 15, digitalSkillsScore: 10 };
    const r2 = { fullName: "Test", diplomaScore: 10, campaignExpScore: 8, digitalSkillsScore: 12 };
    const merged = mergeExtractionResults([r1, r2]);
    expect(merged.diplomaScore).toBe(10);
    expect(merged.campaignExpScore).toBe(15);
    expect(merged.digitalSkillsScore).toBe(12);
  });

  it("takes maximum exclusion criteria (1 wins over 0)", () => {
    const r1 = { fullName: "Test", cvWithReferences: 0, motivationLetter: 1, diplomaCopy: 0 };
    const r2 = { fullName: "Test", cvWithReferences: 1, motivationLetter: 0, diplomaCopy: 1 };
    const merged = mergeExtractionResults([r1, r2]);
    expect(merged.cvWithReferences).toBe(1);
    expect(merged.motivationLetter).toBe(1);
    expect(merged.diplomaCopy).toBe(1);
  });

  it("merges unique languages", () => {
    const r1 = { fullName: "Test", languages: ["Français", "Tshiluba"] };
    const r2 = { fullName: "Test", languages: ["Français", "Swahili"] };
    const merged = mergeExtractionResults([r1, r2]);
    expect(merged.languages).toHaveLength(3);
    expect(merged.languages).toContain("Français");
    expect(merged.languages).toContain("Tshiluba");
    expect(merged.languages).toContain("Swahili");
  });

  it("merges unique digital tools", () => {
    const r1 = { fullName: "Test", digitalTools: ["Kobo", "Excel"] };
    const r2 = { fullName: "Test", digitalTools: ["ODK", "Excel"] };
    const merged = mergeExtractionResults([r1, r2]);
    expect(merged.digitalTools).toHaveLength(3);
    expect(merged.digitalTools).toContain("Kobo");
    expect(merged.digitalTools).toContain("ODK");
    expect(merged.digitalTools).toContain("Excel");
  });

  it("concatenates different text fields", () => {
    const r1 = { fullName: "Test", summary: "Expérience en santé" };
    const r2 = { fullName: "Test", summary: "Formation en gestion" };
    const merged = mergeExtractionResults([r1, r2]);
    expect(merged.summary).toContain("Expérience en santé");
    expect(merged.summary).toContain("Formation en gestion");
  });

  it("handles three or more results", () => {
    const r1 = { fullName: "Test", diplomaScore: 3, languages: ["Français"] };
    const r2 = { fullName: "Test", diplomaScore: 7, languages: ["Tshiluba"] };
    const r3 = { fullName: "Test", diplomaScore: 10, languages: ["Swahili"] };
    const merged = mergeExtractionResults([r1, r2, r3]);
    expect(merged.diplomaScore).toBe(10);
    expect(merged.languages).toHaveLength(3);
  });
});

describe("isSupportedFile", () => {
  it("accepts PDF files", () => {
    expect(isSupportedFile("cv.pdf")).toBe(true);
    expect(isSupportedFile("CV_JEAN.PDF")).toBe(true);
  });

  it("accepts DOCX files", () => {
    expect(isSupportedFile("cv.docx")).toBe(true);
    expect(isSupportedFile("document.doc")).toBe(true);
  });

  it("accepts image files", () => {
    expect(isSupportedFile("photo.png")).toBe(true);
    expect(isSupportedFile("scan.jpg")).toBe(true);
    expect(isSupportedFile("image.jpeg")).toBe(true);
    expect(isSupportedFile("cv.webp")).toBe(true);
  });

  it("rejects unsupported files", () => {
    expect(isSupportedFile("data.xlsx")).toBe(false);
    expect(isSupportedFile("readme.txt")).toBe(false);
    expect(isSupportedFile("video.mp4")).toBe(false);
    expect(isSupportedFile("archive.rar")).toBe(false);
  });
});

describe("getMimeType", () => {
  it("returns correct MIME for PDF", () => {
    expect(getMimeType("cv.pdf")).toBe("application/pdf");
  });

  it("returns correct MIME for DOCX", () => {
    expect(getMimeType("cv.docx")).toBe("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  });

  it("returns correct MIME for images", () => {
    expect(getMimeType("photo.png")).toBe("image/png");
    expect(getMimeType("photo.jpg")).toBe("image/jpeg");
  });

  it("returns fallback for unknown extensions", () => {
    expect(getMimeType("file.xyz")).toBe("application/octet-stream");
    expect(getMimeType("file.xyz", "text/plain")).toBe("text/plain");
  });
});

describe("isImageMime", () => {
  it("returns true for image MIME types", () => {
    expect(isImageMime("image/png")).toBe(true);
    expect(isImageMime("image/jpeg")).toBe(true);
    expect(isImageMime("image/webp")).toBe(true);
  });

  it("returns false for non-image MIME types", () => {
    expect(isImageMime("application/pdf")).toBe(false);
    expect(isImageMime("text/plain")).toBe(false);
  });
});

describe("isPdfMime", () => {
  it("returns true for PDF MIME type", () => {
    expect(isPdfMime("application/pdf")).toBe(true);
  });

  it("returns false for non-PDF MIME types", () => {
    expect(isPdfMime("image/png")).toBe(false);
    expect(isPdfMime("application/zip")).toBe(false);
  });
});
