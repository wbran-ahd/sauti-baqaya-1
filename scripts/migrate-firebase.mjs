#!/usr/bin/env node
/**
 * ایک بار چلنے والا مائیگریشن: پرانا Firebase پروجیکٹ -> نیا پروجیکٹ۔
 *
 * کیا کرتا ہے:
 *   1) پرانے نامزد (named) ڈیٹا بیس کے تمام collections اور subcollections
 *      کو نئے پروجیکٹ کے ڈیفالٹ ڈیٹا بیس میں کاپی کرتا ہے۔
 *   2) Auth یوزرز کو انہی uid کے ساتھ نئے پروجیکٹ میں درآمد کرتا ہے
 *      (Google سائن اِن یوزرز کے لیے پاس ورڈ درکار نہیں)۔
 *
 * استعمال (نمونہ .env.migration.example دیکھیں):
 *   npm i -D firebase-admin
 *   set -a; . ./.env.migration; set +a
 *   node scripts/migrate-firebase.mjs
 *
 * ماحولیاتی متغیرات:
 *   OLD_SERVICE_ACCOUNT  پرانے پروجیکٹ کا service account JSON کی فائل کا راستہ
 *   OLD_PROJECT_ID       پرانے پروجیکٹ کا ID
 *   OLD_DATABASE_ID      پرانے ڈیٹا بیس کا ID (named database؛ خالی چھوڑیں اگر default ہو)
 *   NEW_SERVICE_ACCOUNT  نئے پروجیکٹ (family-ai-management) کا service account JSON
 *   DRY_RUN=1            صرف گنتی کرتا ہے، کچھ نہیں لکھتا
 */
import { readFileSync } from "node:fs";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

const NEW_PROJECT = "family-ai-management";

function required(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`✗ متغیر موجود نہیں: ${name}`);
    process.exit(1);
  }
  return value;
}

function serviceAccount(pathVar) {
  const json = JSON.parse(readFileSync(required(pathVar), "utf8"));
  return cert(json);
}

const dryRun = process.env.DRY_RUN === "1";
const oldApp = initializeApp(
  { credential: serviceAccount("OLD_SERVICE_ACCOUNT"), projectId: required("OLD_PROJECT_ID") },
  "old"
);
const newApp = initializeApp(
  { credential: serviceAccount("NEW_SERVICE_ACCOUNT"), projectId: NEW_PROJECT },
  "new"
);

const oldDb = getFirestore(oldApp, process.env.OLD_DATABASE_ID || undefined);
const newDb = getFirestore(newApp);

const stats = { docs: 0, users: 0, failedUsers: [] };

async function copyCollection(srcCol, dstCol) {
  const snapshot = await srcCol.get();
  for (const docSnap of snapshot.docs) {
    stats.docs += 1;
    if (!dryRun) {
      await dstCol.doc(docSnap.id).set(docSnap.data());
    }
    const subcollections = await docSnap.ref.listCollections();
    for (const sub of subcollections) {
      await copyCollection(sub, dstCol.doc(docSnap.id).collection(sub.id));
    }
  }
}

async function copyAuthUsers() {
  const oldAuth = getAuth(oldApp);
  const newAuth = getAuth(newApp);
  let pageToken;

  do {
    const page = await oldAuth.listUsers(1000, pageToken);
    for (const user of page.users) {
      stats.users += 1;
      if (dryRun) {
        continue;
      }
      try {
        await newAuth.importUsers(
          [
            {
              uid: user.uid,
              email: user.email,
              emailVerified: user.emailVerified,
              displayName: user.displayName,
              photoURL: user.photoURL,
              disabled: user.disabled,
            },
          ],
          { hash: { algorithm: "scrypt" } }
        );
      } catch (error) {
        // پاس ورڈ والے صارفین کے لیے hash نہ ہونے پر دوبارہ کوشش (بغیر پاس ورڈ)۔
        try {
          await newAuth.importUsers([
            {
              uid: user.uid,
              email: user.email,
              emailVerified: user.emailVerified,
              displayName: user.displayName,
              photoURL: user.photoURL,
              disabled: user.disabled,
            },
          ]);
        } catch (inner) {
          stats.failedUsers.push(`${user.uid}: ${inner.message ?? error.message}`);
        }
      }
    }
    pageToken = page.pageToken;
  } while (pageToken);
}

async function main() {
  console.log(`→ ڈیٹا بیس کاپی: ${dryRun ? "(dry run)" : "شروع"}`);
  const rootCollections = await oldDb.listCollections();
  for (const col of rootCollections) {
    await copyCollection(col, newDb.collection(col.id));
  }

  console.log("→ Auth یوزرز کاپی");
  await copyAuthUsers();

  console.log("");
  console.log(`✓ دستاویزات: ${stats.docs}`);
  console.log(`✓ یوزرز: ${stats.users}`);
  if (stats.failedUsers.length > 0) {
    console.log(`✗ ناکام یوزرز (${stats.failedUsers.length}):`);
    for (const line of stats.failedUsers) {
      console.log(`   - ${line}`);
    }
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error("✗ مائیگریشن ناکام:", error.message);
  process.exit(1);
});
