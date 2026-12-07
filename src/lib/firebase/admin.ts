import {
  cert,
  getApp,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getStorage, type Storage } from "firebase-admin/storage";
import { getAppCheck, type AppCheck } from "firebase-admin/app-check";
import { getServerEnv, isUsingEmulators } from "@/lib/env";

function ensureEmulatorEnv() {
  if (process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true") {
    if (!process.env.FIRESTORE_EMULATOR_HOST) {
      process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
    }
    if (!process.env.FIREBASE_AUTH_EMULATOR_HOST) {
      process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";
    }
    if (!process.env.FIREBASE_STORAGE_EMULATOR_HOST) {
      process.env.FIREBASE_STORAGE_EMULATOR_HOST = "127.0.0.1:9199";
    }
  }
}

function parseServiceAccount(raw: string): ServiceAccount {
  const trimmed = raw.trim();
  const json = trimmed.startsWith("{")
    ? trimmed
    : Buffer.from(trimmed, "base64").toString("utf8");
  return JSON.parse(json) as ServiceAccount;
}

export function getAdminApp(): App {
  ensureEmulatorEnv();
  if (getApps().length > 0) {
    return getApp();
  }

  const env = getServerEnv();
  const projectId = env.FIREBASE_PROJECT_ID || env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const storageBucket =
    env.FIREBASE_STORAGE_BUCKET || env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;

  if (env.FIREBASE_SERVICE_ACCOUNT_JSON && !isUsingEmulators()) {
    return initializeApp({
      credential: cert(parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT_JSON)),
      projectId,
      storageBucket,
    });
  }

  // Uses Application Default Credentials on Firebase App Hosting / Cloud Run,
  // or connects seamlessly to local Emulators when EMULATOR_HOST vars are set.
  return initializeApp({
    projectId,
    storageBucket,
  });
}

export function getAdminAuth(): Auth {
  return getAuth(getAdminApp());
}

export function getAdminDb(): Firestore {
  const app = getAdminApp();
  if (isUsingEmulators()) {
    return getFirestore(app);
  }
  const databaseId =
    process.env.FIREBASE_DATABASE_ID || process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID;
  return databaseId ? getFirestore(app, databaseId) : getFirestore(app);
}

export function getAdminStorage(): Storage {
  return getStorage(getAdminApp());
}

export function getAdminAppCheck(): AppCheck {
  return getAppCheck(getAdminApp());
}
