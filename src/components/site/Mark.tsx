/*
 * COLLATRA mark: the owner's artwork (public/brand/collatra-mark-trim.webp, written by scripts/apply-owner-assets.mjs) in its
 * own blue gradient. A plain <img> because next/image can render small icons blank.
 */
export function BrandMark({ size = 24, className = "" }: { size?: number; className?: string }) {
  return (
    <img src="/brand/collatra-mark-trim.webp" width={size} height={size} alt="" aria-hidden="true" className={`shrink-0 ${className}`} draggable={false} />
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
