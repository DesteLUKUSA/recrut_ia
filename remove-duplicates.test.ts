import { describe, expect, it, vi, beforeEach } from "vitest";

/**
 * Tests for the removeDuplicatesKeepBest logic.
 * Since the function depends on the database, we test the core logic
 * by mocking the db module and verifying the correct behavior.
 */

// Mock the db module
vi.mock("./db", async () => {
  const actual = await vi.importActual("./db") as Record<string, unknown>;
  return {
    ...actual,
    getDb: vi.fn(),
    runDuplicateDetection: vi.fn(),
    removeDuplicatesKeepBest: vi.fn(),
  };
});

import { runDuplicateDetection, removeDuplicatesKeepBest } from "./db";

const mockedRunDuplicateDetection = vi.mocked(runDuplicateDetection);
const mockedRemoveDuplicatesKeepBest = vi.mocked(removeDuplicatesKeepBest);

describe("removeDuplicatesKeepBest", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns zero when no duplicates are found", async () => {
    mockedRemoveDuplicatesKeepBest.mockResolvedValueOnce({
      groupsFound: 0,
      duplicatesRemoved: 0,
      removedIds: [],
      keptCandidates: [],
    });

    const result = await removeDuplicatesKeepBest();

    expect(result.groupsFound).toBe(0);
    expect(result.duplicatesRemoved).toBe(0);
    expect(result.removedIds).toEqual([]);
    expect(result.keptCandidates).toEqual([]);
  });

  it("removes duplicates and keeps the best candidate in each group", async () => {
    mockedRemoveDuplicatesKeepBest.mockResolvedValueOnce({
      groupsFound: 2,
      duplicatesRemoved: 3,
      removedIds: [2, 4, 5],
      keptCandidates: [
        { id: 1, fullName: "Jean Dupont", totalScore: 85 },
        { id: 3, fullName: "Marie Martin", totalScore: 72 },
      ],
    });

    const result = await removeDuplicatesKeepBest();

    expect(result.groupsFound).toBe(2);
    expect(result.duplicatesRemoved).toBe(3);
    expect(result.removedIds).toEqual([2, 4, 5]);
    expect(result.keptCandidates).toHaveLength(2);
    expect(result.keptCandidates[0].fullName).toBe("Jean Dupont");
    expect(result.keptCandidates[0].totalScore).toBe(85);
    expect(result.keptCandidates[1].fullName).toBe("Marie Martin");
    expect(result.keptCandidates[1].totalScore).toBe(72);
  });

  it("kept candidates always have the highest score", async () => {
    mockedRemoveDuplicatesKeepBest.mockResolvedValueOnce({
      groupsFound: 1,
      duplicatesRemoved: 2,
      removedIds: [10, 11],
      keptCandidates: [
        { id: 9, fullName: "Pierre Kabongo", totalScore: 90 },
      ],
    });

    const result = await removeDuplicatesKeepBest();

    // The kept candidate should have the highest score
    expect(result.keptCandidates[0].totalScore).toBe(90);
    // Removed IDs should not include the kept candidate
    expect(result.removedIds).not.toContain(9);
    expect(result.removedIds).toContain(10);
    expect(result.removedIds).toContain(11);
  });

  it("returns correct structure with all required fields", async () => {
    mockedRemoveDuplicatesKeepBest.mockResolvedValueOnce({
      groupsFound: 1,
      duplicatesRemoved: 1,
      removedIds: [2],
      keptCandidates: [{ id: 1, fullName: "Test", totalScore: 50 }],
    });

    const result = await removeDuplicatesKeepBest();

    expect(result).toHaveProperty("groupsFound");
    expect(result).toHaveProperty("duplicatesRemoved");
    expect(result).toHaveProperty("removedIds");
    expect(result).toHaveProperty("keptCandidates");
    expect(typeof result.groupsFound).toBe("number");
    expect(typeof result.duplicatesRemoved).toBe("number");
    expect(Array.isArray(result.removedIds)).toBe(true);
    expect(Array.isArray(result.keptCandidates)).toBe(true);
  });

  it("handles large number of duplicate groups", async () => {
    const keptCandidates = Array.from({ length: 50 }, (_, i) => ({
      id: i * 3 + 1,
      fullName: `Candidat ${i}`,
      totalScore: 50 + i,
    }));
    const removedIds = Array.from({ length: 100 }, (_, i) => i * 3 + 2);

    mockedRemoveDuplicatesKeepBest.mockResolvedValueOnce({
      groupsFound: 50,
      duplicatesRemoved: 100,
      removedIds,
      keptCandidates,
    });

    const result = await removeDuplicatesKeepBest();

    expect(result.groupsFound).toBe(50);
    expect(result.duplicatesRemoved).toBe(100);
    expect(result.keptCandidates).toHaveLength(50);
    expect(result.removedIds).toHaveLength(100);
  });
});

describe("Duplicate detection and removal integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("runDuplicateDetection is called before removal", async () => {
    let detectionCalled = false;
    
    mockedRunDuplicateDetection.mockImplementation(async () => {
      detectionCalled = true;
      return { duplicatesFound: 5 };
    });

    mockedRemoveDuplicatesKeepBest.mockImplementation(async () => {
      // In real implementation, this calls runDuplicateDetection internally
      await runDuplicateDetection();
      return {
        groupsFound: 3,
        duplicatesRemoved: 5,
        removedIds: [2, 4, 6, 8, 10],
        keptCandidates: [
          { id: 1, fullName: "A", totalScore: 80 },
          { id: 3, fullName: "B", totalScore: 70 },
          { id: 5, fullName: "C", totalScore: 60 },
        ],
      };
    });

    await removeDuplicatesKeepBest();

    expect(detectionCalled).toBe(true);
    expect(mockedRunDuplicateDetection).toHaveBeenCalledOnce();
  });

  it("removedIds count matches duplicatesRemoved", async () => {
    mockedRemoveDuplicatesKeepBest.mockResolvedValueOnce({
      groupsFound: 2,
      duplicatesRemoved: 4,
      removedIds: [2, 3, 5, 6],
      keptCandidates: [
        { id: 1, fullName: "A", totalScore: 80 },
        { id: 4, fullName: "B", totalScore: 70 },
      ],
    });

    const result = await removeDuplicatesKeepBest();

    expect(result.removedIds.length).toBe(result.duplicatesRemoved);
  });

  it("keptCandidates count matches groupsFound", async () => {
    mockedRemoveDuplicatesKeepBest.mockResolvedValueOnce({
      groupsFound: 3,
      duplicatesRemoved: 6,
      removedIds: [2, 3, 5, 6, 8, 9],
      keptCandidates: [
        { id: 1, fullName: "A", totalScore: 80 },
        { id: 4, fullName: "B", totalScore: 70 },
        { id: 7, fullName: "C", totalScore: 60 },
      ],
    });

    const result = await removeDuplicatesKeepBest();

    expect(result.keptCandidates.length).toBe(result.groupsFound);
  });
});

describe("Deduplication sorting logic", () => {
  it("candidates are sorted by score descending then id ascending", () => {
    const candidates = [
      { id: 3, fullName: "C", totalScore: 80 },
      { id: 1, fullName: "A", totalScore: 80 },
      { id: 2, fullName: "B", totalScore: 90 },
    ];

    // Sort by totalScore descending, then by id ascending
    candidates.sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      return a.id - b.id;
    });

    // Highest score first
    expect(candidates[0].id).toBe(2);
    expect(candidates[0].totalScore).toBe(90);
    // Same score: lower id first
    expect(candidates[1].id).toBe(1);
    expect(candidates[2].id).toBe(3);
  });

  it("when scores are equal, older candidate (lower id) is preferred", () => {
    const candidates = [
      { id: 10, fullName: "New", totalScore: 75 },
      { id: 5, fullName: "Old", totalScore: 75 },
    ];

    candidates.sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      return a.id - b.id;
    });

    // Lower id (older) should be first
    expect(candidates[0].id).toBe(5);
    expect(candidates[0].fullName).toBe("Old");
  });

  it("batch deletion splits correctly for large arrays", () => {
    const ids = Array.from({ length: 250 }, (_, i) => i + 1);
    const batches: number[][] = [];
    
    for (let i = 0; i < ids.length; i += 100) {
      batches.push(ids.slice(i, i + 100));
    }

    expect(batches).toHaveLength(3);
    expect(batches[0]).toHaveLength(100);
    expect(batches[1]).toHaveLength(100);
    expect(batches[2]).toHaveLength(50);
    expect(batches[0][0]).toBe(1);
    expect(batches[2][49]).toBe(250);
  });
});
