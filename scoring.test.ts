import { describe, expect, it } from "vitest";
import { computeScoring } from "./db";

describe("computeScoring", () => {
  it("returns REJET when exclusion criteria are not all met", () => {
    const result = computeScoring({
      cvWithReferences: 1,
      motivationLetter: 1,
      diplomaCopy: 0, // missing
      requiredDocs: 1,
      validZoneSante: 1,
      diplomaScore: 10,
      campaignExpScore: 20,
      digitalSkillsScore: 15,
      zoneKnowledgeScore: 10,
      languageScore: 10,
      supervisionScore: 10,
      communityRelayScore: 10,
      siAdsScore: 10,
      otherFieldExpScore: 5,
    });

    expect(result.exclusionOk).toBe("KO");
    expect(result.exclusionScore).toBe(4);
    expect(result.status).toBe("REJET");
  });

  it("returns PRIORITAIRE for score >= 85 with all exclusion criteria met", () => {
    const result = computeScoring({
      cvWithReferences: 1,
      motivationLetter: 1,
      diplomaCopy: 1,
      requiredDocs: 1,
      validZoneSante: 1,
      diplomaScore: 10,
      campaignExpScore: 20,
      digitalSkillsScore: 15,
      zoneKnowledgeScore: 10,
      languageScore: 10,
      supervisionScore: 10,
      communityRelayScore: 10,
      siAdsScore: 5,
      otherFieldExpScore: 5,
    });

    expect(result.exclusionOk).toBe("OK");
    expect(result.totalScore).toBe(95);
    expect(result.status).toBe("PRIORITAIRE");
  });

  it("returns SHORTLIST for score between 70 and 84", () => {
    const result = computeScoring({
      cvWithReferences: 1,
      motivationLetter: 1,
      diplomaCopy: 1,
      requiredDocs: 1,
      validZoneSante: 1,
      diplomaScore: 10,
      campaignExpScore: 15,
      digitalSkillsScore: 10,
      zoneKnowledgeScore: 10,
      languageScore: 10,
      supervisionScore: 10,
      communityRelayScore: 5,
      siAdsScore: 0,
      otherFieldExpScore: 5,
    });

    expect(result.exclusionOk).toBe("OK");
    expect(result.totalScore).toBe(75);
    expect(result.status).toBe("SHORTLIST");
  });

  it("returns RESERVE for score between 50 and 69", () => {
    const result = computeScoring({
      cvWithReferences: 1,
      motivationLetter: 1,
      diplomaCopy: 1,
      requiredDocs: 1,
      validZoneSante: 1,
      diplomaScore: 10,
      campaignExpScore: 10,
      digitalSkillsScore: 10,
      zoneKnowledgeScore: 5,
      languageScore: 5,
      supervisionScore: 5,
      communityRelayScore: 5,
      siAdsScore: 5,
      otherFieldExpScore: 0,
    });

    expect(result.exclusionOk).toBe("OK");
    expect(result.totalScore).toBe(55);
    expect(result.status).toBe("RESERVE");
  });

  it("returns REJET for valid exclusion but score < 50", () => {
    const result = computeScoring({
      cvWithReferences: 1,
      motivationLetter: 1,
      diplomaCopy: 1,
      requiredDocs: 1,
      validZoneSante: 1,
      diplomaScore: 5,
      campaignExpScore: 5,
      digitalSkillsScore: 5,
      zoneKnowledgeScore: 5,
      languageScore: 5,
      supervisionScore: 5,
      communityRelayScore: 0,
      siAdsScore: 0,
      otherFieldExpScore: 0,
    });

    expect(result.exclusionOk).toBe("OK");
    expect(result.totalScore).toBe(30);
    expect(result.status).toBe("REJET");
  });

  it("clamps scores to their maximum values", () => {
    const result = computeScoring({
      cvWithReferences: 1,
      motivationLetter: 1,
      diplomaCopy: 1,
      requiredDocs: 1,
      validZoneSante: 1,
      diplomaScore: 50,       // max 10
      campaignExpScore: 100,   // max 20
      digitalSkillsScore: 50,  // max 15
      zoneKnowledgeScore: 50,  // max 10
      languageScore: 50,       // max 10
      supervisionScore: 50,    // max 10
      communityRelayScore: 50, // max 10
      siAdsScore: 50,          // max 10
      otherFieldExpScore: 50,  // max 5
    });

    expect(result.essentialScore).toBe(75);
    expect(result.desirableScore).toBe(25);
    expect(result.totalScore).toBe(100);
    expect(result.status).toBe("PRIORITAIRE");
  });

  it("handles missing/undefined fields gracefully", () => {
    const result = computeScoring({});

    expect(result.exclusionScore).toBe(0);
    expect(result.exclusionOk).toBe("KO");
    expect(result.essentialScore).toBe(0);
    expect(result.desirableScore).toBe(0);
    expect(result.totalScore).toBe(0);
    expect(result.status).toBe("REJET");
  });

  it("correctly calculates essential and desirable sub-totals", () => {
    const result = computeScoring({
      cvWithReferences: 1,
      motivationLetter: 1,
      diplomaCopy: 1,
      requiredDocs: 1,
      validZoneSante: 1,
      diplomaScore: 8,
      campaignExpScore: 15,
      digitalSkillsScore: 12,
      zoneKnowledgeScore: 7,
      languageScore: 8,
      supervisionScore: 6,
      communityRelayScore: 7,
      siAdsScore: 4,
      otherFieldExpScore: 3,
    });

    expect(result.essentialScore).toBe(8 + 15 + 12 + 7 + 8 + 6);
    expect(result.desirableScore).toBe(7 + 4 + 3);
    expect(result.totalScore).toBe(result.essentialScore + result.desirableScore);
  });
});
