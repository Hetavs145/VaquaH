import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { setAnalyticsTag } from '@/lib/analytics';

// Adds filterable, non-personal tags to analytics sessions (e.g. "signed in" vs guests, page type),
// so heatmaps can be compared between groups. No names, emails or ids are ever sent.
const pageType = (path) => {
  if (path === '/') return 'home';
  if (path.startsWith('/products/')) return 'product';
  if (path.startsWith('/services/')) return 'service';
  return path.split('/')[1] || 'home';
};

const AnalyticsTags = () => {
  const { user } = useAuth();
  const { pathname } = useLocation();
  useEffect(() => { setAnalyticsTag('signed_in', user ? 'yes' : 'no'); }, [user]);
  useEffect(() => { setAnalyticsTag('page_type', pageType(pathname)); }, [pathname]);
  return null;
};

export default AnalyticsTags;
