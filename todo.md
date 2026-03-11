# Project TODO - RACOJ Moteur IA Recrutement de Masse

- [x] Schéma de base de données (table candidates, zones_sante, etc.)
- [x] API tRPC : CRUD candidats
- [x] API tRPC : import Excel/CSV
- [x] API tRPC : scoring automatique (exclusion + essentiel + désirable)
- [x] API tRPC : détection de doublons (téléphone, email, nom similaire)
- [x] API tRPC : extraction IA des CV (LLM)
- [x] API tRPC : export Excel/CSV (shortlist, base complète, par zone)
- [x] API tRPC : dashboard statistiques
- [x] Interface : Design system (couleurs, typographie, layout)
- [x] Interface : Sidebar navigation avec DashboardLayout
- [x] Interface : Page Dashboard avec KPIs et graphiques
- [x] Interface : Page Candidats (tableau, filtres, tri)
- [x] Interface : Page Upload CV (formulaire + bulk upload)
- [x] Interface : Page Détail candidat avec scoring
- [x] Interface : Page Import Excel
- [x] Interface : Page Export (shortlist, base complète)
- [x] Interface : Détection doublons UI
- [x] Intégration données Excel existantes
- [x] Tests unitaires (vitest)
- [x] Extraction IA : Upload direct de CV (PDF, Image, DOCX) sans sélection de candidat
- [x] Extraction IA : Saisie de lien (Google Drive, etc.) pour extraction
- [x] Extraction IA : Création automatique du candidat après extraction
- [x] Extraction IA : Support multi-fichiers (upload en lot)
- [x] Backend : Nouvelle procédure tRPC pour upload + extraction directe
- [x] Tests unitaires pour la nouvelle fonctionnalité
- [x] Support ZIP : décompression côté backend et extraction de chaque fichier du ZIP
- [x] Support ZIP : fusion des informations extraites pour créer un seul candidat
- [x] Support ZIP : accepter .zip dans l'interface frontend (drop zone + input)
- [x] Liens externes : conversion automatique Google Drive share URL → download URL
- [x] Liens externes : conversion automatique Dropbox share URL → download URL
- [x] Liens externes : fallback robuste avec gestion d'erreur améliorée et messages clairs
- [x] Liens externes : téléchargement du fichier côté serveur avant envoi au LLM
- [x] Tests unitaires pour ZIP et liens externes
- [x] Fix : Erreur 413 Payload Too Large lors de l'upload de plusieurs fichiers
- [x] Fix : Augmenter la limite du body parser Express/tRPC
- [x] Fix : Implémenter l'upload fichier par fichier (chunked) côté frontend pour éviter les surcharges
- [x] Fix : Gestion d'erreur améliorée pour les gros fichiers
- [x] Suppression candidat : procédure tRPC deleteCandidate
- [x] Suppression candidat : bouton supprimer dans la liste des candidats avec confirmation
- [x] Suppression candidat : suppression en lot (multi-sélection)
- [x] Zones de santé : validation stricte lors extraction IA (19 zones valides uniquement)
- [x] Zones de santé : rejet automatique si zone dans lettre de motivation non valide
- [x] Zones de santé : liste des zones valides intégrée au prompt LLM
- [x] Historique extractions : table DB extraction_history
- [x] Historique extractions : API tRPC pour lister/consulter l'historique
- [x] Historique extractions : page UI avec tableau des extractions passées
- [x] Tests unitaires pour les 3 nouvelles fonctionnalités
- [x] Vérification preuves : détection des preuves justificatives (Attestation, Ordre de mission, Certificat)
- [x] Vérification preuves : réduction du score si expérience mentionnée sans preuve
- [x] Vérification preuves : réduction du score si diplôme mentionné sans copie
- [x] Vérification preuves : rapport de vérification dans les résultats d'extraction
- [x] Vérification preuves : amélioration du prompt LLM pour analyser les preuves
- [x] Tests unitaires pour la vérification des preuves

## Scoring strict basé sur les preuves documentaires (Nouvelle phase)

- [x] Extraction de preuves : détection du type de document (diplôme, attestation, ordre de mission, etc.)
- [x] Extraction de preuves : extraction des métadonnées (organisation, dates, localisation, rôle)
- [x] Extraction de preuves : classification des documents en 6 catégories
- [x] Scoring strict : diplôme (10 pts) validé par copie officielle
- [x] Scoring strict : expérience campagnes MII/MILD (20 pts) validée par ordre de mission/attestation
- [x] Scoring strict : compétences numériques Kobo/ODK (15 pts) validées par certificat/contrat
- [x] Scoring strict : connaissance zone de santé (10 pts) validée par contrat/ordre de mission
- [x] Scoring strict : langue locale (10 pts) validée par 2 sources ou document officiel
- [x] Scoring strict : supervision (10 pts) validée par ordre de mission/contrat/attestation
- [x] Niveaux de confiance : HIGH (document officiel), MEDIUM (attestation/contrat), LOW (CV uniquement)
- [x] Niveaux de confiance : seuls HIGH et MEDIUM génèrent des points
- [x] Détection de fraude : flag "unsupported_claim" si expérience sans preuve
- [x] Détection de fraude : flag "possible_misrepresentation" si incohérences multiples
- [x] Audit trail : enregistrement de chaque score avec source et confiance
- [x] Score breakdown : génération du détail des scores avec preuves pour chaque critère
- [x] Tests unitaires pour le module de scoring basé sur les preuves


## Intégration du logo RACOJ

- [x] Ajouter le logo comme favicon dans client/public/
- [x] Afficher le logo dans le DashboardLayout (barre de navigation)
- [x] Afficher le logo sur la page d'accueil du tableau de bord
- [x] Mettre à jour le titre de l'application avec le branding RACOJ

## Page Paramètres

- [x] DB : table campaign_settings pour stocker les configurations par campagne
- [x] Backend : procédures tRPC CRUD pour les paramètres (get, update, reset)
- [x] Backend : intégrer les paramètres dynamiques au moteur de scoring
- [x] UI : section Seuils de scoring (Prioritaire/Shortlist/Réserve/Rejet)
- [x] UI : section Critères de notation (essentiels + désirables avec points max configurables)
- [x] UI : section Zones de santé éligibles (ajouter/retirer/activer/désactiver)
- [x] UI : gestion de campagnes (créer, sélectionner, dupliquer)
- [x] UI : bouton réinitialiser aux valeurs par défaut
- [x] Navigation : ajouter le menu Paramètres dans le DashboardLayout
- [x] Tests unitaires pour les procédures de paramètres

## Dashboard d'audit des preuves

- [x] Backend : procédure tRPC pour récupérer les statistiques d'audit (complétude, réductions)
- [x] Backend : procédure tRPC pour lister les candidats avec preuves manquantes
- [x] Backend : procédure tRPC pour le détail des ajustements de score par candidat
- [x] UI : page AuditPage avec KPIs (taux complétude, nb preuves manquantes, nb réductions)
- [x] UI : tableau des candidats avec preuves manquantes et ajustements détaillés
- [x] UI : filtres par type de preuve manquante, zone de santé, statut
- [x] UI : export CSV du rapport d'audit
- [x] Navigation : ajouter le menu Audit dans le DashboardLayout
- [x] Tests unitaires pour les procédures d'audit


## Upgrade : Scoring déterministe et traitement des images (Nouvelle phase)

- [x] Configuration LLM : température = 0, top_p = 1, frequency_penalty = 0, presence_penalty = 0
- [x] Module de fingerprinting : calcul SHA256 des fichiers CV
- [x] Cache de fingerprinting : table DB cv_fingerprint (cv_hash, extraction_json, score_total, status, timestamp)
- [x] Vérification du cache : avant traitement, vérifier si hash existe en DB
- [x] Retour du cache : si hash trouvé, retourner extraction et score sans recalcul
- [x] Pipeline OCR : détection de calque texte PDF (pdf2image)
- [x] Pipeline OCR : conversion PDF → images (pdf2image)
- [x] Pipeline OCR : exécution Tesseract OCR (langues : eng, fra)
- [x] Pipeline OCR : fusion du texte OCR en bloc structuré
- [x] Pipeline OCR : seuil de confiance OCR (flag OCR_LOW_CONFIDENCE_IMAGE si < seuil)
- [x] Scoring strict : zéro point si aucune preuve documentaire
- [x] Scoring strict : diplôme (10 pts) - preuve requise : copie diplôme
- [x] Scoring strict : campagnes MII/MILD (20 pts) - preuve requise : ordre de mission/attestation
- [x] Scoring strict : compétences numériques (15 pts) - preuve requise : certificat/contrat mentionnant Kobo/ODK
- [x] Scoring strict : zone de santé (10 pts) - preuve requise : ordre de mission/contrat/rapport
- [x] Scoring strict : langue locale (10 pts) - preuve requise : document de mission/lettre de référence
- [x] Scoring strict : supervision (10 pts) - preuve requise : ordre de mission/contrat/attestation
- [x] Transparence des preuves : retourner score_breakdown avec preuves pour chaque critère
- [x] Détection de fraude : flag "unsupported_claim" si expérience sans preuve
- [x] Détection de fraude : flag "possible_misrepresentation" si plusieurs affirmations non soutenues
- [x] Audit trail : enregistrement cv_hash, extraction_json, score_breakdown, status, timestamp
- [x] Tests unitaires : configuration LLM déterministe
- [x] Tests unitaires : fingerprinting et cache
- [x] Tests unitaires : pipeline OCR
- [x] Tests unitaires : scoring strict basé sur preuves
- [x] Tests unitaires : détection de fraude


## Modèle d'évaluation à 3 couches : DECLARED / VERIFIED / UNSUPPORTED

- [x] Module three-layer-evaluation.ts : classification DECLARED / VERIFIED / UNSUPPORTED
- [x] Détection des documents uploadés : CV, lettre motivation, diplôme, attestation, ordre de mission, contrat, certificat, lettre de référence
- [x] Champ uploaded_documents[] pour chaque candidat
- [x] Mode CV_ONLY : si seul le CV est uploadé, aucun critère ne reçoit de points
- [x] Critère 1 : Diplôme gradué (10 pts) - vérifié uniquement si copie diplôme détectée
- [x] Critère 2 : Expérience campagnes MII/MILD (20 pts) - vérifié uniquement si ordre de mission/contrat/attestation
- [x] Critère 3 : Compétences numériques Kobo/ODK (15 pts) - vérifié uniquement si certificat/ordre de mission/doc projet
- [x] Critère 4 : Connaissance zone de santé (10 pts) - vérifié uniquement si ordre de mission/contrat référençant la zone
- [x] Critère 5 : Langue locale (10 pts) - vérifié uniquement si lettre de référence/rapport de mission/doc projet
- [x] Critère 6 : Supervision activités santé (10 pts) - vérifié uniquement si ordre de mission/contrat indiquant rôle superviseur
- [x] Structure de sortie : criteria_analysis[] avec declared, verified, score, evidence_source
- [x] Transparence : message explicatif pour chaque critère (déclaré mais non vérifié = 0)
- [x] Règle anti-hallucination : jamais inférer, assumer ou estimer probabilistiquement
- [x] Audit trail : candidate_id, uploaded_documents, declared_claims, verified_evidence, scores_per_criterion, total_score, evaluation_mode, decision_comment
- [x] Intégration au pipeline extractDirectUpload dans routers.ts
- [ ] Table DB cv_audit_trail pour persister les résultats d'évaluation
- [x] Tests unitaires : mode CV_ONLY
- [x] Tests unitaires : évaluation avec documents multiples
- [x] Tests unitaires : transparence des messages
- [x] Tests unitaires : règle anti-hallucination
- [x] Tests unitaires : audit trail

## Affichage de l'évaluation 3 couches dans l'interface

- [x] Composant ThreeLayerEvaluation : tableau DECLARED / VERIFIED / UNSUPPORTED pour chaque critère
- [x] Composant ThreeLayerEvaluation : badge mode d'évaluation (CV_ONLY / FULL_EVALUATION)
- [x] Composant ThreeLayerEvaluation : indicateurs visuels (icônes, couleurs) pour chaque statut
- [x] Composant ThreeLayerEvaluation : explications détaillées pour chaque critère
- [x] Composant ThreeLayerEvaluation : affichage des warnings et documents uploadés
- [x] Intégration dans la page de détail candidat (CandidateDetail)
- [x] Badge mode d'évaluation dans la liste des candidats
- [x] Tests unitaires pour le rendu du composant

## Critère 5 : Langue locale - Mise à jour

- [x] Définir les 3 langues éligibles : Tshiluba, Swahili, Lingala
- [x] Règle de scoring partiel : 5 pts si mentionné uniquement dans le CV, 10 pts si vérifié par document
- [x] Modifier three-layer-evaluation.ts : ajouter la liste des langues éligibles et le scoring partiel
- [x] Modifier deterministic-scoring.ts : appliquer la règle 5/10 pts pour les langues
- [x] Modifier le prompt LLM dans routers.ts : extraire les langues spécifiques (Tshiluba, Swahili, Lingala)
- [x] Mettre à jour les tests unitaires pour le scoring partiel des langues
- [x] Vérifier que le composant UI affiche correctement le scoring partiel

## Bug Fix : Erreur 500 extraction via lien multi-fichiers

- [x] Identifier la cause racine : "Cannot read properties of undefined (reading '0')" → response.choices[0] undefined quand LLM échoue
- [x] Corriger processFileWithAI : gardes null/undefined pour response.choices, content, JSON.parse
- [x] Améliorer downloadFileFromUrl : détection magic bytes, meilleure gestion HTML/octet-stream
- [x] Ajouter validation MIME type avant envoi au LLM
- [x] Corriger le premier invokeLLM (scoring) : garde contre choices vides
- [x] Tests unitaires : URL conversion, merge results, error handling, magic bytes (30 tests)

## Test : Extraction via lien Google Drive multi-fichiers

- [x] Explorer le dossier Google Drive et identifier les fichiers CV (50 fichiers détectés : ~30 PDF, ~7 DOCX, ~14 ZIP)
- [x] Tester l'extraction via l'interface avec le lien du dossier
- [x] Ajouter le support des dossiers Google Drive (lister les fichiers et les traiter individuellement)
- [x] Résultat : 42 candidats créés avec succès, 8 erreurs (DOCX non supportés via GDrive)
- [x] Améliorer le support DOCX via Google Drive (export en PDF) → Conversion LibreOffice headless
- [x] Tests unitaires pour le support des dossiers Google Drive

## Conversion DOCX → PDF via LibreOffice headless

- [x] Implémenter isDocxBuffer : détection par extension (.docx, .doc) et magic bytes (PK, OLE2)
- [x] Implémenter convertDocxToPdf : conversion via LibreOffice headless avec fallback
- [x] Intégrer la conversion dans 6 points du pipeline :
  - [x] Upload direct (fichier unique DOCX)
  - [x] Upload ZIP (DOCX dans un ZIP)
  - [x] Dossier Google Drive (DOCX téléchargé depuis GDrive)
  - [x] ZIP dans dossier Google Drive (DOCX dans un ZIP depuis GDrive)
  - [x] Lien unique (DOCX téléchargé depuis un lien)
  - [x] ZIP depuis lien (DOCX dans un ZIP depuis un lien)
- [x] Tests unitaires : isDocxBuffer (12 tests) + convertDocxToPdf (5 tests) = 17 tests
- [ ] Test réel avec le dossier Google Drive (8 fichiers DOCX manquants)

## Barre de progression en temps réel (Google Drive)

- [x] Créer un système de stockage de progression en mémoire (Map par extractionId)
- [x] Créer un endpoint SSE (Server-Sent Events) pour streamer la progression
- [x] Émettre des événements de progression dans le pipeline GDrive folder (routers.ts)
- [x] Créer le composant frontend ExtractionProgressPanel avec barre animée
- [x] Afficher : fichier en cours, nombre traités/total, conversions DOCX, erreurs
- [x] Intégrer le composant dans ExtractionPage.tsx
- [x] Connecter le frontend au SSE pour recevoir les mises à jour en temps réel
- [x] Tests unitaires pour le système de progression (27 tests)

## Suivi persistant de progression d'extraction par candidat

- [x] DB : table candidate_extraction_progress (id, candidate_id, extraction_status, extraction_progress_percent, extraction_step, extraction_message, started_at, last_updated_at, completed_at, error_message)
- [x] Backend : module candidate-extraction-progress.ts avec fonctions CRUD et mise à jour par étape
- [x] Backend : tRPC endpoints (getAll paginé, getByCandidate, start, retry)
- [x] Backend : intégration au pipeline d'extraction (DOWNLOADING → CONVERTING → LLM_EXTRACTION_RUNNING → SCORING_RUNNING → COMPLETED/FAILED)
- [x] Frontend : page Extraction IA refactorisée avec tableau de suivi par candidat
- [x] Frontend : barre de progression visible par candidat
- [x] Frontend : statut, pourcentage, dernière mise à jour, message
- [x] Frontend : auto-refresh toutes les 3 secondes (quand extractions actives)
- [x] Frontend : bouton Retry si FAILED, bouton Voir détails si COMPLETED
- [x] Frontend : persistance de la progression (survit à la navigation, stockée en DB)
- [x] Performance : support 2000+ candidats avec pagination (20 par page)
- [x] Tests unitaires pour le module de progression persistant (21 tests, 389 total)

## Bug fix : Erreur 500 extraction DOCX (0340.docx, 0346.docx)

- [x] Diagnostiquer l'erreur 500 lors de l'extraction de fichiers DOCX uploadés directement
- [x] Corriger le pipeline de conversion DOCX → PDF et/ou extraction LLM
  - [x] Ajout retry (2 tentatives) dans processFileWithAI avec délai entre tentatives
  - [x] Correction mime_type : toujours fournir un mime_type explicite au LLM (application/pdf)
  - [x] Fallback soffice si libreoffice échoue
  - [x] Recherche de PDF avec nom alternatif dans le dossier temp
  - [x] Retry avec mime forcé si première extraction DOCX échoue
- [x] Tester la correction (389 tests passent)

## Bug fix : Erreur 524 timeout extraction DOCX

- [x] Diagnostiquer le timeout 524 (proxy coupe la connexion car extraction trop longue)
- [x] Implémenter extraction asynchrone : réponse immédiate + traitement en arrière-plan
  - [x] Upload S3 immédiat, extraction LLM en arrière-plan (runFileExtractionInBackground)
  - [x] Conversion DOCX, retry LLM, scoring, création candidat en background
  - [x] Retour immédiat avec asyncProgressIds
- [x] Frontend : afficher progression via polling au lieu d'attendre la réponse HTTP
  - [x] Message de succès après envoi, suivi via ExtractionProgressTable
  - [x] Invalidation automatique des données de progression
- [x] Tester la correction (389 tests passent)

## Bug fix : Extraction DOCX échoue (0590.docx - "Impossible d'extraire")

- [x] Diagnostiquer pourquoi l'extraction DOCX échoue après conversion
  - Cause : LibreOffice conversion silencieusement échoue → DOCX envoyé au LLM avec mime PDF → réponse vide
- [x] Corriger le pipeline async d'extraction DOCX
  - [x] Installer mammoth pour extraction texte DOCX directe
  - [x] Stratégie 1 : mammoth extractRawText (prioritaire, fiable)
  - [x] Stratégie 2 : LibreOffice PDF conversion (backup)
  - [x] Validation PDF : vérifier header %PDF- avant d'accepter la conversion
  - [x] Envoyer le texte extrait directement au LLM au lieu du fichier
- [x] Tester la correction (389 tests passent, 0 erreur TS)

## Bug fix : Erreur "<!doctype" - proxy timeout intermittent

- [x] Ajouter retry automatique côté frontend pour les erreurs de proxy (HTML au lieu de JSON)
  - [x] Détection des erreurs proxy (HTML au lieu de JSON) dans main.tsx
  - [x] Retry automatique (3 tentatives pour queries, 2 pour mutations)
  - [x] Backoff exponentiel (1s, 2s, 4s)
  - [x] fetchWithProxyProtection : vérifie content-type avant parsing
- [x] Optimiser getDashboardStats pour réduire le nombre de requêtes DB
  - [x] Promise.all pour exécuter 6 requêtes en parallèle au lieu de 10 séquentielles
  - [x] Dériver les compteurs par statut depuis byStatus (0 requête supplémentaire)
- [x] Limiter la concurrence des extractions en arrière-plan pour éviter la surcharge serveur
  - [x] Semaphore avec MAX_CONCURRENT_EXTRACTIONS = 3
  - [x] File d'attente FIFO avec statut QUEUED visible dans le tableau de progression
  - [x] releaseExtractionSlot dans finally pour garantir la libération

## Fonctionnalité : Suppression des doublons dans Exports

- [x] Backend : endpoint tRPC pour détecter et supprimer les doublons (garder le meilleur score)
  - [x] Fonction removeDuplicatesKeepBest dans db.ts
  - [x] Endpoint candidates.removeDuplicates dans routers.ts
  - [x] Détection auto, tri par score, suppression par batch de 100, reset flags
- [x] Frontend : bouton "Supprimer les doublons" dans la page Exports
  - [x] Carte "Nettoyage des doublons" avec badge compteur
  - [x] Bouton rouge destructif avec explication en 3 étapes
- [x] Frontend : confirmation avant suppression avec résumé des doublons détectés
  - [x] Dialog de confirmation avec avertissement irréversible
- [x] Frontend : affichage du résultat (nombre de doublons supprimés)
  - [x] Résumé vert avec liste des candidats conservés et leurs scores
- [x] Tests unitaires pour la logique de déduplication (11 tests, 400 total)

## Fonctionnalité : Scoring strict basé sur les évidences documentaires

- [ ] Analyser le pipeline de scoring actuel et les prompts LLM
- [ ] Mettre à jour les prompts LLM pour extraction stricte avec vérification des pièces justificatives
- [ ] Appliquer température 0 au LLM pour éliminer les hallucinations
- [ ] Modifier la grille de scoring pour exiger des évidences documentaires (attestations, ordres de mission, diplômes)
- [ ] Scoring expérience : points attribués UNIQUEMENT si pièce justificative détectée dans le dossier
- [ ] Scoring diplôme : points attribués UNIQUEMENT si copie du diplôme détectée dans le dossier
- [ ] Scoring relais communautaire / SI-ADS : vérification des attestations de service
- [ ] Créer endpoint de re-scoring en masse pour tous les candidats existants
- [ ] Frontend : afficher le statut de vérification des évidences par candidat
- [ ] Tests unitaires pour le nouveau scoring strict
