// Helper: create candidate from extracted data with strict zone validation and proof verification
function buildCandidateData(extracted: any, source: string, cvFileUrl: string, cvFileKey?: string) {
  // STRICT ZONE VALIDATION: normalize and validate zone de santé
  const rawZone = extracted.zoneSante || "";
  const normalizedZone = normalizeZoneSante(rawZone);
  const zoneIsValid = isValidZoneSante(rawZone);

  // Override validZoneSante based on our server-side validation
  const validZoneSanteValue = zoneIsValid ? 1 : 0;

  // PROOF VERIFICATION: adjust scores based on evidence
  let diplomaScore = Math.min(extracted.diplomaScore ?? 0, 10);
  let campaignExpScore = Math.min(extracted.campaignExpScore ?? 0, 20);
  let supervisionScore = Math.min(extracted.supervisionScore ?? 0, 10);
  let communityRelayScore = Math.min(extracted.communityRelayScore ?? 0, 10);
  let siAdsScore = Math.min(extracted.siAdsScore ?? 0, 10);

  // Reduce scores by 50% if experience mentioned but no proof found
  if (!extracted.hasDiplomaProof && diplomaScore > 0) {
    diplomaScore = Math.round(diplomaScore * 0.5);
  }
  if (!extracted.hasServiceAttestation && campaignExpScore > 0) {
    campaignExpScore = Math.round(campaignExpScore * 0.5);
  }
  if (!extracted.hasMissionOrder && supervisionScore > 0) {
    supervisionScore = Math.round(supervisionScore * 0.5);
  }
  if (!extracted.hasWorkCertificate && communityRelayScore > 0) {
    communityRelayScore = Math.round(communityRelayScore * 0.5);
  }
  if (!extracted.hasServiceAttestation && siAdsScore > 0) {
    siAdsScore = Math.round(siAdsScore * 0.5);
  }

  const proofScore = (extracted.hasServiceAttestation ? 1 : 0) +
                    (extracted.hasMissionOrder ? 1 : 0) +
                    (extracted.hasWorkCertificate ? 1 : 0) +
                    (extracted.hasDiplomaProof ? 1 : 0);

  return {
    fullName: extracted.fullName,
    gender: extracted.gender || undefined,
    zoneSante: normalizedZone || rawZone || undefined,
    phonePrimary: extracted.phone || undefined,
    phoneSecondary: extracted.phone2 || undefined,
    email: extracted.email || undefined,
    source,
    cvFileUrl,
    cvFileKey: cvFileKey || undefined,
    cvWithReferences: Math.min(extracted.cvWithReferences ?? 0, 1),
    motivationLetter: Math.min(extracted.motivationLetter ?? 0, 1),
    diplomaCopy: Math.min(extracted.diplomaCopy ?? 0, 1),
    requiredDocs: Math.min(extracted.requiredDocs ?? 0, 1),
    validZoneSante: validZoneSanteValue,
    diplomaScore,
    campaignExpScore,
    digitalSkillsScore: Math.min(extracted.digitalSkillsScore ?? 0, 15),
    zoneKnowledgeScore: zoneIsValid ? Math.min(extracted.zoneKnowledgeScore ?? 0, 10) : 0,
    languageScore: Math.min(extracted.languageScore ?? 0, 10),
    supervisionScore,
    communityRelayScore,
    siAdsScore,
    otherFieldExpScore: Math.min(extracted.otherFieldExpScore ?? 0, 5),
    hasServiceAttestation: extracted.hasServiceAttestation || false,
    hasMissionOrder: extracted.hasMissionOrder || false,
    hasWorkCertificate: extracted.hasWorkCertificate || false,
    hasDiplomaProof: extracted.hasDiplomaProof || false,
    proofScore,
    proofVerification: JSON.stringify(extracted.verificationReport || {}),
    verificationReport: JSON.stringify(extracted.verificationReport || {}),
    aiExtractedData: JSON.stringify({ ...extracted, zoneValidation: { rawZone, normalizedZone, isValid: zoneIsValid } }),
    aiProcessed: true,
  };
}
