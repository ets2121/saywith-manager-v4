import fs from "fs";
import path from "path";
import { cert, getApp, getApps, initializeApp, type App, type ServiceAccount } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getDatabase } from "firebase-admin/database";

function normalizePrivateKey(key: string): string {
  return key.replace(/^["']|["']$/g, "").replace(/\\n/g, "\n").trim();
}

function parseServiceAccountFromEnv(): ServiceAccount | null {
  const rawJson =
    process.env.FIREBASE_SERVICE_ACCOUNT_KEY ||
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

  if (rawJson && rawJson.trim()) {
    const trimmed = rawJson.trim();
    const candidates = [trimmed];
    if (!trimmed.startsWith("{")) {
      try {
        candidates.push(Buffer.from(trimmed, "base64").toString("utf8"));
      } catch {}
    }

    for (const candidate of candidates) {
      try {
        const parsed = JSON.parse(candidate) as Record<string, any>;
        const projectId = parsed.project_id || parsed.projectId;
        const clientEmail = parsed.client_email || parsed.clientEmail;
        const privateKey = parsed.private_key || parsed.privateKey;
        if (projectId && clientEmail && privateKey) {
          return {
            projectId: String(projectId),
            clientEmail: String(clientEmail),
            privateKey: normalizePrivateKey(String(privateKey)),
          };
        }
      } catch {}
    }
  }

  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;

  if (projectId && clientEmail && privateKey) {
    return {
      projectId: projectId.trim(),
      clientEmail: clientEmail.trim(),
      privateKey: normalizePrivateKey(privateKey),
    };
  }

  const credPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (credPath && credPath.trim()) {
    const resolved = path.isAbsolute(credPath.trim())
      ? credPath.trim()
      : path.resolve(process.cwd(), credPath.trim());
    if (fs.existsSync(resolved)) {
      const parsed = JSON.parse(fs.readFileSync(resolved, "utf8")) as Record<string, any>;
      const fileProjectId = parsed.project_id || parsed.projectId;
      const fileEmail = parsed.client_email || parsed.clientEmail;
      const fileKey = parsed.private_key || parsed.privateKey;
      if (fileProjectId && fileEmail && fileKey) {
        return {
          projectId: String(fileProjectId),
          clientEmail: String(fileEmail),
          privateKey: normalizePrivateKey(String(fileKey)),
        };
      }
    }
  }

  return null;
}

export function isFirebaseAdminConfigured(): boolean {
  return parseServiceAccountFromEnv() !== null;
}

export function getFirebaseAdminApp(): App {
  if (getApps().length > 0) {
    return getApp();
  }

  const serviceAccount = parseServiceAccountFromEnv();
  if (!serviceAccount) {
    throw new Error(
      "Firebase Admin service account is not configured in .env. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY (or FIREBASE_SERVICE_ACCOUNT_KEY)."
    );
  }

  const databaseURL =
    process.env.FIREBASE_DATABASE_URL || process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL;

  return initializeApp({
    credential: cert(serviceAccount),
    ...(databaseURL ? { databaseURL } : {}),
  });
}

export function getAdminAuth() {
  return getAuth(getFirebaseAdminApp());
}

export function getAdminDb() {
  return getDatabase(getFirebaseAdminApp());
}
