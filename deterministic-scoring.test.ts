import { describe, it, expect } from 'vitest';
import {
  scoreDiploma,
  scoreCampaignExperience,
  scoreDigitalSkills,
  scoreZoneKnowledge,
  scoreLocalLanguage,
  scoreSupervision,
  computeScoreBreakdown,
  detectFraudFlags,
} from './deterministic-scoring';

describe('Deterministic Scoring Module', () => {
  describe('scoreDiploma', () => {
    it('should score 10 points when diploma proof exists', () => {
      const result = scoreDiploma(true, 'Graduate', 10);
      expect(result.score).toBe(10);
      expect(result.confidence).toBe('HIGH');
      expect(result.isScored).toBe(true);
    });

    it('should score 0 points when diploma mentioned but no proof', () => {
      const result = scoreDiploma(false, 'Graduate', 10);
      expect(result.score).toBe(0);
      expect(result.confidence).toBe('LOW');
      expect(result.isScored).toBe(false);
    });

    it('should score 0 points when no diploma information', () => {
      const result = scoreDiploma(false, '', 0);
      expect(result.score).toBe(0);
      expect(result.confidence).toBe('LOW');
      expect(result.isScored).toBe(false);
    });

    it('should cap score at max value of 10', () => {
      const result = scoreDiploma(true, 'Graduate', 15);
      expect(result.score).toBe(10);
    });
  });

  describe('scoreCampaignExperience', () => {
    it('should score 20 points with mission order', () => {
      const result = scoreCampaignExperience(true, false, false, true, 20);
      expect(result.score).toBe(20);
      expect(result.confidence).toBe('HIGH');
      expect(result.isScored).toBe(true);
    });

    it('should score 0 points with keywords but no supporting document', () => {
      const result = scoreCampaignExperience(false, false, false, true, 20);
      expect(result.score).toBe(0);
      expect(result.confidence).toBe('LOW');
      expect(result.isScored).toBe(false);
    });

    it('should score 0 points with no campaign information', () => {
      const result = scoreCampaignExperience(false, false, false, false, 0);
      expect(result.score).toBe(0);
      expect(result.isScored).toBe(false);
    });

    it('should score with project certificate', () => {
      const result = scoreCampaignExperience(false, true, false, false, 15);
      expect(result.score).toBe(15);
      expect(result.isScored).toBe(true);
    });

    it('should score with employment contract', () => {
      const result = scoreCampaignExperience(false, false, true, false, 18);
      expect(result.score).toBe(18);
      expect(result.isScored).toBe(true);
    });

    it('should cap score at max value of 20', () => {
      const result = scoreCampaignExperience(true, false, false, false, 25);
      expect(result.score).toBe(20);
    });
  });

  describe('scoreDigitalSkills', () => {
    it('should score 15 points with training certificate', () => {
      const result = scoreDigitalSkills(true, false, false, true, 15);
      expect(result.score).toBe(15);
      expect(result.confidence).toBe('HIGH');
      expect(result.isScored).toBe(true);
    });

    it('should score 0 points with tools mentioned but no certificate', () => {
      const result = scoreDigitalSkills(false, false, false, true, 15);
      expect(result.score).toBe(0);
      expect(result.confidence).toBe('LOW');
      expect(result.isScored).toBe(false);
    });

    it('should score with mission order mentioning tools', () => {
      const result = scoreDigitalSkills(false, true, false, false, 12);
      expect(result.score).toBe(12);
      expect(result.isScored).toBe(true);
    });

    it('should score with project documentation', () => {
      const result = scoreDigitalSkills(false, false, true, false, 14);
      expect(result.score).toBe(14);
      expect(result.isScored).toBe(true);
    });

    it('should cap score at max value of 15', () => {
      const result = scoreDigitalSkills(true, false, false, false, 20);
      expect(result.score).toBe(15);
    });
  });

  describe('scoreZoneKnowledge', () => {
    it('should score 10 points with zone in mission order', () => {
      const result = scoreZoneKnowledge('Muya', true, false, false, 10);
      expect(result.score).toBe(10);
      expect(result.confidence).toBe('HIGH');
      expect(result.isScored).toBe(true);
    });

    it('should score 0 points when zone not in any document', () => {
      const result = scoreZoneKnowledge('Muya', false, false, false, 10);
      expect(result.score).toBe(0);
      expect(result.confidence).toBe('LOW');
      expect(result.isScored).toBe(false);
    });

    it('should score with zone in contract', () => {
      const result = scoreZoneKnowledge('Diulu', false, true, false, 10);
      expect(result.score).toBe(10);
      expect(result.isScored).toBe(true);
    });

    it('should score with zone in project report', () => {
      const result = scoreZoneKnowledge('Kabeya-Kamuanga', false, false, true, 8);
      expect(result.score).toBe(8);
      expect(result.isScored).toBe(true);
    });

    it('should cap score at max value of 10', () => {
      const result = scoreZoneKnowledge('Muya', true, false, false, 15);
      expect(result.score).toBe(10);
    });
  });

  describe('scoreLocalLanguage', () => {
    it('should score with 2 documents', () => {
      const result = scoreLocalLanguage(
        ['Tshiluba', 'Swahili'],
        true,
        true,
        false,
        10
      );
      expect(result.score).toBe(10);
      expect(result.confidence).toBe('HIGH');
      expect(result.isScored).toBe(true);
    });

    it('should score with field mission document and languages found', () => {
      const result = scoreLocalLanguage(
        ['Lingala'],
        true,
        false,
        false,
        8
      );
      expect(result.score).toBe(8);
      expect(result.confidence).toBe('HIGH');
      expect(result.isScored).toBe(true);
    });

    it('should score with single document (eligible language verified)', () => {
      const result = scoreLocalLanguage(
        ['Tshiluba'],
        false,
        true,
        false,
        7
      );
      // extractedLanguageScore = 7, verified = true, so score = min(7, 10) = 7
      expect(result.score).toBe(7);
      expect(result.confidence).toBe('HIGH');
      expect(result.isScored).toBe(true);
    });

    it('should score 5 (partial) when eligible language but no document support', () => {
      const result = scoreLocalLanguage(
        ['Swahili'],
        false,
        false,
        false,
        10
      );
      expect(result.score).toBe(5); // Partial score: eligible language in CV only
      expect(result.confidence).toBe('LOW');
      expect(result.isScored).toBe(true);
    });

    it('should score 0 when no eligible language found', () => {
      const result = scoreLocalLanguage(
        ['Français', 'Anglais'],
        false,
        false,
        false,
        10
      );
      expect(result.score).toBe(0);
      expect(result.confidence).toBe('LOW');
      expect(result.isScored).toBe(false);
    });

    it('should cap score at max value of 10', () => {
      const result = scoreLocalLanguage(
        ['Tshiluba'],
        true,
        true,
        false,
        15
      );
      expect(result.score).toBe(10);
    });
  });

  describe('scoreSupervision', () => {
    it('should score 10 points with mission order indicating supervisor role', () => {
      const result = scoreSupervision(true, false, false, true, 10);
      expect(result.score).toBe(10);
      expect(result.confidence).toBe('HIGH');
      expect(result.isScored).toBe(true);
    });

    it('should score 0 points when supervisor mentioned but no document', () => {
      const result = scoreSupervision(false, false, false, true, 10);
      expect(result.score).toBe(0);
      expect(result.confidence).toBe('LOW');
      expect(result.isScored).toBe(false);
    });

    it('should score with contract specifying leadership', () => {
      const result = scoreSupervision(false, true, false, false, 9);
      expect(result.score).toBe(9);
      expect(result.isScored).toBe(true);
    });

    it('should score with supervision attestation', () => {
      const result = scoreSupervision(false, false, true, false, 8);
      expect(result.score).toBe(8);
      expect(result.isScored).toBe(true);
    });

    it('should cap score at max value of 10', () => {
      const result = scoreSupervision(true, false, false, false, 15);
      expect(result.score).toBe(10);
    });
  });

  describe('computeScoreBreakdown', () => {
    it('should compute total score from all criteria', () => {
      const extractedData = {
        hasDiplomaProof: true,
        educationLevel: 'Graduate',
        diplomaScore: 10,
        hasMissionOrder: true,
        campaignExpScore: 20,
        hasTrainingCertificate: true,
        digitalSkillsScore: 15,
        zoneSante: 'Muya',
        zoneInMissionOrder: true,
        zoneKnowledgeScore: 10,
        languages: ['Tshiluba'],
        hasFieldMissionDocument: true,
        languageScore: 10,
        hasMissionOrderWithSupervisorRole: true,
        supervisionScore: 10,
      };

      const breakdown = computeScoreBreakdown(extractedData);
      expect(breakdown.totalScore).toBe(75);
      expect(breakdown.maxScore).toBe(75);
      expect(breakdown.diploma.isScored).toBe(true);
      expect(breakdown.campaignExperience.isScored).toBe(true);
    });

    it('should handle missing evidence correctly', () => {
      const extractedData = {
        hasDiplomaProof: false,
        diplomaScore: 10,
        hasMissionOrder: false,
        campaignExpScore: 20,
        hasTrainingCertificate: false,
        digitalSkillsScore: 15,
        zoneSante: '',
        zoneKnowledgeScore: 0,
        languages: [],
        languageScore: 0,
        hasMissionOrderWithSupervisorRole: false,
        supervisionScore: 10,
      };

      const breakdown = computeScoreBreakdown(extractedData);
      expect(breakdown.totalScore).toBe(0);
      expect(breakdown.diploma.isScored).toBe(false);
      expect(breakdown.campaignExperience.isScored).toBe(false);
    });

    it('should compute correct max score', () => {
      const extractedData = {
        hasDiplomaProof: true,
        educationLevel: 'Graduate',
        diplomaScore: 10,
        hasMissionOrder: true,
        campaignExpScore: 20,
        hasTrainingCertificate: true,
        digitalSkillsScore: 15,
        zoneSante: 'Muya',
        zoneInMissionOrder: true,
        zoneKnowledgeScore: 10,
        languages: ['Tshiluba'],
        hasFieldMissionDocument: true,
        languageScore: 10,
        hasMissionOrderWithSupervisorRole: true,
        supervisionScore: 10,
      };

      const breakdown = computeScoreBreakdown(extractedData);
      expect(breakdown.maxScore).toBe(10 + 20 + 15 + 10 + 10 + 10);
    });
  });

  describe('detectFraudFlags', () => {
    it('should flag unsupported diploma claim', () => {
      const extractedData = {
        diplomaScore: 10,
        campaignExpScore: 0,
        digitalSkillsScore: 0,
        zoneKnowledgeScore: 0,
        languageScore: 0,
        supervisionScore: 0,
      };

      const breakdown = computeScoreBreakdown(extractedData);
      const flags = detectFraudFlags(extractedData, breakdown);

      expect(flags.unsupportedClaims.length).toBeGreaterThan(0);
      expect(flags.unsupportedClaims[0]).toContain('Diploma');
    });

    it('should flag multiple unsupported claims', () => {
      const extractedData = {
        diplomaScore: 10,
        campaignExpScore: 20,
        digitalSkillsScore: 15,
        zoneKnowledgeScore: 0,
        languageScore: 0,
        supervisionScore: 10,
      };

      const breakdown = computeScoreBreakdown(extractedData);
      const flags = detectFraudFlags(extractedData, breakdown);

      expect(flags.unsupportedClaims.length).toBeGreaterThanOrEqual(3);
      expect(flags.possibleMisrepresentation).toBe(true);
    });

    it('should not flag when all claims supported', () => {
      const extractedData = {
        hasDiplomaProof: true,
        educationLevel: 'Graduate',
        diplomaScore: 10,
        hasMissionOrder: true,
        campaignExpScore: 20,
        hasTrainingCertificate: true,
        digitalSkillsScore: 15,
        zoneSante: 'Muya',
        zoneInMissionOrder: true,
        zoneKnowledgeScore: 10,
        languages: ['Tshiluba'],
        hasFieldMissionDocument: true,
        languageScore: 10,
        hasMissionOrderWithSupervisorRole: true,
        supervisionScore: 10,
      };

      const breakdown = computeScoreBreakdown(extractedData);
      const flags = detectFraudFlags(extractedData, breakdown);

      expect(flags.unsupportedClaims.length).toBe(0);
      expect(flags.possibleMisrepresentation).toBe(false);
      expect(flags.flagCount).toBe(0);
    });

    it('should flag unsupported campaign experience', () => {
      const extractedData = {
        campaignExpScore: 20,
        hasMissionOrder: false,
        hasProjectCertificate: false,
        hasEmploymentContract: false,
      };

      const breakdown = computeScoreBreakdown(extractedData);
      const flags = detectFraudFlags(extractedData, breakdown);

      expect(flags.unsupportedClaims.some(c => c.includes('Campaign'))).toBe(true);
    });

    it('should flag unsupported digital skills', () => {
      const extractedData = {
        digitalSkillsScore: 15,
        hasTrainingCertificate: false,
        hasMissionOrderWithTools: false,
        hasProjectDocumentation: false,
      };

      const breakdown = computeScoreBreakdown(extractedData);
      const flags = detectFraudFlags(extractedData, breakdown);

      expect(flags.unsupportedClaims.some(c => c.includes('Digital'))).toBe(true);
    });

    it('should flag unsupported supervision experience', () => {
      const extractedData = {
        supervisionScore: 10,
        hasMissionOrderWithSupervisorRole: false,
        hasContractWithLeadership: false,
        hasSupervisionAttestation: false,
      };

      const breakdown = computeScoreBreakdown(extractedData);
      const flags = detectFraudFlags(extractedData, breakdown);

      expect(flags.unsupportedClaims.some(c => c.includes('Supervision'))).toBe(true);
    });
  });

  describe('Evidence transparency', () => {
    it('should provide evidence details for each scored criterion', () => {
      const extractedData = {
        hasDiplomaProof: true,
        educationLevel: 'Graduate',
        diplomaScore: 10,
        hasMissionOrder: true,
        campaignExpScore: 20,
        hasTrainingCertificate: true,
        digitalSkillsScore: 15,
        zoneSante: 'Muya',
        zoneInMissionOrder: true,
        zoneKnowledgeScore: 10,
        languages: ['Tshiluba'],
        hasFieldMissionDocument: true,
        languageScore: 10,
        hasMissionOrderWithSupervisorRole: true,
        supervisionScore: 10,
      };

      const breakdown = computeScoreBreakdown(extractedData);

      expect(breakdown.diploma.evidence).toContain('Diploma');
      expect(breakdown.campaignExperience.evidence).toContain('mission order');
      expect(breakdown.digitalSkills.evidence).toContain('training certificate');
      expect(breakdown.zoneKnowledge.evidence).toContain('Muya');
      expect(breakdown.localLanguage.evidence).toContain('Tshiluba');
      expect(breakdown.supervision.evidence).toContain('mission order');
    });

    it('should show confidence levels for each criterion', () => {
      const extractedData = {
        hasDiplomaProof: true,
        educationLevel: 'Graduate',
        diplomaScore: 10,
        hasMissionOrder: false,
        campaignExpScore: 20,
        hasTrainingCertificate: false,
        digitalSkillsScore: 0,
      };

      const breakdown = computeScoreBreakdown(extractedData);

      expect(breakdown.diploma.confidence).toBe('HIGH');
      expect(breakdown.campaignExperience.confidence).toBe('LOW');
      expect(breakdown.digitalSkills.confidence).toBe('LOW');
    });
  });
});
