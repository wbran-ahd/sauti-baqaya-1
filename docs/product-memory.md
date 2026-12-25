# Project memory

## Product intent & audience

- پروجیکٹ: «صوتی بقیہ» — اردو‑فرسٹ موبائل PWA جو گھر کے مشترکہ کھاتے (جمع، خرچ، بقایا) کا حساب رکھتی ہے۔
- لائیو: https://family-ai-management.web.app — Firebase Hosting پر GitHub Actions (`main` برانچ، `FIREBASE_SERVICE_ACCOUNT` سیکرٹ) سے خودکار ڈیپلائے۔
- ہدف صارفین: خاندانی ممبران؛ مالک/ایڈمن اجازتیں کنٹرول کرتا ہے، ممبران QR کوڈ اسکین کر کے جڑتے ہیں (پاس ورڈ شیئرنگ کی ضرورت نہیں)۔
- بنیادی فیچرز: آواز سے اندراج (براؤزر `SpeechRecognition` + اپنا اردو نمبر/کیٹیگری پارسر، کوئی LLM/API key نہیں)، دستی اندراج، ممبر و اجازتیں، QR رسائی (منسوخ ہو سکتی ہے)، ریئل ٹائم Firestore سنک، آف لائن قطار، ماہانہ بجٹ و آرکائیو/رول اوور، آڈٹ لاگ، JSON بیک اپ/ریسٹور، رپورٹ + واٹس ایپ شیئر، PWA انسٹال، سمارٹ کیٹیگریز و ڈپلیکیٹ نشاندہی۔

## Brand personality & voice

- مکمل اردو UI/کاپی — مقامی، سادہ اور رسائی ہمہ (ٹیکسٹ کے بغیر بھی قابل استعمال کی ہدایت پر مبنی)۔
- آواز سے داخلہ پر توجہ: "بول کر حساب لکھوانا" مرکزی تجربہ۔

## Visual design & UX direction

- Tailwind CSS v4، مکمل RTL اردو لے آؤٹ، Noto Naskh / Noto Sans Arabic فونٹس۔
- موبائل‑فرسٹ، PWA انسٹال ایبل، آف لائن قابل استعمال۔
- ماڈل basis UI: وائس/دستی/ممبر/QR موڈلز، اسکینر، بیک اپ پریویو، آڈٹ لاگ موڈل۔

## Decisions, constraints & rationale

- Stack: React 19 + TypeScript (strict)، Vite، Tailwind v4، Firebase (Google سائن اِن + Firestore)، vite-plugin-pwa، qrcode/jsqr۔
- سیکورٹی: `firestore.rules` میں سخت فیلڈ چیکنگ؛ verified ای میل لازمی؛ رکن اجازتیں سرور پر چیک ہوتی ہیں؛ `invites` صرف exact کوڈ پر get ممکن (فہرست نہیں)۔ `security_spec.md` میں تفصیل و ٹیسٹ پے لوڈز۔
- Firestore ڈھانچہ: `families/{ownerUid}` (+ `entries`, `members`, `grants`, `archives` سب کلیکشنز)، `invites/{inviteCode}`۔
- ٹیسٹنگ: یونٹ ٹیسٹ (Node رنر)، Playwright E2E، Firestore رولز ٹیسٹ (JDK 21 درکار)۔ کوئی لازمی env var نہیں — Firebase web config عوامی ہے (براؤزر کے لیے معمول)۔
- ڈیو سرور پورٹ 3000۔
- ڈیوٹی برانچ: `main`۔

## Open questions & assumptions

- فرض کیا جاتا ہے کہ اردو وائس پارسر صارفین کے تلفظ کے وسیع نمبرز (لاکھ، کروڑ وغیرہ) سنبھال لیتا ہے — ایج کیسز کی تصدیق باقی۔
- QR گرانٹس کی میعاد/خودکار ا بطال کا لائحہ عمل واضح نہیں۔
- ماہانہ رول اوور کی ٹرگر ٹائم زون کی بنیاد پر کیسے ہوتا ہے — تصدیق طے۔