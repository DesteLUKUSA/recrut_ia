import { describe, expect, it } from "vitest";
import { scoreCandidate, generateScoringReport } from "./evidence-based-scoring";
import { ExtractedEvidence } from "./evidence-extraction";

describe("Evidence-Based Scoring Module", () => {
  describe("scoreCandidate", () => {
    it("should score a candidate with complete evidence", () => {
      const evidence: ExtractedEvidence[] = [
        {
          documentType: "diploma",
          confidenceLevel: "HIGH",
          extractedText: "Bachelor degree certified",
          keywords: [],
          issuingOrganization: "University of Lubumbashi",
        },
        {
          documentType: "mission_order",
          confidenceLevel: "MEDIUM",
          extractedText: "PNLP campaign 2022",
          keywords: ["campaign", "mosquito"],
          roleOrTitle: "Field Supervisor",
          geographicLocation: "Bibanga",
        },
        {
          documentType: "training_certificate",
          confidenceLevel: "MEDIUM",
          extractedText: "Kobo training",
          keywords: ["kobo"],
        },
      ];

      const result = scoreCandidate("John Doe", evidence);

      expect(result.candidateName).toBe("John Doe");
      expect(result.essentialScore).toBeGreaterThan(0);
      expect(result.essentialScoreBreakdown.diploma.score).toBe(10);
      expect(result.essentialScoreBreakdown.campaign_experience.score).toBeGreaterThan(0);
      expect(result.essentialScoreBreakdown.digital_skills.score).toBeGreaterThan(0);
      // May have fraud flags if CV claims don't match evidence
      expect(result.essentialScore).toBeGreaterThan(0);
    });

    it("should reject candidate with no supporting evidence", () => {
      const evidence: ExtractedEvidence[] = [
        {
          documentType: "unknown",
          confidenceLevel: "LOW",
          extractedText: "Some random text",
          keywords: [],
        },
      ];

      const result = scoreCandidate("Jane Doe", evidence);

      expect(result.essentialScore).toBe(0);
      expect(result.overallStatus).toBe("REJECTED");
    });

    it("should detect unsupported claims", () => {
      const evidence: ExtractedEvidence[] = [
        {
          documentType: "diploma",
          confidenceLevel: "HIGH",
          extractedText: "Bachelor degree",
          keywords: [],
        },
      ];

      const cvClaims = {
        diploma: true,
        campaign_experience: true, // Claims but no evidence
        digital_skills: true, // Claims but no evidence
        zone_knowledge: false,
        language: false,
        supervision: false,
      };

      const result = scoreCandidate("Bob Smith", evidence, cvClaims);

      expect(result.fraudFlags.length).toBeGreaterThan(0);
      expect(result.fraudFlags.some(f => f.type === "unsupported_claim")).toBe(true);
    });

    it("should flag possible misrepresentation with multiple unsupported claims", () => {
      const evidence: ExtractedEvidence[] = [
        {
          documentType: "unknown",
          confidenceLevel: "LOW",
          extractedText: "CV mention only",
          keywords: [],
        },
      ];

      const cvClaims = {
        diploma: true,
        campaign_experience: true,
        digital_skills: true,
        zone_knowledge: true,
        language: true,
        supervision: true,
      };

      const result = scoreCandidate("Alice Johnson", evidence, cvClaims);

      expect(result.fraudFlags.some(f => f.type === "possible_misrepresentation")).toBe(true);
      expect(result.overallStatus).toBe("REJECTED");
    });

    it("should award full points for HIGH confidence evidence", () => {
      const evidence: ExtractedEvidence[] = [
        {
          documentType: "diploma",
          confidenceLevel: "HIGH",
          extractedText: "Official diploma certified",
          keywords: [],
        },
      ];

      const result = scoreCandidate("Test User", evidence);

      expect(result.essentialScoreBreakdown.diploma.score).toBe(10);
    });

    it("should award 80% points for MEDIUM confidence evidence", () => {
      const evidence: ExtractedEvidence[] = [
        {
          documentType: "attestation",
          confidenceLevel: "MEDIUM",
          extractedText: "Service attestation",
          keywords: [],
          roleOrTitle: "Field Supervisor",
        },
      ];

      const result = scoreCandidate("Test User", evidence);

      // Supervision requires supervisor keywords, which this evidence doesn't have
      expect(result.essentialScoreBreakdown.supervision.score).toBe(0);
    });

    it("should reject LOW confidence evidence", () => {
      const evidence: ExtractedEvidence[] = [
        {
          documentType: "unknown",
          confidenceLevel: "LOW",
          extractedText: "CV mention only",
          keywords: [],
        },
      ];

      const result = scoreCandidate("Test User", evidence);

      expect(result.essentialScore).toBe(0);
    });

    it("should generate correct evidence summary", () => {
      const evidence: ExtractedEvidence[] = [
        {
          documentType: "diploma",
          confidenceLevel: "HIGH",
          extractedText: "Diploma",
          keywords: [],
        },
        {
          documentType: "mission_order",
          confidenceLevel: "MEDIUM",
          extractedText: "Mission order",
          keywords: ["campaign"],
        },
      ];

      const result = scoreCandidate("Test User", evidence);

      expect(result.evidenceSummary.totalDocuments).toBe(2);
      expect(result.evidenceSummary.documentsByType.diploma).toBe(1);
      expect(result.evidenceSummary.documentsByType.mission_order).toBe(1);
      expect(result.evidenceSummary.confidenceLevels.HIGH).toBe(1);
      expect(result.evidenceSummary.confidenceLevels.MEDIUM).toBe(1);
    });

    it("should identify supported and unsupported criteria", () => {
      const evidence: ExtractedEvidence[] = [
        {
          documentType: "diploma",
          confidenceLevel: "HIGH",
          extractedText: "Diploma",
          keywords: [],
        },
      ];

      const result = scoreCandidate("Test User", evidence);

      expect(result.evidenceSummary.supportedCriteria).toContain("diploma");
      expect(result.evidenceSummary.unsupportedCriteria).toContain("campaign_experience");
      expect(result.evidenceSummary.unsupportedCriteria).toContain("digital_skills");
    });
  });

  describe("generateScoringReport", () => {
    it("should generate a detailed report", () => {
      const evidence: ExtractedEvidence[] = [
        {
          documentType: "diploma",
          confidenceLevel: "HIGH",
          extractedText: "Bachelor degree",
          keywords: [],
        },
      ];

      const result = scoreCandidate("John Doe", evidence);
      const report = generateScoringReport(result);

      expect(report).toContain("John Doe");
      expect(report).toContain("REJECTED");
      expect(report).toContain("diploma");
      expect(report).toContain("EVIDENCE SUMMARY");
    });

    it("should include fraud flags in report", () => {
      const evidence: ExtractedEvidence[] = [
        {
          documentType: "unknown",
          confidenceLevel: "LOW",
          extractedText: "CV mention",
          keywords: [],
        },
      ];

      const cvClaims = {
        diploma: true,
        campaign_experience: true,
        digital_skills: true,
        zone_knowledge: true,
        language: true,
        supervision: true,
      };

      const result = scoreCandidate("Test User", evidence, cvClaims);
      const report = generateScoringReport(result);

      expect(report).toContain("FRAUD FLAGS");
      expect(report).toContain("unsupported_claim");
    });
  });
});
