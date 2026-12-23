import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eye, EyeOff } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { setLocalAdminSession } from "@/lib/admin-auth";
import { adminLoginSchema, passwordStrength, toAdminEmail, toAdminPassword } from "@/lib/admin-login";
import {
  claimFirstRunAdmin,
  getAdminAuthStatus,
  signInWithAdminPassword,
  verifyGoogleAdminSession,
} from "@/lib/admin-login.functions";
import { signInWithGooglePopup, signOutFirebase, waitForFirebaseAuth } from "@/lib/firebase";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Admin sign in — Layer & Loop" },
      { name: "description", content: "Sign in to manage the Layer & Loop website." },
      { property: "og:title", content: "Admin sign in — Layer & Loop" },
      { property: "og:description", content: "Sign in to manage the Layer & Loop website." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuthPage,
});

const GoogleG = () => (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
    <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
  </svg>
);

const field = "mt-2 w-full rounded-md border border-border bg-background px-3 py-2.5 text-sm";

function isLovableHost(): boolean {
  if (typeof window === "undefined") return false;
  const h = window.location.hostname;
  return h.endsWith(".lovable.app") || h.endsWith(".lovableproject.com") || h.endsWith(".lovable.dev");
}

function AuthPage() {
  const navigate = useNavigate();
  const statusQ = useQuery({ queryKey: ["admin-auth-status"], queryFn: () => getAdminAuthStatus() });
  const mode = statusQ.data?.mode ?? "local";
  const needsSetup = mode === "local" && statusQ.data?.hasCustomLogin === false;

  const [setupMode, setSetupMode] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [linkSent, setLinkSent] = useState(false);
  const [nonOwnerEmail, setNonOwnerEmail] = useState<string | null>(null);

  const setup = setupMode || (needsSetup && mode === "local");
  const strength = passwordStrength(password, username);
  const weak = setup && password.length > 0 && (strength.level === "weak" || strength.level === "fair");

  const goAfterSignIn = () => {
    const reset = sessionStorage.getItem("admin-reset") === "1";
    sessionStorage.removeItem("admin-reset");
    navigate({ to: reset ? "/admin/login" : "/admin", replace: true });
  };

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (active && data.user) goAfterSignIn();
    });
    waitForFirebaseAuth().then(async (fbUser) => {
      if (!active || !fbUser) return;
      const check = await verifyGoogleAdminSession().catch(() => null);
      if (!active) return;
      if (check?.authorized) {
        goAfterSignIn();
      } else if (fbUser.email) {
        setNonOwnerEmail(fbUser.email);
      }
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN") goAfterSignIn();
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signInWithGoogle = async (forReset = false) => {
    setBusy(true);
    setNonOwnerEmail(null);
    if (forReset) sessionStorage.setItem("admin-reset", "1");
    try {
      if (mode === "supabase" && isLovableHost()) {
        const r = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin + "/auth" });
        if (r && "error" in r && r.error) throw new Error(r.error.message || "Google sign-in failed");
        const { data } = await supabase.auth.getUser();
        if (data.user) goAfterSignIn();
        return;
      }

      await supabase.auth.signOut().catch(() => {});
      const user = await signInWithGooglePopup();
      const check = await verifyGoogleAdminSession();
      if (!check.authorized) {
        await signOutFirebase().catch(() => {});
        sessionStorage.removeItem("admin-reset");
        setNonOwnerEmail(user.email ?? "this account");
        toast.error(`${user.email ?? "That Google account"} isn't configured as an admin owner.`);
        return;
      }
      goAfterSignIn();
    } catch (err) {
      sessionStorage.removeItem("admin-reset");
      if (mode === "supabase" && !isLovableHost()) {
        const { error } = await supabase.auth.signInWithOAuth({
          provider: "google",
          options: { redirectTo: window.location.origin + "/auth" },
        });
        if (!error) return;
      }
      toast.error(err instanceof Error ? err.message : "Google sign-in failed");
    } finally {
      setBusy(false);
    }
  };

  const resetWithEmail = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("owner") ?? "").trim();
    if (!email) return;
    if (mode !== "supabase") {
      toast.info("Use Continue with Google above to verify your owner account and reset credentials.");
      return;
    }
    sessionStorage.setItem("admin-reset", "1");
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: window.location.origin + "/auth" },
    });
    if (error) {
      sessionStorage.removeItem("admin-reset");
      toast.error(error.message || "Couldn't send the link");
      return;
    }
    setLinkSent(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (setup) {
        if (password !== confirmPassword) throw new Error("Passwords don't match");
        const parsed = adminLoginSchema.safeParse({ username, password });
        if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Check your login ID and password");
        const res = await claimFirstRunAdmin({ data: parsed.data });
        setLocalAdminSession({ username: res.username, token: res.token });
        toast.success("Admin login created");
        goAfterSignIn();
        return;
      }

      if (mode === "supabase") {
        const { error } = await supabase.auth.signInWithPassword({
          email: toAdminEmail(username),
          password: toAdminPassword(password),
        });
        if (error) throw new Error("Wrong username or password");
        return;
      }

      const res = await signInWithAdminPassword({ data: { username, password } });
      setLocalAdminSession({ username: res.username, token: res.token });
      goAfterSignIn();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink px-6 py-12 text-ink-foreground">
      <div className="w-full max-w-sm rounded-2xl bg-background p-8 text-foreground">
        <p className="font-display text-lg font-bold">LAYER &amp; LOOP</p>
        <h1 className="mt-6 text-2xl font-bold">{setup ? "Set admin login" : "Admin sign in"}</h1>
        {setup && (
          <p className="mt-2 text-sm text-muted-foreground">
            First-time setup — choose an admin login ID and password, or sign in directly with Google below.
          </p>
        )}

        {nonOwnerEmail && (
          <div className="mt-4 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-xs text-foreground">
            Signed in as <b>{nonOwnerEmail}</b>, which doesn&apos;t have owner admin access. Try your owner Google account below.
          </div>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={() => signInWithGoogle(false)}
          className="mt-6 flex h-11 w-full items-center justify-center gap-2.5 rounded-full border border-[#747775] bg-[#FFFFFF] px-3 text-sm font-medium text-[#1F1F1F] transition-opacity hover:opacity-95 disabled:opacity-60"
        >
          <GoogleG /> Continue with Google
        </button>

        <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          or
          <span className="h-px flex-1 bg-border" />
        </div>

        <form onSubmit={submit}>
          <label className="block text-xs uppercase tracking-widest text-muted-foreground">
            Login ID
            <input
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={setup ? "e.g. admin" : ""}
              className={field}
              autoComplete="username"
            />
          </label>
          <label className="mt-4 block text-xs uppercase tracking-widest text-muted-foreground">
            Password
            <span className="relative block">
              <input
                type={show ? "text" : "password"}
                required
                minLength={1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${field} pr-10`}
                autoComplete={setup ? "new-password" : "current-password"}
              />
              <button
                type="button"
                onClick={() => setShow((v) => !v)}
                aria-label={show ? "Hide password" : "Show password"}
                className="absolute right-2 top-1/2 mt-1 -translate-y-1/2 p-1.5 text-muted-foreground hover:text-foreground"
              >
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </span>
          </label>

          {setup && (
            <>
              <label className="mt-4 block text-xs uppercase tracking-widest text-muted-foreground">
                Confirm password
                <input
                  type={show ? "text" : "password"}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={field}
                  autoComplete="new-password"
                />
              </label>
              {password && (
                <div className="mt-3 text-xs">
                  <div className="flex gap-1">
                    {[0, 1, 2, 3].map((i) => (
                      <span
                        key={i}
                        className={`h-1.5 flex-1 rounded-full ${i <= ["weak", "fair", "good", "strong"].indexOf(strength.level) ? (weak ? "bg-destructive" : "bg-primary") : "bg-muted"}`}
                      />
                    ))}
                  </div>
                  <p className="mt-1 capitalize text-muted-foreground">{strength.level}</p>
                </div>
              )}
            </>
          )}

          <button
            disabled={busy}
            className="mt-6 w-full rounded-full bg-primary py-3 text-sm font-semibold text-primary-foreground disabled:opacity-60"
          >
            {busy ? "Please wait…" : setup ? "Save & sign in" : "Sign in"}
          </button>
        </form>

        {!needsSetup && mode === "local" && setupMode && (
          <button
            type="button"
            onClick={() => setSetupMode(false)}
            className="mt-3 block w-full text-center text-xs text-muted-foreground underline"
          >
            Back to password sign in
          </button>
        )}

        <button
          type="button"
          onClick={() => setResetOpen((v) => !v)}
          className="mt-4 block w-full text-center text-xs text-muted-foreground underline"
        >
          Forgot admin ID or password? Reset with owner email
        </button>

        {resetOpen && (
          <div className="mt-4 space-y-3 rounded-xl border border-border p-4">
            <p className="text-xs text-muted-foreground">
              Verify your owner Google account to go straight to the ID &amp; password reset page.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => signInWithGoogle(true)}
              className="flex w-full items-center justify-center gap-2 rounded-full border border-foreground py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              <GoogleG /> Reset via Google owner sign-in
            </button>
            {mode === "supabase" && (
              linkSent ? (
                <p className="text-xs">Check your inbox — open the link on this device to set a new admin login.</p>
              ) : (
                <form onSubmit={resetWithEmail} className="flex gap-2">
                  <input
                    name="owner"
                    type="email"
                    required
                    placeholder="Owner email"
                    className="min-w-0 flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm"
                  />
                  <button className="rounded-full bg-foreground px-4 text-xs font-semibold text-background">
                    Email link
                  </button>
                </form>
              )
            )}
          </div>
        )}
      </div>
    </div>
  );
}
