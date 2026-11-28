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
    <div className="min-h-screen flex flex-col bg-white">
      <Navbar />
      <header className="border-b border-slate-200 bg-slate-50">
        <div className="container-custom py-12 md:py-16">
          <p className="text-sm font-medium uppercase tracking-wider text-sky-700">Legal</p>
          <h1 className="mt-2 text-3xl md:text-4xl font-bold tracking-tight text-slate-900">{title}</h1>
          <p className="mt-3 text-sm text-slate-500">Last updated {updated}</p>
          {summary && <p className="mt-5 max-w-3xl text-base leading-relaxed text-slate-700">{summary}</p>}
        </div>
      </header>

      <div className="container-custom flex-1 py-10 md:py-14">
        <div className="grid gap-10 lg:grid-cols-[240px_minmax(0,1fr)]">
          <nav aria-label="On this page" className="hidden lg:block">
            <div className="sticky top-24">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">On this page</p>
              <ol className="space-y-1 border-l border-slate-200">
                {sections.map((s, i) => (
                  <li key={s.id}>
                    <a
                      href={`#${s.id}`}
                      className={`-ml-px block border-l-2 py-1 pl-4 text-sm transition-colors ${active === s.id ? 'border-sky-700 font-medium text-sky-800' : 'border-transparent text-slate-600 hover:text-slate-900'}`}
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
              <section key={s.id} id={s.id} className="scroll-mt-24 border-b border-slate-100 pb-8 mb-8 last:border-0">
                <h2 className="text-xl font-semibold text-slate-900">
                  <span className="mr-2 text-slate-400">{i + 1}.</span>{s.title}
                </h2>
                <div className="legal-body mt-3 space-y-3 text-[15px] leading-7 text-slate-700">{s.body}</div>
              </section>
            ))}

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-5">
              <p className="text-sm font-medium text-slate-900">Related policies</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {RELATED.filter(([to]) => to !== path).map(([to, label]) => (
                  <Link key={to} to={to} className="rounded-full border border-slate-300 bg-white px-3 py-1 text-sm text-slate-700 hover:border-sky-400 hover:text-sky-800">{label}</Link>
                ))}
              </div>
            </div>
          </article>
        </div>
      </div>
      <Footer />
    </div>
  );
};

export const List = ({ items }) => (
  <ul className="list-disc space-y-1.5 pl-5 marker:text-slate-400">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
);

export default LegalPage;
