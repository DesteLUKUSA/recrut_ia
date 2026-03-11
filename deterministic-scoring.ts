/**
 * Deterministic Scoring Engine
 * 
 * Pure Python-like scoring logic that produces identical results
 * for identical inputs. All scoring is based on documentary evidence.
 */

export interface EvidenceScore {
  criterion: string;
  score: number;
  maxScore: number;
  evidence: string;
  evidenceType: 'official_document' | 'attestation' | 'contract' | 'none';
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  isScored: boolean;
}

export interface ScoreBreakdown {
  diploma: EvidenceScore;
  campaignExperience: EvidenceScore;
  digitalSkills: EvidenceScore;
  zoneKnowledge: EvidenceScore;
  localLanguage: EvidenceScore;
  supervision: EvidenceScore;
  totalScore: number;
  maxScore: number;
}

export interface FraudFlags {
  unsupportedClaims: string[];
  possibleMisrepresentation: boolean;
  flagCount: number;
}

/**
 * Deterministic scoring for diploma criterion
 * Score: 0-10 points
 * Evidence required: diploma copy, graduation certificate, or academic attestation
 */
export function scoreDiploma(
  hasDiplomaProof: boolean,
  diplomaLevel: string,
  extractedDiplomaScore: number
): EvidenceScore {
  let score = 0;
  let evidence = '';
  let confidence: 'HIGH' | 'MEDIUM' | 'LOW' = 'LOW';
  let isScored = false;

  if (hasDiplomaProof) {
    // Official diploma document found
    score = Math.min(extractedDiplomaScore, 10);
    evidence = `Diploma document found: ${diplomaLevel}`;
    confidence = 'HIGH';
    isScored = true;
  } else if (extractedDiplomaScore > 0) {
    // Diploma mentioned in CV but no document
    score = 0;
    evidence = 'Diploma mentioned in CV but no official document found';
    confidence = 'LOW';
    isScored = false;
  } else {
    score = 0;
    evidence = 'No diploma information found';
    confidence = 'LOW';
    isScored = false;
  }

  return {
    criterion: 'Diploma (Graduate or equivalent)',
    score,
    maxScore: 10,
    evidence,
    evidenceType: hasDiplomaProof ? 'official_document' : 'none',
    confidence,
    isScored,
  };
}

/**
 * Deterministic scoring for campaign experience criterion
 * Score: 0-20 points
 * Evidence required: mission order, project certificate, employment contract, or campaign attestation
 * Keywords: mosquito net campaign, MII, MILD, mass health campaign, health survey, field data collection
 */
export function scoreCampaignExperience(
  hasMissionOrder: boolean,
  hasProjectCertificate: boolean,
  hasEmploymentContract: boolean,
  campaignKeywordsFound: boolean,
  extractedCampaignScore: number
): EvidenceScore {
  let score = 0;
  let evidence = '';
  let confidence: 'HIGH' | 'MEDIUM' | 'LOW' = 'LOW';
  let isScored = false;

  if (hasMissionOrder || hasProjectCertificate || hasEmploymentContract) {
    // Documentary evidence found
    score = Math.min(extractedCampaignScore, 20);
    evidence = 'Campaign experience confirmed by: ';
    const sources = [];
    if (hasMissionOrder) sources.push('mission order');
    if (hasProjectCertificate) sources.push('project certificate');
    if (hasEmploymentContract) sources.push('employment contract');
    evidence += sources.join(', ');
    confidence = 'HIGH';
    isScored = true;
  } else if (campaignKeywordsFound) {
    // Keywords mentioned but no supporting document
    score = 0;
    evidence = 'Campaign experience mentioned in CV but no supporting document found';
    confidence = 'LOW';
    isScored = false;
  } else {
    score = 0;
    evidence = 'No campaign experience information found';
    confidence = 'LOW';
    isScored = false;
  }

  return {
    criterion: 'Experience in mass health campaigns (MII/MILD)',
    score,
    maxScore: 20,
    evidence,
    evidenceType: isScored ? 'official_document' : 'none',
    confidence,
    isScored,
  };
}

/**
 * Deterministic scoring for digital skills criterion
 * Score: 0-15 points
 * Evidence required: training certificate, mission order mentioning Kobo/ODK, or project documentation
 * Keywords: Kobo, ODK, tablet data collection, mobile survey tools
 */
export function scoreDigitalSkills(
  hasTrainingCertificate: boolean,
  hasMissionOrderWithTools: boolean,
  hasProjectDocumentation: boolean,
  toolsKeywordsFound: boolean,
  extractedDigitalScore: number
): EvidenceScore {
  let score = 0;
  let evidence = '';
  let confidence: 'HIGH' | 'MEDIUM' | 'LOW' = 'LOW';
  let isScored = false;

  if (hasTrainingCertificate || hasMissionOrderWithTools || hasProjectDocumentation) {
    // Documentary evidence found
    score = Math.min(extractedDigitalScore, 15);
    evidence = 'Digital skills confirmed by: ';
    const sources = [];
    if (hasTrainingCertificate) sources.push('training certificate');
    if (hasMissionOrderWithTools) sources.push('mission order mentioning tools');
    if (hasProjectDocumentation) sources.push('project documentation');
    evidence += sources.join(', ');
    confidence = 'HIGH';
    isScored = true;
  } else if (toolsKeywordsFound) {
    // Tools mentioned in CV but no supporting document
    score = 0;
    evidence = 'Digital skills (Kobo, ODK) mentioned in CV but no supporting document found';
    confidence = 'LOW';
    isScored = false;
  } else {
    score = 0;
    evidence = 'No digital skills information found';
    confidence = 'LOW';
    isScored = false;
  }

  return {
    criterion: 'Digital skills (Kobo, ODK, mobile data collection)',
    score,
    maxScore: 15,
    evidence,
    evidenceType: isScored ? 'official_document' : 'none',
    confidence,
    isScored,
  };
}

/**
 * Deterministic scoring for zone knowledge criterion
 * Score: 0-10 points
 * Evidence required: mission order, contract, or project report mentioning the zone
 */
export function scoreZoneKnowledge(
  requestedZone: string,
  zoneInMissionOrder: boolean,
  zoneInContract: boolean,
  zoneInProjectReport: boolean,
  extractedZoneScore: number
): EvidenceScore {
  let score = 0;
  let evidence = '';
  let confidence: 'HIGH' | 'MEDIUM' | 'LOW' = 'LOW';
  let isScored = false;

  if (zoneInMissionOrder || zoneInContract || zoneInProjectReport) {
    // Documentary evidence found
    score = Math.min(extractedZoneScore, 10);
    evidence = `Zone "${requestedZone}" confirmed by: `;
    const sources = [];
    if (zoneInMissionOrder) sources.push('mission order');
    if (zoneInContract) sources.push('contract');
    if (zoneInProjectReport) sources.push('project report');
    evidence += sources.join(', ');
    confidence = 'HIGH';
    isScored = true;
  } else {
    score = 0;
    evidence = `Zone "${requestedZone}" not supported by any document`;
    confidence = 'LOW';
    isScored = false;
  }

  return {
    criterion: 'Knowledge of requested health zone',
    score,
    maxScore: 10,
    evidence,
    evidenceType: isScored ? 'official_document' : 'none',
    confidence,
    isScored,
  };
}

/**
 * Eligible local languages for the Kasaï-Oriental region
 */
export const ELIGIBLE_LANGUAGES_DET = ['tshiluba', 'swahili', 'lingala'];

/**
 * Filter languages to only keep eligible ones
 */
export function filterEligibleLanguagesDet(languages: string[]): string[] {
  return languages.filter(lang =>
    ELIGIBLE_LANGUAGES_DET.includes(lang.toLowerCase().trim())
  );
}

/**
 * Deterministic scoring for local language criterion
 * Score: 0-10 points
 * 
 * Eligible languages: Tshiluba, Swahili, Lingala
 * 
 * Evidence sources: field mission document, reference letter, project report
 * 
 * Scoring rules:
 * - 10 pts: eligible language declared AND verified by documentary evidence
 * - 5 pts: eligible language mentioned only in CV (no supporting document)
 * - 0 pts: no eligible language detected
 * 
 * EXCEPTION to "PAS DE PREUVE = PAS DE POINT": CV mention alone gives 5 pts for languages.
 */
export function scoreLocalLanguage(
  languagesFound: string[],
  hasFieldMissionDocument: boolean,
  hasReferenceLetterWithLanguage: boolean,
  hasProjectReportWithLanguage: boolean,
  extractedLanguageScore: number
): EvidenceScore {
  // Step 1: Filter to only eligible languages
  const eligibleLanguages = filterEligibleLanguagesDet(languagesFound);
  const hasEligibleLanguage = eligibleLanguages.length > 0;

  let score = 0;
  let evidence = '';
  let confidence: 'HIGH' | 'MEDIUM' | 'LOW' = 'LOW';
  let isScored = false;

  const hasVerifyingDoc = hasFieldMissionDocument || hasReferenceLetterWithLanguage || hasProjectReportWithLanguage;

  if (hasEligibleLanguage && hasVerifyingDoc) {
    // Full score: eligible language + documentary evidence
    score = Math.min(extractedLanguageScore, 10);
    if (score === 0) score = 10; // Ensure at least 10 if verified
    evidence = `Eligible local language(s) confirmed: ${eligibleLanguages.join(', ')} by: `;
    const sources = [];
    if (hasFieldMissionDocument) sources.push('field mission document');
    if (hasReferenceLetterWithLanguage) sources.push('reference letter');
    if (hasProjectReportWithLanguage) sources.push('project report');
    evidence += sources.join(', ');
    confidence = 'HIGH';
    isScored = true;
  } else if (hasEligibleLanguage && !hasVerifyingDoc) {
    // Partial score: eligible language mentioned in CV only
    score = 5;
    evidence = `Eligible local language(s) mentioned in CV: ${eligibleLanguages.join(', ')}. No supporting document (field mission, reference letter, project report). Partial score: 5/10.`;
    confidence = 'LOW';
    isScored = true;
  } else if (languagesFound.length > 0 && !hasEligibleLanguage) {
    // Languages found but none eligible
    score = 0;
    evidence = `Languages found (${languagesFound.join(', ')}) are not among eligible languages (Tshiluba, Swahili, Lingala). Score: 0.`;
    confidence = 'LOW';
    isScored = false;
  } else {
    score = 0;
    evidence = 'No eligible local language (Tshiluba, Swahili, Lingala) detected';
    confidence = 'LOW';
    isScored = false;
  }

  return {
    criterion: 'Local language ability (Tshiluba, Swahili, Lingala)',
    score,
    maxScore: 10,
    evidence,
    evidenceType: isScored && hasVerifyingDoc ? 'official_document' : 'none',
    confidence,
    isScored,
  };
}

/**
 * Deterministic scoring for supervision experience criterion
 * Score: 0-10 points
 * Evidence required: mission order indicating supervisor role, contract specifying team leadership, or attestation
 * Keywords: supervisor, team leader, field supervisor, coordinator
 */
export function scoreSupervision(
  hasMissionOrderWithSupervisorRole: boolean,
  hasContractWithLeadership: boolean,
  hasSupervisionAttestation: boolean,
  supervisorKeywordsFound: boolean,
  extractedSupervisionScore: number
): EvidenceScore {
  let score = 0;
  let evidence = '';
  let confidence: 'HIGH' | 'MEDIUM' | 'LOW' = 'LOW';
  let isScored = false;

  if (hasMissionOrderWithSupervisorRole || hasContractWithLeadership || hasSupervisionAttestation) {
    // Documentary evidence found
    score = Math.min(extractedSupervisionScore, 10);
    evidence = 'Supervision experience confirmed by: ';
    const sources = [];
    if (hasMissionOrderWithSupervisorRole) sources.push('mission order');
    if (hasContractWithLeadership) sources.push('contract');
    if (hasSupervisionAttestation) sources.push('attestation');
    evidence += sources.join(', ');
    confidence = 'HIGH';
    isScored = true;
  } else if (supervisorKeywordsFound) {
    // Keywords mentioned but no supporting document
    score = 0;
    evidence = 'Supervision experience mentioned in CV but no supporting document found';
    confidence = 'LOW';
    isScored = false;
  } else {
    score = 0;
    evidence = 'No supervision experience information found';
    confidence = 'LOW';
    isScored = false;
  }

  return {
    criterion: 'Experience supervising health activities',
    score,
    maxScore: 10,
    evidence,
    evidenceType: isScored ? 'official_document' : 'none',
    confidence,
    isScored,
  };
}

/**
 * Compute complete score breakdown
 * All scoring is deterministic and based on documentary evidence
 */
export function computeScoreBreakdown(extractedData: any): ScoreBreakdown {
  const diploma = scoreDiploma(
    extractedData.hasDiplomaProof || false,
    extractedData.educationLevel || '',
    extractedData.diplomaScore || 0
  );

  const campaignExperience = scoreCampaignExperience(
    extractedData.hasMissionOrder || false,
    extractedData.hasProjectCertificate || false,
    extractedData.hasEmploymentContract || false,
    extractedData.campaignKeywordsFound || false,
    extractedData.campaignExpScore || 0
  );

  const digitalSkills = scoreDigitalSkills(
    extractedData.hasTrainingCertificate || false,
    extractedData.hasMissionOrderWithTools || false,
    extractedData.hasProjectDocumentation || false,
    extractedData.toolsKeywordsFound || false,
    extractedData.digitalSkillsScore || 0
  );

  const zoneKnowledge = scoreZoneKnowledge(
    extractedData.zoneSante || '',
    extractedData.zoneInMissionOrder || false,
    extractedData.zoneInContract || false,
    extractedData.zoneInProjectReport || false,
    extractedData.zoneKnowledgeScore || 0
  );

  const localLanguage = scoreLocalLanguage(
    extractedData.languages || [],
    extractedData.hasFieldMissionDocument || false,
    extractedData.hasReferenceLetterWithLanguage || false,
    extractedData.hasProjectReportWithLanguage || false,
    extractedData.languageScore || 0
  );

  const supervision = scoreSupervision(
    extractedData.hasMissionOrderWithSupervisorRole || false,
    extractedData.hasContractWithLeadership || false,
    extractedData.hasSupervisionAttestation || false,
    extractedData.supervisorKeywordsFound || false,
    extractedData.supervisionScore || 0
  );

  const totalScore = diploma.score + campaignExperience.score + digitalSkills.score +
                     zoneKnowledge.score + localLanguage.score + supervision.score;

  const maxScore = diploma.maxScore + campaignExperience.maxScore + digitalSkills.maxScore +
                   zoneKnowledge.maxScore + localLanguage.maxScore + supervision.maxScore;

  return {
    diploma,
    campaignExperience,
    digitalSkills,
    zoneKnowledge,
    localLanguage,
    supervision,
    totalScore,
    maxScore,
  };
}

/**
 * Detect fraud flags and unsupported claims
 */
export function detectFraudFlags(extractedData: any, scoreBreakdown: ScoreBreakdown): FraudFlags {
  const unsupportedClaims: string[] = [];

  // Check each criterion for unsupported claims
  if (!scoreBreakdown.diploma.isScored && extractedData.diplomaScore > 0) {
    unsupportedClaims.push('Diploma claimed but no official document found');
  }

  if (!scoreBreakdown.campaignExperience.isScored && extractedData.campaignExpScore > 0) {
    unsupportedClaims.push('Campaign experience claimed but no supporting document found');
  }

  if (!scoreBreakdown.digitalSkills.isScored && extractedData.digitalSkillsScore > 0) {
    unsupportedClaims.push('Digital skills claimed but no training certificate or documentation found');
  }

  if (!scoreBreakdown.zoneKnowledge.isScored && extractedData.zoneKnowledgeScore > 0) {
    unsupportedClaims.push(`Zone knowledge claimed but not supported by documents`);
  }

  if (!scoreBreakdown.localLanguage.isScored && extractedData.languageScore > 0) {
    unsupportedClaims.push('Language ability claimed but not supported by documents');
  }

  if (!scoreBreakdown.supervision.isScored && extractedData.supervisionScore > 0) {
    unsupportedClaims.push('Supervision experience claimed but no supporting document found');
  }

  return {
    unsupportedClaims,
    possibleMisrepresentation: unsupportedClaims.length >= 3,
    flagCount: unsupportedClaims.length,
  };
}
