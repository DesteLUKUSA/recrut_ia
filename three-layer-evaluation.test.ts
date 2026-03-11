import { describe, it, expect } from 'vitest';
import {
  detectUploadedDocuments,
  determineEvaluationMode,
  evaluateDiploma,
  evaluateCampaignExperience,
  evaluateDigitalSkills,
  evaluateZoneKnowledge,
  evaluateLocalLanguage,
  evaluateSupervision,
  runThreeLayerEvaluation,
  determineStatus,
  createAuditTrailRecord,
  validateAntiHallucination,
  filterEligibleLanguages,
  ELIGIBLE_LANGUAGES,
  type ExtractedCandidateData,
  type DocumentType,
} from './three-layer-evaluation';

// ============================================================
// DOCUMENT DETECTION
// ============================================================

describe('detectUploadedDocuments', () => {
  it('should detect standard document types', () => {
    const result = detectUploadedDocuments(['cv', 'diploma', 'attestation']);
    expect(result).toEqual(['cv', 'diploma', 'attestation']);
  });

  it('should map French variations to standard types', () => {
    const result = detectUploadedDocuments(['lettre_de_motivation', 'diplome', 'ordre_de_mission']);
    expect(result).toEqual(['motivation_letter', 'diploma', 'mission_order']);
  });

  it('should map English variations to standard types', () => {
    const result = detectUploadedDocuments(['resume', 'cover_letter', 'service_certificate']);
    expect(result).toEqual(['cv', 'motivation_letter', 'attestation']);
  });

  it('should deduplicate document types', () => {
    const result = detectUploadedDocuments(['cv', 'curriculum_vitae', 'resume']);
    expect(result).toEqual(['cv']);
  });

  it('should return empty array for no documents', () => {
    const result = detectUploadedDocuments([]);
    expect(result).toEqual([]);
  });

  it('should ignore unknown document types', () => {
    const result = detectUploadedDocuments(['cv', 'unknown_doc', 'random_file']);
    expect(result).toEqual(['cv']);
  });
});

// ============================================================
// EVALUATION MODE
// ============================================================

describe('determineEvaluationMode', () => {
  it('should return CV_ONLY when only CV is uploaded', () => {
    expect(determineEvaluationMode(['cv'])).toBe('CV_ONLY');
  });

  it('should return CV_ONLY when no documents uploaded', () => {
    expect(determineEvaluationMode([])).toBe('CV_ONLY');
  });

  it('should return FULL_EVALUATION when supporting documents exist', () => {
    expect(determineEvaluationMode(['cv', 'diploma'])).toBe('FULL_EVALUATION');
  });

  it('should return FULL_EVALUATION with only non-CV documents', () => {
    expect(determineEvaluationMode(['attestation', 'mission_order'])).toBe('FULL_EVALUATION');
  });
});

// ============================================================
// CRITERION: DIPLOMA (10 pts)
// ============================================================

describe('evaluateDiploma - PAS DE PREUVE = PAS DE POINT', () => {
  it('should give 10 points when declared AND diploma document present', () => {
    const result = evaluateDiploma(true, ['diploma'], 'Graduat');
    expect(result.score).toBe(10);
    expect(result.verified).toBe(true);
    expect(result.declared).toBe(true);
  });

  it('should give 0 points when declared but NO diploma document', () => {
    const result = evaluateDiploma(true, ['cv', 'attestation'], 'Graduat');
    expect(result.score).toBe(0);
    expect(result.verified).toBe(false);
    expect(result.declared).toBe(true);
  });

  it('should give 0 points when not declared', () => {
    const result = evaluateDiploma(false, ['diploma'], '');
    expect(result.score).toBe(0);
    expect(result.verified).toBe(false);
  });

  it('should give 0 points when nothing provided', () => {
    const result = evaluateDiploma(false, [], '');
    expect(result.score).toBe(0);
  });
});

// ============================================================
// CRITERION: CAMPAIGN EXPERIENCE (20 pts)
// ============================================================

describe('evaluateCampaignExperience - PAS DE PREUVE = PAS DE POINT', () => {
  it('should give 20 points with mission order', () => {
    const result = evaluateCampaignExperience(true, ['mission_order'], 'Campagne MII');
    expect(result.score).toBe(20);
    expect(result.verified).toBe(true);
  });

  it('should give 20 points with attestation', () => {
    const result = evaluateCampaignExperience(true, ['attestation'], 'Campagne MII');
    expect(result.score).toBe(20);
    expect(result.verified).toBe(true);
  });

  it('should give 20 points with employment contract', () => {
    const result = evaluateCampaignExperience(true, ['employment_contract'], 'Campagne MII');
    expect(result.score).toBe(20);
    expect(result.verified).toBe(true);
  });

  it('should give 0 points when declared but NO proof', () => {
    const result = evaluateCampaignExperience(true, ['cv', 'diploma'], 'Campagne MII');
    expect(result.score).toBe(0);
    expect(result.verified).toBe(false);
    expect(result.declared).toBe(true);
  });

  it('should give 0 points when not declared', () => {
    const result = evaluateCampaignExperience(false, ['mission_order'], '');
    expect(result.score).toBe(0);
  });
});

// ============================================================
// CRITERION: DIGITAL SKILLS (15 pts)
// ============================================================

describe('evaluateDigitalSkills - PAS DE PREUVE = PAS DE POINT', () => {
  it('should give 15 points with training certificate', () => {
    const result = evaluateDigitalSkills(true, ['training_certificate'], ['Kobo', 'ODK']);
    expect(result.score).toBe(15);
    expect(result.verified).toBe(true);
  });

  it('should give 15 points with mission order', () => {
    const result = evaluateDigitalSkills(true, ['mission_order'], ['Kobo']);
    expect(result.score).toBe(15);
    expect(result.verified).toBe(true);
  });

  it('should give 0 points when declared but NO proof', () => {
    const result = evaluateDigitalSkills(true, ['cv', 'diploma'], ['Kobo', 'ODK']);
    expect(result.score).toBe(0);
    expect(result.verified).toBe(false);
  });

  it('should give 0 points when not declared', () => {
    const result = evaluateDigitalSkills(false, ['training_certificate'], []);
    expect(result.score).toBe(0);
  });
});

// ============================================================
// CRITERION: ZONE KNOWLEDGE (10 pts)
// ============================================================

describe('evaluateZoneKnowledge - PAS DE PREUVE = PAS DE POINT', () => {
  it('should give 10 points with mission order', () => {
    const result = evaluateZoneKnowledge(true, ['mission_order'], 'Tshilenge');
    expect(result.score).toBe(10);
    expect(result.verified).toBe(true);
  });

  it('should give 0 points when declared but NO proof', () => {
    const result = evaluateZoneKnowledge(true, ['cv'], 'Tshilenge');
    expect(result.score).toBe(0);
    expect(result.verified).toBe(false);
  });
});

// ============================================================
// ELIGIBLE LANGUAGES FILTER
// ============================================================

describe('filterEligibleLanguages', () => {
  it('should keep only Tshiluba, Swahili, Lingala', () => {
    const result = filterEligibleLanguages(['Tshiluba', 'Français', 'Swahili', 'Anglais', 'Lingala']);
    expect(result).toEqual(['Tshiluba', 'Swahili', 'Lingala']);
  });

  it('should be case-insensitive', () => {
    const result = filterEligibleLanguages(['TSHILUBA', 'swahili', 'LiNgAlA']);
    expect(result).toEqual(['TSHILUBA', 'swahili', 'LiNgAlA']);
  });

  it('should return empty for non-eligible languages', () => {
    const result = filterEligibleLanguages(['Français', 'Anglais', 'Portugais']);
    expect(result).toEqual([]);
  });

  it('should handle empty array', () => {
    const result = filterEligibleLanguages([]);
    expect(result).toEqual([]);
  });

  it('should trim whitespace', () => {
    const result = filterEligibleLanguages([' Tshiluba ', '  Swahili']);
    expect(result).toEqual([' Tshiluba ', '  Swahili']);
  });
});

describe('ELIGIBLE_LANGUAGES constant', () => {
  it('should contain exactly 3 languages', () => {
    expect(ELIGIBLE_LANGUAGES).toHaveLength(3);
    expect(ELIGIBLE_LANGUAGES).toContain('tshiluba');
    expect(ELIGIBLE_LANGUAGES).toContain('swahili');
    expect(ELIGIBLE_LANGUAGES).toContain('lingala');
  });
});

// ============================================================
// CRITERION: LOCAL LANGUAGE (10 pts) - PARTIAL SCORING
// ============================================================

describe('evaluateLocalLanguage - Partial Scoring Rule', () => {
  it('should give 10 points when eligible language declared AND verified by reference letter', () => {
    const result = evaluateLocalLanguage(true, ['reference_letter'], ['Tshiluba']);
    expect(result.score).toBe(10);
    expect(result.verified).toBe(true);
    expect(result.declared).toBe(true);
  });

  it('should give 10 points when eligible language declared AND verified by mission order', () => {
    const result = evaluateLocalLanguage(true, ['mission_order'], ['Swahili']);
    expect(result.score).toBe(10);
    expect(result.verified).toBe(true);
  });

  it('should give 10 points when eligible language declared AND verified by project report', () => {
    const result = evaluateLocalLanguage(true, ['project_report'], ['Lingala']);
    expect(result.score).toBe(10);
    expect(result.verified).toBe(true);
  });

  it('should give 5 points when eligible language mentioned in CV only (no document)', () => {
    const result = evaluateLocalLanguage(true, ['cv'], ['Tshiluba', 'Français']);
    expect(result.score).toBe(5);
    expect(result.verified).toBe(false);
    expect(result.declared).toBe(true);
    expect(result.explanation).toContain('Score partiel');
  });

  it('should give 5 points when eligible language mentioned with no documents at all', () => {
    const result = evaluateLocalLanguage(true, [], ['Swahili']);
    expect(result.score).toBe(5);
    expect(result.verified).toBe(false);
    expect(result.declared).toBe(true);
  });

  it('should give 0 points when languages declared but NONE are eligible', () => {
    const result = evaluateLocalLanguage(true, ['reference_letter'], ['Français', 'Anglais']);
    expect(result.score).toBe(0);
    expect(result.declared).toBe(false); // no eligible language = not declared
    expect(result.explanation).toContain('ne fait partie des langues éligibles');
  });

  it('should give 0 points when no language declared at all', () => {
    const result = evaluateLocalLanguage(false, ['reference_letter'], []);
    expect(result.score).toBe(0);
    expect(result.declared).toBe(false);
    expect(result.explanation).toContain('Aucune langue locale éligible');
  });

  it('should give 0 points when declaredInCV is false even with eligible languages in array', () => {
    const result = evaluateLocalLanguage(false, ['reference_letter'], ['Tshiluba']);
    expect(result.score).toBe(0);
    expect(result.declared).toBe(false);
  });

  it('should filter eligible from mixed language list for scoring', () => {
    const result = evaluateLocalLanguage(true, ['reference_letter'], ['Tshiluba', 'Français', 'Lingala']);
    expect(result.score).toBe(10);
    expect(result.verified).toBe(true);
    expect(result.explanation).toContain('Tshiluba');
    expect(result.explanation).toContain('Lingala');
  });

  it('should give 5 points for mixed languages with eligible ones but no document', () => {
    const result = evaluateLocalLanguage(true, ['cv', 'diploma'], ['Français', 'Tshiluba', 'Anglais']);
    expect(result.score).toBe(5);
    expect(result.verified).toBe(false);
    expect(result.declared).toBe(true);
  });

  it('should not count diploma or attestation as language evidence', () => {
    const result = evaluateLocalLanguage(true, ['diploma', 'attestation'], ['Tshiluba']);
    expect(result.score).toBe(5); // No valid language evidence doc
    expect(result.verified).toBe(false);
  });
});

// ============================================================
// CRITERION: SUPERVISION (10 pts)
// ============================================================

describe('evaluateSupervision - PAS DE PREUVE = PAS DE POINT', () => {
  it('should give 10 points with mission order', () => {
    const result = evaluateSupervision(true, ['mission_order'], 'Superviseur campagne');
    expect(result.score).toBe(10);
    expect(result.verified).toBe(true);
  });

  it('should give 10 points with attestation', () => {
    const result = evaluateSupervision(true, ['attestation'], 'Superviseur');
    expect(result.score).toBe(10);
    expect(result.verified).toBe(true);
  });

  it('should give 0 points when declared but NO proof', () => {
    const result = evaluateSupervision(true, ['cv', 'diploma'], 'Superviseur');
    expect(result.score).toBe(0);
    expect(result.verified).toBe(false);
  });
});

// ============================================================
// FULL THREE-LAYER EVALUATION
// ============================================================

describe('runThreeLayerEvaluation - PAS DE PREUVE = PAS DE POINT', () => {
  const makeBaseData = (): ExtractedCandidateData => ({
    candidateName: 'Jean Mukendi',
    documentTypes: ['cv'],
    diplomaDeclared: true,
    diplomaLevel: 'Graduat',
    campaignDeclared: true,
    campaignDetails: 'Campagne MII 2023',
    digitalSkillsDeclared: true,
    toolsMentioned: ['Kobo', 'ODK'],
    zoneDeclared: true,
    zoneName: 'Tshilenge',
    languageDeclared: true,
    languagesDeclared: ['Tshiluba', 'Français'],
    supervisionDeclared: true,
    supervisionDetails: 'Superviseur campagne',
    communityRelayDeclared: true,
    siAdsDeclared: true,
    otherFieldExperienceDeclared: true,
    communityRelayVerified: false,
    siAdsVerified: false,
    otherFieldExperienceVerified: false,
  });

  it('CV_ONLY mode: all scores 0 EXCEPT language partial (5 pts for eligible language)', () => {
    const data = makeBaseData();
    // Only CV uploaded - no supporting documents
    const result = runThreeLayerEvaluation(data);

    expect(result.evaluationMode).toBe('CV_ONLY');
    // Language gets 5 pts partial (Tshiluba is eligible)
    expect(result.essentialScore).toBe(5);
    expect(result.desirableScore).toBe(0);
    expect(result.totalScore).toBe(5);
    expect(result.status).toBe('Rejet'); // 5 < 35

    // All criteria except language should be declared but NOT verified with score 0
    for (const c of result.criteriaAnalysis) {
      if (c.criterionId === 'local_language') {
        expect(c.declared).toBe(true);
        expect(c.verified).toBe(false);
        expect(c.score).toBe(5); // Partial score for eligible language in CV
      } else {
        expect(c.declared).toBe(true);
        expect(c.verified).toBe(false);
        expect(c.score).toBe(0);
      }
    }

    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it('CV_ONLY mode: 0 pts for language if no eligible language', () => {
    const data = makeBaseData();
    data.languagesDeclared = ['Français', 'Anglais']; // No eligible language
    const result = runThreeLayerEvaluation(data);

    expect(result.evaluationMode).toBe('CV_ONLY');
    const langCrit = result.criteriaAnalysis.find(c => c.criterionId === 'local_language');
    expect(langCrit?.score).toBe(0);
    expect(langCrit?.declared).toBe(false); // no eligible language = not declared
  });

  it('FULL_EVALUATION: should score only verified criteria', () => {
    const data = makeBaseData();
    data.documentTypes = ['cv', 'diploma', 'mission_order'];
    // diploma + mission_order present

    const result = runThreeLayerEvaluation(data);

    expect(result.evaluationMode).toBe('FULL_EVALUATION');
    
    // Diploma: declared + diploma doc = 10
    const diplomaCrit = result.criteriaAnalysis.find(c => c.criterionId === 'diploma');
    expect(diplomaCrit?.score).toBe(10);
    expect(diplomaCrit?.verified).toBe(true);

    // Campaign: declared + mission_order = 20
    const campaignCrit = result.criteriaAnalysis.find(c => c.criterionId === 'campaign_experience');
    expect(campaignCrit?.score).toBe(20);
    expect(campaignCrit?.verified).toBe(true);

    // Digital skills: declared + mission_order = 15
    const digitalCrit = result.criteriaAnalysis.find(c => c.criterionId === 'digital_skills');
    expect(digitalCrit?.score).toBe(15);
    expect(digitalCrit?.verified).toBe(true);

    // Zone: declared + mission_order = 10
    const zoneCrit = result.criteriaAnalysis.find(c => c.criterionId === 'zone_knowledge');
    expect(zoneCrit?.score).toBe(10);
    expect(zoneCrit?.verified).toBe(true);

    // Language: declared + mission_order = 10
    const langCrit = result.criteriaAnalysis.find(c => c.criterionId === 'local_language');
    expect(langCrit?.score).toBe(10);
    expect(langCrit?.verified).toBe(true);

    // Supervision: declared + mission_order = 10
    const supCrit = result.criteriaAnalysis.find(c => c.criterionId === 'supervision');
    expect(supCrit?.score).toBe(10);
    expect(supCrit?.verified).toBe(true);

    expect(result.essentialScore).toBe(75);
  });

  it('FULL_EVALUATION: partial documents = partial score (language gets 5 pts partial)', () => {
    const data = makeBaseData();
    data.documentTypes = ['cv', 'diploma'];
    // Only diploma document - no mission order, no reference letter

    const result = runThreeLayerEvaluation(data);

    expect(result.evaluationMode).toBe('FULL_EVALUATION');

    // Diploma: declared + diploma doc = 10
    const diplomaCrit = result.criteriaAnalysis.find(c => c.criterionId === 'diploma');
    expect(diplomaCrit?.score).toBe(10);

    // Campaign: declared but NO mission order/attestation = 0
    const campaignCrit = result.criteriaAnalysis.find(c => c.criterionId === 'campaign_experience');
    expect(campaignCrit?.score).toBe(0);
    expect(campaignCrit?.declared).toBe(true);
    expect(campaignCrit?.verified).toBe(false);

    // Digital skills: declared but NO training cert/mission order = 0
    const digitalCrit = result.criteriaAnalysis.find(c => c.criterionId === 'digital_skills');
    expect(digitalCrit?.score).toBe(0);

    // Language: declared + eligible (Tshiluba) but NO reference letter/mission order/project report = 5 pts partial
    const langCrit = result.criteriaAnalysis.find(c => c.criterionId === 'local_language');
    expect(langCrit?.score).toBe(5);
    expect(langCrit?.declared).toBe(true);
    expect(langCrit?.verified).toBe(false);

    expect(result.essentialScore).toBe(15); // 10 diploma + 5 language partial
  });

  it('FULL_EVALUATION: desirable criteria also require evidence', () => {
    const data = makeBaseData();
    data.documentTypes = ['cv', 'attestation', 'mission_order'];
    data.communityRelayVerified = true;
    data.siAdsVerified = true;
    data.otherFieldExperienceVerified = true;

    const result = runThreeLayerEvaluation(data);

    expect(result.desirableScore).toBe(25); // 10 + 10 + 5
  });

  it('CV_ONLY: desirable criteria should be 0 (language partial still applies)', () => {
    const data = makeBaseData();
    data.communityRelayVerified = true; // even if flagged, CV_ONLY mode
    data.siAdsVerified = true;

    const result = runThreeLayerEvaluation(data);

    expect(result.evaluationMode).toBe('CV_ONLY');
    expect(result.desirableScore).toBe(0);
    // Language partial score still applies in CV_ONLY
    expect(result.essentialScore).toBe(5); // only language partial
  });

  it('should not declare criteria that are not mentioned', () => {
    const data = makeBaseData();
    data.diplomaDeclared = false;
    data.campaignDeclared = false;
    data.digitalSkillsDeclared = false;
    data.zoneDeclared = false;
    data.languageDeclared = false;
    data.supervisionDeclared = false;
    data.documentTypes = ['cv', 'diploma', 'mission_order'];

    const result = runThreeLayerEvaluation(data);

    // Even with documents present, if not declared in CV, score = 0
    for (const c of result.criteriaAnalysis) {
      expect(c.declared).toBe(false);
      expect(c.verified).toBe(false);
      expect(c.score).toBe(0);
    }
  });
});

// ============================================================
// STATUS DETERMINATION
// ============================================================

describe('determineStatus', () => {
  it('should return Prioritaire for score >= 65', () => {
    expect(determineStatus(65)).toBe('Prioritaire');
    expect(determineStatus(75)).toBe('Prioritaire');
    expect(determineStatus(100)).toBe('Prioritaire');
  });

  it('should return Shortlist for score 50-64', () => {
    expect(determineStatus(50)).toBe('Shortlist');
    expect(determineStatus(64)).toBe('Shortlist');
  });

  it('should return Réserve for score 35-49', () => {
    expect(determineStatus(35)).toBe('Réserve');
    expect(determineStatus(49)).toBe('Réserve');
  });

  it('should return Rejet for score < 35', () => {
    expect(determineStatus(0)).toBe('Rejet');
    expect(determineStatus(34)).toBe('Rejet');
  });
});

// ============================================================
// AUDIT TRAIL
// ============================================================

describe('createAuditTrailRecord', () => {
  it('should create a complete audit record', () => {
    const data: ExtractedCandidateData = {
      candidateName: 'Test User',
      documentTypes: ['cv', 'diploma'],
      diplomaDeclared: true,
      diplomaLevel: 'Graduat',
      campaignDeclared: false,
      campaignDetails: '',
      digitalSkillsDeclared: false,
      toolsMentioned: [],
      zoneDeclared: false,
      zoneName: '',
      languageDeclared: false,
      languagesDeclared: [],
      supervisionDeclared: false,
      supervisionDetails: '',
      communityRelayDeclared: false,
      siAdsDeclared: false,
      otherFieldExperienceDeclared: false,
      communityRelayVerified: false,
      siAdsVerified: false,
      otherFieldExperienceVerified: false,
    };

    const evalResult = runThreeLayerEvaluation(data);
    const audit = createAuditTrailRecord(42, evalResult);

    expect(audit.candidateId).toBe(42);
    expect(audit.evaluationMode).toBe('FULL_EVALUATION');
    expect(audit.totalScore).toBe(10); // only diploma verified
    expect(audit.declaredClaims.length).toBe(1); // only diploma declared
    expect(audit.verifiedEvidence.length).toBe(1); // only diploma verified
    expect(audit.scoresPerCriterion['diploma']).toBe(10);
    expect(audit.timestamp).toBeGreaterThan(0);
  });
});

// ============================================================
// ANTI-HALLUCINATION GUARD
// ============================================================

describe('validateAntiHallucination', () => {
  it('should pass for valid evaluation (no unverified scores)', () => {
    const data: ExtractedCandidateData = {
      candidateName: 'Test',
      documentTypes: ['cv', 'diploma'],
      diplomaDeclared: true,
      diplomaLevel: 'Graduat',
      campaignDeclared: false,
      campaignDetails: '',
      digitalSkillsDeclared: false,
      toolsMentioned: [],
      zoneDeclared: false,
      zoneName: '',
      languageDeclared: false,
      languagesDeclared: [],
      supervisionDeclared: false,
      supervisionDetails: '',
      communityRelayDeclared: false,
      siAdsDeclared: false,
      otherFieldExperienceDeclared: false,
      communityRelayVerified: false,
      siAdsVerified: false,
      otherFieldExperienceVerified: false,
    };

    const evalResult = runThreeLayerEvaluation(data);
    const check = validateAntiHallucination(evalResult);

    expect(check.valid).toBe(true);
    expect(check.violations).toEqual([]);
  });

  it('should detect violations in CV_ONLY mode with non-zero scores (non-language)', () => {
    // Manually create a bad result to test the guard
    const badResult = {
      candidateName: 'Bad Test',
      evaluationMode: 'CV_ONLY' as const,
      uploadedDocuments: ['cv' as DocumentType],
      criteriaAnalysis: [
        {
          criterion: 'Diplôme',
          criterionId: 'diploma',
          maxScore: 10,
          declared: true,
          verified: false,
          score: 10, // VIOLATION: score > 0 but not verified (non-language)
          evidenceSource: '',
          explanation: '',
        },
      ],
      essentialScore: 10,
      desirableScore: 0,
      totalScore: 10,
      status: 'Rejet',
      comments: '',
      warnings: [],
    };

    const check = validateAntiHallucination(badResult);

    expect(check.valid).toBe(false);
    expect(check.violations.length).toBeGreaterThan(0);
    expect(check.violations[0]).toContain('VIOLATION');
  });

  it('should ALLOW language partial score of 5 in CV_ONLY mode (exception)', () => {
    const badResult = {
      candidateName: 'Language Partial Test',
      evaluationMode: 'CV_ONLY' as const,
      uploadedDocuments: ['cv' as DocumentType],
      criteriaAnalysis: [
        {
          criterion: 'Langue locale',
          criterionId: 'local_language',
          maxScore: 10,
          declared: true,
          verified: false,
          score: 5, // ALLOWED: language partial score exception
          evidenceSource: '',
          explanation: 'Score partiel',
        },
      ],
      essentialScore: 5,
      desirableScore: 0,
      totalScore: 5,
      status: 'Rejet',
      comments: '',
      warnings: [],
    };

    const check = validateAntiHallucination(badResult);
    expect(check.valid).toBe(true);
    expect(check.violations).toEqual([]);
  });

  it('should REJECT language score > 5 in CV_ONLY mode', () => {
    const badResult = {
      candidateName: 'Language Too High Test',
      evaluationMode: 'CV_ONLY' as const,
      uploadedDocuments: ['cv' as DocumentType],
      criteriaAnalysis: [
        {
          criterion: 'Langue locale',
          criterionId: 'local_language',
          maxScore: 10,
          declared: true,
          verified: false,
          score: 10, // VIOLATION: language score > 5 without verification
          evidenceSource: '',
          explanation: '',
        },
      ],
      essentialScore: 10,
      desirableScore: 0,
      totalScore: 10,
      status: 'Rejet',
      comments: '',
      warnings: [],
    };

    const check = validateAntiHallucination(badResult);
    expect(check.valid).toBe(false);
    expect(check.violations.length).toBeGreaterThan(0);
  });

  it('should detect verified criterion without evidence source', () => {
    const badResult = {
      candidateName: 'Bad Test',
      evaluationMode: 'FULL_EVALUATION' as const,
      uploadedDocuments: ['cv' as DocumentType, 'diploma' as DocumentType],
      criteriaAnalysis: [
        {
          criterion: 'Diplôme',
          criterionId: 'diploma',
          maxScore: 10,
          declared: true,
          verified: true,
          score: 10,
          evidenceSource: '', // VIOLATION: verified but no evidence source
          explanation: '',
        },
      ],
      essentialScore: 10,
      desirableScore: 0,
      totalScore: 10,
      status: 'Rejet',
      comments: '',
      warnings: [],
    };

    const check = validateAntiHallucination(badResult);

    expect(check.valid).toBe(false);
    expect(check.violations.some(v => v.includes('no evidence source'))).toBe(true);
  });
});

// ============================================================
// INTEGRATION: COMPLETE SCORING SCENARIOS
// ============================================================

describe('Complete scoring scenarios', () => {
  it('Scenario: Candidate with all documents = maximum score', () => {
    const data: ExtractedCandidateData = {
      candidateName: 'Candidat Parfait',
      documentTypes: ['cv', 'motivation_letter', 'diploma', 'attestation', 'mission_order', 'training_certificate', 'reference_letter', 'project_report'],
      diplomaDeclared: true,
      diplomaLevel: 'Licence',
      campaignDeclared: true,
      campaignDetails: 'Campagne MII/MILD 2023',
      digitalSkillsDeclared: true,
      toolsMentioned: ['Kobo', 'ODK', 'Excel'],
      zoneDeclared: true,
      zoneName: 'Tshilenge',
      languageDeclared: true,
      languagesDeclared: ['Tshiluba', 'Français'],
      supervisionDeclared: true,
      supervisionDetails: 'Superviseur de campagne MII',
      communityRelayDeclared: true,
      siAdsDeclared: true,
      otherFieldExperienceDeclared: true,
      communityRelayVerified: true,
      siAdsVerified: true,
      otherFieldExperienceVerified: true,
    };

    const result = runThreeLayerEvaluation(data);

    expect(result.evaluationMode).toBe('FULL_EVALUATION');
    expect(result.essentialScore).toBe(75); // 10+20+15+10+10+10
    expect(result.desirableScore).toBe(25); // 10+10+5
    expect(result.totalScore).toBe(100);
    expect(result.status).toBe('Prioritaire');

    // Anti-hallucination check should pass
    const check = validateAntiHallucination(result);
    expect(check.valid).toBe(true);
  });

  it('Scenario: Candidate with CV only + eligible language = score 5 (partial)', () => {
    const data: ExtractedCandidateData = {
      candidateName: 'Candidat CV Seul',
      documentTypes: ['cv'],
      diplomaDeclared: true,
      diplomaLevel: 'Graduat',
      campaignDeclared: true,
      campaignDetails: 'Campagne MII 2022',
      digitalSkillsDeclared: true,
      toolsMentioned: ['Kobo'],
      zoneDeclared: true,
      zoneName: 'Kansele',
      languageDeclared: true,
      languagesDeclared: ['Tshiluba'],
      supervisionDeclared: true,
      supervisionDetails: 'Superviseur',
      communityRelayDeclared: true,
      siAdsDeclared: false,
      otherFieldExperienceDeclared: false,
      communityRelayVerified: false,
      siAdsVerified: false,
      otherFieldExperienceVerified: false,
    };

    const result = runThreeLayerEvaluation(data);

    expect(result.evaluationMode).toBe('CV_ONLY');
    expect(result.totalScore).toBe(5); // Only language partial
    expect(result.status).toBe('Rejet'); // 5 < 35
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it('Scenario: Candidate with CV only + NO eligible language = score 0', () => {
    const data: ExtractedCandidateData = {
      candidateName: 'Candidat CV Seul Sans Langue',
      documentTypes: ['cv'],
      diplomaDeclared: true,
      diplomaLevel: 'Graduat',
      campaignDeclared: true,
      campaignDetails: 'Campagne MII 2022',
      digitalSkillsDeclared: true,
      toolsMentioned: ['Kobo'],
      zoneDeclared: true,
      zoneName: 'Kansele',
      languageDeclared: true,
      languagesDeclared: ['Français', 'Anglais'], // No eligible language
      supervisionDeclared: true,
      supervisionDetails: 'Superviseur',
      communityRelayDeclared: true,
      siAdsDeclared: false,
      otherFieldExperienceDeclared: false,
      communityRelayVerified: false,
      siAdsVerified: false,
      otherFieldExperienceVerified: false,
    };

    const result = runThreeLayerEvaluation(data);

    expect(result.evaluationMode).toBe('CV_ONLY');
    expect(result.totalScore).toBe(0);
    expect(result.status).toBe('Rejet');
  });

  it('Scenario: Candidate with diploma only = 10 points', () => {
    const data: ExtractedCandidateData = {
      candidateName: 'Candidat Diplôme Seul',
      documentTypes: ['cv', 'diploma'],
      diplomaDeclared: true,
      diplomaLevel: 'Graduat',
      campaignDeclared: true,
      campaignDetails: 'Campagne MII',
      digitalSkillsDeclared: false,
      toolsMentioned: [],
      zoneDeclared: false,
      zoneName: '',
      languageDeclared: false,
      languagesDeclared: [],
      supervisionDeclared: false,
      supervisionDetails: '',
      communityRelayDeclared: false,
      siAdsDeclared: false,
      otherFieldExperienceDeclared: false,
      communityRelayVerified: false,
      siAdsVerified: false,
      otherFieldExperienceVerified: false,
    };

    const result = runThreeLayerEvaluation(data);

    expect(result.evaluationMode).toBe('FULL_EVALUATION');
    expect(result.essentialScore).toBe(10); // diploma only
    // Campaign declared but no proof = 0
    const campaignCrit = result.criteriaAnalysis.find(c => c.criterionId === 'campaign_experience');
    expect(campaignCrit?.score).toBe(0);
    expect(campaignCrit?.declared).toBe(true);
    expect(campaignCrit?.verified).toBe(false);
  });
});
