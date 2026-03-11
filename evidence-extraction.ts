/**
 * Evidence Extraction Module
 * Extracts metadata from uploaded documents for strict evidence-based scoring
 */

export type DocumentType = 
  | "diploma"
  | "attestation"
  | "mission_order"
  | "employment_contract"
  | "training_certificate"
  | "reference_letter"
  | "unknown";

export type ConfidenceLevel = "HIGH" | "MEDIUM" | "LOW";

export interface ExtractedEvidence {
  documentType: DocumentType;
  issuingOrganization?: string;
  roleOrTitle?: string;
  activityDescription?: string;
  geographicLocation?: string;
  startDate?: string;
  endDate?: string;
  confidenceLevel: ConfidenceLevel;
  extractedText: string;
  keywords: string[];
}

export interface DocumentAnalysisResult {
  fileName: string;
  documentType: DocumentType;
  evidence: ExtractedEvidence;
  confidence: number; // 0-100
}

/**
 * Detect document type from filename and extracted text
 */
export function detectDocumentType(fileName: string, extractedText: string): DocumentType {
  const lowerName = fileName.toLowerCase();
  const lowerText = extractedText.toLowerCase();

  // Diploma detection
  if (lowerName.includes("diplom") || lowerName.includes("degree") || 
      lowerText.includes("bachelor") || lowerText.includes("master") ||
      lowerText.includes("licence") || lowerText.includes("diplôme")) {
    return "diploma";
  }

  // Mission order detection
  if (lowerName.includes("mission") || lowerName.includes("order") ||
      lowerText.includes("mission order") || lowerText.includes("ordre de mission") ||
      lowerText.includes("assignment")) {
    return "mission_order";
  }

  // Employment contract
  if (lowerName.includes("contract") || lowerName.includes("contrat") ||
      lowerText.includes("employment contract") || lowerText.includes("contrat de travail")) {
    return "employment_contract";
  }

  // Attestation
  if (lowerName.includes("attestation") || lowerName.includes("certificate") ||
      lowerText.includes("attestation") || lowerText.includes("certifies")) {
    return "attestation";
  }

  // Training certificate
  if (lowerName.includes("training") || lowerName.includes("certificate") ||
      lowerText.includes("training certificate") || lowerText.includes("formation")) {
    return "training_certificate";
  }

  // Reference letter
  if (lowerName.includes("reference") || lowerName.includes("letter") ||
      lowerText.includes("reference letter") || lowerText.includes("lettre de recommandation")) {
    return "reference_letter";
  }

  return "unknown";
}

/**
 * Extract metadata from document text
 */
export function extractMetadata(documentType: DocumentType, text: string): Partial<ExtractedEvidence> {
  const metadata: Partial<ExtractedEvidence> = {
    keywords: []
  };

  // Organization extraction (look for common patterns)
  const orgPatterns = [
    /(?:from|issued by|par|de)\s+([A-Z][A-Za-z\s&]+(?:Ltd|Inc|SARL|ASBL|NGO|Organization)?)/i,
    /(?:Organization|Organisme|Employer|Employeur):\s*([^\n]+)/i,
  ];

  for (const pattern of orgPatterns) {
    const match = text.match(pattern);
    if (match?.[1]) {
      metadata.issuingOrganization = match[1].trim();
      break;
    }
  }

  // Date extraction (ISO format or common formats)
  const datePattern = /(\d{1,2}[-\/]\d{1,2}[-\/]\d{2,4}|\d{4}[-\/]\d{1,2}[-\/]\d{1,2})/g;
  const dates = text.match(datePattern) || [];
  if (dates.length >= 1) metadata.startDate = dates[0];
  if (dates.length >= 2) metadata.endDate = dates[dates.length - 1];

  // Role/Title extraction
  const rolePatterns = [
    /(?:Position|Title|Role|Poste):\s*([^\n]+)/i,
    /(?:as|en tant que)\s+([A-Z][a-z\s]+)/i,
  ];

  for (const pattern of rolePatterns) {
    const match = text.match(pattern);
    if (match?.[1]) {
      metadata.roleOrTitle = match[1].trim();
      break;
    }
  }

  // Location extraction
  const locationPatterns = [
    /(?:Location|Zone|Area|Localisation|Zone de santé):\s*([^\n]+)/i,
    /(?:in|à|en)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i,
  ];

  for (const pattern of locationPatterns) {
    const match = text.match(pattern);
    if (match?.[1]) {
      metadata.geographicLocation = match[1].trim();
      break;
    }
  }

  // Activity description (first 500 chars of main content)
  const descriptionMatch = text.match(/(?:Description|Activities|Responsibilities|Tâches):\s*([^\n]+(?:\n[^\n]+)*)/i);
  if (descriptionMatch?.[1]) {
    metadata.activityDescription = descriptionMatch[1].trim().substring(0, 500);
  }

  return metadata;
}

/**
 * Determine confidence level based on document type and content
 */
export function determineConfidenceLevel(documentType: DocumentType, text: string): ConfidenceLevel {
  // Official documents → HIGH confidence
  if (["diploma", "employment_contract", "mission_order"].includes(documentType)) {
    // Check for official markers
    if (text.includes("official") || text.includes("officiel") || 
        text.includes("certified") || text.includes("certifié") ||
        text.includes("stamp") || text.includes("signature")) {
      return "HIGH";
    }
    return "MEDIUM";
  }

  // Attestations and certificates → MEDIUM confidence
  if (["attestation", "training_certificate", "reference_letter"].includes(documentType)) {
    return "MEDIUM";
  }

  // Unknown or CV mentions → LOW confidence
  return "LOW";
}

/**
 * Extract keywords relevant to scoring criteria
 */
export function extractKeywords(text: string): string[] {
  const keywords: string[] = [];
  const lowerText = text.toLowerCase();

  // Campaign/survey keywords
  const campaignKeywords = ["mosquito", "moustique", "malaria", "paludisme", "campaign", "campagne", 
                           "survey", "enquête", "mii", "mild", "epidemiological", "épidémiologique",
                           "health", "santé", "vaccination", "vaccination"];
  
  // Digital tools keywords
  const digitalKeywords = ["kobo", "odk", "mobile", "tablet", "data collection", "collecte de données",
                          "survey software", "logiciel d'enquête", "digital", "numérique"];
  
  // Supervision keywords
  const supervisionKeywords = ["supervisor", "superviseur", "team leader", "chef d'équipe",
                              "field supervisor", "superviseur de terrain", "coordinator", "coordinateur",
                              "manage", "gérer", "lead", "diriger"];

  // Language keywords
  const languageKeywords = ["tshiluba", "swahili", "lingala", "french", "français", "english", "anglais"];

  for (const keyword of [...campaignKeywords, ...digitalKeywords, ...supervisionKeywords, ...languageKeywords]) {
    if (lowerText.includes(keyword)) {
      keywords.push(keyword);
    }
  }

  return Array.from(new Set(keywords)); // Remove duplicates
}

/**
 * Analyze a document and extract evidence
 */
export function analyzeDocument(fileName: string, extractedText: string): DocumentAnalysisResult {
  const documentType = detectDocumentType(fileName, extractedText);
  const metadata = extractMetadata(documentType, extractedText);
  const confidenceLevel = determineConfidenceLevel(documentType, extractedText);
  const keywords = extractKeywords(extractedText);

  // Calculate confidence score (0-100)
  let confidenceScore = 50; // Base score
  if (confidenceLevel === "HIGH") confidenceScore = 85;
  if (confidenceLevel === "MEDIUM") confidenceScore = 65;
  if (confidenceLevel === "LOW") confidenceScore = 35;

  // Boost confidence if multiple metadata fields are present
  const metadataCount = Object.values(metadata).filter(v => v && v !== "keywords").length;
  confidenceScore = Math.min(100, confidenceScore + (metadataCount * 5));

  return {
    fileName,
    documentType,
    evidence: {
      documentType,
      confidenceLevel,
      extractedText,
      keywords,
      ...metadata,
    },
    confidence: confidenceScore,
  };
}

/**
 * Check if evidence supports a specific criterion
 */
export function validateCriterionEvidence(
  criterion: string,
  evidence: ExtractedEvidence
): { supported: boolean; reason: string } {
  const { documentType, keywords, confidenceLevel, issuingOrganization } = evidence;

  // Only HIGH and MEDIUM confidence can support scoring
  if (!["HIGH", "MEDIUM"].includes(confidenceLevel)) {
    return { supported: false, reason: `Confidence level ${confidenceLevel} is too low` };
  }

  switch (criterion) {
    case "diploma":
      if (documentType === "diploma") {
        return { supported: true, reason: "Official diploma document found" };
      }
      return { supported: false, reason: "No diploma document found" };

    case "campaign_experience":
      if (["mission_order", "employment_contract", "attestation"].includes(documentType)) {
        const hasCampaignKeywords = keywords.some(k => 
          ["mosquito", "moustique", "malaria", "paludisme", "campaign", "campagne", 
           "survey", "enquête", "mii", "mild"].includes(k)
        );
        if (hasCampaignKeywords) {
          return { supported: true, reason: `Campaign experience confirmed in ${documentType}` };
        }
      }
      return { supported: false, reason: "No campaign experience evidence found" };

    case "digital_skills":
      if (["training_certificate", "mission_order", "employment_contract"].includes(documentType)) {
        const hasDigitalKeywords = keywords.some(k => 
          ["kobo", "odk", "mobile", "tablet", "data collection"].includes(k)
        );
        if (hasDigitalKeywords) {
          return { supported: true, reason: `Digital skills (${keywords.filter(k => ["kobo", "odk"].includes(k)).join(", ")}) confirmed` };
        }
      }
      return { supported: false, reason: "No digital skills evidence found" };

    case "zone_knowledge":
      if (["employment_contract", "mission_order", "attestation"].includes(documentType)) {
        if (evidence.geographicLocation) {
          return { supported: true, reason: `Zone knowledge confirmed: ${evidence.geographicLocation}` };
        }
      }
      return { supported: false, reason: "No zone location evidence found" };

    case "language":
      if (["reference_letter", "mission_order", "employment_contract"].includes(documentType)) {
        const hasLanguageKeywords = keywords.some(k => 
          ["tshiluba", "swahili", "lingala"].includes(k)
        );
        if (hasLanguageKeywords) {
          return { supported: true, reason: `Language proficiency confirmed` };
        }
      }
      return { supported: false, reason: "No language evidence found" };

    case "supervision":
      if (["mission_order", "employment_contract", "attestation"].includes(documentType)) {
        const hasSupervisionKeywords = keywords.some(k => 
          ["supervisor", "superviseur", "team leader", "chef d'équipe", "coordinator"].includes(k)
        );
        if (hasSupervisionKeywords) {
          return { supported: true, reason: `Supervision experience confirmed` };
        }
      }
      return { supported: false, reason: "No supervision evidence found" };

    default:
      return { supported: false, reason: "Unknown criterion" };
  }
}
