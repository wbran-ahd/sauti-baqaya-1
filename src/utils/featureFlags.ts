// صوتی بقیہ — فیچر فلیگز اور محفوظ رول آؤٹ (Safe Rollout)
//
// اعلیٰ رسک یا تدریجی صلاحیتوں کو گیٹ کرنے کے لیے صاف فلیگز۔ ڈیفالٹ
// قدریں موجودہ اسکرینز کو غیر مستحکم کیے بغیر محفوظ ہیں۔

export type FeatureFlagName =
  | "voiceConfirmationCard"
  | "recurringShortcuts"
  | "backupPreview"
  | "auditLog"
  | "offlineSyncQueue"
  | "budgetAlert"
  | "sessionReplay"
  | "featureFlagsPanel";

export interface FeatureFlagDefinition {
  name: FeatureFlagName;
  defaultEnabled: boolean;
  description: string;
}

export const FEATURE_FLAG_DEFINITIONS: FeatureFlagDefinition[] = [
  {
    name: "voiceConfirmationCard",
    defaultEnabled: true,
    description: "وائس اندراج کے بعد تصدیق کارڈ دکھائیں",
  },
  {
    name: "recurringShortcuts",
    defaultEnabled: true,
    description: "بار بار ہونے والے اندراجات کے لیے ایک ٹیپ شارٹ کٹس",
  },
  {
    name: "backupPreview",
    defaultEnabled: true,
    description: "JSON/CSV بیک اپ درآمد سے پہلے پریویو",
  },
  {
    name: "auditLog",
    defaultEnabled: true,
    description: "اندراجات/ممبر تبدیلیوں کا آڈٹ لاگ",
  },
  {
    name: "offlineSyncQueue",
    defaultEnabled: true,
    description: "آف لائن سنک قطار اور idempotent reconciliation",
  },
  {
    name: "budgetAlert",
    defaultEnabled: true,
    description: "ماہانہ خرچ حد کے قریب/پار ہونے پر انتباہ",
  },
  {
    name: "sessionReplay",
    defaultEnabled: false,
    description: "پروڈکشن سیشن ری پلے (پرائیویسی احترام)",
  },
  {
    name: "featureFlagsPanel",
    defaultEnabled: false,
    description: "ایڈمن کے لیے فلیگ پینل",
  },
];

const STORAGE_KEY = "sb_feature_flags_v1";

export type FeatureFlagOverrides = Partial<Record<FeatureFlagName, boolean>>;

function readOverrides(): FeatureFlagOverrides {
  try {
    if (typeof window === "undefined") return {};
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as FeatureFlagOverrides;
  } catch {
    return {};
  }
}

export function isFeatureEnabled(
  flag: FeatureFlagName,
  overrides?: FeatureFlagOverrides
): boolean {
  const def = FEATURE_FLAG_DEFINITIONS.find((f) => f.name === flag);
  const base = def ? def.defaultEnabled : false;
  const merged = { ...readOverrides(), ...(overrides || {}) };
  const override = merged[flag];
  return typeof override === "boolean" ? override : base;
}

export function setFeatureFlag(flag: FeatureFlagName, enabled: boolean): void {
  try {
    if (typeof window === "undefined") return;
    const current = readOverrides();
    const next = { ...current, [flag]: enabled };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function resetFeatureFlags(): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}
