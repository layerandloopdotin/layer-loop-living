import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { BellRing, CheckCircle2, Mail, MessageCircle, Webhook } from "lucide-react";
import { fieldValue, type AdminNotificationRecord } from "@/lib/account";
import { formatPrice } from "@/lib/currency";
import {
  markFirestoreNotificationsRead,
  saveAdminAlertSettingsToFirestore,
} from "@/lib/firebase";
import {
  listAdminNotifications,
  markAdminNotificationsRead,
  saveAdminAlertSettings,
  sendAdminTestAlert,
} from "@/lib/orders.functions";

export const Route = createFileRoute("/_authenticated/admin/alerts")({ component: Alerts });
const input = "mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm";

function Alerts() {
  const qc = useQueryClient();
  const [testing, setTesting] = useState(false);

  const dataQuery = useQuery({
    queryKey: ["admin-alerts-panel"],
    refetchInterval: 10_000,
    queryFn: () => listAdminNotifications(),
  });

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const payload = {
      notify_email: fieldValue(fd, "email"),
      notify_whatsapp: fieldValue(fd, "whatsapp").replace(/\D/g, ""),
      email_on: fd.get("email_on") === "on",
      whatsapp_on: fd.get("whatsapp_on") === "on",
    };
    try {
      await Promise.all([
        saveAdminAlertSettings({ data: payload }),
        saveAdminAlertSettingsToFirestore(payload).catch(() => {}),
      ]);
      toast.success("Alert settings saved");
      qc.invalidateQueries({ queryKey: ["admin-alerts-panel"] });
    } catch {
      toast.error("Couldn't save alert settings");
    }
  };

  const readAll = async () => {
    await Promise.all([
      markAdminNotificationsRead(),
      markFirestoreNotificationsRead().catch(() => {}),
    ]);
    qc.invalidateQueries({ queryKey: ["admin-alerts-panel"] });
    qc.invalidateQueries({ queryKey: ["admin-notifications"] });
  };

  const sendTest = async () => {
    setTesting(true);
    try {
      const res = await sendAdminTestAlert();
      const channels = res.sentChannels.length
        ? `In-app + ${res.sentChannels.join(" & ")}`
        : "In-app alert created";
      toast.success(`Test alert triggered (${channels})`);
      qc.invalidateQueries({ queryKey: ["admin-alerts-panel"] });
      qc.invalidateQueries({ queryKey: ["admin-notifications"] });
    } catch {
      toast.error("Couldn't send test alert");
    } finally {
      setTesting(false);
    }
  };

  const s = dataQuery.data?.settings ?? {
    notify_email: "rjdurg9@gmail.com",
    notify_whatsapp: "",
    email_on: true,
    whatsapp_on: true,
    updated_at: "",
  };
  const channelStatus = dataQuery.data?.channelStatus;
  const list: AdminNotificationRecord[] = dataQuery.data?.notifications ?? [];

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Alerts &amp; Order Notifications</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Every order triggers an instant in-app alert in your admin bell and Orders feed, plus optional email, WhatsApp, or webhook delivery.
          </p>
        </div>
        <button
          type="button"
          onClick={sendTest}
          disabled={testing}
          className="inline-flex items-center gap-2 rounded-full border border-foreground px-4 py-2 text-xs font-semibold hover:bg-foreground hover:text-background disabled:opacity-50"
        >
          <BellRing className="h-3.5 w-3.5" />
          {testing ? "Sending…" : "Send test alert"}
        </button>
      </div>

      {/* Live channel overview */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4 text-xs">
          <p className="flex items-center gap-1.5 font-semibold text-foreground">
            <CheckCircle2 className="h-4 w-4 text-primary" /> In-App Admin Bell
          </p>
          <p className="mt-1 text-muted-foreground">
            Active now. Shows unread badge counts, toast popups, and full order sheets under Orders.
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 text-xs">
          <p className="flex items-center gap-1.5 font-semibold text-foreground">
            <Mail className="h-4 w-4 text-primary" /> Email Alerts{" "}
            <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-[10px]">
              {channelStatus?.emailConfigured ? "Connected" : "Needs Resend Key"}
            </span>
          </p>
          <p className="mt-1 text-muted-foreground">
            {channelStatus?.emailConfigured
              ? `Sending new order summaries to ${s.notify_email || "owner email"}.`
              : "Add RESEND_API_KEY in Settings → Secrets to email order details automatically."}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 text-xs">
          <p className="flex items-center gap-1.5 font-semibold text-foreground">
            <MessageCircle className="h-4 w-4 text-primary" /> WhatsApp / Webhook{" "}
            <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-[10px]">
              {channelStatus?.whatsappConfigured || channelStatus?.webhookConfigured
                ? "Connected"
                : "Optional"}
            </span>
          </p>
          <p className="mt-1 text-muted-foreground">
            {channelStatus?.whatsappConfigured
              ? "WhatsApp Business push enabled."
              : "Optionally add WHATSAPP_API_KEY or ORDER_WEBHOOK_URL in Secrets."}
          </p>
        </div>
      </div>

      <form
        key={s.updated_at || "default"}
        onSubmit={save}
        className="grid gap-4 rounded-xl border border-border bg-card p-5 sm:grid-cols-2"
      >
        <label className="text-[11px] uppercase tracking-widest text-muted-foreground">
          Email for new orders
          <input
            name="email"
            type="email"
            defaultValue={s.notify_email}
            placeholder="rjdurg9@gmail.com"
            className={input}
          />
        </label>
        <label className="text-[11px] uppercase tracking-widest text-muted-foreground">
          WhatsApp number for new orders
          <input
            name="whatsapp"
            inputMode="numeric"
            defaultValue={s.notify_whatsapp}
            placeholder="9876543210"
            className={input}
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="email_on" defaultChecked={s.email_on} /> Enable email alerts
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="whatsapp_on" defaultChecked={s.whatsapp_on} /> Enable WhatsApp alerts
        </label>
        <button className="rounded-full bg-primary py-2 text-sm font-semibold text-primary-foreground sm:col-span-2">
          Save notification settings
        </button>
      </form>

      <div>
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Recent notifications</h2>
          <button onClick={readAll} className="text-xs underline">
            Mark all read
          </button>
        </div>
        <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
          {list.length === 0 && (
            <li className="p-5 text-sm text-muted-foreground">
              No alerts yet. Place a checkout order or click “Send test alert” above to preview how new orders appear.
            </li>
          )}
          {list.map((n) => (
            <li
              key={n.id}
              className={`flex flex-wrap items-center justify-between gap-3 p-4 text-sm ${n.read_at ? "text-muted-foreground" : "bg-card/40 font-medium text-foreground"}`}
            >
              <div className="min-w-0 flex-1">
                <Link
                  to={n.kind === "custom" ? "/admin/custom" : "/admin/orders"}
                  search={n.kind === "order" && n.order_number ? { q: n.order_number } : {}}
                  className="hover:underline"
                >
                  {n.title}
                </Link>
                {n.summary && (
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">{n.summary}</p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-3 text-xs">
                {typeof n.total === "number" && n.total > 0 && (
                  <span className="font-semibold text-foreground">{formatPrice(n.total)}</span>
                )}
                <span>
                  {new Date(n.created_at).toLocaleString("en-IN", {
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </div>

      {channelStatus?.webhookConfigured && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Webhook className="h-3.5 w-3.5 text-primary" /> Custom order webhook is active and receiving full order JSON payloads.
        </p>
      )}
    </div>
  );
}
