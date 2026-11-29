import React, { useEffect, useState } from 'react';
import { Link, useNavigate, NavLink, useLocation } from 'react-router-dom';
import { ShoppingCart, Menu, X, LogOut, LayoutDashboard, Package, Wrench, Tag, Percent, BarChart, Mic, MicOff, Hand, BookOpen, Search, Boxes } from 'lucide-react';
import { useAuth } from '@/context/AuthContext.jsx';
import { useCart } from '@/context/CartContext';
import { useAssistant } from '@/context/AssistantContext';
import SearchBar from './SearchBar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

const LINKS = [
  { to: '/products', label: 'Air conditioners' },
  { to: '/services', label: 'Services' },
  { to: '/contracts', label: 'Maintenance plans' },
  { to: '/contact', label: 'Contact' },
];

const ADMIN = [
  { to: '/admin', label: 'Overview', icon: BarChart },
  { to: '/admin/orders', label: 'Orders', icon: Package },
  { to: '/admin/services', label: 'Services', icon: Wrench },
  { to: '/admin/products', label: 'Products', icon: Tag },
  { to: '/admin/stock', label: 'Stock', icon: Boxes },
  { to: '/admin/service-rates', label: 'Service rates', icon: Percent },
  { to: '/admin/offers', label: 'Offers', icon: Percent },
];

const iconBtn = 'grid h-10 w-10 place-items-center rounded-full text-ink transition-colors hover:bg-ink/5';
const menuItem = 'cursor-pointer rounded-lg px-3 py-2.5 text-[15px] text-ink focus:bg-ink/5 focus:text-ink';

const Navbar = () => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const { user, logout } = useAuth();
  const { state: cartState } = useCart();
  const { openAssistant, isGestureModeEnabled, toggleGestureMode, isListening, wakeWordEnabled, setWakeWordEnabled } = useAssistant();
  const navigate = useNavigate();
  const location = useLocation();
  const cartCount = cartState.cartItems.length;

  useEffect(() => { setIsMenuOpen(false); setSearchOpen(false); }, [location.pathname]);

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const linkCls = ({ isActive }) =>
    `text-[15px] transition-colors ${isActive ? 'text-ink underline decoration-cool decoration-2 underline-offset-[10px]' : 'text-ink/75 hover:text-ink'}`;

  return (
    <header className="sticky top-0 z-50">
      <div className="bg-ink px-4 py-2.5 text-center text-[13px] text-paper-2">
        Serving homes across Vadodara · Book a technician online from ₹100
      </div>
      <nav className="border-b border-line bg-paper/95 backdrop-blur supports-[backdrop-filter]:bg-paper/85" aria-label="Main">
        <div className="container-custom flex h-[72px] items-center gap-6">
          <Link to="/" className="flex shrink-0 items-center" aria-label="VaquaH home">
            <img src="/brand/vaquah-lockup-light.svg" alt="VaquaH" className="h-8 w-auto" />
          </Link>

          <div className="hidden flex-1 items-center justify-center gap-8 lg:flex">
            {LINKS.map((l) => <NavLink key={l.to} to={l.to} className={linkCls}>{l.label}</NavLink>)}
          </div>

          <div className="ml-auto flex items-center gap-1 lg:ml-0">
            <button type="button" onClick={() => setSearchOpen((v) => !v)} className={iconBtn} aria-label="Search" aria-expanded={searchOpen}>
              <Search size={19} />
            </button>

            {user && (
              <>
                <button
                  type="button"
                  onClick={openAssistant}
                  className={`${iconBtn} hidden sm:grid ${isListening ? 'bg-cool-tint text-cool' : ''}`}
                  title="Voice Assistant"
                  aria-label="Voice Assistant"
                >
                  <Mic size={19} />
                </button>
                <button
                  type="button"
                  onClick={toggleGestureMode}
                  className={`${iconBtn} hidden sm:grid ${isGestureModeEnabled ? 'bg-cool-tint text-cool' : ''}`}
                  title={isGestureModeEnabled ? 'Turn off Air Click' : 'Air Click'}
                  aria-label="Air Click"
                  aria-pressed={isGestureModeEnabled}
                >
                  <Hand size={19} />
                </button>
                <Link to="/cart" className={`${iconBtn} relative`} aria-label={`Cart, ${cartCount} items`}>
                  <ShoppingCart size={19} />
                  {cartCount > 0 && (
                    <span className="absolute right-0.5 top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-cool px-1 text-[11px] font-semibold text-white">{cartCount}</span>
                  )}
                </Link>
              </>
            )}

            {user ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" className="ml-1 rounded-full outline-none ring-cool focus-visible:ring-2" aria-label="Account menu">
                    <Avatar className="h-9 w-9">
                      <AvatarImage src={user.photoURL} alt={user.name} referrerPolicy="no-referrer" />
                      <AvatarFallback className="bg-ink text-sm text-paper">{user.name.charAt(0).toUpperCase()}</AvatarFallback>
                    </Avatar>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64 rounded-xl border-line bg-white p-2 shadow-xl">
                  <div className="mb-2 border-b border-line px-3 py-2">
                    <p className="font-medium text-ink">{user.name}</p>
                    <p className="truncate text-xs text-mute">{user.email}</p>
                  </div>
                  <DropdownMenuItem onClick={() => navigate('/dashboard')} className={menuItem}>
                    <LayoutDashboard className="mr-2.5 h-4 w-4" /> Dashboard
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate('/guide')} className={menuItem}>
                    <BookOpen className="mr-2.5 h-4 w-4" /> Voice & Air Click guide
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={(e) => { e.preventDefault(); setWakeWordEnabled(!wakeWordEnabled); }}
                    className={menuItem}
                    role="menuitemcheckbox"
                    aria-checked={wakeWordEnabled}
                  >
                    {wakeWordEnabled ? <Mic className="mr-2.5 h-4 w-4" /> : <MicOff className="mr-2.5 h-4 w-4" />}
                    Listen for "Hey VaquaH"
                    <span className={`ml-auto text-xs font-medium ${wakeWordEnabled ? 'text-cool' : 'text-mute'}`}>{wakeWordEnabled ? 'On' : 'Off'}</span>
                  </DropdownMenuItem>
                  {user.isAdmin && (
                    <>
                      <p className="mb-1 mt-2 px-3 text-xs font-medium uppercase tracking-wider text-mute">Admin</p>
                      {ADMIN.map(({ to, label, icon: Icon }) => (
                        <DropdownMenuItem key={to} onClick={() => navigate(to)} className={menuItem}>
                          <Icon className="mr-2.5 h-4 w-4" /> {label}
                        </DropdownMenuItem>
                      ))}
                    </>
                  )}
                  <DropdownMenuSeparator className="my-2 bg-line" />
                  <DropdownMenuItem onClick={handleLogout} className="cursor-pointer rounded-lg px-3 py-2.5 text-[15px] text-red-700 focus:bg-red-50 focus:text-red-700">
                    <LogOut className="mr-2.5 h-4 w-4" /> Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <Link to="/login" className="ml-2 hidden text-[15px] text-ink/75 hover:text-ink sm:block">Sign in</Link>
            )}

            <Link to="/services" className="ml-3 hidden h-11 items-center rounded-full bg-ink px-5 text-[15px] font-medium text-white transition-colors hover:bg-ink/85 md:flex">
              Book a visit
            </Link>

            <button type="button" onClick={() => setIsMenuOpen((v) => !v)} className={`${iconBtn} lg:hidden`} aria-label={isMenuOpen ? 'Close menu' : 'Open menu'} aria-expanded={isMenuOpen}>
              {isMenuOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </div>

        {searchOpen && (
          <div className="border-t border-line bg-paper">
            <div className="container-custom py-3">
              <SearchBar className="mx-auto w-full max-w-2xl" />
            </div>
          </div>
        )}

        {isMenuOpen && (
          <div className="border-t border-line bg-paper lg:hidden">
            <div className="container-custom flex flex-col py-2">
              {LINKS.map((l) => (
                <NavLink key={l.to} to={l.to} className={({ isActive }) => `border-b border-line py-3.5 text-base ${isActive ? 'text-ink font-medium' : 'text-ink/80'}`}>{l.label}</NavLink>
              ))}
              <NavLink to="/guide" className="border-b border-line py-3.5 text-base text-ink/80">Voice & Air Click guide</NavLink>
              {user && (
                <>
                  <button type="button" onClick={openAssistant} className="flex items-center gap-2 border-b border-line py-3.5 text-left text-base text-ink/80">
                    <Mic size={18} /> Voice Assistant
                  </button>
                  <button type="button" onClick={toggleGestureMode} className="flex items-center gap-2 border-b border-line py-3.5 text-left text-base text-ink/80">
                    <Hand size={18} /> {isGestureModeEnabled ? 'Turn off Air Click' : 'Air Click'}
                  </button>
                  <NavLink to="/dashboard" className="border-b border-line py-3.5 text-base text-ink/80">Dashboard</NavLink>
                  {user.isAdmin && ADMIN.map(({ to, label }) => (
                    <NavLink key={to} to={to} className="border-b border-line py-3 pl-3 text-[15px] text-ink/70">Admin · {label}</NavLink>
                  ))}
                  <button type="button" onClick={handleLogout} className="py-3.5 text-left text-base text-red-700">Sign out</button>
                </>
              )}
              {!user && <NavLink to="/login" className="py-3.5 text-base text-ink/80">Sign in</NavLink>}
              <Link to="/services" className="my-3 flex h-12 items-center justify-center rounded-full bg-ink text-base font-medium text-white">Book a visit</Link>
            </div>
          </div>
        )}
      </nav>
    </header>
  );
};

export default Navbar;
