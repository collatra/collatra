"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { NAV } from "@/config/nav";
import { Logo } from "@/components/site/Mark";
import { CloseIcon, MenuIcon } from "@/components/site/Icons";
import { NavWallet } from "@/components/wallet/WalletButton";

/*
 * Sticky bar: logo left, the section pills centred, wallet right. On the home page it floats over the flowing hero without a
 * fill; inner pages get the blurred bar with a hairline.
 */
export function SiteHeader() {
  const path = usePathname() ?? "/";
  const home = path === "/";
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const active = (href: string) => path === href || (href !== "/" && path.startsWith(href + "/")) || (href === "/matrix" && (path.startsWith("/stock/") || path.startsWith("/market/")));
  return (
    <header className={`cx-header ${home ? "over" : ""}`} data-testid="site-header">
      <div className="cx-header-in px-4 lg:px-6">
        <Link href="/" className="shrink-0" aria-label="COLLATRA home">
          <Logo size={26} text={21} />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="cx-pill" aria-current={active(n.href) ? "page" : undefined}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="flex min-w-0 items-center gap-2">
          <button type="button" className="cx-iconbtn lg:hidden" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen((v) => !v)} data-testid="menu-button">
            {open ? <CloseIcon size={16} /> : <MenuIcon size={16} />}
          </button>
          <NavWallet />
        </div>
      </div>
      {open ? (
        <nav aria-label="Main" className="cx-sheet lg:hidden" data-testid="mobile-menu">
          <div className="grid gap-1">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="cx-pill justify-start" aria-current={active(n.href) ? "page" : undefined}>
                {n.label}
              </Link>
            ))}
          </div>
        </nav>
      ) : null}
    </header>
  );
}
