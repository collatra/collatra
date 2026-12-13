export const NAV = [
  { href: "/matrix", label: "Matrix" },
  { href: "/oracles", label: "Oracles" },
  { href: "/evidence", label: "Evidence" },
  { href: "/method", label: "Method" },
  { href: "/token", label: "Token" },
] as const;

/** Public routes for the sitemap (stock and market pages are added from the index). */
export const ROUTES = ["/", "/matrix", "/oracles", "/evidence", "/method", "/roadmap", "/token"];
