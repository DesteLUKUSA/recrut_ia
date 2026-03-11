import { and, desc, eq, like, or, sql, asc, count, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { InsertUser, users, candidates, zonesSante, InsertCandidate, Candidate, InsertZoneSante, extractionHistory, InsertExtractionHistory, campaignSettings, InsertCampaignSettings, CampaignSettings } from "../drizzle/schema";
import { ENV } from './_core/env';

let _db: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

// ===== USER QUERIES =====

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = 'admin';
      updateSet.role = 'admin';
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }

    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

// ===== ZONES DE SANTE QUERIES =====

export async function getAllZones() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(zonesSante).where(eq(zonesSante.isActive, true)).orderBy(asc(zonesSante.name));
}

export async function insertZone(zone: InsertZoneSante) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.insert(zonesSante).values(zone).onDuplicateKeyUpdate({ set: { isActive: true } });
}

export async function seedDefaultZones() {
  const defaultZones = [
    "Bibanga", "Bipemba", "Bonzola", "Cilundu", "Dibindi", "Diulu",
    "Kabeya Kamuanga", "Kasansa", "Kansele", "Lubilanji", "Lukelenge",
    "Miabi", "Mpokolo", "Mukumbi", "Muya", "Nzaba", "Tshilenge",
    "Tshishimbi", "Tshitenge"
  ];
  const db = await getDb();
  if (!db) return;
  
  for (const name of defaultZones) {
    await db.insert(zonesSante).values({ name, province: "Kasaï-Oriental", isActive: true })
      .onDuplicateKeyUpdate({ set: { isActive: true } });
  }
}

// ===== CANDIDATE QUERIES =====

export async function insertCandidate(candidate: InsertCandidate) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(candidates).values(candidate);
  return result[0].insertId;
}

export async function insertCandidates(candidateList: InsertCandidate[]) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  if (candidateList.length === 0) return;
  
  // Insert in batches of 100
  const batchSize = 100;
  for (let i = 0; i < candidateList.length; i += batchSize) {
    const batch = candidateList.slice(i, i + batchSize);
    await db.insert(candidates).values(batch);
  }
}

export async function updateCandidate(id: number, data: Partial<InsertCandidate>) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(candidates).set(data).where(eq(candidates.id, id));
}

export async function getCandidateById(id: number) {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(candidates).where(eq(candidates.id, id)).limit(1);
  return result.length > 0 ? result[0] : null;
}

export async function listCandidates(filters: {
  status?: string;
  zoneSante?: string;
  search?: string;
  duplicateOnly?: boolean;
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
}) {
  const db = await getDb();
  if (!db) return { candidates: [], total: 0 };

  const conditions = [];
  
  if (filters.status && filters.status !== "ALL") {
    conditions.push(eq(candidates.status, filters.status));
  }
  if (filters.zoneSante && filters.zoneSante !== "ALL") {
    conditions.push(eq(candidates.zoneSante, filters.zoneSante));
  }
  if (filters.search) {
    const searchTerm = `%${filters.search}%`;
    conditions.push(
      or(
        like(candidates.fullName, searchTerm),
        like(candidates.phonePrimary, searchTerm),
        like(candidates.email, searchTerm)
      )
    );
  }
  if (filters.duplicateOnly) {
    conditions.push(eq(candidates.duplicateFlag, true));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  // Count total
  const totalResult = await db.select({ count: count() }).from(candidates).where(whereClause);
  const total = totalResult[0]?.count ?? 0;

  // Fetch page
  const page = filters.page ?? 1;
  const pageSize = filters.pageSize ?? 50;
  const offset = (page - 1) * pageSize;

  let orderByClause;
  const sortOrder = filters.sortOrder === "asc" ? asc : desc;
  switch (filters.sortBy) {
    case "fullName": orderByClause = sortOrder(candidates.fullName); break;
    case "totalScore": orderByClause = sortOrder(candidates.totalScore); break;
    case "zoneSante": orderByClause = sortOrder(candidates.zoneSante); break;
    case "status": orderByClause = sortOrder(candidates.status); break;
    case "createdAt": orderByClause = sortOrder(candidates.createdAt); break;
    default: orderByClause = desc(candidates.totalScore);
  }

  const result = await db.select()
    .from(candidates)
    .where(whereClause)
    .orderBy(orderByClause)
    .limit(pageSize)
    .offset(offset);

  return { candidates: result, total };
}

export async function getDashboardStats() {
  const db = await getDb();
  if (!db) return {
    total: 0, valid: 0, rejected: 0, shortlisted: 0, priority: 0, reserve: 0,
    avgScore: 0, byZone: [], byStatus: [], bySource: []
  };

  // Run all queries in parallel for better performance
  const [
    totalResult,
    validResult,
    avgResult,
    byZone,
    byStatus,
    bySource,
  ] = await Promise.all([
    db.select({ count: count() }).from(candidates),
    db.select({ count: count() }).from(candidates).where(eq(candidates.exclusionOk, "OK")),
    db.select({ avg: sql<number>`COALESCE(AVG(CASE WHEN ${candidates.totalScore} > 0 THEN ${candidates.totalScore} END), 0)` }).from(candidates),
    db.select({
      zone: candidates.zoneSante,
      count: count(),
    }).from(candidates).groupBy(candidates.zoneSante).orderBy(desc(count())),
    db.select({
      status: candidates.status,
      count: count(),
    }).from(candidates).groupBy(candidates.status),
    db.select({
      source: candidates.source,
      count: count(),
    }).from(candidates).groupBy(candidates.source),
  ]);

  const total = totalResult[0]?.count ?? 0;
  const valid = validResult[0]?.count ?? 0;
  const avgScore = Math.round(avgResult[0]?.avg ?? 0);

  // Derive status counts from byStatus to avoid extra queries
  const statusMap = Object.fromEntries(byStatus.map(s => [s.status, s.count]));
  const rejected = statusMap["REJET"] ?? 0;
  const shortlisted = statusMap["SHORTLIST"] ?? 0;
  const priority = statusMap["PRIORITAIRE"] ?? 0;
  const reserve = statusMap["RESERVE"] ?? 0;

  return { total, valid, rejected, shortlisted, priority, reserve, avgScore, byZone, byStatus, bySource };
}

export async function getAllCandidatesForExport(filters?: { status?: string; zoneSante?: string }) {
  const db = await getDb();
  if (!db) return [];

  const conditions = [];
  if (filters?.status && filters.status !== "ALL") {
    conditions.push(eq(candidates.status, filters.status));
  }
  if (filters?.zoneSante && filters.zoneSante !== "ALL") {
    conditions.push(eq(candidates.zoneSante, filters.zoneSante));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  return db.select().from(candidates).where(whereClause).orderBy(desc(candidates.totalScore));
}

// ===== DUPLICATE DETECTION =====

export async function findDuplicates(candidateId: number, fullName: string, phone?: string | null, email?: string | null) {
  const db = await getDb();
  if (!db) return [];

  const conditions = [];
  
  // Exclude self
  const notSelf = sql`${candidates.id} != ${candidateId}`;
  
  if (phone) {
    const cleanPhone = phone.replace(/[.\s-]/g, "");
    conditions.push(
      sql`REPLACE(REPLACE(REPLACE(${candidates.phonePrimary}, '.', ''), ' ', ''), '-', '') = ${cleanPhone}`
    );
  }
  if (email) {
    conditions.push(eq(candidates.email, email));
  }
  // Fuzzy name match: check if names share significant parts
  if (fullName) {
    const nameParts = fullName.toUpperCase().split(/\s+/).filter(p => p.length > 2);
    if (nameParts.length >= 2) {
      // Match if at least 2 significant name parts match
      const nameConditions = nameParts.map(part => 
        like(candidates.fullName, `%${part}%`)
      );
      // Require at least 2 parts to match (approximation of fuzzy matching)
      conditions.push(sql`(${sql.join(nameConditions, sql` + `)} >= 2)`);
    }
  }

  if (conditions.length === 0) return [];

  return db.select()
    .from(candidates)
    .where(and(notSelf, or(...conditions)))
    .limit(10);
}

export async function runDuplicateDetection() {
  const db = await getDb();
  if (!db) return { duplicatesFound: 0 };

  // Reset all duplicate flags first
  await db.update(candidates).set({ duplicateFlag: false, duplicateOf: null });

  const allCandidates = await db.select().from(candidates).orderBy(asc(candidates.id));
  let duplicatesFound = 0;

  for (let i = 0; i < allCandidates.length; i++) {
    const candidate = allCandidates[i];
    if (candidate.duplicateFlag) continue;

    for (let j = i + 1; j < allCandidates.length; j++) {
      const other = allCandidates[j];
      if (other.duplicateFlag) continue;

      let isDuplicate = false;

      // Phone match
      if (candidate.phonePrimary && other.phonePrimary) {
        const cleanA = candidate.phonePrimary.replace(/[.\s-]/g, "");
        const cleanB = other.phonePrimary.replace(/[.\s-]/g, "");
        if (cleanA === cleanB && cleanA.length > 3) isDuplicate = true;
      }

      // Email match
      if (candidate.email && other.email) {
        if (candidate.email.toLowerCase() === other.email.toLowerCase()) isDuplicate = true;
      }

      // Name similarity (simple approach: check shared words)
      if (!isDuplicate && candidate.fullName && other.fullName) {
        const partsA = candidate.fullName.toUpperCase().split(/\s+/).filter(p => p.length > 2);
        const partsB = other.fullName.toUpperCase().split(/\s+/).filter(p => p.length > 2);
        const shared = partsA.filter(p => partsB.includes(p));
        const similarity = (shared.length * 2) / (partsA.length + partsB.length);
        if (similarity >= 0.8) isDuplicate = true;
      }

      if (isDuplicate) {
        await db.update(candidates)
          .set({ duplicateFlag: true, duplicateOf: candidate.id })
          .where(eq(candidates.id, other.id));
        duplicatesFound++;
      }
    }
  }

  return { duplicatesFound };
}

// ===== SCORING ENGINE =====

export function computeScoring(candidate: Partial<InsertCandidate>) {
  // Exclusion score
  const cvRef = candidate.cvWithReferences ?? 0;
  const motiv = candidate.motivationLetter ?? 0;
  const diploma = candidate.diplomaCopy ?? 0;
  const docs = candidate.requiredDocs ?? 0;
  const validZone = candidate.validZoneSante ?? 0;
  const exclusionScore = cvRef + motiv + diploma + docs + validZone;
  const exclusionOk = exclusionScore === 5 ? "OK" : "KO";

  // Essential score (max 75)
  const diplomaScore = Math.min(candidate.diplomaScore ?? 0, 10);
  const campaignExpScore = Math.min(candidate.campaignExpScore ?? 0, 20);
  const digitalSkillsScore = Math.min(candidate.digitalSkillsScore ?? 0, 15);
  const zoneKnowledgeScore = Math.min(candidate.zoneKnowledgeScore ?? 0, 10);
  const languageScore = Math.min(candidate.languageScore ?? 0, 10);
  const supervisionScore = Math.min(candidate.supervisionScore ?? 0, 10);
  const essentialScore = diplomaScore + campaignExpScore + digitalSkillsScore + zoneKnowledgeScore + languageScore + supervisionScore;

  // Desirable score (max 25)
  const communityRelayScore = Math.min(candidate.communityRelayScore ?? 0, 10);
  const siAdsScore = Math.min(candidate.siAdsScore ?? 0, 10);
  const otherFieldExpScore = Math.min(candidate.otherFieldExpScore ?? 0, 5);
  const desirableScore = communityRelayScore + siAdsScore + otherFieldExpScore;

  // Total
  const totalScore = essentialScore + desirableScore;

  // Status
  let status: string;
  if (exclusionOk === "KO") {
    status = "REJET";
  } else if (totalScore >= 85) {
    status = "PRIORITAIRE";
  } else if (totalScore >= 70) {
    status = "SHORTLIST";
  } else if (totalScore >= 50) {
    status = "RESERVE";
  } else {
    status = "REJET";
  }

  return {
    exclusionScore,
    exclusionOk,
    essentialScore,
    desirableScore,
    totalScore,
    status,
  };
}

export async function recalculateAllScores() {
  const db = await getDb();
  if (!db) return;

  const allCandidates = await db.select().from(candidates);
  for (const candidate of allCandidates) {
    const scoring = computeScoring(candidate);
    await db.update(candidates).set(scoring).where(eq(candidates.id, candidate.id));
  }
}

// ===== DELETE CANDIDATES =====

export async function deleteCandidate(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.delete(candidates).where(eq(candidates.id, id));
}

export async function deleteCandidates(ids: number[]) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  if (ids.length === 0) return;
  await db.delete(candidates).where(inArray(candidates.id, ids));
}

// ===== REMOVE DUPLICATES (KEEP BEST) =====

/**
 * Remove duplicate candidates, keeping only the one with the highest score in each group.
 * First runs duplicate detection, then for each group of duplicates,
 * keeps the candidate with the highest totalScore and deletes the rest.
 * Returns summary of what was removed.
 */
export async function removeDuplicatesKeepBest(): Promise<{
  groupsFound: number;
  duplicatesRemoved: number;
  removedIds: number[];
  keptCandidates: Array<{ id: number; fullName: string; totalScore: number }>;
}> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Step 1: Run duplicate detection to ensure flags are up-to-date
  await runDuplicateDetection();

  // Step 2: Get all candidates ordered by score descending
  const allCandidates = await db.select().from(candidates).orderBy(desc(candidates.totalScore));

  // Step 3: Build duplicate groups
  // Each group is: original candidate + all candidates that have duplicateOf pointing to it
  const groupMap = new Map<number, number[]>(); // originalId -> [duplicateIds]
  const duplicateIds = new Set<number>();

  for (const c of allCandidates) {
    if (c.duplicateFlag && c.duplicateOf) {
      duplicateIds.add(c.id);
      const existing = groupMap.get(c.duplicateOf) || [];
      existing.push(c.id);
      groupMap.set(c.duplicateOf, existing);
    }
  }

  if (groupMap.size === 0) {
    return { groupsFound: 0, duplicatesRemoved: 0, removedIds: [], keptCandidates: [] };
  }

  // Step 4: For each group, determine which candidate to keep (highest score)
  const candidateMap = new Map(allCandidates.map(c => [c.id, c]));
  const idsToRemove: number[] = [];
  const keptCandidates: Array<{ id: number; fullName: string; totalScore: number }> = [];

  for (const [originalId, dupIds] of Array.from(groupMap.entries())) {
    // Collect all candidates in this group
    const groupCandidateIds = [originalId, ...dupIds];
    const groupCandidates = groupCandidateIds
      .map(id => candidateMap.get(id))
      .filter(Boolean) as Candidate[];

    if (groupCandidates.length <= 1) continue;

    // Sort by totalScore descending, then by id ascending (older = more reliable)
    groupCandidates.sort((a, b) => {
      if ((b.totalScore ?? 0) !== (a.totalScore ?? 0)) return (b.totalScore ?? 0) - (a.totalScore ?? 0);
      return a.id - b.id;
    });

    // Keep the best, remove the rest
    const best = groupCandidates[0];
    keptCandidates.push({
      id: best.id,
      fullName: best.fullName,
      totalScore: best.totalScore ?? 0,
    });

    for (let i = 1; i < groupCandidates.length; i++) {
      idsToRemove.push(groupCandidates[i].id);
    }
  }

  // Step 5: Delete the duplicates
  if (idsToRemove.length > 0) {
    // Delete in batches of 100 to avoid query size limits
    for (let i = 0; i < idsToRemove.length; i += 100) {
      const batch = idsToRemove.slice(i, i + 100);
      await db.delete(candidates).where(inArray(candidates.id, batch));
    }
  }

  // Step 6: Reset duplicate flags on remaining candidates
  await db.update(candidates).set({ duplicateFlag: false, duplicateOf: null });

  return {
    groupsFound: groupMap.size,
    duplicatesRemoved: idsToRemove.length,
    removedIds: idsToRemove,
    keptCandidates,
  };
}

// ===== VALID ZONES DE SANTE =====

export const VALID_ZONES_SANTE = [
  "Bibanga", "Bipemba", "Bonzola", "Cilundu", "Dibindi", "Diulu",
  "Kabeya Kamuanga", "Kansele", "Kasansa", "Lubilanji", "Lukelenge",
  "Miabi", "Mpokolo", "Mukumbi", "Muya", "Nzaba", "Tshilenge",
  "Tshishimbi", "Tshitenge"
];

export function isValidZoneSante(zone: string | null | undefined): boolean {
  if (!zone) return false;
  const normalized = zone.trim().toLowerCase();
  return VALID_ZONES_SANTE.some(z => z.toLowerCase() === normalized);
}

export function normalizeZoneSante(zone: string | null | undefined): string | null {
  if (!zone) return null;
  const normalized = zone.trim().toLowerCase();
  const match = VALID_ZONES_SANTE.find(z => z.toLowerCase() === normalized);
  return match || null;
}

// ===== EXTRACTION HISTORY =====

export async function insertExtractionHistory(entry: InsertExtractionHistory) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(extractionHistory).values(entry);
  return result[0].insertId;
}

export async function listExtractionHistory(filters?: { page?: number; pageSize?: number }) {
  const db = await getDb();
  if (!db) return { entries: [], total: 0 };

  const totalResult = await db.select({ count: count() }).from(extractionHistory);
  const total = totalResult[0]?.count ?? 0;

  const page = filters?.page ?? 1;
  const pageSize = filters?.pageSize ?? 50;
  const offset = (page - 1) * pageSize;

  const entries = await db.select()
    .from(extractionHistory)
    .orderBy(desc(extractionHistory.createdAt))
    .limit(pageSize)
    .offset(offset);

  return { entries, total };
}


// ===== CAMPAIGN SETTINGS =====

const DEFAULT_SETTINGS = {
  name: "Campagne par défaut",
  thresholdPrioritaire: 85,
  thresholdShortlist: 70,
  thresholdReserve: 50,
  maxDiploma: 10,
  maxCampaignExp: 20,
  maxDigitalSkills: 15,
  maxZoneKnowledge: 10,
  maxLanguage: 10,
  maxSupervision: 10,
  maxCommunityRelay: 10,
  maxSiAds: 10,
  maxOtherFieldExp: 5,
  eligibleZones: JSON.stringify([
    "Bibanga", "Bipemba", "Bonzola", "Cilundu", "Dibindi", "Diulu",
    "Kabeya Kamuanga", "Kansele", "Kasansa", "Lubilanji", "Lukelenge",
    "Miabi", "Mpokolo", "Mukumbi", "Muya", "Nzaba", "Tshilenge",
    "Tshishimbi", "Tshitenge"
  ]),
};

export { DEFAULT_SETTINGS };

export async function getActiveCampaignSettings(): Promise<CampaignSettings | null> {
  const db = await getDb();
  if (!db) return null;
  
  const results = await db.select()
    .from(campaignSettings)
    .where(eq(campaignSettings.isActive, true))
    .limit(1);
  
  return results.length > 0 ? results[0] : null;
}

export async function getOrCreateActiveCampaignSettings(): Promise<CampaignSettings> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  let active = await getActiveCampaignSettings();
  if (!active) {
    await db.insert(campaignSettings).values({
      ...DEFAULT_SETTINGS,
      isActive: true,
    });
    active = await getActiveCampaignSettings();
    if (!active) throw new Error("Failed to create default campaign settings");
  }
  return active;
}

export async function listCampaignSettings() {
  const db = await getDb();
  if (!db) return [];
  
  return db.select()
    .from(campaignSettings)
    .orderBy(desc(campaignSettings.updatedAt));
}

export async function getCampaignSettingsById(id: number) {
  const db = await getDb();
  if (!db) return null;
  
  const results = await db.select()
    .from(campaignSettings)
    .where(eq(campaignSettings.id, id))
    .limit(1);
  
  return results.length > 0 ? results[0] : null;
}

export async function createCampaignSettings(data: Omit<InsertCampaignSettings, "id" | "createdAt" | "updatedAt">) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // If new campaign is active, deactivate others
  if (data.isActive) {
    await db.update(campaignSettings).set({ isActive: false });
  }
  
  const result = await db.insert(campaignSettings).values(data);
  return result[0].insertId;
}

export async function updateCampaignSettings(id: number, data: Partial<InsertCampaignSettings>) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // If activating this campaign, deactivate others
  if (data.isActive) {
    await db.update(campaignSettings).set({ isActive: false });
  }
  
  await db.update(campaignSettings).set(data).where(eq(campaignSettings.id, id));
}

export async function deleteCampaignSettings(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Don't delete if it's the only one
  const allSettings = await listCampaignSettings();
  if (allSettings.length <= 1) {
    throw new Error("Impossible de supprimer la dernière configuration de campagne");
  }
  
  const toDelete = await getCampaignSettingsById(id);
  await db.delete(campaignSettings).where(eq(campaignSettings.id, id));
  
  // If deleted was active, activate the most recent one
  if (toDelete?.isActive) {
    const remaining = await listCampaignSettings();
    if (remaining.length > 0) {
      await db.update(campaignSettings).set({ isActive: true }).where(eq(campaignSettings.id, remaining[0].id));
    }
  }
}

export async function duplicateCampaignSettings(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const source = await getCampaignSettingsById(id);
  if (!source) throw new Error("Configuration source introuvable");
  
  const { id: _id, createdAt: _ca, updatedAt: _ua, ...rest } = source;
  const newId = await createCampaignSettings({
    ...rest,
    name: `${source.name} (copie)`,
    isActive: false,
  });
  return newId;
}

/**
 * Compute scoring using dynamic campaign settings
 */
export function computeScoringWithSettings(
  candidate: Partial<InsertCandidate>,
  settings: CampaignSettings
) {
  // Exclusion score
  const cvRef = candidate.cvWithReferences ?? 0;
  const motiv = candidate.motivationLetter ?? 0;
  const diploma = candidate.diplomaCopy ?? 0;
  const docs = candidate.requiredDocs ?? 0;
  const validZone = candidate.validZoneSante ?? 0;
  const exclusionScore = cvRef + motiv + diploma + docs + validZone;
  const exclusionOk = exclusionScore === 5 ? "OK" : "KO";

  // === STRICT EVIDENCE-BASED SCORING ===
  // Règle : PAS DE PREUVE DOCUMENTAIRE = PAS DE POINT
  // Si le candidat déclare une compétence mais n'a pas de preuve, le score est 0.
  // Les preuves sont : hasDiplomaProof, hasServiceAttestation, hasMissionOrder, hasWorkCertificate, hasTrainingCertificate
  
  const hasDiplomaProof = candidate.hasDiplomaProof ?? false;
  const hasServiceAttestation = candidate.hasServiceAttestation ?? false;
  const hasMissionOrder = candidate.hasMissionOrder ?? false;
  const hasWorkCertificate = candidate.hasWorkCertificate ?? false;
  const hasTrainingCertificate = (candidate as any).hasTrainingCertificate ?? false;
  const hasReferenceLetter = (candidate as any).hasReferenceLetter ?? false;
  const hasProjectReport = (candidate as any).hasProjectReport ?? false;
  
  // Any professional evidence (attestation, mission order, work certificate)
  const hasAnyProfessionalProof = hasServiceAttestation || hasMissionOrder || hasWorkCertificate;
  // Any training/skill evidence
  const hasAnySkillProof = hasTrainingCertificate || hasServiceAttestation || hasWorkCertificate;

  // Essential score (dynamic max) - STRICT: 0 if no proof
  // Diplôme : 0 si pas de copie physique du diplôme
  const diplomaScore = hasDiplomaProof 
    ? Math.min(candidate.diplomaScore ?? 0, settings.maxDiploma ?? 10)
    : 0;
  
  // Expérience campagne MII/MILD : 0 si pas d'attestation/ordre de mission
  const campaignExpScore = hasAnyProfessionalProof
    ? Math.min(candidate.campaignExpScore ?? 0, settings.maxCampaignExp ?? 20)
    : 0;
  
  // Compétences numériques (Kobo, ODK) : 0 si pas de certificat/attestation
  const digitalSkillsScore = hasAnySkillProof
    ? Math.min(candidate.digitalSkillsScore ?? 0, settings.maxDigitalSkills ?? 15)
    : 0;
  
  // Connaissance zone de santé : basé sur la zone valide (pas besoin de preuve spécifique)
  const zoneKnowledgeScore = Math.min(candidate.zoneKnowledgeScore ?? 0, settings.maxZoneKnowledge ?? 10);
  
  // Langue locale : basé sur la déclaration (vérifiable en entretien)
  const languageScore = Math.min(candidate.languageScore ?? 0, settings.maxLanguage ?? 10);
  
  // Supervision activité santé : 0 si pas d'ordre de mission ou attestation
  const supervisionScore = hasAnyProfessionalProof
    ? Math.min(candidate.supervisionScore ?? 0, settings.maxSupervision ?? 10)
    : 0;
  
  const essentialScore = diplomaScore + campaignExpScore + digitalSkillsScore + zoneKnowledgeScore + languageScore + supervisionScore;

  // Desirable score (dynamic max) - STRICT: 0 if no proof
  // Relais communautaire : 0 si pas d'attestation de service
  const communityRelayScore = hasAnyProfessionalProof
    ? Math.min(candidate.communityRelayScore ?? 0, settings.maxCommunityRelay ?? 10)
    : 0;
  
  // SI/ADS : 0 si pas d'attestation de service
  const siAdsScore = hasAnyProfessionalProof
    ? Math.min(candidate.siAdsScore ?? 0, settings.maxSiAds ?? 10)
    : 0;
  
  // Autres expériences terrain : 0 si pas de preuve documentaire
  const otherFieldExpScore = (hasAnyProfessionalProof || hasReferenceLetter || hasProjectReport)
    ? Math.min(candidate.otherFieldExpScore ?? 0, settings.maxOtherFieldExp ?? 5)
    : 0;
  
  const desirableScore = communityRelayScore + siAdsScore + otherFieldExpScore;

  // Total
  const totalScore = essentialScore + desirableScore;

  // Status with dynamic thresholds
  const tPrioritaire = settings.thresholdPrioritaire ?? 85;
  const tShortlist = settings.thresholdShortlist ?? 70;
  const tReserve = settings.thresholdReserve ?? 50;

  let status: string;
  if (exclusionOk === "KO") {
    status = "REJET";
  } else if (totalScore >= tPrioritaire) {
    status = "PRIORITAIRE";
  } else if (totalScore >= tShortlist) {
    status = "SHORTLIST";
  } else if (totalScore >= tReserve) {
    status = "RESERVE";
  } else {
    status = "REJET";
  }

  return {
    exclusionScore,
    exclusionOk,
    diplomaScore,
    campaignExpScore,
    digitalSkillsScore,
    zoneKnowledgeScore,
    languageScore,
    supervisionScore,
    communityRelayScore,
    siAdsScore,
    otherFieldExpScore,
    essentialScore,
    desirableScore,
    totalScore,
    status,
  };
}

/**
 * Recalculate all scores using active campaign settings
 */
export async function recalculateAllScoresWithSettings() {
  const db = await getDb();
  if (!db) return { updated: 0 };

  const settings = await getOrCreateActiveCampaignSettings();
  const allCandidates = await db.select().from(candidates);
  
  // Also validate zones against active campaign eligible zones
  let eligibleZones: string[] = [];
  try {
    eligibleZones = settings.eligibleZones ? JSON.parse(settings.eligibleZones) : VALID_ZONES_SANTE;
  } catch {
    eligibleZones = VALID_ZONES_SANTE;
  }

  let updated = 0;
  for (const candidate of allCandidates) {
    // Re-validate zone against current eligible zones
    const zoneValid = candidate.zoneSante 
      ? eligibleZones.some((z: string) => z.toLowerCase() === candidate.zoneSante!.trim().toLowerCase())
      : false;
    
    const updatedCandidate = {
      ...candidate,
      validZoneSante: zoneValid ? 1 : 0,
    };
    
    const scoring = computeScoringWithSettings(updatedCandidate, settings);
    // Update all score fields including individual scores (strict evidence-based)
    await db.update(candidates).set({
      diplomaScore: scoring.diplomaScore,
      campaignExpScore: scoring.campaignExpScore,
      digitalSkillsScore: scoring.digitalSkillsScore,
      zoneKnowledgeScore: scoring.zoneKnowledgeScore,
      languageScore: scoring.languageScore,
      supervisionScore: scoring.supervisionScore,
      communityRelayScore: scoring.communityRelayScore,
      siAdsScore: scoring.siAdsScore,
      otherFieldExpScore: scoring.otherFieldExpScore,
      exclusionScore: scoring.exclusionScore,
      exclusionOk: scoring.exclusionOk,
      essentialScore: scoring.essentialScore,
      desirableScore: scoring.desirableScore,
      totalScore: scoring.totalScore,
      status: scoring.status,
      validZoneSante: zoneValid ? 1 : 0,
    }).where(eq(candidates.id, candidate.id));
    updated++;
  }

  return { updated };
}

// ===== AUDIT QUERIES =====

/**
 * Get audit statistics for missing evidence and score adjustments
 */
export async function getAuditStats() {
  const db = await getDb();
  if (!db) return {
    totalCandidates: 0,
    completenessRate: 0,
    candidatesWithMissingEvidence: 0,
    totalScoreAdjustments: 0,
    avgScoreReduction: 0,
  };

  // Total candidates
  const totalResult = await db.select({ count: count() }).from(candidates);
  const totalCandidates = totalResult[0]?.count ?? 0;

  // Candidates with complete evidence (all proof flags true)
  const completeResult = await db.select({ count: count() })
    .from(candidates)
    .where(and(
      eq(candidates.hasDiplomaProof, true),
      eq(candidates.hasServiceAttestation, true),
      eq(candidates.hasMissionOrder, true),
      eq(candidates.hasWorkCertificate, true)
    ));
  const complete = completeResult[0]?.count ?? 0;
  const completenessRate = totalCandidates > 0 ? Math.round((complete / totalCandidates) * 100) : 0;

  // Candidates with missing evidence (at least one proof flag false)
  const missingResult = await db.select({ count: count() })
    .from(candidates)
    .where(or(
      eq(candidates.hasDiplomaProof, false),
      eq(candidates.hasServiceAttestation, false),
      eq(candidates.hasMissionOrder, false),
      eq(candidates.hasWorkCertificate, false)
    ));
  const candidatesWithMissingEvidence = missingResult[0]?.count ?? 0;

  // Total score adjustments (candidates with proofScore < totalScore)
  const adjustmentsResult = await db.select({ count: count() })
    .from(candidates)
    .where(sql`${candidates.proofScore} < ${candidates.totalScore}`);
  const totalScoreAdjustments = adjustmentsResult[0]?.count ?? 0;

  // Average score reduction
  const reductionResult = await db.select({
    avgReduction: sql<number>`COALESCE(AVG(${candidates.totalScore} - ${candidates.proofScore}), 0)`
  }).from(candidates).where(sql`${candidates.proofScore} < ${candidates.totalScore}`);
  const avgScoreReduction = Math.round(reductionResult[0]?.avgReduction ?? 0);

  return {
    totalCandidates,
    completenessRate,
    candidatesWithMissingEvidence,
    totalScoreAdjustments,
    avgScoreReduction,
  };
}

/**
 * Get list of candidates with missing evidence
 */
export async function getCandidatesWithMissingEvidence(filters?: {
  missingType?: "diploma" | "attestation" | "mission" | "certificate" | "any";
  zoneSante?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}) {
  const db = await getDb();
  if (!db) return { candidates: [], total: 0 };

  const conditions = [];

  // Filter by missing evidence type
  if (filters?.missingType === "diploma") {
    conditions.push(eq(candidates.hasDiplomaProof, false));
  } else if (filters?.missingType === "attestation") {
    conditions.push(eq(candidates.hasServiceAttestation, false));
  } else if (filters?.missingType === "mission") {
    conditions.push(eq(candidates.hasMissionOrder, false));
  } else if (filters?.missingType === "certificate") {
    conditions.push(eq(candidates.hasWorkCertificate, false));
  } else if (filters?.missingType === "any") {
    conditions.push(or(
      eq(candidates.hasDiplomaProof, false),
      eq(candidates.hasServiceAttestation, false),
      eq(candidates.hasMissionOrder, false),
      eq(candidates.hasWorkCertificate, false)
    ));
  }

  if (filters?.zoneSante && filters.zoneSante !== "ALL") {
    conditions.push(eq(candidates.zoneSante, filters.zoneSante));
  }

  if (filters?.status && filters.status !== "ALL") {
    conditions.push(eq(candidates.status, filters.status));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  // Count total
  const totalResult = await db.select({ count: count() }).from(candidates).where(whereClause);
  const total = totalResult[0]?.count ?? 0;

  // Fetch page
  const page = filters?.page ?? 1;
  const pageSize = filters?.pageSize ?? 50;
  const offset = (page - 1) * pageSize;

  const result = await db.select()
    .from(candidates)
    .where(whereClause)
    .orderBy(desc(candidates.totalScore))
    .limit(pageSize)
    .offset(offset);

  return { candidates: result, total };
}

/**
 * Get detailed audit information for a candidate (missing evidence + score adjustments)
 */
export async function getCandidateAuditDetails(candidateId: number) {
  const db = await getDb();
  if (!db) return null;

  const candidate = await db.select().from(candidates).where(eq(candidates.id, candidateId)).limit(1);
  if (candidate.length === 0) return null;

  const c = candidate[0];

  // Calculate missing evidence
  const missingEvidence = [];
  if (!c.hasDiplomaProof) missingEvidence.push("Copie de diplôme");
  if (!c.hasServiceAttestation) missingEvidence.push("Attestation de service");
  if (!c.hasMissionOrder) missingEvidence.push("Ordre de mission");
  if (!c.hasWorkCertificate) missingEvidence.push("Certificat de travail");

  // Parse verification report if available
  let verificationDetails = null;
  if (c.verificationReport) {
    try {
      verificationDetails = JSON.parse(c.verificationReport);
    } catch {
      verificationDetails = null;
    }
  }

  // Calculate score adjustment
  const scoreAdjustment = (c.totalScore ?? 0) - (c.proofScore ?? 0);

  return {
    candidateId: c.id,
    fullName: c.fullName,
    zoneSante: c.zoneSante,
    status: c.status,
    totalScore: c.totalScore,
    proofScore: c.proofScore,
    scoreAdjustment,
    missingEvidence,
    verificationDetails,
    hasDiplomaProof: c.hasDiplomaProof,
    hasServiceAttestation: c.hasServiceAttestation,
    hasMissionOrder: c.hasMissionOrder,
    hasWorkCertificate: c.hasWorkCertificate,
  };
}

/**
 * Get score adjustment details by criterion
 */
export async function getScoreAdjustmentsByCriterion(candidateId: number) {
  const db = await getDb();
  if (!db) return [];

  // Query scoring audit trail for this candidate
  const auditTrail = await db.select()
    .from(sql`scoring_audit_trail`)
    .where(sql`candidate_id = ${candidateId}`)
    .orderBy(sql`criterion ASC`);

  return auditTrail || [];
}
