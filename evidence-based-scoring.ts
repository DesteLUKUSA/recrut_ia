/**
 * Evidence-Based Scoring Module
 * Implements strict scoring based on verifiable documentary evidence
 */

import { ExtractedEvidence, validateCriterionEvidence } from "./evidence-extraction";

export interface CriterionScore {
  criterion: string;
  maxScore: number;
  score: number;
  evidenceSource?: string;
  evidenceType?: string;
  confidenceLevel?: string;
  validationRule?: string;
  supported: boolean;
  reason: string;
}

export interface FraudFlag {
  type: "unsupported_claim" | "possible_misrepresentation";
  criterion: string;
  details: string;
}

export interface EssentialScoreBreakdown {
  diploma: CriterionScore;
  campaign_experience: CriterionScore;
  digital_skills: CriterionScore;
  zone_knowledge: CriterionScore;
  language: CriterionScore;
  supervision: CriterionScore;
  totalEssentialScore: number;
  maxEssentialScore: number;
}

export interface EvidenceSummary {
  totalDocuments: number;
  documentsByType: Record<string, number>;
  confidenceLevels: Record<string, number>;
  supportedCriteria: string[];
  unsupportedCriteria: string[];
}

export interface ScoringResult {
  candidateName: string;
  essentialScore: number;
  essentialScoreBreakdown: EssentialScoreBreakdown;
  evidenceSummary: EvidenceSummary;
  fraudFlags: FraudFlag[];
  overallStatus: "APPROVED" | "FLAGGED" | "REJECTED";
}

/**
 * Score a single criterion based on evidence
 */
function scoreCriterion(
  criterion: string,
  maxScore: number,
  evidence: ExtractedEvidence[]
): CriterionScore {
  // Find evidence that supports this criterion
  let supportingEvidence: ExtractedEvidence | null = null;
  let validationResult = null;

  for (const ev of evidence) {
    const validation = validateCriterionEvidence(criterion, ev);
    if (validation.supported) {
      supportingEvidence = ev;
      validationResult = validation;
      break;
    }
  }

  if (!supportingEvidence || !validationResult) {
    return {
      criterion,
      maxScore,
      score: 0,
      supported: false,
      reason: `No supporting evidence found for ${criterion}`,
    };
  }

  // Award points only if HIGH or MEDIUM confidence
  const confidenceLevel = supportingEvidence.confidenceLevel;
  if (!["HIGH", "MEDIUM"].includes(confidenceLevel)) {
    return {
      criterion,
      maxScore,
      score: 0,
      supported: false,
      reason: `Evidence confidence level ${confidenceLevel} is insufficient`,
      confidenceLevel,
    };
  }

  // Award full points for HIGH confidence, 80% for MEDIUM
  const score = confidenceLevel === "HIGH" ? maxScore : Math.round(maxScore * 0.8);

  return {
    criterion,
    maxScore,
    score,
    evidenceSource: supportingEvidence.documentType,
    evidenceType: supportingEvidence.documentType,
    confidenceLevel,
    validationRule: validationResult.reason,
    supported: true,
    reason: validationResult.reason,
  };
}

/**
 * Detect fraud flags based on CV claims vs evidence
 */
function detectFraudFlags(
  evidence: ExtractedEvidence[],
  cvClaims: Record<string, boolean>
): FraudFlag[] {
  const flags: FraudFlag[] = [];

  // Check for unsupported claims
  const criteria = ["diploma", "campaign_experience", "digital_skills", "zone_knowledge", "language", "supervision"];

  for (const criterion of criteria) {
    if (cvClaims[criterion]) {
      // Candidate claims this experience
      let supported = false;

      for (const ev of evidence) {
        const validation = validateCriterionEvidence(criterion, ev);
        if (validation.supported && ["HIGH", "MEDIUM"].includes(ev.confidenceLevel)) {
          supported = true;
          break;
        }
      }

      if (!supported) {
        flags.push({
          type: "unsupported_claim",
          criterion,
          details: `Candidate claims ${criterion} but no supporting evidence found`,
        });
      }
    }
  }

  // Detect multiple inconsistencies
  if (flags.length >= 3) {
    flags.push({
      type: "possible_misrepresentation",
      criterion: "overall",
      details: `Multiple unsupported claims detected (${flags.length}). Possible misrepresentation.`,
    });
  }

  return flags;
}

/**
 * Generate evidence summary
 */
function generateEvidenceSummary(evidence: ExtractedEvidence[]): EvidenceSummary {
  const documentsByType: Record<string, number> = {};
  const confidenceLevels: Record<string, number> = { HIGH: 0, MEDIUM: 0, LOW: 0 };
  const supportedCriteria: Set<string> = new Set();
  const unsupportedCriteria: Set<string> = new Set();

  const criteria = ["diploma", "campaign_experience", "digital_skills", "zone_knowledge", "language", "supervision"];

  for (const ev of evidence) {
    // Count documents by type
    documentsByType[ev.documentType] = (documentsByType[ev.documentType] || 0) + 1;

    // Count confidence levels
    confidenceLevels[ev.confidenceLevel] = (confidenceLevels[ev.confidenceLevel] || 0) + 1;

    // Check which criteria are supported
    for (const criterion of criteria) {
      const validation = validateCriterionEvidence(criterion, ev);
      if (validation.supported) {
        supportedCriteria.add(criterion);
      }
    }
  }

  // Find unsupported criteria
  for (const criterion of criteria) {
    if (!supportedCriteria.has(criterion)) {
      unsupportedCriteria.add(criterion);
    }
  }

  return {
    totalDocuments: evidence.length,
    documentsByType,
    confidenceLevels,
    supportedCriteria: Array.from(supportedCriteria),
    unsupportedCriteria: Array.from(unsupportedCriteria),
  };
}

/**
 * Calculate essential score breakdown
 */
function calculateEssentialScoreBreakdown(evidence: ExtractedEvidence[]): EssentialScoreBreakdown {
  const criteria = [
    { name: "diploma", maxScore: 10 },
    { name: "campaign_experience", maxScore: 20 },
    { name: "digital_skills", maxScore: 15 },
    { name: "zone_knowledge", maxScore: 10 },
    { name: "language", maxScore: 10 },
    { name: "supervision", maxScore: 10 },
  ];

  const breakdown: any = {};
  let totalScore = 0;

  for (const { name, maxScore } of criteria) {
    const score = scoreCriterion(name, maxScore, evidence);
    breakdown[name] = score;
    totalScore += score.score;
  }

  breakdown.totalEssentialScore = totalScore;
  breakdown.maxEssentialScore = 75;

  return breakdown;
}

/**
 * Determine overall status based on fraud flags and score
 */
function determineOverallStatus(fraudFlags: FraudFlag[], score: number): "APPROVED" | "FLAGGED" | "REJECTED" {
  // Check for critical fraud flags
  if (fraudFlags.some(f => f.type === "possible_misrepresentation")) {
    return "REJECTED";
  }

  // Check for unsupported claims
  if (fraudFlags.length > 0) {
    return "FLAGGED";
  }

  // If score is very low, flag it
  if (score < 30) {
    return "FLAGGED";
  }

  return "APPROVED";
}

/**
 * Score a candidate based on evidence
 */
export function scoreCandidate(
  candidateName: string,
  evidence: ExtractedEvidence[],
  cvClaims?: Record<string, boolean>
): ScoringResult {
  // Default CV claims if not provided
  const claims = cvClaims || {
    diploma: true,
    campaign_experience: true,
    digital_skills: true,
    zone_knowledge: true,
    language: true,
    supervision: true,
  };

  // Calculate scores
  const breakdown = calculateEssentialScoreBreakdown(evidence);
  const fraudFlags = detectFraudFlags(evidence, claims);
  const summary = generateEvidenceSummary(evidence);
  const status = determineOverallStatus(fraudFlags, breakdown.totalEssentialScore);

  return {
    candidateName,
    essentialScore: breakdown.totalEssentialScore,
    essentialScoreBreakdown: breakdown,
    evidenceSummary: summary,
    fraudFlags,
    overallStatus: status,
  };
}

/**
 * Generate detailed scoring report
 */
export function generateScoringReport(result: ScoringResult): string {
  let report = `\n=== EVIDENCE-BASED SCORING REPORT ===\n`;
  report += `Candidate: ${result.candidateName}\n`;
  report += `Overall Status: ${result.overallStatus}\n`;
  report += `Essential Score: ${result.essentialScore}/75\n\n`;

  report += `--- CRITERION BREAKDOWN ---\n`;
  const breakdown = result.essentialScoreBreakdown;
  for (const criterion of ["diploma", "campaign_experience", "digital_skills", "zone_knowledge", "language", "supervision"]) {
    const score = breakdown[criterion as keyof EssentialScoreBreakdown];
    if (typeof score === "object" && "score" in score) {
      report += `${criterion}: ${score.score}/${score.maxScore} (${score.reason})\n`;
    }
  }

  report += `\n--- EVIDENCE SUMMARY ---\n`;
  report += `Total Documents: ${result.evidenceSummary.totalDocuments}\n`;
  report += `Documents by Type: ${JSON.stringify(result.evidenceSummary.documentsByType)}\n`;
  report += `Confidence Levels: ${JSON.stringify(result.evidenceSummary.confidenceLevels)}\n`;
  report += `Supported Criteria: ${result.evidenceSummary.supportedCriteria.join(", ")}\n`;
  report += `Unsupported Criteria: ${result.evidenceSummary.unsupportedCriteria.join(", ")}\n`;

  if (result.fraudFlags.length > 0) {
    report += `\n--- FRAUD FLAGS ---\n`;
    for (const flag of result.fraudFlags) {
      report += `[${flag.type}] ${flag.criterion}: ${flag.details}\n`;
    }
  }

  report += `\n=====================================\n`;
  return report;
}
