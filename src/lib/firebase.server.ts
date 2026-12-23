import "@tanstack/react-start/server-only";
import { getApp, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type DecodedIdToken } from "firebase-admin/auth";
import firebaseConfig from "../../firebase-applet-config.json";

const BOOTSTRAPPED_OWNER_EMAILS = new Set([
  "rjdurg9@gmail.com",
  "swapnilrathoreswapnil@gmail.com",
]);

let _adminApp: App | undefined;

function getFirebaseAdminApp(): App {
  if (_adminApp) return _adminApp;
  const projectId = firebaseConfig?.projectId;
  if (!projectId || projectId === "remixed-project-id") {
    throw new Error("Firebase is not provisioned for this project.");
  }
  _adminApp = getApps().length ? getApp() : initializeApp({ projectId });
  return _adminApp;
}

export function isOwnerEmail(email: string | null | undefined): boolean {
  const normalized = String(email ?? "").trim().toLowerCase();
  if (!normalized) return false;
  if (BOOTSTRAPPED_OWNER_EMAILS.has(normalized)) return true;
  const envOwners = (process.env["ADMIN_OWNER_EMAIL"] ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return envOwners.includes(normalized);
}

/** Verifies a Firebase ID token (needs no IAM role and works on all project tiers). */
export async function verifyFirebaseIdToken(token: string): Promise<DecodedIdToken | null> {
  if (!token || token.split(".").length !== 3) return null;
  try {
    const app = getFirebaseAdminApp();
    return await getAuth(app).verifyIdToken(token);
  } catch {
    return null;
  }
}
