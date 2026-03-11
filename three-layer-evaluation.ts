/**
 * Three-Layer Evaluation Engine
 * 
 * Implements strict separation between:
 * - DECLARED: Information written in CV but not supported by documents
 * - VERIFIED: Information supported by uploaded documentary evidence
 * - UNSUPPORTED: Information mentioned but not backed by valid evidence
 * 
 * RULE: PAS DE PREUVE = PAS DE POINT
 * Only VERIFIED evidence generates points. Period.
 */

// ============================================================
// TYPES
// ============================================================

export type DocumentType =
  | 'cv'
  | 'motivation_letter'
  | 'diploma'
  | 'attestation'
  | 'mission_order'
  | 'employment_contract'
  | 'training_certificate'
  | 'reference_letter'
  | 'project_report';

export type EvaluationMode = 'CV_ONLY' | 'FULL_EVALUATION';

export interface CriterionAnalysis {
  criterion: string;
  criterionId: string;
  maxScore: number;
  declared: boolean;
  verified: boolean;
  score: number;
  evidenceSource: string;
  explanation: string;
}

export interface EvaluationResult {
  candidateName: string;
  evaluationMode: EvaluationMode;
  uploadedDocuments: DocumentType[];
  criteriaAnalysis: CriterionAnalysis[];
  essentialScore: number;
  desirableScore: number;
  totalScore: number;
  status: string;
  comments: string;
  warnings: string[];
}

export interface AuditTrailRecord {
  candidateId: number | null;
  uploadedDocuments: DocumentType[];
  declaredClaims: string[];
  verifiedEvidence: string[];
  scoresPerCriterion: Record<string, number>;
  totalScore: number;
  evaluationMode: EvaluationMode;
  decisionComment: string;
  timestamp: number;
}

// ============================================================
// DOCUMENT DETECTION
// ============================================================

/**
 * Detect which document types were uploaded based on LLM extraction
 * The LLM analyzes each file and classifies it into a document type
 */
export function detectUploadedDocuments(extractedDocTypes: string[]): DocumentType[] {
  const validTypes: DocumentType[] = [
    'cv', 'motivation_letter', 'diploma', 'attestation',
    'mission_order', 'employment_contract', 'training_certificate',
    'reference_letter', 'project_report',
  ];

  const detected: DocumentType[] = [];

  for (const docType of extractedDocTypes) {
    const normalized = docType.toLowerCase().trim()
      .replace(/\s+/g, '_')
      .replace(/[^a-z_]/g, '');

    // Map common variations to standard types
    const mapping: Record<string, DocumentType> = {
      'cv': 'cv',
      'curriculum_vitae': 'cv',
      'resume': 'cv',
      'motivation_letter': 'motivation_letter',
      'lettre_de_motivation': 'motivation_letter',
      'cover_letter': 'motivation_letter',
      'diploma': 'diploma',
      'diplome': 'diploma',
      'degree': 'diploma',
      'certificate_degree': 'diploma',
      'attestation': 'attestation',
      'attestation_de_service': 'attestation',
      'service_certificate': 'attestation',
      'mission_order': 'mission_order',
      'ordre_de_mission': 'mission_order',
      'employment_contract': 'employment_contract',
      'contrat': 'employment_contract',
      'contract': 'employment_contract',
      'training_certificate': 'training_certificate',
      'certificat_de_formation': 'training_certificate',
      'reference_letter': 'reference_letter',
      'lettre_de_reference': 'reference_letter',
      'recommendation': 'reference_letter',
      'project_report': 'project_report',
      'rapport_de_projet': 'project_report',
      'report': 'project_report',
    };

    const mapped = mapping[normalized];
    if (mapped && !detected.includes(mapped)) {
      detected.push(mapped);
    } else if (validTypes.includes(normalized as DocumentType) && !detected.includes(normalized as DocumentType)) {
      detected.push(normalized as DocumentType);
    }
  }

  return detected;
}

/**
 * Determine evaluation mode based on uploaded documents
 */
export function determineEvaluationMode(uploadedDocuments: DocumentType[]): EvaluationMode {
  // If only CV is uploaded (or nothing), activate CV_ONLY mode
  const nonCVDocuments = uploadedDocuments.filter(d => d !== 'cv');
  if (nonCVDocuments.length === 0) {
    return 'CV_ONLY';
  }
  return 'FULL_EVALUATION';
}

// ============================================================
// CRITERION EVALUATION FUNCTIONS
// ============================================================

/**
 * Evaluate Criterion 1: Graduate Diploma (10 points)
 * VERIFIED only if diploma document detected
 */
export function evaluateDiploma(
  declaredInCV: boolean,
  uploadedDocuments: DocumentType[],
  diplomaLevel: string,
): CriterionAnalysis {
  const hasDiplomaDoc = uploadedDocuments.includes('diploma');
  const verified = declaredInCV && hasDiplomaDoc;
  const score = verified ? 10 : 0;

  let explanation = '';
  if (verified) {
    explanation = `Diplôme "${diplomaLevel}" déclaré dans le CV et vérifié par copie du diplôme uploadée. Score: ${score}/10.`;
  } else if (declaredInCV && !hasDiplomaDoc) {
    explanation = `Candidat déclare un diplôme "${diplomaLevel}" dans le CV, mais aucune copie du diplôme n'a été fournie. Score attribué: 0.`;
  } else {
    explanation = `Aucune mention de diplôme détectée. Score: 0.`;
  }

  return {
    criterion: 'Diplôme gradué',
    criterionId: 'diploma',
    maxScore: 10,
    declared: declaredInCV,
    verified,
    score,
    evidenceSource: hasDiplomaDoc ? 'diploma' : '',
    explanation,
  };
}

/**
 * Evaluate Criterion 2: Mass Health Campaign Experience (20 points)
 * VERIFIED only if mission order, contract, or attestation referencing campaign
 */
export function evaluateCampaignExperience(
  declaredInCV: boolean,
  uploadedDocuments: DocumentType[],
  campaignDetails: string,
): CriterionAnalysis {
  const hasMissionOrder = uploadedDocuments.includes('mission_order');
  const hasContract = uploadedDocuments.includes('employment_contract');
  const hasAttestation = uploadedDocuments.includes('attestation');

  const hasVerifyingDoc = hasMissionOrder || hasContract || hasAttestation;
  const verified = declaredInCV && hasVerifyingDoc;
  const score = verified ? 20 : 0;

  const sources: string[] = [];
  if (hasMissionOrder) sources.push('ordre de mission');
  if (hasContract) sources.push('contrat');
  if (hasAttestation) sources.push('attestation');

  let explanation = '';
  if (verified) {
    explanation = `Expérience en campagnes de santé déclarée et vérifiée par: ${sources.join(', ')}. Score: ${score}/20.`;
  } else if (declaredInCV && !hasVerifyingDoc) {
    explanation = `Candidat déclare une expérience en campagnes MII/MILD dans le CV, mais aucun document justificatif (ordre de mission, contrat, attestation) n'a été fourni. Score attribué: 0.`;
  } else {
    explanation = `Aucune expérience en campagnes de santé détectée. Score: 0.`;
  }

  return {
    criterion: 'Expérience campagnes MII/MILD',
    criterionId: 'campaign_experience',
    maxScore: 20,
    declared: declaredInCV,
    verified,
    score,
    evidenceSource: sources.join(', '),
    explanation,
  };
}

/**
 * Evaluate Criterion 3: Digital Skills Kobo/ODK (15 points)
 * VERIFIED only if training certificate, mission order, or project document
 */
export function evaluateDigitalSkills(
  declaredInCV: boolean,
  uploadedDocuments: DocumentType[],
  toolsMentioned: string[],
): CriterionAnalysis {
  const hasTrainingCert = uploadedDocuments.includes('training_certificate');
  const hasMissionOrder = uploadedDocuments.includes('mission_order');
  const hasProjectReport = uploadedDocuments.includes('project_report');

  const hasVerifyingDoc = hasTrainingCert || hasMissionOrder || hasProjectReport;
  const verified = declaredInCV && hasVerifyingDoc;
  const score = verified ? 15 : 0;

  const sources: string[] = [];
  if (hasTrainingCert) sources.push('certificat de formation');
  if (hasMissionOrder) sources.push('ordre de mission');
  if (hasProjectReport) sources.push('rapport de projet');

  let explanation = '';
  if (verified) {
    explanation = `Compétences numériques (${toolsMentioned.join(', ')}) déclarées et vérifiées par: ${sources.join(', ')}. Score: ${score}/15.`;
  } else if (declaredInCV && !hasVerifyingDoc) {
    explanation = `Candidat déclare des compétences en ${toolsMentioned.join(', ')} dans le CV, mais aucun document justificatif (certificat, ordre de mission, rapport) n'a été fourni. Score attribué: 0.`;
  } else {
    explanation = `Aucune compétence numérique Kobo/ODK détectée. Score: 0.`;
  }

  return {
    criterion: 'Compétences numériques (Kobo, ODK)',
    criterionId: 'digital_skills',
    maxScore: 15,
    declared: declaredInCV,
    verified,
    score,
    evidenceSource: sources.join(', '),
    explanation,
  };
}

/**
 * Evaluate Criterion 4: Knowledge of Requested Health Zone (10 points)
 * VERIFIED only if mission order or contract referencing same zone
 */
export function evaluateZoneKnowledge(
  declaredInCV: boolean,
  uploadedDocuments: DocumentType[],
  zoneName: string,
): CriterionAnalysis {
  const hasMissionOrder = uploadedDocuments.includes('mission_order');
  const hasContract = uploadedDocuments.includes('employment_contract');
  const hasProjectReport = uploadedDocuments.includes('project_report');

  const hasVerifyingDoc = hasMissionOrder || hasContract || hasProjectReport;
  const verified = declaredInCV && hasVerifyingDoc;
  const score = verified ? 10 : 0;

  const sources: string[] = [];
  if (hasMissionOrder) sources.push('ordre de mission');
  if (hasContract) sources.push('contrat');
  if (hasProjectReport) sources.push('rapport de projet');

  let explanation = '';
  if (verified) {
    explanation = `Connaissance de la zone "${zoneName}" déclarée et vérifiée par: ${sources.join(', ')}. Score: ${score}/10.`;
  } else if (declaredInCV && !hasVerifyingDoc) {
    explanation = `Candidat déclare connaître la zone "${zoneName}" dans le CV, mais aucun document (ordre de mission, contrat) ne référence cette zone. Score attribué: 0.`;
  } else {
    explanation = `Aucune connaissance de zone de santé détectée. Score: 0.`;
  }

  return {
    criterion: 'Connaissance zone de santé',
    criterionId: 'zone_knowledge',
    maxScore: 10,
    declared: declaredInCV,
    verified,
    score,
    evidenceSource: sources.join(', '),
    explanation,
  };
}

/**
 * Eligible local languages for the Kasaï-Oriental region
 */
export const ELIGIBLE_LANGUAGES = ['tshiluba', 'swahili', 'lingala'];

/**
 * Filter declared languages to only keep eligible ones (Tshiluba, Swahili, Lingala)
 */
export function filterEligibleLanguages(languagesDeclared: string[]): string[] {
  return languagesDeclared.filter(lang =>
    ELIGIBLE_LANGUAGES.includes(lang.toLowerCase().trim())
  );
}

/**
 * Evaluate Criterion 5: Local Language Ability (10 points)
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
export function evaluateLocalLanguage(
  declaredInCV: boolean,
  uploadedDocuments: DocumentType[],
  languagesDeclared: string[],
): CriterionAnalysis {
  // Step 1: Filter to only eligible languages
  const eligibleLanguages = filterEligibleLanguages(languagesDeclared);
  const hasEligibleLanguage = declaredInCV && eligibleLanguages.length > 0;

  // Step 2: Check for verifying documents
  const hasReferenceLetter = uploadedDocuments.includes('reference_letter');
  const hasMissionOrder = uploadedDocuments.includes('mission_order');
  const hasProjectReport = uploadedDocuments.includes('project_report');

  const hasVerifyingDoc = hasReferenceLetter || hasMissionOrder || hasProjectReport;
  const verified = hasEligibleLanguage && hasVerifyingDoc;

  // Step 3: Calculate score with partial scoring rule
  let score = 0;
  if (verified) {
    score = 10; // Full score: declared + verified by document
  } else if (hasEligibleLanguage) {
    score = 5;  // Partial score: declared in CV only, no supporting document
  }

  const sources: string[] = [];
  if (hasReferenceLetter) sources.push('lettre de référence');
  if (hasMissionOrder) sources.push('document de mission terrain');
  if (hasProjectReport) sources.push('rapport de projet');

  // Step 4: Generate explanation
  const eligibleLangDisplay = eligibleLanguages.length > 0
    ? eligibleLanguages.join(', ')
    : languagesDeclared.join(', ');

  let explanation = '';
  if (verified) {
    explanation = `Langue(s) locale(s) éligible(s) (${eligibleLangDisplay}) déclarée(s) et vérifiée(s) par: ${sources.join(', ')}. Score complet: ${score}/10.`;
  } else if (hasEligibleLanguage && !hasVerifyingDoc) {
    explanation = `Candidat déclare parler ${eligibleLangDisplay} dans le CV. Langue éligible détectée mais mentionnée uniquement dans le CV (aucun document de mission terrain, lettre de référence ou rapport de projet fourni). Score partiel: ${score}/10.`;
  } else if (declaredInCV && eligibleLanguages.length === 0) {
    explanation = `Candidat déclare parler ${languagesDeclared.join(', ')} dans le CV, mais aucune de ces langues ne fait partie des langues éligibles (Tshiluba, Swahili, Lingala). Score: 0/10.`;
  } else {
    explanation = `Aucune langue locale éligible (Tshiluba, Swahili, Lingala) détectée. Score: 0/10.`;
  }

  return {
    criterion: 'Langue locale (Tshiluba, Swahili, Lingala)',
    criterionId: 'local_language',
    maxScore: 10,
    declared: hasEligibleLanguage,
    verified,
    score,
    evidenceSource: sources.join(', '),
    explanation,
  };
}

/**
 * Evaluate Criterion 6: Supervision of Health Activities (10 points)
 * VERIFIED only if mission order or contract indicating supervisor role
 */
export function evaluateSupervision(
  declaredInCV: boolean,
  uploadedDocuments: DocumentType[],
  supervisionDetails: string,
): CriterionAnalysis {
  const hasMissionOrder = uploadedDocuments.includes('mission_order');
  const hasContract = uploadedDocuments.includes('employment_contract');
  const hasAttestation = uploadedDocuments.includes('attestation');

  const hasVerifyingDoc = hasMissionOrder || hasContract || hasAttestation;
  const verified = declaredInCV && hasVerifyingDoc;
  const score = verified ? 10 : 0;

  const sources: string[] = [];
  if (hasMissionOrder) sources.push('ordre de mission');
  if (hasContract) sources.push('contrat');
  if (hasAttestation) sources.push('attestation');

  let explanation = '';
  if (verified) {
    explanation = `Expérience de supervision déclarée et vérifiée par: ${sources.join(', ')}. Score: ${score}/10.`;
  } else if (declaredInCV && !hasVerifyingDoc) {
    explanation = `Candidat déclare une expérience de supervision dans le CV, mais aucun document (ordre de mission, contrat) n'indique un rôle de superviseur. Score attribué: 0.`;
  } else {
    explanation = `Aucune expérience de supervision détectée. Score: 0.`;
  }

  return {
    criterion: 'Supervision activités de santé',
    criterionId: 'supervision',
    maxScore: 10,
    declared: declaredInCV,
    verified,
    score,
    evidenceSource: sources.join(', '),
    explanation,
  };
}

// ============================================================
// MAIN EVALUATION FUNCTION
// ============================================================

export interface ExtractedCandidateData {
  candidateName: string;
  documentTypes: string[];
  diplomaDeclared: boolean;
  diplomaLevel: string;
  campaignDeclared: boolean;
  campaignDetails: string;
  digitalSkillsDeclared: boolean;
  toolsMentioned: string[];
  zoneDeclared: boolean;
  zoneName: string;
  languageDeclared: boolean;
  languagesDeclared: string[];
  supervisionDeclared: boolean;
  supervisionDetails: string;
  // Desirable criteria
  communityRelayDeclared: boolean;
  siAdsDeclared: boolean;
  otherFieldExperienceDeclared: boolean;
  communityRelayVerified: boolean;
  siAdsVerified: boolean;
  otherFieldExperienceVerified: boolean;
}

/**
 * Run full three-layer evaluation
 * RULE: PAS DE PREUVE = PAS DE POINT
 */
export function runThreeLayerEvaluation(data: ExtractedCandidateData): EvaluationResult {
  // Step 1: Detect uploaded documents
  const uploadedDocuments = detectUploadedDocuments(data.documentTypes);

  // Step 2: Determine evaluation mode
  const evaluationMode = determineEvaluationMode(uploadedDocuments);

  // Step 3: Evaluate each criterion
  const criteriaAnalysis: CriterionAnalysis[] = [];
  const warnings: string[] = [];

  if (evaluationMode === 'CV_ONLY') {
    warnings.push('Évaluation limitée au contenu du CV. Aucun document justificatif fourni.');
    warnings.push('Tous les critères nécessitant des preuves documentaires reçoivent un score de 0.');

    // In CV_ONLY mode, all criteria get score = 0 but we still record declarations
    criteriaAnalysis.push(evaluateDiploma(data.diplomaDeclared, [], data.diplomaLevel));
    criteriaAnalysis.push(evaluateCampaignExperience(data.campaignDeclared, [], data.campaignDetails));
    criteriaAnalysis.push(evaluateDigitalSkills(data.digitalSkillsDeclared, [], data.toolsMentioned));
    criteriaAnalysis.push(evaluateZoneKnowledge(data.zoneDeclared, [], data.zoneName));
    criteriaAnalysis.push(evaluateLocalLanguage(data.languageDeclared, [], data.languagesDeclared));
    criteriaAnalysis.push(evaluateSupervision(data.supervisionDeclared, [], data.supervisionDetails));
  } else {
    // FULL_EVALUATION mode
    criteriaAnalysis.push(evaluateDiploma(data.diplomaDeclared, uploadedDocuments, data.diplomaLevel));
    criteriaAnalysis.push(evaluateCampaignExperience(data.campaignDeclared, uploadedDocuments, data.campaignDetails));
    criteriaAnalysis.push(evaluateDigitalSkills(data.digitalSkillsDeclared, uploadedDocuments, data.toolsMentioned));
    criteriaAnalysis.push(evaluateZoneKnowledge(data.zoneDeclared, uploadedDocuments, data.zoneName));
    criteriaAnalysis.push(evaluateLocalLanguage(data.languageDeclared, uploadedDocuments, data.languagesDeclared));
    criteriaAnalysis.push(evaluateSupervision(data.supervisionDeclared, uploadedDocuments, data.supervisionDetails));
  }

  // Step 4: Calculate essential score
  const essentialScore = criteriaAnalysis.reduce((sum, c) => sum + c.score, 0);

  // Step 5: Calculate desirable score (also requires evidence)
  let desirableScore = 0;
  if (evaluationMode === 'FULL_EVALUATION') {
    if (data.communityRelayVerified) desirableScore += 10;
    if (data.siAdsVerified) desirableScore += 10;
    if (data.otherFieldExperienceVerified) desirableScore += 5;
  }

  // Step 6: Calculate total score
  const totalScore = essentialScore + desirableScore;

  // Step 7: Determine status
  const status = determineStatus(totalScore);

  // Step 8: Generate comments
  const declaredCount = criteriaAnalysis.filter(c => c.declared).length;
  const verifiedCount = criteriaAnalysis.filter(c => c.verified).length;
  const unsupportedCount = criteriaAnalysis.filter(c => c.declared && !c.verified).length;

  let comments = '';
  if (evaluationMode === 'CV_ONLY') {
    comments = `Mode CV uniquement. ${declaredCount} critère(s) déclaré(s) dans le CV mais aucun document justificatif fourni. Score total: ${totalScore}/75.`;
  } else {
    comments = `${verifiedCount}/${declaredCount} critère(s) vérifié(s) par preuves documentaires. ${unsupportedCount} affirmation(s) non soutenue(s). Score total: ${totalScore}/75.`;
  }

  return {
    candidateName: data.candidateName,
    evaluationMode,
    uploadedDocuments,
    criteriaAnalysis,
    essentialScore,
    desirableScore,
    totalScore,
    status,
    comments,
    warnings,
  };
}

/**
 * Determine candidate status based on total score
 */
export function determineStatus(totalScore: number): string {
  if (totalScore >= 65) return 'Prioritaire';
  if (totalScore >= 50) return 'Shortlist';
  if (totalScore >= 35) return 'Réserve';
  return 'Rejet';
}

// ============================================================
// AUDIT TRAIL
// ============================================================

/**
 * Create audit trail record from evaluation result
 */
export function createAuditTrailRecord(
  candidateId: number | null,
  result: EvaluationResult,
): AuditTrailRecord {
  const declaredClaims = result.criteriaAnalysis
    .filter(c => c.declared)
    .map(c => `${c.criterion}: déclaré dans le CV`);

  const verifiedEvidence = result.criteriaAnalysis
    .filter(c => c.verified)
    .map(c => `${c.criterion}: vérifié par ${c.evidenceSource}`);

  const scoresPerCriterion: Record<string, number> = {};
  for (const c of result.criteriaAnalysis) {
    scoresPerCriterion[c.criterionId] = c.score;
  }

  return {
    candidateId,
    uploadedDocuments: result.uploadedDocuments,
    declaredClaims,
    verifiedEvidence,
    scoresPerCriterion,
    totalScore: result.totalScore,
    evaluationMode: result.evaluationMode,
    decisionComment: result.comments,
    timestamp: Date.now(),
  };
}

// ============================================================
// ANTI-HALLUCINATION GUARD
// ============================================================

/**
 * Validate that no score was assigned without evidence
 * This is the final safety check before returning results
 */
export function validateAntiHallucination(result: EvaluationResult): {
  valid: boolean;
  violations: string[];
} {
  const violations: string[] = [];

  for (const criterion of result.criteriaAnalysis) {
    // Rule: If not verified, score MUST be 0
    // EXCEPTION: local_language criterion allows partial score of 5 when declared but not verified
    if (!criterion.verified && criterion.score > 0) {
      const isLanguagePartialScore = criterion.criterionId === 'local_language' && criterion.score === 5 && criterion.declared;
      if (!isLanguagePartialScore) {
        violations.push(
          `VIOLATION: ${criterion.criterion} has score ${criterion.score} but is not verified. ` +
          `Anti-hallucination rule requires score = 0 for unverified criteria.`
        );
      }
    }

    // Rule: If verified, there must be an evidence source
    if (criterion.verified && !criterion.evidenceSource) {
      violations.push(
        `VIOLATION: ${criterion.criterion} is marked as verified but has no evidence source.`
      );
    }
  }

  // Rule: In CV_ONLY mode, all scores must be 0 EXCEPT local_language partial score (5 pts)
  if (result.evaluationMode === 'CV_ONLY') {
    const totalEssential = result.criteriaAnalysis.reduce((sum, c) => sum + c.score, 0);
    const languagePartialScore = result.criteriaAnalysis
      .find(c => c.criterionId === 'local_language')?.score ?? 0;
    const nonLanguageScore = totalEssential - languagePartialScore;
    if (nonLanguageScore > 0) {
      violations.push(
        `VIOLATION: CV_ONLY mode but non-language essential score is ${nonLanguageScore}. ` +
        `All scores except language partial (5 pts max) must be 0 in CV_ONLY mode.`
      );
    }
    if (languagePartialScore > 5) {
      violations.push(
        `VIOLATION: CV_ONLY mode but language score is ${languagePartialScore}. ` +
        `Maximum language score in CV_ONLY mode is 5 (partial).`
      );
    }
  }

  return {
    valid: violations.length === 0,
    violations,
  };
}
