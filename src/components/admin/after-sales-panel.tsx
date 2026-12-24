import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Clock, Film, Image as ImageIcon, XCircle } from "lucide-react";
import type { OrderRecord } from "@/lib/account";
import { syncOrderAfterSalesToFirestore } from "@/lib/firebase";
import { decideAfterSalesRequest } from "@/lib/orders.functions";

export function AdminAfterSalesPanel({
  order,
  onUpdated,
}: {
  order: OrderRecord;
  onUpdated: () => void;
}) {
  const req = order.after_sales_request;
  const [note, setNote] = useState(req?.admin_note ?? "");
  const [busy, setBusy] = useState<"accepted" | "declined" | null>(null);

  if (!req) return null;

  const decide = async (decision: "accepted" | "declined") => {
    setBusy(decision);
    try {
      const res = await decideAfterSalesRequest({
        data: {
          orderId: order.id,
          decision,
          ...(note.trim() ? { admin_note: note.trim() } : {}),
        },
      });
      if (res.order) {
        await syncOrderAfterSalesToFirestore(res.order).catch(() => {});
      }
      toast.success(
        `${req.kind === "replace" ? "Replacement" : "Return"} ${decision} — customer notified.`,
      );
      onUpdated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save decision");
    } finally {
      setBusy(null);
    }
  };

  const videoCount = req.media.filter((m) => m.kind === "video").length;

  return (
    <div
      className={`border-b border-l-2 border-b-border py-4 pl-4 text-xs ${
        req.status === "pending"
          ? "border-l-amber-500"
          : req.status === "accepted"
            ? "border-l-primary"
            : "border-l-destructive"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          {req.status === "pending" ? (
            <Clock className="h-4 w-4 text-amber-600" />
          ) : req.status === "accepted" ? (
            <CheckCircle2 className="h-4 w-4 text-primary" />
          ) : (
            <XCircle className="h-4 w-4 text-destructive" />
          )}
          {req.kind === "replace" ? "Replacement request" : "Return request"} ·{" "}
          <span className="capitalize">{req.status}</span>
        </p>
        <span className="tabular-nums text-muted-foreground">
          Submitted {new Date(req.requested_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
        </span>
      </div>

      <div className="mt-2 space-y-1">
        <p>
          <span className="font-semibold text-muted-foreground">Items:</span>{" "}
          {req.item_names.join(", ")}
        </p>
        <p>
          <span className="font-semibold text-muted-foreground">Reason:</span>{" "}
          <strong className="text-foreground">{req.reason}</strong>
        </p>
        <p className="pt-0.5 text-foreground">“{req.comment}”</p>
      </div>

      {req.media.length > 0 && (
        <div className="mt-3">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
            Customer unboxing proof ({req.media.length} file{req.media.length === 1 ? "" : "s"}
            {videoCount > 0 ? ` · ${videoCount} video${videoCount === 1 ? "" : "s"}` : ""})
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {req.media.map((m) => (
              <div key={m.id} className="overflow-hidden rounded-lg border border-border bg-background">
                {m.kind === "video" ? (
                  <video src={m.url} controls className="aspect-video w-full bg-black object-contain" />
                ) : (
                  <a href={m.url} target="_blank" rel="noreferrer" className="block">
                    <img src={m.url} alt={m.name} className="aspect-video w-full object-cover" />
                  </a>
                )}
                <p className="flex items-center gap-1 truncate px-2 py-1 text-[10px] text-muted-foreground">
                  {m.kind === "video" ? (
                    <Film className="h-3 w-3 shrink-0 text-primary" />
                  ) : (
                    <ImageIcon className="h-3 w-3 shrink-0 text-primary" />
                  )}
                  <span className="truncate">{m.name}</span>
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {req.status === "pending" ? (
        <div className="mt-4 space-y-2 border-t border-border pt-3">
          <label className="block text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
            Response note to customer
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              placeholder="e.g. Approved — replacement ships in 3 days / Declined because seal was missing…"
              className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-normal normal-case tracking-normal text-foreground"
            />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => decide("declined")}
              className="rounded-full border border-destructive px-4 py-1.5 text-xs font-semibold text-destructive hover:bg-destructive hover:text-destructive-foreground disabled:opacity-50"
            >
              {busy === "declined" ? "Declining…" : "Decline request"}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => decide("accepted")}
              className="rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
            >
              {busy === "accepted" ? "Accepting…" : `Accept ${req.kind}`}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 border-t border-border pt-2 text-[11px] text-muted-foreground">
          {req.status === "accepted" ? "Accepted" : "Declined"}
          {req.decided_by ? ` by ${req.decided_by}` : ""}
          {req.decided_at ? ` on ${new Date(req.decided_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}` : ""}
          {req.admin_note ? ` — “${req.admin_note}”` : ""}
        </div>
      )}
    </div>
  );
}
