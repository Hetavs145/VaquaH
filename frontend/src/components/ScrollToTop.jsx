import { useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';

// Every page opens at the top: on links, the voice assistant, Air Click, back/forward and
// reload. Links to an anchor on a page (#section) scroll to that section instead.
if (typeof window !== 'undefined' && 'scrollRestoration' in window.history) {
  window.history.scrollRestoration = 'manual'; // stop the browser restoring an old position
}

const toTop = () => {
  // 'instant' beats the smooth scrolling set on <html> in index.css
  window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
};

const ScrollToTop = () => {
  const { pathname, search, hash } = useLocation();

  useLayoutEffect(() => {
    if (hash) {
      const el = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (el) { el.scrollIntoView({ block: 'start' }); return undefined; }
    }
    toTop();
    // Once more after the new page has painted, in case its content shifted the page.
    const raf = requestAnimationFrame(toTop);
    return () => cancelAnimationFrame(raf);
  }, [pathname, search, hash]);

  return null;
};

export default ScrollToTop;
