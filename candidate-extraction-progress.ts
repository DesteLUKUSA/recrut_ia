/**
 * Candidate Extraction Progress - Persistent per-candidate tracking
 *
 * This module provides database-backed progress tracking for the extraction pipeline.
 * Progress survives page navigation, browser refreshes, and server restarts.
 *
 * Pipeline stages:
 *   NOT_STARTED → QUEUED → DOWNLOADING → CONVERTING → OCR_RUNNING →
 *   TEXT_EXTRACTED → LLM_EXTRACTION_RUNNING → SCORING_RUNNING → COMPLETED
 *
 * On failure at any stage: → FAILED (with error_message)
 */

import { eq, desc, and, sql, inArray } from "drizzle-orm";
import { getDb } from "./db";
import {
  candidateExtractionProgress,
  type CandidateExtractionProgress,
  type InsertCandidateExtractionProgress,
} from "../drizzle/schema";

// ===== TYPES =====

export type ExtractionStatus =
  | "NOT_STARTED"
  | "QUEUED"
  | "DOWNLOADING"
  | "CONVERTING"
  | "OCR_RUNNING"
  | "TEXT_EXTRACTED"
  | "LLM_EXTRACTION_RUNNING"
  | "SCORING_RUNNING"
  | "COMPLETED"
  | "FAILED";

export interface ProgressUpdate {
  extractionStatus: ExtractionStatus;
  extractionProgressPercent: number;
  extractionStep?: string;
  extractionMessage?: string;
  errorMessage?: string;
  resultCandidateId?: number;
  resultFullName?: string;
  resultTotalScore?: number;
  resultStatus?: string;
}

/** Stage definitions with percent and step label */
export const PIPELINE_STAGES: Record<ExtractionStatus, { percent: number; step: string; message: string }> = {
  NOT_STARTED: { percent: 0, step: "Non démarré", message: "En attente de traitement" },
  QUEUED: { percent: 5, step: "En file d'attente", message: "Extraction programmée" },
  DOWNLOADING: { percent: 10, step: "Téléchargement", message: "Téléchargement du fichier..." },
  CONVERTING: { percent: 20, step: "Conversion", message: "Conversion DOCX → PDF..." },
  OCR_RUNNING: { percent: 30, step: "OCR en cours", message: "Reconnaissance optique de caractères..." },
  TEXT_EXTRACTED: { percent: 40, step: "Texte extrait", message: "Texte extrait avec succès" },
  LLM_EXTRACTION_RUNNING: { percent: 55, step: "Extraction IA", message: "Analyse IA du CV en cours..." },
  SCORING_RUNNING: { percent: 80, step: "Scoring", message: "Calcul du score en cours..." },
  COMPLETED: { percent: 100, step: "Terminé", message: "Extraction et scoring terminés" },
  FAILED: { percent: -1, step: "Échec", message: "Erreur lors du traitement" },
};

// ===== DATABASE OPERATIONS =====

/**
 * Create a new extraction progress record for a file/candidate.
 * Returns the record ID.
 */
export async function createProgress(data: {
  candidateId?: number;
  sourceFileName?: string;
  sourceLinkUrl?: string;
  batchId?: string;
}): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const now = new Date();
  const result = await db.insert(candidateExtractionProgress).values({
    candidateId: data.candidateId ?? null,
    sourceFileName: data.sourceFileName ?? null,
    sourceLinkUrl: data.sourceLinkUrl ?? null,
    batchId: data.batchId ?? null,
    extractionStatus: "QUEUED",
    extractionProgressPercent: 5,
    extractionStep: PIPELINE_STAGES.QUEUED.step,
    extractionMessage: PIPELINE_STAGES.QUEUED.message,
    startedAt: now,
  });

  return (result as any)[0].insertId;
}

/**
 * Update the progress for a specific record.
 */
export async function updateProgress(
  progressId: number,
  status: ExtractionStatus,
  extra?: {
    message?: string;
    errorMessage?: string;
    resultCandidateId?: number;
    resultFullName?: string;
    resultTotalScore?: number;
    resultStatus?: string;
  }
): Promise<void> {
  const db = await getDb();
  if (!db) return;

  const stage = PIPELINE_STAGES[status];
  const updateData: Record<string, any> = {
    extractionStatus: status,
    extractionProgressPercent: status === "FAILED" ? undefined : stage.percent,
    extractionStep: stage.step,
    extractionMessage: extra?.message || stage.message,
  };

  if (status === "COMPLETED") {
    updateData.completedAt = new Date();
    updateData.extractionProgressPercent = 100;
  }

  if (status === "FAILED") {
    updateData.completedAt = new Date();
    if (extra?.errorMessage) {
      updateData.errorMessage = extra.errorMessage;
    }
  }

  if (extra?.resultCandidateId !== undefined) {
    updateData.resultCandidateId = extra.resultCandidateId;
  }
  if (extra?.resultFullName !== undefined) {
    updateData.resultFullName = extra.resultFullName;
  }
  if (extra?.resultTotalScore !== undefined) {
    updateData.resultTotalScore = extra.resultTotalScore;
  }
  if (extra?.resultStatus !== undefined) {
    updateData.resultStatus = extra.resultStatus;
  }

  // Remove undefined values
  for (const key of Object.keys(updateData)) {
    if (updateData[key] === undefined) {
      delete updateData[key];
    }
  }

  await db
    .update(candidateExtractionProgress)
    .set(updateData)
    .where(eq(candidateExtractionProgress.id, progressId));
}

/**
 * Link a progress record to a candidate after candidate creation.
 */
export async function linkProgressToCandidate(
  progressId: number,
  candidateId: number
): Promise<void> {
  const db = await getDb();
  if (!db) return;

  await db
    .update(candidateExtractionProgress)
    .set({ candidateId })
    .where(eq(candidateExtractionProgress.id, progressId));
}

/**
 * Get a single progress record by ID.
 */
export async function getProgressById(
  progressId: number
): Promise<CandidateExtractionProgress | null> {
  const db = await getDb();
  if (!db) return null;

  const rows = await db
    .select()
    .from(candidateExtractionProgress)
    .where(eq(candidateExtractionProgress.id, progressId))
    .limit(1);

  return rows[0] ?? null;
}

/**
 * Get progress for a specific candidate.
 */
export async function getProgressByCandidate(
  candidateId: number
): Promise<CandidateExtractionProgress | null> {
  const db = await getDb();
  if (!db) return null;

  const rows = await db
    .select()
    .from(candidateExtractionProgress)
    .where(eq(candidateExtractionProgress.candidateId, candidateId))
    .orderBy(desc(candidateExtractionProgress.createdAt))
    .limit(1);

  return rows[0] ?? null;
}

/**
 * List all extraction progress records with pagination and filtering.
 * Supports filtering by status and batchId.
 */
export async function listProgress(options?: {
  page?: number;
  pageSize?: number;
  status?: ExtractionStatus;
  batchId?: string;
  search?: string;
}): Promise<{
  items: CandidateExtractionProgress[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}> {
  const db = await getDb();
  if (!db) return { items: [], total: 0, page: 1, pageSize: 20, totalPages: 0 };

  const page = Math.max(1, options?.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, options?.pageSize ?? 20));
  const offset = (page - 1) * pageSize;

  // Build conditions
  const conditions: any[] = [];
  if (options?.status) {
    conditions.push(eq(candidateExtractionProgress.extractionStatus, options.status));
  }
  if (options?.batchId) {
    conditions.push(eq(candidateExtractionProgress.batchId, options.batchId));
  }
  if (options?.search) {
    conditions.push(
      sql`(${candidateExtractionProgress.sourceFileName} LIKE ${'%' + options.search + '%'} OR ${candidateExtractionProgress.resultFullName} LIKE ${'%' + options.search + '%'})`
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  // Count total
  const countResult = await db
    .select({ count: sql<number>`count(*)` })
    .from(candidateExtractionProgress)
    .where(whereClause);
  const total = Number(countResult[0]?.count ?? 0);

  // Fetch page
  let query = db
    .select()
    .from(candidateExtractionProgress)
    .orderBy(desc(candidateExtractionProgress.createdAt))
    .limit(pageSize)
    .offset(offset);

  if (whereClause) {
    query = query.where(whereClause) as any;
  }

  const items = await query;

  return {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  };
}

/**
 * Get all progress records for a batch.
 */
export async function getProgressByBatch(
  batchId: string
): Promise<CandidateExtractionProgress[]> {
  const db = await getDb();
  if (!db) return [];

  return db
    .select()
    .from(candidateExtractionProgress)
    .where(eq(candidateExtractionProgress.batchId, batchId))
    .orderBy(desc(candidateExtractionProgress.createdAt));
}

/**
 * Reset a failed progress record for retry.
 */
export async function resetProgressForRetry(progressId: number): Promise<void> {
  const db = await getDb();
  if (!db) return;

  await db
    .update(candidateExtractionProgress)
    .set({
      extractionStatus: "QUEUED",
      extractionProgressPercent: 5,
      extractionStep: PIPELINE_STAGES.QUEUED.step,
      extractionMessage: "Relance de l'extraction...",
      errorMessage: null,
      resultCandidateId: null,
      resultFullName: null,
      resultTotalScore: null,
      resultStatus: null,
      startedAt: new Date(),
      completedAt: null,
    })
    .where(eq(candidateExtractionProgress.id, progressId));
}

/**
 * Get summary statistics for extraction progress.
 */
export async function getProgressStats(): Promise<{
  total: number;
  completed: number;
  failed: number;
  inProgress: number;
  queued: number;
  notStarted: number;
}> {
  const db = await getDb();
  if (!db) return { total: 0, completed: 0, failed: 0, inProgress: 0, queued: 0, notStarted: 0 };

  const rows = await db
    .select({
      status: candidateExtractionProgress.extractionStatus,
      count: sql<number>`count(*)`,
    })
    .from(candidateExtractionProgress)
    .groupBy(candidateExtractionProgress.extractionStatus);

  const stats = {
    total: 0,
    completed: 0,
    failed: 0,
    inProgress: 0,
    queued: 0,
    notStarted: 0,
  };

  for (const row of rows) {
    const count = Number(row.count);
    stats.total += count;
    switch (row.status) {
      case "COMPLETED":
        stats.completed += count;
        break;
      case "FAILED":
        stats.failed += count;
        break;
      case "NOT_STARTED":
        stats.notStarted += count;
        break;
      case "QUEUED":
        stats.queued += count;
        break;
      default:
        stats.inProgress += count;
        break;
    }
  }

  return stats;
}

/**
 * Delete old completed/failed records older than N days.
 */
export async function cleanupOldProgress(daysOld: number = 30): Promise<number> {
  const db = await getDb();
  if (!db) return 0;

  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - daysOld);

  const result = await db
    .delete(candidateExtractionProgress)
    .where(
      and(
        inArray(candidateExtractionProgress.extractionStatus, ["COMPLETED", "FAILED"]),
        sql`${candidateExtractionProgress.createdAt} < ${cutoff}`
      )
    );

  return (result as any)[0]?.affectedRows ?? 0;
}
