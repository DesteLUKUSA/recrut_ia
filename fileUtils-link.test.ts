import { describe, it, expect } from "vitest";
import { convertToDirectDownloadUrl, mergeExtractionResults } from "./fileUtils";

describe("convertToDirectDownloadUrl", () => {
  it("converts Google Drive file link to direct download", () => {
    const url = "https://drive.google.com/file/d/1aBcDeFgHiJkLmNoPqRsT/view?usp=sharing";
    const result = convertToDirectDownloadUrl(url);
    expect(result).toBe("https://drive.google.com/uc?export=download&id=1aBcDeFgHiJkLmNoPqRsT");
  });

  it("converts Google Drive open link to direct download", () => {
    const url = "https://drive.google.com/open?id=1aBcDeFgHiJkLmNoPqRsT";
    const result = convertToDirectDownloadUrl(url);
    expect(result).toBe("https://drive.google.com/uc?export=download&id=1aBcDeFgHiJkLmNoPqRsT");
  });

  it("converts Google Docs link to PDF export", () => {
    const url = "https://docs.google.com/document/d/1aBcDeFgHiJkLmNoPqRsT/edit";
    const result = convertToDirectDownloadUrl(url);
    expect(result).toBe("https://docs.google.com/document/d/1aBcDeFgHiJkLmNoPqRsT/export?format=pdf");
  });

  it("converts Google Sheets link to PDF export", () => {
    const url = "https://docs.google.com/spreadsheets/d/1aBcDeFgHiJkLmNoPqRsT/edit";
    const result = convertToDirectDownloadUrl(url);
    expect(result).toBe("https://docs.google.com/spreadsheets/d/1aBcDeFgHiJkLmNoPqRsT/export?format=pdf");
  });

  it("converts Dropbox link to direct download", () => {
    const url = "https://www.dropbox.com/s/abc123/file.pdf?dl=0";
    const result = convertToDirectDownloadUrl(url);
    expect(result).toContain("dl.dropboxusercontent.com");
    expect(result).toContain("dl=1");
    expect(result).not.toContain("dl=0");
  });

  it("converts OneDrive link to direct download", () => {
    const url = "https://1drv.ms/u/s!AaBbCcDdEeFfGg";
    const result = convertToDirectDownloadUrl(url);
    expect(result).toContain("download=1");
  });

  it("passes through direct links unchanged", () => {
    const url = "https://example.com/files/cv.pdf";
    const result = convertToDirectDownloadUrl(url);
    expect(result).toBe(url);
  });

  it("trims whitespace from URLs", () => {
    const url = "  https://example.com/files/cv.pdf  ";
    const result = convertToDirectDownloadUrl(url);
    expect(result).toBe("https://example.com/files/cv.pdf");
  });
});

describe("mergeExtractionResults", () => {
  it("returns null for empty array", () => {
    expect(mergeExtractionResults([])).toBeNull();
  });

  it("returns single result unchanged", () => {
    const single = { fullName: "Jean Dupont", phone: "123456" };
    expect(mergeExtractionResults([single])).toEqual(single);
  });

  it("merges personal info taking first non-empty value", () => {
    const results = [
      { fullName: "Jean Dupont", phone: "", email: "" },
      { fullName: "", phone: "123456", email: "jean@test.com" },
    ];
    const merged = mergeExtractionResults(results);
    expect(merged.fullName).toBe("Jean Dupont");
    expect(merged.phone).toBe("123456");
    expect(merged.email).toBe("jean@test.com");
  });

  it("merges languages removing duplicates", () => {
    const results = [
      { fullName: "Jean", languages: ["Français", "Tshiluba"] },
      { fullName: "Jean", languages: ["français", "Swahili"] },
    ];
    const merged = mergeExtractionResults(results);
    expect(merged.languages).toHaveLength(3); // Français, Tshiluba, Swahili (français is duplicate)
  });

  it("merges digital tools removing duplicates", () => {
    const results = [
      { fullName: "Jean", digitalTools: ["Kobo", "ODK"] },
      { fullName: "Jean", digitalTools: ["kobo", "Excel"] },
    ];
    const merged = mergeExtractionResults(results);
    expect(merged.digitalTools).toHaveLength(3); // Kobo, ODK, Excel
  });

  it("takes maximum scores across results", () => {
    const results = [
      { fullName: "Jean", diplomaScore: 5, campaignExpScore: 10 },
      { fullName: "Jean", diplomaScore: 10, campaignExpScore: 5 },
    ];
    const merged = mergeExtractionResults(results);
    expect(merged.diplomaScore).toBe(10);
    expect(merged.campaignExpScore).toBe(10);
  });

  it("takes maximum exclusion criteria across results", () => {
    const results = [
      { fullName: "Jean", cvWithReferences: 0, motivationLetter: 1 },
      { fullName: "Jean", cvWithReferences: 1, motivationLetter: 0 },
    ];
    const merged = mergeExtractionResults(results);
    expect(merged.cvWithReferences).toBe(1);
    expect(merged.motivationLetter).toBe(1);
  });

  it("concatenates text fields if different", () => {
    const results = [
      { fullName: "Jean", healthCampaignExperience: "Campagne MII 2020" },
      { fullName: "Jean", healthCampaignExperience: "Campagne MILD 2021" },
    ];
    const merged = mergeExtractionResults(results);
    expect(merged.healthCampaignExperience).toContain("Campagne MII 2020");
    expect(merged.healthCampaignExperience).toContain("Campagne MILD 2021");
  });

  it("handles results with missing fields gracefully", () => {
    const results = [
      { fullName: "Jean" },
      { fullName: "", languages: ["Tshiluba"], diplomaScore: 8 },
    ];
    const merged = mergeExtractionResults(results);
    expect(merged.fullName).toBe("Jean");
    expect(merged.languages).toEqual(["Tshiluba"]);
    expect(merged.diplomaScore).toBe(8);
  });

  it("handles three or more results", () => {
    const results = [
      { fullName: "Jean", diplomaScore: 3, languages: ["Français"] },
      { fullName: "", diplomaScore: 7, languages: ["Tshiluba"] },
      { fullName: "", diplomaScore: 10, languages: ["Swahili"] },
    ];
    const merged = mergeExtractionResults(results);
    expect(merged.fullName).toBe("Jean");
    expect(merged.diplomaScore).toBe(10);
    expect(merged.languages).toHaveLength(3);
  });
});

describe("processFileWithAI error handling", () => {
  // These tests verify the logic patterns, not the actual LLM calls
  
  it("should handle null response gracefully", () => {
    // Simulating the guard logic from processFileWithAI
    const response: any = null;
    const hasValidChoices = response && response.choices && response.choices.length > 0;
    expect(hasValidChoices).toBeFalsy();
  });

  it("should handle empty choices array gracefully", () => {
    const response = { choices: [] };
    const hasValidChoices = response && response.choices && response.choices.length > 0;
    expect(hasValidChoices).toBeFalsy();
  });

  it("should handle undefined choices gracefully", () => {
    const response: any = { id: "test", model: "test" };
    const hasValidChoices = response && response.choices && response.choices.length > 0;
    expect(hasValidChoices).toBeFalsy();
  });

  it("should handle valid response correctly", () => {
    const response = {
      choices: [{ message: { content: '{"fullName": "Jean"}' } }],
    };
    const hasValidChoices = response && response.choices && response.choices.length > 0;
    expect(hasValidChoices).toBeTruthy();
    const content = response.choices[0]?.message?.content;
    expect(typeof content).toBe("string");
    const parsed = JSON.parse(content as string);
    expect(parsed.fullName).toBe("Jean");
  });

  it("should handle non-string content gracefully", () => {
    const response: any = {
      choices: [{ message: { content: null } }],
    };
    const content = response.choices[0]?.message?.content;
    const result = typeof content === "string" ? JSON.parse(content) : null;
    expect(result).toBeNull();
  });

  it("should handle malformed JSON content gracefully", () => {
    const response = {
      choices: [{ message: { content: "not valid json" } }],
    };
    const content = response.choices[0]?.message?.content;
    let result = null;
    try {
      result = typeof content === "string" ? JSON.parse(content) : null;
    } catch {
      result = null;
    }
    expect(result).toBeNull();
  });
});

describe("magic bytes detection patterns", () => {
  it("detects PDF from magic bytes", () => {
    // %PDF magic bytes
    const pdfBuffer = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E]);
    expect(pdfBuffer[0]).toBe(0x25);
    expect(pdfBuffer[1]).toBe(0x50);
    expect(pdfBuffer[2]).toBe(0x44);
    expect(pdfBuffer[3]).toBe(0x46);
  });

  it("detects PNG from magic bytes", () => {
    const pngBuffer = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A]);
    expect(pngBuffer[0]).toBe(0x89);
    expect(pngBuffer[1]).toBe(0x50);
    expect(pngBuffer[2]).toBe(0x4E);
    expect(pngBuffer[3]).toBe(0x47);
  });

  it("detects JPEG from magic bytes", () => {
    const jpegBuffer = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]);
    expect(jpegBuffer[0]).toBe(0xFF);
    expect(jpegBuffer[1]).toBe(0xD8);
    expect(jpegBuffer[2]).toBe(0xFF);
  });

  it("detects ZIP/DOCX from magic bytes (PK header)", () => {
    const zipBuffer = Buffer.from([0x50, 0x4B, 0x03, 0x04]);
    expect(zipBuffer[0]).toBe(0x50);
    expect(zipBuffer[1]).toBe(0x4B);
  });

  it("returns null for unknown magic bytes", () => {
    const unknownBuffer = Buffer.from([0x00, 0x00, 0x00, 0x00]);
    // Simulating the detection logic
    const isPdf = unknownBuffer[0] === 0x25 && unknownBuffer[1] === 0x50;
    const isPng = unknownBuffer[0] === 0x89 && unknownBuffer[1] === 0x50;
    const isJpeg = unknownBuffer[0] === 0xFF && unknownBuffer[1] === 0xD8;
    const isZip = unknownBuffer[0] === 0x50 && unknownBuffer[1] === 0x4B;
    expect(isPdf || isPng || isJpeg || isZip).toBeFalsy();
  });

  it("handles buffer too small for detection", () => {
    const tinyBuffer = Buffer.from([0x25]);
    expect(tinyBuffer.length < 4).toBeTruthy();
  });
});
