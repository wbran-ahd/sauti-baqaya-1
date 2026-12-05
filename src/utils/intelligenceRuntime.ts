// صوتی بقیہ — Intelligence Runtime (Coordinated Three-Role Layer)
//
// Pure, read-only helpers that power the three coordinated intelligence roles
// from live application data:
//   • AI Assistant — Urdu Q&A from live ledger state
//   • AI Business Manager — analytical Urdu summaries/reports
//   • AI Agent — guarded execution previews (no mutation here)
//
// This module never mutates ledger/members/budget/archives. Confirmed
// mutations are routed through existing App handlers, audit log, and the
// offline sync queue idempotency semantics.
//
// UI/UX impact: none. Advice/reply strings only; rendered through existing
// voice feedback / confirm surfaces.

import type {
  AgentPreview,
  ParsedUtterance,
  RequestedMutation,
  SortingPreference,
  TimeframeBounds,
  ViewPreference,
} from "./intelligence";
import {
  computeTotals,
  computeMemberBreakdown,
  filterEntries,
  formatPKR,
  getSystemCurrentMonthInfo,
} from "./ledger";

// ---------------------------------------------------------------------------
// Shared ledger-read helpers (pure)
// ---------------------------------------------------------------------------

export interface LedgerSnapshot {
  entries: Array<{
    id: string;
    type: "jama" | "kharcha";
    title: string;
    amount: number;
    memberName: string;
    dateTime: string;
    note?: string;
    createdAtMs?: number;
  }>;
  members: Array<{ id: string; name: string; role: string; active: boolean }>;
  currentMonthLabel: string;
  currentMonthKey: string;
  activeMonthKey: string;
  monthlyBudget: number;
  archivedMonths: Array<{
    id: string;
    monthKey: string;
    monthLabel: string;
    totalJama: number;
    totalKharcha: number;
    closingBaqi: number;
    entriesCount: number;
  }>;
}

export function snapshotTotals(snap: LedgerSnapshot) {
  return computeTotals(snap.entries);
}

export function snapshotMemberBreakdown(snap: LedgerSnapshot) {
  return computeMemberBreakdown(snap.entries);
}

export function entryRowsForView(
  snap: LedgerSnapshot,
  view: ViewPreference,
  sorting: SortingPreference,
  searchQuery: string,
  memberFilter: string
) {
  let rows = snap.entries;

  if (view === "jama") rows = rows.filter((e) => e.type === "jama");
  else if (view === "kharcha") rows = rows.filter((e) => e.type === "kharcha");
  else if (view === "baqi") rows = rows.filter((e) => e.type === "kharcha"); // baqi derived from entries

  if (memberFilter && memberFilter !== "all") {
    rows = rows.filter((e) => e.memberName === memberFilter);
  }

  if (searchQuery.trim()) {
    const q = searchQuery.trim().toLowerCase();
    rows = rows.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        e.memberName.toLowerCase().includes(q) ||
        String(e.amount).includes(q)
    );
  }

  rows = [...rows].sort((a, b) => {
    const aMs = a.createdAtMs ?? 0;
    const bMs = b.createdAtMs ?? 0;
    if (sorting === "newest-first") return bMs - aMs;
    if (sorting === "oldest-first") return aMs - bMs;
    if (sorting === "highest-first") return b.amount - a.amount;
    if (sorting === "lowest-first") return a.amount - b.amount;
    return 0;
  });

  return rows;
}

// ---------------------------------------------------------------------------
// AI Assistant — Urdu Q&A
// ---------------------------------------------------------------------------

export function assistantAnswer(
  parsed: ParsedUtterance,
  snap: LedgerSnapshot,
  timeframe?: TimeframeBounds
): string {
  const totals = computeTotals(snap.entries);
  const filtered =
    timeframe && timeframe.startMs && timeframe.endMs
      ? snap.entries.filter(
          (e) =>
            (e.createdAtMs ?? 0) >= timeframe.startMs &&
            (e.createdAtMs ?? 0) <= timeframe.endMs
        )
      : snap.entries;

  const sub = filteredTotals(filtered);

  if (parsed.subKind === "query_today" || (timeframe && timeframe.labelUrdu === "آج")) {
    return `آج کی جمع ${formatPKR(sub.totalJama)}، خرچ ${formatPKR(sub.totalKharcha)}، بقایا ${formatPKR(sub.totalBaqi)}۔`;
  }

  if (parsed.subKind === "query_last_period" || (timeframe && timeframe.labelUrdu === "پچھلے مہینے")) {
    return `پچھلے مہینے کی جمع ${formatPKR(sub.totalJama)}، خرچ ${formatPKR(sub.totalKharcha)}، بقایا ${formatPKR(sub.totalBaqi)}۔`;
  }

  if (parsed.subKind === "query_jama") {
    return `جمع کی کل رقم ${formatPKR(totals.totalJama)} ہے۔`;
  }

  if (parsed.subKind === "query_kharcha") {
    return `خرچ کی کل رقم ${formatPKR(totals.totalKharcha)} ہے۔`;
  }

  if (parsed.subKind === "query_baqi") {
    return `کھاتے کی باقی ${formatPKR(totals.totalBaqi)} ہے۔`;
  }

  // General balance/health answer.
  if (totals.totalBaqi >= 0) {
    return `کھاتے کی باقی ${formatPKR(totals.totalBaqi)} ہے — جمع ${formatPKR(totals.totalJama)}، خرچ ${formatPKR(totals.totalKharcha)}۔`;
  }
  return `کھاتے کی باقی ${formatPKR(totals.totalBaqi)} ہے — جمع ${formatPKR(totals.totalJama)}، خرچ ${formatPKR(totals.totalKharcha)}۔`;
}

function filteredTotals(entries: LedgerSnapshot["entries"]) {
  let jama = 0;
  let kharcha = 0;
  for (const e of entries) {
    if (e.type === "jama") jama += e.amount;
    else kharcha += e.amount;
  }
  return { totalJama: jama, totalKharcha: kharcha, totalBaqi: jama - kharcha };
}

// ---------------------------------------------------------------------------
// AI Business Manager — Urdu summaries/reports
// ---------------------------------------------------------------------------

export interface BusinessSummary {
  titleUrdu: string;
  bodyUrdu: string;
  totals: ReturnType<typeof computeTotals>;
  memberBreakdown: ReturnType<typeof computeMemberBreakdown>;
  suggestions: Array<{ insightUrdu: string; kind: string }>;
  dateUrdu: string;
}

export function buildBusinessSummary(
  snap: LedgerSnapshot,
  timeframe?: TimeframeBounds
): BusinessSummary {
  const totals = computeTotals(snap.entries);
  const breakdown = computeMemberBreakdown(snap.entries);

  const periodLabel =
    timeframe?.labelUrdu ||
    `اس مہینے (${snap.currentMonthLabel})`;

  const memberLine = breakdown
    .slice(0, 5)
    .map((m) => `${m.memberName}: ${formatPKR(m.net)}`)
    .join(" | ");

  const suggestionLines = [];
  if (totals.totalBaqi >= 0) {
    suggestionLines.push("کھاتے کی بقایا مثبت ہے — بچت کے لیے انتظار کریں۔");
  } else {
    suggestionLines.push("کھاتے کی بقایا منفی ہے — خرچے پر نظر رکھیں۔");
  }
  if (snap.monthlyBudget > 0) {
    const pct = Math.min(100, Math.round((totals.totalKharcha / snap.monthlyBudget) * 100));
    if (pct >= 100) {
      suggestionLines.push("ماہانہ بجٹ کی حد پوری ہو چکی ہے۔");
    } else if (pct >= 80) {
      suggestionLines.push("ماہانہ بجٹ کی حد کے قریب ہے — احتیاط کی ضرورت ہے۔");
    }
  }

  return {
    titleUrdu: `مالی خلاصہ — ${periodLabel}`,
    bodyUrdu: [
      `${periodLabel} کی مجموعی مالی صورتحال:`,
      `• جمع (وصولی): ${formatPKR(totals.totalJama)}`,
      `• خرچ: ${formatPKR(totals.totalKharcha)}`,
      `• بقایا: ${formatPKR(totals.totalBaqi)}`,
      `• فرد موازنہ: ${memberLine || "کوئی بھی ریکارڈ نہیں"}`,
      "",
      "مشورے:",
      ...suggestionLines.map((s) => `• ${s}`),
    ].join("\n"),
    totals,
    memberBreakdown: breakdown,
    suggestions: suggestionLines.map((s) => ({ insightUrdu: s, kind: "general" as const })),
    dateUrdu: new Date().toLocaleDateString("ur-PK", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }),
  };
}

// ---------------------------------------------------------------------------
// AI Agent — guarded execution preview (no mutation here)
// ---------------------------------------------------------------------------

export function agentPreviewFromUtterance(
  parsed: ParsedUtterance,
  snap: LedgerSnapshot,
  currentPermissions: {
    canAddJama: boolean;
    canAddKharcha: boolean;
    canEditEntries: boolean;
    canDeleteEntries: boolean;
    canDownloadReport: boolean;
    canUseVoice: boolean;
  }
): AgentPreview {
  const raw = parsed.urduText;
  const lower = raw.toLowerCase();

  // Backup restore cue.
  if (
    /بیک|restore|import|بیک اپ|بیکاپ|backup|ڈاؤن|download|پیغام|دستاویز/i.test(raw)
  ) {
    return {
      kind: "backup_restore",
      willMutate: true,
      confirmUrdu: "بیک اپ بحال کرنے سے پہلے موجودہ ریکارڈ سنبھال بھی ضروری ہے۔ تصدیق کے بعد ہی بحال کیا جائے گا۔",
      detailUrdu: "یہ آپ کے موجودہ کھاتے کو مکمل طور پر تبدیل کر سکتا ہے۔",
      requestedMutation: {
        mutationType: "backup.import",
        target: snap.currentMonthKey || "current",
        details: "voice-triggered backup restore preview",
      },
    };
  }

  // Monthly rollover / budget cue.
  if (
    /مہینہ|ماہانہ|rollover|ماہ|رجوع|بجٹ|budget|ماہانہ بجٹ|budget/i.test(raw)
  ) {
    if (/حذف|ختم|ٹھیک|منسوخ|منسوخ|cancel|cancel/i.test(raw)) {
      return {
        kind: "budget_change",
        willMutate: false,
        confirmUrdu: "بجٹ یا رول اوور متعلق اشارہ ملا — کوئی تبدیلی نہیں۔",
        detailUrdu: "یہاں کوئی اقدام نہیں کیا جائے گا۔",
      };
    }
    return {
      kind: "rollover",
      willMutate: true,
      confirmUrdu: "ماہانہ رول اوور یا بجٹ بدلنے سے پہلے تصدیق لی جائے گی۔",
      detailUrdu: "یہ اقدام موجودہ مہینے کے بند ہونے اور اگلے مہینے کے شروع ہونے کو متاثر کرتا ہے۔",
      requestedMutation: {
        mutationType: "archive.rollover",
        target: snap.currentMonthKey || "current",
        details: "voice-triggered rollover preview",
      },
    };
  }

  // Delete cue.
  if (/حذف|ڈیلیٹ|delete|ختم|hata|ہٹا|ختم/i.test(raw)) {
    if (!currentPermissions.canDeleteEntries) {
      return {
        kind: "delete_entry",
        willMutate: false,
        confirmUrdu: "آپ کے اختیاروں میں اندراج حذف کی اجازت نہیں ہے۔",
        detailUrdu: "حذف کی درخواست نہیں کی جا سکتی۔",
      };
    }
    return {
      kind: "delete_entry",
      willMutate: true,
      confirmUrdu: "اندراج حذف کرنے سے پہلے تصدیق ضروری ہے۔",
      detailUrdu: "یہ اقدام کتنی ریکارڈ ہٹا دے گا — تصدیق کے بعد ہی۔",
      requestedMutation: {
        mutationType: "entry.delete",
        target: "pending-entry",
        details: "voice-triggered delete preview",
      },
    };
  }

  // Edit cue.
  if (/ترمیم|بدلی|ترمیم|edit|update|بدلی|تغیر|بدلو/i.test(raw)) {
    if (!currentPermissions.canEditEntries) {
      return {
        kind: "edit_entry",
        willMutate: false,
        confirmUrdu: "آپ کے اختیاروں میں اندراج ترمیم کی اجازت نہیں ہے۔",
        detailUrdu: "تدویر کی درخواست نہیں کی جا سکتی۔",
      };
    }
    return {
      kind: "edit_entry",
      willMutate: true,
      confirmUrdu: "اندراج ترمیم کرنے سے پہلے تصدیق ضروری ہے۔",
      detailUrdu: "یہ اقدام ریکارڈ کی تفصیل بدل دے گا۔",
      requestedMutation: {
        mutationType: "entry.update",
        target: "pending-entry",
        details: "voice-triggered edit preview",
      },
    };
  }

  // Create cue.
  if (/نئی|نیا|new|entry|اندراج|شامل|کرو|کریں|add/i.test(raw)) {
    if (!currentPermissions.canAddJama && !currentPermissions.canAddKharcha) {
      return {
        kind: "create_entry",
        willMutate: false,
        confirmUrdu: "آپ کے اختیاروں میں اندراج شامل کرنے کی اجازت نہیں ہے۔",
        detailUrdu: "نئا اندراج شامل نہیں کیا جا سکتا۔",
      };
    }
    return {
      kind: "create_entry",
      willMutate: true,
      confirmUrdu: "نئا اندراج شامل کرنے سے پہلے تصدیق ضروری ہے۔",
      detailUrdu: "یہ اقدام کھاتے میں نئی line شامل کر دے گا۔",
      requestedMutation: {
        mutationType: "entry.create",
        target: "pending-entry",
        details: "voice-triggered create preview",
      },
    };
  }

  // Member change cue.
  if (/member|میمر|toggle|معطل|تجدید|تبدیلی|قیمت|بجٹ|budget/i.test(raw)) {
    return {
      kind: "member_change",
      willMutate: true,
      confirmUrdu: "ممبر یا اختیارات کی تبدیلی سے پہلے تصدیق ضروری ہے۔",
      detailUrdu: "یہ اقدام فیملی کے ہر رکن کی رسائی یا اختیارات تبدیل کر سکتا ہے۔",
      requestedMutation: {
        mutationType: "member.update-permissions",
        target: "pending-member",
        details: "voice-triggered member change preview",
      },
    };
  }

  // Fallback: view/filter/report only.
  return {
    kind: "view_filter_report",
    willMutate: false,
    confirmUrdu: "یہ صرف دیکھنے/فلٹر کرنے کا کام ہے — کوئی تبدیلی نہیں۔",
    detailUrdu: "یہاں کوئی اقدام نہیں کیا جائے گا۔",
  };
}
