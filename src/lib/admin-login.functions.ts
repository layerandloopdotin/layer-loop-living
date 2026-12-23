import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { adminLoginSchema, ADMIN_DOMAIN, toAdminEmail, toAdminPassword } from "@/lib/admin-login";

const OWNER_EMAIL = "swapnilrathoreswapnil@gmail.com";

async function hasSupabaseServerConfig(): Promise<boolean> {
  const { hasSupabaseServerConfig: check } = await import("@/lib/admin-session.server");
  return check();
}

async function readBearerToken(): Promise<string> {
  const { readServerBearerToken } = await import("@/lib/admin-session.server");
  return readServerBearerToken();
}

async function authenticateAdminCaller() {
  const { authenticateAdminCaller: auth } = await import("@/lib/admin-session.server");
  return auth();
}

async function findSupabaseAdminAccount() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: roles } = await supabaseAdmin.from("user_roles").select("user_id").eq("role", "admin");
  for (const r of roles ?? []) {
    const { data } = await supabaseAdmin.auth.admin.getUserById(r.user_id);
    if (data.user?.email?.endsWith(`@${ADMIN_DOMAIN}`)) return { supabaseAdmin, user: data.user };
  }
  return { supabaseAdmin, user: null };
}

export const getAdminAuthStatus = createServerFn({ method: "GET" }).handler(async () => {
  if (await hasSupabaseServerConfig()) {
    return { mode: "supabase" as const, hasCustomLogin: true, currentUsername: null, envManaged: false };
  }
  const { getLocalAdminStatus } = await import("@/lib/admin-auth.server");
  return { mode: "local" as const, ...getLocalAdminStatus() };
});

export const claimFirstRunAdmin = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => adminLoginSchema.parse(input))
  .handler(async ({ data }) => {
    if (await hasSupabaseServerConfig()) {
      throw new Error("Use your owner account in Supabase to manage admin login.");
    }
    const { claimInitialLocalAdmin } = await import("@/lib/admin-auth.server");
    return claimInitialLocalAdmin(data.username, data.password);
  });

export const signInWithAdminPassword = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        username: z.string().trim().min(1, "Enter your login ID"),
        password: z.string().min(1, "Enter your password").max(72),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    if (await hasSupabaseServerConfig()) {
      throw new Error("Use Supabase client sign-in when Supabase is configured.");
    }
    const { verifyLocalAdminLogin } = await import("@/lib/admin-auth.server");
    return verifyLocalAdminLogin(data.username, data.password);
  });

export const verifyGoogleAdminSession = createServerFn({ method: "POST" }).handler(async () => {
  const token = await readBearerToken();
  if (!token) return { authorized: false, email: null, isOwner: false };
  const { verifyFirebaseIdToken, isOwnerEmail } = await import("@/lib/firebase.server");
  const decoded = await verifyFirebaseIdToken(token);
  if (!decoded || !decoded.email || !decoded.email_verified) {
    return { authorized: false, email: decoded?.email ?? null, isOwner: false };
  }
  const owner = isOwnerEmail(decoded.email);
  return {
    authorized: owner,
    email: decoded.email,
    isOwner: owner,
  };
});

export const getAdminLogin = createServerFn({ method: "GET" }).handler(async () => {
  await authenticateAdminCaller();
  if (await hasSupabaseServerConfig()) {
    const { user } = await findSupabaseAdminAccount();
    return { username: user?.email?.split("@")[0] ?? null };
  }
  const { getLocalAdminStatus } = await import("@/lib/admin-auth.server");
  return { username: getLocalAdminStatus().currentUsername };
});

export const setAdminLogin = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => adminLoginSchema.parse(input))
  .handler(async ({ data }) => {
    const caller = await authenticateAdminCaller();

    if (!(await hasSupabaseServerConfig())) {
      const { setLocalAdminCredentials } = await import("@/lib/admin-auth.server");
      return setLocalAdminCredentials(data.username, data.password);
    }

    const { isOwnerEmail } = await import("@/lib/firebase.server");
    const callerEmail = caller.kind === "local-admin" ? null : caller.email;
    const isAllowedOwner =
      caller.kind === "firebase-owner" ||
      (callerEmail && (callerEmail.toLowerCase() === OWNER_EMAIL || isOwnerEmail(callerEmail)));

    if (!isAllowedOwner) {
      throw new Error("Only the owner account can change the admin login");
    }

    const { supabaseAdmin, user } = await findSupabaseAdminAccount();
    const email = toAdminEmail(data.username);
    const password = toAdminPassword(data.password);

    if (!user) {
      const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
        email,
        email_confirm: true,
        password,
      });
      if (createErr || !created.user) {
        throw new Error(createErr?.message.includes("already") ? "That login ID is taken" : "Couldn't create the admin login");
      }
      await supabaseAdmin.from("user_roles").insert({ user_id: created.user.id, role: "admin" });
      return { username: data.username };
    }

    const { error } = await supabaseAdmin.auth.admin.updateUserById(user.id, {
      email,
      email_confirm: true,
      password,
    });
    if (error) {
      throw new Error(error.message.includes("already") ? "That login ID is taken" : "Couldn't update the admin login");
    }
    await supabaseAdmin.auth.admin.signOut(user.id, "global").catch(() => {});
    return { username: data.username };
  });
