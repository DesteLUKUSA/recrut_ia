/**
 * OCR Pipeline Module
 * 
 * Handles processing of image-based CVs (PDFs without text layer).
 * Uses pdf2image to convert PDF pages to images and Tesseract OCR for text extraction.
 */

import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import os from 'os';

export interface OCRResult {
  success: boolean;
  text: string;
  confidence: number;
  language: string;
  pageCount: number;
  error?: string;
  errorCode?: string;
}

export interface OCRConfig {
  confidenceThreshold: number;
  languages: string[];
  tempDir: string;
}

const DEFAULT_OCR_CONFIG: OCRConfig = {
  confidenceThreshold: 0.7,  // 70% confidence minimum
  languages: ['eng', 'fra'], // English and French
  tempDir: os.tmpdir(),
};

/**
 * Check if PDF has extractable text layer
 * Returns true if text layer exists and contains text
 */
export function hasPDFTextLayer(pdfPath: string): boolean {
  try {
    // Try to extract text using pdftotext
    const result = execSync(`pdftotext "${pdfPath}" -`, { encoding: 'utf-8' }) as string;
    return !!(result && result.trim().length > 0);
  } catch (error) {
    return false;
  }
}

/**
 * Convert PDF pages to PNG images using pdf2image
 * Returns array of image file paths
 */
export function convertPDFToImages(pdfPath: string, outputDir: string): string[] {
  try {
    // Create output directory if it doesn't exist
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    // Convert PDF to images using pdftoppm (part of poppler-utils)
    // pdftoppm is more reliable than pdf2image in Linux environments
    const outputPrefix = path.join(outputDir, 'page');
    execSync(`pdftoppm "${pdfPath}" "${outputPrefix}" -png`, { stdio: 'pipe' });

    // Get list of generated PNG files
    const files = fs.readdirSync(outputDir)
      .filter(f => f.startsWith('page') && f.endsWith('.png'))
      .map(f => path.join(outputDir, f))
      .sort();

    return files;
  } catch (error: any) {
    throw new Error(`Failed to convert PDF to images: ${error.message}`);
  }
}

/**
 * Run Tesseract OCR on image file
 * Returns extracted text and confidence score
 */
export function runTesseractOCR(imagePath: string, languages: string[] = DEFAULT_OCR_CONFIG.languages): {
  text: string;
  confidence: number;
} {
  try {
    const langString = languages.join('+');
    
    // Run tesseract with configuration for better accuracy
    const result = execSync(
      `tesseract "${imagePath}" stdout -l ${langString} --psm 6`,
      { encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'] }
    );

    // Tesseract doesn't provide confidence directly, estimate based on text length
    // A longer, more coherent text suggests higher confidence
    const text = result.trim();
    const confidence = estimateOCRConfidence(text);

    return { text, confidence };
  } catch (error: any) {
    // If tesseract fails, return empty result with low confidence
    return { text: '', confidence: 0 };
  }
}

/**
 * Estimate OCR confidence based on text characteristics
 * Higher confidence for longer, more coherent text
 */
function estimateOCRConfidence(text: string): number {
  if (!text || text.length === 0) return 0;

  // Factors that indicate good OCR quality:
  // 1. Text length (longer is better)
  // 2. Word count (more words is better)
  // 3. Sentence structure (presence of punctuation)

  const wordCount = text.split(/\s+/).length;
  const sentenceCount = text.split(/[.!?]+/).length;
  const hasNumbers = /\d/.test(text);
  const hasSpecialChars = /[,;:-]/.test(text);

  let confidence = 0.5; // Base confidence

  // Increase confidence based on text length
  if (text.length > 100) confidence += 0.1;
  if (text.length > 500) confidence += 0.1;
  if (text.length > 1000) confidence += 0.1;

  // Increase confidence based on word count
  if (wordCount > 20) confidence += 0.05;
  if (wordCount > 100) confidence += 0.05;

  // Increase confidence based on structure
  if (sentenceCount > 2) confidence += 0.05;
  if (hasNumbers) confidence += 0.05;
  if (hasSpecialChars) confidence += 0.05;

  return Math.min(confidence, 1.0);
}

/**
 * Process image-based PDF using OCR pipeline
 */
export function processImageBasedPDF(pdfPath: string, config: Partial<OCRConfig> = {}): OCRResult {
  const finalConfig = { ...DEFAULT_OCR_CONFIG, ...config };

  try {
    // Step 1: Check if PDF has text layer
    if (hasPDFTextLayer(pdfPath)) {
      return {
        success: false,
        text: '',
        confidence: 0,
        language: '',
        pageCount: 0,
        error: 'PDF has extractable text layer. Use standard text extraction instead.',
        errorCode: 'PDF_HAS_TEXT_LAYER',
      };
    }

    // Step 2: Convert PDF to images
    const tempImageDir = path.join(finalConfig.tempDir, `ocr-${Date.now()}`);
    const imageFiles = convertPDFToImages(pdfPath, tempImageDir);

    if (imageFiles.length === 0) {
      return {
        success: false,
        text: '',
        confidence: 0,
        language: '',
        pageCount: 0,
        error: 'Failed to convert PDF to images',
        errorCode: 'PDF_CONVERSION_FAILED',
      };
    }

    // Step 3: Run OCR on each image
    const allTexts: string[] = [];
    let totalConfidence = 0;

    for (const imagePath of imageFiles) {
      const { text, confidence } = runTesseractOCR(imagePath, finalConfig.languages);
      allTexts.push(text);
      totalConfidence += confidence;
    }

    // Step 4: Merge OCR text
    const mergedText = allTexts.join('\n\n--- Page Break ---\n\n');
    const averageConfidence = totalConfidence / imageFiles.length;

    // Step 5: Check confidence threshold
    if (averageConfidence < finalConfig.confidenceThreshold) {
      // Clean up temp directory
      fs.rmSync(tempImageDir, { recursive: true, force: true });

      return {
        success: false,
        text: mergedText,
        confidence: averageConfidence,
        language: finalConfig.languages.join(','),
        pageCount: imageFiles.length,
        error: `OCR confidence (${(averageConfidence * 100).toFixed(1)}%) below threshold (${(finalConfig.confidenceThreshold * 100).toFixed(1)}%)`,
        errorCode: 'OCR_LOW_CONFIDENCE_IMAGE',
      };
    }

    // Clean up temp directory
    fs.rmSync(tempImageDir, { recursive: true, force: true });

    return {
      success: true,
      text: mergedText,
      confidence: averageConfidence,
      language: finalConfig.languages.join(','),
      pageCount: imageFiles.length,
    };
  } catch (error: any) {
    return {
      success: false,
      text: '',
      confidence: 0,
      language: '',
      pageCount: 0,
      error: error.message,
      errorCode: 'OCR_PROCESSING_ERROR',
    };
  }
}

/**
 * Detect if file is likely image-based (no text layer)
 * Used to decide whether to use OCR pipeline
 */
export function isLikelyImageBasedPDF(pdfPath: string): boolean {
  return !hasPDFTextLayer(pdfPath);
}
