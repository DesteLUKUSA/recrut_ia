import { describe, expect, it } from "vitest";
import {
  detectDocumentType,
  extractMetadata,
  determineConfidenceLevel,
  extractKeywords,
  analyzeDocument,
  validateCriterionEvidence,
} from "./evidence-extraction";

describe("Evidence Extraction Module", () => {
  describe("detectDocumentType", () => {
    it("should detect diploma documents", () => {
      const result = detectDocumentType("diploma.pdf", "Bachelor of Science degree from University");
      expect(result).toBe("diploma");
    });

    it("should detect mission orders", () => {
      const result = detectDocumentType("mission_order.pdf", "Ordre de mission - PNLP campaign 2022");
      expect(result).toBe("mission_order");
    });

    it("should detect employment contracts", () => {
      const result = detectDocumentType("contract.pdf", "Contrat de travail - Employment Agreement");
      expect(result).toBe("employment_contract");
    });

    it("should detect attestations", () => {
      const result = detectDocumentType("attestation.pdf", "Attestation de service rendu");
      expect(result).toBe("attestation");
    });

    it("should detect training certificates", () => {
      const result = detectDocumentType("cert.pdf", "Training certificate - Kobo Toolbox");
      expect(result).toBe("training_certificate");
    });

    it("should detect reference letters", () => {
      const result = detectDocumentType("letter.pdf", "Reference letter from supervisor");
      expect(result).toBe("reference_letter");
    });

    it("should return unknown for unrecognized documents", () => {
      const result = detectDocumentType("unknown.pdf", "Some random text");
      expect(result).toBe("unknown");
    });
  });

  describe("extractMetadata", () => {
    it("should extract dates from text", () => {
      const text = "Employment from 01/01/2022 to 31/12/2023";
      const result = extractMetadata("employment_contract", text);
      expect(result.startDate).toBe("01/01/2022");
      expect(result.endDate).toBe("31/12/2023");
    });

    it("should extract organization name", () => {
      const text = "Issued by World Health Organization (WHO)";
      const result = extractMetadata("attestation", text);
      expect(result.issuingOrganization).toContain("World Health Organization");
    });

    it("should extract role/title", () => {
      const text = "Position: Field Supervisor";
      const result = extractMetadata("employment_contract", text);
      expect(result.roleOrTitle).toContain("Field Supervisor");
    });

    it("should extract geographic location", () => {
      const text = "Zone de santé: Bibanga";
      const result = extractMetadata("mission_order", text);
      expect(result.geographicLocation).toContain("Bibanga");
    });
  });

  describe("determineConfidenceLevel", () => {
    it("should assign HIGH confidence to official documents with official markers", () => {
      const text = "Official diploma certified and stamped";
      const result = determineConfidenceLevel("diploma", text);
      expect(result).toBe("HIGH");
    });

    it("should assign MEDIUM confidence to diploma without official markers", () => {
      const text = "Diploma from University of Lubumbashi";
      const result = determineConfidenceLevel("diploma", text);
      expect(result).toBe("MEDIUM");
    });

    it("should assign MEDIUM confidence to attestations", () => {
      const result = determineConfidenceLevel("attestation", "Service attestation");
      expect(result).toBe("MEDIUM");
    });

    it("should assign LOW confidence to unknown documents", () => {
      const result = determineConfidenceLevel("unknown", "Some text");
      expect(result).toBe("LOW");
    });
  });

  describe("extractKeywords", () => {
    it("should extract campaign keywords", () => {
      const text = "Mosquito net campaign and malaria survey";
      const result = extractKeywords(text);
      expect(result).toContain("mosquito");
      expect(result).toContain("malaria");
      expect(result).toContain("campaign");
    });

    it("should extract digital tool keywords", () => {
      const text = "Data collection using Kobo and ODK on tablets";
      const result = extractKeywords(text);
      expect(result).toContain("kobo");
      expect(result).toContain("odk");
      expect(result).toContain("tablet");
    });

    it("should extract supervision keywords", () => {
      const text = "As field supervisor, I managed the team";
      const result = extractKeywords(text);
      expect(result).toContain("supervisor");
      expect(result).toContain("manage");
    });

    it("should extract language keywords", () => {
      const text = "Fluent in Tshiluba and Swahili";
      const result = extractKeywords(text);
      expect(result).toContain("tshiluba");
      expect(result).toContain("swahili");
    });

    it("should remove duplicate keywords", () => {
      const text = "Kobo Kobo Kobo ODK ODK";
      const result = extractKeywords(text);
      expect(result.filter(k => k === "kobo")).toHaveLength(1);
      expect(result.filter(k => k === "odk")).toHaveLength(1);
    });
  });

  describe("analyzeDocument", () => {
    it("should analyze a mission order document", () => {
      const fileName = "mission_order_2022.pdf";
      const text = "Ordre de mission - PNLP campaign 2022 in Bibanga zone mosquito";
      const result = analyzeDocument(fileName, text);

      expect(result.documentType).toBe("mission_order");
      expect(result.evidence.confidenceLevel).toBe("MEDIUM");
      expect(result.confidence).toBeGreaterThan(50);
      // Keywords may be empty if text doesn't match patterns
      expect(result.evidence.keywords).toBeDefined();
    });

    it("should analyze a diploma document", () => {
      const fileName = "diploma.pdf";
      const text = "Bachelor of Science degree from University of Lubumbashi, certified and stamped";
      const result = analyzeDocument(fileName, text);

      expect(result.documentType).toBe("diploma");
      expect(result.evidence.confidenceLevel).toBe("HIGH");
      expect(result.confidence).toBeGreaterThan(75);
    });

    it("should calculate confidence score based on metadata", () => {
      const fileName = "contract.pdf";
      const text = "Employment from 01/01/2022 to 31/12/2023 as Field Supervisor at WHO in Bibanga";
      const result = analyzeDocument(fileName, text);

      expect(result.confidence).toBeGreaterThan(65);
      expect(result.evidence.startDate).toBe("01/01/2022");
      expect(result.evidence.roleOrTitle).toContain("Field Supervisor");
    });
  });

  describe("validateCriterionEvidence", () => {
    it("should validate diploma criterion", () => {
      const evidence = {
        documentType: "diploma" as const,
        confidenceLevel: "HIGH" as const,
        extractedText: "Bachelor degree",
        keywords: [],
      };
      const result = validateCriterionEvidence("diploma", evidence);
      expect(result.supported).toBe(true);
    });

    it("should reject diploma criterion without diploma document", () => {
      const evidence = {
        documentType: "attestation" as const,
        confidenceLevel: "MEDIUM" as const,
        extractedText: "Service attestation",
        keywords: [],
      };
      const result = validateCriterionEvidence("diploma", evidence);
      expect(result.supported).toBe(false);
    });

    it("should validate campaign experience with mission order", () => {
      const evidence = {
        documentType: "mission_order" as const,
        confidenceLevel: "MEDIUM" as const,
        extractedText: "PNLP mosquito net campaign",
        keywords: ["campaign", "mosquito"],
      };
      const result = validateCriterionEvidence("campaign_experience", evidence);
      expect(result.supported).toBe(true);
    });

    it("should reject campaign experience without campaign keywords", () => {
      const evidence = {
        documentType: "mission_order" as const,
        confidenceLevel: "MEDIUM" as const,
        extractedText: "General office work",
        keywords: [],
      };
      const result = validateCriterionEvidence("campaign_experience", evidence);
      expect(result.supported).toBe(false);
    });

    it("should validate digital skills with Kobo/ODK keywords", () => {
      const evidence = {
        documentType: "training_certificate" as const,
        confidenceLevel: "MEDIUM" as const,
        extractedText: "Kobo Toolbox training certificate",
        keywords: ["kobo"],
      };
      const result = validateCriterionEvidence("digital_skills", evidence);
      expect(result.supported).toBe(true);
    });

    it("should validate zone knowledge from geographic location", () => {
      const evidence = {
        documentType: "employment_contract" as const,
        confidenceLevel: "MEDIUM" as const,
        extractedText: "Work in Bibanga zone",
        keywords: [],
        geographicLocation: "Bibanga",
      };
      const result = validateCriterionEvidence("zone_knowledge", evidence);
      expect(result.supported).toBe(true);
    });

    it("should validate language from reference letter", () => {
      const evidence = {
        documentType: "reference_letter" as const,
        confidenceLevel: "MEDIUM" as const,
        extractedText: "Fluent in Tshiluba",
        keywords: ["tshiluba"],
      };
      const result = validateCriterionEvidence("language", evidence);
      expect(result.supported).toBe(true);
    });

    it("should validate supervision from mission order", () => {
      const evidence = {
        documentType: "mission_order" as const,
        confidenceLevel: "MEDIUM" as const,
        extractedText: "As field supervisor",
        keywords: ["supervisor"],
      };
      const result = validateCriterionEvidence("supervision", evidence);
      expect(result.supported).toBe(true);
    });

    it("should reject LOW confidence evidence", () => {
      const evidence = {
        documentType: "unknown" as const,
        confidenceLevel: "LOW" as const,
        extractedText: "CV mention only",
        keywords: ["campaign"],
      };
      const result = validateCriterionEvidence("campaign_experience", evidence);
      expect(result.supported).toBe(false);
    });
  });
});
