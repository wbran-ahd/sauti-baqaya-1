import test from "node:test";
import assert from "node:assert/strict";
import {
  ADMIN_PERMISSIONS,
  DEFAULT_MEMBER_PERMISSIONS,
  buildGrantClaim,
  buildReportText,
  buildWhatsAppShareUrl,
  computeMemberBreakdown,
  computeTotals,
  createInviteCode,
  decodeQrPayload,
  encodeQrPayload,
  exportLedgerCsv,
  extractSafeAmount,
  filterEntries,
  formatPKR,
  getNextMonthKeyAndLabel,
  getNextUrduMonthLabel,
  parseUrduSpokenNumber,
  detectMemberFromList,
  parseVoiceCommand,
  sanitizeText,
} from "./ledger";
import { INITIAL_ENTRIES, INITIAL_MEMBERS } from "../../test/fixtures/ledgerFixtures";

// Local test seed derived from the former shipped demo data. It exists only in
// tests so the demo-centred assertions stay meaningful while the runtime demo
// seed stays empty (INITIAL_ENTRIES = []).
const DEMO_ENTRIES = [
  {
    id: "1",
    type: "jama" as const,
    title: "سعودیہ سے ماہانہ رقم منتقلی",
    amount: 85000,
    memberName: "بڑے بھائی (سعودیہ)",
    dateTime: "20 نومبر، شام 4:15",
    note: "گھر کے ماہانہ اخراجات اور راشن کے لیے بھیجے",
    createdAtMs: 1700496900000,
  },
  {
    id: "2",
    type: "jama" as const,
    title: "تنخواہ / ذاتی جمع",
    amount: 65000,
    memberName: "نبیل",
    dateTime: "18 نومبر، دوپہر 1:30",
    note: "اس مہینے کی تنخواہ میں سے گھر کے کھاتے میں جمع",
    createdAtMs: 1700314200000,
  },
  {
    id: "3",
    type: "kharcha" as const,
    title: "ماہانہ گروسری اور راشن",
    amount: 24500,
    memberName: "والد صاحب",
    dateTime: "20 نومبر، شام 6:05",
    note: "آٹا، چاول، گھی اور کچن کا سامان خریدا",
    createdAtMs: 1700503500000,
  },
  {
    id: "4",
    type: "kharcha" as const,
    title: "بجلی و گیس کے بل",
    amount: 14800,
    memberName: "چھوٹا بھائی",
    dateTime: "19 نومبر، صبح 11:20",
    note: "دیے گئے پیسوں میں سے گھر کے بل ادا کیے",
    createdAtMs: 1700392800000,
  },
  {
    id: "5",
    type: "kharcha" as const,
    title: "دوائیاں اور کلینک",
    amount: 6200,
    memberName: "وائف",
    dateTime: "17 نومبر، رات 8:40",
    note: "امی جان کی ماہانہ دوائیاں منگوائیں",
    createdAtMs: 1700253600000,
  },
];

test("computeTotals calculates jama, kharcha, and baqi accurately", () => {
  const totals = computeTotals(DEMO_ENTRIES);
  assert.equal(totals.totalJama, 150000);
  assert.equal(totals.totalKharcha, 45500);
  assert.equal(totals.totalBaqi, 104500);
});

test("extractSafeAmount parses comma-separated, Urdu digits, and spoken numbers", () => {
  assert.equal(extractSafeAmount("چھوٹے بھائی نے 3,200 روپے خرچ کیے"), 3200);
  assert.equal(extractSafeAmount("بڑے بھائی نے 50000 روپے جمع کروائے"), 50000);
  assert.equal(extractSafeAmount("پانچ ہزار دو سو پچاس روپے راشن"), 5250);
  assert.equal(extractSafeAmount("ڈیڑھ لاکھ تنخواہ جمع"), 150000);
  assert.equal(extractSafeAmount("5 hazar bijli bill"), 5000);
  assert.equal(extractSafeAmount("۵۰۰۰ روپے"), 5000);
  assert.equal(extractSafeAmount("کوئی رقم نہیں", 2500), 2500);
  assert.equal(extractSafeAmount("999999999999", 2500), 2500);
});

test("parseUrduSpokenNumber handles fractional and compound Urdu numbers", () => {
  assert.equal(parseUrduSpokenNumber("پچیس ہزار"), 25000);
  assert.equal(parseUrduSpokenNumber("ڈھائی سو"), 250);
  assert.equal(parseUrduSpokenNumber("2.5 lakh"), 250000);
});

test("parseUrduSpokenNumber parses lakh and hazar compounds deterministically", () => {
  assert.equal(parseUrduSpokenNumber("5 lakh 52 hazar"), 552000);
  assert.equal(parseUrduSpokenNumber("پانچ لاکھ باون ہزار"), 552000);
  assert.equal(parseUrduSpokenNumber("دو لاکھ پانچ ہزار"), 205000);
  assert.equal(parseUrduSpokenNumber("5 hazar 500"), 5500);
  assert.equal(extractSafeAmount("پانچ لاکھ باون ہزار روپے جمع"), 552000);
});

test("exportLedgerCsv fixes the header order and escapes formula-like cells", () => {
  const csv = exportLedgerCsv(
    [
      {
        id: "e1",
        type: "kharcha",
        title: "=SUM(A1)",
        amount: 1000,
        memberName: 'نبیل "خاص"',
        dateTime: "20 نومبر",
        note: "a,b",
      },
    ],
    []
  );
  const lines = csv.split("\n");
  assert.equal(lines[0], "\uFEFFType,Amount (PKR),Member,Title,Date,Note");
  assert.ok(!csv.includes("тим"));
  assert.ok(lines[1].includes("'=SUM(A1)"));
  assert.ok(lines[1].includes('"نبیل ""خاص"""'));
  assert.ok(lines[1].includes('"a,b"'));
});

test("exportLedgerCsv neutralizes +, -, @, tab and CR formula starters", () => {
  const csv = exportLedgerCsv(
    [
      {
        id: "e1",
        type: "kharcha",
        title: "+SUM(1,1)",
        amount: 10,
        memberName: "A",
        dateTime: "d",
        note: "",
      },
      {
        id: "e2",
        type: "kharcha",
        title: "-1+1",
        amount: 10,
        memberName: "A",
        dateTime: "d",
        note: "",
      },
      {
        id: "e3",
        type: "kharcha",
        title: "@cmd",
        amount: 10,
        memberName: "A",
        dateTime: "d",
        note: "",
      },
      {
        id: "e4",
        type: "kharcha",
        title: "\t=1",
        amount: 10,
        memberName: "A",
        dateTime: "d",
        note: "",
      },
      {
        id: "e5",
        type: "kharcha",
        title: "\r=1",
        amount: 10,
        memberName: "A",
        dateTime: "d",
        note: "",
      },
    ],
    []
  );
  assert.ok(csv.includes("\"'+SUM(1,1)\""));
  assert.ok(csv.includes("\"'-1+1\""));
  assert.ok(csv.includes("\"'@cmd\""));
  assert.ok(csv.includes("\"'\t=1\""));
  assert.ok(csv.includes("\"'\r=1\""));
});

test("parseVoiceCommand detects type, amount, member, and category", () => {
  const jamaRes = parseVoiceCommand(
    "بڑے بھائی نے سعودیہ سے 50000 روپے جمع کروائے"
  );
  assert.ok(jamaRes);
  assert.equal(jamaRes.detectedType, "jama");
  assert.equal(jamaRes.detectedMember, "بڑے بھائی (سعودیہ)");
  assert.equal(jamaRes.extractedAmount, 50000);
  assert.equal(jamaRes.detectedCategory, "تنخواہ / رقم");

  const kharchaRes = parseVoiceCommand(
    "چھوٹے بھائی نے تین ہزار دو سو روپے پھل اور سبزی پر خرچ کیے"
  );
  assert.ok(kharchaRes);
  assert.equal(kharchaRes.detectedType, "kharcha");
  assert.equal(kharchaRes.detectedMember, "چھوٹا بھائی");
  assert.equal(kharchaRes.extractedAmount, 3200);
  assert.equal(kharchaRes.detectedCategory, "راشن و کچن");

  assert.equal(parseVoiceCommand("   "), null);
});

test("parseVoiceCommand never invents an amount (no phantom 2500)", () => {
  const res = parseVoiceCommand("چھوٹے بھائی نے راشن پر خرچ کیے");
  assert.ok(res);
  assert.equal(res.extractedAmount, 0);
  assert.equal(res.detectedType, "kharcha");
});

test("parseVoiceCommand does not invent a member when none was spoken", () => {
  const res = parseVoiceCommand("5000 روپے راشن پر خرچ");
  assert.ok(res);
  assert.equal(res.detectedMember, "");
  assert.equal(res.extractedAmount, 5000);
  assert.equal(res.detectedType, "kharcha");
});

test("sanitizeText strips angle brackets and truncates cleanly", () => {
  assert.equal(
    sanitizeText("  <script>hello</script>  ", 50),
    "scripthello/script"
  );
  assert.equal(sanitizeText("abcdef", 3), "abc");
});

test("formatPKR formats positive and negative PKR values", () => {
  assert.equal(formatPKR(104500), "Rs. 104,500");
  assert.equal(formatPKR(-5000), "-Rs. 5,000");
});

test("getNextUrduMonthLabel and getNextMonthKeyAndLabel roll over month and year properly", () => {
  assert.equal(getNextUrduMonthLabel("نومبر 2026"), "دسمبر 2026");
  assert.equal(getNextUrduMonthLabel("دسمبر 2026"), "جنوری 2027");
  assert.deepEqual(getNextMonthKeyAndLabel("2026-11", "نومبر 2026"), {
    monthKey: "2026-12",
    label: "دسمبر 2026",
  });
  assert.deepEqual(getNextMonthKeyAndLabel("2026-12", "دسمبر 2026"), {
    monthKey: "2027-01",
    label: "جنوری 2027",
  });
});

test("encodeQrPayload and decodeQrPayload round-trip member permissions and invite code", () => {
  const member = {
    ...INITIAL_MEMBERS[1],
    permissions: {
      ...DEFAULT_MEMBER_PERMISSIONS,
      canAddJama: false,
      canEditEntries: true,
      canDeleteEntries: false,
    },
  };
  const encoded = encodeQrPayload(member, "fam123");
  const decoded = decodeQrPayload(encoded);
  assert.ok(decoded);
  assert.equal(decoded.code, "SB-FAM-4109");
  assert.equal(decoded.familyId, "fam123");
  assert.equal(decoded.name, "والد صاحب");
  assert.equal(decoded.permissions?.canAddJama, false);
  assert.equal(decoded.permissions?.canEditEntries, true);
  assert.equal(decoded.permissions?.canDeleteEntries, false);

  const plain = decodeQrPayload("sb-fam-9304");
  assert.deepEqual(plain, { code: "SB-FAM-9304" });
  assert.equal(decodeQrPayload("bad"), null);
  assert.ok(ADMIN_PERMISSIONS.canDeleteEntries);
});

test("computeMemberBreakdown and filterEntries aggregate and filter accurately", () => {
  const breakdown = computeMemberBreakdown(DEMO_ENTRIES);
  assert.ok(breakdown.length >= 4);
  const walid = breakdown.find((b) => b.memberName === "والد صاحب");
  assert.ok(walid);
  assert.equal(walid.kharcha, 24500);

  const searchRes = filterEntries(DEMO_ENTRIES, "kharcha", "گروسری", "والد صاحب");
  assert.equal(searchRes.length, 1);
  assert.equal(searchRes[0].id, "3");
});

test("buildReportText and buildWhatsAppShareUrl generate valid output", () => {
  const report = buildReportText("baqi", "نومبر 2026", DEMO_ENTRIES);
  assert.match(report, /Rs\. 150,000/);
  assert.match(report, /Rs\. 45,500/);
  assert.match(report, /Rs\. 104,500/);

  const url = buildWhatsAppShareUrl(report);
  assert.ok(url.startsWith("https://wa.me/?text="));
});

test("createInviteCode issues unguessable, well-formed codes that are not demo codes", () => {
  const shipped = new Set(INITIAL_MEMBERS.map((m) => m.inviteCode));
  const seen = new Set<string>();

  for (let i = 0; i < 200; i++) {
    const code = createInviteCode();
    assert.match(code, /^SB-FAM-[A-Z0-9]{8}$/);
    assert.equal(code, code.toUpperCase());
    assert.ok(!shipped.has(code), `generated a shipped demo code: ${code}`);
    // The code must survive the QR round-trip the app relies on.
    assert.deepEqual(decodeQrPayload(code), { code });
    seen.add(code);
  }

  // 200 draws should be unique; collisions here would mean weak randomness.
  assert.equal(seen.size, 200);
});

test("buildGrantClaim builds the exact Firestore grant payload", () => {
  const claim = buildGrantClaim(
    {
      familyId: "owner-uid-001",
      ownerUid: "owner-uid-001",
      memberId: "mem-walid",
      inviteCode: "sb-fam-4109",
      memberName: "والد صاحب",
      permissions: { ...DEFAULT_MEMBER_PERMISSIONS, canEditEntries: true },
    },
    "member-uid-002"
  );

  assert.ok(claim);
  assert.deepEqual(claim, {
    memberUid: "member-uid-002",
    familyId: "owner-uid-001",
    ownerUid: "owner-uid-001",
    memberId: "mem-walid",
    inviteCode: "SB-FAM-4109",
    memberName: "والد صاحب",
    permissions: { ...DEFAULT_MEMBER_PERMISSIONS, canEditEntries: true },
    active: true,
  });
});

test("buildGrantClaim normalizes missing permissions and falls back to safe defaults", () => {
  const claim = buildGrantClaim(
    {
      familyId: "owner-uid-001",
      inviteCode: "sb-fam-9304",
      memberName: "<b>چھوٹا بھائی</b>",
      permissions: { canViewJama: false },
    },
    "member-uid-003"
  );

  assert.ok(claim);
  assert.equal(claim?.ownerUid, "owner-uid-001");
  assert.equal(claim?.inviteCode, "SB-FAM-9304");
  assert.equal(claim?.memberName, "bچھوٹا بھائی/b");
  assert.equal(claim?.permissions.canViewJama, false);
  assert.equal(claim?.permissions.canAddJama, DEFAULT_MEMBER_PERMISSIONS.canAddJama);
  assert.equal(claim?.permissions.canDownloadReport, DEFAULT_MEMBER_PERMISSIONS.canDownloadReport);
});

test("buildGrantClaim rejects payloads without a usable uid or family", () => {
  const invite = {
    familyId: "owner-uid-001",
    inviteCode: "SB-FAM-4109",
    memberId: "mem-walid",
    memberName: "والد صاحب",
  };

  assert.equal(buildGrantClaim(invite, ""), null);
  assert.equal(buildGrantClaim(invite, "bad uid!"), null);
  assert.equal(buildGrantClaim({ ...invite, familyId: "" }, "member-uid-002"), null);
  assert.equal(
    buildGrantClaim({ ...invite, familyId: "../other/family" }, "member-uid-002"),
    null
  );
  assert.equal(buildGrantClaim(null, "member-uid-002"), null);
  assert.equal(buildGrantClaim(invite, "member-uid-002")?.memberName, "والد صاحب");
});

test("amount selection prefers the rupee amount over counts, dates and times", () => {
  const cases: Array<[string, number]> = [
    ["چھوٹے بھائی نے 2 بوری راشن پر 3500 روپے خرچ کیے", 3500],
    ["5 بجے 3500 روپے راشن پر خرچ کیے", 3500],
    ["23 تاریخ کو 3500 روپے خرچ کیے", 3500],
    ["2 کلو 3500 روپے", 3500],
    ["دو کلو تین ہزار روپے", 3000],
    ["3500 روپے 2 بوری", 3500],
    ["Rs. 5000 rashan", 5000],
  ];
  for (const [text, amount] of cases) {
    assert.equal(extractSafeAmount(text, 0), amount, text);
    assert.equal(parseVoiceCommand(text)?.extractedAmount, amount, text);
  }
});

test("a sentence with only a count never becomes a rupee amount", () => {
  assert.equal(parseUrduSpokenNumber("دو کلو"), null);
  assert.equal(parseUrduSpokenNumber("2 بوری"), null);
  assert.equal(extractSafeAmount("2 بوری", 0), 0);
});

test("multipliers compose generically: thousand, crore, sava, pone, derh", () => {
  assert.equal(parseUrduSpokenNumber("5 lakh 52 thousand"), 552000);
  assert.equal(parseUrduSpokenNumber("ایک کروڑ روپے"), 10000000);
  assert.equal(parseUrduSpokenNumber("1 crore 50 lakh"), 15000000);
  assert.equal(parseUrduSpokenNumber("سوا دو ہزار"), 2250);
  assert.equal(parseUrduSpokenNumber("پونے دو ہزار"), 1750);
  assert.equal(parseUrduSpokenNumber("ڈیڑھ ہزار"), 1500);
  assert.equal(parseUrduSpokenNumber("ساڑھے تین ہزار"), 3500);
  assert.equal(parseUrduSpokenNumber("پانچ سو اور دو ہزار"), 2500);
});

test("doubtful dictionary words are not silently treated as numbers", () => {
  assert.equal(parseUrduSpokenNumber("asar"), null);
  assert.equal(parseUrduSpokenNumber("baech"), null);
});

test("detectMemberFromList matches only real member names", () => {
  const names = ["نبیل", "علی رضا", "فاطمہ"];
  assert.equal(detectMemberFromList("علی رضا نے 5000 روپے دیے", names), "علی رضا");
  assert.equal(detectMemberFromList("کسی نے 5000 روپے دیے", names), "");
  assert.equal(detectMemberFromList("FATIMAH ne 5000 diye", []), "");
});
