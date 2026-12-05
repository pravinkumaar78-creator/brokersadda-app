import type {
  AnalyticsEventName,
  DemographicAgeGroup,
  DemographicGender,
  UtmParams,
} from '../types/analytics.ts';

export type AnalyticsConsentState = 'unset' | 'accepted' | 'declined';

const CONSENT_KEY = 'ba_analytics_consent';
const VISITOR_KEY = 'ba_anon_visitor_id';
const SESSION_KEY = 'ba_anon_session_id';
const SESSION_TS_KEY = 'ba_anon_session_ts';
const UTM_SESSION_KEY = 'ba_session_utm';
const REF_SESSION_KEY = 'ba_session_ref';
const SESSION_TIMEOUT_MS = 30 * 60 * 1000;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

let initialized = false;
let ga4LoadedId: string | null = null;
let ga4PublicConfig: { ga4Enabled: boolean; ga4MeasurementId: string } | null = null;
let voluntaryLocation: { country: string; state?: string; city?: string } | null = null;
let lastPageViewSig = '';
let lastPageViewAt = 0;

const consentListeners = new Set<() => void>();

function safeStorageGet(storage: Storage, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(storage: Storage, key: string, value: string): void {
  try {
    storage.setItem(key, value);
  } catch {
    // Ignore restricted storage in private/sandboxed browsing
  }
}

function safeStorageRemove(storage: Storage, key: string): void {
  try {
    storage.removeItem(key);
  } catch {
    // Ignore
  }
}

function generateRandomId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

export function getAnalyticsConsent(): AnalyticsConsentState {
  const raw = safeStorageGet(window.localStorage, CONSENT_KEY);
  if (raw === 'accepted' || raw === 'declined') return raw;
  return 'unset';
}

export function onConsentChange(listener: () => void): () => void {
  consentListeners.add(listener);
  return () => {
    consentListeners.delete(listener);
  };
}

function notifyConsentListeners() {
  for (const fn of consentListeners) {
    try {
      fn();
    } catch {
      // Ignore listener errors
    }
  }
}

export function getAnonymousVisitorId(): string | null {
  if (getAnalyticsConsent() !== 'accepted') return null;
  let id = safeStorageGet(window.localStorage, VISITOR_KEY);
  if (!id || id.length < 8) {
    id = generateRandomId('vis');
    safeStorageSet(window.localStorage, VISITOR_KEY, id);
  }
  return id;
}

function getOrCreateSessionId(): string | null {
  if (getAnalyticsConsent() !== 'accepted') return null;
  const now = Date.now();
  const existing = safeStorageGet(window.sessionStorage, SESSION_KEY);
  const lastTsRaw = safeStorageGet(window.sessionStorage, SESSION_TS_KEY);
  const lastTs = lastTsRaw ? Number(lastTsRaw) : 0;

  if (existing && existing.length >= 8 && lastTs > 0 && now - lastTs < SESSION_TIMEOUT_MS) {
    safeStorageSet(window.sessionStorage, SESSION_TS_KEY, String(now));
    return existing;
  }

  const nextId = generateRandomId('ses');
  safeStorageSet(window.sessionStorage, SESSION_KEY, nextId);
  safeStorageSet(window.sessionStorage, SESSION_TS_KEY, String(now));
  return nextId;
}

function captureAttributionOnLoad() {
  try {
    const params = new URLSearchParams(window.location.search);
    const utm: UtmParams = {};
    const keys: (keyof UtmParams)[] = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
    let hasUtm = false;
    for (const k of keys) {
      const val = params.get(k)?.trim();
      if (val) {
        utm[k] = val.slice(0, 120);
        hasUtm = true;
      }
    }
    if (hasUtm) {
      safeStorageSet(window.sessionStorage, UTM_SESSION_KEY, JSON.stringify(utm));
    }
    const existingRef = safeStorageGet(window.sessionStorage, REF_SESSION_KEY);
    if (!existingRef && document.referrer) {
      safeStorageSet(window.sessionStorage, REF_SESSION_KEY, document.referrer.slice(0, 400));
    }
  } catch {
    // Ignore URL parsing errors
  }
}

function getSessionUtm(): UtmParams {
  const raw = safeStorageGet(window.sessionStorage, UTM_SESSION_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as UtmParams;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function getSessionReferrer(): string {
  return safeStorageGet(window.sessionStorage, REF_SESSION_KEY) || document.referrer || '';
}

function getScreenResolution(): string {
  try {
    if (typeof window !== 'undefined' && window.screen) {
      return `${window.screen.width}x${window.screen.height}`;
    }
  } catch {
    // Ignore
  }
  return 'Unknown';
}

function loadGa4ScriptIfEligible() {
  if (getAnalyticsConsent() !== 'accepted') return;
  if (!ga4PublicConfig?.ga4Enabled || !ga4PublicConfig.ga4MeasurementId) return;
  const id = ga4PublicConfig.ga4MeasurementId.trim().toUpperCase();
  if (!/^G-[A-Z0-9]{6,16}$/.test(id)) return;
  if (ga4LoadedId === id) return;

  ga4LoadedId = id;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer?.push(args);
  };
  window.gtag('js', new Date());
  // send_page_view: false prevents double-counting alongside manual SPA page views
  window.gtag('config', id, {
    send_page_view: false,
    anonymize_ip: true,
  });

  const scriptId = `ba-ga4-script-${id}`;
  if (!document.getElementById(scriptId)) {
    const script = document.createElement('script');
    script.id = scriptId;
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
    document.head.appendChild(script);
  }
}

async function fetchPublicAnalyticsConfig() {
  try {
    const res = await fetch('/api/analytics/public-config', {
      headers: { 'X-Requested-With': 'BrokersAddaSPA' },
    });
    if (!res.ok) return;
    const cfg = (await res.json()) as { ga4Enabled: boolean; ga4MeasurementId: string };
    ga4PublicConfig = cfg;
    loadGa4ScriptIfEligible();
  } catch {
    // Silent non-blocking fallback
  }
}

export function initAnalytics(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  captureAttributionOnLoad();
  void fetchPublicAnalyticsConfig();
}

export function setAnalyticsConsent(choice: 'accepted' | 'declined'): void {
  safeStorageSet(window.localStorage, CONSENT_KEY, choice);
  if (choice === 'declined') {
    safeStorageRemove(window.localStorage, VISITOR_KEY);
    safeStorageRemove(window.sessionStorage, SESSION_KEY);
    safeStorageRemove(window.sessionStorage, SESSION_TS_KEY);
  } else {
    getAnonymousVisitorId();
    getOrCreateSessionId();
    loadGa4ScriptIfEligible();
  }
  notifyConsentListeners();
}

export function setVoluntaryLocation(city?: string, state?: string): void {
  if (!city && !state) return;
  voluntaryLocation = {
    country: 'India',
    ...(state ? { state: state.trim().slice(0, 80) } : {}),
    ...(city ? { city: city.trim().slice(0, 80) } : {}),
  };
}

interface OutgoingEventPayload {
  eventId: string;
  visitorId: string;
  sessionId: string;
  eventName: AnalyticsEventName;
  timestamp: string;
  pageUrl: string;
  pageTitle?: string;
  listingId?: string;
  imageUrl?: string;
  durationSeconds?: number;
  referrer?: string;
  utm?: UtmParams;
  screenResolution?: string;
  voluntaryLocation?: { country: string; state?: string; city?: string };
  metadata?: Record<string, string | number>;
}

function sendEvents(events: OutgoingEventPayload[], useBeacon = false): void {
  if (events.length === 0 || getAnalyticsConsent() !== 'accepted') return;
  const body = JSON.stringify({
    consent: true,
    events,
  });

  if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    try {
      const blob = new Blob([body], { type: 'text/plain;charset=UTF-8' });
      const queued = navigator.sendBeacon('/api/analytics/collect', blob);
      if (queued) return;
    } catch {
      // Fallback to keepalive fetch below
    }
  }

  void fetch('/api/analytics/collect', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'BrokersAddaSPA',
    },
    body,
    keepalive: useBeacon,
  }).catch(() => {
    // Non-blocking analytics delivery
  });
}

function currentRelativeUrl(): string {
  try {
    if (window.location.hash.startsWith('#/')) {
      return window.location.hash.slice(1);
    }
    return `${window.location.pathname || '/'}`;
  } catch {
    return '/';
  }
}

export function trackEvent(
  eventName: AnalyticsEventName,
  opts: {
    pageUrl?: string;
    pageTitle?: string;
    listingId?: string;
    imageUrl?: string;
    durationSeconds?: number;
    metadata?: Record<string, string | number>;
    useBeacon?: boolean;
  } = {}
): void {
  if (typeof window === 'undefined' || getAnalyticsConsent() !== 'accepted') return;
  const visitorId = getAnonymousVisitorId();
  const sessionId = getOrCreateSessionId();
  if (!visitorId || !sessionId) return;

  const pageUrl = opts.pageUrl || currentRelativeUrl();
  // Never track internal admin panel views as public website traffic
  if (pageUrl.startsWith('/admin')) return;

  const event: OutgoingEventPayload = {
    eventId: generateRandomId('evt'),
    visitorId,
    sessionId,
    eventName,
    timestamp: new Date().toISOString(),
    pageUrl,
    pageTitle: opts.pageTitle || document.title || undefined,
    listingId: opts.listingId,
    imageUrl: opts.imageUrl,
    durationSeconds: opts.durationSeconds,
    referrer: getSessionReferrer() || undefined,
    utm: getSessionUtm(),
    screenResolution: getScreenResolution(),
    voluntaryLocation: voluntaryLocation || undefined,
    metadata: opts.metadata,
  };

  sendEvents([event], Boolean(opts.useBeacon));

  // Forward safely to GA4 if configured & loaded
  if (ga4LoadedId && typeof window.gtag === 'function' && eventName !== 'heartbeat') {
    try {
      if (eventName === 'page_view') {
        window.gtag('event', 'page_view', {
          page_path: pageUrl,
          page_title: event.pageTitle,
        });
      } else {
        window.gtag('event', eventName, {
          page_path: pageUrl,
          ...(opts.listingId ? { listing_id: opts.listingId } : {}),
        });
      }
    } catch {
      // Ignore GA4 forwarding error
    }
  }
}

export function trackPageView(pageUrl: string, pageTitle?: string, listingId?: string): void {
  if (typeof window === 'undefined' || getAnalyticsConsent() !== 'accepted') return;
  if (pageUrl.startsWith('/admin')) return;
  const now = Date.now();
  const sig = `${pageUrl}|${listingId || ''}`;
  if (sig === lastPageViewSig && now - lastPageViewAt < 1500) {
    return;
  }
  lastPageViewSig = sig;
  lastPageViewAt = now;
  trackEvent('page_view', { pageUrl, pageTitle, listingId });
}

export function startAnalyticsHeartbeat(
  getContext: () => { pageUrl: string; pageTitle?: string; listingId?: string; skip?: boolean }
): () => void {
  if (typeof window === 'undefined') return () => {};
  let lastTickMs = Date.now();

  const flushDuration = (useBeacon: boolean) => {
    const now = Date.now();
    const elapsedSec = Math.round((now - lastTickMs) / 1000);
    lastTickMs = now;
    if (elapsedSec < 3 || getAnalyticsConsent() !== 'accepted') return;
    const ctx = getContext();
    if (ctx.skip || ctx.pageUrl.startsWith('/admin')) return;
    trackEvent('heartbeat', {
      pageUrl: ctx.pageUrl,
      pageTitle: ctx.pageTitle,
      listingId: ctx.listingId,
      durationSeconds: Math.min(120, elapsedSec),
      useBeacon,
    });
  };

  const intervalId = window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      flushDuration(false);
    } else {
      lastTickMs = Date.now();
    }
  }, 25_000);

  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      flushDuration(true);
    } else {
      lastTickMs = Date.now();
    }
  };

  const onPageHide = () => {
    flushDuration(true);
  };

  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', onPageHide);

  return () => {
    window.clearInterval(intervalId);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', onPageHide);
  };
}

export async function submitVoluntaryDemographics(params: {
  gender: DemographicGender;
  ageGroup: DemographicAgeGroup;
  consentGranted: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  const visitorId = getAnonymousVisitorId();
  if (!visitorId) {
    return { ok: false, error: 'Please enable analytics consent first to save optional preferences.' };
  }
  try {
    const res = await fetch('/api/analytics/demographics', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'BrokersAddaSPA',
      },
      body: JSON.stringify({
        visitorId,
        gender: params.gender,
        ageGroup: params.ageGroup,
        consentGranted: params.consentGranted,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok) {
      return { ok: false, error: data.error || 'Could not update demographic preferences.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error while saving preferences.' };
  }
}
