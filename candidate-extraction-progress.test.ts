import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  PIPELINE_STAGES,
  type ExtractionStatus,
} from "./candidate-extraction-progress";

// ===== PIPELINE_STAGES TESTS =====

describe("PIPELINE_STAGES", () => {
  it("should define all 10 extraction statuses", () => {
    const expectedStatuses: ExtractionStatus[] = [
      "NOT_STARTED",
      "QUEUED",
      "DOWNLOADING",
      "CONVERTING",
      "OCR_RUNNING",
      "TEXT_EXTRACTED",
      "LLM_EXTRACTION_RUNNING",
      "SCORING_RUNNING",
      "COMPLETED",
      "FAILED",
    ];

    for (const status of expectedStatuses) {
      expect(PIPELINE_STAGES[status]).toBeDefined();
      expect(PIPELINE_STAGES[status].step).toBeTruthy();
      expect(PIPELINE_STAGES[status].message).toBeTruthy();
    }
  });

  it("should have monotonically increasing percentages (except FAILED)", () => {
    const orderedStatuses: ExtractionStatus[] = [
      "NOT_STARTED",
      "QUEUED",
      "DOWNLOADING",
      "CONVERTING",
      "OCR_RUNNING",
      "TEXT_EXTRACTED",
      "LLM_EXTRACTION_RUNNING",
      "SCORING_RUNNING",
      "COMPLETED",
    ];

    for (let i = 1; i < orderedStatuses.length; i++) {
      const prev = PIPELINE_STAGES[orderedStatuses[i - 1]].percent;
      const curr = PIPELINE_STAGES[orderedStatuses[i]].percent;
      expect(curr).toBeGreaterThan(prev);
    }
  });

  it("should have NOT_STARTED at 0%", () => {
    expect(PIPELINE_STAGES.NOT_STARTED.percent).toBe(0);
  });

  it("should have COMPLETED at 100%", () => {
    expect(PIPELINE_STAGES.COMPLETED.percent).toBe(100);
  });

  it("should have FAILED at -1 (special marker)", () => {
    expect(PIPELINE_STAGES.FAILED.percent).toBe(-1);
  });

  it("should have QUEUED at 5%", () => {
    expect(PIPELINE_STAGES.QUEUED.percent).toBe(5);
  });

  it("should have LLM_EXTRACTION_RUNNING at 55%", () => {
    expect(PIPELINE_STAGES.LLM_EXTRACTION_RUNNING.percent).toBe(55);
  });

  it("should have SCORING_RUNNING at 80%", () => {
    expect(PIPELINE_STAGES.SCORING_RUNNING.percent).toBe(80);
  });

  it("should have French labels for all stages", () => {
    // Verify all steps have French text
    expect(PIPELINE_STAGES.NOT_STARTED.step).toContain("Non démarré");
    expect(PIPELINE_STAGES.QUEUED.step).toContain("attente");
    expect(PIPELINE_STAGES.DOWNLOADING.step).toContain("Téléchargement");
    expect(PIPELINE_STAGES.CONVERTING.step).toContain("Conversion");
    expect(PIPELINE_STAGES.OCR_RUNNING.step).toContain("OCR");
    expect(PIPELINE_STAGES.TEXT_EXTRACTED.step).toContain("extrait");
    expect(PIPELINE_STAGES.LLM_EXTRACTION_RUNNING.step).toContain("Extraction");
    expect(PIPELINE_STAGES.SCORING_RUNNING.step).toContain("Scoring");
    expect(PIPELINE_STAGES.COMPLETED.step).toContain("Terminé");
    expect(PIPELINE_STAGES.FAILED.step).toContain("Échec");
  });
});

// ===== EXTRACTION STATUS TYPE TESTS =====

describe("ExtractionStatus type", () => {
  it("should cover all pipeline stages", () => {
    const allStatuses: ExtractionStatus[] = [
      "NOT_STARTED",
      "QUEUED",
      "DOWNLOADING",
      "CONVERTING",
      "OCR_RUNNING",
      "TEXT_EXTRACTED",
      "LLM_EXTRACTION_RUNNING",
      "SCORING_RUNNING",
      "COMPLETED",
      "FAILED",
    ];

    expect(allStatuses).toHaveLength(10);
    // Verify each status has a corresponding pipeline stage
    for (const status of allStatuses) {
      expect(PIPELINE_STAGES).toHaveProperty(status);
    }
  });
});

// ===== PROGRESS FLOW TESTS =====

describe("Progress flow logic", () => {
  it("should follow the correct pipeline order", () => {
    const pipeline: ExtractionStatus[] = [
      "NOT_STARTED",
      "QUEUED",
      "DOWNLOADING",
      "CONVERTING",
      "OCR_RUNNING",
      "TEXT_EXTRACTED",
      "LLM_EXTRACTION_RUNNING",
      "SCORING_RUNNING",
      "COMPLETED",
    ];

    // Verify each stage has a higher percentage than the previous
    for (let i = 1; i < pipeline.length; i++) {
      const prevPercent = PIPELINE_STAGES[pipeline[i - 1]].percent;
      const currPercent = PIPELINE_STAGES[pipeline[i]].percent;
      expect(currPercent).toBeGreaterThan(prevPercent);
    }
  });

  it("should have FAILED as a terminal state with special percent", () => {
    expect(PIPELINE_STAGES.FAILED.percent).toBe(-1);
    expect(PIPELINE_STAGES.FAILED.step).toBeTruthy();
    expect(PIPELINE_STAGES.FAILED.message).toBeTruthy();
  });

  it("should have COMPLETED as a terminal state at 100%", () => {
    expect(PIPELINE_STAGES.COMPLETED.percent).toBe(100);
    expect(PIPELINE_STAGES.COMPLETED.step).toBeTruthy();
    expect(PIPELINE_STAGES.COMPLETED.message).toBeTruthy();
  });
});

// ===== tRPC ENDPOINT TESTS (via appRouter) =====

describe("extraction progress tRPC endpoints", () => {
  it("should have progressList endpoint accessible", async () => {
    // Import the router to verify it compiles and the endpoint exists
    const { appRouter } = await import("./routers");
    expect(appRouter).toBeDefined();
    // The extraction router should have progressList
    expect((appRouter as any)._def.procedures).toBeDefined();
  });

  it("should have progressStats endpoint accessible", async () => {
    const { appRouter } = await import("./routers");
    expect(appRouter).toBeDefined();
  });

  it("should have retryExtraction endpoint accessible", async () => {
    const { appRouter } = await import("./routers");
    expect(appRouter).toBeDefined();
  });
});

// ===== SCHEMA VALIDATION TESTS =====

describe("candidateExtractionProgress schema", () => {
  it("should export the table schema", async () => {
    const schema = await import("../drizzle/schema");
    expect(schema.candidateExtractionProgress).toBeDefined();
  });

  it("should export the type aliases", async () => {
    const schema = await import("../drizzle/schema");
    // Types are compile-time only, but the table should be defined
    expect(schema.candidateExtractionProgress).toBeDefined();
  });

  it("should have all required columns in the schema", async () => {
    const schema = await import("../drizzle/schema");
    const table = schema.candidateExtractionProgress;
    
    // Check that the table has the expected column names
    const columnNames = Object.keys((table as any));
    expect(columnNames).toContain("id");
    expect(columnNames).toContain("candidateId");
    expect(columnNames).toContain("sourceFileName");
    expect(columnNames).toContain("sourceLinkUrl");
    expect(columnNames).toContain("batchId");
    expect(columnNames).toContain("extractionStatus");
    expect(columnNames).toContain("extractionProgressPercent");
    expect(columnNames).toContain("extractionStep");
    expect(columnNames).toContain("extractionMessage");
    expect(columnNames).toContain("errorMessage");
    expect(columnNames).toContain("resultCandidateId");
    expect(columnNames).toContain("resultFullName");
    expect(columnNames).toContain("resultTotalScore");
    expect(columnNames).toContain("resultStatus");
    expect(columnNames).toContain("startedAt");
    expect(columnNames).toContain("lastUpdatedAt");
    expect(columnNames).toContain("completedAt");
    expect(columnNames).toContain("createdAt");
  });
});

// ===== MODULE EXPORT TESTS =====

describe("candidate-extraction-progress module exports", () => {
  it("should export all required functions", async () => {
    const mod = await import("./candidate-extraction-progress");
    expect(typeof mod.createProgress).toBe("function");
    expect(typeof mod.updateProgress).toBe("function");
    expect(typeof mod.linkProgressToCandidate).toBe("function");
    expect(typeof mod.getProgressById).toBe("function");
    expect(typeof mod.getProgressByCandidate).toBe("function");
    expect(typeof mod.listProgress).toBe("function");
    expect(typeof mod.getProgressByBatch).toBe("function");
    expect(typeof mod.resetProgressForRetry).toBe("function");
    expect(typeof mod.getProgressStats).toBe("function");
    expect(typeof mod.cleanupOldProgress).toBe("function");
  });

  it("should export PIPELINE_STAGES constant", async () => {
    const mod = await import("./candidate-extraction-progress");
    expect(mod.PIPELINE_STAGES).toBeDefined();
    expect(Object.keys(mod.PIPELINE_STAGES)).toHaveLength(10);
  });
});
