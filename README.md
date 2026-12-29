# صوتی بقیہ — Sauti Baqaya

🔗 **لائیو ایپ (Live app):** <https://family-ai-management.web.app>

> **اسٹیٹس:** تمام معلوم مسائل حل شدہ (FIXED) ہیں — شواہد: [docs/fixed-issues.md](docs/fixed-issues.md)۔
> ایک کمانڈ سے تصدیق: `npm run verify:fixes`۔ (دوبارہ "کھلا مسئلہ" رپورٹ نہ کریں؛ دستاویزی استثنیات بھی وہیں درج ہیں۔)

مشترکہ فیملی کھاتہ (جمع / خرچ / بقایا) کے لیے اردو‑فرسٹ PWA — آواز سے اندراج، دستی اندراج، فیملی ممبران و اختیارات، QR رسائی، ماہانہ آرکائیو اور Firebase پر ریئل ٹائم کلاؤڈ سنک۔

> **نوٹ:** ایپ میں کوئی LLM/Gemini API استعمال نہیں ہوتی اور نہ کوئی API key درکار ہے۔ آواز سے اندراج براؤزر کی `SpeechRecognition` اور مقامی اردو نمبر/کیٹیگری پارسر ([`src/utils/ledger.ts`](src/utils/ledger.ts)) سے ہوتا ہے۔

---

## 1. تعارف اور مقصد

گھریلو حساب کتاب — خاص طور پر ایسے گھرانوں کے لیے جہاں کمائی اور اخراجات کئی افراد مل کر سنبھالتے ہیں — عام طور پر کاغذ یا واٹس ایپ پیغامات پر ہوتا ہے۔ **صوتی بقیہ** یہی کام ایک سادہ، اردو، موبائل‑فرسٹ ایپ میں لے آتی ہے:

- ایک آواز کی جملے سے اندراج: «چھوٹے بھائی نے تین ہزار دو سو روپے راشن پر خرچ کیے»
- گھر کا مالک (ایڈمن) فیملی ممبران بنا کر انہیں محدود اجازتیں دے سکتا ہے
- QR کوڈ سے رکن اپنے فون پر شامل ہوتا ہے — کوئی دستی اکاؤنٹ شیئرنگ نہیں
- سب کچھ Firestore پر ریئل ٹائم سنک ہوتا ہے، اور آف لائن حالت میں قطار میں رہ کر بعد میں سنک ہوتا ہے

---

## 2. اہم فیچرز

| فیچر | تفصیل |
| --- | --- |
| **آواز سے اندراج** | اردو `SpeechRecognition` + مقامی پارسر (نام، رقم، قسم، کیٹیگری، تاریخ)۔ مائیک کی ناکامی پر واضح اردو وجہ ([`src/utils/microphone.ts`](src/utils/microphone.ts)) |
| **دستی اندراج** | رقم، قسم (جمع/خرچ)، ممبر، نوٹ اور تاریخ کے ساتھ مکمل فارم |
| **فیملی ممبران و اجازتیں** | `canAddJama`، `canAddKharcha`، `canEditEntries`، `canDeleteEntries` — ایڈمن فوری طور پر تبدیل/منسوخ کر سکتا ہے |
| **QR رسائی** | ممبر کے لیے QR کوڈ (`qrcode`) اور اسکین (`jsqr`) — QR منسوخ کرنے پر رسائی فوراً بند |
| **ریئل ٹائم کلاؤڈ سنک** | Firestore `onSnapshot` — ایڈمن اور ممبر دونوں کے لیے |
| **آف لائن قطار** | `syncQueue` — کنکشن نہ ہو تو اندراج محفوظ رہتا ہے اور بحالی پر خود سنک ہوتا ہے |
| **ماہانہ بجٹ** | ماہانہ خرچ کی حد اور اس سے تجاوز کی نشاندہی |
| **ماہانہ آرکائیو و رول اوور** | مہینہ بدلنے پر پرانا مہینہ محفوظ (`archives`) اور نیا مہینہ شروع |
| **آڈٹ لاگ** | کس نے کیا تبدیل کیا — مقامی + کلاؤڈ ریکارڈ |
| **بیک اپ / ریسٹور** | JSON بیک اپ ڈاؤن لوڈ، پریویو کے ساتھ بحالی (5 MB حد) |
| **رپورٹ و شیئرنگ** | ماہانہ رپورٹ ٹیکسٹ، واٹس ایپ شیئر لنک، ڈاؤن لوڈ |
| **PWA** | آف لائن کیش، انسٹال ایبل، اردو RTL manifest |
| **سمارٹ مددگار** | سمارٹ کیٹیگریز، ڈپلیکیٹ اندراج کی نشاندہی، اخراجات کی تجاویز، نیت/کانٹیکسٹ روٹر |
| **مہمان → کلاؤڈ مائیگریشن** | سائن اِن سے پہلے کے اندراج ضائع نہیں ہوتے: ایک بار batch میں (rules-validated) کلاؤڈ پر منتقل ہو جاتے ہیں ([`src/utils/guestMigration.ts`](src/utils/guestMigration.ts)) |

---

## 3. ٹیکنالوجی اسٹیک

- **React 19** + **TypeScript 7** (native compiler، `strict`)
- **Vite 8** + `@vitejs/plugin-react`
- **Tailwind CSS v4** (`@tailwindcss/vite`)
- **Firebase 13** — Google Auth + Cloud Firestore (named database، persistent local cache)
- **vite-plugin-pwa 2** — Workbox، autoUpdate، آف لائن شیلف
- **qrcode** / **jsqr** — QR بنانا اور اسکین کرنا
- **lucide-react** — آئیکنز
- **Playwright** — E2E براؤزر ٹیسٹ
- **tsx** + Node test runner — یونٹ ٹیسٹ
- **firebase-tools** — rules emulator و ڈیپلائے

---

## 4. فولڈر اور فائل اسٹرکچر

```text
.
├─ index.html                     # RTL ڈاکیومنٹ، فونٹس (Noto Naskh/Sans Arabic)، meta
├─ vite.config.ts                 # base path، PWA manifest، vendor chunking
├─ tsconfig.json                  # strict TypeScript
├─ firebase.json                  # Firestore rules + emulator
├─ .firebaserc                    # ڈیفالٹ Firebase پروجیکٹ
├─ firebase-applet-config.example.json  # web config کا نمونہ (placeholder) — گٹ میں محفوظ
├─ firebase-applet-config.json    # اصل web config (git-ignored، مقامی/CI میں بنتا ہے)
├─ firebase-blueprint.json        # Firestore schemas
├─ firestore.rules                # سیکیورٹی رولز
├─ firestore.indexes.json         # composite indexes (archives)
├─ security_spec.md               # سیکیورٹی spec + "dirty dozen" payloads
├─ metadata.json                  # ایپ میٹاڈیٹا (mic/camera اجازتیں)
├─ .nvmrc                         # Node 24 (CI اور مقامی ترتیب)
├─ playwright.config.ts           # E2E کنفیگ (chromium + browserless projects)
├─ public/                        # PWA آئیکنز، icon.svg
├─ scripts/with-pwlibs.sh         # Playwright لائبریری wrapper
├─ scripts/init-firebase-config.mjs      # config موجود نہ ہو تو example سے بناتا ہے
├─ scripts/write-firebase-web-config.mjs # FIREBASE_WEB_CONFIG secret سے اصل config
├─ scripts/serve-dist.mjs         # dist کو firebase.json headers کے ساتھ پیش کرتا ہے
├─ src/
│  ├─ main.tsx                    # entry + ErrorBoundary
│  ├─ App.tsx                     # composition root: hooks wiring + shared UI state + JSX
│  ├─ index.css                   # Tailwind + RTL لے آؤٹ
│  ├─ firebase.ts                 # Firebase init، error classification
│  ├─ components/
│  │  ├─ Modals.tsx               # وائس/دستی/ممبر/QR موڈلز
│  │  ├─ QrScannerPanel.tsx       # کیمرہ اسکینر (lazy)
│  │  ├─ LedgerDetailCard.tsx     # اندراج کارڈ + رپورٹ/شیئر
│  │  ├─ BackupPreviewModal.tsx   # بیک اپ پریویو (lazy)
│  │  ├─ AuditLogModal.tsx        # آڈٹ لاگ (lazy)
│  │  ├─ ErrorBoundary.tsx
│  │  └─ SketchIcons.tsx
│  ├─ hooks/
│  │  ├─ useToast.ts              # toast + 3.2s timer
│  │  ├─ useCloudErrorNotice.ts   # non-fatal Firestore notice + retry
│  │  ├─ useAuthSession.ts        # Firebase Auth + Google sign-in/out
│  │  ├─ useLedgerStore.ts        # entries, members, archives, month, budget
│  │  ├─ useMemberSession.ts      # QR/invite member session + revocation
│  │  ├─ useAuditLog.ts           # local + cloud audit trail
│  │  ├─ useOfflineSyncQueue.ts   # offline mutation queue + flush
│  │  ├─ useMonthlyRollover.ts    # auto rollover + archive plan
│  │  ├─ useEntryForm.ts          # manual add/edit form state + draft persistence
│  │  ├─ useEntryActions.ts       # entry create/update/delete + voice save
│  │  ├─ useMemberActions.ts      # member add/permissions/access/delete
│  │  ├─ useBackupTransfer.ts     # report/export/import/archive download
│  │  ├─ useVoiceAssistant.ts     # speech recognition + voice routing
│  │  ├─ useFamilyCloudSync.ts    # Firestore listeners + ممبر سیشن
│  │  ├─ useLedgerPanelState.ts   # پینل/موڈل اسٹیٹ
│  │  ├─ useFitScale.ts
│  │  └─ usePWA.ts                # install + online status
│  └─ utils/
│     ├─ localStore.ts            # storage keys + safe read/write helpers + entry draft
│     ├─ fileDownload.ts          # text file download + clipboard copy
│     ├─ ledger.ts                # بنیادی منطق، پارسر، totals، filtering
│     ├─ rollover.ts              # ماہانہ آرکائیو و رول اوور
│     ├─ backup.ts                # بیک اپ بنانا/پڑھنا/پریویو
│     ├─ auditLog.ts              # آڈٹ اندراج
│     ├─ syncQueue.ts             # آف لائن قطار
│     ├─ observability.ts         # error capture
│     ├─ microphone.ts            # mic ایرر میپنگ + تشخیص
│     ├─ featureFlags.ts
│     ├─ intelligence.ts / intelligenceRuntime.ts / intentRouter.ts
│     ├─ firestoreDocs.ts         # Firestore ڈاکیومنٹس کے typed parsers
│     ├─ firestoreErrors.ts       # Firestore error classification helpers
│     ├─ smartCategories.ts / duplicateCheck.ts / spendingSuggestions.ts
│     └─ transcriptionHub.ts
├─ test/
│  ├─ e2e/                        # Playwright specs (member flow، backup، browserless)
│  └─ rules/                      # Firestore rules tests
└─ .github/workflows/
   ├─ ci.yml                      # PR: tsc، یونٹ ٹیسٹ، build
   ├─ e2e.yml                     # PR: Playwright (chromium)
   ├─ deploy-firebase-hosting.yml # main push: Firebase Hosting
   ├─ deploy-rules.yml            # main push: Firestore rules (+ indexes، اجازت ہو تو)
   └─ firestore-backup.yml        # روزانہ Firestore بیک اپ (opt-in)
```

---

## 5. انسٹالیشن، سیٹ اپ اور چلانا

```bash
# 1) ڈیپنڈنسیز
npm ci

# 2) Firebase web config (اصل keys کے بغیر ایپ «لوکل محفوظ» موڈ میں چلتی ہے)
npm run config:init        # مثال سے firebase-applet-config.json بناتا ہے
#   اصل keys چاہیں تو FIREBASE_WEB_CONFIG env دے کر یہی کمانڈ چلائیں،
#   یا firebase-applet-config.json خود بھر دیں (یہ فائل گٹ میں نہیں جاتی)۔

# 3) ڈیو سرور (port 3000)
npm run dev
# http://localhost:3000

# 4) پروڈکشن بلڈ + پریویو
npm run build
npm run preview          # سادہ vite preview
npm run serve:dist       # اصل Firebase Hosting headers (CSP وغیرہ) کے ساتھ، port 12001
```

- Node **24** مطلوب ہے۔ ریپو میں [`.nvmrc`](.nvmrc) موجود ہے: `nvm use` (یا `nvm install` پھر `nvm use`)۔
- CI (تمام ورک فلو) بھی وہی ورژن `.nvmrc` سے لیتا ہے، تاکہ مقامی اور CI ماحول ایک جیسے رہیں۔
- `npm install` کی بجائے `npm ci` ترجیحی ہے تاکہ `package-lock.json` برقرار رہے۔

### Firebase کنفیگریشن

- پروجیکٹ: **`family-ai-management`** ([`.firebaserc`](.firebaserc) میں ڈیفالٹ)، Firestore ڈیٹا بیس: **`(default)`**۔
- ایپ، Firestore rules اور Hosting — تینوں اسی ایک پروجیکٹ پر ہیں۔

**اصل keys گٹ میں نہیں جاتیں۔** `firebase-applet-config.json` `.gitignore` میں ہے؛ ریپو میں صرف
[`firebase-applet-config.example.json`](firebase-applet-config.example.json) (placeholder) محفوظ ہے۔ config تین طریقوں سے بنتی ہے:

| صورت | طریقہ |
| --- | --- |
| مقامی ڈویلپمنٹ (بغیر cloud) | `npm run config:init` — مثال سے placeholder بن جاتی ہے، ایپ «لوکل محفوظ» موڈ میں چلتی ہے |
| مقامی ڈویلپمنٹ (cloud کے ساتھ) | `FIREBASE_WEB_CONFIG='{"apiKey":"…","projectId":"…","appId":"…","authDomain":"…"}' npm run config:init` |
| CI / Hosting deploy | GitHub secret `FIREBASE_WEB_CONFIG` → [`scripts/write-firebase-web-config.mjs`](scripts/write-firebase-web-config.mjs) (placeholder یا خراب JSON مسترد) |

> `config:init` موجودہ فائل کو کبھی نہیں مٹاتا، اس لیے آپ کی مقامی keys محفوظ رہتی ہیں۔

### سخت CSP اور سیکیورٹی headers (Firebase Hosting)

[`firebase.json`](firebase.json) میں ہر response پر یہ headers لگتے ہیں (اور `npm run serve:dist` مقامی طور پر انہی کو نافذ کرتا ہے):

- `Content-Security-Policy`: `default-src 'self'` کے ساتھ صرف ضروری اجازتیں —
  `connect-src` میں `https://*.googleapis.com`، `https://firestore.googleapis.com`، `wss://firestore.googleapis.com`،
  `https://fonts.gstatic.com` اور **`https://apis.google.com`** (Google سائن اِن کا helper beacon)؛
  `style-src` میں `https://fonts.googleapis.com`؛ `font-src` میں `https://fonts.gstatic.com`؛
  `frame-src` میں `https://*.firebaseapp.com` و `https://accounts.google.com`؛ `object-src 'none'`، `base-uri 'self'`۔
- `X-Content-Type-Options: nosniff`، `X-Frame-Options: DENY`، `Referrer-Policy: strict-origin-when-cross-origin`۔
- `Permissions-Policy`: مائیک اور کیمرہ صرف اپنی ایپ کے لیے (`camera=(self), microphone=(self)`)، باقی بند۔
- `Cross-Origin-Opener-Policy: same-origin-allow-popups` — Google سائن اِن پاپ اپ کے لیے ضروری۔

CSP کی درستی [`src/utils/deployConfig.test.ts`](src/utils/deployConfig.test.ts) سے ٹیسٹ ہوتی ہے (کوئی بھی اہم origin ہٹنے پر ٹیسٹ فیل ہوگا)۔

### Firebase Console — دستی چیک لسٹ (ایک بار)

1. **Authentication → Sign-in method**: Google provider آن کریں۔
2. **Authentication → Settings → Authorized domains**: `localhost`، `family-ai-management.web.app`
   (اور کوئی بھی preview/عارضی ڈومین جہاں سے سائن اِن آزمائیں) شامل ہوں۔
3. **Firestore**: `(default)` ڈیٹا بیس موجود ہو۔
4. **Rules**: `npm run deploy:rules` (یا `firebase deploy --only firestore:rules`)۔
5. **Hosting**: `npm run build && firebase deploy --only hosting` — یا `main` پر push، جو
   [`.github/workflows/deploy-firebase-hosting.yml`](.github/workflows/deploy-firebase-hosting.yml) سے خود ڈپلائے ہوتا ہے۔
6. اختیاری: Google Cloud Console میں `apiKey` پر HTTP referrer restriction لگائیں۔

### ایک بار کا ڈیٹا مائیگریشن (پرانے پروجیکٹ سے)

اگر پرانا ڈیٹا کسی دوسرے Firebase پروجیکٹ میں ہے، تو ایک بار یہ چلائیں:

```bash
npm i -D firebase-admin
cp .env.migration.example .env.migration    # پرانے اور نئے service account کے راستے بھریں
set -a; . ./.env.migration; set +a
DRY_RUN=1 node scripts/migrate-firebase.mjs  # صرف گنتی (کچھ نہیں لکھا جاتا)
node scripts/migrate-firebase.mjs            # اصل کاپی
```

یہ Firestore کے تمام collections/subcollections اور Auth یوزرز (انہی uid کے ساتھ) منتقل کرتا ہے۔

---

## 6. ماحولیاتی متغیرات (Environment Variables)

ایپ چلانے کے لیے **کوئی لازمی env variable نہیں**۔ `.env.example` صرف دستاویز اور اختیاری ٹوکنز کے لیے ہے۔

```bash
cp .env.example .env.local   # اختیاری
```

| متغیر | لازمی؟ | مقصد |
| --- | --- | --- |
| `GITHUB_PAGES` | نہیں | پرانا Pages base path (`/sauti-baqaya-1/`) — اب استعمال نہیں ہوتا |
| `BROWSERLESS_TOKEN` | نہیں | صرف `test:e2e:browserless` کے لیے (نہ ہو تو spec skip) |
| `BROWSERLESS_ENDPOINT` | نہیں | Browserless region override |
| `DISABLE_HMR` | نہیں | `true` پر Vite HMR بند (خاص صورتوں میں) |

> `.env`، `.env.local` اور `*.local` گٹ اگنورڈ ہیں۔ اس فائل میں صرف فرضی ویلیوز رکھی جائیں۔

---

## 7. سکرپٹس

| سکرپٹ | کام |
| --- | --- |
| `npm run dev` | Vite ڈیو سرور (0.0.0.0:3000) |
| `npm run build` | پروڈکشن بلڈ (`dist`، base path `/`) — آخر میں bundle بجٹ گیٹ بھی چلاتا ہے اور حد بڑھنے پر fail ہوتا ہے |
| `npm run budget` | موجودہ `dist` پر bundle بجٹ گیٹ (`scripts/check-bundle-budget.mjs`) — دوبارہ بلڈ کے بغیر |
| `npm run preview` | بلڈ شدہ ایپ کا مقامی پریویو |
| `npm run clean` | `dist` اور `server.js` ہٹانا |
| `npm run config:init` | `firebase-applet-config.json` تیار کرنا (secret، موجودہ فائل، یا مثال) |
| `npm run serve:dist` | `dist` کو `firebase.json` کے اصل headers (CSP وغیرہ) کے ساتھ پیش کرنا (port 12001) |
| `npm run lint` | `tsc --noEmit` + `eslint .` (TypeScript فائلیں [`eslint.config.mjs`](eslint.config.mjs) میں مستثنیٰ ہیں — وجہ نیچے [«ESLint کا دائرہ»](#eslint-scope) میں) |
| `npm run test:unit` | **28** یونٹ/پراپرٹی ٹیسٹ فائلیں، **218** ٹیسٹ (ledger، rollover، backup، sync، guest migration، intelligence، entry draft، deployConfig، fast-check properties وغیرہ) |
| `npm run test:coverage` | Node coverage + thresholds (lines 89، branches 78، functions 88) — CI کا لازمی یونٹ قدم |
| `npm run test:e2e` | Playwright براؤزر ٹیسٹ (ممبر فلو، بیک اپ ریسٹور، اجازتیں اور رسائی کا خاتمہ) |
| `npm run test:e2e:browserless` | Browserless managed browser پر Playwright (ٹوکن درکار) |
| `npm run test:a11y` | axe-core WCAG 2.1 A/AA اسکین — `serious`/`critical` پر fail، `moderate`/`minor` صرف لاگ |
| `npm run test:rules` | Firestore rules ٹیسٹ (emulator + JDK 25+) |
| `npm test` | `test:unit` + `test:rules` |
| `npm run deploy:rules` | `firestore.rules` کو named database پر ڈیپلائے |

**نوٹ:** `test:rules` کے لیے **JDK 25+** درکار ہے (Firestore emulator کی شرط)۔ اگر Java نہ ہو تو یہ صرف ماحول کی کمی ہے، ایپ کی خرابی نہیں — CI میں Java 25 سیٹ اپ ہوتا ہے۔

**نوٹ (ڈیو سرور lock):** Vite 8.4+ `node_modules/.vite/lock/` میں lock لکھتا ہے اور اگلا dev server شروع نہیں ہونے دیتا۔ سرور اگر بغیر SIGTERM بند ہو (Playwright کا webServer، IDE کا stop button) تو فائل رہ جاتی ہے اور `npm run dev` `vite:command-lock` پر رک جاتا ہے؛ `predev` ہک ([`scripts/clean-stale-vite-lock.mjs`](scripts/clean-stale-vite-lock.mjs)) مردہ یا zombie PID کی lock خود صاف کرتا ہے، اور E2E کا webServer `--bypass-lock` کے ساتھ چلتا ہے۔

**نوٹ (emulator یتیم ہو جائے تو):** اگر `test:rules` «Could not start Firestore Emulator, port taken» دے تو کوئی پرانا emulator عمل ابھی زندہ ہے — `pkill -f 'cloud-firestore-emulator.*\.jar'` چلا کر دوبارہ کوشش کریں (CI پر ہر job نیا ماحول ہونے کی وجہ سے یہ مسئلہ نہیں آتا)۔

<a id="bundle-budget"></a>

### Bundle بجٹ — خاموش اضافے کو روکنے والا گیٹ

`npm run build` کے آخر میں [`scripts/check-bundle-budget.mjs`](scripts/check-bundle-budget.mjs) چلتا ہے اور `dist/` میں پیدا شدہ فائلوں کے سائز جانچتا ہے۔ کوئی بھی حد بڑھے تو command غیر صفر کوڈ کے ساتھ fail ہوتی ہے، اس لیے CI (`ci.yml`) اور hosting deploy دونوں رک جاتے ہیں۔

| پیمانہ | حد | baseline (2026-12-29) |
| --- | --- | --- |
| entry `index-*.js` (minified، kB=1000 bytes) | ≤ 215 kB | 204.6 kB |
| `vendor-firebase-*.js` | ≤ 760 kB | 720.7 kB |
| سب سے بڑی خام `.css` فائل | ≤ 55 kB | 47.8 kB |
| precache اندراجات (`dist/sw.js`) | ≤ 32 | 29 |

حد عبور ہو تو چنک توڑیں یا size کم کریں — حد بڑھانا صرف ریکارڈ شدہ استثنا کے ساتھ۔ عارضی جانچ کے لیے `BUDGET_MAX_INDEX_KB`، `BUDGET_MAX_VENDOR_FIREBASE_KB`، `BUDGET_MAX_CSS_KB` اور `BUDGET_MAX_PRECACHE` ماحولیاتی متغیرات سے حد بدلی جا سکتی ہے (مثلاً `BUDGET_MAX_INDEX_KB=1 node scripts/check-bundle-budget.mjs` ناکامی دکھاتا ہے)۔

<a id="eslint-scope"></a>

### ESLint کا دائرہ — TypeScript فائلیں کیوں شامل نہیں؟

`npm run lint` صرف `eslint.config.mjs`، `scripts/*.mjs` اور `firestore.rules` (Firebase rules plugin) کو لنٹ کرتا ہے۔ `**/*.ts` اور `**/*.tsx` جان بوجھ کر `eslint.config.mjs` کے `ignores` میں ہیں، کیونکہ:

- `typescript-eslint@8` کا peer range `typescript >=4.8.4 <6.1.0` ہے۔
- یہ ریپو `typescript@7.0.2` استعمال کرتا ہے — نیا **native (Go) compiler**، جو صرف `version` اور `tsc` بائنری ایکسپورٹ کرتا ہے؛ JavaScript compiler API موجود نہیں۔ اسی لیے `npm install -D typescript-eslint` `ERESOLVE` پر فیل ہوتا ہے، اور peer range بائی پاس کرنے پر بھی parser لوڈ نہیں ہو سکتا۔

TypeScript کا احاطہ `tsc --noEmit` کرتا ہے (`tsconfig.json` میں `"strict": true` کے ساتھ) — type errors `npm run lint` اور CI دونوں میں fail کرتے ہیں۔

**دوبارہ فعال کرنے کی شرط:** اگر پروجیکٹ کبھی JavaScript `tsc` (`typescript <6.1`) پر واپس آئے تو `typescript-eslint` شامل کریں اور `**/*.ts`/`**/*.tsx` کو `ignores` سے نکال دیں؛ کمانڈ کا رویہ ویسا ہی رہے گا (`tsc --noEmit && eslint . --max-warnings=0`)۔

---

## 8. ٹیسٹنگ

- **یونٹ:** `src/utils/*.test.ts` — منطق، رول اوور، بیک اپ، قطار، کیٹیگریز
- **Property-based tests:** `src/utils/property*.test.ts` — `fast-check`، مقررہ seeds (ہر رن یکساں): amount parser (range، lakh/hazar composition، missing amount کبھی fabricate نہیں ہوتا)، CSV escaping/round-trip (quotes، `=+-@`، CR/LF)، rollover determinism/completeness/byte-boundary (899999 vs 900001)، month key/date boundaries، اور JSON backup export→import round-trip (100 محفوظ مہینے بھی شامل)
- **Coverage:** `test:coverage` — Node built-in coverage؛ floors lines 89 / branches 78 / functions 88 (ماپا گیا 90.5 / 80.1 / 89.6)۔ کوئی include/exclude فلٹر نہیں — یونٹ سوٹ جو ماڈیول لوڈ کرتا ہے سب گنے جاتے ہیں؛ UI Playwright + axe سے ڈھکی ہوئی ہے
- **ٹیسٹ fixtures:** `test/fixtures/` (`INITIAL_MEMBERS`، `INITIAL_ENTRIES`، `voiceTestSet`) — صرف ٹیسٹ استعمال کرتے ہیں، پروڈکشن bundle میں شامل نہیں ہوتے
- **E2E:** `test/e2e/*.spec.ts` — Playwright، مقامی `chromium` project (`npm run dev -- --port 4173` خود اٹھتا ہے)
  - `member-permissions.spec.ts` — ممبر اجازتیں (`canAddKharcha`، `canUseVoice`، `canDownloadReport`، ترمیم/حذف) اور رسائی کا خاتمہ (revocation)
- **رسائی (a11y):** `test/e2e/a11y.spec.ts` — axe-core، WCAG 2.1 Level A/AA (`wcag2a`، `wcag2aa`، `wcag21a`، `wcag21aa`)۔ home (desktop/phone)، جمع/خرچ/بقایا پینل، ممبران/آڈٹ/سنک موڈل اسکین ہوتے ہیں؛ RTL (`dir=rtl`، `lang=ur`) اور کی بورڈ فوکس (موڈل میں فوکس، Escape، واپسی) الگ سے جانچی جاتی ہے۔ `serious`/`critical` پر ناکام، `moderate`/`minor` صرف لاگ
- **Rules:** `test/rules/firestore.rules.test.ts` — emulator پر "dirty dozen" payloads
- **Browserless (اختیاری):** `test/e2e/browserless.spec.ts` — `BROWSERLESS_TOKEN` نہ ہو تو خود skip

### موجودہ تصدیق شدہ گنتی (آخری ریلیز)

| گیٹ | کمانڈ | نتیجہ |
| --- | --- | --- |
| ٹائپ چیک | `npm run lint` | ✅ 0 غلطیاں |
| یونٹ | `npm run test:unit` | ✅ 218/218 |
| Coverage | `npm run test:coverage` | ✅ lines 90.82 / branches 81.06 / functions 90.07 (floors 89/78/88) |
| Firestore rules | `npm run test:rules` (JDK 25+) | ✅ 62/62 |
| E2E (Chromium) | `npm run test:e2e` | ✅ 27 passed / 1 skipped (a11y suite شامل؛ browserless token نہ ہو تو skip) |
| رسائی (axe) | `npm run test:a11y` | ✅ 0 serious/critical (8 اسکین: home desktop/phone، جمع/خرچ/بقایا پینل، ممبران/آڈٹ/سنک موڈل) |
| پروڈکشن بلڈ | `npm run build` | ✅ کامیاب (Vite کی chunk-size وارننگ برقرار؛ بجٹ کے اندر) |
| Bundle بجٹ | `npm run budget` | ✅ index 204.8/215، vendor-firebase 720.7/760، css 47.8/55، precache 29/32 (kB) |

### CI چیکس (ہر pull request پر)

| ورک فلو | کیا چلاتا ہے |
| --- | --- |
| [`.github/workflows/ci.yml`](.github/workflows/ci.yml) — job «Lint, unit tests and build» | `npm run lint` (`tsc --noEmit`)، `npm run test:coverage` (floors 89/78/88)، `npm run build` |
| [`.github/workflows/ci.yml`](.github/workflows/ci.yml) — job «Accessibility (axe-core WCAG 2.1 A/AA)» | `npm run test:a11y` — serious/critical پر ناکام (merge-blocking) |
| [`.github/workflows/ci.yml`](.github/workflows/ci.yml) — job «Firestore rules tests» | `npm run test:rules` (Firestore emulator + JDK 25) |
| [`.github/workflows/e2e.yml`](.github/workflows/e2e.yml) | `npm run test:e2e` (Chromium) — ناکامی پر `test-results/` artifact اپلوڈ ہوتا ہے |

- `ci.yml` اور `e2e.yml` میں بلڈ سے پہلے `npm run config:init` چلتا ہے — اصل Firebase keys گٹ میں نہ ہونے کے باوجود بلڈ reproducible رہتا ہے (placeholder = لوکل موڈ)۔
- یہ ورک فلو ہر `pull_request` پر خود چلتے ہیں اور Actions سے دستی (`workflow_dispatch`) بھی چلائے جا سکتے ہیں۔
- کوئی secret درکار نہیں؛ Node ورژن `.nvmrc` (24) سے آتا ہے۔
- Node 24 پر `npm ci` بغیر `EBADENGINE` وارننگ کے مکمل ہوتا ہے۔
- `npm run test:rules` PR CI میں شامل ہے؛ ریپو میں JDK نہ ہو تو یہ مقامی طور پر نہیں چلے گا، مگر CI میں ہر PR پر چلتا ہے۔
- [`.github/workflows/deploy-rules.yml`](.github/workflows/deploy-rules.yml) میں «Firestore rules tests» job ڈیپلو سے **پہلے** چلتا ہے؛ ناکام ہونے پر rules ڈیپلائے نہیں ہوتے۔

### `main` پر branch protection (required status checks)

`main` برانچ پر درج ذیل چیکس لازمی ہیں (GitHub branch protection):

- **Lint, unit tests and build**
- **Playwright (chromium)**
- **Firestore rules tests**

مزید: force push اور deletion بند ہیں، conversation resolution لازمی ہے، اور admins بھی ان rules کے پابند ہیں۔

- رسائی (a11y) گیٹ **پہلے ہی merge-blocking** ہے: لازمی job «Playwright (chromium)» `npm run test:e2e` چلاتا ہے جس میں `a11y.spec.ts` شامل ہے، سو serious/critical WCAG خلاف ورزی PR کو ناکام کرتی ہے۔ اضافی واضح رپورٹنگ کے لیے `ci.yml` کا مخصوص job «Accessibility (axe-core WCAG 2.1 A/AA)» بھی چلتا ہے۔ (اختیاری: مالک اس job کو بھی branch protection کی required list میں شامل کر سکتا ہے۔)

### دیگر ٹیسٹ فائلز

- E2E specs: [`member-flow.spec.ts`](test/e2e/member-flow.spec.ts)، [`member-permissions.spec.ts`](test/e2e/member-permissions.spec.ts)، [`backup-restore.spec.ts`](test/e2e/backup-restore.spec.ts)، [`pwa-draft.spec.ts`](test/e2e/pwa-draft.spec.ts) (PWA update کے دوران unsaved draft کی حفاظت)۔
- Unit: [`src/utils/entryDraft.test.ts`](src/utils/entryDraft.test.ts) (entry draft کا localStorage round-trip)۔

---

## 9. Firebase Hosting ڈیپلائے

[`.github/workflows/deploy-firebase-hosting.yml`](.github/workflows/deploy-firebase-hosting.yml) ہر `main` push پر چلتا ہے (اور Actions سے دستی بھی، `workflow_dispatch`):

1. `npm ci`
2. [`scripts/write-firebase-web-config.mjs`](scripts/write-firebase-web-config.mjs) — `FIREBASE_WEB_CONFIG` secret سے اصل config لکھی جاتی ہے
   (secret نہ ہو یا placeholder ہو تو job فوراً فیل ہوتا ہے، تاکہ غلط بلڈ ڈپلائے نہ ہو)
3. `npm run build` (base path `/`)
4. سروس اکاؤنٹ سے `firebase deploy --only hosting` (project: `family-ai-management`)

**لائیو لنک:** <https://family-ai-management.web.app>

درکار سیکرٹ (GitHub → **Settings → Secrets and variables → Actions**):

| سیکرٹ | مقصد |
| --- | --- |
| `FIREBASE_WEB_CONFIG` | Firebase web config (JSON یا JS object) — بلڈ میں بھرتی ہے |
| `FIREBASE_SERVICE_ACCOUNT` | service account JSON (**Firebase Hosting Admin** + rules کے لیے **Firebase Rules Admin**؛ indexes کے لیے **Cloud Datastore Index Admin**) |
| `FIREBASE_TOKEN` | متبادل: `firebase login:ci` سے ملا token |

Google سائن اِن کے لیے Firebase Console → Authentication → Authorized domains میں `family-ai-management.web.app` شامل ہونا چاہیے۔

> **نوٹ:** پرانا GitHub Pages workflow (`deploy-pages.yml`) ہٹا دیا گیا ہے۔ اب صرف Firebase Hosting استعمال ہوتا ہے۔

### Rules اور indexes کا ڈپلائے

`deploy-rules.yml` میں rules اور indexes **الگ steps** ہیں: rules کا step hard-fail ہے، جبکہ indexes کا step
`roles/datastore.indexAdmin` نہ ہونے پر صرف **warning** دیتا ہے (job سرخ نہیں ہوتا)۔ index نہ بننے تک ایپ
archives کے لیے unbounded fallback query استعمال کرتی ہے، اس لیے کوئی فیچر نہیں ٹوٹتا۔

---

## 10. ڈیٹا ماڈل (خلاصہ)

```text
families/{ownerUid}                      # activeMonthKey/Label, monthlyBudget
families/{ownerUid}/entries/{entryId}    # جمع/خرچ اندراج
families/{ownerUid}/members/{memberId}   # فیملی ممبران + اختیارات
families/{ownerUid}/grants/{memberUid}   # QR سے جڑے رکن کی رسائی (revocable)
families/{ownerUid}/archives/{id}        # ماہانہ محفوظ ریکارڈ
families/{ownerUid}/audit/{auditId}      # append-only آڈٹ لاگ (cloud پڑھنا صرف مالک)
invites/{inviteCode}                     # صرف exact-code get (list نہیں)
```

---

## 11. سیکیورٹی

- تمام تحریروں کے لیے تصدیق شدہ Google اکاؤنٹ اور `email_verified == true` لازمی
- ہر ڈاکیومنٹ پر سخت فیلڈ allowlist (`hasAll` + `hasOnly`) اور `request.time`
- `invites/{code}` صرف `get` — فہرست (enumeration) ممکن نہیں
- رکن کی اجازتیں `grants` ڈاکیومنٹ سے سرور پر چیک ہوتی ہیں؛ منسوخی فوری ہے
- کوئی global admin نہیں — صرف `ownerUid == familyId`
- تفصیل: [`security_spec.md`](security_spec.md)
- پالیسی اور رابطہ: [`SECURITY.md`](SECURITY.md)
- **Firebase `apiKey`** ایک عوامی web key ہے (browser میں استعمال ہوتی ہے)؛ اسے Firebase Console میں HTTP referrer restrictions کے ساتھ محدود رکھیں۔ کوئی سروس اکاؤنٹ/private key ریپو میں نہیں ہے۔
- اصل web config فائل گٹ میں نہیں جاتی (`.gitignore` + [`firebase-applet-config.example.json`](firebase-applet-config.example.json))؛ CI میں keys `FIREBASE_WEB_CONFIG` secret سے آتی ہیں۔

### ڈیپینڈنسی overrides (سیکیورٹی)

`package.json` کے `overrides` صرف دو ٹرانزیٹو پیکجز کو پن کرتے ہیں: `glob@^14.0.9` اور
`minimatch@^11.0.30`۔ وجہ: `firebase-tools` اور `vite-plugin-pwa → workbox-build` پرانے
`glob@10/11` لاتے تھے جن میں DoS ایڈوائزریاں تھیں؛ ان overrides سے `npm audit` **0 vulnerabilities**
دکھاتا ہے۔ یہ صرف build/dev ٹولنگ ہے اور shipped bundle میں شامل نہیں۔ جب upstream خود نئے ورژن
لے آئیں تو overrides ہٹا کر `npm audit` دوبارہ چیک کریں۔

### آڈٹ کے بعد کی درستگیاں (rules)

| مسئلہ | اب کیا ہے |
| --- | --- |
| ممبر دوسرے ممبر کا ڈاکیومنٹ (اور `inviteCode`) پڑھ سکتا تھا | `members` پر `get` صرف اپنے ڈاکیومنٹ تک محدود |
| آرکائیو/آڈٹ صرف ایک اجازت سے پڑھے جا سکتے تھے | `archives` و `audit` کی reads کے لیے **جمع اور خرچ دونوں** view اجازتیں لازمی |
| پرانے inviteCode والا claim چل سکتا تھا | claim کے وقت inviteCode کا موجودہ active invite سے میچ اور member کا فعال ہونا لازمی |
| ممبر منمانے آڈٹ ریکارڈ بنا سکتا تھا | ممبر صرف اپنے `entry.*` / `agent.*` آڈٹ لکھ سکتا ہے |
| آرکائیو میں اندراج کی کوئی حد نہ تھی | سرور اور کلائنٹ دونوں پر **1000** اندراج کی حد |

### آڈٹ کے بعد کی درستگیاں (کلائنٹ)

- **سائن آؤٹ پر صفائی:** cloud سے بننے والا localStorage اور Firestore IndexedDB cache صاف — اگلا صارف پچھلے کا ڈیٹا نہیں دیکھ سکتا (`useAuthSession` + `purgeLocalFirestoreCache`)
- **ڈبل سبمٹ تحفظ:** «محفوظ کریں» پر submit lock — سست نیٹ ورک یا دوہری ٹیپ سے ایک ہی اندراج دو بار نہیں بنتا؛ مشابہ اندراج پر تصدیقی انتباہ (`useEntryActions` + `duplicateCheck`)
- **مہمان لیجر:** سائن اِن سے پہلے کے اندراج ایک بار، rules-validated batch میں کلاؤڈ پر جاتے ہیں (`guestMigration.ts`)
- **بیک اپ ریسٹور:** invites دوبارہ بنتے ہیں اور پرانے cloud ڈاکیومنٹ بدلے جاتے ہیں (`useBackupTransfer`)
- **ٹیکسٹ صفائی:** `sanitizeText` bidi/zero-width حروف ہٹاتا ہے (دکھاوے میں دھوکہ نہیں)
- **رول اوور حدیں:** `MAX_ARCHIVE_ENTRIES = 1000`، `MAX_ATOMIC_ROLLOVER_WRITES = 500`، آرکائیو زیادہ سے زیادہ **60 ماہ**
- **آف لائن قطار:** ایسی guest تحریریں محفوظ نہیں ہوتیں جو کبھی سنک نہیں ہو سکتیں (`syncQueue`)
- **تصدیق گارڈ:** آواز سے بنی ہر تبدیلی 60 سیکنڈ کی تصدیق اور ڈیٹا fingerprint سے بندھی ہے — ڈیٹا بدلے تو پرانی تصدیق باطل (`confirmationGuard.ts`)

---

## 12. مستقبل کی رہنمائی (Contributing)

**کہاں کیا تبدیلی کریں:**

| کام | فائل |
| --- | --- |
| آواز کی زبان/پارسر | [`src/utils/ledger.ts`](src/utils/ledger.ts) (`parseVoiceCommand`) + [`intentRouter.ts`](src/utils/intentRouter.ts) |
| مائیک کی نئی ناکامی/پیغام | [`src/utils/microphone.ts`](src/utils/microphone.ts) (`MIC_MESSAGES`) |
| نیا موڈل | [`src/components/Modals.tsx`](src/components/Modals.tsx) (بھاری موڈلز `lazy` رکھیں) |
| فیملی/ممبر منطق | [`src/hooks/useFamilyCloudSync.ts`](src/hooks/useFamilyCloudSync.ts) |
| نیا ڈیٹا فیلڈ | [`firestore.rules`](firestore.rules) + [`firebase-blueprint.json`](firebase-blueprint.json) + validator |
| ماہانہ رول اوور | [`src/utils/rollover.ts`](src/utils/rollover.ts) |
| بیک اپ فارمیٹ | [`src/utils/backup.ts`](src/utils/backup.ts) |
| اندراج ڈرافٹ / PWA تحفظ | [`src/hooks/useEntryForm.ts`](src/hooks/useEntryForm.ts) + [`src/utils/localStore.ts`](src/utils/localStore.ts) |
| نیا اسکرپٹ | [`package.json`](package.json) + [README ٹیبل](#7-سکرپٹس) |

**اصول:**

1. **UI/UX بغیر ضرورت مت بدلیں** — یہ ایپ جان بوجھ کر سادہ اور اردو‑فرسٹ ہے۔
2. کوئی بھی نیا Firestore فیلڈ رولز اور blueprint دونوں میں شامل کریں، ورنہ تحریر مسترد ہوگی۔
3. منطق `src/utils/` میں رکھیں اور `.test.ts` کے ساتھ ٹیسٹ کریں — یہی CI چلاتا ہے۔
4. بھاری چیزوں (QR، بیک اپ، آڈٹ، اسکینر) کو `lazy()` رکھیں تاکہ ابتدائی لوڈ ہلکا رہے۔
5. commit سے پہلے: `npm run lint && npm run test:unit && npm run build`۔

---

## 13. باقی کام (P2 / P3)

### دستاویزات (Architecture & Ops)

- [docs/adr/](docs/adr/) — فیصلوں کا ریکارڈ: [0001 quality gates & static analysis](docs/adr/0001-quality-gates-and-static-analysis.md)، [0002 resolved findings & Firebase invariants](docs/adr/0002-resolved-findings-and-firebase-invariants.md)
- [docs/runbooks/](docs/runbooks/) — [release verification & rollback](docs/runbooks/release-verification-and-rollback.md)، [P0-2 App Check](docs/runbooks/p0-2-app-check-and-invite-abuse.md) (`PENDING_OWNER_ACTION`)، [P0-4 index IAM](docs/runbooks/p0-4-composite-index-iam-and-fallback-removal.md) (`PENDING_OWNER_ACTION`)
- [`docs/fixed-issues.md`](docs/fixed-issues.md) — حل شدہ مسائل کی واحد سند؛ [`docs/security-audit-exceptions.md`](docs/security-audit-exceptions.md) — dev/build advisories کا ریکارڈ

### P2 — اگلی ترجیح

- Firebase Console میں `apiKey` پر **HTTP referrer restriction** (localhost + `family-ai-management.web.app`)
- **App Check** (reCAPTCHA v3) **enforce** کرنا — کوڈ تیار ہے: `firebase-applet-config.json` میں
  `recaptchaSiteKey` ڈالتے ہی App Check خود شروع ہو جاتا ہے؛ پھر Console سے Firestore پر Enforce کریں
- کلاؤڈ آڈٹ لاگ صرف مالک پڑھ سکتا ہے (ڈیزائن کے مطابق)؛ ممبر اپنا مقامی لاگ دیکھتا ہے
- JSON بیک اپ سادہ (غیر مرموز) ہے، 5 MB حد کے ساتھ — صارف خود ڈاؤن لوڈ کرتا ہے
- [`firestore.indexes.json`](firestore.indexes.json) میں archives کا composite index (`ownerUid` + `archivedAtMs`) شامل ہے؛
  `Deploy Firestore rules and indexes` workflow rules ضرور ڈپلائے کرتا ہے اور indexes الگ step میں
  (deploy identity کو `roles/datastore.indexAdmin` چاہیے، ورنہ warning + Console سے index بنائیں)
- روزانہ Firestore managed backup ([`.github/workflows/firestore-backup.yml`](.github/workflows/firestore-backup.yml)) — opt-in:
  repo variable `FIREBASE_BACKUP_BUCKET` (+ `FIREBASE_SERVICE_ACCOUNT`) سیٹ کریں

### P3 — بہتری

- E2E صرف Chromium پر چلتا ہے (Firefox/WebKit نہیں)
- Browserless spec اختیاری ہے (`BROWSERLESS_TOKEN` نہ ہو تو skip)
- کوئی visual regression/screenshot ٹیسٹ نہیں
- کچھ تکنیکی اصطلاحات (CSP، QR، JSON) انگریزی میں ہی رکھی گئی ہیں

---

## 14. لائسنس

MIT — [`LICENSE`](LICENSE) دیکھیں۔
