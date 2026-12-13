import type { Metadata } from "next";
import { BRAND, CHAIN, DOMAIN_LIVE, hasGithub } from "@/config/brand";
import { recorderSentence } from "@/config/contracts";

/** Share image version: bump when src/app/opengraph-image.jpg changes. */
export const OG_V = "2152a882";
export const OG_ALT = `${BRAND.name}: every Morpho market on ${CHAIN.name} that takes a stock token as collateral, with its loan-to-value, oracle and liquidity.`;

export const HOME_TITLE = `${BRAND.name} | Borrow against stock tokens on ${CHAIN.name}: LTV, oracle, liquidity`;
export const HOME_DESCRIPTION = `Where can you borrow against TSLA, NVDA or SPY on ${CHAIN.name}, at what loan-to-value, priced by which oracle? ${BRAND.name} reads every Morpho market that takes an official stock token as collateral and puts it in one table. Data, not advice. ${recorderSentence()}`;

export function pageMeta({ path, title, description, noindex = false }: { path: string; title: string; description: string; noindex?: boolean }): Metadata {
  const url = `${BRAND.url}${path === "/" ? "" : path}`;
  const images = [{ url: `/opengraph-image.jpg?v=${OG_V}`, width: 1200, height: 630, alt: OG_ALT }];
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    openGraph: { type: "website", url, siteName: BRAND.name, title, description, locale: "en_US", images },
    twitter: {
      card: "summary_large_image",
      ...(BRAND.hasX ? { site: BRAND.xHandle, creator: BRAND.xHandle } : {}),
      title,
      description,
      images: [{ url: `/opengraph-image.jpg?v=${OG_V}`, alt: OG_ALT }],
    },
    // Page metadata replaces the layout's robots field, so the not-live noindex must be repeated here (never undefined).
    ...(noindex || !DOMAIN_LIVE ? { robots: { index: false, follow: true } } : {}),
  };
}

export const siteLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: BRAND.name,
  url: BRAND.url,
  description: HOME_DESCRIPTION,
  ...(BRAND.hasX || hasGithub ? { sameAs: [...(BRAND.hasX ? [BRAND.x] : []), ...(hasGithub ? [BRAND.github] : [])] } : {}),
  about: { "@type": "Thing", name: `Stock-token collateral markets on ${CHAIN.name}` },
};

/** JSON-LD as an inline script body; "<" escaped so text can never close the tag. */
export const ldJson = (data: unknown) => ({ __html: JSON.stringify(data).replace(/</g, "\\u003c") });
