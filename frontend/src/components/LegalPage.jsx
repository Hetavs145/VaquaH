import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';

/**
 * Shared layout for policy pages: title block, "on this page" navigation that follows the reader,
 * numbered sections with anchors, and related policies at the end.
 * sections: [{ id, title, body: ReactNode }]
 */
const RELATED = [
  ['/privacy-policy', 'Privacy Policy'],
  ['/cookie-policy', 'Cookie Policy'],
  ['/terms', 'Terms of Service'],
  ['/returns', 'Returns & Refunds'],
  ['/shipping', 'Shipping Information'],
  ['/warranty', 'Warranty Policy'],
];

const LegalPage = ({ title, updated, summary, sections, path }) => {
  const [active, setActive] = useState(sections[0]?.id);

  useEffect(() => {
    document.title = `${title} | VaquaH`;
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(e.target.id)),
      { rootMargin: '-20% 0px -70% 0px' },
    );
    sections.forEach((s) => { const el = document.getElementById(s.id); if (el) io.observe(el); });
    return () => io.disconnect();
  }, [sections, title]);

  return (
    <div className="min-h-screen flex flex-col bg-paper">
      <Navbar />
      <header className="border-b border-line bg-paper">
        <div className="container-custom py-12 md:py-16">
          <p className="text-[13px] uppercase tracking-[0.12em] text-mute">Legal</p>
          <h1 className="mt-3 text-[40px] leading-[1.05] text-ink sm:text-[56px]">{title}</h1>
          <p className="mt-4 text-sm text-mute">Last updated {updated}</p>
          {summary && <p className="mt-5 max-w-3xl text-lg leading-relaxed text-mute">{summary}</p>}
        </div>
      </header>

      <div className="flex-1 bg-white"><div className="container-custom py-12 md:py-16">
        <div className="grid gap-10 lg:grid-cols-[240px_minmax(0,1fr)]">
          <nav aria-label="On this page" className="hidden lg:block">
            <div className="sticky top-32">
              <p className="mb-3 text-xs font-medium uppercase tracking-[0.12em] text-mute">On this page</p>
              <ol className="space-y-1 border-l border-line">
                {sections.map((s, i) => (
                  <li key={s.id}>
                    <a
                      href={`#${s.id}`}
                      className={`-ml-px block border-l-2 py-1 pl-4 text-sm transition-colors ${active === s.id ? 'border-ink font-medium text-ink' : 'border-transparent text-mute hover:text-ink'}`}
                    >
                      {i + 1}. {s.title}
                    </a>
                  </li>
                ))}
              </ol>
            </div>
          </nav>

          <article className="max-w-3xl">
            {sections.map((s, i) => (
              <section key={s.id} id={s.id} className="scroll-mt-32 border-b border-line pb-9 mb-9 last:border-0">
                <h2 className="text-[28px] leading-tight text-ink">
                  <span className="mr-2 text-mute">{i + 1}.</span>{s.title}
                </h2>
                <div className="legal-body mt-3 space-y-3 text-base leading-7 text-ink/85">{s.body}</div>
              </section>
            ))}

            <div className="mt-4 rounded-sm border border-line bg-paper p-5">
              <p className="text-sm font-medium text-ink">Related policies</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {RELATED.filter(([to]) => to !== path).map(([to, label]) => (
                  <Link key={to} to={to} className="rounded-full border border-ink/20 bg-white px-3.5 py-1.5 text-sm text-ink hover:border-ink">{label}</Link>
                ))}
              </div>
            </div>
          </article>
        </div>
      </div></div>
      <Footer />
    </div>
  );
};

export const List = ({ items }) => (
  <ul className="list-disc space-y-1.5 pl-5 marker:text-slate-400">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
);

export default LegalPage;
