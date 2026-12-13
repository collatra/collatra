import type { MetadataRoute } from "next";
import { BRAND } from "@/config/brand";
import { ROUTES } from "@/config/nav";
import indexJson from "@/data/markets.json";

export default function sitemap(): MetadataRoute.Sitemap {
  const symbols = [...new Set(indexJson.markets.map((m) => indexJson.stocks.find((s) => s.address === m.collateralToken)?.symbol).filter(Boolean))];
  return [...ROUTES.map((p) => `${BRAND.url}${p === "/" ? "" : p}`), ...symbols.map((s) => `${BRAND.url}/stock/${s}`)].map((url) => ({ url }));
}
