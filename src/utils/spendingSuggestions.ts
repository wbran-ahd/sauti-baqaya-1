// صوتی بقیہ — Smart Spending Suggestions (Background Advisory Only)
//
// صرف پس منظر میں استعمال: historical entries، category trends، balances،
// اور monthly patterns کا continuous analysis کر کے actionable Urdu
// savings / spending-control insights generate کرتا ہے۔
// صارف کے لیے strictly advisory — کوئی بھی automatic mutation of financial
// figures یا records نہیں۔
//
// UI/UX impact: صفر۔ صرف suggestions text واپس آتے ہیں، کوئی write نہیں۔

import { sanitizeText } from "./ledger";

export interface SpendingAdvice {
  /** Short Urdu insight line. */
  insightUrdu: string;
  /** Why this insight is being raised (Urdu). */
  reasonUrdu: string;
  /** Simple advisory severity hint. */
  kind: "spending_watch" | "balance_positive" | "category_watch" | "rollover_ready" | "general";
  /** Optional category label the insight relates to. */
  category?: string;
}

/**
 * Deterministically analyze current entries/budget + archived months and
 * return advisory Urdu spending insights. No mutation, no side effects.
 */
export function generateSuggestions(
  currentEntries: Array<{ type: "jama" | "kharcha"; amount: number; title: string; memberName: string; dateTime: string; createdAtMs?: number }>,
  currentMonthLabel: string,
  monthlyBudget: number,
  archivedMonths: Array<{ monthKey: string; monthLabel: string; totalJama: number; totalKharcha: number; closingBaqi: number; entriesCount: number }>
): SpendingAdvice[] {
  const advice: SpendingAdvice[] = [];

  const totalJama = currentEntries.filter((e) => e.type === "jama").reduce((s, e) => s + (e.amount || 0), 0);
  const totalKharcha = currentEntries.filter((e) => e.type === "kharcha").reduce((s, e) => s + (e.amount || 0), 0);
  const balance = totalJama - totalKharcha;

  // Balance health.
  if (balance > 0) {
    advice.push({
      insightUrdu: `کھاتے میں ${balance} روپیوں کی بقایا باقی ہے۔`,
      reasonUrdu: `جمع اور خرچ کے موازنے سے کھاتے کی زندگی پر نقطہ نظر۔`,
      kind: "balance_positive",
    });
  } else if (balance < 0) {
    advice.push({
      insightUrdu: `کھاتے کا نقصان ${Math.abs(balance)} روپیے ہے — جمع سے زیادہ خرچ ہوا۔`,
      reasonUrdu: `کھاتے کی یادداشت محتاط رکھنے کی ضرورت ہے۔`,
      kind: "spending_watch",
    });
  }

  // Monthly budget usage.
  if (monthlyBudget > 0 && totalKharcha > 0) {
    const pct = Math.min(100, Math.round((totalKharcha / monthlyBudget) * 100));
    if (pct >= 100) {
      advice.push({
        insightUrdu: `ماہانہ خرچ حد پوری ہو گئی۔`,
        reasonUrdu: `آپ کی ماہانہ بجٹ حد کے ساتھ موازنہ کرتے ہوئے۔`,
        kind: "spending_watch",
        category: "بجٹ",
      });
    } else if (pct >= 80) {
      advice.push({
        insightUrdu: `ماہانہ خرچ حد کے قریب پہنچ گئی (${pct} فیصد)`,
        reasonUrdu: `آپ کی ماہانہ بجٹ حد کے قریب آ گئی ہے۔`,
        kind: "spending_watch",
        category: "بجٹ",
      });
    } else {
      advice.push({
        insightUrdu: `ابھی تک ماہانہ خرچ کا ${pct} فیصد حصہ استعمال ہو چکا ہے۔`,
        reasonUrdu: `بجٹ کا��حافظہ، باقی مقدار کا حساب۔`,
        kind: "general",
        category: "بجٹ",
      });
    }
  }

  // Simple category trend: which category has the most entries.
  const byCategory = new Map<string, number>();
  for (const e of currentEntries) {
    const cat = sanitizeText(e.title, 60);
    byCategory.set(cat, (byCategory.get(cat) || 0) + 1);
  }
  let topCat = "";
  let topCount = 0;
  for (const [cat, count] of byCategory) {
    if (count > topCount) {
      topCount = count;
      topCat = cat;
    }
  }
  if (topCat && topCount >= 2) {
    advice.push({
      insightUrdu: `${topCount} سے زیادہ ریکارڈز ${topCat} کی طرف اشارہ کرتے ہیں۔`,
      reasonUrdu: `زیادہ تعداد والے category کی بنیاد پر مشورہ۔`,
      kind: "category_watch",
      category: topCat,
    });
  }

  // Rollover readiness: if the current month is ending and balance is positive.
  const lastArchive = archivedMonths[archivedMonths.length - 1];
  if (lastArchive && balance > 0) {
    advice.push({
      insightUrdu: `پچھلے مہینے (${lastArchive.monthLabel}) کی بقایا ${lastArchive.closingBaqi} تھی۔`,
      reasonUrdu: `مہینے سے مہینہ موازنہ کرتے ہوئے۔`,
      kind: "rollover_ready",
      category: lastArchive.monthLabel,
    });
  }

  return advice;
}
