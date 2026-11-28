// Home page sections for the "Calm Home" design: one full-bleed photo, editorial serif titles,
// lists and hairlines instead of icon cards, ink pill buttons. Facts here must stay true:
// prices come from Firestore; the visiting charge, warranty and hours match the policy pages.
import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { marketingService } from '@/services/marketingService';
import { productService } from '@/services/firestoreService';
import { imageUploadService } from '@/services/imageUploadService';
import { useAuth } from '@/context/AuthContext';
import BookingDialog from '@/components/BookingDialog';
import ProductCard from '@/components/ProductCard';
import { toast } from '@/hooks/use-toast';

const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const pill = 'inline-flex h-[52px] items-center rounded-full px-7 text-base font-medium transition-colors';

export const CalmHero = () => (
  <section className="relative isolate h-[min(680px,82vh)] min-h-[520px] overflow-hidden">
    <picture>
      <source media="(max-width: 960px)" srcSet="/images/home/living-sunlit-960.webp" />
      <img
        src="/images/home/living-sunlit-1600.webp"
        alt="A bright living room in the afternoon"
        className="absolute inset-0 -z-10 h-full w-full object-cover"
        fetchpriority="high"
      />
    </picture>
    <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#0A1014]/80 via-[#0A1014]/45 to-[#0A1014]/5" />
    <div className="absolute inset-x-0 bottom-0 -z-10 h-2/3 bg-gradient-to-t from-[#0A1014]/60 to-transparent" />
    <div className="container-custom flex h-full flex-col justify-end pb-14 text-white sm:pb-[72px]">
      <h1 className="max-w-[760px] text-[36px] leading-[1.06] sm:text-6xl lg:text-[68px]">Cool, quiet rooms. Installed and looked after in Vadodara.</h1>
      <p className="mt-5 max-w-[560px] text-lg leading-relaxed text-white/85">
        Buy the right AC, have it fitted properly, and book servicing in two minutes. You see the price before you book.
      </p>
      <div className="mt-8 flex flex-wrap gap-3.5">
        <Link to="/services" className={`${pill} bg-white text-ink hover:bg-white/90`}>Book a technician</Link>
        <Link to="/products" className={`${pill} border border-white/70 text-white hover:bg-white/10`}>Shop air conditioners</Link>
      </div>
    </div>
  </section>
);

export const HomeFacts = () => (
  <section className="container-custom py-20 sm:py-24">
    <p className="max-w-[900px] font-serif text-[28px] leading-snug tracking-tight text-ink sm:text-[38px]">
      One local team for the whole life of your AC, from choosing the unit to the yearly service. Prices are shown before you book.
    </p>
    <div className="mt-14 grid gap-10 sm:grid-cols-3">
      {[
        ['₹100', 'Visiting charge to confirm a booking, paid online. Everything else is quoted before work starts.'],
        ['30 days', 'Warranty on our repair and installation work. If the issue comes back, we fix it for free.'],
        ['Mon–Sat', '10 AM to 7 PM. Pick an hourly slot that suits you when you book.'],
      ].map(([big, text]) => (
        <div key={big} className="border-t border-ink pt-5">
          <p className="font-serif text-[40px] leading-none text-ink">{big}</p>
          <p className="mt-3 text-[15px] leading-relaxed text-mute">{text}</p>
        </div>
      ))}
    </div>
  </section>
);

export const HomeServices = () => {
  const [services, setServices] = useState(null);
  const [selected, setSelected] = useState(null);
  const { user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    let live = true;
    marketingService.getServices()
      .then((items) => live && setServices([...items].sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0))))
      .catch(() => live && setServices([]));
    return () => { live = false; };
  }, []);

  const book = (service) => {
    if (!user) {
      toast({ title: 'Please sign in', description: 'Sign in to book a technician.' });
      navigate('/login', { state: { from: '/' } });
      return;
    }
    setSelected(service);
  };

  return (
    <section className="bg-white">
      <div className="container-custom py-20 sm:py-24">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <h2 className="text-4xl text-ink sm:text-5xl">Services and prices</h2>
          <Link to="/services" className="text-[15px] text-ink underline underline-offset-4 hover:text-cool">All services</Link>
        </div>
        <div className="mt-9 border-t border-line">
          {services === null && [0, 1, 2].map((i) => <div key={i} className="h-[92px] animate-pulse border-b border-line bg-paper/40" />)}
          {services?.length === 0 && <p className="py-8 text-mute">Services will appear here shortly.</p>}
          {services?.map((s) => (
            <div key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 gap-y-1 border-b border-line py-6 sm:grid-cols-[minmax(0,1fr)_160px_110px]">
              <div className="min-w-0">
                <Link to={`/services/${s.id}`} className="text-xl font-medium text-ink hover:text-cool">{s.name}</Link>
                {s.description && <p className="mt-1 line-clamp-1 text-sm text-mute">{s.description}</p>}
              </div>
              <p className="font-serif text-[26px] text-ink">{rupees(s.price)}</p>
              <button type="button" onClick={() => book(s)} className="col-span-2 justify-self-start text-[15px] font-medium text-ink underline underline-offset-4 hover:text-cool sm:col-span-1 sm:justify-self-end">
                Book
              </button>
            </div>
          ))}
        </div>
        <p className="mt-5 text-sm text-mute">Visiting charge from ₹100, paid online when you book. The service price is paid after the job.</p>
      </div>
      <BookingDialog service={selected} open={!!selected} onOpenChange={(o) => !o && setSelected(null)} />
    </section>
  );
};

export const HomeProducts = () => {
  const [items, setItems] = useState(null);
  useEffect(() => {
    (async () => {
      try {
        let list = await productService.getFeaturedProducts();
        if (!list?.length) list = await productService.getAllProducts();
        setItems((list || []).slice(0, 3).map((p) => {
          const local = imageUploadService.getAllImagesFromLocal(p.id || p._id);
          return { ...p, image: local[0] || p.image || p.imageUrl, images: local.length ? local : (p.images || [p.image || p.imageUrl]).filter(Boolean) };
        }));
      } catch { setItems([]); }
    })();
  }, []);

  return (
    <section className="container-custom grid items-center gap-12 py-20 sm:py-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-16">
      <div className="flex flex-col gap-5">
        <p className="text-[13px] uppercase tracking-[0.12em] text-mute">Air conditioners</p>
        <h2 className="text-4xl leading-tight text-ink sm:text-[44px]">Split ACs we install and service ourselves.</h2>
        <p className="text-[17px] leading-relaxed text-mute">Buy the unit, book the installation in the same checkout, and call the same team when it needs a service.</p>
        <Link to="/products" className={`${pill} mt-2 self-start bg-ink text-white hover:bg-ink/85`}>Shop air conditioners</Link>
      </div>
      {items === null ? (
        <div className="h-[380px] animate-pulse rounded-2xl bg-white" />
      ) : items.length ? (
        <div className={`grid gap-5 ${items.length > 1 ? 'sm:grid-cols-2' : ''}`}>
          {items.map((p) => <ProductCard key={p.id || p._id} {...p} />)}
        </div>
      ) : (
        <picture>
          <img src="/images/home/living-calm-960.webp" alt="A calm living room with large windows" className="h-[420px] w-full rounded-sm object-cover" loading="lazy" />
        </picture>
      )}
    </section>
  );
};

export const HomeAssistant = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const open = () => {
    if (!user) { navigate('/login', { state: { from: '/' } }); return; }
    window.dispatchEvent(new Event('vaquah:open-chat'));
  };
  return (
    <section className="bg-[#E9EEEE]">
      <div className="container-custom grid items-center gap-12 py-20 sm:py-24 lg:grid-cols-2 lg:gap-16">
        <div className="flex flex-col gap-5">
          <img src="/brand/vane-light.svg" alt="" className="h-14 w-14" />
          <h2 className="text-4xl leading-tight text-ink sm:text-[44px]">Ask us anything, in words or out loud.</h2>
          <p className="text-[17px] leading-relaxed text-mute">The assistant answers from our current prices and policies, shows where each answer came from, and can fill in a booking with you one question at a time.</p>
          <button type="button" onClick={open} className={`${pill} mt-2 self-start bg-ink text-white hover:bg-ink/85`}>
            {user ? 'Open the assistant' : 'Sign in to ask'}
          </button>
        </div>
        <div className="flex flex-col gap-4 rounded-sm bg-white p-6 text-base sm:p-7" aria-label="Example conversation">
          <p className="max-w-[80%] self-end rounded-2xl bg-ink px-4 py-3 text-white">My AC isn't cooling. What will a gas refill cost?</p>
          <div className="flex items-start gap-3">
            <img src="/brand/vane-light.svg" alt="" className="h-9 w-9 flex-none" />
            <div className="rounded-2xl bg-cool-tint px-4 py-3.5 leading-relaxed text-ink">
              AC Gas Refilling is ₹2,500. You pay a ₹100 visiting charge online to book. Shall I find you a slot?
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
