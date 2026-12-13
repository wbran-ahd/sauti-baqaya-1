# صوتی بقیہ — Sauti Baqaya

🔗 **لائیو ایپ (Live app):** <https://family-ai-management.web.app>

مشترکہ فیملی کھاتہ (جمع / خرچ / بقایا) کے لیے اردو‑فرسٹ PWA — آواز سے اندراج، دستی اندراج، فیملی ممبران و اختیارات، QR رسائی، ماہانہ آرکائیو اور Firebase پر ریئل ٹائم کلاؤڈ سنک۔

> **نوٹ:** ایپ میں کوئی LLM/Gemini API استعمال نہیں ہوتی اور نہ کوئی API key درکار ہے۔ آواز سے اندراج براؤزر کی `SpeechRecognition` اور مقامی اردو نمبر/کیٹیگری پارسر (`src/utils/ledger.ts`) سے ہوتا ہے۔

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
| **آواز سے اندراج** | اردو `SpeechRecognition` + مقامی پارسر (نام، رقم، قسم، کیٹیگری، تاریخ)۔ مائیک کی ناکامی پر واضح اردو وجہ (`src/utils/microphone.ts`) |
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
| **ذہانت کے مددگار** | سمارٹ کیٹیگریز، ڈپلیکیٹ اندراج کی نشاندہی، اخراجات کی تجاویز، نیت/کانٹیکسٹ روٹر |

---

## 3. ٹیکنالوجی اسٹیک

- **React 19** + **TypeScript 5.x** (`strict`)
- **Vite 6.x** + `@vitejs/plugin-react`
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

```
.
├─ index.html                     # RTL ڈاکیومنٹ، فونٹس (Noto Naskh/Sans Arabic)، meta
├─ vite.config.ts                 # base path، PWA manifest، vendor chunking
├─ tsconfig.json                  # strict TypeScript
├─ firebase.json                  # Firestore rules + emulator
├─ .firebaserc                    # ڈیفالٹ Firebase پروجیکٹ
├─ firebase-applet-config.json    # Firebase web config (عوامی apiKey)
├─ firebase-blueprint.json        # Firestore schemas
├─ firestore.rules               # سیکیورٹی رولز
├─ security_spec.md               # سیکیورٹی spec + "dirty dozen" payloads
├─ metadata.json                  # ایپ میٹاڈیٹا (mic/camera اجازتیں)
├─ .nvmrc                         # Node 24 (CI اور مقامی ترتیب)
├─ playwright.config.ts           # E2E کنفیگ (chromium + browserless projects)
├─ public/                        # PWA آئیکنز، icon.svg
├─ scripts/with-pwlibs.sh         # Playwright لائبریری wrapper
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
│     ├─ smartCategories.ts / duplicateCheck.ts / spendingSuggestions.ts
│     └─ transcriptionHub.ts
├─ test/
│  ├─ e2e/                        # Playwright specs (member flow، backup، browserless)
│  └─ rules/                      # Firestore rules tests
└─ .github/workflows/
   ├─ ci.yml                      # PR: tsc، یونٹ ٹیسٹ، build
   ├─ e2e.yml                     # PR: Playwright (chromium)
   ├─ deploy-firebase-hosting.yml # main push: Firebase Hosting
   └─ deploy-rules.yml            # main push: Firestore rules
```

---

## 5. انسٹالیشن، سیٹ اپ اور چلانا

```bash
# 1) ڈیپینڈنسیز
npm ci

# 2) ڈیو سرور (port 3000)
npm run dev
# http://localhost:3000

# 3) پروڈکشن بلڈ + پریویو
npm run build
npm run preview
```

- Node **24** مطلوب ہے۔ ریپو میں `.nvmrc` موجود ہے: `nvm use` (یا `nvm install` پھر `nvm use`)۔
- CI (تمام ورک فلو) بھی وہی ورژن `.nvmrc` سے لیتا ہے، تاکہ مقامی اور CI ماحول ایک جیسے رہیں۔
- `npm install` کی بجائے `npm ci` ترجیحی ہے تاکہ `package-lock.json` برقرار رہے۔

### Firebase کنفیگریشن

Firebase کی web config `firebase-applet-config.json` میں ہے (project: `family-ai-management`، ڈیٹا بیس: `(default)`)۔ پوری ایپ، Firestore rules اور Hosting سب اسی ایک پروجیکٹ پر ہیں۔

Google سائن اِن کام کرنے کے لیے ہوسٹ کو Firebase Console → **Authentication → Settings → Authorized domains** میں شامل کریں:

- `localhost` (ڈویلپمنٹ)
- `family-ai-management.web.app` (Firebase Hosting)

رولز ڈیپلائے کرنے کے لیے:

```bash
firebase login
npm run deploy:rules
```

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
| `npm run build` | پروڈکشن بلڈ (`dist`، base path `/`) |
| `npm run preview` | بلڈ شدہ ایپ کا مقامی پریویو |
| `npm run clean` | `dist` اور `server.js` ہٹانا |
| `npm run lint` | `tsc --noEmit` ٹائپ چیک |
| `npm run test:unit` | 18 یونٹ ٹیسٹ فائلیں (ledger، rollover، backup، sync، intelligence، entry draft وغیرہ) |
| `npm run test:e2e` | Playwright براؤزر ٹیسٹ (ممبر فلو، بیک اپ ریسٹور، اجازتیں اور رسائی کا خاتمہ) |
| `npm run test:e2e:browserless` | Browserless managed browser پر Playwright (ٹوکن درکار) |
| `npm run test:rules` | Firestore rules ٹیسٹ (emulator + JDK 21+) |
| `npm test` | `test:unit` + `test:rules` |
| `npm run deploy:rules` | `firestore.rules` کو named database پر ڈیپلائے |

**نوٹ:** `test:rules` کے لیے **JDK 21+** درکار ہے (Firestore emulator کی شرط)۔ اگر Java نہ ہو تو یہ صرف ماحول کی کمی ہے، ایپ کی خرابی نہیں — CI میں Java 21 سیٹ اپ ہوتا ہے۔

---

## 8. ٹیسٹنگ

- **یونٹ:** `src/utils/*.test.ts` — منطق، رول اوور، بیک اپ، قطار، کیٹیگریز
- **E2E:** `test/e2e/*.spec.ts` — Playwright، مقامی `chromium` project (`npm run dev -- --port 4173` خود اٹھتا ہے)
  - `member-permissions.spec.ts` — ممبر اجازتیں (`canAddKharcha`، `canUseVoice`، `canDownloadReport`، ترمیم/حذف) اور رسائی کا خاتمہ (revocation)
- **Rules:** `test/rules/firestore.rules.test.ts` — emulator پر "dirty dozen" payloads
- **Browserless (اختیاری):** `test/e2e/browserless.spec.ts` — `BROWSERLESS_TOKEN` نہ ہو تو خود skip

### CI چیکس (ہر pull request پر)

| ورک فلو | کیا چلاتا ہے |
| --- | --- |
| `.github/workflows/ci.yml` — job «Lint, unit tests and build» | `npm run lint` (`tsc --noEmit`)، `npm run test:unit`، `npm run build` |
| `.github/workflows/ci.yml` — job «Firestore rules tests» | `npm run test:rules` (Firestore emulator + JDK 21) |
| `.github/workflows/e2e.yml` | `npm run test:e2e` (Chromium) — ناکامی پر `test-results/` artifact اپلوڈ ہوتا ہے |

- یہ ورک فلو ہر `pull_request` پر خود چلتے ہیں اور Actions سے دستی (`workflow_dispatch`) بھی چلائے جا سکتے ہیں۔
- کوئی secret درکار نہیں؛ Node ورژن `.nvmrc` (24) سے آتا ہے۔
- Node 24 پر `npm ci` بغیر `EBADENGINE` وارننگ کے مکمل ہوتا ہے۔
- `npm run test:rules` PR CI میں شامل ہے؛ ریپو میں JDK نہ ہو تو یہ مقامی طور پر نہیں چلے گا، مگر CI میں ہر PR پر چلتا ہے۔
- `.github/workflows/deploy-rules.yml` میں «Firestore rules tests» job ڈیپلو سے **پہلے** چلتا ہے؛ ناکام ہونے پر rules ڈیپلائے نہیں ہوتے۔

### `main` پر branch protection (required status checks)

`main` برانچ پر درج ذیل چیکس لازمی ہیں (GitHub branch protection):

- **Lint, unit tests and build**
- **Playwright (chromium)**
- **Firestore rules tests**

مزید: force push اور deletion بند ہیں، conversation resolution لازمی ہے، اور admins بھی ان rules کے پابند ہیں۔

- E2E specs: `member-flow.spec.ts`، `member-permissions.spec.ts`، `backup-restore.spec.ts`، `pwa-draft.spec.ts` (PWA update کے دوران unsaved draft کی حفاظت)۔
- Unit: `src/utils/entryDraft.test.ts` (entry draft کا localStorage round-trip)۔

---

## 9. Firebase Hosting ڈیپلائے

`.github/workflows/deploy-firebase-hosting.yml` ہر `main` push پر چلتا ہے (اور Actions سے دستی بھی، `workflow_dispatch`):

1. `npm ci`
2. `npm run build` (base path `/`)
3. سروس اکاؤنٹ سے `firebase deploy --only hosting` (project: `family-ai-management`)

**لائیو لنک:** <https://family-ai-management.web.app>

درکار سیکرٹ: GitHub → **Settings → Secrets and variables → Actions** میں `FIREBASE_SERVICE_ACCOUNT` — Firebase پروجیکٹ کا service account JSON، جس کے پاس **Firebase Hosting Admin** رول ہو۔

Google سائن اِن کے لیے Firebase Console → Authentication → Authorized domains میں `family-ai-management.web.app` شامل ہونا چاہیے۔

> **نوٹ:** پرانا GitHub Pages workflow (`deploy-pages.yml`) ہٹا دیا گیا ہے۔ اب صرف Firebase Hosting استعمال ہوتا ہے۔

---

## 10. ڈیٹا ماڈل (خلاصہ)

```
families/{ownerUid}                      # activeMonthKey/Label, monthlyBudget
families/{ownerUid}/entries/{entryId}    # جمع/خرچ اندراج
families/{ownerUid}/members/{memberId}   # فیملی ممبران + اختیارات
families/{ownerUid}/grants/{memberUid}   # QR سے جڑے رکن کی رسائی (revocable)
families/{ownerUid}/archives/{id}        # ماہانہ محفوظ ریکارڈ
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
- **Firebase `apiKey`** ایک عوامی web key ہے (browser میں استعمال ہوتی ہے)؛ اسے Firebase Console میں HTTP referrer restrictions کے ساتھ محدود رکھیں۔ کوئی سروس اکاؤنٹ/private key ریپو میں نہیں ہے۔

---

## 12. مستقبل کی رہنمائی (Contributing)

**کہاں کیا تبدیلی کریں:**

| کام | فائل |
| --- | --- |
| آواز کی زبان/پارسر | `src/utils/ledger.ts` (`parseVoiceCommand`) + `intentRouter.ts` |
| مائیک کی نئی ناکامی/پیغام | `src/utils/microphone.ts` (`MIC_MESSAGES`) |
| نیا موڈل | `src/components/Modals.tsx` (بھاری موڈلز `lazy` رکھیں) |
| فیملی/ممبر منطق | `src/hooks/useFamilyCloudSync.ts` |
| نیا ڈیٹا فیلڈ | `firestore.rules` + `firebase-blueprint.json` + validator |
| ماہانہ رول اوور | `src/utils/rollover.ts` |
| بیک اپ فارمیٹ | `src/utils/backup.ts` |
| اندراج ڈرافٹ / PWA تحفظ | `src/hooks/useEntryForm.ts` + `src/utils/localStore.ts` |
| نئی اسکرپٹ | `package.json` + README ٹیبل |

**اصول:**

1. **UI/UX بغیر ضرورت مت بدلیں** — یہ ایپ جان بوجھ کر سادہ اور اردو‑فرسٹ ہے۔
2. کوئی بھی نیا Firestore فیلڈ رولز اور blueprint دونوں میں شامل کریں، ورنہ تحریر مسترد ہوگی۔
3. منطق `src/utils/` میں رکھیں اور `.test.ts` کے ساتھ ٹیسٹ کریں — یہی CI چلاتا ہے۔
4. بھاری چیزوں (QR، بیک اپ، آڈٹ، اسکینر) کو `lazy()` رکھیں تاکہ ابتدائی لوڈ ہلکا رہے۔
5. commit سے پہلے: `npm run lint && npm run test:unit && npm run build`۔

---

## 13. لائسنس

MIT — [`LICENSE`](LICENSE) دیکھیں۔
