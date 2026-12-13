/* Text page frame: title, lead and sections in 24px cards. */
export function TextPage({ title, lead, children }: { title: string; lead: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="cx-wrap cx-page grid gap-8">
      <header className="grid max-w-[760px] gap-3">
        <h1 className="text-[32px] font-bold leading-10 sm:text-[40px] sm:leading-[48px]">{title}</h1>
        <p className="text-[16px] leading-7 text-[var(--color-muted)]">{lead}</p>
      </header>
      <div className="grid gap-4">{children}</div>
    </div>
  );
}

export function Block({ title, tag, children, id }: { title: string; tag?: React.ReactNode; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="cx-card cx-prose grid gap-3 p-5 sm:p-7" data-reveal>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="cx-h3">{title}</h2>
        {tag}
      </div>
      <div>{children}</div>
    </section>
  );
}
