import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { getLocalAdminSession } from "@/lib/admin-auth";
import { waitForFirebaseAuth } from "@/lib/firebase";

export type AuthContextUser = {
  id: string;
  email?: string;
  phone?: string;
};

export type AuthSource = "supabase" | "firebase" | "local-admin";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data } = await supabase.auth.getUser();
    if (data.user) {
      return {
        user: {
          id: data.user.id,
          ...(data.user.email ? { email: data.user.email } : {}),
          ...(data.user.phone ? { phone: data.user.phone } : {}),
        } as AuthContextUser,
        authSource: "supabase" as AuthSource,
      };
    }

    const fbUser = await waitForFirebaseAuth();
    if (fbUser) {
      return {
        user: {
          id: fbUser.uid,
          ...(fbUser.email ? { email: fbUser.email } : {}),
          ...(fbUser.phoneNumber ? { phone: fbUser.phoneNumber } : {}),
        } as AuthContextUser,
        authSource: "firebase" as AuthSource,
      };
    }

    const local = getLocalAdminSession();
    if (local?.token && !location.pathname.startsWith("/account")) {
      return {
        user: {
          id: `local-admin:${local.username}`,
          email: `${local.username}@layerandloop.in`,
        } as AuthContextUser,
        authSource: "local-admin" as AuthSource,
      };
    }

    throw redirect({ to: location.pathname.startsWith("/account") ? "/signin" : "/auth" });
  },
  component: () => <Outlet />,
});
