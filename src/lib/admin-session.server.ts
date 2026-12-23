import "@tanstack/react-start/server-only";

export type AdminCaller =
  | { kind: "supabase"; userId: string; email: string | null }
  | { kind: "firebase-owner"; userId: string; email: string }
  | { kind: "local-admin"; username: string };

export function hasSupabaseServerConfig(): boolean {
  return Boolean(
    process.env["SUPABASE_URL"] &&
      process.env["SUPABASE_PUBLISHABLE_KEY"] &&
      process.env["SUPABASE_SERVICE_ROLE_KEY"],
  );
}

export async function readServerBearerToken(): Promise<string> {
  const { getRequest } = await import("@tanstack/react-start/server");
  const auth = getRequest()?.headers.get("authorization") ?? "";
  return auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
}

export async function authenticateAdminCaller(): Promise<AdminCaller> {
  const token = await readServerBearerToken();
  if (!token) throw new Error("Sign in required.");

  const [{ verifyFirebaseIdToken, isOwnerEmail }, { verifyAdminSessionToken }] = await Promise.all([
    import("@/lib/firebase.server"),
    import("@/lib/admin-auth.server"),
  ]);

  const localClaims = verifyAdminSessionToken(token);
  if (localClaims) {
    return { kind: "local-admin", username: localClaims.username };
  }

  const firebaseClaims = await verifyFirebaseIdToken(token);
  if (firebaseClaims?.email && firebaseClaims.email_verified && isOwnerEmail(firebaseClaims.email)) {
    return {
      kind: "firebase-owner",
      userId: firebaseClaims.uid,
      email: firebaseClaims.email.toLowerCase(),
    };
  }

  if (hasSupabaseServerConfig() && token.split(".").length === 3) {
    const { createClient } = await import("@supabase/supabase-js");
    const sb = createClient(
      process.env["SUPABASE_URL"]!,
      process.env["SUPABASE_PUBLISHABLE_KEY"]!,
      {
        global: {
          headers: {
            Authorization: `Bearer ${token}`,
            apikey: process.env["SUPABASE_PUBLISHABLE_KEY"]!,
          },
        },
        auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
      },
    );
    const { data, error } = await sb.auth.getClaims(token);
    const userId = data?.claims?.sub;
    const email = typeof data?.claims?.["email"] === "string" ? data.claims["email"] : null;
    if (!error && userId) {
      const { data: hasAdmin } = await sb.rpc("has_role", { _user_id: userId, _role: "admin" });
      if (hasAdmin || isOwnerEmail(email)) {
        return { kind: "supabase", userId, email };
      }
    }
  }

  throw new Error("Admin or owner sign-in required.");
}

export async function authenticateSignedInCustomer(): Promise<{
  uid: string;
  email: string | null;
} | null> {
  const token = await readServerBearerToken();
  if (!token) return null;

  const [{ verifyFirebaseIdToken }, { verifyAdminSessionToken }] = await Promise.all([
    import("@/lib/firebase.server"),
    import("@/lib/admin-auth.server"),
  ]);

  const localClaims = verifyAdminSessionToken(token);
  if (localClaims) {
    return { uid: `local-admin:${localClaims.username}`, email: null };
  }

  const firebaseClaims = await verifyFirebaseIdToken(token);
  if (firebaseClaims?.uid) {
    return {
      uid: firebaseClaims.uid,
      email: firebaseClaims.email?.toLowerCase() ?? null,
    };
  }

  if (hasSupabaseServerConfig() && token.split(".").length === 3) {
    const { createClient } = await import("@supabase/supabase-js");
    const sb = createClient(
      process.env["SUPABASE_URL"]!,
      process.env["SUPABASE_PUBLISHABLE_KEY"]!,
      {
        global: {
          headers: {
            Authorization: `Bearer ${token}`,
            apikey: process.env["SUPABASE_PUBLISHABLE_KEY"]!,
          },
        },
        auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
      },
    );
    const { data, error } = await sb.auth.getClaims(token);
    const userId = data?.claims?.sub;
    const email = typeof data?.claims?.["email"] === "string" ? data.claims["email"] : null;
    if (!error && userId) {
      return { uid: userId, email: email?.toLowerCase() ?? null };
    }
  }

  return null;
}
