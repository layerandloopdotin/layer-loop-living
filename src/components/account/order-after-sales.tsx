import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Film,
  ImagePlus,
  Loader2,
  RotateCcw,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AFTER_SALES_REASONS,
  CANCEL_REASONS,
  canCustomerCancelOrder,
  canCustomerRequestAfterSales,
  isDamageClaimReason,
  isShippedStatus,
  type AfterSalesMedia,
  type OrderItem,
  type OrderRecord,
} from "@/lib/account";
import {
  getFirebaseIdToken,
  syncOrderAfterSalesToFirestore,
  syncOrderCancellationToFirestore,
} from "@/lib/firebase";
import { cancelCustomerOrder, submitAfterSalesRequest } from "@/lib/orders.functions";
import { supabase } from "@/integrations/supabase/client";

async function readClientBearerToken(): Promise<string> {
  const fbToken = await getFirebaseIdToken().catch(() => null);
  if (fbToken) return fbToken;
  const { data } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
  return data.session?.access_token ?? "";
}

export function OrderAfterSalesSection({
  order,
  onUpdated,
}: {
  order: Pick<
    OrderRecord,
    "id" | "number" | "status" | "items" | "cancellation" | "after_sales_request"
  >;
  onUpdated?: () => void;
}) {
  const qc = useQueryClient();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnKind, setReturnKind] = useState<"return" | "replace">("return");

  const [cancelReason, setCancelReason] = useState<string>(CANCEL_REASONS[0]);
  const [cancelComment, setCancelComment] = useState("");
  const [cancelling, setCancelling] = useState(false);

  const [reason, setReason] = useState<string>(AFTER_SALES_REASONS[0]);
  const [comment, setComment] = useState("");
  const [selectedItems, setSelectedItems] = useState<string[]>(() =>
    (order.items as OrderItem[]).map((i) => i.name),
  );
  const [media, setMedia] = useState<AfterSalesMedia[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const canCancel = canCustomerCancelOrder(order);
  const canReturnOrReplace = canCustomerRequestAfterSales(order);
  const shipped = isShippedStatus(order.status);
  const req = order.after_sales_request;
  const requiresVideo = isDamageClaimReason(reason);
  const hasVideo = media.some((m) => m.kind === "video");

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["order", order.id] });
    qc.invalidateQueries({ queryKey: ["my-orders"] });
    qc.invalidateQueries({ queryKey: ["admin-orders"] });
    onUpdated?.();
  };

  const handleCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    setCancelling(true);
    try {
      const res = await cancelCustomerOrder({
        data: {
          id: order.id,
          reason: cancelReason,
          ...(cancelComment.trim() ? { comment: cancelComment.trim() } : {}),
        },
      });
      if (res.order) {
        await syncOrderCancellationToFirestore(res.order).catch(() => {});
      }
      toast.success("Order cancelled — our studio has been notified.");
      setCancelOpen(false);
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't cancel order");
    } finally {
      setCancelling(false);
    }
  };

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    if (media.length + files.length > 6) {
      toast.error("You can attach up to 6 photos and videos total.");
      return;
    }
    setUploading(true);
    try {
      const token = await readClientBearerToken();
      const uploaded: AfterSalesMedia[] = [];
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append("orderId", order.id);
        fd.append("file", file);
        const res = await fetch("/api/after-sales/upload", {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: fd,
        });
        const payload = (await res.json().catch(() => ({}))) as {
          media?: AfterSalesMedia;
          error?: string;
        };
        if (!res.ok || !payload.media) {
          throw new Error(payload.error || `Failed to upload ${file.name}`);
        }
        uploaded.push(payload.media);
      }
      setMedia((prev) => [...prev, ...uploaded]);
      toast.success(`Uploaded ${uploaded.length} file${uploaded.length === 1 ? "" : "s"}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedItems.length === 0) {
      toast.error("Select at least one affected item.");
      return;
    }
    if (media.length === 0) {
      toast.error(
        requiresVideo
          ? "Attach an unboxing video (required for damage, defect, or missing-parts claims)."
          : "Attach at least one unboxing photo or video as reference.",
      );
      return;
    }
    if (requiresVideo && !hasVideo) {
      toast.error("At least one unboxing video is required for this reason.");
      return;
    }
    if (comment.trim().length < 10) {
      toast.error("Please add a brief comment (at least 10 characters) describing the issue.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await submitAfterSalesRequest({
        data: {
          orderId: order.id,
          kind: returnKind,
          reason,
          comment: comment.trim(),
          item_names: selectedItems,
          media,
        },
      });
      if (res.order) {
        await syncOrderAfterSalesToFirestore(res.order).catch(() => {});
      }
      toast.success(
        `${returnKind === "replace" ? "Replacement" : "Return"} request submitted — we'll review and respond soon.`,
      );
      setReturnOpen(false);
      setMedia([]);
      setComment("");
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't submit request");
    } finally {
      setSubmitting(false);
    }
  };

  const toggleItem = (name: string) => {
    setSelectedItems((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name],
    );
  };

  return (
    <div className="space-y-4 print:hidden">
      {/* Existing cancellation details */}
      {order.cancellation && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-5 text-sm">
          <p className="flex items-center gap-2 font-semibold text-destructive">
            <XCircle className="h-4 w-4" /> Order cancelled ({order.cancellation.cancelled_by === "customer" ? "by you" : "by studio"})
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Reason: <strong className="text-foreground">{order.cancellation.reason}</strong>
            {order.cancellation.comment ? ` — “${order.cancellation.comment}”` : ""}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {new Date(order.cancellation.cancelled_at).toLocaleString("en-IN", {
              dateStyle: "medium",
              timeStyle: "short",
            })}
          </p>
        </div>
      )}

      {/* Existing return / replacement request status */}
      {req && (
        <div
          className={`rounded-xl border p-5 text-sm ${
            req.status === "accepted"
              ? "border-primary/40 bg-primary/5"
              : req.status === "declined"
                ? "border-destructive/30 bg-destructive/5"
                : "border-amber-500/40 bg-amber-500/5"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 font-semibold">
              {req.status === "accepted" ? (
                <CheckCircle2 className="h-4 w-4 text-primary" />
              ) : req.status === "declined" ? (
                <AlertCircle className="h-4 w-4 text-destructive" />
              ) : (
                <Clock className="h-4 w-4 text-amber-600" />
              )}
              {req.kind === "replace" ? "Replacement" : "Return"} request{" "}
              {req.status === "pending"
                ? "— Pending review"
                : req.status === "accepted"
                  ? "— Accepted"
                  : "— Declined"}
            </p>
            <span className="text-xs text-muted-foreground">
              {new Date(req.requested_at).toLocaleString("en-IN", {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </span>
          </div>
          <p className="mt-2 text-xs">
            <span className="text-muted-foreground">Reason:</span>{" "}
            <strong className="text-foreground">{req.reason}</strong>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">“{req.comment}”</p>
          {req.admin_note && (
            <div className="mt-3 rounded-lg border border-border bg-background p-3 text-xs">
              <p className="font-semibold text-foreground">Studio response</p>
              <p className="mt-1 text-muted-foreground">{req.admin_note}</p>
            </div>
          )}
          {req.media.length > 0 && (
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {req.media.map((m) => (
                <div key={m.id} className="overflow-hidden rounded-lg border border-border bg-background">
                  {m.kind === "video" ? (
                    <video src={m.url} controls className="aspect-video w-full object-cover" />
                  ) : (
                    <a href={m.url} target="_blank" rel="noreferrer">
                      <img src={m.url} alt={m.name} className="aspect-video w-full object-cover" />
                    </a>
                  )}
                  <p className="truncate px-2 py-1 text-[10px] text-muted-foreground">{m.name}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Action buttons or shipped lock message */}
      {(canCancel || canReturnOrReplace) ? (
        <div className="flex flex-wrap items-center justify-between gap-4 border-y border-border py-4">
          {canCancel && (
            <>
              <div className="min-w-0 flex-1 text-xs text-muted-foreground">
                <p className="text-sm font-semibold text-foreground">Need to cancel this order?</p>
                <p className="mt-0.5">
                  You can cancel with no time limit anytime until the parcel is actually shipped.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCancelOpen(true)}
                className="shrink-0 rounded-full border border-destructive px-4 py-2 text-xs font-semibold text-destructive hover:bg-destructive hover:text-destructive-foreground"
              >
                Cancel order
              </button>
            </>
          )}

          {canReturnOrReplace && (
            <>
              <div className="min-w-0 flex-1 text-xs text-muted-foreground">
                <p className="text-sm font-semibold text-foreground">Issue with your delivered order?</p>
                <p className="mt-0.5">
                  Request a return or replacement with unboxing proof and comments. Damage claims require at least one unboxing video.
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setReturnKind("replace");
                    setReturnOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-foreground px-4 py-2 text-xs font-semibold hover:bg-foreground hover:text-background"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Replace item
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReturnKind("return");
                    setReturnOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background hover:opacity-90"
                >
                  Return item
                </button>
              </div>
            </>
          )}
        </div>
      ) : shipped && !order.cancellation && !req ? (
        <div className="border-y border-border py-3.5 text-xs text-muted-foreground">
          <p className="font-semibold text-foreground">Cancellation closed</p>
          <p className="mt-0.5">
            This order has already shipped, so it can no longer be cancelled. Return or replacement requests open once it is marked delivered (with unboxing proof).
          </p>
        </div>
      ) : null}

      {/* Cancel modal */}
      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel order #{order.number}</DialogTitle>
            <DialogDescription>
              Let us know why you're cancelling. Our team will be notified immediately.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCancel} className="space-y-4">
            <label className="block text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Reason
              <select
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-normal normal-case tracking-normal text-foreground"
              >
                {CANCEL_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Additional comment (optional)
              <textarea
                rows={3}
                value={cancelComment}
                onChange={(e) => setCancelComment(e.target.value)}
                maxLength={500}
                placeholder="Any extra details for our studio…"
                className="mt-1.5 w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-normal normal-case tracking-normal text-foreground"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelOpen(false)}
                className="rounded-full border border-border px-4 py-2 text-xs font-medium"
              >
                Keep order
              </button>
              <button
                type="submit"
                disabled={cancelling}
                className="rounded-full bg-destructive px-5 py-2 text-xs font-semibold text-destructive-foreground disabled:opacity-50"
              >
                {cancelling ? "Cancelling…" : "Confirm cancellation"}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Return / Replace modal */}
      <Dialog open={returnOpen} onOpenChange={setReturnOpen}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Request {returnKind === "replace" ? "replacement" : "return"} — #{order.number}
            </DialogTitle>
            <DialogDescription>
              Upload unboxing photos and/or video plus a short note. Our team will review and accept or decline your request.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleReturnSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {(["replace", "return"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setReturnKind(k)}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                    returnKind === k
                      ? "border-foreground bg-foreground text-background"
                      : "border-border text-muted-foreground"
                  }`}
                >
                  {k === "replace" ? "Replace item" : "Return & refund"}
                </button>
              ))}
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                Affected items
              </p>
              <div className="mt-2 space-y-1.5">
                {(order.items as OrderItem[]).map((it, idx) => (
                  <label key={`${it.name}-${idx}`} className="flex cursor-pointer items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={selectedItems.includes(it.name)}
                      onChange={() => toggleItem(it.name)}
                      className="h-4 w-4 accent-primary"
                    />
                    <span>
                      {it.name}
                      {it.colour ? ` · ${it.colour}` : ""}
                      {it.variant ? ` · ${it.variant}` : ""}
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <label className="block text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Reason
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-normal normal-case tracking-normal text-foreground"
              >
                {AFTER_SALES_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Comments &amp; description
              <textarea
                rows={3}
                required
                minLength={10}
                maxLength={1000}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Describe the damage, defect, or wrong item you received…"
                className="mt-1.5 w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-normal normal-case tracking-normal text-foreground"
              />
            </label>

            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                {requiresVideo
                  ? "Unboxing video required (plus optional photos)"
                  : "Unboxing photos & videos (required)"}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {requiresVideo
                  ? "For damage, defect, or missing-parts claims, attach at least 1 continuous unboxing video (MP4, WebM, or MOV up to 40 MB) showing the parcel seal and issue."
                  : "Attach 1–6 files (JPG, PNG, WebP up to 8 MB · MP4, WebM, MOV video up to 40 MB)."}
              </p>
              {requiresVideo && media.length > 0 && !hasVideo && (
                <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-destructive">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  Add at least one unboxing video before submitting this claim.
                </p>
              )}

              <label className="mt-2 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-card/50 px-4 py-5 text-xs font-medium text-muted-foreground hover:border-foreground hover:text-foreground">
                {uploading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-primary" /> Uploading…
                  </>
                ) : (
                  <>
                    <ImagePlus className="h-4 w-4 text-primary" />
                    <Film className="h-4 w-4 text-primary" />
                    Choose unboxing photos or videos
                  </>
                )}
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
                  disabled={uploading || media.length >= 6}
                  onChange={(e) => {
                    void handleUploadFiles(e.target.files);
                    e.target.value = "";
                  }}
                  className="hidden"
                />
              </label>

              {media.length > 0 && (
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {media.map((m) => (
                    <div key={m.id} className="relative overflow-hidden rounded-lg border border-border bg-background">
                      {m.kind === "video" ? (
                        <video src={m.url} controls className="aspect-video w-full object-cover" />
                      ) : (
                        <img src={m.url} alt={m.name} className="aspect-video w-full object-cover" />
                      )}
                      <button
                        type="button"
                        aria-label={`Remove ${m.name}`}
                        onClick={() => setMedia((prev) => prev.filter((item) => item.id !== m.id))}
                        className="absolute right-1 top-1 rounded-full bg-background/90 p-1 text-destructive shadow"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                      <p className="truncate px-2 py-1 text-[10px] text-muted-foreground">{m.name}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReturnOpen(false)}
                className="rounded-full border border-border px-4 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || uploading || (requiresVideo && !hasVideo)}
                className="rounded-full bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
              >
                {submitting
                  ? "Submitting…"
                  : `Submit ${returnKind === "replace" ? "replacement" : "return"} request`}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
