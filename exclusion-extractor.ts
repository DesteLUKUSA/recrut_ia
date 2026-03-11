/**
 * Exclusion Criteria Extractor Module
 *
 * Detects and extracts the 5 exclusion criteria from CV and supporting documents:
 * 1. CV with 3 signed reference persons
 * 2. Signed motivation letter
 * 3. Copy of diploma or academic certificate
 * 4. Other required supporting documents
 * 5. Valid requested health zone explicitly indicated by the candidate
 *
 * Returns structured data for exclusion scoring logic
 */

export interface ExclusionCriteria {
  cv_3_references_signed: 0 | 1;
  motivation_letter_signed: 0 | 1;
  diploma_copy_present: 0 | 1;
  supporting_documents_present: 0 | 1;
  requested_health_zone_present: 0 | 1;
  requested_health_zone_value: string;
}

export interface ExclusionExtractionResult extends ExclusionCriteria {
  extraction_confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  extraction_details: {
    references_found: string[];
    motivation_letter_details: string;
    diploma_details: string;
    supporting_docs_found: string[];
    health_zone_context: string;
  };
}

// List of 19 eligible health zones in Kasaï-Oriental
export const ELIGIBLE_HEALTH_ZONES = [
  'Bibanga',
  'Bipemba',
  'Bonzola',
  'Cilundu',
  'Dibindi',
  'Diulu',
  'Kabeya Kamuanga',
  'Kasansa',
  'Kansele',
  'Lubilanji',
  'Lukelenge',
  'Miabi',
  'Mpokolo',
  'Mukumbi',
  'Muya',
  'Nzaba',
  'Tshilenge',
  'Tshishimbi',
  'Tshitenge',
];

/**
 * Normalize a health zone name for comparison
 * Handles: uppercase, accents, extra spaces, punctuation
 */
export function normalizeHealthZone(zone: string): string {
  if (!zone) return '';

  return zone
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Remove accents
    .replace(/\s+/g, ' ') // Normalize spaces
    .replace(/[^\w\s]/g, ''); // Remove punctuation except spaces
}

/**
 * Check if a health zone is valid (in the eligible list)
 */
export function isHealthZoneValid(zone: string): boolean {
  if (!zone) return false;

  const normalized = normalizeHealthZone(zone);
  const normalizedEligible = ELIGIBLE_HEALTH_ZONES.map(z => normalizeHealthZone(z));

  return normalizedEligible.includes(normalized);
}

/**
 * Find the canonical health zone name from the eligible list
 */
export function getCanonicalHealthZone(zone: string): string | null {
  if (!zone) return null;

  const normalized = normalizeHealthZone(zone);
  const eligible = ELIGIBLE_HEALTH_ZONES.map(z => ({
    original: z,
    normalized: normalizeHealthZone(z),
  }));

  const match = eligible.find(e => e.normalized === normalized);
  return match ? match.original : null;
}

/**
 * Extract exclusion criteria from CV text and document metadata
 *
 * @param cvText - Full CV text
 * @param documentMetadata - Metadata about supporting documents
 * @returns ExclusionExtractionResult with all criteria detected
 */
export function extractExclusionCriteria(
  cvText: string,
  documentMetadata?: {
    hasMotivationLetter?: boolean;
    motivationLetterSigned?: boolean;
    hasDiplomaCopy?: boolean;
    diplomaCopySigned?: boolean;
    supportingDocuments?: Array<{
      type: string;
      name: string;
      signed?: boolean;
    }>;
  }
): ExclusionExtractionResult {
  const result: ExclusionExtractionResult = {
    cv_3_references_signed: 0,
    motivation_letter_signed: 0,
    diploma_copy_present: 0,
    supporting_documents_present: 0,
    requested_health_zone_present: 0,
    requested_health_zone_value: '',
    extraction_confidence: 'MEDIUM',
    extraction_details: {
      references_found: [],
      motivation_letter_details: '',
      diploma_details: '',
      supporting_docs_found: [],
      health_zone_context: '',
    },
  };

  // 1. Detect CV with 3 signed reference persons
  const referencesSection = extractReferencesSection(cvText);
  if (referencesSection) {
    const signedReferences = detectSignedReferences(referencesSection);
    if (signedReferences.count >= 3) {
      result.cv_3_references_signed = 1;
      result.extraction_details.references_found = signedReferences.names;
    }
  }

  // 2. Detect signed motivation letter
  if (documentMetadata?.hasMotivationLetter) {
    if (documentMetadata.motivationLetterSigned) {
      result.motivation_letter_signed = 1;
      result.extraction_details.motivation_letter_details = 'Signed motivation letter detected in documents';
    }
  } else {
    // Try to detect from CV text
    const hasMotivationLetter = detectMotivationLetter(cvText);
    if (hasMotivationLetter.present && hasMotivationLetter.signed) {
      result.motivation_letter_signed = 1;
      result.extraction_details.motivation_letter_details = hasMotivationLetter.details;
    }
  }

  // 3. Detect diploma copy
  if (documentMetadata?.hasDiplomaCopy) {
    result.diploma_copy_present = 1;
    result.extraction_details.diploma_details = 'Diploma copy detected in documents';
  } else {
    // Try to detect from CV text
    const hasDiploma = detectDiplomaCopy(cvText);
    if (hasDiploma.present) {
      result.diploma_copy_present = 1;
      result.extraction_details.diploma_details = hasDiploma.details;
    }
  }

  // 4. Detect other supporting documents
  if (documentMetadata?.supportingDocuments && documentMetadata.supportingDocuments.length > 0) {
    result.supporting_documents_present = 1;
    result.extraction_details.supporting_docs_found = documentMetadata.supportingDocuments
      .map(doc => `${doc.type}: ${doc.name}${doc.signed ? ' (signed)' : ''}`);
  } else {
    // Try to detect from CV text
    const hasSupportingDocs = detectSupportingDocuments(cvText);
    if (hasSupportingDocs.present) {
      result.supporting_documents_present = 1;
      result.extraction_details.supporting_docs_found = hasSupportingDocs.documents;
    }
  }

  // 5. Extract requested health zone
  const healthZone = extractRequestedHealthZone(cvText);
  if (healthZone.present && healthZone.value) {
    result.requested_health_zone_present = 1;
    result.requested_health_zone_value = healthZone.value;
    result.extraction_details.health_zone_context = healthZone.context;
  }

  return result;
}

/**
 * Extract the references section from CV text
 */
function extractReferencesSection(cvText: string): string | null {
  const patterns = [
    /(?:références|references|referees|contacts professionnels)[\s\S]{0,500}(?=\n\n|\Z)/i,
    /(?:contact|referee|reference)[\s\S]{0,300}(?=\n\n|\Z)/i,
  ];

  for (const pattern of patterns) {
    const match = cvText.match(pattern);
    if (match) return match[0];
  }

  return null;
}

/**
 * Detect signed references in the references section
 */
function detectSignedReferences(
  referencesText: string
): { count: number; names: string[] } {
  const signaturePatterns = [
    /(?:signé|signed|signature|paraphé|initialed)/i,
    /\[.*?signature.*?\]/i,
    /___+\s*(?:signature|sig)/i,
  ];

  const lines = referencesText.split('\n');
  const signedRefs: string[] = [];

  for (const line of lines) {
    const hasSignature = signaturePatterns.some(pattern => pattern.test(line));
    if (hasSignature) {
      // Extract name if possible
      const nameMatch = line.match(/^([^:,\-]+)/);
      if (nameMatch) {
        signedRefs.push(nameMatch[1].trim());
      } else {
        signedRefs.push(line.trim());
      }
    }
  }

  return {
    count: signedRefs.length,
    names: signedRefs,
  };
}

/**
 * Detect motivation letter in CV
 */
function detectMotivationLetter(
  cvText: string
): { present: boolean; signed: boolean; details: string } {
  const patterns = [
    /lettre de motivation/i,
    /motivation letter/i,
    /cover letter/i,
  ];

  const present = patterns.some(pattern => pattern.test(cvText));

  if (!present) {
    return { present: false, signed: false, details: '' };
  }

  const signed =
    /(?:signé|signed|signature|paraphé)/i.test(cvText) &&
    /lettre de motivation|motivation letter|cover letter/i.test(cvText);

  return {
    present: true,
    signed,
    details: signed ? 'Signed motivation letter detected in CV' : 'Motivation letter detected but not signed',
  };
}

/**
 * Detect diploma copy in CV
 */
function detectDiplomaCopy(
  cvText: string
): { present: boolean; details: string } {
  const patterns = [
    /copie.*diplôme|diploma copy|certified copy/i,
    /diplôme.*(?:joint|attached|ci-joint)/i,
    /certificate.*(?:joint|attached|ci-joint)/i,
  ];

  const present = patterns.some(pattern => pattern.test(cvText));

  return {
    present,
    details: present ? 'Diploma copy detected in CV' : '',
  };
}

/**
 * Detect supporting documents in CV
 */
function detectSupportingDocuments(
  cvText: string
): { present: boolean; documents: string[] } {
  const docPatterns = [
    { type: 'Attestation', pattern: /attestation/i },
    { type: 'Ordre de mission', pattern: /ordre de mission|mission order/i },
    { type: 'Certificat', pattern: /certificat|certificate/i },
    { type: 'Contrat', pattern: /contrat|contract/i },
    { type: 'Lettre de recommandation', pattern: /lettre de recommandation|recommendation letter/i },
  ];

  const documents: string[] = [];

  for (const { type, pattern } of docPatterns) {
    if (pattern.test(cvText)) {
      documents.push(type);
    }
  }

  return {
    present: documents.length > 0,
    documents,
  };
}

/**
 * Extract the requested health zone from CV
 * IMPORTANT: Only extract if explicitly stated by the candidate
 */
function extractRequestedHealthZone(
  cvText: string
): { present: boolean; value: string; context: string } {
  // Patterns for explicit health zone declaration
  const explicitPatterns = [
    /(?:zone de santé demandée|requested health zone|zone de santé souhaitée|health zone requested)[\s:]*([^\n,]+)/i,
    /(?:je demande|i request|je souhaite|i wish)[\s\w]*(?:zone de santé|health zone)[\s:]*([^\n,]+)/i,
    /(?:zone de santé|health zone)[\s:]*([^\n,]+)(?:demandée|requested|souhaitée|wished)/i,
  ];

  for (const pattern of explicitPatterns) {
    const match = cvText.match(pattern);
    if (match && match[1]) {
      const zone = match[1].trim();
      return {
        present: true,
        value: zone,
        context: match[0],
      };
    }
  }

  // Check for zone mention in specific sections (motivation letter, cover letter)
  const motivationMatch = cvText.match(
    /(?:lettre de motivation|motivation letter|cover letter)[\s\S]{0,1000}(?:zone de santé|health zone)[\s:]*([^\n,]+)/i
  );
  if (motivationMatch && motivationMatch[1]) {
    const zone = motivationMatch[1].trim();
    return {
      present: true,
      value: zone,
      context: motivationMatch[0],
    };
  }

  return {
    present: false,
    value: '',
    context: '',
  };
}
