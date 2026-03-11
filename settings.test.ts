import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, computeScoringWithSettings } from "./db";

// Mock CampaignSettings type
const mockSettings = {
  id: 1,
  name: "Test Campaign",
  isActive: true,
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
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("DEFAULT_SETTINGS", () => {
  it("should have correct default threshold values", () => {
    expect(DEFAULT_SETTINGS.thresholdPrioritaire).toBe(85);
    expect(DEFAULT_SETTINGS.thresholdShortlist).toBe(70);
    expect(DEFAULT_SETTINGS.thresholdReserve).toBe(50);
  });

  it("should have correct default essential criteria max values", () => {
    expect(DEFAULT_SETTINGS.maxDiploma).toBe(10);
    expect(DEFAULT_SETTINGS.maxCampaignExp).toBe(20);
    expect(DEFAULT_SETTINGS.maxDigitalSkills).toBe(15);
    expect(DEFAULT_SETTINGS.maxZoneKnowledge).toBe(10);
    expect(DEFAULT_SETTINGS.maxLanguage).toBe(10);
    expect(DEFAULT_SETTINGS.maxSupervision).toBe(10);
  });

  it("should have correct default desirable criteria max values", () => {
    expect(DEFAULT_SETTINGS.maxCommunityRelay).toBe(10);
    expect(DEFAULT_SETTINGS.maxSiAds).toBe(10);
    expect(DEFAULT_SETTINGS.maxOtherFieldExp).toBe(5);
  });

  it("should have 19 eligible zones by default", () => {
    const zones = JSON.parse(DEFAULT_SETTINGS.eligibleZones);
    expect(zones).toHaveLength(19);
    expect(zones).toContain("Bibanga");
    expect(zones).toContain("Tshitenge");
  });

  it("should have a total max score of 100", () => {
    const essentialTotal = DEFAULT_SETTINGS.maxDiploma + DEFAULT_SETTINGS.maxCampaignExp +
      DEFAULT_SETTINGS.maxDigitalSkills + DEFAULT_SETTINGS.maxZoneKnowledge +
      DEFAULT_SETTINGS.maxLanguage + DEFAULT_SETTINGS.maxSupervision;
    const desirableTotal = DEFAULT_SETTINGS.maxCommunityRelay + DEFAULT_SETTINGS.maxSiAds +
      DEFAULT_SETTINGS.maxOtherFieldExp;
    expect(essentialTotal + desirableTotal).toBe(100);
  });
});

describe("computeScoringWithSettings", () => {
  it("should compute PRIORITAIRE status for high scores with valid exclusion", () => {
    const candidate = {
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
      siAdsScore: 10,
      otherFieldExpScore: 5,
    };
    const result = computeScoringWithSettings(candidate, mockSettings);
    expect(result.totalScore).toBe(100);
    expect(result.status).toBe("PRIORITAIRE");
    expect(result.exclusionOk).toBe("OK");
  });

  it("should compute SHORTLIST status for medium scores", () => {
    const candidate = {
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
      siAdsScore: 5,
      otherFieldExpScore: 0,
    };
    const result = computeScoringWithSettings(candidate, mockSettings);
    expect(result.totalScore).toBe(75);
    expect(result.status).toBe("SHORTLIST");
  });

  it("should compute RESERVE status for lower scores", () => {
    const candidate = {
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
      siAdsScore: 0,
      otherFieldExpScore: 0,
    };
    const result = computeScoringWithSettings(candidate, mockSettings);
    expect(result.totalScore).toBe(50);
    expect(result.status).toBe("RESERVE");
  });

  it("should compute REJET status for low scores", () => {
    const candidate = {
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
    };
    const result = computeScoringWithSettings(candidate, mockSettings);
    expect(result.totalScore).toBe(30);
    expect(result.status).toBe("REJET");
  });

  it("should REJET when exclusion criteria are not met", () => {
    const candidate = {
      cvWithReferences: 0, // Missing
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
      siAdsScore: 10,
      otherFieldExpScore: 5,
    };
    const result = computeScoringWithSettings(candidate, mockSettings);
    expect(result.status).toBe("REJET");
    expect(result.exclusionOk).toBe("KO");
  });

  it("should cap scores at max values from settings", () => {
    const candidate = {
      cvWithReferences: 1,
      motivationLetter: 1,
      diplomaCopy: 1,
      requiredDocs: 1,
      validZoneSante: 1,
      diplomaScore: 50, // Exceeds max of 10
      campaignExpScore: 50, // Exceeds max of 20
      digitalSkillsScore: 50, // Exceeds max of 15
      zoneKnowledgeScore: 50, // Exceeds max of 10
      languageScore: 50, // Exceeds max of 10
      supervisionScore: 50, // Exceeds max of 10
      communityRelayScore: 50, // Exceeds max of 10
      siAdsScore: 50, // Exceeds max of 10
      otherFieldExpScore: 50, // Exceeds max of 5
    };
    const result = computeScoringWithSettings(candidate, mockSettings);
    expect(result.essentialScore).toBe(75);
    expect(result.desirableScore).toBe(25);
    expect(result.totalScore).toBe(100);
  });

  it("should use custom thresholds from settings", () => {
    const customSettings = {
      ...mockSettings,
      thresholdPrioritaire: 90,
      thresholdShortlist: 80,
      thresholdReserve: 60,
    };
    const candidate = {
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
      communityRelayScore: 5,
      siAdsScore: 5,
      otherFieldExpScore: 0,
    };
    const result = computeScoringWithSettings(candidate, customSettings);
    // Total = 85, which is >= 80 (shortlist) but < 90 (prioritaire) with custom thresholds
    expect(result.totalScore).toBe(85);
    expect(result.status).toBe("SHORTLIST");
  });

  it("should use custom max values from settings", () => {
    const customSettings = {
      ...mockSettings,
      maxDiploma: 20,
      maxCampaignExp: 10,
    };
    const candidate = {
      cvWithReferences: 1,
      motivationLetter: 1,
      diplomaCopy: 1,
      requiredDocs: 1,
      validZoneSante: 1,
      diplomaScore: 15,
      campaignExpScore: 15,
      digitalSkillsScore: 0,
      zoneKnowledgeScore: 0,
      languageScore: 0,
      supervisionScore: 0,
      communityRelayScore: 0,
      siAdsScore: 0,
      otherFieldExpScore: 0,
    };
    const result = computeScoringWithSettings(candidate, customSettings);
    // Diploma: min(15, 20) = 15, CampaignExp: min(15, 10) = 10
    expect(result.essentialScore).toBe(25);
  });

  it("should handle missing candidate fields gracefully", () => {
    const candidate = {};
    const result = computeScoringWithSettings(candidate, mockSettings);
    expect(result.totalScore).toBe(0);
    expect(result.exclusionOk).toBe("KO");
    expect(result.status).toBe("REJET");
  });
});
