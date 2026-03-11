/**
 * Extraction Progress Manager
 * 
 * Manages real-time progress tracking for file extraction operations.
 * Uses an in-memory Map to store progress state per extraction job.
 * Supports Server-Sent Events (SSE) for streaming progress to the frontend.
 */

import type { Response } from "express";

// ===== TYPES =====

export interface FileProgress {
  fileName: string;
  status: "pending" | "downloading" | "converting" | "uploading" | "analyzing" | "done" | "error";
  error?: string;
  convertedFromDocx?: boolean;
}

export interface ExtractionProgress {
  extractionId: string;
  status: "initializing" | "listing_files" | "processing" | "completed" | "error";
  totalFiles: number;
  processedFiles: number;
  successCount: number;
  errorCount: number;
  docxConvertedCount: number;
  currentFile: string | null;
  currentFileIndex: number;
  files: FileProgress[];
  startedAt: number;
  updatedAt: number;
  completedAt?: number;
  errorMessage?: string;
}

// ===== IN-MEMORY STORE =====

const progressStore = new Map<string, ExtractionProgress>();
const sseClients = new Map<string, Set<Response>>();

// Auto-cleanup old entries after 30 minutes
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_AGE_MS = 30 * 60 * 1000; // 30 minutes

setInterval(() => {
  const now = Date.now();
  const entries = Array.from(progressStore.entries());
  for (const [id, progress] of entries) {
    if (now - progress.updatedAt > MAX_AGE_MS) {
      progressStore.delete(id);
      sseClients.delete(id);
    }
  }
}, CLEANUP_INTERVAL_MS);

// ===== PROGRESS MANAGEMENT =====

/**
 * Create a new extraction progress tracker.
 */
export function createExtractionProgress(extractionId: string): ExtractionProgress {
  const progress: ExtractionProgress = {
    extractionId,
    status: "initializing",
    totalFiles: 0,
    processedFiles: 0,
    successCount: 0,
    errorCount: 0,
    docxConvertedCount: 0,
    currentFile: null,
    currentFileIndex: 0,
    files: [],
    startedAt: Date.now(),
    updatedAt: Date.now(),
  };
  progressStore.set(extractionId, progress);
  return progress;
}

/**
 * Get the current progress for an extraction job.
 */
export function getExtractionProgress(extractionId: string): ExtractionProgress | undefined {
  return progressStore.get(extractionId);
}

/**
 * Update the progress and notify all SSE clients.
 */
function updateAndNotify(extractionId: string, updates: Partial<ExtractionProgress>): void {
  const progress = progressStore.get(extractionId);
  if (!progress) return;

  Object.assign(progress, updates, { updatedAt: Date.now() });
  notifyClients(extractionId, progress);
}

/**
 * Set the total number of files to process (after listing).
 */
export function setTotalFiles(extractionId: string, totalFiles: number, fileNames: string[]): void {
  const progress = progressStore.get(extractionId);
  if (!progress) return;

  progress.totalFiles = totalFiles;
  progress.status = "processing";
  progress.files = fileNames.map((name) => ({
    fileName: name,
    status: "pending" as const,
  }));
  progress.updatedAt = Date.now();
  notifyClients(extractionId, progress);
}

/**
 * Update progress for a specific file starting processing.
 */
export function startFileProcessing(
  extractionId: string,
  fileIndex: number,
  fileName: string,
  status: FileProgress["status"] = "downloading"
): void {
  const progress = progressStore.get(extractionId);
  if (!progress) return;

  progress.currentFile = fileName;
  progress.currentFileIndex = fileIndex;
  if (progress.files[fileIndex]) {
    progress.files[fileIndex].status = status;
  }
  progress.updatedAt = Date.now();
  notifyClients(extractionId, progress);
}

/**
 * Update the status of a specific file.
 */
export function updateFileStatus(
  extractionId: string,
  fileIndex: number,
  status: FileProgress["status"],
  extra?: { error?: string; convertedFromDocx?: boolean }
): void {
  const progress = progressStore.get(extractionId);
  if (!progress) return;

  if (progress.files[fileIndex]) {
    progress.files[fileIndex].status = status;
    if (extra?.error) progress.files[fileIndex].error = extra.error;
    if (extra?.convertedFromDocx) progress.files[fileIndex].convertedFromDocx = true;
  }

  if (status === "done") {
    progress.processedFiles++;
    progress.successCount++;
    if (extra?.convertedFromDocx) progress.docxConvertedCount++;
  } else if (status === "error") {
    progress.processedFiles++;
    progress.errorCount++;
  }

  // Check if all files are processed
  if (progress.processedFiles >= progress.totalFiles && progress.totalFiles > 0) {
    progress.status = "completed";
    progress.currentFile = null;
    progress.completedAt = Date.now();
  }

  progress.updatedAt = Date.now();
  notifyClients(extractionId, progress);
}

/**
 * Mark the extraction as listing files (initial phase).
 */
export function setListingFiles(extractionId: string): void {
  updateAndNotify(extractionId, { status: "listing_files", currentFile: "Listing des fichiers..." });
}

/**
 * Mark the extraction as errored.
 */
export function setExtractionError(extractionId: string, errorMessage: string): void {
  updateAndNotify(extractionId, { status: "error", errorMessage, completedAt: Date.now() });
}

/**
 * Mark the extraction as completed.
 */
export function setExtractionCompleted(extractionId: string): void {
  const progress = progressStore.get(extractionId);
  if (!progress) return;

  progress.status = "completed";
  progress.currentFile = null;
  progress.completedAt = Date.now();
  progress.updatedAt = Date.now();
  notifyClients(extractionId, progress);
}

// ===== SSE CLIENT MANAGEMENT =====

/**
 * Register an SSE client for a specific extraction job.
 */
export function addSSEClient(extractionId: string, res: Response): void {
  if (!sseClients.has(extractionId)) {
    sseClients.set(extractionId, new Set());
  }
  sseClients.get(extractionId)!.add(res);

  // Send current state immediately
  const progress = progressStore.get(extractionId);
  if (progress) {
    sendSSEEvent(res, "progress", progress);
  }

  // Remove client on disconnect
  res.on("close", () => {
    const clients = sseClients.get(extractionId);
    if (clients) {
      clients.delete(res);
      if (clients.size === 0) {
        sseClients.delete(extractionId);
      }
    }
  });
}

/**
 * Send an SSE event to a single client.
 */
function sendSSEEvent(res: Response, event: string, data: any): void {
  try {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  } catch {
    // Client disconnected, ignore
  }
}

/**
 * Notify all SSE clients for a specific extraction job.
 */
function notifyClients(extractionId: string, data: ExtractionProgress): void {
  const clients = sseClients.get(extractionId);
  if (!clients || clients.size === 0) return;

  const clientArray = Array.from(clients);
  for (const client of clientArray) {
    sendSSEEvent(client, "progress", data);
  }
}

// ===== UTILITY =====

/**
 * Generate a unique extraction ID.
 */
export function generateExtractionId(): string {
  return `ext-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Get elapsed time in seconds for an extraction.
 */
export function getElapsedSeconds(progress: ExtractionProgress): number {
  const endTime = progress.completedAt || Date.now();
  return Math.round((endTime - progress.startedAt) / 1000);
}

/**
 * Estimate remaining time in seconds.
 */
export function estimateRemainingSeconds(progress: ExtractionProgress): number | null {
  if (progress.processedFiles === 0 || progress.status === "completed") return null;
  
  const elapsed = Date.now() - progress.startedAt;
  const avgTimePerFile = elapsed / progress.processedFiles;
  const remainingFiles = progress.totalFiles - progress.processedFiles;
  return Math.round((avgTimePerFile * remainingFiles) / 1000);
}
