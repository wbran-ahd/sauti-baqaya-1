import React, { useEffect, useState, useMemo } from "react";
import {
  Mic,
  Plus,
  User,
  Clock,
  X,
  Trash2,
  Pencil,
  Search,
  Share2,
  AlertTriangle,
  ChevronDown,
  Download,
  Upload,
} from "lucide-react";
import {
  ArchivedMonth,
  EntryType,
  LedgerEntry,
  MemberBreakdownItem,
  MemberPermissions,
  buildReportText,
  buildWhatsAppShareUrl,
  buildLedgerBackupJson,
  formatPKR,
  parseArchiveEntries,
} from "../utils/ledger";
import {
  BaqiWalletCoinsIcon,
  JamaBundleHandIcon,
  KharchaTransferHandsIcon,
} from "./SketchIcons";

interface LedgerDetailCardProps {
  activeTab: "jama" | "kharcha" | "baqi";
  cardKey: number;
  isAnimating: boolean;
  currentMonthLabel: string;
  totalJama: number;
  totalKharcha: number;
  totalBaqi: number;
  allEntries: LedgerEntry[];
  filteredEntries: LedgerEntry[];
  memberBreakdown: MemberBreakdownItem[];
  memberOptions: string[];
  searchQuery: string;
  memberFilter: string;
  monthlyBudget: number;
  isAdminMode: boolean;
  permissions: MemberPermissions;
  archivedMonths: ArchivedMonth[];
  selectedArchiveId: string | null;
  onSearchChange: (q: string) => void;
  onMemberFilterChange: (member: string) => void;
  onSaveMonthlyBudget: (budget: number) => void;
  onSelectArchiveId: (id: string | null) => void;
  onDownloadReport: (tabType: "jama" | "kharcha" | "baqi") => void;
  onStartVoice: () => void;
  onClose: () => void;
  onEditEntry: (entry: LedgerEntry) => void;
  onDeleteEntry: (id: string) => void;
  onStartNewMonth: () => void;
  onDownloadArchive: (archive: ArchivedMonth) => void;
  onExportJson: () => void;
  onImportJson?: () => void;
  onOpenManualAdd: (defaultType: EntryType) => void;
}

const TAB_META = {
  jama: {
    cardHeader: "جمع پیسوں کی مکمل تفصیل",
  },
  kharcha: {
    cardHeader: "خرچ پیسوں کی مکمل تفصیل",
  },
  baqi: {
    cardHeader: "بقایا پیسوں کا حساب",
  },
} as const;

// ہر ٹیب کا اپنا خالی حالت: صارف کو معلوم ہو کہ یہاں کیا درج ہوتا ہے
const EMPTY_STATE = {
  jama: {
    title: "ابھی کوئی جمع درج نہیں",
    hint: "گھر میں آنے والی رقم مائیک سے بولیں یا خود شامل کریں تاکہ ماہ کا حساب مکمل رہے۔",
    cta: "پہلی جمع درج کریں",
  },
  kharcha: {
    title: "ابھی کوئی خرچ درج نہیں",
    hint: "راشن، بجلی کا بل یا کوئی بھی خرچ مائیک سے بولیں — خودکار طور پر درج ہو جائے گا۔",
    cta: "پہلا خرچ درج کریں",
  },
} as const;

export function LedgerDetailCard({
  activeTab,
  cardKey,
  isAnimating,
  currentMonthLabel,
  totalJama,
  totalKharcha,
  totalBaqi,
  allEntries,
  filteredEntries,
  memberBreakdown,
  memberOptions,
  searchQuery,
  memberFilter,
  monthlyBudget,
  isAdminMode,
  permissions,
  archivedMonths,
  selectedArchiveId,
  onSearchChange,
  onMemberFilterChange,
  onSaveMonthlyBudget,
  onSelectArchiveId,
  onDownloadReport,
  onStartVoice,
  onClose,
  onEditEntry,
  onDeleteEntry,
  onStartNewMonth,
  onDownloadArchive,
  onExportJson,
  onImportJson,
  onOpenManualAdd,
}: LedgerDetailCardProps) {
  const currentMeta = TAB_META[activeTab];
  const [budgetDraft, setBudgetDraft] = useState(
    monthlyBudget > 0 ? String(monthlyBudget) : ""
  );
  const [isEditingBudget, setIsEditingBudget] = useState(false);
  const [isHeaderMenuOpen, setIsHeaderMenuOpen] = useState(false);

  useEffect(() => {
    setIsHeaderMenuOpen(false);
  }, [activeTab]);

  const reportContent = useMemo(
    () => buildReportText(activeTab, currentMonthLabel, allEntries),
    [activeTab, currentMonthLabel, allEntries]
  );
  const whatsappUrl = useMemo(
    () => buildWhatsAppShareUrl(reportContent),
    [reportContent]
  );

  const budgetRatio =
    monthlyBudget > 0 ? Math.round((totalKharcha / monthlyBudget) * 100) : 0;
  const isBudgetOver = monthlyBudget > 0 && totalKharcha > monthlyBudget;
  const isBudgetNear =
    monthlyBudget > 0 && !isBudgetOver && totalKharcha >= monthlyBudget * 0.85;

  const canAddInCurrentTab =
    activeTab === "jama"
      ? permissions.canAddJama
      : activeTab === "kharcha"
        ? permissions.canAddKharcha
        : permissions.canAddJama || permissions.canAddKharcha;

  return (
    <section
      onClick={(e) => e.stopPropagation()}
      className="w-full max-w-xl flex items-start justify-center"
    >
      <div
        key={cardKey}
        className={`w-full rounded-[24px] bg-[#faf9f8]/95 backdrop-blur-xl border border-white/90 shadow-[0_28px_70px_-18px_rgba(15,23,42,0.16),0_2px_6px_rgba(15,23,42,0.04)] overflow-hidden transition-all duration-300 ${
          isAnimating
            ? "opacity-0 translate-y-2 scale-[0.98]"
            : "opacity-100 translate-y-0 scale-100"
        }`}
      >
        {/* کارڈ کا اوپری بار: کارڈ کا عنوان + تیر کا نشان (نیچے کھولنے/بند کرنے کے لیے) اور بند کرنے کا بٹن */}
        <div className="px-5 py-3 bg-[#f2f0ee] border-b border-slate-200/70 flex items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-semibold tracking-tight text-slate-900 truncate">
            {currentMeta.cardHeader}
          </h2>

          <div className="flex items-center gap-1 shrink-0">
            {(permissions.canDownloadReport ||
              permissions.canUseVoice ||
              canAddInCurrentTab) && (
              <button
                type="button"
                onClick={() => setIsHeaderMenuOpen((prev) => !prev)}
                aria-expanded={isHeaderMenuOpen}
                aria-label={
                  isHeaderMenuOpen ? "آپشنز اوپر بند کریں" : "آپشنز نیچے کھولیں"
                }
                title={isHeaderMenuOpen ? "اوپر بند کریں" : "نیچے کھولیں"}
                className="p-1.5 rounded-full text-slate-600 hover:text-slate-900 hover:bg-white/80 transition-colors cursor-pointer"
              >
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-300 ${
                    isHeaderMenuOpen ? "rotate-180" : "rotate-0"
                  }`}
                />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              title="بند کریں"
              aria-label="کارڈ بند کریں"
              className="p-1.5 rounded-full text-slate-400 hover:text-slate-800 hover:bg-white/80 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* تیر دبانے پر نیچے کی طرف کھلنے اور دوبارہ دبانے پر اوپر بند ہونے والا پینل */}
        {(permissions.canDownloadReport ||
          permissions.canUseVoice ||
          canAddInCurrentTab) && (
          <div
            aria-hidden={!isHeaderMenuOpen}
            className={`overflow-hidden transition-all duration-300 ease-out bg-[#f6f4f2] ${
              isHeaderMenuOpen
                ? "max-h-40 opacity-100 border-b border-slate-200/70"
                : "max-h-0 opacity-0 border-b-0 pointer-events-none"
            }`}
          >
            <div className="px-5 py-3 flex flex-wrap items-center gap-2">
              {permissions.canDownloadReport && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onDownloadReport(activeTab);
                      setIsHeaderMenuOpen(false);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>رپورٹ ڈاؤن لوڈ کریں</span>
                  </button>
                  {isAdminMode && onImportJson && (
                    <button
                      type="button"
                      onClick={() => {
                        onImportJson();
                        setIsHeaderMenuOpen(false);
                      }}
                      title="JSON بیک اپ بحال کریں"
                      className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold border border-slate-200/80 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>JSON بحال کریں</span>
                    </button>
                  )}
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setIsHeaderMenuOpen(false)}
                    className="px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors inline-flex items-center gap-1.5"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>واٹس ایپ</span>
                  </a>
                </>
              )}

              {permissions.canUseVoice && (
                <button
                  type="button"
                  onClick={() => {
                    onStartVoice();
                    setIsHeaderMenuOpen(false);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold border border-slate-200/80 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>بول کر لکھیں</span>
                </button>
              )}

              {canAddInCurrentTab && (
                <button
                  type="button"
                  onClick={() => {
                    setIsHeaderMenuOpen(false);
                    onOpenManualAdd(
                      activeTab === "baqi"
                        ? permissions.canAddKharcha
                          ? "kharcha"
                          : "jama"
                        : activeTab
                    );
                  }}
                  className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold border border-slate-200/80 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>نیا اندراج</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* کارڈ کا اندرونی پڑھنے والا حصہ */}
        <div className="p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-medium text-slate-400 leading-normal">
                {currentMonthLabel} • تمام گھر والوں کے لیے لائیو
              </p>
            </div>
            <span className="text-[11px] text-slate-400 shrink-0">
              لائیو ریکارڈ
            </span>
          </div>

          {/* ماہانہ بجٹ وارننگ (خرچ یا بقایا ٹیب میں) */}
          {(activeTab === "kharcha" || activeTab === "baqi") &&
            (isBudgetOver || isBudgetNear) && (
              <div
                role="alert"
                className={`mt-3 rounded-2xl px-3.5 py-2.5 flex items-center gap-2 text-xs ${
                  isBudgetOver
                    ? "bg-rose-50 border border-rose-200 text-rose-800"
                    : "bg-amber-50 border border-amber-200 text-amber-900"
                }`}
              >
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  {isBudgetOver
                    ? `بجٹ وارننگ: اس ماہ کا خرچ (${formatPKR(totalKharcha)}) مقررہ حد (${formatPKR(monthlyBudget)}) سے بڑھ چکا ہے!`
                    : `بجٹ آگاہی: آپ اس ماہ کے بجٹ کا ${budgetRatio}% خرچ کر چکے ہیں (${formatPKR(monthlyBudget)} میں سے ${formatPKR(totalKharcha)})۔`}
                </span>
              </div>
            )}

          {/* جمع یا خرچ پر کلک کرنے کے بعد ہی ٹوٹل رقم نمایاں دکھائی دے گی */}
          {activeTab !== "baqi" && (
            <>
              <div className="mt-4 rounded-2xl bg-slate-100/85 p-3.5 flex items-center justify-between">
                <span className="text-xs sm:text-sm font-medium text-slate-600">
                  {activeTab === "jama" ? "ٹوٹل جمع پیسے" : "ٹوٹل خرچ پیسے"}
                </span>
                <span
                  dir="ltr"
                  className={`sb-num text-sm sm:text-base font-semibold ${
                    activeTab === "jama" ? "text-emerald-700" : "text-rose-700"
                  }`}
                >
                  {formatPKR(activeTab === "jama" ? totalJama : totalKharcha)}
                </span>
              </div>

              {/* تلاش اور فرد فلٹر بار */}
              <div className="mt-3 flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    aria-label="اندراج تلاش کریں"
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder="تلاش کریں (مثلاً راشن، بل)..."
                    className="w-full rounded-xl bg-white border border-slate-200/90 pr-8 pl-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-slate-400"
                  />
                </div>
                <select
                  aria-label="فرد کے مطابق فلٹر کریں"
                  value={memberFilter}
                  onChange={(e) => onMemberFilterChange(e.target.value)}
                  className="rounded-xl bg-white border border-slate-200/90 px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none"
                >
                  <option value="all">تمام افراد</option>
                  {memberOptions.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {activeTab === "baqi" ? (
            <div className="mt-5 space-y-2.5">
              {allEntries.length === 0 && (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-white/60 px-4 py-6 text-center space-y-2">
                  <div className="mx-auto h-12 flex items-center justify-center opacity-85">
                    <BaqiWalletCoinsIcon className="w-16 h-12" />
                  </div>
                  <p className="text-xs sm:text-sm font-semibold text-slate-700">
                    ابھی کوئی حساب نہیں
                  </p>
                  <p className="text-[11px] text-slate-500 leading-6 max-w-xs mx-auto">
                    جمع اور خرچ درج ہوں گے تو بقایا خودبخود یہاں دکھائی دے گا۔
                  </p>
                  {canAddInCurrentTab && (
                    <button
                      type="button"
                      onClick={() => onOpenManualAdd("jama")}
                      className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      پہلا اندراج کریں
                    </button>
                  )}
                </div>
              )}
              <div className="rounded-2xl bg-slate-100/80 p-3.5 flex items-center justify-between">
                <span className="text-xs sm:text-sm text-slate-600">
                  ٹوٹل جمع پیسے
                </span>
                <span dir="ltr" className="sb-num text-sm font-semibold text-emerald-700">
                  {formatPKR(totalJama)}
                </span>
              </div>

              <div className="rounded-2xl bg-slate-100/80 p-3.5 flex items-center justify-between">
                <span className="text-xs sm:text-sm text-slate-600">
                  ٹوٹل خرچ پیسے
                </span>
                <span dir="ltr" className="sb-num text-sm font-semibold text-rose-700">
                  {formatPKR(totalKharcha)}
                </span>
              </div>

              <div className="rounded-2xl bg-slate-900 text-white p-4 flex items-center justify-between shadow-md">
                <div>
                  <div className="text-xs text-slate-300">
                    بقایا بچے ہوئے پیسے
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    جمع پیسے منفی خرچ پیسے
                  </div>
                </div>
                <div dir="ltr" className="sb-num text-lg sm:text-xl font-semibold tracking-tight">
                  {formatPKR(totalBaqi)}
                </div>
              </div>

              {/* ماہانہ خرچ بجٹ کی حد */}
              <div className="rounded-2xl bg-white border border-slate-200/80 px-3.5 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] text-slate-600">
                    ماہانہ خرچ بجٹ:{" "}
                    <span className="font-semibold text-slate-900">
                      {monthlyBudget > 0
                        ? `${formatPKR(monthlyBudget)} (${budgetRatio}% استعمال)`
                        : "مقرر نہیں"}
                    </span>
                  </div>
                  {isAdminMode && (
                    <button
                      type="button"
                      onClick={() => {
                        setBudgetDraft(
                          monthlyBudget > 0 ? String(monthlyBudget) : ""
                        );
                        setIsEditingBudget((p) => !p);
                      }}
                      className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                    >
                      {isEditingBudget ? "بند کریں" : "حد مقرر کریں"}
                    </button>
                  )}
                </div>

                {isEditingBudget && isAdminMode && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const val = Math.max(0, Math.round(Number(budgetDraft) || 0));
                      onSaveMonthlyBudget(val);
                      setIsEditingBudget(false);
                    }}
                    className="mt-2 flex items-center gap-2"
                  >
                    <input
                      type="number"
                      min="0"
                      aria-label="ماہانہ بجٹ رقم"
                      value={budgetDraft}
                      onChange={(e) => setBudgetDraft(e.target.value)}
                      placeholder="مثلاً 60000 (0 = ختم)"
                      className="flex-1 rounded-xl bg-slate-50 border border-slate-200 px-3 py-1.5 text-xs text-slate-800 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      محفوظ
                    </button>
                  </form>
                )}
              </div>

              {/* فرد کے حساب سے خلاصہ */}
              {memberBreakdown.length > 0 && (
                <div className="rounded-2xl bg-white border border-slate-200/80 p-3.5 space-y-2">
                  <div className="text-[11px] font-semibold text-slate-700">
                    فرد کے حساب سے ماہانہ خلاصہ
                  </div>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {memberBreakdown.map((item) => (
                      <div
                        key={item.memberName}
                        className="flex items-center justify-between text-[11px] py-1 border-b border-slate-100 last:border-b-0"
                      >
                        <span className="font-medium text-slate-800 truncate">
                          {item.memberName}
                        </span>
                        <div dir="ltr" className="flex items-center gap-2.5 shrink-0">
                          {item.jama > 0 && (
                            <span className="text-emerald-700 font-semibold">
                              + {formatPKR(item.jama)}
                            </span>
                          )}
                          {item.kharcha > 0 && (
                            <span className="text-rose-700 font-semibold">
                              - {formatPKR(item.kharcha)}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* نیا مہینہ شروع کرنے کا آپشن (ایڈمن کے لیے) */}
              {isAdminMode && (
                <div className="pt-1 flex items-center justify-between gap-2 rounded-2xl bg-white border border-slate-200/80 px-3.5 py-2.5">
                  <div className="text-[11px] text-slate-500 leading-snug">
                    نیا مہینہ آتے ہی پچھلا ریکارڈ خودکار کلاؤڈ میں محفوظ ہوگا:
                  </div>
                  <button
                    type="button"
                    onClick={onStartNewMonth}
                    className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold shrink-0 transition-colors cursor-pointer"
                  >
                    نیا مہینہ شروع کریں
                  </button>
                </div>
              )}

              {/* پچھلے 6+ مہینوں کا محفوظ شدہ کلاؤڈ ریکارڈ (Archive) */}
              {archivedMonths.length > 0 && (
                <div className="pt-2 space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 px-1">
                    <span>
                      پچھلے مہینوں کا محفوظ کلاؤڈ ریکارڈ (
                      {archivedMonths.length})
                    </span>
                    <span className="text-slate-400">6+ ماہ محفوظ</span>
                    {onExportJson && isAdminMode && (
                      <button
                        type="button"
                        onClick={onExportJson}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer"
                        title="مکمل ڈیٹا JSON بیک اپ"
                      >
                        JSON بیک اپ
                      </button>
                    )}
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {archivedMonths.map((arc) => {
                      const isExpanded = selectedArchiveId === arc.id;
                      const arcEntries = isExpanded
                        ? parseArchiveEntries(arc)
                        : [];
                      return (
                        <div
                          key={arc.id}
                          className="rounded-2xl bg-white border border-slate-200/80 p-3 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <div className="font-semibold text-slate-800">
                                {arc.monthLabel}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                جمع: {formatPKR(arc.totalJama)} • خرچ:{" "}
                                {formatPKR(arc.totalKharcha)} • بقایا:{" "}
                                {formatPKR(arc.closingBaqi)}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  onSelectArchiveId(isExpanded ? null : arc.id)
                                }
                                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer"
                              >
                                {isExpanded ? "بند کریں" : "تفصیل"}
                              </button>
                              {permissions.canDownloadReport && (
                                <button
                                  type="button"
                                  onClick={() => onDownloadArchive(arc)}
                                  className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  فائل
                                </button>
                              )}
                            </div>
                          </div>

                          {isExpanded && arcEntries.length > 0 && (
                            <div className="mt-2.5 pt-2 border-t border-slate-100 space-y-1.5 max-h-32 overflow-y-auto">
                              {arcEntries.map((ae) => (
                                <div
                                  key={ae.id}
                                  className="flex items-center justify-between text-[11px] text-slate-600"
                                >
                                  <span className="truncate">
                                    {ae.memberName}: {ae.title}
                                  </span>
                                  <span
                                    className={`font-semibold shrink-0 ${
                                      ae.type === "jama"
                                        ? "text-emerald-700"
                                        : "text-rose-700"
                                    }`}
                                  >
                                    {ae.type === "jama" ? "+" : "-"}{" "}
                                    {formatPKR(ae.amount)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="mt-4 space-y-2.5 max-h-[300px] overflow-y-auto pl-1">
              {filteredEntries.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-white/60 px-4 py-7 text-center space-y-2.5">
                  <div className="mx-auto h-12 flex items-center justify-center opacity-85">
                    {activeTab === "jama" ? (
                      <JamaBundleHandIcon className="w-16 h-12" />
                    ) : (
                      <KharchaTransferHandsIcon className="w-16 h-12" />
                    )}
                  </div>
                  <p className="text-xs sm:text-sm font-semibold text-slate-700">
                    {searchQuery || memberFilter !== "all"
                      ? "کوئی نتیجہ نہیں ملا"
                      : EMPTY_STATE[activeTab].title}
                  </p>
                  <p className="text-[11px] sm:text-xs text-slate-500 leading-6 max-w-xs mx-auto">
                    {searchQuery || memberFilter !== "all"
                      ? "تلاش یا فلٹر بدل کر دوبارہ دیکھیں۔"
                      : EMPTY_STATE[activeTab].hint}
                  </p>
                  {searchQuery || memberFilter !== "all" ? (
                    <button
                      type="button"
                      onClick={() => {
                        onSearchChange("");
                        onMemberFilterChange("all");
                      }}
                      className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold border border-slate-200/80 transition-colors cursor-pointer"
                    >
                      فلٹر صاف کریں
                    </button>
                  ) : (
                    canAddInCurrentTab && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenManualAdd(
                            activeTab === "kharcha" ? "kharcha" : "jama"
                          )
                        }
                        className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {EMPTY_STATE[activeTab].cta}
                      </button>
                    )
                  )}
                </div>
              ) : (
                filteredEntries.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-2xl bg-white border border-slate-200/80 hover:border-slate-300/90 p-3.5 shadow-[0_2px_10px_rgba(15,23,42,0.025)] hover:shadow-[0_6px_18px_rgba(15,23,42,0.05)] transition-all duration-200"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 text-xs sm:text-sm leading-snug">
                          {item.title}
                        </div>
                        <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 leading-normal">
                          {item.note}
                        </p>
                      </div>
                      <div
                        dir="ltr"
                        className={`sb-num text-xs sm:text-sm font-semibold shrink-0 ${
                          item.type === "jama"
                            ? "text-emerald-700"
                            : "text-rose-700"
                        }`}
                      >
                        {item.type === "jama" ? "+" : "-"}{" "}
                        {formatPKR(item.amount)}
                      </div>
                    </div>

                    <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 bg-slate-100 px-2.5 py-0.5 rounded-full">
                        <User className="w-3 h-3 text-slate-500" />
                        {item.memberName}
                      </span>

                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 text-slate-400">
                          <Clock className="w-3 h-3" />
                          {item.dateTime}
                        </span>
                        {permissions.canEditEntries && (
                          <button
                            type="button"
                            onClick={() => onEditEntry(item)}
                            title="ترمیم کریں"
                            aria-label={`ترمیم کریں ${item.title}`}
                            className="opacity-70 hover:opacity-100 text-slate-500 hover:text-slate-900 p-1 rounded transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {permissions.canDeleteEntries && (
                          <button
                            type="button"
                            onClick={() => onDeleteEntry(item.id)}
                            title="حذف کریں"
                            aria-label={`حذف کریں ${item.title}`}
                            className="opacity-65 hover:opacity-100 text-slate-400 hover:text-rose-600 p-1 rounded transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

        </div>
      </div>
    </section>
  );
}
