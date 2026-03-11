/**
 * CV Fingerprinting Module
 * 
 * Implements SHA256-based file hashing to cache extraction and scoring results.
 * Ensures that identical CV files always return identical scores without recomputation.
 */

import crypto from 'crypto';

export interface CVFingerprint {
  cvHash: string;
  extractionJson: string;
  scoreTotalScore: number;
  status: string;
  scoringTimestamp: number;
  candidateId?: number;
}

/**
 * Generate SHA256 hash of file buffer
 * Used to uniquely identify CV files
 */
export function generateCVHash(fileBuffer: Buffer): string {
  return crypto
    .createHash('sha256')
    .update(fileBuffer)
    .digest('hex');
}

/**
 * Generate hash from base64-encoded file
 * Used when receiving file data from frontend
 */
export function generateCVHashFromBase64(fileBase64: string): string {
  const buffer = Buffer.from(fileBase64, 'base64');
  return generateCVHash(buffer);
}

/**
 * Generate hash from URL-downloaded file
 * Used when processing files from external links
 */
export function generateCVHashFromBuffer(buffer: Buffer): string {
  return generateCVHash(buffer);
}

/**
 * Validate hash format (should be 64 hex characters for SHA256)
 */
export function isValidCVHash(hash: string): boolean {
  return /^[a-f0-9]{64}$/i.test(hash);
}

/**
 * Create fingerprint record for database storage
 */
export function createFingerprintRecord(
  cvHash: string,
  extractionJson: any,
  totalScore: number,
  status: string,
  candidateId?: number
): CVFingerprint {
  return {
    cvHash,
    extractionJson: JSON.stringify(extractionJson),
    scoreTotalScore: totalScore,
    status,
    scoringTimestamp: Date.now(),
    candidateId,
  };
}

/**
 * Parse fingerprint record from database
 */
export function parseFingerprintRecord(record: any): {
  extraction: any;
  totalScore: number;
  status: string;
  timestamp: number;
} {
  return {
    extraction: JSON.parse(record.extractionJson || '{}'),
    totalScore: record.scoreTotalScore || 0,
    status: record.status || 'unknown',
    timestamp: record.scoringTimestamp || 0,
  };
}
