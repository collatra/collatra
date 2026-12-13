import Link from "next/link";
import { BRAND, CHAIN, hasGithub } from "@/config/brand";
import { CaPill } from "@/components/site/CaPill";
import { Logo } from "@/components/site/Mark";
import { GithubIcon, XIcon } from "@/components/site/Icons";

/*
 * Footer in the reference's arrangement: the column starts with the large logo, the tagline and one pill action; two titled
 * groups of links sit on the right; round social buttons; a hairline row with the fine print at the bottom.
 */
export function SiteFooter() {
  const product = [
    { href: "/matrix", label: "Matrix" },
    { href: "/oracles", label: "Oracles" },
    { href: "/evidence", label: "Evidence" },
    { href: "/method", label: "Method" },
    { href: "/roadmap", label: "Roadmap" },
    { href: "/token", label: "Token" },
  ];
  const data = [
    { href: "/api/matrix", label: "/api/matrix" },
    { href: "/api/snapshots", label: "/api/snapshots" },
    { href: "/api/proof", label: "/api/proof" },
    { href: "/api/health", label: "/api/health" },
    { href: "/llms.txt", label: "llms.txt" },
  ];
  return (
    <div className="cx-wrap">
      <footer className="cx-footer !px-0">
        <div className="flex min-w-0 flex-col gap-6 md:w-[44%] md:shrink-0">
          <Link href="/" aria-label="COLLATRA home" className="w-fit">
            <Logo size={56} text={48} />
          </Link>
          <p className="max-w-[360px] text-[16px] leading-6">{BRAND.tagline}</p>
          <div>
            <Link href="/matrix" className="cx-btn lg">
              Open the matrix
            </Link>
          </div>
          <div className="mt-2 grid gap-2">
            <span className="cx-label">Token address</span>
            <CaPill testid="ca-pill-footer" />
          </div>
          {BRAND.hasX || hasGithub ? (
            <div className="flex gap-3">
              {BRAND.hasX ? (
                <a className="cx-btn round" href={BRAND.x} target="_blank" rel="noreferrer" aria-label={`${BRAND.name} on X`}>
                  <XIcon size={22} />
                </a>
              ) : null}
              {hasGithub ? (
                <a className="cx-btn round" href={BRAND.github} target="_blank" rel="noreferrer" aria-label="Source code">
                  <GithubIcon size={22} />
                </a>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-between gap-10">
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2">
            <div>
              <h3>Product</h3>
              <nav aria-label="Product" className="cx-footer-links mt-4 grid grid-cols-2 gap-x-6 gap-y-3">
                {product.map((l) => (
                  <Link key={l.href} href={l.href}>
                    {l.label}
                  </Link>
                ))}
              </nav>
            </div>
            <div>
              <h3>Open data</h3>
              <nav aria-label="Open data" className="cx-footer-links mt-4 grid grid-cols-1 gap-y-3">
                {data.map((l) => (
                  <a key={l.href} href={l.href}>
                    {l.label}
                  </a>
                ))}
              </nav>
            </div>
          </div>
          <div className="grid gap-4 border-t border-white/[0.08] pt-5 text-[14px] leading-5 text-[var(--color-dim)]">
            <p>
              {BRAND.name} reads Morpho Blue markets on {CHAIN.name} (chain {CHAIN.id}) that take an official Robinhood stock token as collateral.
              Data, not advice: a market in this table is not a recommendation, and a good oracle result is not a safety guarantee. Source code
              under the MIT license.
            </p>
            <p>© 2026 {BRAND.name}</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
