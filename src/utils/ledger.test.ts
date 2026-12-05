import test from "node:test";
import assert from "node:assert/strict";
import {
  ADMIN_PERMISSIONS,
  DEFAULT_MEMBER_PERMISSIONS,
  INITIAL_ENTRIES,
  INITIAL_MEMBERS,
  buildGrantClaim,
  buildQrMatrix,
  buildReportText,
  buildWhatsAppShareUrl,
  computeMemberBreakdown,
  computeTotals,
  createInviteCode,
  decodeQrPayload,
  encodeQrPayload,
  extractSafeAmount,
  filterEntries,
  formatPKR,
  getNextMonthKeyAndLabel,
  getNextUrduMonthLabel,
  parseUrduSpokenNumber,
  parseVoiceCommand,
  sanitizeText,
} from "./ledger";

test("computeTotals calculates jama, kharcha, and baqi accurately", () => {
  const totals = computeTotals(INITIAL_ENTRIES);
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

test("buildQrMatrix produces deterministic 17x17 matrix with finder patterns", () => {
  const m1 = buildQrMatrix("SB-FAM-8821");
  const m2 = buildQrMatrix("SB-FAM-8821");
  assert.equal(m1.length, 17);
  assert.equal(m1[0].length, 17);
  assert.deepEqual(m1, m2);
  assert.equal(m1[0][0], true);
  assert.equal(m1[2][2], true);
  assert.equal(m1[1][1], true);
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
  const breakdown = computeMemberBreakdown(INITIAL_ENTRIES);
  assert.ok(breakdown.length >= 4);
  const walid = breakdown.find((b) => b.memberName === "والد صاحب");
  assert.ok(walid);
  assert.equal(walid.kharcha, 24500);

  const searchRes = filterEntries(INITIAL_ENTRIES, "kharcha", "گروسری", "والد صاحب");
  assert.equal(searchRes.length, 1);
  assert.equal(searchRes[0].id, "3");
});

test("buildReportText and buildWhatsAppShareUrl generate valid output", () => {
  const report = buildReportText("baqi", "نومبر 2026", INITIAL_ENTRIES);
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
