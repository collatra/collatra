/*
 * COLLATRA mark, drawn for this project: three stacked rounded bars (collateral stacked under a loan) cut into a "C" by a
 * round notch on the right. It takes the current colour; the brand version fills it with the site's blue gradient.
 */
let n = 0;
export function BrandMark({ size = 24, className = "", tone = "brand" }: { size?: number; className?: string; tone?: "brand" | "current" }) {
  const id = `cxm${n++}`;
  const fill = tone === "brand" ? `url(#${id})` : "currentColor";
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden="true">
      {tone === "brand" ? (
        <defs>
          <linearGradient id={id} x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#a8cfe0" />
            <stop offset="0.45" stopColor="#3f63e0" />
            <stop offset="1" stopColor="#2b2a8f" />
          </linearGradient>
        </defs>
      ) : null}
      <path fill={fill} d="M9 2h14a7 7 0 0 1 6.7 5H21a3 3 0 0 0-3-2.5H9A2.5 2.5 0 0 0 9 9.5h6.4A7 7 0 0 0 14.6 12H9A5 5 0 0 1 9 2z" />
      <path fill={fill} d="M9 12.5h5.1a7.2 7.2 0 0 0 0 7H9a3.5 3.5 0 0 1 0-7z" />
      <path fill={fill} d="M9 30h14a7 7 0 0 0 6.7-5H21a3 3 0 0 1-3 2.5H9A2.5 2.5 0 0 1 9 22.5h6.4A7 7 0 0 1 14.6 20H9a5 5 0 0 0 0 10z" />
      <circle fill={fill} cx="21.5" cy="16" r="4.2" />
    </svg>
  );
}

/** The name in the site's sans, as a wordmark. */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`cx-wordmark ${className}`} aria-label="COLLATRA">
      <span aria-hidden="true">collatra</span>
    </span>
  );
}

export function Logo({ size = 28, text = 22, className = "" }: { size?: number; text?: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <BrandMark size={size} />
      <span style={{ fontSize: text, lineHeight: 1 }}>
        <Wordmark />
      </span>
    </span>
  );
}
