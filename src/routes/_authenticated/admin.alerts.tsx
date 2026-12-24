import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import {
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Mail,
  MessageCircle,
  RotateCcw,
  Webhook,
  XCircle,
} from "lucide-react";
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
import { waHref } from "@/lib/site";

export const Route = createFileRoute("/_authenticated/admin/alerts")({ component: Alerts });
const input = "mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm";

const FREE_GMAIL_SCRIPT = `function doPost(e) {
  var data = JSON.parse(e.postData.contents);
  if (data.notifyAdmin && data.email && data.email.admin && data.email.admin.to) {
    MailApp.sendEmail({
      to: data.email.admin.to,
      subject: data.email.admin.subject,
      body: data.email.admin.text,
      htmlBody: data.email.admin.html
    });
  }
  if (data.email && data.email.customer && data.email.customer.to) {
    MailApp.sendEmail({
      to: data.email.customer.to,
      subject: data.email.customer.subject,
      body: data.email.customer.text,
      htmlBody: data.email.customer.html
    });
  }
  return ContentService.createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}`;

function Alerts() {
  const qc = useQueryClient();
  const [testing, setTesting] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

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
      webhook_url: fd.has("webhook_url")
        ? fieldValue(fd, "webhook_url")
        : (dataQuery.data?.settings?.webhook_url ?? ""),
      email_on: fd.get("email_on") === "on",
      whatsapp_on: fd.get("whatsapp_on") === "on",
    };
    try {
      await Promise.all([
        saveAdminAlertSettings({ data: payload }),
        saveAdminAlertSettingsToFirestore(payload).catch(() => {}),
      ]);
      toast.success("Notification preferences saved");
      qc.invalidateQueries({ queryKey: ["admin-alerts-panel"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save alert settings");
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
      if (res.webhookError) {
        toast.error(`In-app alert created, but optional webhook failed: ${res.webhookError}`);
      } else {
        const parts: string[] = ["In-app alert added"];
        if (res.sentChannels.length) parts.push(`Admin: ${res.sentChannels.join("/")}`);
        if (res.customerChannels.length) parts.push(`Customer: ${res.customerChannels.join("/")}`);
        toast.success(parts.join(" · "));
      }
      qc.invalidateQueries({ queryKey: ["admin-alerts-panel"] });
      qc.invalidateQueries({ queryKey: ["admin-notifications"] });
    } catch {
      toast.error("Couldn't send test alert");
    } finally {
      setTesting(false);
    }
  };

  const copyScript = async () => {
    try {
      await navigator.clipboard.writeText(FREE_GMAIL_SCRIPT);
      toast.success("Google Apps Script copied");
    } catch {
      toast.error("Copy failed — select and copy the code manually");
    }
  };

  const s = dataQuery.data?.settings ?? {
    notify_email: "rjdurg9@gmail.com",
    notify_whatsapp: "",
    webhook_url: "",
    email_on: true,
    whatsapp_on: true,
    updated_at: "",
  };
  const channelStatus = dataQuery.data?.channelStatus;
  const list: AdminNotificationRecord[] = dataQuery.data?.notifications ?? [];
  const ownerWaNumber = s.notify_whatsapp.replace(/\D/g, "");

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Alerts &amp; Notifications</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Track new orders, cancellations, and return requests live, and share updates with one click via Email or WhatsApp.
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

      {/* Built-in channels summary — flat single row with subtle dividers */}
      <div className="grid divide-y divide-border rounded-xl border border-border bg-card/40 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="p-4 text-xs">
          <p className="flex items-center gap-1.5 font-semibold text-foreground">
            <CheckCircle2 className="h-4 w-4 text-primary" /> In-App Admin Bell
          </p>
          <p className="mt-1 text-muted-foreground">
            Always active for new orders, cancellations, and return/replacement requests.
          </p>
        </div>

        <div className="p-4 text-xs">
          <p className="flex items-center gap-1.5 font-semibold text-foreground">
            <Mail className="h-4 w-4 text-primary" /> One-Click Email
          </p>
          <p className="mt-1 text-muted-foreground">
            {channelStatus?.resendConfigured || channelStatus?.webhookConfigured
              ? "Auto-sending enabled alongside built-in pre-filled Email links."
              : "Ready out of the box — every alert and order opens a pre-filled email for you or your customer."}
          </p>
        </div>

        <div className="p-4 text-xs">
          <p className="flex items-center gap-1.5 font-semibold text-foreground">
            <MessageCircle className="h-4 w-4 text-primary" /> One-Click WhatsApp
          </p>
          <p className="mt-1 text-muted-foreground">
            {channelStatus?.whatsappCloudConfigured
              ? "Auto-sending enabled alongside built-in pre-filled WhatsApp links."
              : "Ready out of the box — every order includes pre-filled WhatsApp updates and tracking links."}
          </p>
        </div>
      </div>

      {/* Recent notifications list — front & center */}
      <div>
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Recent notifications</h2>
          {list.length > 0 && (
            <button onClick={readAll} className="text-xs underline underline-offset-4">
              Mark all read
            </button>
          )}
        </div>
        <ul className="mt-3 divide-y divide-border rounded-xl border border-border bg-background">
          {list.length === 0 && (
            <li className="p-6 text-sm text-muted-foreground">
              No alerts yet. Place a checkout order or click “Send test alert” above to preview how new orders appear.
            </li>
          )}
          {list.map((n) => {
            const shareText = `${n.title}\n${n.summary ?? ""}${n.customer_phone ? `\nCustomer phone: ${n.customer_phone}` : ""}`;
            const mailto = `mailto:${encodeURIComponent(s.notify_email || "rjdurg9@gmail.com")}?subject=${encodeURIComponent(n.title)}&body=${encodeURIComponent(shareText)}`;
            const waUrl = ownerWaNumber ? waHref(ownerWaNumber, shareText) : null;
            return (
              <li
                key={n.id}
                className={`flex flex-wrap items-center justify-between gap-3 p-4 text-sm ${n.read_at ? "text-muted-foreground" : "bg-card/40 text-foreground"}`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    {n.kind === "return" ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-300">
                        <RotateCcw className="h-3.5 w-3.5" /> Return/Replace ·
                      </span>
                    ) : n.kind === "cancel" ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-destructive">
                        <XCircle className="h-3.5 w-3.5" /> Cancelled ·
                      </span>
                    ) : null}
                    <Link
                      to={n.kind === "custom" ? "/admin/custom" : "/admin/orders"}
                      search={n.order_number ? { q: n.order_number } : {}}
                      className={`hover:underline ${n.read_at ? "" : "font-semibold"}`}
                    >
                      {n.title}
                    </Link>
                  </div>
                  {n.summary && (
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">{n.summary}</p>
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs">
                  {typeof n.total === "number" && n.total > 0 && (
                    <span className="font-semibold tabular-nums text-foreground">
                      {formatPrice(n.total)}
                    </span>
                  )}
                  <a
                    href={mailto}
                    title="Open pre-filled email summary"
                    className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[11px] font-medium hover:border-foreground hover:text-foreground"
                  >
                    <Mail className="h-3 w-3" /> Email
                  </a>
                  {waUrl && (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noreferrer"
                      title="Open pre-filled WhatsApp summary"
                      className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[11px] font-medium hover:border-foreground hover:text-foreground"
                    >
                      <MessageCircle className="h-3 w-3" /> WhatsApp
                    </a>
                  )}
                  <span className="tabular-nums text-muted-foreground">
                    {new Date(n.created_at).toLocaleString("en-IN", {
                      dateStyle: "short",
                      timeStyle: "short",
                    })}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Contact preferences form */}
      <form
        key={`${s.updated_at || "default"}-${s.webhook_url}`}
        onSubmit={save}
        className="space-y-4 rounded-xl border border-border bg-card/40 p-5"
      >
        <p className="text-sm font-semibold">Recipient details for one-click forwarding</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-[11px] uppercase tracking-widest text-muted-foreground">
            Owner email address
            <input
              name="email"
              type="email"
              defaultValue={s.notify_email}
              placeholder="rjdurg9@gmail.com"
              className={input}
            />
          </label>
          <label className="text-[11px] uppercase tracking-widest text-muted-foreground">
            Owner WhatsApp number
            <input
              name="whatsapp"
              inputMode="numeric"
              defaultValue={s.notify_whatsapp}
              placeholder="9876543210"
              className={`${input} tabular-nums`}
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="email_on" defaultChecked={s.email_on} /> Enable email alerts
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="whatsapp_on" defaultChecked={s.whatsapp_on} /> Enable WhatsApp alerts
          </label>
        </div>

        {/* Collapsible optional automatic sending */}
        <div className="border-t border-border pt-3">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="flex w-full items-center justify-between py-1 text-left text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <span className="inline-flex items-center gap-1.5">
              <Webhook className="h-3.5 w-3.5" />
              Optional automatic sending (advanced webhook)
              {channelStatus?.webhookConfigured && (
                <span className="text-primary">· Connected</span>
              )}
            </span>
            {showAdvanced ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {showAdvanced && (
            <div className="mt-3 space-y-3 text-xs">
              <label className="block text-[11px] uppercase tracking-widest text-muted-foreground">
                HTTPS Webhook URL (optional)
                <input
                  name="webhook_url"
                  type="url"
                  defaultValue={s.webhook_url}
                  placeholder="https://script.google.com/macros/s/…/exec"
                  className={input}
                />
                <span className="mt-1 block normal-case tracking-normal text-[11px] text-muted-foreground">
                  Not required — one-click Email and WhatsApp links already work everywhere. Only add an HTTPS URL if you want background sending on new orders, acceptance, dispatch, cancellations, and returns.
                </span>
              </label>

              <button
                type="button"
                onClick={() => setShowGuide((v) => !v)}
                className="text-xs font-medium underline underline-offset-4"
              >
                {showGuide ? "Hide" : "Show"} free Google Apps Script example
              </button>

              {showGuide && (
                <div className="space-y-2 text-muted-foreground">
                  <ol className="list-decimal space-y-1 pl-4 text-foreground">
                    <li>Open <strong>script.google.com</strong> and create a new project.</li>
                    <li>Paste the snippet below and deploy as a <strong>Web app</strong> (Execute as Me, Who has access: Anyone).</li>
                    <li>Paste the generated HTTPS URL above and click Save.</li>
                  </ol>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={copyScript}
                      className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-foreground hover:border-foreground"
                    >
                      <Copy className="h-3 w-3" /> Copy
                    </button>
                    <pre className="overflow-x-auto rounded-lg border border-border bg-background p-3 pr-20 font-mono text-[11px] text-foreground">
                      {FREE_GMAIL_SCRIPT}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <button className="w-full rounded-full bg-primary py-2.5 text-sm font-semibold text-primary-foreground sm:w-auto sm:px-6">
          Save preferences
        </button>
      </form>
    </div>
  );
}
