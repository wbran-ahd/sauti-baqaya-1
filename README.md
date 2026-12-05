# صوتی بقیہ — Sauti Baqaya

مشترکہ فیملی کھاتہ (جمع / خرچ / بقایا) — اردو وائس انٹری، دستی اندراج، فیملی ممبران، QR رسائی اور Firebase پر ریئل ٹائم کلاؤڈ سنک کے ساتھ PWA۔

اس ایپ میں کوئی AI سروس استعمال نہیں ہوتی: نہ کوئی Gemini/LLM API کال ہے اور نہ کوئی API key درکار ہے۔ آواز سے اندراج براؤزر کی `SpeechRecognition` اور مقامی اردو نمبر/کیٹیگری پارسر (`src/utils/ledger.ts`) سے ہوتا ہے۔

## Stack

- React 19 + TypeScript + Vite
- Tailwind CSS v4
- Firebase Auth (Google) + Cloud Firestore (named database: `ai-studio-d84557f0-f51a-419e-86f9-8a69a68a8cb7`)
- `vite-plugin-pwa` (آف لائن کیش، انسٹال ایبل)

## سیٹ اپ

1. معاملہ کو کاپی کریں: `cp .env.example .env` (لازمی نہیں — ایپ کو کسی بیرونی انوائرنمنٹ ویری ایبل کی ضرورت نہیں ہے)
2. Firebase کنفیگریشن `firebase-applet-config.json` میں ہے (یہ پابند نہیں ہے)
3. نمائندہ: `npm ci`
4. دیوار: `npm run dev` (# http://localhost:3000)

Firebase کی کنفیگریشن `firebase-applet-config.json` میں ہے۔ Google سائن اِن کے لیے اس ہوسٹ کو Firebase Console → Authentication → Settings → Authorized domains میں شامل ہونا چاہیے (مثلاً `localhost` اور GitHub Pages کا `wbran-ahd.github.io`)۔

## سکرپٹس

| سکرپٹ | کام |
| --- | --- |
| `npm run dev` | ڈیو سرور (port 3000) |
| `npm run build` | پروڈکشن بلڈ (`GITHUB_PAGES=true` کے ساتھ Pages بیس پاتھ) |
| `npm run lint` | `tsc --noEmit` (TypeScript چیک) |
| `npm run test:unit` | `src/utils/*.test.ts` کے یونٹ ٹیسٹ (ledger، rollover، backup) |
| `npm run test:e2e` | Playwright براؤزر ٹیسٹ (ممبر جوائن / لیو / ایڈمن موڈ) |
| `npm run test:rules` | Firestore rules ٹیسٹ (Firestore emulator + Java درکار) |
| `npm run deploy:rules` | `firestore.rules` کو اسی named database پر ڈیپلائے (firebase login درکار) |

`npm run test:rules` کا ایمولیٹر چلانے کے لیے **JDK 21** (یا اس سے اوپر) درکار ہے۔ CI میں Temurin 21 استعمال ہوتا ہے۔

## Firestore

- `firebase.json` میں `firestore` ایک array ہے اور یہ اصل named database کو نشانہ بناتا ہے؛ `(default)` ڈیٹا بیس پر رولز نہیں جاتے۔
- `firestore.rules` ڈیفالٹ-ڈینی سے شروع ہوتا ہے، ہر تحریر کو validator سے گزارتا ہے، اور ممبر کی ٹائپ تبدیل کرنے پر متعلقہ add اجازت لازم رکھتا ہے۔

## GitHub Pages preview

`.github/workflows/deploy-pages.yml` پر push ہونے پر `GITHUB_PAGES=true npm run build` چل کر `dist` Pages پر شائع ہوتا ہے: `https://wbran-ahd.github.io/sauti-baqaya-1/`

## CI/Workflow

GitHub Pages deploy کے لیے workflow میں درج ذیل چیکس شامل ہیں:
- TypeScript چیک (`tsc --noEmit`)
- یونٹ ٹیسٹس (`npm run test:unit`)
- Firestore rules ٹیسٹس (`npm run test:rules`) — JDK 21+ کے ساتھ
- Playwright براؤزر ٹیسٹس (`npm run test:e2e`) — Chromium کے ساتھ
- پروڈکشن بلڈ (`GITHUB_PAGES=true npm run build`)

## ڈیٹا ماڈل (خلاصہ)

```
families/{ownerUid}                      # activeMonthKey/Label, monthlyBudget
families/{ownerUid}/entries/{entryId}    # جمع/خرچ اندراج
families/{ownerUid}/members/{memberId}   # فیملی ممبران + اختیارات
families/{ownerUid}/grants/{memberUid}   # QR سے جڑے رکن کی رسائی (revocable)
families/{ownerUid}/archives/{id}        # ماہانہ محفوظ ریکارڈ
invites/{inviteCode}                     # صرف exact-code lookups
```