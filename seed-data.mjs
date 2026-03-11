/**
 * Seed script: imports data from the Excel file and seeds health zones
 * Run with: node seed-data.mjs
 */

import mysql from "mysql2/promise";
import { readFileSync } from "fs";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("DATABASE_URL not set");
  process.exit(1);
}

async function main() {
  const connection = await mysql.createConnection(DATABASE_URL);
  console.log("Connected to database");

  // Seed health zones
  const zones = [
    "Bibanga", "Bipemba", "Bonzola", "Cilundu", "Dibindi", "Diulu",
    "Kabeya Kamuanga", "Kasansa", "Kansele", "Lubilanji", "Lukelenge",
    "Miabi", "Mpokolo", "Mukumbi", "Muya", "Nzaba", "Tshilenge",
    "Tshishimbi", "Tshitenge"
  ];

  for (const zone of zones) {
    await connection.execute(
      `INSERT INTO zones_sante (name, province, isActive) VALUES (?, 'Kasaï-Oriental', true)
       ON DUPLICATE KEY UPDATE isActive = true`,
      [zone]
    );
  }
  console.log(`Seeded ${zones.length} health zones`);

  // Insert sample candidates from the Excel data
  const sampleCandidates = [
    {
      externalId: 3001,
      source: "Physique",
      fullName: "ABBE KABAMBA KANTU WA MILANDU PIERRE",
      gender: "M",
      zoneSante: "BONZOLA",
      phonePrimary: "990.998.789",
      phoneSecondary: "",
      email: "",
      cvWithReferences: 1,
      motivationLetter: 1,
      diplomaCopy: 1,
      requiredDocs: 1,
      validZoneSante: 1,
    },
    {
      externalId: 3002,
      source: "Physique",
      fullName: "MPOYI CISUAKA ALPHONSE",
      gender: "M",
      zoneSante: "",
      phonePrimary: "854.310.055",
      phoneSecondary: "",
      email: "",
      cvWithReferences: 0,
      motivationLetter: 0,
      diplomaCopy: 0,
      requiredDocs: 0,
      validZoneSante: 0,
    },
  ];

  // Compute scoring for each
  function computeScoring(c) {
    const exclusionScore = (c.cvWithReferences || 0) + (c.motivationLetter || 0) + (c.diplomaCopy || 0) + (c.requiredDocs || 0) + (c.validZoneSante || 0);
    const exclusionOk = exclusionScore === 5 ? "OK" : "KO";
    const diplomaScore = Math.min(c.diplomaScore || 0, 10);
    const campaignExpScore = Math.min(c.campaignExpScore || 0, 20);
    const digitalSkillsScore = Math.min(c.digitalSkillsScore || 0, 15);
    const zoneKnowledgeScore = Math.min(c.zoneKnowledgeScore || 0, 10);
    const languageScore = Math.min(c.languageScore || 0, 10);
    const supervisionScore = Math.min(c.supervisionScore || 0, 10);
    const essentialScore = diplomaScore + campaignExpScore + digitalSkillsScore + zoneKnowledgeScore + languageScore + supervisionScore;
    const communityRelayScore = Math.min(c.communityRelayScore || 0, 10);
    const siAdsScore = Math.min(c.siAdsScore || 0, 10);
    const otherFieldExpScore = Math.min(c.otherFieldExpScore || 0, 5);
    const desirableScore = communityRelayScore + siAdsScore + otherFieldExpScore;
    const totalScore = essentialScore + desirableScore;
    let status;
    if (exclusionOk === "KO") status = "REJET";
    else if (totalScore >= 85) status = "PRIORITAIRE";
    else if (totalScore >= 70) status = "SHORTLIST";
    else if (totalScore >= 50) status = "RESERVE";
    else status = "REJET";
    return { exclusionScore, exclusionOk, essentialScore, desirableScore, totalScore, status };
  }

  for (const c of sampleCandidates) {
    const scoring = computeScoring(c);
    await connection.execute(
      `INSERT INTO candidates (externalId, source, fullName, gender, zoneSante, phonePrimary, phoneSecondary, email,
        cvWithReferences, motivationLetter, diplomaCopy, requiredDocs, validZoneSante,
        exclusionScore, exclusionOk, essentialScore, desirableScore, totalScore, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        c.externalId, c.source, c.fullName, c.gender, c.zoneSante,
        c.phonePrimary, c.phoneSecondary, c.email,
        c.cvWithReferences, c.motivationLetter, c.diplomaCopy, c.requiredDocs, c.validZoneSante,
        scoring.exclusionScore, scoring.exclusionOk, scoring.essentialScore,
        scoring.desirableScore, scoring.totalScore, scoring.status,
      ]
    );
    console.log(`Inserted: ${c.fullName} (Score: ${scoring.totalScore}, Status: ${scoring.status})`);
  }

  // Also generate some demo candidates with varied scores for dashboard testing
  const demoNames = [
    { name: "KABONGO MUKENDI JEAN", zone: "Bipemba", gender: "M", phone: "812.345.678" },
    { name: "TSHILANDA MBUYI MARIE", zone: "Diulu", gender: "F", phone: "823.456.789" },
    { name: "KALALA NKONGOLO PATRICK", zone: "Miabi", gender: "M", phone: "834.567.890" },
    { name: "MUJINGA KASONGO GRACE", zone: "Lubilanji", gender: "F", phone: "845.678.901" },
    { name: "ILUNGA KABILA JOSEPH", zone: "Tshilenge", gender: "M", phone: "856.789.012" },
    { name: "NGALULA TSHIMANGA ESTHER", zone: "Bonzola", gender: "F", phone: "867.890.123" },
    { name: "MUTOMBO KABANGU DAVID", zone: "Bibanga", gender: "M", phone: "878.901.234" },
    { name: "KABWE ILUNGA RACHEL", zone: "Kasansa", gender: "F", phone: "889.012.345" },
    { name: "TSHISEKEDI MULUMBA PAUL", zone: "Cilundu", gender: "M", phone: "890.123.456" },
    { name: "MBUYI KANKU SARAH", zone: "Dibindi", gender: "F", phone: "901.234.567" },
    { name: "KALUNGA MWAMBA SIMON", zone: "Mpokolo", gender: "M", phone: "912.345.678" },
    { name: "NTUMBA KABAMBA CLAIRE", zone: "Mukumbi", gender: "F", phone: "923.456.789" },
    { name: "KASONGO TSHILOMBO ANDRE", zone: "Muya", gender: "M", phone: "934.567.890" },
    { name: "MWADI KALALA JEANNE", zone: "Nzaba", gender: "F", phone: "945.678.901" },
    { name: "TSHIMANGA KABONGO ERIC", zone: "Tshishimbi", gender: "M", phone: "956.789.012" },
  ];

  const scoreProfiles = [
    // Prioritaire profiles (score >= 85)
    { diploma: 10, campaign: 20, digital: 15, zone: 10, lang: 10, super: 10, relay: 10, si: 5, other: 5, excl: [1,1,1,1,1] },
    { diploma: 10, campaign: 18, digital: 12, zone: 10, lang: 10, super: 10, relay: 8, si: 8, other: 3, excl: [1,1,1,1,1] },
    // Shortlist profiles (score 70-84)
    { diploma: 10, campaign: 15, digital: 10, zone: 8, lang: 8, super: 8, relay: 5, si: 5, other: 3, excl: [1,1,1,1,1] },
    { diploma: 8, campaign: 12, digital: 12, zone: 10, lang: 10, super: 8, relay: 5, si: 5, other: 2, excl: [1,1,1,1,1] },
    { diploma: 10, campaign: 15, digital: 10, zone: 8, lang: 10, super: 8, relay: 5, si: 3, other: 3, excl: [1,1,1,1,1] },
    // Reserve profiles (score 50-69)
    { diploma: 8, campaign: 10, digital: 8, zone: 5, lang: 8, super: 5, relay: 5, si: 3, other: 2, excl: [1,1,1,1,1] },
    { diploma: 5, campaign: 10, digital: 10, zone: 8, lang: 5, super: 5, relay: 5, si: 5, other: 0, excl: [1,1,1,1,1] },
    { diploma: 10, campaign: 8, digital: 5, zone: 5, lang: 8, super: 8, relay: 5, si: 5, other: 2, excl: [1,1,1,1,1] },
    // Rejet with valid exclusion (score < 50)
    { diploma: 5, campaign: 5, digital: 5, zone: 5, lang: 5, super: 5, relay: 0, si: 0, other: 0, excl: [1,1,1,1,1] },
    { diploma: 5, campaign: 5, digital: 5, zone: 3, lang: 5, super: 3, relay: 3, si: 0, other: 0, excl: [1,1,1,1,1] },
    // Rejet with invalid exclusion
    { diploma: 10, campaign: 15, digital: 10, zone: 8, lang: 8, super: 8, relay: 5, si: 5, other: 3, excl: [1,0,1,1,1] },
    { diploma: 8, campaign: 10, digital: 8, zone: 5, lang: 8, super: 5, relay: 5, si: 3, other: 2, excl: [0,0,1,1,0] },
    { diploma: 5, campaign: 5, digital: 5, zone: 5, lang: 5, super: 5, relay: 0, si: 0, other: 0, excl: [1,1,0,1,1] },
    { diploma: 10, campaign: 20, digital: 15, zone: 10, lang: 10, super: 10, relay: 10, si: 5, other: 5, excl: [1,1,1,0,1] },
    { diploma: 10, campaign: 15, digital: 10, zone: 8, lang: 8, super: 8, relay: 5, si: 5, other: 3, excl: [0,1,1,1,1] },
  ];

  for (let i = 0; i < demoNames.length; i++) {
    const demo = demoNames[i];
    const profile = scoreProfiles[i];
    const c = {
      cvWithReferences: profile.excl[0],
      motivationLetter: profile.excl[1],
      diplomaCopy: profile.excl[2],
      requiredDocs: profile.excl[3],
      validZoneSante: profile.excl[4],
      diplomaScore: profile.diploma,
      campaignExpScore: profile.campaign,
      digitalSkillsScore: profile.digital,
      zoneKnowledgeScore: profile.zone,
      languageScore: profile.lang,
      supervisionScore: profile.super,
      communityRelayScore: profile.relay,
      siAdsScore: profile.si,
      otherFieldExpScore: profile.other,
    };
    const scoring = computeScoring(c);
    
    await connection.execute(
      `INSERT INTO candidates (externalId, source, fullName, gender, zoneSante, phonePrimary,
        cvWithReferences, motivationLetter, diplomaCopy, requiredDocs, validZoneSante,
        diplomaScore, campaignExpScore, digitalSkillsScore, zoneKnowledgeScore, languageScore, supervisionScore,
        communityRelayScore, siAdsScore, otherFieldExpScore,
        exclusionScore, exclusionOk, essentialScore, desirableScore, totalScore, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        3003 + i, "Physique", demo.name, demo.gender, demo.zone, demo.phone,
        c.cvWithReferences, c.motivationLetter, c.diplomaCopy, c.requiredDocs, c.validZoneSante,
        c.diplomaScore, c.campaignExpScore, c.digitalSkillsScore, c.zoneKnowledgeScore, c.languageScore, c.supervisionScore,
        c.communityRelayScore, c.siAdsScore, c.otherFieldExpScore,
        scoring.exclusionScore, scoring.exclusionOk, scoring.essentialScore,
        scoring.desirableScore, scoring.totalScore, scoring.status,
      ]
    );
    console.log(`Inserted demo: ${demo.name} (Score: ${scoring.totalScore}, Status: ${scoring.status})`);
  }

  console.log("\nSeed complete!");
  await connection.end();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
