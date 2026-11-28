import React from 'react';

/** Calm Home page header: left-aligned serif title on warm paper, optional intro line and actions. */
const PageHeader = ({ title, eyebrow, children, actions }) => (
  <header className="border-b border-line bg-paper">
    <div className="container-custom py-14 sm:py-20">
      {eyebrow && <p className="mb-3 text-[13px] uppercase tracking-[0.12em] text-mute">{eyebrow}</p>}
      <h1 className="max-w-4xl text-[40px] leading-[1.05] text-ink sm:text-[56px]">{title}</h1>
      {children && <p className="mt-5 max-w-2xl text-lg leading-relaxed text-mute">{children}</p>}
      {actions && <div className="mt-8 flex flex-wrap gap-3">{actions}</div>}
    </div>
  </header>
);

export default PageHeader;
