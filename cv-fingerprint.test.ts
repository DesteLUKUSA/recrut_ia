import { describe, it, expect } from 'vitest';
import {
  generateCVHash,
  generateCVHashFromBase64,
  generateCVHashFromBuffer,
  isValidCVHash,
  createFingerprintRecord,
  parseFingerprintRecord,
} from './cv-fingerprint';

describe('CV Fingerprinting Module', () => {
  describe('generateCVHash', () => {
    it('should generate consistent hash for same buffer', () => {
      const buffer = Buffer.from('test content');
      const hash1 = generateCVHash(buffer);
      const hash2 = generateCVHash(buffer);

      expect(hash1).toBe(hash2);
    });

    it('should generate different hashes for different buffers', () => {
      const buffer1 = Buffer.from('test content 1');
      const buffer2 = Buffer.from('test content 2');

      const hash1 = generateCVHash(buffer1);
      const hash2 = generateCVHash(buffer2);

      expect(hash1).not.toBe(hash2);
    });

    it('should generate 64-character hex string (SHA256)', () => {
      const buffer = Buffer.from('test content');
      const hash = generateCVHash(buffer);

      expect(hash).toMatch(/^[a-f0-9]{64}$/i);
      expect(hash.length).toBe(64);
    });

    it('should be deterministic across multiple calls', () => {
      const buffer = Buffer.from('CV content for testing');
      const hashes = [
        generateCVHash(buffer),
        generateCVHash(buffer),
        generateCVHash(buffer),
      ];

      expect(hashes[0]).toBe(hashes[1]);
      expect(hashes[1]).toBe(hashes[2]);
    });
  });

  describe('generateCVHashFromBase64', () => {
    it('should generate hash from base64-encoded content', () => {
      const content = 'test CV content';
      const base64 = Buffer.from(content).toString('base64');

      const hash = generateCVHashFromBase64(base64);

      expect(hash).toMatch(/^[a-f0-9]{64}$/i);
    });

    it('should produce same hash as direct buffer method', () => {
      const content = 'test CV content';
      const buffer = Buffer.from(content);
      const base64 = buffer.toString('base64');

      const hash1 = generateCVHash(buffer);
      const hash2 = generateCVHashFromBase64(base64);

      expect(hash1).toBe(hash2);
    });

    it('should handle different base64 encodings', () => {
      const content1 = 'CV content 1';
      const content2 = 'CV content 2';

      const hash1 = generateCVHashFromBase64(Buffer.from(content1).toString('base64'));
      const hash2 = generateCVHashFromBase64(Buffer.from(content2).toString('base64'));

      expect(hash1).not.toBe(hash2);
    });
  });

  describe('generateCVHashFromBuffer', () => {
    it('should generate hash from buffer', () => {
      const buffer = Buffer.from('CV content');
      const hash = generateCVHashFromBuffer(buffer);

      expect(hash).toMatch(/^[a-f0-9]{64}$/i);
    });

    it('should be equivalent to generateCVHash', () => {
      const buffer = Buffer.from('CV content');
      const hash1 = generateCVHash(buffer);
      const hash2 = generateCVHashFromBuffer(buffer);

      expect(hash1).toBe(hash2);
    });
  });

  describe('isValidCVHash', () => {
    it('should validate correct SHA256 hash', () => {
      const buffer = Buffer.from('test');
      const hash = generateCVHash(buffer);

      expect(isValidCVHash(hash)).toBe(true);
    });

    it('should reject hash with wrong length', () => {
      const shortHash = 'abc123';
      const longHash = 'a'.repeat(65);

      expect(isValidCVHash(shortHash)).toBe(false);
      expect(isValidCVHash(longHash)).toBe(false);
    });

    it('should reject hash with non-hex characters', () => {
      const invalidHash = 'g'.repeat(64);

      expect(isValidCVHash(invalidHash)).toBe(false);
    });

    it('should accept lowercase and uppercase hex', () => {
      const buffer = Buffer.from('test');
      const hash = generateCVHash(buffer);

      expect(isValidCVHash(hash.toLowerCase())).toBe(true);
      expect(isValidCVHash(hash.toUpperCase())).toBe(true);
    });

    it('should reject empty string', () => {
      expect(isValidCVHash('')).toBe(false);
    });
  });

  describe('createFingerprintRecord', () => {
    it('should create fingerprint record with all fields', () => {
      const cvHash = 'a'.repeat(64);
      const extractionJson = { name: 'John Doe', score: 75 };
      const totalScore = 75;
      const status = 'scored';
      const candidateId = 123;

      const record = createFingerprintRecord(cvHash, extractionJson, totalScore, status, candidateId);

      expect(record.cvHash).toBe(cvHash);
      expect(record.extractionJson).toBe(JSON.stringify(extractionJson));
      expect(record.scoreTotalScore).toBe(totalScore);
      expect(record.status).toBe(status);
      expect(record.candidateId).toBe(candidateId);
      expect(record.scoringTimestamp).toBeGreaterThan(0);
    });

    it('should handle missing candidateId', () => {
      const cvHash = 'a'.repeat(64);
      const extractionJson = { name: 'Jane Doe' };
      const totalScore = 60;
      const status = 'scored';

      const record = createFingerprintRecord(cvHash, extractionJson, totalScore, status);

      expect(record.candidateId).toBeUndefined();
    });

    it('should serialize extraction JSON correctly', () => {
      const cvHash = 'a'.repeat(64);
      const extractionJson = {
        name: 'Test User',
        scores: { diploma: 10, experience: 20 },
        languages: ['French', 'English'],
      };
      const totalScore = 30;
      const status = 'scored';

      const record = createFingerprintRecord(cvHash, extractionJson, totalScore, status);

      expect(JSON.parse(record.extractionJson)).toEqual(extractionJson);
    });

    it('should set timestamp to current time', () => {
      const before = Date.now();
      const record = createFingerprintRecord('a'.repeat(64), {}, 0, 'scored');
      const after = Date.now();

      expect(record.scoringTimestamp).toBeGreaterThanOrEqual(before);
      expect(record.scoringTimestamp).toBeLessThanOrEqual(after);
    });
  });

  describe('parseFingerprintRecord', () => {
    it('should parse fingerprint record from database', () => {
      const dbRecord = {
        cvHash: 'a'.repeat(64),
        extractionJson: JSON.stringify({ name: 'John Doe', score: 75 }),
        scoreTotalScore: 75,
        status: 'scored',
        scoringTimestamp: 1234567890,
      };

      const parsed = parseFingerprintRecord(dbRecord);

      expect(parsed.extraction).toEqual({ name: 'John Doe', score: 75 });
      expect(parsed.totalScore).toBe(75);
      expect(parsed.status).toBe('scored');
      expect(parsed.timestamp).toBe(1234567890);
    });

    it('should handle empty extraction JSON', () => {
      const dbRecord = {
        extractionJson: '{}',
        scoreTotalScore: 0,
        status: 'failed',
        scoringTimestamp: 1234567890,
      };

      const parsed = parseFingerprintRecord(dbRecord);

      expect(parsed.extraction).toEqual({});
      expect(parsed.totalScore).toBe(0);
    });

    it('should handle missing fields with defaults', () => {
      const dbRecord = {};

      const parsed = parseFingerprintRecord(dbRecord);

      expect(parsed.extraction).toEqual({});
      expect(parsed.totalScore).toBe(0);
      expect(parsed.status).toBe('unknown');
      expect(parsed.timestamp).toBe(0);
    });

    it('should deserialize complex extraction JSON', () => {
      const extraction = {
        candidate: {
          name: 'Jane Doe',
          email: 'jane@example.com',
        },
        scores: {
          diploma: 10,
          experience: 20,
          skills: 15,
        },
        evidence: ['diploma_copy', 'mission_order'],
      };

      const dbRecord = {
        extractionJson: JSON.stringify(extraction),
        scoreTotalScore: 45,
        status: 'scored',
        scoringTimestamp: 1234567890,
      };

      const parsed = parseFingerprintRecord(dbRecord);

      expect(parsed.extraction).toEqual(extraction);
      expect(parsed.extraction.candidate.name).toBe('Jane Doe');
      expect(parsed.extraction.scores.experience).toBe(20);
      expect(parsed.extraction.evidence).toContain('mission_order');
    });
  });

  describe('Fingerprinting workflow', () => {
    it('should support full fingerprinting workflow', () => {
      // Step 1: Generate hash from CV file
      const cvBuffer = Buffer.from('CV content for Jane Doe');
      const cvHash = generateCVHashFromBuffer(cvBuffer);

      // Step 2: Validate hash format
      expect(isValidCVHash(cvHash)).toBe(true);

      // Step 3: Create fingerprint record
      const extractionData = {
        name: 'Jane Doe',
        scores: { diploma: 10, experience: 20 },
      };
      const record = createFingerprintRecord(cvHash, extractionData, 30, 'scored', 456);

      // Step 4: Parse record back
      const parsed = parseFingerprintRecord(record);

      expect(parsed.extraction.name).toBe('Jane Doe');
      expect(parsed.totalScore).toBe(30);
      expect(parsed.status).toBe('scored');
    });

    it('should ensure identical CVs produce identical hashes', () => {
      const cvContent = 'John Doe\nGraduate\nExperience: 5 years';

      const hash1 = generateCVHashFromBuffer(Buffer.from(cvContent));
      const hash2 = generateCVHashFromBuffer(Buffer.from(cvContent));

      expect(hash1).toBe(hash2);
    });

    it('should ensure different CVs produce different hashes', () => {
      const cv1 = 'John Doe\nGraduate';
      const cv2 = 'Jane Doe\nGraduate';

      const hash1 = generateCVHashFromBuffer(Buffer.from(cv1));
      const hash2 = generateCVHashFromBuffer(Buffer.from(cv2));

      expect(hash1).not.toBe(hash2);
    });
  });
});
