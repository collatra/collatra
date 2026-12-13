/*
 * Stock tokens have no logo on chain, so the site draws a letter disc for each (never a company logo). Colours come from the
 * site's palette, picked from the ticker so the same stock always looks the same.
 */
const HUES = ["#3f63e0", "#2b2a8f", "#3a93bd", "#2f68f5", "#012247", "#8a9bb4"];
export function StockLogo({ symbol, size = 36 }: { symbol: string; size?: number }) {
  let h = 0;
  for (const c of symbol) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const a = HUES[h % HUES.length];
  const b = HUES[(h >> 3) % HUES.length];
  const text = symbol.length <= 3 ? symbol : symbol.slice(0, 3);
  return (
    <span
      className="cx-mono-logo"
      style={{ width: size, height: size, background: `linear-gradient(150deg, ${a}, ${b === a ? "#000814" : b})`, fontSize: Math.round(size * (text.length > 2 ? 0.28 : 0.34)) }}
      aria-hidden="true"
    >
      {text}
    </span>
  );
}
