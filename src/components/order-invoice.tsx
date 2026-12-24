import { useState } from "react";
import { Download, ExternalLink, FileText, Printer } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  STATUS_LABEL,
  buildOrderInvoiceNumber,
  orderAcceptanceState,
  type OrderAddress,
  type OrderItem,
} from "@/lib/account";
import { formatPrice } from "@/lib/currency";
import { useSite } from "@/lib/site";

export type InvoiceOrder = {
  id: string;
  number: string;
  customer_email?: string;
  customer_name?: string;
  customer_phone?: string;
  items: OrderItem[];
  address: Partial<OrderAddress> | null;
  billing_address?: Partial<OrderAddress> | null;
  billing_same_as_shipping?: boolean;
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
  coupon_code?: string | null;
  payment_label?: string | null;
  payment_status?: string;
  status: string;
  confirmed_at?: string | null;
  invoice_url?: string | null;
  created_at: string;
};

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtAddrHtml(addr: Partial<OrderAddress> | null | undefined): string {
  if (!addr?.line1) return "<em>Not provided</em>";
  return [
    addr.name ? `<strong>${esc(addr.name)}</strong>` : "",
    addr.phone ? esc(addr.phone) : "",
    esc(addr.line1),
    addr.line2 ? esc(addr.line2) : "",
    esc([addr.city, addr.state, addr.pin].filter(Boolean).join(", ")),
    addr.gstin ? `<span>GSTIN: ${esc(addr.gstin)}</span>` : "",
  ]
    .filter(Boolean)
    .join("<br/>");
}

function paymentStatusLabel(order: InvoiceOrder): string {
  if (order.payment_status === "paid") return "Paid";
  if (order.payment_status === "cod_pending") return "COD — Pay on delivery";
  if (order.payment_label?.toLowerCase().includes("cod")) return "COD — Pay on delivery";
  return "Awaiting confirmation";
}

function buildStandaloneInvoiceHtml(
  order: InvoiceOrder,
  brand: { name: string; address: string; email: string; phone: string },
): string {
  const invNo = buildOrderInvoiceNumber(order.number);
  const billTo =
    order.billing_same_as_shipping !== false || !order.billing_address?.line1
      ? order.address
      : order.billing_address;
  const acceptance = orderAcceptanceState(order);
  const acceptanceText =
    acceptance === "accepted" && order.confirmed_at
      ? `Accepted on ${new Date(order.confirmed_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}`
      : acceptance === "cancelled"
        ? "Cancelled"
        : "Awaiting store acceptance";

  const rows = order.items
    .map((it) => {
      const specs = [
        it.colour ? `Colour: ${it.colour}` : "",
        it.variant ? `Option: ${it.variant}` : "",
        it.engraving?.text ? `Engraving: "${it.engraving.text}"` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      return `<tr>
        <td style="padding:10px 8px;border-bottom:1px solid #e5e5e5;">
          <div style="font-weight:600;">${esc(it.name)}</div>
          ${specs ? `<div style="font-size:12px;color:#666;margin-top:2px;">${esc(specs)}</div>` : ""}
        </td>
        <td style="padding:10px 8px;border-bottom:1px solid #e5e5e5;text-align:center;">${it.qty}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e5e5e5;text-align:right;">${esc(formatPrice(it.price))}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e5e5e5;text-align:right;font-weight:600;">${esc(formatPrice(it.price * it.qty))}</td>
      </tr>`;
    })
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Invoice ${esc(invNo)} — ${esc(brand.name)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #141414; margin: 0; padding: 32px; background: #fff; }
  .sheet { max-width: 760px; margin: 0 auto; border: 1px solid #e5e5e5; border-radius: 12px; padding: 32px; }
  @media print { body { padding: 0; } .sheet { border: none; padding: 0; } .no-print { display: none; } }
</style>
</head>
<body>
  <div class="sheet">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #141414;padding-bottom:16px;">
      <div>
        <h1 style="margin:0;font-size:22px;letter-spacing:0.08em;">${esc(brand.name)}</h1>
        <p style="margin:6px 0 0;font-size:12px;color:#555;white-space:pre-line;">${esc(brand.address)}</p>
        <p style="margin:4px 0 0;font-size:12px;color:#555;">${esc(brand.email)} · ${esc(brand.phone)}</p>
      </div>
      <div style="text-align:right;">
        <p style="margin:0;font-size:11px;text-transform:uppercase;letter-spacing:0.16em;color:#666;">Order Invoice</p>
        <h2 style="margin:4px 0 0;font-size:20px;">${esc(invNo)}</h2>
        <p style="margin:4px 0 0;font-size:12px;color:#555;">Order #${esc(order.number)}</p>
        <p style="margin:2px 0 0;font-size:12px;color:#555;">Date: ${esc(new Date(order.created_at).toLocaleDateString("en-IN", { dateStyle: "medium" }))}</p>
        <p style="margin:2px 0 0;font-size:12px;color:#555;">Status: ${esc(STATUS_LABEL[order.status] ?? order.status)} · ${esc(acceptanceText)}</p>
      </div>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:24px;margin:20px 0;font-size:13px;line-height:1.5;">
      <div>
        <p style="margin:0 0 6px;font-size:11px;text-transform:uppercase;letter-spacing:0.14em;color:#666;font-weight:700;">Bill To</p>
        <div>${fmtAddrHtml(billTo)}</div>
        ${order.customer_email ? `<div style="color:#555;margin-top:4px;">${esc(order.customer_email)}</div>` : ""}
      </div>
      <div>
        <p style="margin:0 0 6px;font-size:11px;text-transform:uppercase;letter-spacing:0.14em;color:#666;font-weight:700;">Ship To</p>
        <div>${fmtAddrHtml(order.address)}</div>
      </div>
    </div>

    <table style="width:100%;border-collapse:collapse;font-size:13px;margin-top:16px;">
      <thead>
        <tr style="background:#f6f6f6;text-align:left;">
          <th style="padding:10px 8px;">Item</th>
          <th style="padding:10px 8px;text-align:center;">Qty</th>
          <th style="padding:10px 8px;text-align:right;">Rate</th>
          <th style="padding:10px 8px;text-align:right;">Amount</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <div style="display:flex;justify-content:flex-end;margin-top:20px;">
      <table style="width:280px;font-size:13px;">
        <tr><td style="padding:4px 0;color:#555;">Subtotal</td><td style="text-align:right;">${esc(formatPrice(Number(order.subtotal)))}</td></tr>
        ${Number(order.discount) > 0 ? `<tr><td style="padding:4px 0;color:#555;">Discount${order.coupon_code ? ` (${esc(order.coupon_code)})` : ""}</td><td style="text-align:right;">−${esc(formatPrice(Number(order.discount)))}</td></tr>` : ""}
        <tr><td style="padding:4px 0;color:#555;">Shipping</td><td style="text-align:right;">${Number(order.shipping) > 0 ? esc(formatPrice(Number(order.shipping))) : "Free"}</td></tr>
        <tr style="font-size:15px;font-weight:700;"><td style="padding:10px 0 4px;border-top:2px solid #141414;">Grand Total</td><td style="padding:10px 0 4px;border-top:2px solid #141414;text-align:right;">${esc(formatPrice(Number(order.total)))}</td></tr>
      </table>
    </div>

    <div style="margin-top:24px;padding-top:14px;border-top:1px solid #e5e5e5;display:flex;justify-content:space-between;font-size:12px;color:#555;">
      <span>Payment: <strong>${esc(order.payment_label ?? "—")}</strong> (${esc(paymentStatusLabel(order))})</span>
      <span>Thank you for supporting ${esc(brand.name)}.</span>
    </div>
    <p class="no-print" style="margin-top:20px;text-align:center;">
      <button onclick="window.print()" style="padding:10px 18px;background:#141414;color:#fff;border:none;border-radius:999px;cursor:pointer;">Print / Save as PDF</button>
    </p>
  </div>
</body>
</html>`;
}

export function OrderInvoiceButton({
  order,
  label = "Invoice",
  className,
}: {
  order: InvoiceOrder;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const site = useSite();
  const settings = site.content("settings");
  const brand = {
    name: String(settings.brand ?? "LAYER & LOOP"),
    address: String(settings.storeAddress ?? "Mumbai, India"),
    email: String(settings.email ?? "hello@layerandloop.in"),
    phone: String(settings.phone ?? ""),
  };

  const invNo = buildOrderInvoiceNumber(order.number);
  const billTo =
    order.billing_same_as_shipping !== false || !order.billing_address?.line1
      ? order.address
      : order.billing_address;
  const acceptance = orderAcceptanceState(order);

  const downloadInvoice = () => {
    const html = buildStandaloneInvoiceHtml(order, brand);
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${invNo}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          className ??
          "inline-flex items-center gap-1.5 rounded-full border border-foreground px-3.5 py-1.5 text-xs font-medium hover:bg-foreground hover:text-background"
        }
      >
        <FileText className="h-3.5 w-3.5" /> {label}
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto print:max-w-none print:border-none print:shadow-none">
          <DialogHeader className="print:hidden">
            <DialogTitle>Invoice {invNo}</DialogTitle>
            <DialogDescription>
              Automatically generated for order #{order.number} — download or print anytime, no external link needed.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 rounded-xl border border-border bg-background p-5 text-sm print:border-none print:p-0">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
              <div>
                <p className="font-display text-lg font-bold tracking-wider">{brand.name}</p>
                <p className="mt-1 whitespace-pre-line text-xs text-muted-foreground">{brand.address}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {brand.email} {brand.phone ? `· ${brand.phone}` : ""}
                </p>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
                  Order Invoice
                </p>
                <p className="mt-0.5 font-mono text-base font-bold">{invNo}</p>
                <p className="text-xs text-muted-foreground">Order #{order.number}</p>
                <p className="text-xs text-muted-foreground">
                  Placed {new Date(order.created_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}
                </p>
                <p className="mt-1 text-[11px] font-medium text-foreground">
                  {acceptance === "accepted" && order.confirmed_at
                    ? `Accepted ${new Date(order.confirmed_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}`
                    : acceptance === "cancelled"
                      ? "Cancelled"
                      : "Awaiting acceptance"}
                </p>
              </div>
            </div>

            <div className="grid gap-4 text-xs sm:grid-cols-2">
              <div>
                <p className="font-semibold uppercase tracking-widest text-muted-foreground">Bill to</p>
                {billTo?.line1 ? (
                  <div className="mt-1 space-y-0.5">
                    <p className="font-semibold">{billTo.name}</p>
                    <p className="text-muted-foreground">{billTo.phone}</p>
                    <p>
                      {billTo.line1}
                      {billTo.line2 ? `, ${billTo.line2}` : ""}
                    </p>
                    <p>
                      {billTo.city}, {billTo.state} {billTo.pin}
                    </p>
                    {billTo.gstin && <p className="font-mono text-primary">GSTIN: {billTo.gstin}</p>}
                  </div>
                ) : (
                  <p className="mt-1 text-muted-foreground">Same as shipping</p>
                )}
              </div>
              <div>
                <p className="font-semibold uppercase tracking-widest text-muted-foreground">Ship to</p>
                {order.address?.line1 ? (
                  <div className="mt-1 space-y-0.5">
                    <p className="font-semibold">{order.address.name}</p>
                    <p className="text-muted-foreground">{order.address.phone}</p>
                    <p>
                      {order.address.line1}
                      {order.address.line2 ? `, ${order.address.line2}` : ""}
                    </p>
                    <p>
                      {order.address.city}, {order.address.state} {order.address.pin}
                    </p>
                  </div>
                ) : (
                  <p className="mt-1 text-muted-foreground">Not provided</p>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="py-2 pr-2 font-medium">Item</th>
                    <th className="px-2 py-2 text-center font-medium">Qty</th>
                    <th className="px-2 py-2 text-right font-medium">Rate</th>
                    <th className="py-2 pl-2 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {order.items.map((it, i) => (
                    <tr key={i}>
                      <td className="py-2.5 pr-2">
                        <p className="font-medium">{it.name}</p>
                        {(it.colour || it.variant || it.engraving?.text) && (
                          <p className="text-[11px] text-muted-foreground">
                            {[
                              it.colour ? `Colour: ${it.colour}` : "",
                              it.variant ? `Option: ${it.variant}` : "",
                              it.engraving?.text ? `Engraving: “${it.engraving.text}”` : "",
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}
                      </td>
                      <td className="px-2 py-2.5 text-center tabular-nums">{it.qty}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums">{formatPrice(it.price)}</td>
                      <td className="py-2.5 pl-2 text-right font-semibold tabular-nums">
                        {formatPrice(it.price * it.qty)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <dl className="ml-auto w-full max-w-[240px] space-y-1 text-xs">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="tabular-nums">{formatPrice(Number(order.subtotal))}</dd>
              </div>
              {Number(order.discount) > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">
                    Discount{order.coupon_code ? ` (${order.coupon_code})` : ""}
                  </dt>
                  <dd className="tabular-nums">− {formatPrice(Number(order.discount))}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Shipping</dt>
                <dd className="tabular-nums">
                  {Number(order.shipping) > 0 ? formatPrice(Number(order.shipping)) : "Free"}
                </dd>
              </div>
              <div className="flex justify-between border-t border-foreground pt-2 text-sm font-bold">
                <dt>Grand Total</dt>
                <dd className="tabular-nums">{formatPrice(Number(order.total))}</dd>
              </div>
            </dl>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
              <span>
                Payment: <strong className="text-foreground">{order.payment_label ?? "—"}</strong> ({paymentStatusLabel(order)})
              </span>
              <span>Status: {STATUS_LABEL[order.status] ?? order.status}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 print:hidden">
            {order.invoice_url && (
              <a
                href={order.invoice_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-border px-3.5 py-2 text-xs hover:border-foreground"
              >
                <ExternalLink className="h-3.5 w-3.5" /> External copy
              </a>
            )}
            <button
              type="button"
              onClick={downloadInvoice}
              className="inline-flex items-center gap-1.5 rounded-full border border-foreground px-4 py-2 text-xs font-semibold hover:bg-foreground hover:text-background"
            >
              <Download className="h-3.5 w-3.5" /> Download invoice
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
            >
              <Printer className="h-3.5 w-3.5" /> Print / Save PDF
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
