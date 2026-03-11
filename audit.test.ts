import { describe, it, expect } from "vitest";
import { getAuditStats, getCandidatesWithMissingEvidence, getCandidateAuditDetails } from "./db";

describe("Audit functions", () => {
  it("getAuditStats should return audit statistics", async () => {
    const stats = await getAuditStats();
    expect(stats).toHaveProperty("totalCandidates");
    expect(stats).toHaveProperty("completenessRate");
    expect(stats).toHaveProperty("candidatesWithMissingEvidence");
    expect(stats).toHaveProperty("totalScoreAdjustments");
    expect(stats).toHaveProperty("avgScoreReduction");
    expect(typeof stats.totalCandidates).toBe("number");
    expect(typeof stats.completenessRate).toBe("number");
    expect(stats.completenessRate).toBeGreaterThanOrEqual(0);
    expect(stats.completenessRate).toBeLessThanOrEqual(100);
  });

  it("getCandidatesWithMissingEvidence should return candidates with filters", async () => {
    const result = await getCandidatesWithMissingEvidence({
      missingType: "any",
      page: 1,
      pageSize: 10,
    });
    expect(result).toHaveProperty("candidates");
    expect(result).toHaveProperty("total");
    expect(Array.isArray(result.candidates)).toBe(true);
    expect(typeof result.total).toBe("number");
  });

  it("getCandidatesWithMissingEvidence should filter by missing type", async () => {
    const result = await getCandidatesWithMissingEvidence({
      missingType: "diploma",
      page: 1,
      pageSize: 10,
    });
    expect(Array.isArray(result.candidates)).toBe(true);
    // All candidates should have missing diploma
    result.candidates.forEach((c) => {
      expect(c.hasDiplomaProof).toBe(false);
    });
  });

  it("getCandidateAuditDetails should return null for non-existent candidate", async () => {
    const details = await getCandidateAuditDetails(99999);
    expect(details).toBeNull();
  });

  it("getCandidateAuditDetails should return audit details for existing candidate", async () => {
    // Get a candidate first
    const result = await getCandidatesWithMissingEvidence({
      page: 1,
      pageSize: 1,
    });

    if (result.candidates.length > 0) {
      const candidateId = result.candidates[0].id;
      const details = await getCandidateAuditDetails(candidateId);

      if (details) {
        expect(details).toHaveProperty("candidateId");
        expect(details).toHaveProperty("fullName");
        expect(details).toHaveProperty("zoneSante");
        expect(details).toHaveProperty("status");
        expect(details).toHaveProperty("totalScore");
        expect(details).toHaveProperty("proofScore");
        expect(details).toHaveProperty("scoreAdjustment");
        expect(details).toHaveProperty("missingEvidence");
        expect(Array.isArray(details.missingEvidence)).toBe(true);
      }
    }
  });

  it("getCandidatesWithMissingEvidence should respect pagination", async () => {
    const page1 = await getCandidatesWithMissingEvidence({
      page: 1,
      pageSize: 5,
    });

    const page2 = await getCandidatesWithMissingEvidence({
      page: 2,
      pageSize: 5,
    });

    // If both pages have data, they should be different
    if (page1.candidates.length > 0 && page2.candidates.length > 0) {
      const ids1 = page1.candidates.map((c) => c.id);
      const ids2 = page2.candidates.map((c) => c.id);
      const hasDifference = ids1.some((id) => !ids2.includes(id));
      expect(hasDifference).toBe(true);
    }
  });
});
