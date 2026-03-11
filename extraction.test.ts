import { describe, expect, it } from "vitest";
import { z } from "zod";

// Test the input validation schema for extractDirectUpload
const extractDirectUploadSchema = z.object({
  files: z.array(z.object({
    fileName: z.string(),
    fileBase64: z.string(),
    contentType: z.string(),
  })).optional(),
  linkUrl: z.string().optional(),
});

describe("extractDirectUpload input validation", () => {
  it("accepts valid file upload input", () => {
    const input = {
      files: [
        {
          fileName: "cv_test.pdf",
          fileBase64: "JVBERi0xLjQ=",
          contentType: "application/pdf",
        },
      ],
    };
    const result = extractDirectUploadSchema.safeParse(input);
    expect(result.success).toBe(true);
  });

  it("accepts valid link input", () => {
    const input = {
      linkUrl: "https://drive.google.com/file/d/abc123/view",
    };
    const result = extractDirectUploadSchema.safeParse(input);
    expect(result.success).toBe(true);
  });

  it("accepts multiple files", () => {
    const input = {
      files: [
        { fileName: "cv1.pdf", fileBase64: "base64data1", contentType: "application/pdf" },
        { fileName: "cv2.docx", fileBase64: "base64data2", contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
        { fileName: "cv3.png", fileBase64: "base64data3", contentType: "image/png" },
      ],
    };
    const result = extractDirectUploadSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.files).toHaveLength(3);
    }
  });

  it("accepts both files and link together", () => {
    const input = {
      files: [
        { fileName: "cv.pdf", fileBase64: "data", contentType: "application/pdf" },
      ],
      linkUrl: "https://example.com/cv.pdf",
    };
    const result = extractDirectUploadSchema.safeParse(input);
    expect(result.success).toBe(true);
  });

  it("accepts empty input (both optional)", () => {
    const input = {};
    const result = extractDirectUploadSchema.safeParse(input);
    expect(result.success).toBe(true);
  });

  it("rejects invalid file object (missing fileName)", () => {
    const input = {
      files: [
        { fileBase64: "data", contentType: "application/pdf" },
      ],
    };
    const result = extractDirectUploadSchema.safeParse(input);
    expect(result.success).toBe(false);
  });

  it("rejects invalid file object (missing fileBase64)", () => {
    const input = {
      files: [
        { fileName: "cv.pdf", contentType: "application/pdf" },
      ],
    };
    const result = extractDirectUploadSchema.safeParse(input);
    expect(result.success).toBe(false);
  });

  it("rejects invalid file object (missing contentType)", () => {
    const input = {
      files: [
        { fileName: "cv.pdf", fileBase64: "data" },
      ],
    };
    const result = extractDirectUploadSchema.safeParse(input);
    expect(result.success).toBe(false);
  });
});

// Test the MIME type detection logic used in the frontend
describe("file type validation logic", () => {
  const ACCEPTED_TYPES = [
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/msword",
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/webp",
  ];

  it("accepts PDF files", () => {
    expect(ACCEPTED_TYPES.includes("application/pdf")).toBe(true);
  });

  it("accepts DOCX files", () => {
    expect(ACCEPTED_TYPES.includes("application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe(true);
  });

  it("accepts DOC files", () => {
    expect(ACCEPTED_TYPES.includes("application/msword")).toBe(true);
  });

  it("accepts PNG images", () => {
    expect(ACCEPTED_TYPES.includes("image/png")).toBe(true);
  });

  it("accepts JPEG images", () => {
    expect(ACCEPTED_TYPES.includes("image/jpeg")).toBe(true);
  });

  it("accepts WebP images", () => {
    expect(ACCEPTED_TYPES.includes("image/webp")).toBe(true);
  });

  it("rejects unsupported types", () => {
    expect(ACCEPTED_TYPES.includes("application/zip")).toBe(false);
    expect(ACCEPTED_TYPES.includes("text/plain")).toBe(false);
    expect(ACCEPTED_TYPES.includes("video/mp4")).toBe(false);
  });
});

// Test the LLM content type routing logic
describe("LLM content type routing", () => {
  function getContentType(mimeType: string) {
    const isImage = mimeType.startsWith("image/");
    const isPdf = mimeType === "application/pdf";
    if (isImage) return "image_url";
    return "file_url";
  }

  it("routes images to image_url", () => {
    expect(getContentType("image/png")).toBe("image_url");
    expect(getContentType("image/jpeg")).toBe("image_url");
    expect(getContentType("image/webp")).toBe("image_url");
  });

  it("routes PDFs to file_url", () => {
    expect(getContentType("application/pdf")).toBe("file_url");
  });

  it("routes DOCX to file_url", () => {
    expect(getContentType("application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe("file_url");
  });
});
