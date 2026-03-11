import { describe, it, expect, beforeEach } from "vitest";
import {
  createExtractionProgress,
  getExtractionProgress,
  setTotalFiles,
  startFileProcessing,
  updateFileStatus,
  setListingFiles,
  setExtractionError,
  setExtractionCompleted,
  generateExtractionId,
  getElapsedSeconds,
  estimateRemainingSeconds,
  type ExtractionProgress,
  type FileProgress,
} from "./extraction-progress";

describe("extraction-progress", () => {
  describe("createExtractionProgress", () => {
    it("should create a new extraction with initial state", () => {
      const id = `create-${Date.now()}`;
      const progress = createExtractionProgress(id);

      expect(progress).toBeDefined();
      expect(progress.extractionId).toBe(id);
      expect(progress.totalFiles).toBe(0);
      expect(progress.processedFiles).toBe(0);
      expect(progress.successCount).toBe(0);
      expect(progress.errorCount).toBe(0);
      expect(progress.docxConvertedCount).toBe(0);
      expect(progress.status).toBe("initializing");
      expect(progress.currentFile).toBeNull();
      expect(progress.currentFileIndex).toBe(0);
      expect(progress.files).toEqual([]);
      expect(progress.startedAt).toBeGreaterThan(0);
      expect(progress.updatedAt).toBeGreaterThan(0);
    });

    it("should overwrite existing extraction with same id", () => {
      const id = `overwrite-${Date.now()}`;
      createExtractionProgress(id);
      setTotalFiles(id, 5, ["a.pdf", "b.pdf", "c.pdf", "d.pdf", "e.pdf"]);

      const newProgress = createExtractionProgress(id);
      expect(newProgress.totalFiles).toBe(0);
      expect(newProgress.processedFiles).toBe(0);
      expect(newProgress.status).toBe("initializing");
    });
  });

  describe("getExtractionProgress", () => {
    it("should return undefined for non-existent extraction", () => {
      const progress = getExtractionProgress("does-not-exist-" + Date.now());
      expect(progress).toBeUndefined();
    });

    it("should return the current state of an extraction", () => {
      const id = `get-${Date.now()}`;
      createExtractionProgress(id);
      setTotalFiles(id, 15, Array.from({ length: 15 }, (_, i) => `file${i}.pdf`));

      const progress = getExtractionProgress(id);
      expect(progress).toBeDefined();
      expect(progress!.totalFiles).toBe(15);
      expect(progress!.status).toBe("processing");
      expect(progress!.files).toHaveLength(15);
    });
  });

  describe("setTotalFiles", () => {
    it("should set total files and create file entries", () => {
      const id = `total-${Date.now()}`;
      createExtractionProgress(id);

      const fileNames = ["cv1.pdf", "cv2.docx", "cv3.pdf"];
      setTotalFiles(id, 3, fileNames);

      const progress = getExtractionProgress(id);
      expect(progress!.totalFiles).toBe(3);
      expect(progress!.status).toBe("processing");
      expect(progress!.files).toHaveLength(3);
      expect(progress!.files[0].fileName).toBe("cv1.pdf");
      expect(progress!.files[0].status).toBe("pending");
      expect(progress!.files[1].fileName).toBe("cv2.docx");
      expect(progress!.files[2].fileName).toBe("cv3.pdf");
    });

    it("should handle non-existent extraction gracefully", () => {
      expect(() => {
        setTotalFiles("non-existent-" + Date.now(), 5, ["a.pdf"]);
      }).not.toThrow();
    });
  });

  describe("startFileProcessing", () => {
    it("should update current file and file status", () => {
      const id = `start-${Date.now()}`;
      createExtractionProgress(id);
      setTotalFiles(id, 3, ["cv1.pdf", "cv2.pdf", "cv3.pdf"]);

      startFileProcessing(id, 0, "cv1.pdf");

      const progress = getExtractionProgress(id);
      expect(progress!.currentFile).toBe("cv1.pdf");
      expect(progress!.currentFileIndex).toBe(0);
      expect(progress!.files[0].status).toBe("downloading");
    });

    it("should accept a custom initial status", () => {
      const id = `start-custom-${Date.now()}`;
      createExtractionProgress(id);
      setTotalFiles(id, 2, ["cv1.pdf", "cv2.docx"]);

      startFileProcessing(id, 1, "cv2.docx", "converting");

      const progress = getExtractionProgress(id);
      expect(progress!.files[1].status).toBe("converting");
    });

    it("should handle non-existent extraction gracefully", () => {
      expect(() => {
        startFileProcessing("non-existent-" + Date.now(), 0, "test.pdf");
      }).not.toThrow();
    });
  });

  describe("updateFileStatus", () => {
    it("should mark a file as done and increment success count", () => {
      const id = `done-${Date.now()}`;
      createExtractionProgress(id);
      setTotalFiles(id, 3, ["cv1.pdf", "cv2.pdf", "cv3.pdf"]);

      updateFileStatus(id, 0, "done");

      const progress = getExtractionProgress(id);
      expect(progress!.files[0].status).toBe("done");
      expect(progress!.processedFiles).toBe(1);
      expect(progress!.successCount).toBe(1);
      expect(progress!.errorCount).toBe(0);
    });

    it("should mark a file as error and increment error count", () => {
      const id = `error-${Date.now()}`;
      createExtractionProgress(id);
      setTotalFiles(id, 3, ["cv1.pdf", "cv2.pdf", "cv3.pdf"]);

      updateFileStatus(id, 1, "error", { error: "LLM failed" });

      const progress = getExtractionProgress(id);
      expect(progress!.files[1].status).toBe("error");
      expect(progress!.files[1].error).toBe("LLM failed");
      expect(progress!.processedFiles).toBe(1);
      expect(progress!.errorCount).toBe(1);
      expect(progress!.successCount).toBe(0);
    });

    it("should track DOCX conversions", () => {
      const id = `docx-${Date.now()}`;
      createExtractionProgress(id);
      setTotalFiles(id, 2, ["cv1.docx", "cv2.pdf"]);

      updateFileStatus(id, 0, "done", { convertedFromDocx: true });

      const progress = getExtractionProgress(id);
      expect(progress!.docxConvertedCount).toBe(1);
      expect(progress!.files[0].convertedFromDocx).toBe(true);
    });

    it("should auto-complete extraction when all files are processed", () => {
      const id = `auto-complete-${Date.now()}`;
      createExtractionProgress(id);
      setTotalFiles(id, 2, ["cv1.pdf", "cv2.pdf"]);

      updateFileStatus(id, 0, "done");
      updateFileStatus(id, 1, "done");

      const progress = getExtractionProgress(id);
      expect(progress!.status).toBe("completed");
      expect(progress!.currentFile).toBeNull();
      expect(progress!.completedAt).toBeGreaterThan(0);
    });

    it("should auto-complete even with mixed success and error", () => {
      const id = `mixed-${Date.now()}`;
      createExtractionProgress(id);
      setTotalFiles(id, 3, ["cv1.pdf", "cv2.pdf", "cv3.pdf"]);

      updateFileStatus(id, 0, "done");
      updateFileStatus(id, 1, "error", { error: "Failed" });
      updateFileStatus(id, 2, "done");

      const progress = getExtractionProgress(id);
      expect(progress!.status).toBe("completed");
      expect(progress!.successCount).toBe(2);
      expect(progress!.errorCount).toBe(1);
      expect(progress!.processedFiles).toBe(3);
    });

    it("should handle non-existent extraction gracefully", () => {
      expect(() => {
        updateFileStatus("non-existent-" + Date.now(), 0, "done");
      }).not.toThrow();
    });
  });

  describe("setListingFiles", () => {
    it("should set status to listing_files", () => {
      const id = `listing-${Date.now()}`;
      createExtractionProgress(id);

      setListingFiles(id);

      const progress = getExtractionProgress(id);
      expect(progress!.status).toBe("listing_files");
      expect(progress!.currentFile).toBe("Listing des fichiers...");
    });
  });

  describe("setExtractionError", () => {
    it("should set status to error with message", () => {
      const id = `err-${Date.now()}`;
      createExtractionProgress(id);

      setExtractionError(id, "Network timeout");

      const progress = getExtractionProgress(id);
      expect(progress!.status).toBe("error");
      expect(progress!.errorMessage).toBe("Network timeout");
      expect(progress!.completedAt).toBeGreaterThan(0);
    });
  });

  describe("setExtractionCompleted", () => {
    it("should set status to completed", () => {
      const id = `complete-${Date.now()}`;
      createExtractionProgress(id);
      setTotalFiles(id, 2, ["cv1.pdf", "cv2.pdf"]);

      setExtractionCompleted(id);

      const progress = getExtractionProgress(id);
      expect(progress!.status).toBe("completed");
      expect(progress!.currentFile).toBeNull();
      expect(progress!.completedAt).toBeGreaterThan(0);
    });

    it("should handle non-existent extraction gracefully", () => {
      expect(() => {
        setExtractionCompleted("non-existent-" + Date.now());
      }).not.toThrow();
    });
  });

  describe("generateExtractionId", () => {
    it("should generate a unique ID with ext- prefix", () => {
      const id = generateExtractionId();
      expect(id).toMatch(/^ext-\d+-[a-z0-9]+$/);
    });

    it("should generate different IDs on successive calls", () => {
      const id1 = generateExtractionId();
      const id2 = generateExtractionId();
      expect(id1).not.toBe(id2);
    });
  });

  describe("getElapsedSeconds", () => {
    it("should return elapsed seconds for an in-progress extraction", () => {
      const progress: ExtractionProgress = {
        extractionId: "test",
        status: "processing",
        totalFiles: 10,
        processedFiles: 5,
        successCount: 5,
        errorCount: 0,
        docxConvertedCount: 0,
        currentFile: "cv5.pdf",
        currentFileIndex: 4,
        files: [],
        startedAt: Date.now() - 60000, // 60 seconds ago
        updatedAt: Date.now(),
      };

      const elapsed = getElapsedSeconds(progress);
      expect(elapsed).toBeGreaterThanOrEqual(59);
      expect(elapsed).toBeLessThanOrEqual(61);
    });

    it("should use completedAt if available", () => {
      const progress: ExtractionProgress = {
        extractionId: "test",
        status: "completed",
        totalFiles: 10,
        processedFiles: 10,
        successCount: 10,
        errorCount: 0,
        docxConvertedCount: 0,
        currentFile: null,
        currentFileIndex: 9,
        files: [],
        startedAt: Date.now() - 120000,
        updatedAt: Date.now(),
        completedAt: Date.now() - 60000, // completed 60 seconds ago
      };

      const elapsed = getElapsedSeconds(progress);
      expect(elapsed).toBeGreaterThanOrEqual(59);
      expect(elapsed).toBeLessThanOrEqual(61);
    });
  });

  describe("estimateRemainingSeconds", () => {
    it("should return null when no files have been processed", () => {
      const progress: ExtractionProgress = {
        extractionId: "test",
        status: "processing",
        totalFiles: 10,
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

      expect(estimateRemainingSeconds(progress)).toBeNull();
    });

    it("should return null when extraction is completed", () => {
      const progress: ExtractionProgress = {
        extractionId: "test",
        status: "completed",
        totalFiles: 10,
        processedFiles: 10,
        successCount: 10,
        errorCount: 0,
        docxConvertedCount: 0,
        currentFile: null,
        currentFileIndex: 9,
        files: [],
        startedAt: Date.now() - 60000,
        updatedAt: Date.now(),
        completedAt: Date.now(),
      };

      expect(estimateRemainingSeconds(progress)).toBeNull();
    });

    it("should estimate remaining time based on average processing speed", () => {
      const progress: ExtractionProgress = {
        extractionId: "test",
        status: "processing",
        totalFiles: 10,
        processedFiles: 5,
        successCount: 5,
        errorCount: 0,
        docxConvertedCount: 0,
        currentFile: "cv6.pdf",
        currentFileIndex: 5,
        files: [],
        startedAt: Date.now() - 100000, // 100 seconds for 5 files = 20s/file
        updatedAt: Date.now(),
      };

      const remaining = estimateRemainingSeconds(progress);
      // 5 remaining files * 20s/file = ~100 seconds
      expect(remaining).not.toBeNull();
      expect(remaining!).toBeGreaterThanOrEqual(95);
      expect(remaining!).toBeLessThanOrEqual(105);
    });
  });

  describe("full extraction workflow", () => {
    it("should track a complete extraction from start to finish", () => {
      const id = `workflow-${Date.now()}`;

      // Step 1: Create
      const progress = createExtractionProgress(id);
      expect(progress.status).toBe("initializing");

      // Step 2: Listing files
      setListingFiles(id);
      expect(getExtractionProgress(id)!.status).toBe("listing_files");

      // Step 3: Set total files
      setTotalFiles(id, 3, ["cv1.pdf", "cv2.docx", "cv3.pdf"]);
      const afterTotal = getExtractionProgress(id)!;
      expect(afterTotal.status).toBe("processing");
      expect(afterTotal.totalFiles).toBe(3);
      expect(afterTotal.files).toHaveLength(3);

      // Step 4: Process file 1 (PDF - success)
      startFileProcessing(id, 0, "cv1.pdf");
      expect(getExtractionProgress(id)!.currentFile).toBe("cv1.pdf");
      updateFileStatus(id, 0, "done");
      expect(getExtractionProgress(id)!.successCount).toBe(1);

      // Step 5: Process file 2 (DOCX - converted then success)
      startFileProcessing(id, 1, "cv2.docx");
      updateFileStatus(id, 1, "done", { convertedFromDocx: true });
      const afterDocx = getExtractionProgress(id)!;
      expect(afterDocx.successCount).toBe(2);
      expect(afterDocx.docxConvertedCount).toBe(1);

      // Step 6: Process file 3 (PDF - error)
      startFileProcessing(id, 2, "cv3.pdf");
      updateFileStatus(id, 2, "error", { error: "LLM timeout" });

      // Step 7: Verify final state (auto-completed)
      const final = getExtractionProgress(id)!;
      expect(final.status).toBe("completed");
      expect(final.processedFiles).toBe(3);
      expect(final.successCount).toBe(2);
      expect(final.errorCount).toBe(1);
      expect(final.docxConvertedCount).toBe(1);
      expect(final.currentFile).toBeNull();
      expect(final.completedAt).toBeGreaterThan(0);
    });
  });
});
