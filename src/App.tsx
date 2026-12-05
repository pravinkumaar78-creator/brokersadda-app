/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useCallback, useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth, fetchSavedListingsForUser } from './lib/firebase.ts';
import { apiRequest, setAuthToken } from './lib/api.ts';
import { maskReraInText } from './lib/reraMask.ts';

const GOOGLE_MAPS_JS_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
import {
  AdvertisementItem,
  AmenityItem,
  BlogArticle,
  CategoryItem,
  CityItem,
  ServiceLinkItem,
  SessionUser,
  StateItem,
  SubLocationItem,
} from './types/domain.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AppRoute, Header } from './components/Header.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { CityWithCount, HomeAndCatalog, SubLocationWithCount } from './components/HomeAndCatalog.tsx';
import { PropertyDetailView } from './components/PropertyDetailView.tsx';
import { AboutAndLegalView, Footer, InsightsView } from './components/InsightsAndLegal.tsx';
import { RealtorRegistrationView } from './components/RealtorRegistrationView.tsx';
import { RealtorDashboardView } from './components/RealtorDashboardView.tsx';
import { AdminDashboardView } from './components/AdminDashboardView.tsx';
import { AnalyticsConsentBanner } from './components/AnalyticsConsentBanner.tsx';
import {
  initAnalytics,
  startAnalyticsHeartbeat,
  trackEvent,
  trackPageView,
} from './lib/analyticsTracker.ts';

interface BootstrapPayload {
  siteSettings: {
    websiteName: string;
    tagline: string;
    maintenanceMode: boolean;
    globalMetaTitle: string;
    globalMetaDescription: string;
    adsenseEnabled: boolean;
  };
  states: StateItem[];
  cities: CityWithCount[];
  subLocations: SubLocationWithCount[];
  featuredCities: CityWithCount[];
  allStates?: StateItem[];
  allCategories?: CategoryItem[];
  openRegistrationCities: CityItem[];
  openListingCities: CityItem[];
  openListingSubLocations: SubLocationItem[];
  categories: CategoryItem[];
  amenities: AmenityItem[];
  advertisements: AdvertisementItem[];
  articles: BlogArticle[];
  serviceLinks: ServiceLinkItem[];
  otpDemoMode: boolean;
}

const LEGAL_DOCS = new Set([
  'privacy',
  'terms',
  'disclaimer',
  'cookies',
  'grievance',
  'faqs',
  'guidelines',
  'contact',
]);

function slugifyPathPart(input: string): string {
  return String(input || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseRouteFromLocation(pathname: string, pub: BootstrapPayload): AppRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/') return { page: 'home' };
  if (clean === '/explore') return { page: 'explore' };
  if (clean === '/categories') return { page: 'categories' };
  if (clean === '/cities') return { page: 'cities' };
  if (clean === '/about') return { page: 'about' };
  if (clean === '/realtor-register') return { page: 'realtor-register' };
  if (clean === '/realtor') return { page: 'realtor-dashboard' };
  if (clean === '/admin') return { page: 'admin-dashboard' };

  const segments = clean.split('/').filter(Boolean).map((s) => decodeURIComponent(s));
  if (segments[0] === 'properties' && segments.length >= 3) {
    const stateSlug = segments[1].toLowerCase();
    const citySlug = segments[2].toLowerCase();
    const subSlug = segments[3]?.toLowerCase();

    const matchedState = pub.states.find(
      (st) => (st.slug || slugifyPathPart(st.name)).toLowerCase() === stateSlug
    );
    const matchedCity = pub.cities.find(
      (c) =>
        (c.slug || slugifyPathPart(c.name)).toLowerCase() === citySlug &&
        (!matchedState || c.stateId === matchedState.id)
    );
    if (matchedCity) {
      if (subSlug) {
        const matchedSub = pub.subLocations.find(
          (sl) =>
            sl.active &&
            sl.cityId === matchedCity.id &&
            (sl.slug || slugifyPathPart(sl.name)).toLowerCase() === subSlug
        );
        if (matchedSub) {
          return {
            page: 'explore',
            stateId: matchedCity.stateId,
            cityId: matchedCity.id,
            subLocationId: matchedSub.id,
          };
        }
      }
      return {
        page: 'explore',
        stateId: matchedCity.stateId,
        cityId: matchedCity.id,
      };
    }
    return { page: 'explore' };
  }

  if (segments[0] === 'property' && segments[1]) {
    return { page: 'property', id: segments[1] };
  }
  if (segments[0] === 'insights') {
    return { page: 'insights', articleSlug: segments[1] };
  }
  if (segments.length === 1 && LEGAL_DOCS.has(segments[0])) {
    return {
      page: 'legal',
      doc: segments[0] as 'privacy' | 'terms' | 'disclaimer' | 'cookies' | 'grievance' | 'faqs' | 'guidelines' | 'contact',
    };
  }
  return { page: 'home' };
}

function buildPathForRoute(next: AppRoute, pub: BootstrapPayload | null): string {
  switch (next.page) {
    case 'home':
      return '/';
    case 'categories':
      return '/categories';
    case 'cities':
      return '/cities';
    case 'property':
      return `/property/${encodeURIComponent(next.id)}`;
    case 'insights':
      return next.articleSlug ? `/insights/${encodeURIComponent(next.articleSlug)}` : '/insights';
    case 'about':
      return '/about';
    case 'realtor-register':
      return '/realtor-register';
    case 'realtor-dashboard':
      return '/realtor';
    case 'admin-dashboard':
      return '/admin';
    case 'legal':
      return `/${next.doc}`;
    case 'explore': {
      if (pub && next.cityId && next.cityId !== 'all') {
        const city = pub.cities.find((c) => c.id === next.cityId);
        if (city) {
          const state = pub.states.find((s) => s.id === city.stateId);
          const stateSlug = state?.slug || slugifyPathPart(city.stateName);
          const citySlug = city.slug || slugifyPathPart(city.name);
          if (next.subLocationId && next.subLocationId !== 'all') {
            const sub = pub.subLocations.find(
              (sl) => sl.active && sl.id === next.subLocationId && sl.cityId === city.id
            );
            if (sub) {
              const subSlug = sub.slug || slugifyPathPart(sub.name);
              return `/properties/${encodeURIComponent(stateSlug)}/${encodeURIComponent(citySlug)}/${encodeURIComponent(subSlug)}`;
            }
          }
          return `/properties/${encodeURIComponent(stateSlug)}/${encodeURIComponent(citySlug)}`;
        }
      }
      return '/explore';
    }
  }
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>({ page: 'home' });
  const [user, setUser] = useState<SessionUser | null>(null);
  const [adminSetupRequired, setAdminSetupRequired] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<'client' | 'realtor' | 'admin'>('client');
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [bootstrap, setBootstrap] = useState<BootstrapPayload | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  const [urlInitialized, setUrlInitialized] = useState(false);

  useEffect(() => {
    initAnalytics();
  }, []);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const isPreviewIframe = () => {
    try {
      return window.self !== window.top || window.location.hostname.endsWith('.run.app');
    } catch {
      return true;
    }
  };

  const getCurrentRoutePath = () => {
    if (isPreviewIframe() && window.location.hash.startsWith('#/')) {
      return window.location.hash.slice(1);
    }
    return window.location.pathname;
  };

  const navigate = useCallback(
    (next: AppRoute) => {
      setRoute(next);
      try {
        const nextPath = buildPathForRoute(next, bootstrap);
        if (isPreviewIframe()) {
          // Never mutate pathname/search inside AI Studio preview iframes so proxy auth stays intact
          const nextHash = `#${nextPath}`;
          if (window.location.hash !== nextHash) {
            window.history.pushState(null, '', `${window.location.pathname}${window.location.search}${nextHash}`);
          }
        } else if (window.location.pathname !== nextPath) {
          window.history.pushState(null, '', `${nextPath}${window.location.search}`);
        }
      } catch {
        // Ignore history restrictions inside sandboxed iframes
      }
    },
    [bootstrap]
  );

  const loadBootstrap = useCallback(async () => {
    try {
      const [pub, me] = await Promise.all([
        apiRequest<BootstrapPayload>('/api/public/bootstrap'),
        apiRequest<{ user: SessionUser | null; adminSetupRequired: boolean }>('/api/auth/me'),
      ]);
      setBootstrap(pub);
      setAdminSetupRequired(me.adminSetupRequired);
      if (me.user) setUser(me.user);
      setBootError(null);
    } catch (err) {
      setBootError(err instanceof Error ? err.message : 'Unable to connect to BrokersAdda.in server.');
    }
  }, []);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    if (!bootstrap || urlInitialized) return;
    setRoute(parseRouteFromLocation(getCurrentRoutePath(), bootstrap));
    setUrlInitialized(true);
  }, [bootstrap, urlInitialized]);

  useEffect(() => {
    if (!bootstrap) return;
    const onPopState = () => {
      setRoute(parseRouteFromLocation(getCurrentRoutePath(), bootstrap));
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onPopState);
    };
  }, [bootstrap]);

  // Sync Firebase shortlisted bookmarks & restore Admin Google session automatically on reload/restart
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) return;
      void fetchSavedListingsForUser(fbUser.uid)
        .then((ids) => setSavedIds(ids))
        .catch(() => {});
      try {
        const me = await apiRequest<{ user: SessionUser | null }>('/api/auth/me');
        if (!me.user) {
          const idToken = await fbUser.getIdToken();
          const exchanged = await apiRequest<{ token?: string; user?: SessionUser }>('/api/auth/google-session', {
            method: 'POST',
            body: { idToken },
          });
          if (exchanged?.token && exchanged?.user && typeof exchanged.user.role === 'string') {
            setAuthToken(exchanged.token);
            setUser(exchanged.user);
            void loadBootstrap();
          }
        }
      } catch {
        // Ignore silent session restore failure
      }
    });
    return () => unsub();
  }, [loadBootstrap]);

  // Sync browser tab title, meta description, and canonical URL with BrokersAdda.in across routes & location hierarchy
  useEffect(() => {
    const brandName = 'BrokersAdda.in';
    const canonicalBase = 'https://brokersadda.in';
    let pageTitle = `${brandName} — Discover Properties. Connect with Realtors.`;
    let pageDescription =
      bootstrap?.siteSettings?.globalMetaDescription?.replace(/AgentsAdda/gi, brandName) ||
      'BrokersAdda.in is India’s editorial, brand-neutral property discovery platform connecting serious homebuyers with verified local realtors across India.';
    let canonicalPath = '/';

    switch (route.page) {
      case 'explore': {
        const matchedCity =
          route.cityId && route.cityId !== 'all'
            ? bootstrap?.cities.find((c) => c.id === route.cityId)
            : undefined;
        const matchedSub =
          route.subLocationId && route.subLocationId !== 'all'
            ? bootstrap?.subLocations.find((s) => s.active && s.id === route.subLocationId)
            : undefined;

        if (matchedSub && matchedCity) {
          const state = bootstrap?.states.find((st) => st.id === matchedCity.stateId);
          const stateSlug = state?.slug || slugifyPathPart(matchedCity.stateName);
          const citySlug = matchedCity.slug || slugifyPathPart(matchedCity.name);
          const subSlug = matchedSub.slug || slugifyPathPart(matchedSub.name);
          pageTitle =
            matchedSub.seoTitle?.trim() ||
            `Properties in ${matchedSub.name}, ${matchedCity.name} | ${brandName}`;
          pageDescription =
            matchedSub.seoDescription?.trim() ||
            `Explore verified brand-neutral properties in ${matchedSub.name}, ${matchedCity.name}, ${matchedCity.stateName} on ${brandName}.`;
          canonicalPath = `/properties/${encodeURIComponent(stateSlug)}/${encodeURIComponent(citySlug)}/${encodeURIComponent(subSlug)}`;
        } else if (matchedCity) {
          const state = bootstrap?.states.find((st) => st.id === matchedCity.stateId);
          const stateSlug = state?.slug || slugifyPathPart(matchedCity.stateName);
          const citySlug = matchedCity.slug || slugifyPathPart(matchedCity.name);
          pageTitle =
            matchedCity.seoTitle?.trim() ||
            `Properties in ${matchedCity.name}, ${matchedCity.stateName} | ${brandName}`;
          pageDescription =
            matchedCity.seoDescription?.trim() ||
            `Discover verified properties across ${matchedCity.name}, ${matchedCity.stateName} on ${brandName}.`;
          canonicalPath = `/properties/${encodeURIComponent(stateSlug)}/${encodeURIComponent(citySlug)}`;
        } else {
          pageTitle = `Explore Properties | ${brandName}`;
          canonicalPath = '/explore';
        }
        break;
      }
      case 'categories':
        pageTitle = `Property Categories | ${brandName}`;
        canonicalPath = '/categories';
        break;
      case 'cities':
        pageTitle = `Cities & Localities Across India | ${brandName}`;
        canonicalPath = '/cities';
        break;
      case 'property':
        pageTitle = `Property Details | ${brandName}`;
        canonicalPath = `/property/${encodeURIComponent(route.id)}`;
        break;
      case 'insights':
        pageTitle = `Property Insights & Guides | ${brandName}`;
        canonicalPath = route.articleSlug ? `/insights/${encodeURIComponent(route.articleSlug)}` : '/insights';
        break;
      case 'about':
        pageTitle = `About ${brandName}`;
        canonicalPath = '/about';
        break;
      case 'realtor-register':
        pageTitle = `Register as a Realtor | ${brandName}`;
        canonicalPath = '/realtor-register';
        break;
      case 'realtor-dashboard':
        pageTitle = `Realtor Portal | ${brandName}`;
        canonicalPath = '/realtor';
        break;
      case 'admin-dashboard':
        pageTitle = `Admin Console | ${brandName}`;
        canonicalPath = '/admin';
        break;
      case 'legal':
        pageTitle = `Legal & Platform Desk | ${brandName}`;
        canonicalPath = `/${route.doc}`;
        break;
      default:
        pageTitle = bootstrap?.siteSettings?.globalMetaTitle?.replace(/AgentsAdda/gi, brandName) || pageTitle;
        canonicalPath = '/';
        break;
    }

    const safeTitle = maskReraInText(pageTitle);
    const safeDesc = maskReraInText(pageDescription);

    document.title = safeTitle;
    const canonicalEl = document.querySelector('link[rel="canonical"]');
    if (canonicalEl) {
      canonicalEl.setAttribute('href', `${canonicalBase}${canonicalPath}`);
    }
    const setMeta = (selector: string, content: string) => {
      const el = document.querySelector(selector);
      if (el) el.setAttribute('content', content);
    };
    setMeta('meta[property="og:url"]', `${canonicalBase}${canonicalPath}`);
    setMeta('meta[property="og:title"]', safeTitle);
    setMeta('meta[name="twitter:title"]', safeTitle);
    if (route.page !== 'property') {
      setMeta('meta[name="description"]', safeDesc);
      setMeta('meta[property="og:description"]', safeDesc);
      setMeta('meta[name="twitter:description"]', safeDesc);
    }
  }, [route, bootstrap]);

  // Track first-party page views & active dwell-time heartbeat across public routes (never admin)
  useEffect(() => {
    if (route.page === 'admin-dashboard') return;
    const currentPath = buildPathForRoute(route, bootstrap);
    const listingId = route.page === 'property' ? route.id : undefined;
    trackPageView(currentPath, document.title, listingId);
  }, [route, bootstrap]);

  useEffect(() => {
    const stop = startAnalyticsHeartbeat(() => ({
      pageUrl: buildPathForRoute(route, bootstrap),
      pageTitle: document.title,
      listingId: route.page === 'property' ? route.id : undefined,
      skip: route.page === 'admin-dashboard',
    }));
    return stop;
  }, [route, bootstrap]);

  const handleOpenAuth = (tab: 'client' | 'realtor' | 'admin' = 'client') => {
    setAuthModalTab(tab);
    setAuthModalOpen(true);
  };

  const handleAuthenticated = (nextUser: SessionUser | null | undefined) => {
    if (!nextUser || typeof nextUser !== 'object' || typeof nextUser.role !== 'string') {
      setAuthToken(null);
      setUser(null);
      return;
    }
    setUser(nextUser);
    if (nextUser.role !== 'super_admin' && nextUser.role !== 'admin') {
      trackEvent('login_success', { metadata: { role: nextUser.role } });
    }
    void loadBootstrap();
    if (nextUser.role === 'super_admin' || nextUser.role === 'admin') {
      navigate({ page: 'admin-dashboard' });
    } else if (nextUser.role === 'realtor') {
      navigate({ page: 'realtor-dashboard' });
    }
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network error
    }
    setAuthToken(null);
    setUser(null);
    setSavedIds([]);
    if (auth.currentUser) {
      await signOut(auth).catch(() => {});
    }
    if (route.page === 'admin-dashboard' || route.page === 'realtor-dashboard') {
      navigate({ page: 'home' });
    }
    void loadBootstrap();
  };

  const handleToggleSavedLocal = (listingId: string) => {
    const alreadySaved = savedIds.includes(listingId);
    trackEvent(alreadySaved ? 'favourite_remove' : 'favourite_add', {
      listingId,
      pageUrl: `/property/${encodeURIComponent(listingId)}`,
    });
    setSavedIds((prev) =>
      prev.includes(listingId) ? prev.filter((id) => id !== listingId) : [...prev, listingId]
    );
  };

  const appContent = (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-white text-[#252B33]">
        {gmpQuotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}
        <Header
          route={route}
          onNavigate={navigate}
          user={user}
          onOpenAuth={handleOpenAuth}
          onLogout={() => void handleLogout()}
        />

        <div className="flex-1">
          {bootError ? (
            <div className="max-w-lg mx-auto my-20 p-8 border border-red-200 bg-red-50 text-center space-y-4">
              <h1 className="text-lg font-semibold text-red-800">Connection Issue</h1>
              <p className="text-xs text-red-700">{bootError}</p>
              <button
                type="button"
                onClick={() => void loadBootstrap()}
                className="px-5 py-2 bg-[#263B59] text-white text-xs font-medium"
              >
                Retry
              </button>
            </div>
          ) : !bootstrap ? (
            <div className="max-w-[1280px] mx-auto px-5 md:px-8 py-16 animate-pulse space-y-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
                <div className="lg:col-span-6 space-y-4 py-8">
                  <div className="h-4 w-44 bg-[#E8EBEF]" />
                  <div className="h-12 w-full bg-[#E8EBEF]" />
                  <div className="h-20 w-4/5 bg-[#F7F8FA]" />
                </div>
                <div className="lg:col-span-6 h-[380px] bg-[#F7F8FA]" />
              </div>
            </div>
          ) : bootstrap.siteSettings.maintenanceMode && user?.role !== 'super_admin' && user?.role !== 'admin' ? (
            <div className="max-w-xl mx-auto my-24 px-6 text-center space-y-4">
              <p className="text-xs uppercase tracking-widest text-[#C8A96B] font-medium">Scheduled Maintenance</p>
              <h1 className="text-3xl font-semibold text-[#263B59]">BrokersAdda.in is briefly updating</h1>
              <p className="text-sm text-[#78818C]">We will be back online shortly. Administrators may sign in below.</p>
              <button
                type="button"
                onClick={() => handleOpenAuth('admin')}
                className="px-5 py-2.5 bg-[#263B59] text-white text-xs font-medium"
              >
                Admin Login
              </button>
            </div>
          ) : (
            <>
              {(route.page === 'home' || route.page === 'explore' || route.page === 'categories' || route.page === 'cities') && (
                <HomeAndCatalog
                  mode={route.page}
                  route={route}
                  states={bootstrap.states}
                  cities={bootstrap.cities}
                  subLocations={bootstrap.subLocations || []}
                  featuredCities={bootstrap.featuredCities}
                  categories={bootstrap.categories}
                  advertisements={bootstrap.advertisements}
                  articles={bootstrap.articles}
                  serviceLinks={bootstrap.serviceLinks}
                  adsenseEnabled={bootstrap.siteSettings.adsenseEnabled}
                  user={user}
                  onNavigate={navigate}
                  onOpenAuth={handleOpenAuth}
                />
              )}

              {route.page === 'property' && (
                <PropertyDetailView
                  listingId={route.id}
                  user={user}
                  advertisements={bootstrap.advertisements}
                  serviceLinks={bootstrap.serviceLinks}
                  adsenseEnabled={bootstrap.siteSettings.adsenseEnabled}
                  savedIds={savedIds}
                  onToggleSavedLocal={handleToggleSavedLocal}
                  onNavigate={navigate}
                  onOpenAuth={handleOpenAuth}
                />
              )}

              {route.page === 'insights' && (
                <InsightsView
                  articles={bootstrap.articles}
                  selectedSlug={route.articleSlug}
                  advertisements={bootstrap.advertisements}
                  adsenseEnabled={bootstrap.siteSettings.adsenseEnabled}
                  onNavigate={navigate}
                />
              )}

              {(route.page === 'about' || route.page === 'legal') && (
                <AboutAndLegalView
                  page={route.page}
                  legalDoc={route.page === 'legal' ? route.doc : undefined}
                  onNavigate={navigate}
                />
              )}

              {route.page === 'realtor-register' && (
                <RealtorRegistrationView
                  states={bootstrap.allStates || bootstrap.states}
                  openRegistrationCities={bootstrap.openRegistrationCities}
                  subLocations={bootstrap.openListingSubLocations || bootstrap.subLocations || []}
                  onNavigate={navigate}
                  onOpenAuth={handleOpenAuth}
                />
              )}

              {route.page === 'realtor-dashboard' && (
                <RealtorDashboardView
                  states={bootstrap.allStates || bootstrap.states}
                  openListingCities={bootstrap.openListingCities}
                  openListingSubLocations={bootstrap.openListingSubLocations || []}
                  categories={bootstrap.allCategories || bootstrap.categories}
                  amenities={bootstrap.amenities}
                  onNavigate={navigate}
                />
              )}

              {route.page === 'admin-dashboard' && (
                user && (user.role === 'super_admin' || user.role === 'admin') ? (
                  <AdminDashboardView
                    onRefreshPublic={() => void loadBootstrap()}
                    onNavigate={navigate}
                  />
                ) : (
                  <div className="max-w-lg mx-auto my-20 p-8 border border-[#E8EBEF] bg-white text-center space-y-4">
                    <h1 className="text-lg font-semibold text-[#263B59]">Administrator Access Required</h1>
                    <p className="text-xs text-[#78818C]">
                      Please sign in with an authorized Super Admin account to access the BrokersAdda.in Admin Console.
                    </p>
                    <div className="flex items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={() => handleOpenAuth('admin')}
                        className="px-5 py-2.5 bg-[#263B59] text-white text-xs font-medium"
                      >
                        Admin Login
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate({ page: 'home' })}
                        className="px-5 py-2.5 border border-[#E8EBEF] text-[#252B33] text-xs font-medium"
                      >
                        Return Home
                      </button>
                    </div>
                  </div>
                )
              )}
            </>
          )}
        </div>

        {bootstrap && route.page !== 'admin-dashboard' && route.page !== 'realtor-dashboard' && (
          <Footer
            serviceLinks={bootstrap.serviceLinks}
            advertisements={bootstrap.advertisements}
            adsenseEnabled={bootstrap.siteSettings.adsenseEnabled}
            user={user}
            onNavigate={navigate}
            onOpenAuth={handleOpenAuth}
          />
        )}

        <AuthModal
          open={authModalOpen}
          initialTab={authModalTab}
          adminSetupRequired={adminSetupRequired}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={handleAuthenticated}
          onNavigateRegisterRealtor={() => navigate({ page: 'realtor-register' })}
        />

        {route.page !== 'admin-dashboard' && (
          <AnalyticsConsentBanner
            onAccepted={() => {
              const currentPath = buildPathForRoute(route, bootstrap);
              const listingId = route.page === 'property' ? route.id : undefined;
              trackPageView(currentPath, document.title, listingId);
            }}
          />
        )}
      </div>
    </ErrorBoundary>
  );

  if (!GOOGLE_MAPS_JS_KEY) {
    return appContent;
  }

  return (
    <APIProvider
      apiKey={GOOGLE_MAPS_JS_KEY}
      libraries={['places', 'marker']}
      language="en"
      region="IN"
      onError={(err) => {
        console.error('[GoogleMaps] APIProvider load error:', err);
        window.dispatchEvent(
          new CustomEvent('gmp-maps-error', {
            detail: {
              code: 'SDK_LOAD_ERROR',
              message:
                'Maps JavaScript API failed to load. Check network access, allowed HTTP referrers, and Maps JavaScript API enablement.',
            },
          })
        );
      }}
    >
      {appContent}
    </APIProvider>
  );
}
