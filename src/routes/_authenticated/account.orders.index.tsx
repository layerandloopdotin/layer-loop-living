import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { notifyNewRequest } from "@/lib/notify.functions";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { CheckCircle2, Clock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatPrice } from "@/lib/currency";
import { useSite, waHref } from "@/lib/site";
import {
  inTab,
  orderAcceptanceState,
  ORDER_TABS,
  STATUS_LABEL,
  type AfterSalesRequest,
  type OrderItem,
  type OrderRecord,
  type OrderTab,
} from "@/lib/account";
import { fetchMyOrdersFromFirestore } from "@/lib/firebase";
import { listCustomerOrders } from "@/lib/orders.functions";
import { myRequestsQuery } from "@/lib/account-requests";
import { CustomProgress } from "@/components/account/custom-progress";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/account/orders/")({
  component: Orders,
  head: () => ({
    meta: [
      { title: "My orders & custom requests | Layer & Loop" },
      { name: "description", content: "Track your Layer & Loop orders, acceptance status, invoices, returns and custom quotes." },
      { property: "og:title", content: "My orders | Layer & Loop" },
      { property: "og:description", content: "Your orders and custom design quotes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type OrderRow = {
  id: string;
  number: string;
  status: string;
  confirmed_at: string | null;
  items: OrderItem[];
  total: number;
  created_at: string;
  after_sales_request?: AfterSalesRequest | null;
};

function Orders() {
  const [tab, setTab] = useState<OrderTab>("all");
  const q = useQuery({
    queryKey: ["my-orders"],
    refetchInterval: 15_000,
    queryFn: async () => {
      const [srv, fsRows, sbRes] = await Promise.all([
        listCustomerOrders().catch(() => [] as OrderRecord[]),
        fetchMyOrdersFromFirestore().catch(() => [] as OrderRecord[]),
        supabase
          .from("orders")
          .select("id, number, status, confirmed_at, items, total, created_at")
          .order("created_at", { ascending: false })
          .then(
            (r) => r.data ?? [],
            () => [],
          ),
      ]);
      const map = new Map<string, OrderRow>();
      for (const o of [...srv, ...fsRows]) {
        if (!map.has(o.id)) {
          map.set(o.id, {
            id: o.id,
            number: o.number,
            status: o.status,
            confirmed_at: o.confirmed_at ?? null,
            items: o.items,
            total: o.total,
            created_at: o.created_at,
            after_sales_request: o.after_sales_request ?? null,
          });
        }
      }
      for (const row of sbRes) {
        if (!map.has(row.id)) {
          map.set(row.id, {
            id: row.id,
            number: row.number,
            status: row.status,
            confirmed_at: row.confirmed_at ?? null,
            items: (row.items as OrderItem[]) ?? [],
            total: Number(row.total ?? 0),
            created_at: row.created_at,
          });
        }
      }
      return Array.from(map.values()).sort((a, b) => b.created_at.localeCompare(a.created_at));
    },
  });
  const list = (q.data ?? []).filter((o) => inTab(o.status, tab));
  return (
    <div>
      <h2 className="font-display text-xl font-bold">My orders</h2>
      <div className="-mx-6 mt-4 flex gap-2 overflow-x-auto px-6 md:mx-0 md:px-0">
        {ORDER_TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} className={`shrink-0 rounded-full border px-4 py-1.5 text-sm ${tab === t.id ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground"}`}>{t.label}</button>
        ))}
      </div>
      {q.isPending && <p className="mt-6 text-sm text-muted-foreground">Loading…</p>}
      {q.data && list.length === 0 && <div className="mt-6 rounded-xl bg-card p-8 text-center text-sm text-muted-foreground">No orders here yet. <Link to="/products" className="underline">Start shopping</Link></div>}
      <ul className="mt-6 space-y-4">
        {list.map((o) => {
          const items = o.items as OrderItem[];
          const acceptance = orderAcceptanceState(o);
          return (
            <li key={o.id}>
              <Link to="/account/orders/$id" params={{ id: o.id }} className="flex flex-wrap items-center gap-4 rounded-xl border border-border p-4 transition-colors hover:border-foreground">
                <div className="flex -space-x-3">{items.slice(0, 3).map((it, i) => it.image ? <img key={i} src={it.image} alt="" className="h-14 w-14 rounded-lg border-2 border-background object-cover" /> : <span key={i} className="h-14 w-14 rounded-lg border-2 border-background bg-muted" />)}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-sm">
                    <p className="font-mono font-semibold tabular-nums">#{o.number}</p>
                    <span className="text-muted-foreground">·</span>
                    {acceptance === "accepted" ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Accepted
                      </span>
                    ) : acceptance === "pending" ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-300">
                        <Clock className="h-3.5 w-3.5" /> Awaiting acceptance
                      </span>
                    ) : (
                      <span className="text-xs font-medium text-destructive">Cancelled</span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">{items.map((i) => i.name).join(", ")}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                    {new Date(o.created_at).toLocaleDateString("en-IN", { dateStyle: "medium" })} · {formatPrice(Number(o.total))}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-0.5 text-right">
                  <span className="shrink-0 text-xs font-semibold text-foreground">{STATUS_LABEL[o.status] ?? o.status}</span>
                  {o.after_sales_request && (
                    <span className="text-[11px] text-muted-foreground">
                      {o.after_sales_request.kind === "replace" ? "Replacement" : "Return"} {o.after_sales_request.status}
                    </span>
                  )}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
      <CustomRequests />
    </div>
  );
}

function CustomRequests() {
  const qc = useQueryClient();
  const site = useSite();
  const navigate = useNavigate();
  const q = useQuery(myRequestsQuery);
  const accept = async (id: string) => {
    const { data, error } = await supabase.rpc("accept_custom_quote", { _id: id });
    if (error || !data) { toast.error("Couldn't accept the quote"); return; }
    notifyNewRequest({ data: { kind: "order", id: data } }).catch(() => {});
    qc.invalidateQueries();
    toast.success("Quote accepted — your order is in production");
    navigate({ to: "/account/orders/$id", params: { id: data } });
  };
  if (!q.data?.length) return null;
  return (
    <div className="mt-12">
      <h3 className="font-display text-lg font-bold">Custom requests</h3>
      <ul className="mt-4 space-y-3">
        {q.data.map((r) => (
          <li key={r.id} className="rounded-xl border border-border p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">Custom design · {new Date(r.created_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}</span>
            </div>
            <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{r.summary}</p>
            <p className="mt-2 text-xs">Estimate {formatPrice(Number(r.estimate_low))} – {formatPrice(Number(r.estimate_high))}</p>
            <CustomProgress request={r} />
            {r.deposit_status !== "paid" && <div className="mt-3 rounded-lg bg-card p-3 text-xs">
                  <p className="font-semibold">Pay 20% advance: {formatPrice(Number(r.deposit_amount))}</p>
                  <p className="mt-1 text-muted-foreground">We price your design once the advance is in. It's adjusted in your final bill.</p>
                  <a href={waHref(String(site.content("settings").whatsapp ?? ""), `Hi, I'd like to pay the ${formatPrice(Number(r.deposit_amount))} advance for my custom design request ${r.id.slice(0, 8).toUpperCase()}.`)} target="_blank" rel="noreferrer" className="mt-3 inline-flex rounded-full bg-primary px-5 py-2 font-semibold text-primary-foreground">Pay advance</a>
                </div>}
            {r.deposit_status === "paid" && r.status === "quoted" && r.quote != null && <Button size="sm" onClick={() => accept(r.id)} className="mt-3">Approve & get it made</Button>}
          </li>
        ))}
      </ul>
    </div>
  );
}
