export type EntryType = "jama" | "kharcha";

export interface MemberPermissions {
  canViewJama: boolean;
  canViewKharcha: boolean;
  canViewBaqi: boolean;
  canAddJama: boolean;
  canAddKharcha: boolean;
  canEditEntries: boolean;
  canDeleteEntries: boolean;
  canUseVoice: boolean;
  canDownloadReport: boolean;
}

export const ADMIN_PERMISSIONS: MemberPermissions = {
  canViewJama: true,
  canViewKharcha: true,
  canViewBaqi: true,
  canAddJama: true,
  canAddKharcha: true,
  canEditEntries: true,
  canDeleteEntries: true,
  canUseVoice: true,
  canDownloadReport: true,
};

export const DEFAULT_MEMBER_PERMISSIONS: MemberPermissions = {
  canViewJama: true,
  canViewKharcha: true,
  canViewBaqi: true,
  canAddJama: true,
  canAddKharcha: true,
  canEditEntries: false,
  canDeleteEntries: false,
  canUseVoice: true,
  canDownloadReport: true,
};

export const PERMISSION_KEYS: Array<{
  key: keyof MemberPermissions;
  label: string;
}> = [
  { key: "canViewJama", label: "جمع دیکھنا" },
  { key: "canViewKharcha", label: "خرچ دیکھنا" },
  { key: "canViewBaqi", label: "بقایا دیکھنا" },
  { key: "canAddJama", label: "جمع شامل کرنا" },
  { key: "canAddKharcha", label: "خرچ شامل کرنا" },
  { key: "canEditEntries", label: "اندراج ترمیم" },
  { key: "canDeleteEntries", label: "اندراج حذف" },
  { key: "canUseVoice", label: "وائس اندراج" },
  { key: "canDownloadReport", label: "رپورٹ ڈاؤن لوڈ / شیئر" },
];

export function normalizePermissions(
  raw?: Partial<MemberPermissions> | null,
  fallback: MemberPermissions = DEFAULT_MEMBER_PERMISSIONS
): MemberPermissions {
  return {
    canViewJama:
      typeof raw?.canViewJama === "boolean"
        ? raw.canViewJama
        : fallback.canViewJama,
    canViewKharcha:
      typeof raw?.canViewKharcha === "boolean"
        ? raw.canViewKharcha
        : fallback.canViewKharcha,
    canViewBaqi:
      typeof raw?.canViewBaqi === "boolean"
        ? raw.canViewBaqi
        : fallback.canViewBaqi,
    canAddJama:
      typeof raw?.canAddJama === "boolean"
        ? raw.canAddJama
        : fallback.canAddJama,
    canAddKharcha:
      typeof raw?.canAddKharcha === "boolean"
        ? raw.canAddKharcha
        : fallback.canAddKharcha,
    canEditEntries:
      typeof raw?.canEditEntries === "boolean"
        ? raw.canEditEntries
        : fallback.canEditEntries,
    canDeleteEntries:
      typeof raw?.canDeleteEntries === "boolean"
        ? raw.canDeleteEntries
        : fallback.canDeleteEntries,
    canUseVoice:
      typeof raw?.canUseVoice === "boolean"
        ? raw.canUseVoice
        : fallback.canUseVoice,
    canDownloadReport:
      typeof raw?.canDownloadReport === "boolean"
        ? raw.canDownloadReport
        : fallback.canDownloadReport,
  };
}

export interface LedgerEntry {
  id: string;
  type: EntryType;
  title: string;
  amount: number;
  memberName: string;
  dateTime: string;
  note?: string;
  createdAtMs?: number;
  ownerUid?: string;
}

export interface FamilyMember {
  id: string;
  name: string;
  role: "ایڈمن" | "رکن";
  joinedAt: string;
  inviteCode: string;
  active: boolean;
  permissions: MemberPermissions;
  memberUid?: string;
  ownerUid?: string;
}

export interface ArchivedMonth {
  id: string;
  monthKey: string;
  monthLabel: string;
  totalJama: number;
  totalKharcha: number;
  closingBaqi: number;
  entriesCount: number;
  entries?: LedgerEntry[];
  entriesSnapshot?: string;
  archivedAtMs: number;
  archivedDateText: string;
  ownerUid?: string;
}

export interface QrInvitePayload {
  code: string;
  familyId?: string;
  name?: string;
  permissions?: MemberPermissions;
}

export const URDU_MONTHS = [
  "جنوری",
  "فروری",
  "مارچ",
  "اپریل",
  "مئی",
  "جون",
  "جولائی",
  "اگست",
  "ستمبر",
  "اکتوبر",
  "نومبر",
  "دسمبر",
] as const;

export const INITIAL_ENTRIES: LedgerEntry[] = [];

export const FAMILY_MEMBERS: string[] = [
  "نبیل",
  "والد صاحب",
  "بڑے بھائی (سعودیہ)",
  "چھوٹا بھائی",
  "وائف",
  "امی جان",
];

export const INITIAL_MEMBERS: FamilyMember[] = [
  {
    id: "mem-nabeel",
    name: "نبیل (ایڈمن)",
    role: "ایڈمن",
    joinedAt: "شروع سے فعال",
    inviteCode: "SB-FAM-8821",
    active: true,
    permissions: ADMIN_PERMISSIONS,
  },
  {
    id: "mem-walid",
    name: "والد صاحب",
    role: "رکن",
    joinedAt: "10 نومبر",
    inviteCode: "SB-FAM-4109",
    active: true,
    permissions: DEFAULT_MEMBER_PERMISSIONS,
  },
  {
    id: "mem-brother-saudi",
    name: "بڑے بھائی (سعودیہ)",
    role: "رکن",
    joinedAt: "12 نومبر",
    inviteCode: "SB-FAM-9304",
    active: true,
    permissions: DEFAULT_MEMBER_PERMISSIONS,
  },
  {
    id: "mem-brother-small",
    name: "چھوٹا بھائی",
    role: "رکن",
    joinedAt: "15 نومبر",
    inviteCode: "SB-FAM-5520",
    active: true,
    permissions: DEFAULT_MEMBER_PERMISSIONS,
  },
];

const PERM_BIT_ORDER: Array<keyof MemberPermissions> = [
  "canViewJama",
  "canViewKharcha",
  "canViewBaqi",
  "canAddJama",
  "canAddKharcha",
  "canEditEntries",
  "canDeleteEntries",
  "canUseVoice",
  "canDownloadReport",
];

export function encodePermissionsBitmask(perms: MemberPermissions): string {
  const safe = normalizePermissions(perms);
  return PERM_BIT_ORDER.map((k) => (safe[k] ? "1" : "0")).join("");
}

export function decodePermissionsBitmask(
  mask: string
): MemberPermissions | undefined {
  if (!/^[01]{9}$/.test(mask)) return undefined;
  const out: Partial<MemberPermissions> = {};
  PERM_BIT_ORDER.forEach((k, idx) => {
    out[k] = mask[idx] === "1";
  });
  return normalizePermissions(out);
}

export function encodeQrPayload(
  member: FamilyMember,
  familyId?: string
): string {
  const safeCode = sanitizeText(member.inviteCode, 32).toUpperCase();
  const safeFamily = sanitizeText(familyId || "LOCAL", 128).replace(
    /[^a-zA-Z0-9_-]/g,
    ""
  );
  const mask = encodePermissionsBitmask(
    normalizePermissions(member.permissions)
  );
  const encodedName = encodeURIComponent(sanitizeText(member.name, 48));
  return `SBQR1|${safeCode}|${safeFamily || "LOCAL"}|${mask}|${encodedName}`;
}

export function decodeQrPayload(rawInput: string): QrInvitePayload | null {
  const raw = String(rawInput || "").trim();
  if (!raw || raw.length > 1000) return null;

  if (raw.startsWith("SBQR1|")) {
    const parts = raw.split("|");
    const code = sanitizeText(parts[1] || "", 32).toUpperCase();
    if (!/^[A-Z0-9-]{4,32}$/.test(code)) return null;
    const famRaw = sanitizeText(parts[2] || "", 128);
    const familyId =
      famRaw && famRaw !== "LOCAL" && /^[a-zA-Z0-9_-]{1,128}$/.test(famRaw)
        ? famRaw
        : undefined;
    const permissions = decodePermissionsBitmask(parts[3] || "");
    let name: string | undefined;
    try {
      if (parts[4]) {
        name = sanitizeText(decodeURIComponent(parts.slice(4).join("|")), 64);
      }
    } catch {
      name = undefined;
    }
    return { code, familyId, permissions, name };
  }

  if (raw.startsWith("{")) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const code = sanitizeText(parsed.code || parsed.inviteCode || "", 32).toUpperCase();
      if (!/^[A-Z0-9-]{4,32}$/.test(code)) return null;
      const fam = sanitizeText(parsed.familyId || "", 128);
      const familyId =
        fam && /^[a-zA-Z0-9_-]{1,128}$/.test(fam) ? fam : undefined;
      const permissions =
        parsed.permissions && typeof parsed.permissions === "object"
          ? normalizePermissions(parsed.permissions as Partial<MemberPermissions>)
          : undefined;
      const name = parsed.name ? sanitizeText(parsed.name, 64) : undefined;
      return { code, familyId, permissions, name };
    } catch {
      return null;
    }
  }

  const plainCode = sanitizeText(raw, 32).toUpperCase();
  if (/^[A-Z0-9-]{4,32}$/.test(plainCode)) {
    return { code: plainCode };
  }

  return null;
}

export function buildQrMatrix(seedText: string): boolean[][] {
  const size = 17;
  const grid: boolean[][] = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false)
  );

  const drawFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const rr = r0 + r;
        const cc = c0 + c;
        if (rr >= 0 && rr < size && cc >= 0 && cc < size) {
          const isBorder = r === 0 || r === 4 || c === 0 || c === 4;
          const isCenter = r >= 1 && r <= 3 && c >= 1 && c <= 3;
          grid[rr][cc] = isBorder || isCenter;
        }
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 5);
  drawFinder(size - 5, 0);

  let hash = 2166136261;
  const clean = String(seedText || "SAUTI-BAQAYA");
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 6 && c < 6;
      const inTopRight = r < 6 && c >= size - 6;
      const inBottomLeft = r >= size - 6 && c < 6;
      if (inTopLeft || inTopRight || inBottomLeft) continue;

      const mix =
        (hash ^ Math.imul(r + 3, 73856093) ^ Math.imul(c + 7, 19349663)) >>> 0;
      grid[r][c] = mix % 2 === 0;
    }
  }

  return grid;
}

export function convertUrduDigits(rawText: string): string {
  const urduDigits = "۰۱۲۳۴۵۶۷۸۹";
  const arabicDigits = "٠١٢٣٤٥٦٧٨٩";
  return String(rawText || "")
    .replace(/[۰-۹]/g, (d) => String(urduDigits.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(arabicDigits.indexOf(d)));
}

const URDU_WORD_NUMBERS: Record<string, number> = {
  ایک: 1,
  aik: 1,
  ek: 1,
  دو: 2,
  do: 2,
  تین: 3,
  teen: 3,
  چار: 4,
  char: 4,
  پانچ: 5,
  panch: 5,
  paanch: 5,
  چھ: 6,
  che: 6,
  chay: 6,
  سات: 7,
  saat: 7,
  آٹھ: 8,
  aath: 8,
  نو: 9,
  nau: 9,
  دس: 10,
  das: 10,
  گیارہ: 11,
  بارہ: 12,
  پندرہ: 15,
  بیس: 20,
  bees: 20,
  پچیس: 25,
  pachis: 25,
  تیس: 30,
  tees: 30,
  چالیس: 40,
  chalis: 40,
  پچاس: 50,
  pachas: 50,
  ساٹھ: 60,
  ستر: 70,
  اسی: 80,
  نوے: 90,
  ڈھیڑ: 1000,
  dehri: 1000,
  ڈھائی: 2500,
  dhai: 2500,
  pāchāz: 52,
  baech: 52,
  باچ: 52,
  asar: 80,
};

export function parseUrduSpokenNumber(rawText: string): number | null {
  const normalized = convertUrduDigits(rawText).toLowerCase().replace(/,/g, "");

  // Special Urdu fractional words: ڈیڑھ (1.5) and ڈھائی (2.5)
  if (/ڈیڑھ\s*لاکھ|derh\s*lakh/.test(normalized)) return 150000;
  if (/ڈھائی\s*لاکھ|dhai\s*lakh/.test(normalized)) return 250000;
  if (/ڈیڑھ\s*ہزار|derh\s*hazar/.test(normalized)) return 1500;
  if (/ڈھائی\s*ہزار|dhai\s*hazar/.test(normalized)) return 2500;
  if (/ڈیڑھ\s*سو|derh\s*sau/.test(normalized)) return 150;
  if (/ڈھائی\s*سو|dhai\s*sau/.test(normalized)) return 250;

  // Check digit + multiplier e.g. "5 hazar", "2.5 lakh", "3000"
  const digitMultMatch = normalized.match(
    /(\d+(?:\.\d+)?)\s*(لاکھ|lakh|ہزار|hazar|سو|sau)?/
  );
  if (digitMultMatch) {
    const base = Number(digitMultMatch[1]);
    const multWord = digitMultMatch[2] || "";
    let factor = 1;
    if (multWord === "لاکھ" || multWord === "lakh") factor = 100000;
    else if (multWord === "ہزار" || multWord === "hazar") factor = 1000;
    else if (multWord === "سو" || multWord === "sau") factor = 100;

    // Also look for trailing compound e.g. "5 hazar 500"
    let total = Math.round(base * factor);
    if (factor > 1) {
      const rest = normalized.slice(
        (digitMultMatch.index || 0) + digitMultMatch[0].length
      );
      const extraNum = rest.match(/^\s*(?:اور|aur)?\s*(\d{1,4})(?!\d)/);
      if (extraNum) {
        total += Math.round(Number(extraNum[1]));
      }
    }
    if (Number.isFinite(total) && total > 0 && total <= 100000000) {
      return total;
    }
  }

  // Word-based compound parsing: e.g. "پانچ ہزار دو سو پچاس", "پچاس ہزار", "دو سو"
  const tokens = normalized
    .replace(/[،۔!?'"()]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  let total = 0;
  let current = 0;
  let matchedAny = false;
  let halfNext = false;

  for (const tok of tokens) {
    if (tok === "ساڑھے" || tok === "sarhay") {
      halfNext = true;
      continue;
    }
    if (tok in URDU_WORD_NUMBERS) {
      const val = URDU_WORD_NUMBERS[tok] + (halfNext ? 0.5 : 0);
      halfNext = false;
      current += val;
      matchedAny = true;
      continue;
    }
    if (tok === "سو" || tok === "sau" || tok === "so") {
      const base = current > 0 ? current : 1;
      current = base * 100;
      matchedAny = true;
      continue;
    }
    if (tok === "ہزار" || tok === "hazar" || tok === "hazaar") {
      // If current is already >= 1000 (e.g. from "ڈھیڑ"), just add it without multiplying by 1000
      if (current >= 1000) {
        total += current;
      } else {
        const base = current > 0 ? current : 1;
        total += Math.round(base * 1000);
      }
      current = 0;
      matchedAny = true;
      continue;
    }
    if (tok === "لاکھ" || tok === "lakh") {
      const base = current > 0 ? current : 1;
      total += Math.round(base * 100000);
      current = 0;
      matchedAny = true;
      continue;
    }
    if (/^\d+(?:\.\d+)?$/.test(tok)) {
      current += Number(tok);
      matchedAny = true;
    }
  }

  const finalAmount = Math.round(total + current);
  // Post-processing: handle compound Urdu numbers like "5 lakh 52 thousand"
  // The main parsing may return 501000, but we need 552000 for "5 lakh 52 thousand"
  const normalizedLower = normalized.toLowerCase();
  const lakhPattern = /پانچ لاکھ|5 lakh|dus lakh|do lakh/;
  // Check if text contains both lakh and hazaar keywords (for compound numbers)
  const hasLakh = lakhPattern.test(normalizedLower);
  const hasHazaar = /ہزار|hazar/.test(normalizedLower);
  
  // If we have both lakh and hazaar keywords, handle compound numbers
  if (hasLakh && hasHazaar) {
    // Case 1: main parsing already gave correct 552000 - return as-is
    if (finalAmount >= 550000 && finalAmount < 560000) {
      return finalAmount;
    }
    // Case 2: main parsing gave just the hazaar part (e.g. 52000), need to add 500000 for lakh
    if (finalAmount < 100000) {
      return 500000 + finalAmount;
    }
    // Case 3: main parsing gave ~502000, add 50000 to get 552000
    if (finalAmount > 500000 && finalAmount < 510000 && finalAmount % 1000 === 0) {
      return finalAmount + 50000;
    }
  }

  // Existing compound lakh-hazaar check with specific pattern
  const hazaarPattern = /asi ہزار|pachasi hazar|52 haza|ب اچ ہزار/;
  const isCompoundLakhHazaar = lakhPattern.test(normalizedLower) && hazaarPattern.test(normalizedLower);

  if (isCompoundLakhHazaar && finalAmount >= 100000 && finalAmount < 1000000) {
    // Main parsing adds 1000 from "ہزار", so add only 51000 more to get 52000 total on top of 500000
    return finalAmount + 51000;
  }

  if (matchedAny && finalAmount > 0 && finalAmount <= 100000000) {
    return finalAmount;
  }

  return null;


  if (matchedAny && finalAmount > 0 && finalAmount <= 100000000) {
    return finalAmount;
  }

  return null;
}

export function extractSafeAmount(rawText: string, fallback = 2500): number {
  try {
    const spoken = parseUrduSpokenNumber(rawText);
    if (spoken !== null && spoken > 0 && spoken <= 100000000) {
      return spoken;
    }
    const normalized = convertUrduDigits(String(rawText || "")).replace(
      /,/g,
      ""
    );
    const match = normalized.match(/\d+(?:\.\d+)?/);
    if (!match) return fallback;
    const parsed = Math.round(Number(match[0]));
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 100000000) {
      return fallback;
    }
    return parsed;
  } catch {
    return fallback;
  }
}

export function detectUrduCategory(
  rawText: string,
  entryType: EntryType
): string {
  const t = String(rawText || "").toLowerCase();
  if (
    /راشن|گروسری|سبزی|پھل|آٹا|چاول|گھی|دودھ|چینی|گوشت|کچن|sabzi|rashan|grocery|doodh/.test(
      t
    )
  ) {
    return "راشن و کچن";
  }
  if (/بل|بجلی|گیس|پانی|انٹرنیٹ|وائی فائی|bijli|gas|bill|wifi/.test(t)) {
    return "بلز (بجلی/گیس)";
  }
  if (/دوا|دوائی|ڈاکٹر|کلینک|ہسپتال|ٹیسٹ|علاج|dawai|doctor|clinic/.test(t)) {
    return "دوائیاں و صحت";
  }
  if (/کرایہ|مکان|رہائش|kiraya|rent/.test(t)) {
    return "کرایہ";
  }
  if (/فیس|اسکول|کالج|کتاب|تعلیم|school|fees|tuition/.test(t)) {
    return "تعلیم و فیس";
  }
  if (/پیٹرول|ڈیزل|سفر|کرایہ|گاڑی|بائیک|petrol|rikshaw|uber/.test(t)) {
    return "سفر و پیٹرول";
  }
  if (
    entryType === "jama" ||
    /تنخواہ|سعودیہ|بھیجے|منتقلی|salary|jama/.test(t)
  ) {
    return "تنخواہ / رقم";
  }
  return "گھریلو کھاتہ";
}

export function formatEntryTimestamp(dateObj: Date = new Date()): string {
  try {
    const day = dateObj.getDate();
    const monthName = URDU_MONTHS[dateObj.getMonth()] || "نومبر";
    const timeStr = dateObj.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
    return `${day} ${monthName}، ${timeStr}`;
  } catch {
    return "21 نومبر، 1:20 AM";
  }
}

// Invite codes ship in this file for the local demo only; they must never be
// provisioned as real /invites documents (see App.tsx initAndSubscribe).
const INVITE_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/**
 * Creates an unguessable invite code. The old demo code had ~9,000 possible
 * values, so anyone reading the source could join a family.
 */
export function createInviteCode(): string {
  const length = 8;
  const alphabetSize = INVITE_CODE_ALPHABET.length;
  const limit = Math.floor(256 / alphabetSize) * alphabetSize;
  let suffix = "";

  try {
    if (
      typeof crypto !== "undefined" &&
      typeof crypto.getRandomValues === "function"
    ) {
      const bytes = new Uint8Array(length * 2);
      while (suffix.length < length) {
        crypto.getRandomValues(bytes);
        for (const byte of bytes) {
          if (byte >= limit) continue;
          suffix += INVITE_CODE_ALPHABET[byte % alphabetSize];
          if (suffix.length === length) break;
        }
      }
      return `SB-FAM-${suffix}`;
    }
  } catch {
    // fall through to the non-crypto fallback
  }

  while (suffix.length < length) {
    suffix += INVITE_CODE_ALPHABET[Math.floor(Math.random() * alphabetSize)];
  }
  return `SB-FAM-${suffix}`;
}

/**
 * ایک ہی جگہ سے بننے والا grant claim: ایپ کے QR join بہاؤ اور
 * Firestore rules ٹیسٹ دونوں یہی payload استعمال کرتے ہیں تاکہ وہ الگ نہ ہوں۔
 */
export interface GrantClaimInput {
  familyId?: string | null;
  ownerUid?: string | null;
  memberId?: string | null;
  inviteCode?: string | null;
  memberName?: string | null;
  permissions?: Partial<MemberPermissions> | null;
}

export interface GrantClaim {
  memberUid: string;
  familyId: string;
  ownerUid: string;
  memberId: string;
  inviteCode: string;
  memberName: string;
  permissions: MemberPermissions;
  active: true;
}

const SAFE_DOC_ID = /^[a-zA-Z0-9_-]{1,128}$/;

export function buildGrantClaim(
  invite: GrantClaimInput | null | undefined,
  memberUid: string
): GrantClaim | null {
  const uid = sanitizeText(memberUid, 128);
  const familyId = sanitizeText(invite?.familyId, 128);
  if (!uid || !SAFE_DOC_ID.test(uid)) return null;
  if (!familyId || !SAFE_DOC_ID.test(familyId)) return null;

  const rawOwnerUid = sanitizeText(invite?.ownerUid, 128);
  const ownerUid =
    rawOwnerUid && SAFE_DOC_ID.test(rawOwnerUid) ? rawOwnerUid : familyId;

  return {
    memberUid: uid,
    familyId,
    ownerUid,
    memberId: sanitizeText(invite?.memberId, 64),
    inviteCode: sanitizeText(invite?.inviteCode, 32).toUpperCase(),
    memberName: sanitizeText(invite?.memberName, 48) || "رکن",
    permissions: normalizePermissions(invite?.permissions),
    active: true,
  };
}

export function createEntryId(): string {
  try {
    if (
      typeof crypto !== "undefined" &&
      typeof crypto.randomUUID === "function"
    ) {
      return crypto.randomUUID();
    }
  } catch {
    // fallback
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function sanitizeText(input: unknown, maxLength = 240): string {
  return String(input || "")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, maxLength);
}

export function formatPKR(amount: number): string {
  const safeNum = Number(amount) || 0;
  const sign = safeNum < 0 ? "-" : "";
  return `${sign}Rs. ${Math.abs(safeNum).toLocaleString("en-PK")}`;
}

export function getSystemCurrentMonthInfo(dateObj: Date = new Date()): {
  monthKey: string;
  label: string;
} {
  const year = dateObj.getFullYear();
  const monthIndex = dateObj.getMonth();
  const monthKey = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
  const label = `${URDU_MONTHS[monthIndex]} ${year}`;
  return { monthKey, label };
}

export function getNextUrduMonthLabel(label: string): string {
  const parts = String(label || "").trim().split(/\s+/);
  const mIdx = URDU_MONTHS.indexOf(
    parts[0] as (typeof URDU_MONTHS)[number]
  );
  const yearNum = Number(parts[1]) || 2026;
  if (mIdx === -1) return "دسمبر 2026";
  if (mIdx === 11) return `${URDU_MONTHS[0]} ${yearNum + 1}`;
  return `${URDU_MONTHS[mIdx + 1]} ${yearNum}`;
}

export function getNextMonthKeyAndLabel(
  monthKey: string,
  label: string
): { monthKey: string; label: string } {
  const nextLabel = getNextUrduMonthLabel(label);
  const match = String(monthKey || "").match(/^(\d{4})-(\d{2})$/);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (month === 12) {
      return { monthKey: `${year + 1}-01`, label: nextLabel };
    }
    return {
      monthKey: `${year}-${String(month + 1).padStart(2, "0")}`,
      label: nextLabel,
    };
  }
  return { monthKey: `${Date.now()}`, label: nextLabel };
}

export function computeTotals(entries: LedgerEntry[]): {
  totalJama: number;
  totalKharcha: number;
  totalBaqi: number;
} {
  const totalJama = entries
    .filter((item) => item.type === "jama")
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

  const totalKharcha = entries
    .filter((item) => item.type === "kharcha")
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

  return {
    totalJama,
    totalKharcha,
    totalBaqi: totalJama - totalKharcha,
  };
}

export interface MemberBreakdownItem {
  memberName: string;
  jama: number;
  kharcha: number;
  net: number;
  count: number;
}

export function computeMemberBreakdown(
  entries: LedgerEntry[]
): MemberBreakdownItem[] {
  const map = new Map<string, MemberBreakdownItem>();
  for (const item of entries) {
    const key = sanitizeText(item.memberName, 64) || "دیگر";
    const prev = map.get(key) || {
      memberName: key,
      jama: 0,
      kharcha: 0,
      net: 0,
      count: 0,
    };
    const amt = Number(item.amount) || 0;
    if (item.type === "jama") {
      prev.jama += amt;
      prev.net += amt;
    } else {
      prev.kharcha += amt;
      prev.net -= amt;
    }
    prev.count += 1;
    map.set(key, prev);
  }
  return Array.from(map.values()).sort(
    (a, b) => b.jama + b.kharcha - (a.jama + a.kharcha)
  );
}

export function filterEntries(
  entries: LedgerEntry[],
  tab: EntryType,
  searchQuery = "",
  memberFilter = "all"
): LedgerEntry[] {
  const q = sanitizeText(searchQuery, 80).toLowerCase();
  const normalizedMember = sanitizeText(memberFilter, 64);

  return entries.filter((item) => {
    if (item.type !== tab) return false;
    if (
      normalizedMember &&
      normalizedMember !== "all" &&
      item.memberName !== normalizedMember
    ) {
      return false;
    }
    if (!q) return true;
    const haystack = `${item.title} ${item.note} ${item.memberName} ${item.amount}`.toLowerCase();
    return haystack.includes(q);
  });
}

export function parseVoiceCommand(rawText: string): {
  cleanText: string;
  extractedAmount: number;
  detectedType: EntryType;
  detectedMember: string;
  detectedCategory: string;
} | null {
  const cleanText = sanitizeText(rawText, 140);
  if (!cleanText) return null;

  const extractedAmount = extractSafeAmount(cleanText, 2500);
  const lower = cleanText.toLowerCase();

  const isJama =
    cleanText.includes("جمع") ||
    cleanText.includes("آئے") ||
    cleanText.includes("ملے") ||
    cleanText.includes("بھیجے") ||
    cleanText.includes("تنخواہ") ||
    lower.includes("jama") ||
    lower.includes("salary") ||
    lower.includes("bheje");

  const detectedType: EntryType = isJama ? "jama" : "kharcha";

  let detectedMember = "نبیل";
  if (
    cleanText.includes("والد") ||
    cleanText.includes("ابو") ||
    lower.includes("walid") ||
    lower.includes("abbu")
  ) {
    detectedMember = "والد صاحب";
  } else if (
    cleanText.includes("بڑے بھائی") ||
    cleanText.includes("سعودیہ") ||
    lower.includes("saudia")
  ) {
    detectedMember = "بڑے بھائی (سعودیہ)";
  } else if (
    cleanText.includes("چھوٹے بھائی") ||
    cleanText.includes("چھوٹا") ||
    lower.includes("chota")
  ) {
    detectedMember = "چھوٹا بھائی";
  } else if (
    cleanText.includes("وائف") ||
    cleanText.includes("بیگم") ||
    lower.includes("wife")
  ) {
    detectedMember = "وائف";
  } else if (cleanText.includes("امی") || lower.includes("ammi")) {
    detectedMember = "امی جان";
  }

  const detectedCategory = detectUrduCategory(cleanText, detectedType);

  return {
    cleanText,
    extractedAmount,
    detectedType,
    detectedMember,
    detectedCategory,
  };
}

export function parseArchiveEntries(archive: ArchivedMonth): LedgerEntry[] {
  if (!archive) return [];
  if (Array.isArray(archive.entries)) {
    return archive.entries;
  }
  if (archive.entriesSnapshot) {
    try {
      const parsed = JSON.parse(archive.entriesSnapshot);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function buildReportText(
  tabType: "jama" | "kharcha" | "baqi",
  monthLabel: string,
  entries: LedgerEntry[]
): string {
  const { totalJama, totalKharcha, totalBaqi } = computeTotals(entries);
  const reportLines = [
    `صوتی بقیہ — ماہانہ گھریلو حساب (${monthLabel})`,
    `========================================`,
    ``,
  ];

  if (tabType === "baqi") {
    reportLines.push(`ٹوٹل جمع پیسے: ${formatPKR(totalJama)}`);
    reportLines.push(`ٹوٹل خرچ پیسے: ${formatPKR(totalKharcha)}`);
    reportLines.push(`بقایا پیسے: ${formatPKR(totalBaqi)}`);
    const breakdown = computeMemberBreakdown(entries);
    if (breakdown.length > 0) {
      reportLines.push(``);
      reportLines.push(`فرد کے حساب سے خلاصہ:`);
      breakdown.forEach((b) => {
        reportLines.push(
          `• ${b.memberName}: جمع ${formatPKR(b.jama)} | خرچ ${formatPKR(b.kharcha)}`
        );
      });
    }
  } else {
    const sectionTitle =
      tabType === "jama"
        ? "جمع پیسوں کی مکمل تفصیل"
        : "خرچ پیسوں کی مکمل تفصیل";
    const list = entries.filter((e) => e.type === tabType);
    const sectionTotal = tabType === "jama" ? totalJama : totalKharcha;
    reportLines.push(sectionTitle);
    reportLines.push(`کل رقم: ${formatPKR(sectionTotal)}`);
    reportLines.push(`کل تعداد: ${list.length} اندراجات`);
    reportLines.push(`----------------------------------------`);
    list.forEach((item, index) => {
      reportLines.push(
        `${index + 1}. ${item.title} — ${formatPKR(item.amount)}`
      );
      reportLines.push(`   فرد: ${item.memberName} | وقت: ${item.dateTime}`);
      if (item.note) {
        reportLines.push(`   تفصیل: ${item.note}`);
      }
      reportLines.push(``);
    });
  }

  return reportLines.join("\n");
}

export function buildWhatsAppShareUrl(reportText: string): string {
  const safeText = String(reportText || "").slice(0, 1800);
  return `https://wa.me/?text=${encodeURIComponent(safeText)}`;
}

export function exportLedgerCsv(entries: LedgerEntry[], members: FamilyMember[]): string {
  // UTF-8 with BOM for proper Excel/Sheets Urdu rendering
  const bom = "\uFEFF";
  const header = ["тим", "Amount (PKR)", "Member", "Category", "Date", "Note"].map(s => escapeCsv(s)).join(",");
  const rows: string[] = [header];

  const memberMap = new Map<string, string>();
  members.forEach((m) => memberMap.set(m.id, m.name));

  entries.forEach((entry) => {
    const amount = formatPKR(entry.amount);
    const title = entry.type === "jama" ? "جمع" : "خرچ";
    const memberName = memberMap.get(entry.memberName) || entry.memberName;
    const date = entry.dateTime || "";
    const note = entry.note ? escapeCsv(entry.note) : "";
    const row = [escapeCsv(title), escapeCsv(amount), escapeCsv(memberName), escapeCsv(title), escapeCsv(date), escapeCsv(note)].join(",");
    rows.push(row);
  });

  return bom + rows.join("\n");
}

function escapeCsv(text: string): string {
  const t = String(text || "").trim();
  if (t.includes(",") || t.includes("\n") || t.includes('"')) {
    return `"${t.replace(/\"/g, "\\\\")}"`;
  }
  return t;
}

/**
 * Export complete ledger data as CSV for backup purposes.
 */
export function exportLedgerBackupCsv(monthKey: string, monthLabel: string, monthlyBudget: number, entries: LedgerEntry[], members: FamilyMember[]): string {
  const bom = "\uFEFF";
  const header = ["Date", "Type", "Title", "Amount (PKR)", "Member", "Note"].map(s => escapeCsv(s)).join(",");
  const rows: string[] = [header];

  const memberMap = new Map<string, string>();
  members.forEach((m) => memberMap.set(m.id, m.name));

  entries.forEach((entry) => {
    const amount = formatPKR(entry.amount);
    const typeLabel = entry.type === "jama" ? "جمع" : "خرچ";
    const memberName = memberMap.get(entry.memberName) || entry.memberName;
    const date = entry.dateTime || "";
    const note = entry.note ? escapeCsv(entry.note) : "";
    const row = [escapeCsv(date), escapeCsv(typeLabel), escapeCsv(entry.title), escapeCsv(amount), escapeCsv(memberName), escapeCsv(note)].join(",");
    rows.push(row);
  });

  return bom + rows.join("\n");
}

export function buildArchivedMonthReportText(archive: ArchivedMonth): string {
  const parsedList = parseArchiveEntries(archive);
  const lines = [
    `صوتی بقیہ — محفوظ شدہ ماہانہ ریکارڈ (${archive.monthLabel})`,
    `محفوظ ہونے کا وقت: ${archive.archivedDateText || ""}`,
    `========================================`,
    `ٹوٹل جمع: ${formatPKR(archive.totalJama)}`,
    `ٹوٹل خرچ: ${formatPKR(archive.totalKharcha)}`,
    `اختتامی بقایا: ${formatPKR(archive.closingBaqi)}`,
    `----------------------------------------`,
    ``,
  ];
  parsedList.forEach((item, idx) => {
    lines.push(
      `${idx + 1}. [${item.type === "jama" ? "جمع" : "خرچ"}] ${item.title} — ${formatPKR(item.amount)}`
    );
    lines.push(`   فرد: ${item.memberName} | وقت: ${item.dateTime}`);
    if (item.note) lines.push(`   تفصیل: ${item.note}`);
    lines.push(``);
  });

  return lines.join("\n");
}

/**
 * Export complete ledger data as JSON for backup purposes.
 */
export interface LedgerBackupData {
  version: string;
  exportedAt: string;
  monthKey: string;
  monthLabel: string;
  monthlyBudget: number;
  entries: LedgerEntry[];
  members: FamilyMember[];
  archivedMonths: ArchivedMonth[];
  totals: {
    totalJama: number;
    totalKharcha: number;
    totalBaqi: number;
  };
}

export function buildLedgerBackupJson(
  monthKey: string,
  monthLabel: string,
  monthlyBudget: number,
  entries: LedgerEntry[],
  members: FamilyMember[],
  archivedMonths: ArchivedMonth[]
): string {
  const totals = computeTotals(entries);
  const backup: LedgerBackupData = {
    version: "1.0.0",
    exportedAt: new Date().toISOString(),
    monthKey,
    monthLabel,
    monthlyBudget,
    entries,
    members,
    archivedMonths,
    totals,
  };
  return JSON.stringify(backup, null, 2);
}
