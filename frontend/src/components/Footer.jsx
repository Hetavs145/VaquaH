import React from 'react';
import { Link } from 'react-router-dom';
import { Instagram, Mail, Phone, MapPin } from 'lucide-react';
import ScrollToTopButton from './ScrollToTopButton';
import { openCookieSettings } from '@/lib/consent';

const COLUMNS = [
  { title: 'Shop', links: [['/products', 'Air conditioners'], ['/services', 'Services'], ['/contracts', 'Maintenance plans'], ['/dashboard', 'Track an order']] },
  { title: 'Help', links: [['/faqs', 'FAQs'], ['/warranty', 'Warranty'], ['/shipping', 'Shipping'], ['/returns', 'Returns and refunds'], ['/contact', 'Contact'], ['/guide', 'Voice & Air Click guide']] },
  { title: 'Company', links: [['/about', 'About us'], ['/privacy-policy', 'Privacy Policy'], ['/terms', 'Terms of Service'], ['/cookie-policy', 'Cookie Policy']] },
];

const Footer = () => (
  <footer className="bg-ink text-[#B9C3C8]">
    <div className="container-custom pb-10 pt-16">
      <div className="grid gap-12 lg:grid-cols-[1.6fr_repeat(3,minmax(0,1fr))]">
        <div className="flex max-w-sm flex-col gap-5">
          <img src="/brand/vaquah-lockup-dark.svg" alt="VaquaH" className="h-8 w-auto self-start" />
          <p className="text-sm leading-relaxed">AC sales, installation and service in Vadodara, Gujarat. Monday to Saturday, 10 AM to 7 PM.</p>
          <ul className="flex flex-col gap-2.5 text-sm">
            <li className="flex items-center gap-2.5"><Phone size={15} aria-hidden="true" /> <a href="tel:+919999999999" className="hover:text-white">+91 99999 99999</a></li>
            <li className="flex items-center gap-2.5"><Mail size={15} aria-hidden="true" /> <a href="mailto:contact@vaquah.in" className="hover:text-white">contact@vaquah.in</a></li>
            <li className="flex items-center gap-2.5"><MapPin size={15} aria-hidden="true" /> Vadodara, Gujarat 390023</li>
          </ul>
          <a href="https://www.instagram.com/hetav.shah145/" target="_blank" rel="noreferrer" aria-label="VaquaH on Instagram" className="grid h-10 w-10 place-items-center rounded-full border border-white/15 hover:border-white/40 hover:text-white">
            <Instagram size={17} />
          </a>
        </div>
        {COLUMNS.map((col) => (
          <nav key={col.title} aria-label={col.title} className="flex flex-col gap-3 text-sm">
            <p className="mb-1 font-medium text-white">{col.title}</p>
            {col.links.map(([to, label]) => <Link key={to} to={to} className="hover:text-white">{label}</Link>)}
          </nav>
        ))}
      </div>
      <div className="mt-14 flex flex-col gap-4 border-t border-white/10 pt-6 text-[13px] sm:flex-row sm:items-center sm:justify-between">
        <p>© 2025–2027 VaquaH. All Rights Reserved.</p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <span>We accept UPI, RuPay, Visa and Mastercard</span>
          <button type="button" onClick={openCookieSettings} className="underline-offset-4 hover:text-white hover:underline">Cookie Settings</button>
        </div>
      </div>
    </div>
    <ScrollToTopButton />
  </footer>
);

export default Footer;
