import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Heart,
  Menu,
  MessageCircle,
  ShoppingBag,
  User,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { formatPrice } from "@/lib/currency";
import { filterShopByCatalog, shop, useShop } from "@/lib/shop";
import { styledTextProps } from "@/lib/cms-typography";
import { useSite, waHref } from "@/lib/site";
import { img } from "@/lib/media";
import { WorldSwitch } from "@/components/worlds";
import {
  HeaderSearch,
  HoverMenu,
  ProductsPanel,
} from "@/components/header-menus";

/** Wishlist toggle — an outline heart that fills in once saved. */
export function WishButton({
  slug,
  name,
  className = "",
}: {
  slug: string;
  name: string;
  className?: string;
}) {
  const { wishlist } = useShop();
  const on = wishlist.includes(slug);
  return (
    <button
      type="button"
      aria-label={on ? `Remove ${name} from favourites` : `Add ${name} to favourites`}
      aria-pressed={on}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        shop.toggleWish(slug);
      }}
      className={`inline-flex h-9 w-9 items-center justify-center rounded-full bg-background text-foreground transition-transform hover:scale-110 ${className}`}
    >
      <Heart
        className={`h-5 w-5 ${on ? "text-primary" : ""}`}
        strokeWidth={on ? 2.25 : 1.75}
        fill={on ? "currentColor" : "none"}
      />
    </button>
  );
}

export function Logo({ dot = false }: { dot?: boolean }) {
  const s = useSite().content("settings");
  return (
    <Link to="/" className="flex min-w-0 items-center gap-2">
      {s.logoMode === "image" && s.logoImage ? (
        <img
          src={img(s.logoImage)}
          alt={s.brand}
          className="h-8 w-auto max-w-36 object-contain md:h-10 md:max-w-48"
        />
      ) : (
        <>
          {dot && <span className="h-4 w-4 shrink-0 rounded-full bg-primary" />}
          <span
            {...styledTextProps(s, "brand")}
            className="truncate whitespace-nowrap font-display text-base font-bold md:text-lg"
          >
            {s.brand}
          </span>
        </>
      )}
    </Link>
  );
}

export function FloatingCountBadge({
  count,
  className = "-right-1.5 -top-1.5",
}: {
  count: number;
  className?: string;
}) {
  if (count <= 0) return null;
  return (
    <span
      className={`absolute flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-none text-primary-foreground tabular-nums ${className}`}
    >
      {count}
    </span>
  );
}

function BurgerMenu({
  cartCount,
  wishlistCount,
}: {
  cartCount: number;
  wishlistCount: number;
}) {
  const s = useSite().content("settings");
  const [open, setOpen] = useState(false);
  const badgeTotal = cartCount;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          aria-label={`Open menu${badgeTotal ? ` (${badgeTotal} in cart)` : ""}`}
          className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-ink-line text-ink-foreground transition-colors hover:border-ink-foreground"
        >
          <Menu className="h-4 w-4" />
          <FloatingCountBadge count={badgeTotal} className="-right-1 -top-1" />
        </button>
      </SheetTrigger>
      <SheetContent
        side="right"
        className="flex w-[86vw] max-w-sm flex-col border-ink-line bg-ink text-ink-foreground"
      >
        <SheetTitle className="sr-only">Menu</SheetTitle>

        <div className="mt-8">
          <WorldSwitch />
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2">
          <Link
            to="/wishlist"
            onClick={() => setOpen(false)}
            className="flex flex-col items-center gap-1.5 rounded-xl border border-ink-line bg-ink-soft px-3 py-3 text-center transition-colors hover:border-ink-foreground"
          >
            <span className="relative inline-flex items-center justify-center">
              <Heart className="h-4 w-4" fill={wishlistCount > 0 ? "currentColor" : "none"} />
              <FloatingCountBadge count={wishlistCount} className="-right-2.5 -top-2" />
            </span>
            <span className="text-xs font-semibold">Wishlist</span>
          </Link>
          <Link
            to="/cart"
            onClick={() => setOpen(false)}
            className="flex flex-col items-center gap-1.5 rounded-xl border border-ink-line bg-ink-soft px-3 py-3 text-center transition-colors hover:border-ink-foreground"
          >
            <span className="relative inline-flex items-center justify-center">
              <ShoppingBag className="h-4 w-4" />
              <FloatingCountBadge count={cartCount} className="-right-2.5 -top-2" />
            </span>
            <span className="text-xs font-semibold">Cart</span>
          </Link>
          <Link
            to="/account"
            onClick={() => setOpen(false)}
            className="flex flex-col items-center gap-1.5 rounded-xl border border-ink-line bg-ink-soft px-3 py-3 text-center transition-colors hover:border-ink-foreground"
          >
            <User className="h-4 w-4" />
            <span className="text-xs font-semibold">My account</span>
          </Link>
        </div>

        <nav className="mt-5 flex flex-col">
          {s.nav
            .filter((n) => n.path !== "/contactus")
            .map((n) => (
              <Link
                key={n.label + n.path}
                to={n.path as "/"}
                onClick={() => setOpen(false)}
                activeOptions={{ exact: true }}
                className="border-b border-ink-line py-3.5 font-display text-xl font-bold uppercase text-ink-muted transition-colors hover:text-ink-foreground"
                activeProps={{ className: "!text-ink-foreground" }}
              >
                {n.label}
              </Link>
            ))}
        </nav>

        <div className="mt-auto space-y-3 pb-4 pt-6">
          <Link
            to="/contactus"
            onClick={() => setOpen(false)}
            className="flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-medium text-primary-foreground"
          >
            {s.contactButton} <ArrowRight className="h-4 w-4" />
          </Link>
          {s.whatsapp && (
            <a
              href={waHref(s.whatsapp)}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-2 rounded-full border border-ink-line px-5 py-3 text-sm"
            >
              <MessageCircle className="h-4 w-4" /> WhatsApp
            </a>
          )}
          <div className="flex flex-wrap justify-center gap-4 pt-2 text-xs text-ink-muted">
            {s.socials.map((x) => (
              <a key={x.label + x.url} href={x.url} target="_blank" rel="noreferrer">
                {x.label}
              </a>
            ))}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

const hiddenNav = (path: string) => path === "/" || path === "/contactus";

export function SiteHeader() {
  const rawShop = useShop();
  const site = useSite();
  const s = site.content("settings");
  const [searching, setSearching] = useState(false);
  const nav = s.nav.filter((n) => !hiddenNav(n.path));

  // Clean out stale/deleted slugs so phantom counts can never appear
  useEffect(() => {
    if (site.products.length > 0) {
      shop.prune((slug) => Boolean(site.bySlug(slug)));
    }
  }, [site]);

  const { cartCount, wishlistCount } = filterShopByCatalog(rawShop, (slug) =>
    Boolean(site.bySlug(slug)),
  );

  return (
    <header className="relative z-40 border-b border-ink-line bg-ink text-ink-foreground">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 md:gap-6 md:px-6 md:py-4">
        <div className={`flex min-w-0 items-center gap-8 lg:gap-10 ${searching ? "max-md:hidden" : ""}`}>
          <Logo />
          {!searching && (
            <nav className="hidden items-center gap-7 text-sm md:flex">
              {nav.map((n) => {
                const link = (
                  <Link
                    key={n.label + n.path}
                    to={n.path as "/"}
                    activeOptions={{ exact: true }}
                    className="inline-flex items-center border-b-2 border-transparent py-1 text-ink-muted transition-colors hover:text-ink-foreground"
                    activeProps={{ className: "!border-ink-foreground !text-ink-foreground" }}
                  >
                    {n.label}
                  </Link>
                );
                return n.path === "/products" ? (
                  <HoverMenu key={n.label + n.path} trigger={link} align="left" width="w-[42rem]">
                    <ProductsPanel />
                  </HoverMenu>
                ) : (
                  link
                );
              })}
            </nav>
          )}
        </div>
        <div
          className={`flex items-center justify-end gap-2 ${searching ? "min-w-0 flex-1" : "shrink-0"}`}
        >
          {!searching && (
            <div className="inline-flex shrink-0">
              <WorldSwitch compact />
            </div>
          )}
          <HeaderSearch open={searching} setOpen={setSearching} />
          {!searching && <BurgerMenu cartCount={cartCount} wishlistCount={wishlistCount} />}
        </div>
      </div>
    </header>
  );
}

const footLink = "transition-colors hover:text-ink-foreground";
const footHead = "text-xs font-bold uppercase tracking-widest";

export function SiteFooter() {
  const site = useSite();
  const s = site.content("settings");
  const all = site.content("catalog").allLabel;
  return (
    <footer className="bg-ink text-ink-foreground">
      <div className="mx-auto grid max-w-7xl gap-10 px-6 py-16 md:grid-cols-[2fr_1fr_1fr_1fr]">
        <div>
          <Logo dot />
          <p
            {...styledTextProps(s, "footerText")}
            className="mt-4 max-w-xs text-sm leading-relaxed text-ink-muted"
          >
            {s.footerText}
          </p>
        </div>
        <div>
          <h4 {...styledTextProps(s, "footerExplore")} className={footHead}>
            {s.footerExplore}
          </h4>
          <ul className="mt-4 space-y-2 text-sm text-ink-muted">
            <li>
              <Link to="/products" className={footLink}>
                {all}
              </Link>
            </li>
            {site.categories.map((c) => (
              <li key={c.id}>
                <Link to="/products" search={{ category: c.name }} className={footLink}>
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h4 {...styledTextProps(s, "footerCompany")} className={footHead}>
            {s.footerCompany}
          </h4>
          <ul className="mt-4 space-y-2 text-sm text-ink-muted">
            <li>
              <Link to="/about" className={footLink}>
                About Us
              </Link>
            </li>
            <li>
              <Link to="/trade" className={footLink}>
                Trade &amp; Partnerships
              </Link>
            </li>
            <li>
              <Link to="/custom" className={footLink}>
                Custom &amp; Bespoke
              </Link>
            </li>
            <li>
              <Link to="/contactus" className={footLink}>
                Contact Us
              </Link>
            </li>
          </ul>
        </div>
        <div>
          <h4 {...styledTextProps(s, "footerSocial")} className={footHead}>
            {s.footerSocial}
          </h4>
          <ul className="mt-4 space-y-2 text-sm text-ink-muted">
            {s.socials.map((x) => (
              <li key={x.label + x.url}>
                <a href={x.url} target="_blank" rel="noreferrer" className={footLink}>
                  {x.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-4 border-t border-ink-line px-6 py-6 text-xs text-ink-muted">
        <span {...styledTextProps(s, "copyright")}>{s.copyright}</span>
        <span className="flex flex-wrap gap-6">
          <Link to="/terms" className={footLink}>
            {site.content("terms").title}
          </Link>
          <Link to="/returns" className={footLink}>
            {site.content("returns").title}
          </Link>
        </span>
      </div>
    </footer>
  );
}

function WhatsAppButton() {
  const s = useSite().content("settings");
  if (s.showWhatsappButton.trim().toLowerCase() === "no" || !s.whatsapp) return null;
  return (
    <a
      href={waHref(s.whatsapp, s.whatsappMessage)}
      target="_blank"
      rel="noreferrer"
      aria-label="Chat with us on WhatsApp"
      className="fixed bottom-5 right-5 z-40 inline-flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-110"
    >
      <MessageCircle className="h-6 w-6" />
    </a>
  );
}

export function Page({ children, dark = false }: { children: ReactNode; dark?: boolean }) {
  return (
    <div
      className={`flex min-h-screen flex-col ${dark ? "bg-ink text-ink-foreground" : "bg-background text-foreground"}`}
    >
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter />
      <WhatsAppButton />
    </div>
  );
}

export function ProductCard({
  slug,
  name,
  note,
  price,
  image,
  tall,
}: {
  slug: string;
  name: string;
  note?: string;
  price?: number;
  image: string;
  tall?: boolean;
}) {
  return (
    <div className="group relative">
      <Link to="/product/$slug" params={{ slug }} aria-label={name} className="block">
        <div className={`overflow-hidden rounded-xl ${tall ? "aspect-[4/5]" : "aspect-square"}`}>
          <img
            src={image}
            alt={name}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        </div>
        {note !== undefined && (
          <div className="mt-3 flex justify-between">
            <div>
              <p className="font-display font-semibold">{name}</p>
              <p className="text-xs text-muted-foreground">{note}</p>
            </div>
            {price !== undefined && (
              <span className="shrink-0 font-display font-semibold">{formatPrice(price)}</span>
            )}
          </div>
        )}
      </Link>
      <WishButton slug={slug} name={name} className="absolute right-3 top-3" />
    </div>
  );
}

export function DarkHero({
  eyebrow,
  title,
  children,
}: {
  eyebrow?: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <section className="bg-ink text-ink-foreground">
      <div className="mx-auto max-w-7xl px-6 py-20">
        {eyebrow && (
          <p className="text-xs font-bold uppercase tracking-widest text-primary">{eyebrow}</p>
        )}
        <h1 className="mt-3 max-w-3xl text-4xl font-bold md:text-6xl">{title}</h1>
        {children}
      </div>
    </section>
  );
}
