import { COOKIE_NAME } from "@shared/const";
import { z } from "zod";
import { getSessionCookieOptions } from "./_core/cookies";
import { invokeLLM } from "./_core/llm";
import { systemRouter } from "./_core/systemRouter";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import {
  computeScoring,
  computeScoringWithSettings,
  createCampaignSettings,
  DEFAULT_SETTINGS,
  deleteCandidate,
  deleteCandidates,
  deleteCampaignSettings,
  duplicateCampaignSettings,
  getAllCandidatesForExport,
  getAllZones,
  getActiveCampaignSettings,
  getCampaignSettingsById,
  getCandidateById,
  getDashboardStats,
  getOrCreateActiveCampaignSettings,
  getAuditStats,
  getCandidateAuditDetails,
  getCandidatesWithMissingEvidence,
  insertCandidate,
  insertCandidates,
  insertExtractionHistory,
  isValidZoneSante,
  listCampaignSettings,
  listCandidates,
  listExtractionHistory,
  normalizeZoneSante,
  recalculateAllScores,
  recalculateAllScoresWithSettings,
  removeDuplicatesKeepBest,
  runDuplicateDetection,
  seedDefaultZones,
  updateCandidate,
  updateCampaignSettings,
  VALID_ZONES_SANTE,
} from "./db";
import { storagePut } from "./storage";
import {
  runThreeLayerEvaluation,
  detectUploadedDocuments,
  determineEvaluationMode,
  createAuditTrailRecord,
  validateAntiHallucination,
  type ExtractedCandidateData,
  type EvaluationResult,
} from "./three-layer-evaluation";
import {
  createProgress,
  updateProgress,
  linkProgressToCandidate,
  getProgressById,
  getProgressByCandidate,
  listProgress,
  getProgressByBatch,
  resetProgressForRetry,
  getProgressStats,
  type ExtractionStatus,
} from "./candidate-extraction-progress";

// ===== CONCURRENCY LIMITER FOR BACKGROUND EXTRACTIONS =====
// Limits the number of concurrent LLM extractions to prevent server overload
// and proxy timeouts (524 errors)
const MAX_CONCURRENT_EXTRACTIONS = 3;
let activeExtractions = 0;
const extractionQueue: Array<() => void> = [];

function acquireExtractionSlot(): Promise<void> {
  if (activeExtractions < MAX_CONCURRENT_EXTRACTIONS) {
    activeExtractions++;
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    extractionQueue.push(() => {
      activeExtractions++;
      resolve();
    });
  });
}

function releaseExtractionSlot(): void {
  activeExtractions--;
  const next = extractionQueue.shift();
  if (next) next();
}

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),

  zones: router({
    list: publicProcedure.query(async () => {
      return getAllZones();
    }),
    seed: protectedProcedure.mutation(async () => {
      await seedDefaultZones();
      return { success: true };
    }),
  }),

  candidates: router({
    list: publicProcedure
      .input(z.object({
        status: z.string().optional(),
        zoneSante: z.string().optional(),
        search: z.string().optional(),
        duplicateOnly: z.boolean().optional(),
        page: z.number().optional(),
        pageSize: z.number().optional(),
        sortBy: z.string().optional(),
        sortOrder: z.enum(["asc", "desc"]).optional(),
      }).optional())
      .query(async ({ input }) => {
        return listCandidates(input ?? {});
      }),

    getById: publicProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        return getCandidateById(input.id);
      }),

    create: protectedProcedure
      .input(z.object({
        fullName: z.string().min(1),
        gender: z.string().optional(),
        zoneSante: z.string().optional(),
        phonePrimary: z.string().optional(),
        phoneSecondary: z.string().optional(),
        email: z.string().optional(),
        source: z.string().optional(),
        cvWithReferences: z.number().optional(),
        motivationLetter: z.number().optional(),
        diplomaCopy: z.number().optional(),
        requiredDocs: z.number().optional(),
        validZoneSante: z.number().optional(),
        diplomaScore: z.number().optional(),
        campaignExpScore: z.number().optional(),
        digitalSkillsScore: z.number().optional(),
        zoneKnowledgeScore: z.number().optional(),
        languageScore: z.number().optional(),
        supervisionScore: z.number().optional(),
        communityRelayScore: z.number().optional(),
        siAdsScore: z.number().optional(),
        otherFieldExpScore: z.number().optional(),
        comments: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        const scoring = computeScoring(input);
        const id = await insertCandidate({ ...input, ...scoring });
        return { id, ...scoring };
      }),

    update: protectedProcedure
      .input(z.object({
        id: z.number(),
        fullName: z.string().optional(),
        gender: z.string().optional(),
        zoneSante: z.string().optional(),
        phonePrimary: z.string().optional(),
        phoneSecondary: z.string().optional(),
        email: z.string().optional(),
        source: z.string().optional(),
        cvWithReferences: z.number().optional(),
        motivationLetter: z.number().optional(),
        diplomaCopy: z.number().optional(),
        requiredDocs: z.number().optional(),
        validZoneSante: z.number().optional(),
        diplomaScore: z.number().optional(),
        campaignExpScore: z.number().optional(),
        digitalSkillsScore: z.number().optional(),
        zoneKnowledgeScore: z.number().optional(),
        languageScore: z.number().optional(),
        supervisionScore: z.number().optional(),
        communityRelayScore: z.number().optional(),
        siAdsScore: z.number().optional(),
        otherFieldExpScore: z.number().optional(),
        comments: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        const { id, ...data } = input;
        const scoring = computeScoring(data);
        await updateCandidate(id, { ...data, ...scoring });
        return { id, ...scoring };
      }),

    bulkImport: protectedProcedure
      .input(z.object({
        candidates: z.array(z.object({
          externalId: z.number().optional(),
          fullName: z.string(),
          gender: z.string().optional(),
          zoneSante: z.string().optional(),
          phonePrimary: z.string().optional(),
          phoneSecondary: z.string().optional(),
          email: z.string().optional(),
          source: z.string().optional(),
          cvWithReferences: z.number().optional(),
          motivationLetter: z.number().optional(),
          diplomaCopy: z.number().optional(),
          requiredDocs: z.number().optional(),
          validZoneSante: z.number().optional(),
          diplomaScore: z.number().optional(),
          campaignExpScore: z.number().optional(),
          digitalSkillsScore: z.number().optional(),
          zoneKnowledgeScore: z.number().optional(),
          languageScore: z.number().optional(),
          supervisionScore: z.number().optional(),
          communityRelayScore: z.number().optional(),
          siAdsScore: z.number().optional(),
          otherFieldExpScore: z.number().optional(),
          comments: z.string().optional(),
        })),
      }))
      .mutation(async ({ input }) => {
        const processedCandidates = input.candidates.map(c => {
          const scoring = computeScoring(c);
          return { ...c, ...scoring };
        });
        await insertCandidates(processedCandidates);
        return { imported: processedCandidates.length };
      }),

    recalculateScores: protectedProcedure
      .mutation(async () => {
        await recalculateAllScores();
        return { success: true };
      }),

    detectDuplicates: protectedProcedure
      .mutation(async () => {
        const result = await runDuplicateDetection();
        return result;
      }),

    removeDuplicates: protectedProcedure
      .mutation(async () => {
        const result = await removeDuplicatesKeepBest();
        return result;
      }),

    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await deleteCandidate(input.id);
        return { success: true };
      }),

    deleteBulk: protectedProcedure
      .input(z.object({ ids: z.array(z.number()).min(1) }))
      .mutation(async ({ input }) => {
        await deleteCandidates(input.ids);
        return { deleted: input.ids.length };
      }),

    uploadCv: protectedProcedure
      .input(z.object({
        candidateId: z.number(),
        fileName: z.string(),
        fileBase64: z.string(),
        contentType: z.string(),
      }))
      .mutation(async ({ input }) => {
        const buffer = Buffer.from(input.fileBase64, "base64");
        const fileKey = `cvs/${input.candidateId}-${Date.now()}-${input.fileName}`;
        const { url } = await storagePut(fileKey, buffer, input.contentType);
        await updateCandidate(input.candidateId, { cvFileUrl: url, cvFileKey: fileKey });
        return { url, fileKey };
      }),

    extractCvWithAI: protectedProcedure
      .input(z.object({ candidateId: z.number() }))
      .mutation(async ({ input }) => {
        const candidate = await getCandidateById(input.candidateId);
        if (!candidate) throw new Error("Candidat non trouvé");
        if (!candidate.cvFileUrl) throw new Error("Aucun CV uploadé pour ce candidat");

        const response = await invokeLLM({
          messages: [
            {
              role: "system",
              content: `Tu es un expert en analyse de CV pour le recrutement dans le secteur de la santé en RDC. 
Analyse le CV fourni et extrais les informations structurées suivantes en JSON.
Pour chaque critère de scoring, attribue un score basé sur les preuves trouvées dans le CV :
- diplomaScore (0-10) : 10 si diplôme gradué ou équivalent
- campaignExpScore (0-20) : basé sur l'expérience en campagnes MII/MILD ou enquêtes similaires
- digitalSkillsScore (0-15) : basé sur la maîtrise de Kobo, ODK, outils de collecte mobile
- zoneKnowledgeScore (0-10) : connaissance de la zone de santé demandée
- languageScore (0-10) : maîtrise des langues locales éligibles UNIQUEMENT : Tshiluba, Swahili, Lingala. Si mentionné uniquement dans le CV = 5 pts, si vérifié par document = 10 pts
- supervisionScore (0-10) : expérience de supervision d'activités de santé
- communityRelayScore (0-10) : expérience comme relais communautaire ou enquêteur
- siAdsScore (0-10) : expérience comme SI ou ADS
- otherFieldExpScore (0-5) : autres expériences terrain pertinentes`
            },
            {
              role: "user",
              content: [
                { type: "text", text: `Analyse ce CV et retourne un JSON structuré avec les scores et informations extraites.` },
                { type: "file_url", file_url: { url: candidate.cvFileUrl, mime_type: "application/pdf" } }
              ]
            }
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "cv_extraction",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  fullName: { type: "string", description: "Nom complet extrait du CV" },
                  educationLevel: { type: "string", description: "Niveau d'études" },
                  languages: { type: "array", items: { type: "string" }, description: "Langues parlées" },
                  digitalTools: { type: "array", items: { type: "string" }, description: "Outils numériques maîtrisés" },
                  healthCampaignExperience: { type: "string", description: "Description de l'expérience en campagnes de santé" },
                  supervisionExperience: { type: "string", description: "Description de l'expérience de supervision" },
                  communityExperience: { type: "string", description: "Expérience communautaire" },
                  zoneExperience: { type: "string", description: "Zones de travail connues" },
                  diplomaScore: { type: "number", description: "Score diplôme (0-10)" },
                  campaignExpScore: { type: "number", description: "Score expérience campagne (0-20)" },
                  digitalSkillsScore: { type: "number", description: "Score compétences numériques (0-15)" },
                  zoneKnowledgeScore: { type: "number", description: "Score connaissance zone (0-10)" },
                  languageScore: { type: "number", description: "Score langues (0-10)" },
                  supervisionScore: { type: "number", description: "Score supervision (0-10)" },
                  communityRelayScore: { type: "number", description: "Score relais communautaire (0-10)" },
                  siAdsScore: { type: "number", description: "Score SI/ADS (0-10)" },
                  otherFieldExpScore: { type: "number", description: "Score autres expériences (0-5)" },
                  summary: { type: "string", description: "Résumé du profil candidat" },
                },
                required: [
                  "fullName", "educationLevel", "languages", "digitalTools",
                  "healthCampaignExperience", "supervisionExperience", "communityExperience",
                  "zoneExperience", "diplomaScore", "campaignExpScore", "digitalSkillsScore",
                  "zoneKnowledgeScore", "languageScore", "supervisionScore",
                  "communityRelayScore", "siAdsScore", "otherFieldExpScore", "summary"
                ],
                additionalProperties: false,
              },
            },
          },
        });

        // Guard against empty or malformed LLM response
        if (!response || !response.choices || response.choices.length === 0) {
          throw new Error("L'IA n'a pas pu analyser ce CV. Veuillez réessayer.");
        }
        const content = response.choices[0]?.message?.content;
        const extracted = typeof content === "string" ? JSON.parse(content) : null;

        if (extracted) {
          const updateData: Record<string, unknown> = {
            aiExtractedData: JSON.stringify(extracted),
            aiProcessed: true,
            diplomaScore: Math.min(extracted.diplomaScore ?? 0, 10),
            campaignExpScore: Math.min(extracted.campaignExpScore ?? 0, 20),
            digitalSkillsScore: Math.min(extracted.digitalSkillsScore ?? 0, 15),
            zoneKnowledgeScore: Math.min(extracted.zoneKnowledgeScore ?? 0, 10),
            languageScore: Math.min(extracted.languageScore ?? 0, 10),
            supervisionScore: Math.min(extracted.supervisionScore ?? 0, 10),
            communityRelayScore: Math.min(extracted.communityRelayScore ?? 0, 10),
            siAdsScore: Math.min(extracted.siAdsScore ?? 0, 10),
            otherFieldExpScore: Math.min(extracted.otherFieldExpScore ?? 0, 5),
          };

          const scoring = computeScoring(updateData as any);
          await updateCandidate(input.candidateId, { ...updateData, ...scoring } as any);

          return { extracted, scoring };
        }

        throw new Error("Échec de l'extraction IA");
      }),

    extractDirectUpload: protectedProcedure
      .input(z.object({
        files: z.array(z.object({
          fileName: z.string(),
          fileBase64: z.string(),
          contentType: z.string(),
        })).optional(),
        linkUrl: z.string().optional(),
        extractionId: z.string().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const startTime = Date.now();
        const results: Array<{ candidateId: number; fullName: string; totalScore: number; status: string; extracted: any; filesProcessed?: number }> = [];
        const progressIds: number[] = [];

        // Load active campaign settings for dynamic scoring
        const activeSettings = await getOrCreateActiveCampaignSettings();
        let eligibleZones: string[] = [];
        try {
          eligibleZones = activeSettings.eligibleZones ? JSON.parse(activeSettings.eligibleZones) : VALID_ZONES_SANTE;
        } catch {
          eligibleZones = VALID_ZONES_SANTE;
        }

        // LLM extraction JSON schema - THREE-LAYER MODEL
        const cvExtractionSchema = {
          type: "json_schema" as const,
          json_schema: {
            name: "cv_direct_extraction",
            strict: true,
            schema: {
              type: "object",
              properties: {
                fullName: { type: "string", description: "Nom complet" },
                gender: { type: "string", description: "M ou F" },
                phone: { type: "string", description: "Téléphone principal" },
                phone2: { type: "string", description: "Téléphone secondaire" },
                email: { type: "string", description: "Email" },
                zoneSante: { type: "string", description: "Zone de santé" },
                educationLevel: { type: "string", description: "Niveau d'études" },
                languages: { type: "array", items: { type: "string" }, description: "Langues" },
                digitalTools: { type: "array", items: { type: "string" }, description: "Outils numériques" },
                healthCampaignExperience: { type: "string", description: "Expérience campagnes santé" },
                supervisionExperience: { type: "string", description: "Expérience supervision" },
                communityExperience: { type: "string", description: "Expérience communautaire" },
                summary: { type: "string", description: "Résumé du profil" },
                detectedDocumentTypes: { type: "array", items: { type: "string" }, description: "Types de documents détectés: cv, motivation_letter, diploma, attestation, mission_order, employment_contract, training_certificate, reference_letter, project_report" },
                cvWithReferences: { type: "number", description: "CV avec 3 réf (0 ou 1)" },
                motivationLetter: { type: "number", description: "Lettre motivation (0 ou 1)" },
                diplomaCopy: { type: "number", description: "Copie diplôme (0 ou 1)" },
                requiredDocs: { type: "number", description: "Docs requis (0 ou 1)" },
                validZoneSante: { type: "number", description: "ZS valide (0 ou 1)" },
                diplomaDeclared: { type: "boolean", description: "Candidat déclare un diplôme dans le CV" },
                campaignDeclared: { type: "boolean", description: "Candidat déclare expérience campagne" },
                digitalSkillsDeclared: { type: "boolean", description: "Candidat déclare compétences Kobo/ODK" },
                zoneDeclared: { type: "boolean", description: "Candidat déclare connaître une zone" },
                languageDeclared: { type: "boolean", description: "Candidat déclare parler une langue locale éligible (Tshiluba, Swahili ou Lingala)" },
                supervisionDeclared: { type: "boolean", description: "Candidat déclare expérience supervision" },
                communityRelayDeclared: { type: "boolean", description: "Candidat déclare expérience relais" },
                siAdsDeclared: { type: "boolean", description: "Candidat déclare expérience SI/ADS" },
                otherFieldExperienceDeclared: { type: "boolean", description: "Candidat déclare autres expériences" },
                hasServiceAttestation: { type: "boolean", description: "Attestation de service trouvée" },
                hasMissionOrder: { type: "boolean", description: "Ordre de mission trouvé" },
                hasWorkCertificate: { type: "boolean", description: "Certificat de travail trouvé" },
                hasDiplomaProof: { type: "boolean", description: "Copie diplôme trouvée" },
                hasTrainingCertificate: { type: "boolean", description: "Certificat de formation trouvé" },
                hasReferenceLetter: { type: "boolean", description: "Lettre de référence trouvée" },
                hasProjectReport: { type: "boolean", description: "Rapport de projet trouvé" },
                diplomaScore: { type: "number", description: "Score diplôme suggéré (0-10)" },
                campaignExpScore: { type: "number", description: "Score campagne suggéré (0-20)" },
                digitalSkillsScore: { type: "number", description: "Score numérique suggéré (0-15)" },
                zoneKnowledgeScore: { type: "number", description: "Score zone suggéré (0-10)" },
                languageScore: { type: "number", description: "Score langues suggéré (0-10)" },
                supervisionScore: { type: "number", description: "Score supervision suggéré (0-10)" },
                communityRelayScore: { type: "number", description: "Score relais suggéré (0-10)" },
                siAdsScore: { type: "number", description: "Score SI/ADS suggéré (0-10)" },
                otherFieldExpScore: { type: "number", description: "Score autres suggéré (0-5)" },
                verificationReport: {
                  type: "object",
                  properties: {
                    proofSummary: { type: "string", description: "Résumé des preuves" },
                    missingProofs: { type: "array", items: { type: "string" }, description: "Preuves manquantes" },
                    scoreAdjustments: { type: "array", items: { type: "string" }, description: "Ajustements appliqués" },
                    overallVerificationStatus: { type: "string", enum: ["complet", "partiel", "insuffisant"], description: "Statut vérification" }
                  },
                  required: ["proofSummary", "missingProofs", "scoreAdjustments", "overallVerificationStatus"]
                }
              },
              required: [
                "fullName", "gender", "phone", "phone2", "email", "zoneSante",
                "educationLevel", "languages", "digitalTools",
                "healthCampaignExperience", "supervisionExperience", "communityExperience",
                "summary", "detectedDocumentTypes",
                "cvWithReferences", "motivationLetter", "diplomaCopy", "requiredDocs", "validZoneSante",
                "diplomaDeclared", "campaignDeclared", "digitalSkillsDeclared",
                "zoneDeclared", "languageDeclared", "supervisionDeclared",
                "communityRelayDeclared", "siAdsDeclared", "otherFieldExperienceDeclared",
                "diplomaScore", "campaignExpScore", "digitalSkillsScore",
                "zoneKnowledgeScore", "languageScore", "supervisionScore",
                "communityRelayScore", "siAdsScore", "otherFieldExpScore",
                "hasServiceAttestation", "hasMissionOrder", "hasWorkCertificate", "hasDiplomaProof",
                "hasTrainingCertificate", "hasReferenceLetter", "hasProjectReport",
                "verificationReport"
              ],
              additionalProperties: false,
            },
          },
        };

          const systemPrompt = `Tu es un auditeur strict et professionnel spécialisé dans l'analyse de dossiers de candidature pour le recrutement dans le secteur de la santé en RDC (Kasaï-Oriental).
Analyse le document fourni et extrais TOUTES les informations structurées en JSON.

=== RÈGLE ABSOLUE N°1 : PAS DE PREUVE DOCUMENTAIRE = PAS DE POINT ===
Le scoring final est calculé côté serveur. Ton rôle est d'EXTRAIRE les faits OBSERVABLES, pas de noter.
Tu dois séparer STRICTEMENT ce qui est DÉCLARÉ (affirmé par le candidat dans le CV) de ce qui est VÉRIFIÉ (prouvé par un document justificatif physiquement présent).

=== RÈGLE ABSOLUE N°2 : ZÉRO HALLUCINATION, ZÉRO INFÉRENCE ===
- Ne JAMAIS inférer, assumer, deviner ou estimer.
- Si un document justificatif n'est PAS physiquement visible dans le dossier, marque-le comme ABSENT (false).
- Un candidat qui AFFIRME avoir une expérience (Relais communautaire, SI/ADS, campagne MII/MILD, supervision) dans son CV n'obtient AUCUN point si aucune pièce justificative (attestation de service rendu, ordre de mission, certificat de travail, contrat) ne le confirme.
- Un candidat qui AFFIRME avoir un diplôme dans son CV n'obtient AUCUN point si la copie du diplôme n'est pas physiquement présente dans le dossier.
- Le simple fait de MENTIONNER une compétence ou expérience dans un CV ne constitue PAS une preuve.

=== RÈGLE ABSOLUE N°3 : VÉRIFICATION CROISÉE DES ÉVIDENCES ===
Pour chaque affirmation du candidat, tu dois vérifier :
1. Le candidat DÉCLARE-t-il cette compétence/expérience dans son CV ? → champ *Declared = true/false
2. Existe-t-il un DOCUMENT JUSTIFICATIF physiquement présent qui CONFIRME cette affirmation ? → champ has* = true/false
Exemples de documents justificatifs valides :
- Attestation de service rendu → prouve une expérience professionnelle
- Ordre de mission → prouve une participation à une campagne ou mission
- Certificat de travail → prouve un emploi et un rôle
- Copie de diplôme → prouve le niveau d'études
- Certificat de formation → prouve une formation spécifique
- Lettre de référence → peut corroborer une expérience
- Rapport de projet → peut corroborer une participation

=== DÉTECTION DES TYPES DE DOCUMENTS ===
Identifie TOUS les types de documents PHYSIQUEMENT PRÉSENTS dans le dossier :
cv, motivation_letter, diploma, attestation, mission_order, employment_contract, training_certificate, reference_letter, project_report
ATTENTION : un CV qui MENTIONNE un diplôme ne signifie PAS que la copie du diplôme est présente. Ne confonds pas le contenu du CV avec les pièces jointes.

=== INFORMATIONS PERSONNELLES ===
- fullName, gender (M/F), phone, phone2, email
- zoneSante: ZONES VALIDES UNIQUEMENT: ${VALID_ZONES_SANTE.join(", ")}. Si zone non valide ou non mentionnée, mets "".
- educationLevel, languages, digitalTools

=== CHAMPS DECLARED (ce que le candidat AFFIRME dans le CV) ===
Pour chaque critère, indique true UNIQUEMENT si le candidat le MENTIONNE EXPLICITEMENT dans son CV :
- diplomaDeclared: le candidat mentionne un diplôme de niveau graduat ou supérieur
- campaignDeclared: le candidat mentionne une participation à une campagne MII/MILD ou de distribution de moustiquaires
- digitalSkillsDeclared: le candidat mentionne des outils comme Kobo Toolbox, ODK, ou autres outils de collecte numérique
- zoneDeclared: le candidat mentionne connaître ou résider dans une zone de santé
- languageDeclared: true UNIQUEMENT si le candidat mentionne parler Tshiluba, Swahili ou Lingala
- supervisionDeclared: le candidat mentionne avoir supervisé des activités de santé
- communityRelayDeclared: le candidat mentionne être ou avoir été relais communautaire
- siAdsDeclared: le candidat mentionne une expérience en SI (Système d'Information) ou ADS (Agent de Développement Sanitaire)
- otherFieldExperienceDeclared: le candidat mentionne d'autres expériences terrain en santé

=== CHAMPS VERIFIED (documents justificatifs PHYSIQUEMENT PRÉSENTS) ===
Indique true UNIQUEMENT si le document est PHYSIQUEMENT PRÉSENT et VISIBLE dans le dossier :
- hasDiplomaProof: une COPIE SCANNÉE du diplôme est présente (pas juste mentionné dans le CV)
- hasServiceAttestation: une attestation de service rendu est présente comme document séparé
- hasMissionOrder: un ordre de mission est présent comme document séparé
- hasWorkCertificate: un certificat de travail est présent comme document séparé
- hasTrainingCertificate: un certificat de formation est présent comme document séparé
- hasReferenceLetter: une lettre de référence est présente comme document séparé
- hasProjectReport: un rapport de projet est présent comme document séparé
RAPPEL CRITIQUE : si le dossier ne contient QU'UN SEUL DOCUMENT (le CV), alors TOUS les champs has* doivent être false sauf si le document contient clairement plusieurs sections distinctes (ex: CV + attestation dans le même fichier).

=== SCORES SUGGÉRÉS (seront recalculés strictement par le serveur) ===
Fournis tes suggestions de scores STRICTES basées UNIQUEMENT sur les évidences vérifiées :
- diplomaScore (0-10): 0 si pas de copie diplôme physique, même si mentionné dans CV
- campaignExpScore (0-20): 0 si pas d'attestation/ordre de mission prouvant la campagne
- digitalSkillsScore (0-15): 0 si pas de certificat de formation ou attestation mentionnant Kobo/ODK
- zoneKnowledgeScore (0-10): 0 si zone non valide ou pas de preuve de résidence/activité dans la zone
- languageScore (0-10): langues éligibles: Tshiluba/Swahili/Lingala uniquement
- supervisionScore (0-10): 0 si pas d'ordre de mission ou contrat indiquant un rôle de superviseur
- communityRelayScore (0-10): 0 si pas d'attestation de service comme relais communautaire
- siAdsScore (0-10): 0 si pas d'attestation de service en SI/ADS
- otherFieldExpScore (0-5): 0 si pas de preuve documentaire d'expérience terrain

=== CRITÈRES D'EXCLUSION (1 si présent, 0 si absent) ===
- cvWithReferences: 1 si le CV contient au moins 3 références
- motivationLetter: 1 si une lettre de motivation est présente
- diplomaCopy: 1 si une copie physique du diplôme est dans le dossier
- requiredDocs: 1 si tous les documents requis sont présents
- validZoneSante: 1 si zone dans la liste des 19 zones valides, sinon 0

=== RAPPORT DE VÉRIFICATION ===
Dans verificationReport, fournis :
- proofSummary: résumé factuel des preuves trouvées
- missingProofs: liste EXHAUSTIVE de toutes les preuves manquantes pour chaque affirmation du candidat
- scoreAdjustments: liste des ajustements (ex: "Expérience campagne déclarée mais aucune attestation → score 0")
- overallVerificationStatus: "complet" si toutes les affirmations sont prouvées, "partiel" si certaines le sont, "insuffisant" si aucune preuve

Sois STRICTEMENT FACTUEL. Analyse comme un auditeur professionnel. Aucune complaisance. Aucune estimation.`;

        // Helper: process a single file URL with AI
        async function processFileWithAI(fileUrl: string, mimeType: string, fileName: string) {
          const isImage = mimeType.startsWith("image/");
          const isPdf = mimeType === "application/pdf";
          const isDocx = mimeType.includes("word") || mimeType.includes("docx") || fileName.toLowerCase().endsWith(".docx") || fileName.toLowerCase().endsWith(".doc");

          // Validate that the mime type is supported
          const supportedMimes = ["application/pdf", "image/png", "image/jpeg", "image/jpg", "image/webp",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/msword"];
          const isSupportedMime = supportedMimes.some(m => mimeType.includes(m.split("/")[1]) || mimeType === m) || isImage || isPdf || isDocx;

          if (!isSupportedMime) {
            console.warn(`[processFileWithAI] Unsupported mime type: ${mimeType} for file: ${fileName}`);
            return null;
          }

          const userContent: any[] = [
            { type: "text", text: `Analyse ce document et retourne un JSON structuré avec les informations personnelles et les scores. Fichier: ${fileName}` },
          ];

          // Determine the correct mime_type to send to the LLM
          let effectiveMimeType: string | undefined;
          if (isPdf) {
            effectiveMimeType = "application/pdf";
          } else if (isDocx) {
            // DOCX files: the LLM may not support them directly.
            // Try conversion to PDF first if not already converted.
            effectiveMimeType = "application/pdf"; // Assume converted; fallback below
          }

          if (isImage) {
            userContent.push({ type: "image_url", image_url: { url: fileUrl, detail: "high" } });
          } else {
            // For non-image files, always provide a mime_type hint
            userContent.push({ type: "file_url", file_url: { url: fileUrl, mime_type: effectiveMimeType || "application/pdf" } });
          }

          // Attempt LLM extraction with retry logic
          const MAX_RETRIES = 2;
          for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
            try {
              console.log(`[processFileWithAI] Attempt ${attempt}/${MAX_RETRIES} for file: ${fileName} (mime: ${effectiveMimeType || "auto"})`);
              const response = await invokeLLM({
                messages: [
                  { role: "system", content: systemPrompt },
                  { role: "user", content: userContent }
                ],
                response_format: cvExtractionSchema,
                temperature: 0,
              });

              // Guard against empty or malformed LLM response
              if (!response || !response.choices || response.choices.length === 0) {
                console.warn(`[processFileWithAI] LLM returned empty choices for file: ${fileName} (attempt ${attempt})`);
                if (attempt < MAX_RETRIES) {
                  // Wait before retry
                  await new Promise(r => setTimeout(r, 2000));
                  continue;
                }
                return null;
              }

              const content = response.choices[0]?.message?.content;
              if (!content || typeof content !== "string") {
                console.warn(`[processFileWithAI] LLM returned non-string content for file: ${fileName} (attempt ${attempt})`);
                if (attempt < MAX_RETRIES) {
                  await new Promise(r => setTimeout(r, 2000));
                  continue;
                }
                return null;
              }

              try {
                const parsed = JSON.parse(content);
                // Validate that we got meaningful data
                if (!parsed.fullName || parsed.fullName.trim() === "") {
                  console.warn(`[processFileWithAI] LLM returned empty fullName for file: ${fileName} (attempt ${attempt})`);
                  if (attempt < MAX_RETRIES) {
                    await new Promise(r => setTimeout(r, 2000));
                    continue;
                  }
                }
                return parsed;
              } catch (parseErr) {
                console.warn(`[processFileWithAI] Failed to parse LLM JSON response for file: ${fileName} (attempt ${attempt})`, parseErr);
                if (attempt < MAX_RETRIES) {
                  await new Promise(r => setTimeout(r, 2000));
                  continue;
                }
                return null;
              }
            } catch (llmErr: any) {
              console.warn(`[processFileWithAI] LLM invocation failed for file: ${fileName} (attempt ${attempt}): ${llmErr.message}`);
              if (attempt < MAX_RETRIES) {
                await new Promise(r => setTimeout(r, 3000));
                continue;
              }
              return null;
            }
          }
          return null;
        }

        // Helper: create candidate from extracted data with THREE-LAYER EVALUATION
        // RULE: PAS DE PREUVE = PAS DE POINT
        function buildCandidateData(extracted: any, source: string, cvFileUrl: string, cvFileKey?: string) {
          // STRICT ZONE VALIDATION
          const rawZone = extracted.zoneSante || "";
          const normalizedZone = normalizeZoneSante(rawZone);
          const zoneIsValid = eligibleZones.some(
            (z: string) => z.toLowerCase() === rawZone.trim().toLowerCase() ||
                           z.toLowerCase() === (normalizedZone || "").toLowerCase()
          );
          const validZoneSanteValue = zoneIsValid ? 1 : 0;

          // === THREE-LAYER EVALUATION ===
          // Detect uploaded documents from LLM extraction
          const detectedDocs = detectUploadedDocuments(extracted.detectedDocumentTypes || []);
          const evalMode = determineEvaluationMode(detectedDocs);

          // Build candidate data for three-layer evaluation
          const evalData: ExtractedCandidateData = {
            candidateName: extracted.fullName || "",
            documentTypes: extracted.detectedDocumentTypes || [],
            diplomaDeclared: !!extracted.diplomaDeclared,
            diplomaLevel: extracted.educationLevel || "",
            campaignDeclared: !!extracted.campaignDeclared,
            campaignDetails: extracted.healthCampaignExperience || "",
            digitalSkillsDeclared: !!extracted.digitalSkillsDeclared,
            toolsMentioned: extracted.digitalTools || [],
            zoneDeclared: !!extracted.zoneDeclared,
            zoneName: normalizedZone || rawZone || "",
            languageDeclared: !!extracted.languageDeclared,
            languagesDeclared: extracted.languages || [],
            supervisionDeclared: !!extracted.supervisionDeclared,
            supervisionDetails: extracted.supervisionExperience || "",
            communityRelayDeclared: !!extracted.communityRelayDeclared,
            siAdsDeclared: !!extracted.siAdsDeclared,
            otherFieldExperienceDeclared: !!extracted.otherFieldExperienceDeclared,
            communityRelayVerified: !!(extracted.hasWorkCertificate || extracted.hasServiceAttestation),
            siAdsVerified: !!(extracted.hasServiceAttestation || extracted.hasMissionOrder),
            otherFieldExperienceVerified: !!(extracted.hasMissionOrder || extracted.hasWorkCertificate),
          };

          // Run three-layer evaluation: PAS DE PREUVE = PAS DE POINT
          const evalResult = runThreeLayerEvaluation(evalData);

          // Anti-hallucination validation
          const antiHallucinationCheck = validateAntiHallucination(evalResult);
          if (!antiHallucinationCheck.valid) {
            console.warn("[ANTI-HALLUCINATION] Violations detected:", antiHallucinationCheck.violations);
          }

          // Create audit trail record
          const auditRecord = createAuditTrailRecord(null, evalResult);

          // Extract scores from three-layer evaluation (VERIFIED evidence only)
          const criteriaMap: Record<string, number> = {};
          for (const c of evalResult.criteriaAnalysis) {
            criteriaMap[c.criterionId] = c.score;
          }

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
            // THREE-LAYER SCORES: PAS DE PREUVE = PAS DE POINT (score = 0 if not verified)
            diplomaScore: criteriaMap['diploma'] ?? 0,
            campaignExpScore: criteriaMap['campaign_experience'] ?? 0,
            digitalSkillsScore: criteriaMap['digital_skills'] ?? 0,
            zoneKnowledgeScore: zoneIsValid ? (criteriaMap['zone_knowledge'] ?? 0) : 0,
            languageScore: criteriaMap['local_language'] ?? 0,
            supervisionScore: criteriaMap['supervision'] ?? 0,
            communityRelayScore: evalResult.desirableScore > 0 && evalData.communityRelayVerified ? 10 : 0,
            siAdsScore: evalResult.desirableScore > 0 && evalData.siAdsVerified ? 10 : 0,
            otherFieldExpScore: evalResult.desirableScore > 0 && evalData.otherFieldExperienceVerified ? 5 : 0,
            // Declared fields (what the candidate claims in their CV)
            diplomaDeclared: !!extracted.diplomaDeclared,
            campaignDeclared: !!extracted.campaignDeclared,
            digitalSkillsDeclared: !!extracted.digitalSkillsDeclared,
            zoneDeclared: !!extracted.zoneDeclared,
            languageDeclared: !!extracted.languageDeclared,
            supervisionDeclared: !!extracted.supervisionDeclared,
            communityRelayDeclared: !!extracted.communityRelayDeclared,
            siAdsDeclared: !!extracted.siAdsDeclared,
            otherFieldExperienceDeclared: !!extracted.otherFieldExperienceDeclared,
            // Evidence fields (documents physically present)
            hasServiceAttestation: extracted.hasServiceAttestation || false,
            hasMissionOrder: extracted.hasMissionOrder || false,
            hasWorkCertificate: extracted.hasWorkCertificate || false,
            hasDiplomaProof: extracted.hasDiplomaProof || false,
            hasTrainingCertificate: extracted.hasTrainingCertificate || false,
            hasReferenceLetter: extracted.hasReferenceLetter || false,
            hasProjectReport: extracted.hasProjectReport || false,
            overallVerificationStatus: extracted.verificationReport?.overallVerificationStatus || "non_verifie",
            proofScore: detectedDocs.filter(d => d !== 'cv' && d !== 'motivation_letter').length,
            proofVerification: JSON.stringify(extracted.verificationReport || {}),
            verificationReport: JSON.stringify({
              ...extracted.verificationReport,
              threeLayerEvaluation: {
                evaluationMode: evalResult.evaluationMode,
                uploadedDocuments: evalResult.uploadedDocuments,
                criteriaAnalysis: evalResult.criteriaAnalysis,
                essentialScore: evalResult.essentialScore,
                desirableScore: evalResult.desirableScore,
                totalScore: evalResult.totalScore,
                warnings: evalResult.warnings,
                comments: evalResult.comments,
                antiHallucination: antiHallucinationCheck,
              },
              auditTrail: auditRecord,
            }),
            aiExtractedData: JSON.stringify({
              ...extracted,
              zoneValidation: { rawZone, normalizedZone, isValid: zoneIsValid, eligibleZones },
              threeLayerEvaluation: evalResult,
            }),
            aiProcessed: true,
          };
        }

        // Process uploaded files
        if (input.files && input.files.length > 0) {
          for (const file of input.files) {
            const buffer = Buffer.from(file.fileBase64, "base64");
            const isZip = file.contentType === "application/zip" ||
                          file.contentType === "application/x-zip-compressed" ||
                          file.fileName.toLowerCase().endsWith(".zip");

            if (isZip) {
              // === ZIP: extract all files, process each, merge into ONE candidate ===
              const { extractFilesFromZip, uploadFileToS3, mergeExtractionResults, convertDocxToPdf, isDocxBuffer: isDocxBuf } = await import("./fileUtils");
              const extractedFiles = await extractFilesFromZip(buffer);

              if (extractedFiles.length === 0) {
                throw new Error(`Le fichier ZIP "${file.fileName}" ne contient aucun document support\u00e9 (PDF, DOCX, Image).`);
              }

              // Upload ZIP itself to S3 for reference
              const zipKey = `cvs/zip-${Date.now()}-${Math.random().toString(36).slice(2)}-${file.fileName}`;
              const { url: zipUrl } = await storagePut(zipKey, buffer, "application/zip");

              // Process each file in the ZIP
              const perFileResults: any[] = [];
              for (const ef of extractedFiles) {
                try {
                  // DOCX → PDF conversion for files inside ZIP
                  let efBuffer = ef.buffer;
                  let efType = ef.contentType;
                  let efName = ef.fileName;
                  if (isDocxBuf(efBuffer, efName) || efType.includes("word") || efName.toLowerCase().endsWith(".docx") || efName.toLowerCase().endsWith(".doc")) {
                    console.log(`[ZIP] Converting DOCX to PDF: ${efName}`);
                    const converted = await convertDocxToPdf(efBuffer, efName);
                    efBuffer = converted.buffer;
                    efType = converted.contentType;
                    efName = converted.fileName;
                  }
                  const { url: efUrl } = await uploadFileToS3(efBuffer, efName, efType);
                  const extracted = await processFileWithAI(efUrl, efType, efName);
                  if (extracted && extracted.fullName) {
                    perFileResults.push(extracted);
                  }
                } catch (err: any) {
                  console.warn(`[ZIP] Skipping file ${ef.fileName}: ${err.message}`);
                }
              }

              if (perFileResults.length === 0) {
                throw new Error(`Aucune information n'a pu \u00eatre extraite des fichiers du ZIP "${file.fileName}".`);
              }

              // Merge all results into one candidate
              const merged = mergeExtractionResults(perFileResults);
              const candidateData = buildCandidateData(merged, "Upload ZIP", zipUrl, zipKey);
              const scoring = computeScoringWithSettings(candidateData, activeSettings);
              const candidateId = await insertCandidate({ ...candidateData, ...scoring });

              results.push({
                candidateId,
                fullName: merged.fullName,
                totalScore: scoring.totalScore,
                status: scoring.status,
                extracted: merged,
                filesProcessed: extractedFiles.length,
              });
            } else {
              // === Regular file: one file = one candidate ===
              // ASYNC MODE: Upload to S3 immediately, then run extraction in background
              // This prevents 524 proxy timeouts for slow DOCX conversion + LLM extraction
              
              // Create persistent progress record
              let progressId: number | null = null;
              try {
                progressId = await createProgress({
                  sourceFileName: file.fileName,
                });
                if (progressId) progressIds.push(progressId);
              } catch (e) { console.warn("[Progress] Failed to create progress record:", e); }

              // Upload original file to S3 immediately (fast operation)
              if (progressId) await updateProgress(progressId, "DOWNLOADING", { message: "Upload vers le stockage..." }).catch(() => {});
              const fileKey = `cvs/direct-${Date.now()}-${Math.random().toString(36).slice(2)}-${file.fileName}`;
              const { url } = await storagePut(fileKey, Buffer.from(buffer), file.contentType);

              // Launch background extraction (non-blocking)
              const bgProgressId = progressId;
              runFileExtractionInBackground(
                bgProgressId,
                url,
                fileKey,
                file.fileName,
                file.contentType,
                Buffer.from(buffer),
                systemPrompt,
                cvExtractionSchema,
                eligibleZones,
              ).catch((err: any) => {
                console.error(`[AsyncExtraction] Background extraction failed for ${file.fileName}:`, err);
              });
            }
          }
        }

        // Process link URL
        if (input.linkUrl && input.linkUrl.trim()) {
          const { downloadFileFromUrl, uploadFileToS3, extractFilesFromZip, mergeExtractionResults, isGoogleDriveFolder, listGoogleDriveFolderFiles, downloadGoogleDriveFile, convertDocxToPdf, isDocxBuffer } = await import("./fileUtils");

          // Check if the link is a Google Drive folder
          if (isGoogleDriveFolder(input.linkUrl)) {
            console.log(`[GDrive Folder] Détection d'un dossier Google Drive: ${input.linkUrl}`);
            
            // Import progress tracking
            const { setListingFiles, setTotalFiles, startFileProcessing, updateFileStatus, setExtractionCompleted, setExtractionError } = await import("./extraction-progress");
            const extId = input.extractionId || "";
            if (extId) setListingFiles(extId);

            // List all files in the folder
            const folderFiles = await listGoogleDriveFolderFiles(input.linkUrl);
            console.log(`[GDrive Folder] ${folderFiles.length} fichiers trouvés dans le dossier`);

            if (folderFiles.length === 0) {
              if (extId) setExtractionError(extId, "Aucun fichier détecté dans le dossier");
              throw new Error(
                "Aucun fichier n'a pu être détecté dans le dossier Google Drive. " +
                "Assurez-vous que le dossier est partagé en accès public et contient des fichiers."
              );
            }

            // Set total files for progress tracking
            if (extId) setTotalFiles(extId, folderFiles.length, folderFiles.map(f => f.name));

            // Process each file from the folder as a separate candidate
            let processedCount = 0;
            let errorCount = 0;
            const errors: string[] = [];
            let fileIndex = 0;

            for (const gFile of folderFiles) {
              const currentIndex = fileIndex++;
              try {
                // Progress: downloading
                if (extId) startFileProcessing(extId, currentIndex, gFile.name, "downloading");
                console.log(`[GDrive Folder] Téléchargement: ${gFile.name} (${gFile.id})`);
                
                // Download the file
                let { buffer: fileBuffer, contentType: fileType, fileName: actualName } = 
                  await downloadGoogleDriveFile(gFile.id, gFile.name);

                // Skip HTML pages (failed downloads)
                if (fileType.includes("html") || fileBuffer.length < 100) {
                  console.warn(`[GDrive Folder] Skipping ${gFile.name}: HTML or empty`);
                  if (extId) updateFileStatus(extId, currentIndex, "error", { error: "HTML ou fichier vide" });
                  errorCount++;
                  continue;
                }

                // DOCX → PDF conversion via LibreOffice
                let wasDocxConverted = false;
                if (isDocxBuffer(fileBuffer, actualName) || fileType.includes("word") || fileType.includes("docx") || actualName.toLowerCase().endsWith(".docx") || actualName.toLowerCase().endsWith(".doc")) {
                  if (extId) updateFileStatus(extId, currentIndex, "converting");
                  console.log(`[GDrive Folder] Converting DOCX to PDF: ${actualName}`);
                  const converted = await convertDocxToPdf(fileBuffer, actualName);
                  fileBuffer = converted.buffer;
                  fileType = converted.contentType;
                  actualName = converted.fileName;
                  wasDocxConverted = true;
                  console.log(`[GDrive Folder] Conversion result: ${actualName} (${fileType}, ${fileBuffer.length} bytes)`);
                }

                // Progress: uploading
                if (extId) updateFileStatus(extId, currentIndex, "uploading");

                // Upload to S3
                const { url: s3Url, fileKey: s3Key } = await uploadFileToS3(fileBuffer, actualName, fileType);

                const isZip = fileType === "application/zip" || actualName.toLowerCase().endsWith(".zip");

                // Progress: analyzing
                if (extId) updateFileStatus(extId, currentIndex, "analyzing");

                if (isZip) {
                  // ZIP file: extract all files, process each, merge into one candidate
                  const extractedFiles = await extractFilesFromZip(fileBuffer);
                  if (extractedFiles.length === 0) {
                    console.warn(`[GDrive Folder] ZIP ${actualName} is empty or unsupported`);
                    errorCount++;
                    continue;
                  }

                  const perFileResults: any[] = [];
                  for (const ef of extractedFiles) {
                    try {
                      // DOCX → PDF conversion for files inside ZIP
                      let efBuffer = ef.buffer;
                      let efType = ef.contentType;
                      let efName = ef.fileName;
                      if (isDocxBuffer(efBuffer, efName) || efType.includes("word") || efName.toLowerCase().endsWith(".docx") || efName.toLowerCase().endsWith(".doc")) {
                        console.log(`[GDrive ZIP] Converting DOCX to PDF: ${efName}`);
                        const converted = await convertDocxToPdf(efBuffer, efName);
                        efBuffer = converted.buffer;
                        efType = converted.contentType;
                        efName = converted.fileName;
                      }
                      const { url: efUrl } = await uploadFileToS3(efBuffer, efName, efType);
                      const extracted = await processFileWithAI(efUrl, efType, efName);
                      if (extracted && extracted.fullName) {
                        perFileResults.push(extracted);
                      }
                    } catch (err: any) {
                      console.warn(`[GDrive Folder ZIP] Skipping ${ef.fileName}: ${err.message}`);
                    }
                  }

                  if (perFileResults.length > 0) {
                    const merged = mergeExtractionResults(perFileResults);
                    const candidateData = buildCandidateData(merged, "Dossier GDrive (ZIP)", s3Url, s3Key);
                    const scoring = computeScoringWithSettings(candidateData, activeSettings);
                    const candidateId = await insertCandidate({ ...candidateData, ...scoring });
                    results.push({
                      candidateId,
                      fullName: merged.fullName,
                      totalScore: scoring.totalScore,
                      status: scoring.status,
                      extracted: merged,
                      filesProcessed: extractedFiles.length,
                    });
                    processedCount++;
                    if (extId) updateFileStatus(extId, currentIndex, "done", { convertedFromDocx: wasDocxConverted });
                  } else {
                    errorCount++;
                    if (extId) updateFileStatus(extId, currentIndex, "error", { error: "ZIP vide ou non supporté" });
                  }
                } else {
                  // Regular file (PDF, DOCX, image): process as one candidate
                  const extracted = await processFileWithAI(s3Url, fileType, actualName);
                  if (extracted && extracted.fullName && extracted.fullName.trim() !== "") {
                    const candidateData = buildCandidateData(extracted, "Dossier GDrive", s3Url, s3Key);
                    const scoring = computeScoringWithSettings(candidateData, activeSettings);
                    const candidateId = await insertCandidate({ ...candidateData, ...scoring });
                    results.push({
                      candidateId,
                      fullName: extracted.fullName,
                      totalScore: scoring.totalScore,
                      status: scoring.status,
                      extracted,
                    });
                    processedCount++;
                    if (extId) updateFileStatus(extId, currentIndex, "done", { convertedFromDocx: wasDocxConverted });
                  } else {
                    console.warn(`[GDrive Folder] No data extracted from ${actualName}`);
                    errorCount++;
                    if (extId) updateFileStatus(extId, currentIndex, "error", { error: "Aucune donnée extraite" });
                  }
                }
              } catch (err: any) {
                console.warn(`[GDrive Folder] Error processing ${gFile.name}: ${err.message}`);
                errors.push(`${gFile.name}: ${err.message}`);
                errorCount++;
                if (extId) updateFileStatus(extId, currentIndex, "error", { error: err.message });
              }
            }

               console.log(`[GDrive Folder] Terminé: ${processedCount} traités, ${errorCount} erreurs sur ${folderFiles.length} fichiers`);
            if (extId) setExtractionCompleted(extId);

            if (processedCount === 0 && folderFiles.length > 0) {
              if (extId) setExtractionError(extId, `Aucun candidat extrait des ${folderFiles.length} fichiers`);
              throw new Error(
                `Aucun candidat n'a pu être extrait des ${folderFiles.length} fichiers du dossier. ` +
                `Erreurs: ${errors.slice(0, 5).join("; ")}`
              );
            }
          } else {
            // Single file link (not a folder)
            // Create persistent progress record for link
            let linkProgressId: number | null = null;
            try {
              linkProgressId = await createProgress({
                sourceFileName: input.linkUrl.split('/').pop() || 'fichier',
                sourceLinkUrl: input.linkUrl,
              });
            } catch (e) { console.warn("[Progress] Failed to create link progress record:", e); }

            if (linkProgressId) await updateProgress(linkProgressId, "DOWNLOADING").catch(() => {});
            // Download the file from the link
            let { buffer: downloadedBuffer, contentType: detectedType, fileName: detectedName } = await downloadFileFromUrl(input.linkUrl);

            // DOCX → PDF conversion via LibreOffice
            if (isDocxBuffer(downloadedBuffer, detectedName) || detectedType.includes("word") || detectedType.includes("docx") || detectedName.toLowerCase().endsWith(".docx") || detectedName.toLowerCase().endsWith(".doc")) {
              if (linkProgressId) await updateProgress(linkProgressId, "CONVERTING").catch(() => {});
              console.log(`[Link] Converting DOCX to PDF: ${detectedName}`);
              const converted = await convertDocxToPdf(downloadedBuffer, detectedName);
              downloadedBuffer = converted.buffer;
              detectedType = converted.contentType;
              detectedName = converted.fileName;
              console.log(`[Link] Conversion result: ${detectedName} (${detectedType}, ${downloadedBuffer.length} bytes)`);
            }

            // Upload to S3
            const { url: s3Url, fileKey: s3Key } = await uploadFileToS3(downloadedBuffer, detectedName, detectedType);

            const isZip = detectedType === "application/zip" || detectedName.toLowerCase().endsWith(".zip");

            if (linkProgressId) await updateProgress(linkProgressId, "LLM_EXTRACTION_RUNNING").catch(() => {});

            if (isZip) {
              // ZIP from link: extract, process each, merge
              const extractedFiles = await extractFilesFromZip(downloadedBuffer);
              if (extractedFiles.length === 0) {
                throw new Error("Le fichier ZIP t\u00e9l\u00e9charg\u00e9 ne contient aucun document support\u00e9.");
              }

              const perFileResults: any[] = [];
              for (const ef of extractedFiles) {
                try {
                  // DOCX → PDF conversion for files inside ZIP
                  let efBuffer = ef.buffer;
                  let efType = ef.contentType;
                  let efName = ef.fileName;
                  if (isDocxBuffer(efBuffer, efName) || efType.includes("word") || efName.toLowerCase().endsWith(".docx") || efName.toLowerCase().endsWith(".doc")) {
                    console.log(`[Link ZIP] Converting DOCX to PDF: ${efName}`);
                    const converted = await convertDocxToPdf(efBuffer, efName);
                    efBuffer = converted.buffer;
                    efType = converted.contentType;
                    efName = converted.fileName;
                  }
                  const { url: efUrl } = await uploadFileToS3(efBuffer, efName, efType);
                  const extracted = await processFileWithAI(efUrl, efType, efName);
                  if (extracted && extracted.fullName) {
                    perFileResults.push(extracted);
                  }
                } catch (err: any) {
                  console.warn(`[Link ZIP] Skipping file ${ef.fileName}: ${err.message}`);
                }
              }

              if (perFileResults.length === 0) {
                throw new Error("Aucune information n'a pu \u00eatre extraite des fichiers du ZIP.");
              }

              const merged = mergeExtractionResults(perFileResults);
              const candidateData = buildCandidateData(merged, "Lien ZIP", s3Url, s3Key);
              const scoring = computeScoringWithSettings(candidateData, activeSettings);
              const candidateId = await insertCandidate({ ...candidateData, ...scoring });

              results.push({
                candidateId,
                fullName: merged.fullName,
                totalScore: scoring.totalScore,
                status: scoring.status,
                extracted: merged,
                filesProcessed: extractedFiles.length,
              });
            } else {
              // Regular file from link
              const extracted = await processFileWithAI(s3Url, detectedType, detectedName);
              if (!extracted || !extracted.fullName || extracted.fullName.trim() === "") {
                if (linkProgressId) await updateProgress(linkProgressId, "FAILED", { errorMessage: "Impossible d'extraire les informations depuis le fichier téléchargé." }).catch(() => {});
                throw new Error("Impossible d'extraire les informations depuis le fichier téléchargé.");
              }

              if (linkProgressId) await updateProgress(linkProgressId, "SCORING_RUNNING").catch(() => {});
              const candidateData = buildCandidateData(extracted, "Lien externe", s3Url, s3Key);
              const scoring = computeScoringWithSettings(candidateData, activeSettings);
              const candidateId = await insertCandidate({ ...candidateData, ...scoring });

              if (linkProgressId) {
                await updateProgress(linkProgressId, "COMPLETED", {
                  resultCandidateId: candidateId,
                  resultFullName: extracted.fullName,
                  resultTotalScore: scoring.totalScore,
                  resultStatus: scoring.status,
                }).catch(() => {});
                await linkProgressToCandidate(linkProgressId, candidateId).catch(() => {});
              }

              results.push({
                candidateId,
                fullName: extracted.fullName,
                totalScore: scoring.totalScore,
                status: scoring.status,
                extracted,
              });
            }
          }
        }

        // If we have async extractions in progress (progressIds), return immediately
        // The frontend will track progress via the ExtractionProgressTable polling
        if (results.length === 0 && progressIds.length === 0) {
          throw new Error("Veuillez fournir au moins un fichier CV ou un lien");
        }

        // Record extraction history
        const endTime = Date.now();
        try {
          await insertExtractionHistory({
            userId: ctx.user?.id,
            userName: ctx.user?.name || "Inconnu",
            source: input.linkUrl ? "link" : (input.files?.[0]?.contentType?.includes("zip") ? "zip" : "upload"),
            fileName: input.linkUrl ? input.linkUrl : input.files?.map(f => f.fileName).join(", ") || "",
            linkUrl: input.linkUrl || null,
            filesCount: input.files?.length || 1,
            candidatesCreated: results.length,
            candidateIds: JSON.stringify(results.map(r => r.candidateId)),
            status: progressIds.length > 0 ? "async_processing" : "success",
            durationMs: endTime - startTime,
          });
        } catch (histErr) {
          console.warn("[History] Failed to record extraction history:", histErr);
        }

        return {
          results,
          totalProcessed: results.length,
          asyncProgressIds: progressIds,
          message: progressIds.length > 0
            ? `${progressIds.length} fichier(s) en cours de traitement en arrière-plan. Suivez la progression ci-dessous.`
            : undefined,
        };
      }),

    exportData: publicProcedure
      .input(z.object({
        status: z.string().optional(),
        zoneSante: z.string().optional(),
      }).optional())
      .query(async ({ input }) => {
        return getAllCandidatesForExport(input ?? {});
      }),
  }),

  dashboard: router({
    stats: publicProcedure.query(async () => {
      return getDashboardStats();
    }),
  }),

  extraction: router({
    history: publicProcedure
      .input(z.object({
        page: z.number().optional(),
        pageSize: z.number().optional(),
      }).optional())
      .query(async ({ input }) => {
        return listExtractionHistory(input ?? {});
      }),

    validZones: publicProcedure.query(() => {
      return { zones: VALID_ZONES_SANTE };
    }),

    // ===== PERSISTENT EXTRACTION PROGRESS =====

    progressList: publicProcedure
      .input(z.object({
        page: z.number().optional(),
        pageSize: z.number().optional(),
        status: z.string().optional(),
        batchId: z.string().optional(),
        search: z.string().optional(),
      }).optional())
      .query(async ({ input }) => {
        return listProgress(input as any ?? {});
      }),

    progressByCandidate: publicProcedure
      .input(z.object({ candidateId: z.number() }))
      .query(async ({ input }) => {
        return getProgressByCandidate(input.candidateId);
      }),

    progressById: publicProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        return getProgressById(input.id);
      }),

    progressByBatch: publicProcedure
      .input(z.object({ batchId: z.string() }))
      .query(async ({ input }) => {
        return getProgressByBatch(input.batchId);
      }),

    progressStats: publicProcedure
      .query(async () => {
        return getProgressStats();
      }),

    startExtraction: protectedProcedure
      .input(z.object({
        candidateId: z.number(),
      }))
      .mutation(async ({ input, ctx }) => {
        // Get the candidate to re-extract
        const candidate = await getCandidateById(input.candidateId);
        if (!candidate) throw new Error("Candidat non trouvé");
        if (!candidate.cvFileUrl) throw new Error("Aucun CV uploadé pour ce candidat");

        // Create progress record
        const progressId = await createProgress({
          candidateId: input.candidateId,
          sourceFileName: candidate.cvFileKey || "CV",
        });

        // Run extraction in background (non-blocking)
        runSingleCandidateExtraction(progressId, candidate).catch(err => {
          console.error(`[Extraction] Background extraction failed for candidate ${input.candidateId}:`, err);
        });

        return { progressId, message: "Extraction démarrée" };
      }),

    batchReExtract: protectedProcedure
      .input(z.object({
        scope: z.enum(["all", "failed", "missing_evidence"]).default("all"),
        limit: z.number().min(1).max(500).default(50),
      }))
      .mutation(async ({ input }) => {
        // Get candidates that need re-extraction based on scope
        const db = await (await import("./db")).getDb();
        if (!db) throw new Error("Base de données non disponible");
        const { candidates: candidatesTable } = await import("../drizzle/schema");
        const { eq, and, isNotNull, sql } = await import("drizzle-orm");

        let allCandidates: any[];
        if (input.scope === "failed") {
          // Only candidates with failed extraction progress
          allCandidates = await db.select().from(candidatesTable)
            .where(and(
              isNotNull(candidatesTable.cvFileUrl),
              eq(candidatesTable.totalScore, 0)
            ))
            .limit(input.limit);
        } else if (input.scope === "missing_evidence") {
          // Candidates that have scores but no evidence fields set (old extraction)
          allCandidates = await db.select().from(candidatesTable)
            .where(and(
              isNotNull(candidatesTable.cvFileUrl),
              sql`${candidatesTable.hasDiplomaProof} = false AND ${candidatesTable.hasServiceAttestation} = false AND ${candidatesTable.hasMissionOrder} = false AND ${candidatesTable.hasWorkCertificate} = false AND ${candidatesTable.totalScore} > 0`
            ))
            .limit(input.limit);
        } else {
          // All candidates with a CV file
          allCandidates = await db.select().from(candidatesTable)
            .where(isNotNull(candidatesTable.cvFileUrl))
            .limit(input.limit);
        }

        if (allCandidates.length === 0) {
          return { queued: 0, message: "Aucun candidat à re-extraire" };
        }

        // Queue re-extraction for each candidate
        let queued = 0;
        for (const candidate of allCandidates) {
          try {
            const progressId = await createProgress({
              candidateId: candidate.id,
              sourceFileName: candidate.cvFileKey || "CV",
            });
            runSingleCandidateExtraction(progressId, candidate).catch(err => {
              console.error(`[BatchReExtract] Failed for candidate ${candidate.id}:`, err);
            });
            queued++;
          } catch (err) {
            console.error(`[BatchReExtract] Failed to queue candidate ${candidate.id}:`, err);
          }
        }

        return {
          queued,
          total: allCandidates.length,
          message: `${queued} candidat(s) en file d'attente pour re-extraction avec scoring strict`,
        };
      }),

    retryExtraction: protectedProcedure
      .input(z.object({
        progressId: z.number(),
      }))
      .mutation(async ({ input }) => {
        const progress = await getProgressById(input.progressId);
        if (!progress) throw new Error("Enregistrement de progression non trouvé");
        if (progress.extractionStatus !== "FAILED") {
          throw new Error("Seules les extractions échouées peuvent être relancées");
        }

        // Reset the progress record
        await resetProgressForRetry(input.progressId);

        // If we have a candidate, re-run extraction
        if (progress.candidateId) {
          const candidate = await getCandidateById(progress.candidateId);
          if (candidate && candidate.cvFileUrl) {
            runSingleCandidateExtraction(input.progressId, candidate).catch(err => {
              console.error(`[Extraction] Retry failed for progress ${input.progressId}:`, err);
            });
          } else {
            await updateProgress(input.progressId, "FAILED", {
              errorMessage: "Candidat ou CV introuvable pour la relance",
            });
          }
        } else if (progress.sourceLinkUrl) {
          // Re-run from link
          runLinkExtraction(input.progressId, progress.sourceLinkUrl, progress.sourceFileName || "fichier").catch(err => {
            console.error(`[Extraction] Retry from link failed for progress ${input.progressId}:`, err);
          });
        } else {
          await updateProgress(input.progressId, "FAILED", {
            errorMessage: "Aucune source disponible pour la relance",
          });
        }

        return { progressId: input.progressId, message: "Relance démarrée" };
      }),
  }),

  // ===== CAMPAIGN SETTINGS =====
  settings: router({
    getActive: publicProcedure.query(async () => {
      return getOrCreateActiveCampaignSettings();
    }),

    list: protectedProcedure.query(async () => {
      return listCampaignSettings();
    }),

    getById: publicProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        return getCampaignSettingsById(input.id);
      }),

    create: protectedProcedure
      .input(z.object({
        name: z.string().min(1),
        isActive: z.boolean().optional(),
        thresholdPrioritaire: z.number().min(0).max(100).optional(),
        thresholdShortlist: z.number().min(0).max(100).optional(),
        thresholdReserve: z.number().min(0).max(100).optional(),
        maxDiploma: z.number().min(0).max(50).optional(),
        maxCampaignExp: z.number().min(0).max(50).optional(),
        maxDigitalSkills: z.number().min(0).max(50).optional(),
        maxZoneKnowledge: z.number().min(0).max(50).optional(),
        maxLanguage: z.number().min(0).max(50).optional(),
        maxSupervision: z.number().min(0).max(50).optional(),
        maxCommunityRelay: z.number().min(0).max(50).optional(),
        maxSiAds: z.number().min(0).max(50).optional(),
        maxOtherFieldExp: z.number().min(0).max(50).optional(),
        eligibleZones: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        const id = await createCampaignSettings(input);
        return { id, success: true };
      }),

    update: protectedProcedure
      .input(z.object({
        id: z.number(),
        name: z.string().min(1).optional(),
        isActive: z.boolean().optional(),
        thresholdPrioritaire: z.number().min(0).max(100).optional(),
        thresholdShortlist: z.number().min(0).max(100).optional(),
        thresholdReserve: z.number().min(0).max(100).optional(),
        maxDiploma: z.number().min(0).max(50).optional(),
        maxCampaignExp: z.number().min(0).max(50).optional(),
        maxDigitalSkills: z.number().min(0).max(50).optional(),
        maxZoneKnowledge: z.number().min(0).max(50).optional(),
        maxLanguage: z.number().min(0).max(50).optional(),
        maxSupervision: z.number().min(0).max(50).optional(),
        maxCommunityRelay: z.number().min(0).max(50).optional(),
        maxSiAds: z.number().min(0).max(50).optional(),
        maxOtherFieldExp: z.number().min(0).max(50).optional(),
        eligibleZones: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        const { id, ...data } = input;
        await updateCampaignSettings(id, data);
        return { success: true };
      }),

    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await deleteCampaignSettings(input.id);
        return { success: true };
      }),

    duplicate: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        const newId = await duplicateCampaignSettings(input.id);
        return { id: newId, success: true };
      }),

    resetToDefaults: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await updateCampaignSettings(input.id, DEFAULT_SETTINGS);
        return { success: true };
      }),

    recalculateScores: protectedProcedure
      .mutation(async () => {
        const result = await recalculateAllScoresWithSettings();
        return { success: true, updated: result.updated };
      }),
  }),

  audit: router({
    getStats: protectedProcedure
      .query(async () => {
        return await getAuditStats();
      }),

    listMissingEvidence: protectedProcedure
      .input(z.object({
        missingType: z.enum(["diploma", "attestation", "mission", "certificate", "any"]).optional(),
        zoneSante: z.string().optional(),
        status: z.string().optional(),
        page: z.number().min(1).optional(),
        pageSize: z.number().min(1).max(100).optional(),
      }))
      .query(async ({ input }) => {
        return await getCandidatesWithMissingEvidence(input);
      }),

    getCandidateDetails: protectedProcedure
      .input(z.object({ candidateId: z.number() }))
      .query(async ({ input }) => {
        return await getCandidateAuditDetails(input.candidateId);
      }),
  }),
});

// ===== BACKGROUND EXTRACTION HELPERS =====

/**
 * Run extraction for a single candidate in the background.
 * Updates progress at each pipeline stage.
 */
async function runSingleCandidateExtraction(progressId: number, candidate: any): Promise<void> {
  try {
    await updateProgress(progressId, "DOWNLOADING", { message: "Chargement du CV..." });

    const cvUrl = candidate.cvFileUrl;
    if (!cvUrl) {
      await updateProgress(progressId, "FAILED", { errorMessage: "Aucun CV disponible" });
      return;
    }

    // We already have the file in S3, go directly to LLM extraction
    await updateProgress(progressId, "LLM_EXTRACTION_RUNNING");

    const { invokeLLM: invokeLLMBg } = await import("./_core/llm");
    const { computeScoringWithSettings: computeScoringBg, getOrCreateActiveCampaignSettings: getSettingsBg, insertCandidate: insertCandidateBg, updateCandidate: updateCandidateBg, getCandidateById: getCandidateBg, VALID_ZONES_SANTE: validZonesBg } = await import("./db");

        // Strict evidence-based prompt for retry extraction
    const systemPrompt = `Tu es un auditeur strict pour le recrutement en RDC (Kasaï-Oriental). Analyse le document et extrais les informations en JSON.
RÈGLE ABSOLUE : PAS DE PREUVE DOCUMENTAIRE = PAS DE POINT.
- Sépare STRICTEMENT ce qui est DÉCLARÉ dans le CV de ce qui est VÉRIFIÉ par un document justificatif physiquement présent.
- Un candidat qui AFFIRME une expérience (Relais communautaire, SI/ADS, campagne MII/MILD, supervision) n'obtient AUCUN point sans pièce justificative (attestation de service, ordre de mission, certificat de travail).
- Un candidat qui AFFIRME un diplôme n'obtient AUCUN point sans copie physique du diplôme.
- Le simple fait de MENTIONNER une compétence dans un CV ne constitue PAS une preuve.
- Zéro hallucination, zéro inférence. Si un document n'est pas visible, marque-le comme absent (false).
Retourne les champs: fullName, gender, phone, phone2, email, zoneSante, educationLevel, languages, digitalTools, les champs *Declared (true si mentionné dans CV), les champs has* (true UNIQUEMENT si document justificatif physiquement présent), les scores (0 si pas de preuve), les critères d'exclusion, et un verificationReport.`;

    const mimeType = cvUrl.includes(".pdf") ? "application/pdf" : cvUrl.includes(".png") || cvUrl.includes(".jpg") || cvUrl.includes(".jpeg") ? "image/" + cvUrl.split(".").pop() : "application/pdf";
    const isImage = mimeType.startsWith("image/");

    const userContent: any[] = [
      { type: "text", text: `Analyse ce document et retourne un JSON structur\u00e9. Fichier: ${candidate.cvFileKey || 'CV'}` },
    ];

    if (isImage) {
      userContent.push({ type: "image_url", image_url: { url: cvUrl, detail: "high" } });
    } else {
      userContent.push({ type: "file_url", file_url: { url: cvUrl, mime_type: "application/pdf" } });
    }

    const response = await invokeLLMBg({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userContent }
      ],
      temperature: 0,
    });

    if (!response?.choices?.[0]?.message?.content) {
      await updateProgress(progressId, "FAILED", { errorMessage: "Le LLM n'a pas retourn\u00e9 de r\u00e9ponse" });
      return;
    }

    let extracted: any;
    try {
      extracted = JSON.parse(response.choices[0].message.content as string);
    } catch {
      await updateProgress(progressId, "FAILED", { errorMessage: "R\u00e9ponse LLM non parsable" });
      return;
    }

    await updateProgress(progressId, "SCORING_RUNNING");

    const activeSettings = await getSettingsBg();
    const scoring = computeScoringBg(extracted, activeSettings);

    await updateCandidateBg(candidate.id, { ...scoring });

    await updateProgress(progressId, "COMPLETED", {
      resultCandidateId: candidate.id,
      resultFullName: extracted.fullName || candidate.fullName,
      resultTotalScore: scoring.totalScore,
      resultStatus: scoring.status,
    });
  } catch (err: any) {
    console.error(`[runSingleCandidateExtraction] Error:`, err);
    await updateProgress(progressId, "FAILED", {
      errorMessage: err?.message || "Erreur inconnue lors de l'extraction",
    }).catch(() => {});
  }
}

/**
 * Run extraction from a link URL in the background.
 * Downloads the file, processes it, creates the candidate.
 */
async function runLinkExtraction(progressId: number, linkUrl: string, fileName: string): Promise<void> {
  try {
    await updateProgress(progressId, "DOWNLOADING");

    const { downloadFileFromUrl, uploadFileToS3, convertDocxToPdf, isDocxBuffer } = await import("./fileUtils");
    let { buffer, contentType, fileName: detectedName } = await downloadFileFromUrl(linkUrl);

    // DOCX conversion
    if (isDocxBuffer(buffer, detectedName) || contentType.includes("word") || detectedName.toLowerCase().endsWith(".docx")) {
      await updateProgress(progressId, "CONVERTING");
      const converted = await convertDocxToPdf(buffer, detectedName);
      buffer = converted.buffer;
      contentType = converted.contentType;
      detectedName = converted.fileName;
    }

    // Upload to S3
    const { url: s3Url, fileKey: s3Key } = await uploadFileToS3(buffer, detectedName, contentType);

    await updateProgress(progressId, "LLM_EXTRACTION_RUNNING");

    const { invokeLLM: invokeLLMBg } = await import("./_core/llm");
    const isImage = contentType.startsWith("image/");
    const isPdf = contentType === "application/pdf";

    const userContent: any[] = [
      { type: "text", text: `Analyse ce document et retourne un JSON structur\u00e9. Fichier: ${detectedName}` },
    ];

    if (isImage) {
      userContent.push({ type: "image_url", image_url: { url: s3Url, detail: "high" } });
    } else {
      userContent.push({ type: "file_url", file_url: { url: s3Url, mime_type: isPdf ? "application/pdf" : undefined } });
    }
    const linkSystemPrompt = `Tu es un auditeur strict pour le recrutement en RDC. Analyse le document et extrais les informations en JSON. RÈGLE ABSOLUE : PAS DE PREUVE DOCUMENTAIRE = PAS DE POINT. Sépare STRICTEMENT ce qui est DÉCLARÉ dans le CV de ce qui est VÉRIFIÉ par un document justificatif physiquement présent. Zéro hallucination, zéro inférence. Si un document n'est pas visible, marque-le comme absent.`;

    const response = await invokeLLMBg({
      messages: [
        { role: "system", content: linkSystemPrompt },
        { role: "user", content: userContent }
      ],
      temperature: 0,
    });

    if (!response?.choices?.[0]?.message?.content) {
      await updateProgress(progressId, "FAILED", { errorMessage: "Le LLM n'a pas retourn\u00e9 de r\u00e9ponse" });
      return;
    }

    let extracted: any;
    try {
      extracted = JSON.parse(response.choices[0].message.content as string);
    } catch {
      await updateProgress(progressId, "FAILED", { errorMessage: "R\u00e9ponse LLM non parsable" });
      return;
    }

    if (!extracted?.fullName) {
      await updateProgress(progressId, "FAILED", { errorMessage: "Aucun nom extrait du document" });
      return;
    }

    await updateProgress(progressId, "SCORING_RUNNING");

    const { computeScoringWithSettings: computeScoringBg, getOrCreateActiveCampaignSettings: getSettingsBg, insertCandidate: insertCandidateBg, VALID_ZONES_SANTE: validZonesBg } = await import("./db");
    const activeSettings = await getSettingsBg();

    // Build candidate data (simplified version for link extraction)
    const candidateData: any = {
      fullName: extracted.fullName || "",
      gender: extracted.gender || null,
      phone: extracted.phone || "",
      phone2: extracted.phone2 || null,
      email: extracted.email || null,
      zoneSante: extracted.zoneSante || null,
      educationLevel: extracted.educationLevel || null,
      languages: JSON.stringify(extracted.languages || []),
      digitalTools: JSON.stringify(extracted.digitalTools || []),
      healthCampaignExperience: extracted.healthCampaignExperience || null,
      supervisionExperience: extracted.supervisionExperience || null,
      communityExperience: extracted.communityExperience || null,
      summary: extracted.summary || null,
      source: "Lien externe",
      cvFileUrl: s3Url,
      cvFileKey: s3Key,
      cvWithReferences: extracted.cvWithReferences ?? 0,
      motivationLetter: extracted.motivationLetter ?? 0,
      diplomaCopy: extracted.diplomaCopy ?? 0,
      requiredDocs: extracted.requiredDocs ?? 0,
      validZoneSante: extracted.validZoneSante ?? 0,
      diplomaScore: Math.min(extracted.diplomaScore ?? 0, 10),
      campaignExpScore: Math.min(extracted.campaignExpScore ?? 0, 20),
      digitalSkillsScore: Math.min(extracted.digitalSkillsScore ?? 0, 15),
      zoneKnowledgeScore: Math.min(extracted.zoneKnowledgeScore ?? 0, 10),
      languageScore: Math.min(extracted.languageScore ?? 0, 10),
      supervisionScore: Math.min(extracted.supervisionScore ?? 0, 10),
      communityRelayScore: Math.min(extracted.communityRelayScore ?? 0, 10),
      siAdsScore: Math.min(extracted.siAdsScore ?? 0, 10),
      otherFieldExpScore: Math.min(extracted.otherFieldExpScore ?? 0, 5),
    };

    const scoring = computeScoringBg(candidateData, activeSettings);
    const candidateId = await insertCandidateBg({ ...candidateData, ...scoring });

    await updateProgress(progressId, "COMPLETED", {
      resultCandidateId: candidateId,
      resultFullName: extracted.fullName,
      resultTotalScore: scoring.totalScore,
      resultStatus: scoring.status,
    });
    await linkProgressToCandidate(progressId, candidateId).catch(() => {});
  } catch (err: any) {
    console.error(`[runLinkExtraction] Error:`, err);
    await updateProgress(progressId, "FAILED", {
      errorMessage: err?.message || "Erreur inconnue lors de l'extraction depuis le lien",
    }).catch(() => {});
  }
}

/**
 * Run extraction for a single uploaded file in the background.
 * This is the async version of the direct upload pipeline.
 * Handles DOCX conversion, LLM extraction, scoring, and candidate creation.
 */
async function runFileExtractionInBackground(
  progressId: number | null,
  s3Url: string,
  s3FileKey: string,
  originalFileName: string,
  originalContentType: string,
  fileBuffer: Buffer,
  systemPrompt: string,
  cvExtractionSchema: any,
  eligibleZones: string[],
): Promise<void> {
  // Wait for an available extraction slot (concurrency limiter)
  if (progressId) await updateProgress(progressId, "QUEUED" as ExtractionStatus, { message: "En attente d'un créneau d'extraction..." }).catch(() => {});
  await acquireExtractionSlot();
  try {
    // Step 1: Determine file type and prepare for LLM
    const { convertDocxToPdf, isDocxBuffer, extractTextFromDocx } = await import("./fileUtils");
    let processBuffer = fileBuffer;
    let processContentType = originalContentType;
    let processFileName = originalFileName;
    let processUrl = s3Url;
    let docxTextContent: string | null = null;

    const wasDocx = isDocxBuffer(processBuffer, processFileName) ||
      processContentType.includes("word") || processContentType.includes("docx") ||
      processFileName.toLowerCase().endsWith(".docx") || processFileName.toLowerCase().endsWith(".doc");

    if (wasDocx) {
      if (progressId) await updateProgress(progressId, "CONVERTING").catch(() => {});
      console.log(`[AsyncExtraction] Processing DOCX: ${processFileName}`);

      // Strategy 1: Extract text directly using mammoth (most reliable for DOCX)
      try {
        docxTextContent = await extractTextFromDocx(processBuffer);
        if (docxTextContent) {
          console.log(`[AsyncExtraction] Mammoth extracted ${docxTextContent.length} chars from ${processFileName}`);
        }
      } catch (mammothErr: any) {
        console.warn(`[AsyncExtraction] Mammoth extraction failed for ${originalFileName}: ${mammothErr.message}`);
      }

      // Strategy 2: Also try LibreOffice conversion as backup for file_url approach
      let pdfConversionSucceeded = false;
      try {
        const converted = await convertDocxToPdf(processBuffer, processFileName);
        // Check if conversion actually produced a PDF (not just returned the original)
        if (converted.contentType === "application/pdf" && converted.buffer.length > 0) {
          const pdfHeader = converted.buffer.toString("utf-8", 0, 5);
          if (pdfHeader === "%PDF-") {
            processBuffer = converted.buffer;
            processContentType = converted.contentType;
            processFileName = converted.fileName;
            pdfConversionSucceeded = true;
            console.log(`[AsyncExtraction] PDF conversion succeeded: ${processFileName} (${processBuffer.length} bytes)`);

            // Re-upload the converted PDF to S3
            const { storagePut: bgStoragePut } = await import("./storage");
            const convertedKey = `cvs/converted-${Date.now()}-${Math.random().toString(36).slice(2)}-${processFileName}`;
            const { url: convertedUrl } = await bgStoragePut(convertedKey, processBuffer, processContentType);
            processUrl = convertedUrl;
          } else {
            console.warn(`[AsyncExtraction] Conversion returned non-PDF for ${originalFileName}`);
          }
        }
      } catch (convErr: any) {
        console.warn(`[AsyncExtraction] DOCX conversion failed for ${originalFileName}: ${convErr.message}`);
      }

      if (!pdfConversionSucceeded && !docxTextContent) {
        console.warn(`[AsyncExtraction] Both mammoth and PDF conversion failed for ${originalFileName}`);
      }
    }

    // Step 2: LLM extraction
    if (progressId) await updateProgress(progressId, "LLM_EXTRACTION_RUNNING").catch(() => {});

    const { invokeLLM: bgInvokeLLM } = await import("./_core/llm");
    const isImage = processContentType.startsWith("image/");
    const isPdf = processContentType === "application/pdf";

    // Build LLM message content based on what we have
    const userContent: any[] = [];

    if (wasDocx && docxTextContent) {
      // DOCX with extracted text: send text directly to LLM (most reliable)
      userContent.push({
        type: "text",
        text: `Analyse le contenu de ce CV/dossier de candidature et retourne un JSON structuré avec les informations personnelles et les scores.\n\nFichier: ${originalFileName}\n\n--- CONTENU DU DOCUMENT ---\n${docxTextContent}\n--- FIN DU DOCUMENT ---`,
      });
    } else if (isImage) {
      userContent.push(
        { type: "text", text: `Analyse ce document et retourne un JSON structuré avec les informations personnelles et les scores. Fichier: ${processFileName}` },
        { type: "image_url", image_url: { url: processUrl, detail: "high" } },
      );
    } else {
      // PDF or other file: send via file_url
      userContent.push(
        { type: "text", text: `Analyse ce document et retourne un JSON structuré avec les informations personnelles et les scores. Fichier: ${processFileName}` },
        { type: "file_url", file_url: { url: processUrl, mime_type: isPdf ? "application/pdf" : "application/pdf" } },
      );
    }

    // Attempt LLM extraction with retry
    let extracted: any = null;
    const MAX_RETRIES = 2;
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        console.log(`[AsyncExtraction] LLM attempt ${attempt}/${MAX_RETRIES} for: ${processFileName} (mode: ${wasDocx && docxTextContent ? 'text' : 'file_url'})`);
        const response = await bgInvokeLLM({
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userContent }
          ],
          response_format: cvExtractionSchema,
          temperature: 0,
        });

        if (!response?.choices?.[0]?.message?.content) {
          console.warn(`[AsyncExtraction] Empty LLM response for ${processFileName} (attempt ${attempt})`);
          if (attempt < MAX_RETRIES) { await new Promise(r => setTimeout(r, 2000)); continue; }
          break;
        }

        const content = response.choices[0].message.content as string;
        try {
          extracted = JSON.parse(content);
          if (extracted?.fullName && extracted.fullName.trim() !== "") break;
          console.warn(`[AsyncExtraction] Empty fullName for ${processFileName} (attempt ${attempt})`);
          if (attempt < MAX_RETRIES) { await new Promise(r => setTimeout(r, 2000)); continue; }
        } catch (parseErr) {
          console.warn(`[AsyncExtraction] JSON parse failed for ${processFileName} (attempt ${attempt})`);
          if (attempt < MAX_RETRIES) { await new Promise(r => setTimeout(r, 2000)); continue; }
        }
      } catch (llmErr: any) {
        console.warn(`[AsyncExtraction] LLM error for ${processFileName} (attempt ${attempt}): ${llmErr.message}`);
        if (attempt < MAX_RETRIES) { await new Promise(r => setTimeout(r, 3000)); continue; }
      }
    }

    // If text-based extraction failed for DOCX, try file_url approach with the converted PDF
    if ((!extracted || !extracted.fullName || extracted.fullName.trim() === "") && wasDocx && isPdf) {
      console.log(`[AsyncExtraction] Text extraction failed, trying file_url with converted PDF for: ${originalFileName}`);
      try {
        const retryContent: any[] = [
          { type: "text", text: `Analyse ce document et retourne un JSON structuré. Fichier: ${originalFileName}` },
          { type: "file_url", file_url: { url: processUrl, mime_type: "application/pdf" } },
        ];
        const retryResponse = await bgInvokeLLM({
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: retryContent }
          ],
          response_format: cvExtractionSchema,
          temperature: 0,
        });
        if (retryResponse?.choices?.[0]?.message?.content) {
          extracted = JSON.parse(retryResponse.choices[0].message.content as string);
        }
      } catch (retryErr: any) {
        console.warn(`[AsyncExtraction] File_url retry also failed: ${retryErr.message}`);
      }
    }

    if (!extracted || !extracted.fullName || extracted.fullName.trim() === "") {
      if (progressId) await updateProgress(progressId, "FAILED", {
        errorMessage: `Impossible d'extraire les informations du fichier: ${originalFileName}`,
      }).catch(() => {});
      return;
    }

    // Step 3: Scoring and candidate creation
    if (progressId) await updateProgress(progressId, "SCORING_RUNNING").catch(() => {});

    const {
      computeScoringWithSettings: bgComputeScoring,
      getOrCreateActiveCampaignSettings: bgGetSettings,
      insertCandidate: bgInsertCandidate,
      normalizeZoneSante: bgNormalizeZone,
      VALID_ZONES_SANTE: bgValidZones,
    } = await import("./db");
    const {
      runThreeLayerEvaluation: bgRunEval,
      detectUploadedDocuments: bgDetectDocs,
      determineEvaluationMode: bgDetermineMode,
      createAuditTrailRecord: bgCreateAudit,
      validateAntiHallucination: bgValidateAntiHallucination,
    } = await import("./three-layer-evaluation");

    const activeSettings = await bgGetSettings();

    // Zone validation
    const rawZone = extracted.zoneSante || "";
    const normalizedZone = bgNormalizeZone(rawZone);
    const zoneIsValid = eligibleZones.some(
      (z: string) => z.toLowerCase() === rawZone.trim().toLowerCase() ||
                     z.toLowerCase() === (normalizedZone || "").toLowerCase()
    );
    const validZoneSanteValue = zoneIsValid ? 1 : 0;

    // Three-layer evaluation
    const detectedDocs = bgDetectDocs(extracted.detectedDocumentTypes || []);
    const evalMode = bgDetermineMode(detectedDocs);
    const evalData = {
      candidateName: extracted.fullName || "",
      documentTypes: extracted.detectedDocumentTypes || [],
      diplomaDeclared: !!extracted.diplomaDeclared,
      diplomaLevel: extracted.educationLevel || "",
      campaignDeclared: !!extracted.campaignDeclared,
      campaignDetails: extracted.healthCampaignExperience || "",
      digitalSkillsDeclared: !!extracted.digitalSkillsDeclared,
      toolsMentioned: extracted.digitalTools || [],
      zoneDeclared: !!extracted.zoneDeclared,
      zoneName: normalizedZone || rawZone || "",
      languageDeclared: !!extracted.languageDeclared,
      languagesDeclared: extracted.languages || [],
      supervisionDeclared: !!extracted.supervisionDeclared,
      supervisionDetails: extracted.supervisionExperience || "",
      communityRelayDeclared: !!extracted.communityRelayDeclared,
      siAdsDeclared: !!extracted.siAdsDeclared,
      otherFieldExperienceDeclared: !!extracted.otherFieldExperienceDeclared,
      communityRelayVerified: !!(extracted.hasWorkCertificate || extracted.hasServiceAttestation),
      siAdsVerified: !!(extracted.hasServiceAttestation || extracted.hasMissionOrder),
      otherFieldExperienceVerified: !!(extracted.hasMissionOrder || extracted.hasWorkCertificate),
    };

    const evalResult = bgRunEval(evalData);
    const auditRecord = bgCreateAudit(null, evalResult);
    const antiHallucinationCheck = bgValidateAntiHallucination(evalResult);

    // Build criteriaMap from array (same pattern as buildCandidateData)
    const criteriaMap: Record<string, number> = {};
    for (const c of evalResult.criteriaAnalysis) {
      criteriaMap[c.criterionId] = c.score;
    }

    const candidateData: any = {
      fullName: extracted.fullName || "",
      gender: extracted.gender || null,
      phone: extracted.phone || "",
      phone2: extracted.phone2 || null,
      email: extracted.email || null,
      zoneSante: normalizedZone || rawZone || null,
      educationLevel: extracted.educationLevel || null,
      languages: JSON.stringify(extracted.languages || []),
      digitalTools: JSON.stringify(extracted.digitalTools || []),
      healthCampaignExperience: extracted.healthCampaignExperience || null,
      supervisionExperience: extracted.supervisionExperience || null,
      communityExperience: extracted.communityExperience || null,
      summary: extracted.summary || null,
      source: "Upload CV",
      cvFileUrl: s3Url,
      cvFileKey: s3FileKey,
      cvWithReferences: extracted.cvWithReferences ?? 0,
      motivationLetter: extracted.motivationLetter ?? 0,
      diplomaCopy: extracted.diplomaCopy ?? 0,
      requiredDocs: extracted.requiredDocs ?? 0,
      validZoneSante: validZoneSanteValue,
      diplomaScore: criteriaMap['diploma'] ?? 0,
      campaignExpScore: criteriaMap['campaign_experience'] ?? 0,
      digitalSkillsScore: criteriaMap['digital_skills'] ?? 0,
      zoneKnowledgeScore: zoneIsValid ? (criteriaMap['zone_knowledge'] ?? 0) : 0,
      languageScore: criteriaMap['local_language'] ?? 0,
      supervisionScore: criteriaMap['supervision'] ?? 0,
      communityRelayScore: evalResult.desirableScore > 0 && evalData.communityRelayVerified ? 10 : 0,
      siAdsScore: evalResult.desirableScore > 0 && evalData.siAdsVerified ? 10 : 0,
      otherFieldExpScore: evalResult.desirableScore > 0 && evalData.otherFieldExperienceVerified ? 5 : 0,
      // Declared fields (what the candidate claims in their CV)
      diplomaDeclared: !!extracted.diplomaDeclared,
      campaignDeclared: !!extracted.campaignDeclared,
      digitalSkillsDeclared: !!extracted.digitalSkillsDeclared,
      zoneDeclared: !!extracted.zoneDeclared,
      languageDeclared: !!extracted.languageDeclared,
      supervisionDeclared: !!extracted.supervisionDeclared,
      communityRelayDeclared: !!extracted.communityRelayDeclared,
      siAdsDeclared: !!extracted.siAdsDeclared,
      otherFieldExperienceDeclared: !!extracted.otherFieldExperienceDeclared,
      // Evidence fields (documents physically present)
      hasServiceAttestation: extracted.hasServiceAttestation || false,
      hasMissionOrder: extracted.hasMissionOrder || false,
      hasWorkCertificate: extracted.hasWorkCertificate || false,
      hasDiplomaProof: extracted.hasDiplomaProof || false,
      hasTrainingCertificate: extracted.hasTrainingCertificate || false,
      hasReferenceLetter: extracted.hasReferenceLetter || false,
      hasProjectReport: extracted.hasProjectReport || false,
      overallVerificationStatus: extracted.verificationReport?.overallVerificationStatus || "non_verifie",
      proofScore: (extracted.detectedDocumentTypes || []).filter((d: string) => d !== 'cv' && d !== 'motivation_letter').length,
      proofVerification: JSON.stringify(extracted.verificationReport || {}),
      verificationReport: JSON.stringify({
        ...extracted.verificationReport,
        threeLayerEvaluation: {
          evaluationMode: evalResult.evaluationMode,
          uploadedDocuments: evalResult.uploadedDocuments,
          criteriaAnalysis: evalResult.criteriaAnalysis,
          essentialScore: evalResult.essentialScore,
          desirableScore: evalResult.desirableScore,
          totalScore: evalResult.totalScore,
          warnings: evalResult.warnings,
          comments: evalResult.comments,
          antiHallucination: antiHallucinationCheck,
        },
        auditTrail: auditRecord,
      }),
      evaluationDetails: JSON.stringify({
        evaluationMode: evalResult.evaluationMode,
        uploadedDocuments: evalResult.uploadedDocuments,
        criteriaAnalysis: evalResult.criteriaAnalysis,
        essentialScore: evalResult.essentialScore,
        desirableScore: evalResult.desirableScore,
        totalScore: evalResult.totalScore,
        warnings: evalResult.warnings,
        comments: evalResult.comments,
        antiHallucination: antiHallucinationCheck,
      }),
      auditTrail: JSON.stringify(auditRecord),
      aiExtractedData: JSON.stringify({
        ...extracted,
        zoneValidation: { rawZone, normalizedZone, isValid: zoneIsValid, eligibleZones },
        threeLayerEvaluation: evalResult,
      }),
      aiProcessed: true,
    };

    const scoring = bgComputeScoring(candidateData, activeSettings);
    const candidateId = await bgInsertCandidate({ ...candidateData, ...scoring });

    // Update progress with result
    if (progressId) {
      await updateProgress(progressId, "COMPLETED", {
        resultCandidateId: candidateId,
        resultFullName: extracted.fullName,
        resultTotalScore: scoring.totalScore,
        resultStatus: scoring.status,
      }).catch(() => {});
      await linkProgressToCandidate(progressId, candidateId).catch(() => {});
    }

    console.log(`[AsyncExtraction] Completed: ${originalFileName} -> candidateId=${candidateId}, score=${scoring.totalScore}`);
  } catch (err: any) {
    console.error(`[AsyncExtraction] Fatal error for ${originalFileName}:`, err);
    if (progressId) {
      await updateProgress(progressId, "FAILED", {
        errorMessage: err?.message || "Erreur inconnue lors de l'extraction en arri\u00e8re-plan",
      }).catch(() => {});
    }
  } finally {
    // Always release the extraction slot
    releaseExtractionSlot();
  }
}

export type AppRouter = typeof appRouter;
