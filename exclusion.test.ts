import { describe, it, expect } from 'vitest';
import {
  extractExclusionCriteria,
  normalizeHealthZone,
  isHealthZoneValid,
  getCanonicalHealthZone,
  ELIGIBLE_HEALTH_ZONES,
} from './exclusion-extractor';
import {
  scoreExclusionCriteria,
  getExclusionSummary,
  batchScoreExclusionCriteria,
  filterAcceptedCandidates,
  getExclusionStatistics,
} from './exclusion-scorer';

describe('Exclusion Extractor', () => {
  describe('Health Zone Normalization', () => {
    it('should normalize uppercase to lowercase', () => {
      const normalized = normalizeHealthZone('MUYA');
      expect(normalized).toBe('MUYA');
    });

    it('should remove accents', () => {
      const normalized = normalizeHealthZone('Kabeya Kamuanga');
      expect(normalized).toBe('KABEYA KAMUANGA');
    });

    it('should normalize spaces', () => {
      const normalized = normalizeHealthZone('Kabeya  Kamuanga');
      expect(normalized).toBe('KABEYA KAMUANGA');
    });

    it('should remove punctuation', () => {
      const normalized = normalizeHealthZone('Muya, DRC');
      expect(normalized).toBe('MUYA DRC');
    });

    it('should handle empty string', () => {
      const normalized = normalizeHealthZone('');
      expect(normalized).toBe('');
    });
  });

  describe('Health Zone Validation', () => {
    it('should validate a correct health zone', () => {
      expect(isHealthZoneValid('Muya')).toBe(true);
      expect(isHealthZoneValid('MUYA')).toBe(true);
      expect(isHealthZoneValid('muya')).toBe(true);
    });

    it('should reject an invalid health zone', () => {
      expect(isHealthZoneValid('InvalidZone')).toBe(false);
      expect(isHealthZoneValid('Paris')).toBe(false);
    });

    it('should validate all 19 eligible zones', () => {
      for (const zone of ELIGIBLE_HEALTH_ZONES) {
        expect(isHealthZoneValid(zone)).toBe(true);
      }
    });

    it('should handle empty string', () => {
      expect(isHealthZoneValid('')).toBe(false);
    });
  });

  describe('Canonical Health Zone', () => {
    it('should return canonical name for valid zone', () => {
      expect(getCanonicalHealthZone('muya')).toBe('Muya');
      expect(getCanonicalHealthZone('MUYA')).toBe('Muya');
      expect(getCanonicalHealthZone('Kabeya Kamuanga')).toBe('Kabeya Kamuanga');
    });

    it('should return null for invalid zone', () => {
      expect(getCanonicalHealthZone('InvalidZone')).toBe(null);
    });

    it('should return null for empty string', () => {
      expect(getCanonicalHealthZone('')).toBe(null);
    });
  });

  describe('Extract Exclusion Criteria', () => {
    it('should extract criteria from minimal CV', () => {
      const cvText = 'My name is John Doe. I am a health worker.';
      const result = extractExclusionCriteria(cvText);

      expect(result.cv_3_references_signed).toBe(0);
      expect(result.motivation_letter_signed).toBe(0);
      expect(result.diploma_copy_present).toBe(0);
      expect(result.supporting_documents_present).toBe(0);
      expect(result.requested_health_zone_present).toBe(0);
    });

    it('should detect signed motivation letter', () => {
      const cvText = `
        Lettre de motivation
        
        Je suis intéressé par ce poste.
        
        Signé: John Doe
      `;
      const result = extractExclusionCriteria(cvText);

      expect(result.motivation_letter_signed).toBe(1);
    });

    it('should detect diploma copy', () => {
      const cvText = `
        Education:
        - Bachelor of Science in Nursing
        - Copie diplôme ci-joint
      `;
      const result = extractExclusionCriteria(cvText);

      expect(result.diploma_copy_present).toBe(1);
    });

    it('should detect supporting documents', () => {
      const cvText = `
        Documents fournis:
        - Attestation de service
        - Ordre de mission
        - Certificat de compétence
      `;
      const result = extractExclusionCriteria(cvText);

      expect(result.supporting_documents_present).toBe(1);
      expect(result.extraction_details.supporting_docs_found.length).toBeGreaterThan(0);
    });

    it('should extract explicit health zone from CV', () => {
      const cvText = `
        Zone de santé demandée: Muya
        
        Je souhaite travailler dans la zone de santé de Muya.
      `;
      const result = extractExclusionCriteria(cvText);

      expect(result.requested_health_zone_present).toBe(1);
      expect(result.requested_health_zone_value).toContain('Muya');
    });

    it('should NOT extract health zone if not explicitly stated', () => {
      const cvText = `
        Experience:
        - Worked in Muya from 2020-2022
        - Worked in Diulu from 2018-2020
      `;
      const result = extractExclusionCriteria(cvText);

      expect(result.requested_health_zone_present).toBe(0);
    });

    it('should extract health zone from motivation letter', () => {
      const cvText = `
        Lettre de motivation
        
        Je demande à être affecté dans la zone de santé de Kasansa.
      `;
      const result = extractExclusionCriteria(cvText);

      expect(result.requested_health_zone_present).toBe(1);
      expect(result.requested_health_zone_value).toContain('Kasansa');
    });

    it('should handle document metadata', () => {
      const cvText = 'Basic CV';
      const metadata = {
        hasMotivationLetter: true,
        motivationLetterSigned: true,
        hasDiplomaCopy: true,
        supportingDocuments: [
          { type: 'Attestation', name: 'Service Certificate', signed: true },
        ],
      };

      const result = extractExclusionCriteria(cvText, metadata);

      expect(result.motivation_letter_signed).toBe(1);
      expect(result.diploma_copy_present).toBe(1);
      expect(result.supporting_documents_present).toBe(1);
    });
  });
});

describe('Exclusion Scorer', () => {
  describe('Decision Cases', () => {
    it('Case A: No health zone indicated → REJECT', () => {
      const criteria = {
        cv_3_references_signed: 1,
        motivation_letter_signed: 1,
        diploma_copy_present: 1,
        supporting_documents_present: 1,
        requested_health_zone_present: 0,
        requested_health_zone_value: '',
      };

      const result = scoreExclusionCriteria('John Doe', criteria);

      expect(result.exclusion_ok).toBe('KO');
      expect(result.decision_case).toBe('A');
      expect(result.exclusion_comment).toContain('health zone was not indicated');
    });

    it('Case B: Health zone indicated but invalid → REJECT', () => {
      const criteria = {
        cv_3_references_signed: 1,
        motivation_letter_signed: 1,
        diploma_copy_present: 1,
        supporting_documents_present: 1,
        requested_health_zone_present: 1,
        requested_health_zone_value: 'InvalidZone',
      };

      const result = scoreExclusionCriteria('John Doe', criteria);

      expect(result.exclusion_ok).toBe('KO');
      expect(result.decision_case).toBe('B');
      expect(result.requested_health_zone_valid).toBe(0);
      expect(result.exclusion_comment).toContain('not eligible');
    });

    it('Case C: Health zone valid + exclusion_score >= 3 → ACCEPT', () => {
      const criteria = {
        cv_3_references_signed: 1,
        motivation_letter_signed: 1,
        diploma_copy_present: 1,
        supporting_documents_present: 0,
        requested_health_zone_present: 1,
        requested_health_zone_value: 'Muya',
      };

      const result = scoreExclusionCriteria('John Doe', criteria);

      expect(result.exclusion_ok).toBe('OK');
      expect(result.decision_case).toBe('C');
      expect(result.exclusion_score).toBe(3);
      expect(result.requested_health_zone_valid).toBe(1);
    });

    it('Case D: Health zone valid + exclusion_score < 3 → REJECT', () => {
      const criteria = {
        cv_3_references_signed: 1,
        motivation_letter_signed: 1,
        diploma_copy_present: 0,
        supporting_documents_present: 0,
        requested_health_zone_present: 1,
        requested_health_zone_value: 'Kasansa',
      };

      const result = scoreExclusionCriteria('John Doe', criteria);

      expect(result.exclusion_ok).toBe('KO');
      expect(result.decision_case).toBe('D');
      expect(result.exclusion_score).toBe(2);
      expect(result.requested_health_zone_valid).toBe(1);
      expect(result.exclusion_comment).toContain('below minimum threshold');
    });
  });

  describe('Exclusion Score Calculation', () => {
    it('should calculate score as sum of criteria', () => {
      const criteria = {
        cv_3_references_signed: 1,
        motivation_letter_signed: 1,
        diploma_copy_present: 1,
        supporting_documents_present: 1,
        requested_health_zone_present: 1,
        requested_health_zone_value: 'Muya',
      };

      const result = scoreExclusionCriteria('John Doe', criteria);

      expect(result.exclusion_score).toBe(4);
    });

    it('should calculate score correctly with partial criteria', () => {
      const criteria = {
        cv_3_references_signed: 0,
        motivation_letter_signed: 1,
        diploma_copy_present: 1,
        supporting_documents_present: 0,
        requested_health_zone_present: 1,
        requested_health_zone_value: 'Muya',
      };

      const result = scoreExclusionCriteria('John Doe', criteria);

      expect(result.exclusion_score).toBe(2);
    });
  });

  describe('Health Zone Validation in Scoring', () => {
    it('should validate health zone correctly', () => {
      const criteria = {
        cv_3_references_signed: 1,
        motivation_letter_signed: 1,
        diploma_copy_present: 1,
        supporting_documents_present: 0,
        requested_health_zone_present: 1,
        requested_health_zone_value: 'MUYA',
      };

      const result = scoreExclusionCriteria('John Doe', criteria);

      expect(result.requested_health_zone_valid).toBe(1);
      expect(result.exclusion_ok).toBe('OK');
    });

    it('should handle zone normalization in validation', () => {
      const criteria = {
        cv_3_references_signed: 1,
        motivation_letter_signed: 1,
        diploma_copy_present: 1,
        supporting_documents_present: 0,
        requested_health_zone_present: 1,
        requested_health_zone_value: 'kabeya kamuanga',
      };

      const result = scoreExclusionCriteria('John Doe', criteria);

      expect(result.requested_health_zone_valid).toBe(1);
      expect(result.exclusion_ok).toBe('OK');
    });
  });

  describe('Batch Processing', () => {
    it('should score multiple candidates', () => {
      const candidates = [
        {
          name: 'John Doe',
          criteria: {
            cv_3_references_signed: 1,
            motivation_letter_signed: 1,
            diploma_copy_present: 1,
            supporting_documents_present: 0,
            requested_health_zone_present: 1,
            requested_health_zone_value: 'Muya',
          },
        },
        {
          name: 'Jane Smith',
          criteria: {
            cv_3_references_signed: 0,
            motivation_letter_signed: 0,
            diploma_copy_present: 0,
            supporting_documents_present: 0,
            requested_health_zone_present: 0,
            requested_health_zone_value: '',
          },
        },
      ];

      const results = batchScoreExclusionCriteria(candidates);

      expect(results).toHaveLength(2);
      expect(results[0].exclusion_ok).toBe('OK');
      expect(results[1].exclusion_ok).toBe('KO');
    });
  });

  describe('Filter Accepted Candidates', () => {
    it('should filter only accepted candidates', () => {
      const results = [
        {
          candidate_name: 'John Doe',
          requested_health_zone_value: 'Muya',
          cv_3_references_signed: 1,
          motivation_letter_signed: 1,
          diploma_copy_present: 1,
          supporting_documents_present: 0,
          requested_health_zone_present: 1,
          requested_health_zone_valid: 1,
          exclusion_score: 3,
          exclusion_ok: 'OK' as const,
          exclusion_comment: 'Accepted',
          decision_case: 'C' as const,
        },
        {
          candidate_name: 'Jane Smith',
          requested_health_zone_value: '',
          cv_3_references_signed: 0,
          motivation_letter_signed: 0,
          diploma_copy_present: 0,
          supporting_documents_present: 0,
          requested_health_zone_present: 0,
          requested_health_zone_valid: 0,
          exclusion_score: 0,
          exclusion_ok: 'KO' as const,
          exclusion_comment: 'Rejected',
          decision_case: 'A' as const,
        },
      ];

      const accepted = filterAcceptedCandidates(results);

      expect(accepted).toHaveLength(1);
      expect(accepted[0].candidate_name).toBe('John Doe');
    });
  });

  describe('Exclusion Statistics', () => {
    it('should calculate statistics correctly', () => {
      const results = [
        {
          candidate_name: 'John Doe',
          requested_health_zone_value: 'Muya',
          cv_3_references_signed: 1,
          motivation_letter_signed: 1,
          diploma_copy_present: 1,
          supporting_documents_present: 0,
          requested_health_zone_present: 1,
          requested_health_zone_valid: 1,
          exclusion_score: 3,
          exclusion_ok: 'OK' as const,
          exclusion_comment: 'Accepted',
          decision_case: 'C' as const,
        },
        {
          candidate_name: 'Jane Smith',
          requested_health_zone_value: '',
          cv_3_references_signed: 0,
          motivation_letter_signed: 0,
          diploma_copy_present: 0,
          supporting_documents_present: 0,
          requested_health_zone_present: 0,
          requested_health_zone_valid: 0,
          exclusion_score: 0,
          exclusion_ok: 'KO' as const,
          exclusion_comment: 'Rejected',
          decision_case: 'A' as const,
        },
      ];

      const stats = getExclusionStatistics(results);

      expect(stats.total).toBe(2);
      expect(stats.accepted).toBe(1);
      expect(stats.rejected).toBe(1);
      expect(stats.acceptance_rate).toBe(50);
      expect(stats.caseDistribution.A).toBe(1);
      expect(stats.caseDistribution.C).toBe(1);
    });
  });

  describe('Exclusion Summary', () => {
    it('should generate readable summary', () => {
      const result = {
        candidate_name: 'John Doe',
        requested_health_zone_value: 'Muya',
        cv_3_references_signed: 1,
        motivation_letter_signed: 1,
        diploma_copy_present: 1,
        supporting_documents_present: 0,
        requested_health_zone_present: 1,
        requested_health_zone_valid: 1,
        exclusion_score: 3,
        exclusion_ok: 'OK' as const,
        exclusion_comment: 'Exclusion criteria accepted',
        decision_case: 'C' as const,
      };

      const summary = getExclusionSummary(result);

      expect(summary).toContain('John Doe');
      expect(summary).toContain('ACCEPTED');
      expect(summary).toContain('Case: C');
      expect(summary).toContain('Exclusion Score: 3/4');
    });
  });
});
