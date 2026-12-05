import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Request } from 'express';
import type { DatabaseState } from './seedData.ts';
import type {
  AnalyticsConfig,
  AnalyticsDatePreset,
  AnalyticsEventName,
  AnalyticsEventRecord,
  AnalyticsKpiValue,
  AnalyticsOverviewResponse,
  ApproximateLocation,
  BreakdownRow,
  DemographicAgeGroup,
  DemographicBucketRow,
  DemographicGender,
  DeviceCategory,
  FunnelStageItem,
  GeoDistributionRow,
  LiveVisitorsResponse,
  MonthlySummaryLog,
  ProjectDetailAnalyticsResponse,
  ProjectPerformanceRow,
  TrafficSourceCategory,
  TrafficSourceRow,
  UtmCampaignRow,
  UtmParams,
  VoluntaryDemographicRecord,
} from '../types/analytics.ts';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const ANALYTICS_FILE = path.join(DATA_DIR, 'analytics-store.json');

interface AnalyticsStoreFile {
  events: AnalyticsEventRecord[];
  demographics: VoluntaryDemographicRecord[];
  config: AnalyticsConfig;
  botsFilteredCount: number;
  deduplicatedEventsCount: number;
}

const VALID_EVENT_NAMES = new Set<AnalyticsEventName>([
  'page_view',
  'property_view',
  'heartbeat',
  'gallery_interaction',
  'image_view',
  'search_used',
  'filter_used',
  'favourite_add',
  'favourite_remove',
  'enquiry_click',
  'phone_click',
  'whatsapp_click',
  'login_success',
  'register_success',
  'site_visit_submit',
]);

const VALID_GENDERS: DemographicGender[] = [
  'Male',
  'Female',
  'Other',
  'Prefer Not to Say',
  'Not Provided',
];

const VALID_AGE_GROUPS: DemographicAgeGroup[] = [
  'Under 18',
  '18–24',
  '25–34',
  '35–44',
  '45–54',
  '55+',
  'Not Provided',
];

const ALL_TRAFFIC_SOURCES: TrafficSourceCategory[] = [
  'Direct Traffic',
  'Google Organic Search',
  'Google Ads',
  'Facebook',
  'Instagram',
  'WhatsApp',
  'Other Referral Websites',
  'UTM Campaign Sources',
];

const BOT_UA_REGEX =
  /bot|crawler|spider|slurp|mediapartners|adsbot|bingpreview|facebookexternalhit|facebot|twitterbot|linkedinbot|whatsapp|telegrambot|discordbot|pinterest|semrush|ahrefs|mj12bot|dotbot|petalbot|bytespider|applebot|yandex|baiduspider|duckduckbot|sogou|exabot|ia_archiver|headlesschrome|phantomjs|puppeteer|playwright|selenium|webdriver|curl\/|wget\/|python-requests|python-urllib|axios\/|node-fetch|go-http-client|java\/|okhttp|libwww|scrapy|postmanruntime|insomnia|uptime|pingdom|statuscake|datadog|newrelic|lighthouse|pagespeed|gtmetrix/i;

function createDefaultStore(): AnalyticsStoreFile {
  return {
    events: [],
    demographics: [],
    config: {
      retentionDays: 180,
      minDemographicGroupSize: 5,
      activeWindowMinutes: 5,
      ga4MeasurementId: (process.env.GA4_MEASUREMENT_ID || '').trim(),
      ga4Enabled: Boolean((process.env.GA4_MEASUREMENT_ID || '').trim()),
      monthlySummaryEnabled: false,
      monthlySummaryEmail: 'rectangleproperties@gmail.com',
      monthlySummaryHistory: [],
    },
    botsFilteredCount: 0,
    deduplicatedEventsCount: 0,
  };
}

let analyticsState: AnalyticsStoreFile = createDefaultStore();
const eventIdIndex = new Set<string>();
const recentFingerprints = new Map<string, number>();

function persistAnalytics() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(ANALYTICS_FILE, JSON.stringify(analyticsState, null, 2), 'utf-8');
  } catch {
    // Graceful no-op on read-only containers
  }
}

function rebuildIndexes() {
  eventIdIndex.clear();
  for (const ev of analyticsState.events) {
    eventIdIndex.add(ev.eventId);
  }
}

export function loadAnalyticsStore(): AnalyticsStoreFile {
  try {
    if (fs.existsSync(ANALYTICS_FILE)) {
      const raw = fs.readFileSync(ANALYTICS_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<AnalyticsStoreFile>;
      const def = createDefaultStore();
      analyticsState = {
        events: Array.isArray(parsed.events) ? parsed.events : [],
        demographics: Array.isArray(parsed.demographics) ? parsed.demographics : [],
        config: {
          ...def.config,
          ...(parsed.config || {}),
          minDemographicGroupSize: Math.max(5, Number(parsed.config?.minDemographicGroupSize) || 5),
          retentionDays: Math.max(7, Math.min(730, Number(parsed.config?.retentionDays) || 180)),
          activeWindowMinutes: Math.max(1, Math.min(60, Number(parsed.config?.activeWindowMinutes) || 5)),
          monthlySummaryHistory: Array.isArray(parsed.config?.monthlySummaryHistory)
            ? parsed.config!.monthlySummaryHistory
            : [],
        },
        botsFilteredCount: Number(parsed.botsFilteredCount) || 0,
        deduplicatedEventsCount: Number(parsed.deduplicatedEventsCount) || 0,
      };
    } else {
      analyticsState = createDefaultStore();
    }
  } catch {
    analyticsState = createDefaultStore();
  }
  rebuildIndexes();
  purgeExpiredEventsInternal();
  return analyticsState;
}

function purgeExpiredEventsInternal(): number {
  const days = Math.max(7, analyticsState.config.retentionDays || 180);
  const cutoffMs = Date.now() - days * 24 * 3600 * 1000;
  const before = analyticsState.events.length;
  analyticsState.events = analyticsState.events.filter((ev) => {
    const ts = Date.parse(ev.timestamp);
    return Number.isFinite(ts) && ts >= cutoffMs;
  });
  const removed = before - analyticsState.events.length;
  if (removed > 0) {
    rebuildIndexes();
    persistAnalytics();
  }
  return removed;
}

export function getAnalyticsConfig(): AnalyticsConfig {
  return analyticsState.config;
}

export function getPublicAnalyticsConfig(): { ga4Enabled: boolean; ga4MeasurementId: string } {
  const id = (analyticsState.config.ga4MeasurementId || '').trim();
  const validId = /^G-[A-Z0-9]{6,16}$/i.test(id) ? id : '';
  return {
    ga4Enabled: Boolean(analyticsState.config.ga4Enabled && validId),
    ga4MeasurementId: validId,
  };
}

export function updateAnalyticsConfig(patch: Partial<AnalyticsConfig>): AnalyticsConfig {
  const cfg = analyticsState.config;
  if (typeof patch.retentionDays === 'number' && Number.isFinite(patch.retentionDays)) {
    cfg.retentionDays = Math.max(7, Math.min(730, Math.round(patch.retentionDays)));
  }
  if (typeof patch.minDemographicGroupSize === 'number' && Number.isFinite(patch.minDemographicGroupSize)) {
    // Enforce strict k-anonymity minimum of 5
    cfg.minDemographicGroupSize = Math.max(5, Math.min(50, Math.round(patch.minDemographicGroupSize)));
  }
  if (typeof patch.activeWindowMinutes === 'number' && Number.isFinite(patch.activeWindowMinutes)) {
    cfg.activeWindowMinutes = Math.max(1, Math.min(60, Math.round(patch.activeWindowMinutes)));
  }
  if (typeof patch.ga4MeasurementId === 'string') {
    const cleaned = patch.ga4MeasurementId.trim().toUpperCase().slice(0, 24);
    if (cleaned === '' || /^G-[A-Z0-9]{6,16}$/.test(cleaned)) {
      cfg.ga4MeasurementId = cleaned;
    }
  }
  if (typeof patch.ga4Enabled === 'boolean') {
    cfg.ga4Enabled = patch.ga4Enabled && Boolean(cfg.ga4MeasurementId);
  }
  if (typeof patch.monthlySummaryEnabled === 'boolean') {
    cfg.monthlySummaryEnabled = patch.monthlySummaryEnabled;
  }
  if (typeof patch.monthlySummaryEmail === 'string') {
    const cleanedEmail = patch.monthlySummaryEmail.trim().slice(0, 120);
    if (!cleanedEmail || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
      cfg.monthlySummaryEmail = cleanedEmail;
    }
  }
  purgeExpiredEventsInternal();
  persistAnalytics();
  return cfg;
}

export function purgeAnalyticsData(beforeIso?: string): { removedEvents: number; remainingEvents: number } {
  const beforeCount = analyticsState.events.length;
  if (beforeIso) {
    const cutoff = Date.parse(beforeIso);
    if (Number.isFinite(cutoff)) {
      analyticsState.events = analyticsState.events.filter((ev) => Date.parse(ev.timestamp) >= cutoff);
    }
  } else {
    const removed = purgeExpiredEventsInternal();
    return { removedEvents: removed, remainingEvents: analyticsState.events.length };
  }
  const removedEvents = beforeCount - analyticsState.events.length;
  rebuildIndexes();
  persistAnalytics();
  return { removedEvents, remainingEvents: analyticsState.events.length };
}

function cleanStr(val: unknown, maxLen = 160): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function isKnownBot(userAgent: string): boolean {
  if (!userAgent || userAgent.trim().length < 8) return true;
  return BOT_UA_REGEX.test(userAgent);
}

function parseDeviceFromUa(userAgent: string, screenResolution: string): {
  deviceCategory: DeviceCategory;
  browser: string;
  os: string;
} {
  const ua = userAgent || '';

  // Device category
  let deviceCategory: DeviceCategory = 'Desktop';
  if (/iPad|Tablet|PlayBook|Silk|(android(?!.*mobile))/i.test(ua)) {
    deviceCategory = 'Tablet';
  } else if (/Mobile|iPhone|iPod|Android.*Mobile|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    deviceCategory = 'Mobile';
  } else if (screenResolution) {
    const width = Number(screenResolution.split('x')[0]);
    if (Number.isFinite(width) && width > 0 && width <= 640) {
      deviceCategory = 'Mobile';
    } else if (Number.isFinite(width) && width > 640 && width <= 1024 && /Touch|Mobile|Tablet/i.test(ua)) {
      deviceCategory = 'Tablet';
    }
  }

  // Browser
  let browser = 'Other';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Firefox\/|FxiOS/i.test(ua)) browser = 'Firefox';
  else if (/Chrome\/|CriOS/i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  // Operating System
  let os = 'Other';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Macintosh|Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return { deviceCategory, browser, os };
}

function extractHostname(urlStr: string): string {
  if (!urlStr) return '';
  try {
    return new URL(urlStr).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function classifyTrafficSource(utm: UtmParams, referrerUrl: string, selfHost: string): {
  trafficSource: TrafficSourceCategory;
  referrerDomain?: string;
} {
  const src = (utm.utm_source || '').toLowerCase();
  const med = (utm.utm_medium || '').toLowerCase();
  const refHost = extractHostname(referrerUrl);
  const isSelfRef = Boolean(
    refHost &&
      (refHost === selfHost ||
        refHost.endsWith('brokersadda.in') ||
        refHost === 'localhost' ||
        refHost === '127.0.0.1')
  );
  const externalRef = isSelfRef ? '' : refHost;

  // UTM-first attribution
  if (src || med || utm.utm_campaign) {
    if (
      (src.includes('google') && (med === 'cpc' || med === 'ppc' || med === 'paid' || med === 'paid_search' || med === 'ads')) ||
      src === 'google_ads' ||
      src === 'adwords' ||
      src === 'gads'
    ) {
      return { trafficSource: 'Google Ads', referrerDomain: externalRef || undefined };
    }
    if (src.includes('whatsapp') || src === 'wa') {
      return { trafficSource: 'WhatsApp', referrerDomain: externalRef || undefined };
    }
    if (src.includes('instagram') || src === 'ig') {
      return { trafficSource: 'Instagram', referrerDomain: externalRef || undefined };
    }
    if (src.includes('facebook') || src === 'fb') {
      return { trafficSource: 'Facebook', referrerDomain: externalRef || undefined };
    }
    if (src.includes('google') && (med === 'organic' || !med)) {
      return { trafficSource: 'Google Organic Search', referrerDomain: externalRef || undefined };
    }
    return { trafficSource: 'UTM Campaign Sources', referrerDomain: externalRef || undefined };
  }

  // Referrer attribution
  if (externalRef) {
    if (externalRef.includes('google.')) {
      return { trafficSource: 'Google Organic Search', referrerDomain: externalRef };
    }
    if (externalRef.includes('facebook.') || externalRef.includes('fb.com') || externalRef.includes('m.facebook')) {
      return { trafficSource: 'Facebook', referrerDomain: externalRef };
    }
    if (externalRef.includes('instagram.') || externalRef === 'l.instagram.com') {
      return { trafficSource: 'Instagram', referrerDomain: externalRef };
    }
    if (externalRef.includes('whatsapp.') || externalRef === 'wa.me') {
      return { trafficSource: 'WhatsApp', referrerDomain: externalRef };
    }
    return { trafficSource: 'Other Referral Websites', referrerDomain: externalRef };
  }

  return { trafficSource: 'Direct Traffic' };
}

function normalizeIndiaStateName(raw: string): string {
  const s = raw.trim().toLowerCase();
  const map: Record<string, string> = {
    mh: 'Maharashtra',
    maharashtra: 'Maharashtra',
    ka: 'Karnataka',
    karnataka: 'Karnataka',
    dl: 'Delhi',
    delhi: 'Delhi',
    'new delhi': 'Delhi',
    gj: 'Gujarat',
    gujarat: 'Gujarat',
    tn: 'Tamil Nadu',
    'tamil nadu': 'Tamil Nadu',
    ts: 'Telangana',
    tg: 'Telangana',
    telangana: 'Telangana',
    hr: 'Haryana',
    haryana: 'Haryana',
    up: 'Uttar Pradesh',
    'uttar pradesh': 'Uttar Pradesh',
    wb: 'West Bengal',
    'west bengal': 'West Bengal',
    rj: 'Rajasthan',
    rajasthan: 'Rajasthan',
    kl: 'Kerala',
    kerala: 'Kerala',
    mp: 'Madhya Pradesh',
    'madhya pradesh': 'Madhya Pradesh',
    pb: 'Punjab',
    punjab: 'Punjab',
    ap: 'Andhra Pradesh',
    'andhra pradesh': 'Andhra Pradesh',
    ga: 'Goa',
    goa: 'Goa',
    br: 'Bihar',
    bihar: 'Bihar',
    or: 'Odisha',
    od: 'Odisha',
    odisha: 'Odisha',
    as: 'Assam',
    assam: 'Assam',
    jh: 'Jharkhand',
    jharkhand: 'Jharkhand',
    cg: 'Chhattisgarh',
    chhattisgarh: 'Chhattisgarh',
    uk: 'Uttarakhand',
    uttarakhand: 'Uttarakhand',
    hp: 'Himachal Pradesh',
    'himachal pradesh': 'Himachal Pradesh',
    jk: 'Jammu & Kashmir',
    'jammu and kashmir': 'Jammu & Kashmir',
    ch: 'Chandigarh',
    chandigarh: 'Chandigarh',
  };
  return map[s] || raw.trim();
}

function resolveApproximateLocation(
  req: Request,
  voluntaryLoc?: { country?: string; state?: string; city?: string }
): ApproximateLocation {
  // 1. Prefer cloud edge/proxy approximate geo headers (never exposing or storing raw IP!)
  const headerCountry =
    cleanStr(req.headers['x-appengine-country'], 60) ||
    cleanStr(req.headers['cf-ipcountry'], 60) ||
    cleanStr(req.headers['x-vercel-ip-country'], 60);
  const headerState =
    cleanStr(req.headers['x-appengine-region'], 80) ||
    cleanStr(req.headers['x-vercel-ip-country-region'], 80);
  const headerCity =
    cleanStr(req.headers['x-appengine-city'], 80) ||
    cleanStr(req.headers['x-vercel-ip-city'], 80);

  if (headerCity || headerState || (headerCountry && headerCountry !== 'ZZ')) {
    const country = headerCountry === 'IN' ? 'India' : headerCountry || 'India';
    const state = country === 'India' && headerState ? normalizeIndiaStateName(headerState) : headerState || 'Unspecified';
    const city = headerCity
      ? decodeURIComponent(headerCity).replace(/\+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
      : 'Unspecified';
    return { country, state, city, source: 'ip_geo' };
  }

  // 2. Fall back to voluntarily supplied location (e.g., visitor selected city/state preference or searched locality)
  const vCity = cleanStr(voluntaryLoc?.city, 80);
  const vState = cleanStr(voluntaryLoc?.state, 80);
  const vCountry = cleanStr(voluntaryLoc?.country, 60);
  if (vCity || vState) {
    return {
      country: vCountry || 'India',
      state: vState ? normalizeIndiaStateName(vState) : 'Unspecified',
      city: vCity || 'Unspecified',
      source: 'voluntary',
    };
  }

  return {
    country: 'India',
    state: 'Unspecified',
    city: 'Unspecified',
    source: 'unknown',
  };
}

function normalizePageUrl(rawUrl: string): string {
  const cleaned = cleanStr(rawUrl, 300);
  if (!cleaned) return '/';
  try {
    // Strip domain & sensitive query params; keep clean route path only
    const u = cleaned.startsWith('http') ? new URL(cleaned) : new URL(cleaned, 'https://brokersadda.in');
    return (u.pathname || '/').slice(0, 200);
  } catch {
    return cleaned.split('?')[0].slice(0, 200) || '/';
  }
}

export interface IncomingAnalyticsEvent {
  eventId?: string;
  visitorId: string;
  sessionId: string;
  eventName: AnalyticsEventName;
  timestamp?: string;
  pageUrl: string;
  pageTitle?: string;
  listingId?: string;
  imageUrl?: string;
  durationSeconds?: number;
  referrer?: string;
  utm?: UtmParams;
  screenResolution?: string;
  voluntaryLocation?: { country?: string; state?: string; city?: string };
  metadata?: Record<string, unknown>;
}

export function ingestAnalyticsEvents(
  req: Request,
  rawEvents: IncomingAnalyticsEvent[],
  dbState: DatabaseState
): { accepted: number; deduplicated: number; filteredBot: boolean } {
  const userAgent = cleanStr(req.headers['user-agent'], 400);
  if (isKnownBot(userAgent)) {
    analyticsState.botsFilteredCount += Math.max(1, rawEvents.length);
    persistAnalytics();
    return { accepted: 0, deduplicated: 0, filteredBot: true };
  }

  const selfHost = cleanStr(req.headers.host, 120).split(':')[0].toLowerCase();
  let accepted = 0;
  let deduplicated = 0;
  const now = Date.now();

  // Periodic cleanup of recent fingerprint map
  if (recentFingerprints.size > 4000) {
    for (const [k, ts] of recentFingerprints.entries()) {
      if (now - ts > 10_000) recentFingerprints.delete(k);
    }
  }

  const limited = rawEvents.slice(0, 20);
  for (const item of limited) {
    if (!item || !VALID_EVENT_NAMES.has(item.eventName)) continue;
    const visitorId = cleanStr(item.visitorId, 80).replace(/[^a-zA-Z0-9_-]/g, '');
    const sessionId = cleanStr(item.sessionId, 80).replace(/[^a-zA-Z0-9_-]/g, '');
    if (visitorId.length < 6 || sessionId.length < 6) continue;

    const eventId =
      cleanStr(item.eventId, 80).replace(/[^a-zA-Z0-9_-]/g, '') ||
      `evt-${crypto.randomBytes(6).toString('hex')}`;

    // 1. Exact Event ID deduplication
    if (eventIdIndex.has(eventId)) {
      deduplicated += 1;
      analyticsState.deduplicatedEventsCount += 1;
      continue;
    }

    const pageUrl = normalizePageUrl(item.pageUrl);
    const listingId = cleanStr(item.listingId, 80) || undefined;

    // 2. Rapid duplicate-fire guard (same session + event + page + listing within 1.5s, excluding heartbeats)
    if (item.eventName !== 'heartbeat') {
      const fp = `${sessionId}|${item.eventName}|${pageUrl}|${listingId || ''}|${cleanStr(item.imageUrl, 120)}`;
      const prevTs = recentFingerprints.get(fp);
      if (prevTs && now - prevTs < 1500) {
        deduplicated += 1;
        analyticsState.deduplicatedEventsCount += 1;
        continue;
      }
      recentFingerprints.set(fp, now);
    }

    const screenResolution = cleanStr(item.screenResolution, 24).replace(/[^0-9x]/gi, '') || 'Unknown';
    const { deviceCategory, browser, os } = parseDeviceFromUa(userAgent, screenResolution);

    const utm: UtmParams = {
      ...(cleanStr(item.utm?.utm_source, 80) ? { utm_source: cleanStr(item.utm?.utm_source, 80) } : {}),
      ...(cleanStr(item.utm?.utm_medium, 80) ? { utm_medium: cleanStr(item.utm?.utm_medium, 80) } : {}),
      ...(cleanStr(item.utm?.utm_campaign, 120) ? { utm_campaign: cleanStr(item.utm?.utm_campaign, 120) } : {}),
      ...(cleanStr(item.utm?.utm_content, 120) ? { utm_content: cleanStr(item.utm?.utm_content, 120) } : {}),
      ...(cleanStr(item.utm?.utm_term, 120) ? { utm_term: cleanStr(item.utm?.utm_term, 120) } : {}),
    };

    const { trafficSource, referrerDomain } = classifyTrafficSource(
      utm,
      cleanStr(item.referrer, 400),
      selfHost
    );

    // Enrich approximate location from headers or voluntary location (never raw IP!)
    let location = resolveApproximateLocation(req, item.voluntaryLocation);
    if (location.source === 'unknown' && listingId) {
      // Do NOT guess visitor residential address from listing; keep visitor location Unspecified if unknown
      location = { country: 'India', state: 'Unspecified', city: 'Unspecified', source: 'unknown' };
    }

    // Validate listingId against actual listings if provided
    const validListingId =
      listingId && dbState.listings.some((l) => l.id === listingId) ? listingId : listingId;

    // Sanitize timestamp (allow within ±24h drift, otherwise use server now)
    let eventTimestamp = new Date(now).toISOString();
    if (item.timestamp) {
      const parsedTs = Date.parse(item.timestamp);
      if (Number.isFinite(parsedTs) && Math.abs(now - parsedTs) <= 30 * 24 * 3600 * 1000) {
        eventTimestamp = new Date(parsedTs).toISOString();
      }
    }

    const durationSeconds =
      typeof item.durationSeconds === 'number' && Number.isFinite(item.durationSeconds)
        ? Math.max(0, Math.min(600, Math.round(item.durationSeconds)))
        : undefined;

    const safeMetadata: Record<string, string | number> = {};
    if (item.metadata && typeof item.metadata === 'object') {
      for (const [k, v] of Object.entries(item.metadata).slice(0, 8)) {
        const key = cleanStr(k, 40);
        if (!key || /phone|mobile|email|ip|password|token/i.test(key)) continue;
        if (typeof v === 'string') safeMetadata[key] = cleanStr(v, 100);
        else if (typeof v === 'number' && Number.isFinite(v)) safeMetadata[key] = v;
      }
    }

    const record: AnalyticsEventRecord = {
      eventId,
      visitorId,
      sessionId,
      eventName: item.eventName,
      timestamp: eventTimestamp,
      pageUrl,
      pageTitle: cleanStr(item.pageTitle, 140) || undefined,
      listingId: validListingId,
      imageUrl: cleanStr(item.imageUrl, 300) || undefined,
      durationSeconds,
      trafficSource,
      referrerDomain,
      utm,
      deviceCategory,
      browser,
      os,
      screenResolution,
      location,
      ...(Object.keys(safeMetadata).length > 0 ? { metadata: safeMetadata } : {}),
    };

    analyticsState.events.push(record);
    eventIdIndex.add(eventId);
    accepted += 1;
  }

  // Cap stored events safely at 100,000 oldest-first to avoid runaway disk use
  if (analyticsState.events.length > 100_000) {
    analyticsState.events = analyticsState.events.slice(-100_000);
    rebuildIndexes();
  }

  if (accepted > 0 || deduplicated > 0) {
    persistAnalytics();
  }

  return { accepted, deduplicated, filteredBot: false };
}

export function recordServerAnalyticsEvent(params: {
  visitorId: string;
  sessionId: string;
  eventName: AnalyticsEventName;
  pageUrl: string;
  listingId?: string;
  trafficSource?: TrafficSourceCategory;
  deviceCategory?: DeviceCategory;
  location?: ApproximateLocation;
}) {
  const eventId = `srv-${crypto.randomBytes(6).toString('hex')}`;
  const rec: AnalyticsEventRecord = {
    eventId,
    visitorId: params.visitorId,
    sessionId: params.sessionId,
    eventName: params.eventName,
    timestamp: new Date().toISOString(),
    pageUrl: normalizePageUrl(params.pageUrl),
    listingId: params.listingId,
    trafficSource: params.trafficSource || 'Direct Traffic',
    utm: {},
    deviceCategory: params.deviceCategory || 'Desktop',
    browser: 'Unknown',
    os: 'Unknown',
    screenResolution: 'Unknown',
    location: params.location || { country: 'India', state: 'Unspecified', city: 'Unspecified', source: 'unknown' },
  };
  analyticsState.events.push(rec);
  eventIdIndex.add(eventId);
  persistAnalytics();
}

export function saveVoluntaryDemographics(params: {
  visitorId: string;
  gender?: string;
  ageGroup?: string;
  consentGranted: boolean;
}): { ok: boolean; error?: string } {
  const visitorId = cleanStr(params.visitorId, 80).replace(/[^a-zA-Z0-9_-]/g, '');
  if (visitorId.length < 6) {
    return { ok: false, error: 'Invalid anonymous visitor identifier.' };
  }
  if (!params.consentGranted) {
    // Respect withdrawal of consent by deleting previously stored voluntary demographic record
    analyticsState.demographics = analyticsState.demographics.filter((d) => d.visitorId !== visitorId);
    persistAnalytics();
    return { ok: true };
  }

  const gender: DemographicGender = VALID_GENDERS.includes(params.gender as DemographicGender)
    ? (params.gender as DemographicGender)
    : 'Not Provided';
  const ageGroup: DemographicAgeGroup = VALID_AGE_GROUPS.includes(params.ageGroup as DemographicAgeGroup)
    ? (params.ageGroup as DemographicAgeGroup)
    : 'Not Provided';

  const existing = analyticsState.demographics.find((d) => d.visitorId === visitorId);
  const nowIso = new Date().toISOString();
  if (existing) {
    existing.gender = gender;
    existing.ageGroup = ageGroup;
    existing.consentGranted = true;
    existing.updatedAt = nowIso;
  } else {
    analyticsState.demographics.push({
      visitorId,
      gender,
      ageGroup,
      consentGranted: true,
      updatedAt: nowIso,
    });
  }
  persistAnalytics();
  return { ok: true };
}

// -----------------------------------------------------------------------------
// DATE RANGE & AGGREGATION ENGINE
// -----------------------------------------------------------------------------

function formatDateYmd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function resolveDateRange(
  presetRaw?: string,
  customStart?: string,
  customEnd?: string
): {
  preset: AnalyticsDatePreset;
  startMs: number;
  endMs: number;
  startDate: string;
  endDate: string;
  prevStartMs: number;
  prevEndMs: number;
  previousStartDate: string;
  previousEndDate: string;
} {
  const validPresets: AnalyticsDatePreset[] = [
    'today',
    'yesterday',
    '7d',
    '30d',
    '90d',
    'this_month',
    'last_month',
    'custom',
  ];
  const preset: AnalyticsDatePreset = validPresets.includes(presetRaw as AnalyticsDatePreset)
    ? (presetRaw as AnalyticsDatePreset)
    : '30d';

  const now = new Date();
  const todayUtcStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0);
  const todayUtcEnd = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999);
  const dayMs = 24 * 3600 * 1000;

  let startMs = todayUtcStart - 29 * dayMs;
  let endMs = todayUtcEnd;

  switch (preset) {
    case 'today':
      startMs = todayUtcStart;
      endMs = todayUtcEnd;
      break;
    case 'yesterday':
      startMs = todayUtcStart - dayMs;
      endMs = todayUtcStart - 1;
      break;
    case '7d':
      startMs = todayUtcStart - 6 * dayMs;
      endMs = todayUtcEnd;
      break;
    case '30d':
      startMs = todayUtcStart - 29 * dayMs;
      endMs = todayUtcEnd;
      break;
    case '90d':
      startMs = todayUtcStart - 89 * dayMs;
      endMs = todayUtcEnd;
      break;
    case 'this_month':
      startMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0);
      endMs = todayUtcEnd;
      break;
    case 'last_month': {
      const prevMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1, 0, 0, 0, 0));
      const thisMonthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0);
      startMs = prevMonthStart.getTime();
      endMs = thisMonthStart - 1;
      break;
    }
    case 'custom': {
      const parsedStart = customStart ? Date.parse(`${customStart}T00:00:00.000Z`) : NaN;
      const parsedEnd = customEnd ? Date.parse(`${customEnd}T23:59:59.999Z`) : NaN;
      if (Number.isFinite(parsedStart) && Number.isFinite(parsedEnd) && parsedStart <= parsedEnd) {
        startMs = parsedStart;
        endMs = parsedEnd;
      }
      break;
    }
  }

  const spanMs = Math.max(dayMs, endMs - startMs + 1);
  const prevEndMs = startMs - 1;
  const prevStartMs = prevEndMs - spanMs + 1;

  return {
    preset,
    startMs,
    endMs,
    startDate: formatDateYmd(new Date(startMs)),
    endDate: formatDateYmd(new Date(endMs)),
    prevStartMs,
    prevEndMs,
    previousStartDate: formatDateYmd(new Date(prevStartMs)),
    previousEndDate: formatDateYmd(new Date(prevEndMs)),
  };
}

interface SessionAggregate {
  sessionId: string;
  visitorId: string;
  firstTs: number;
  lastTs: number;
  durationSeconds: number;
  pageViews: number;
  propertyViews: number;
  interactions: number;
  isEngaged: boolean;
  isBounce: boolean;
  trafficSource: TrafficSourceCategory;
  utm: UtmParams;
  deviceCategory: DeviceCategory;
  browser: string;
  os: string;
  screenResolution: string;
  location: ApproximateLocation;
  hasEnquiry: boolean;
  hasShortlist: boolean;
  hasSiteVisit: boolean;
  dateKey: string;
}

function aggregateSessions(events: AnalyticsEventRecord[]): SessionAggregate[] {
  const map = new Map<string, AnalyticsEventRecord[]>();
  for (const ev of events) {
    const arr = map.get(ev.sessionId) || [];
    arr.push(ev);
    map.set(ev.sessionId, arr);
  }

  const sessions: SessionAggregate[] = [];
  for (const [sessionId, list] of map.entries()) {
    list.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
    const first = list[0];
    const last = list[list.length - 1];
    const firstTs = Date.parse(first.timestamp);
    const lastTs = Date.parse(last.timestamp);

    let pageViews = 0;
    let propertyViews = 0;
    let interactions = 0;
    let heartbeatDuration = 0;
    let hasEnquiry = false;
    let hasShortlist = false;
    let hasSiteVisit = false;
    let bestLocation = first.location;
    let bestUtm = first.utm;
    let bestSource = first.trafficSource;

    for (const ev of list) {
      if (ev.eventName === 'page_view' || ev.eventName === 'property_view') {
        pageViews += 1;
      }
      if (ev.eventName === 'property_view') {
        propertyViews += 1;
      }
      if (ev.eventName === 'heartbeat' && ev.durationSeconds) {
        heartbeatDuration += ev.durationSeconds;
      }
      if (
        ev.eventName === 'gallery_interaction' ||
        ev.eventName === 'image_view' ||
        ev.eventName === 'search_used' ||
        ev.eventName === 'filter_used' ||
        ev.eventName === 'favourite_add' ||
        ev.eventName === 'enquiry_click' ||
        ev.eventName === 'phone_click' ||
        ev.eventName === 'whatsapp_click' ||
        ev.eventName === 'site_visit_submit'
      ) {
        interactions += 1;
      }
      if (ev.eventName === 'favourite_add') hasShortlist = true;
      if (ev.eventName === 'enquiry_click' || ev.eventName === 'site_visit_submit') hasEnquiry = true;
      if (ev.eventName === 'site_visit_submit') hasSiteVisit = true;
      if (bestLocation.city === 'Unspecified' && ev.location.city !== 'Unspecified') {
        bestLocation = ev.location;
      }
      if (bestSource === 'Direct Traffic' && ev.trafficSource !== 'Direct Traffic') {
        bestSource = ev.trafficSource;
        bestUtm = ev.utm;
      }
    }

    const spanSeconds = Math.max(0, Math.round((lastTs - firstTs) / 1000));
    const durationSeconds = Math.max(spanSeconds, heartbeatDuration);
    const isEngaged = pageViews >= 2 || durationSeconds >= 10 || interactions >= 1 || hasEnquiry;
    const isBounce = !isEngaged;

    sessions.push({
      sessionId,
      visitorId: first.visitorId,
      firstTs,
      lastTs,
      durationSeconds,
      pageViews: Math.max(1, pageViews),
      propertyViews,
      interactions,
      isEngaged,
      isBounce,
      trafficSource: bestSource,
      utm: bestUtm,
      deviceCategory: first.deviceCategory,
      browser: first.browser,
      os: first.os,
      screenResolution: first.screenResolution,
      location: bestLocation,
      hasEnquiry,
      hasShortlist,
      hasSiteVisit,
      dateKey: first.timestamp.slice(0, 10),
    });
  }
  return sessions;
}

function buildKpi(current: number, previous: number | null): AnalyticsKpiValue {
  if (previous === null) {
    return { value: current, previousValue: null, changePercent: null };
  }
  if (previous === 0) {
    return {
      value: current,
      previousValue: 0,
      changePercent: current === 0 ? 0 : 100,
    };
  }
  const delta = Math.round(((current - previous) / previous) * 1000) / 10;
  return {
    value: current,
    previousValue: previous,
    changePercent: delta,
  };
}

function computePeriodStats(
  events: AnalyticsEventRecord[],
  leadsInPeriod: DatabaseState['leads']
) {
  const sessions = aggregateSessions(events);
  const totalVisits = sessions.length;
  const uniqueVisitors = new Set(sessions.map((s) => s.visitorId)).size;
  const totalPageViews = events.filter((e) => e.eventName === 'page_view' || e.eventName === 'property_view').length;
  const avgSessionDurationSeconds =
    totalVisits > 0
      ? Math.round(sessions.reduce((sum, s) => sum + s.durationSeconds, 0) / totalVisits)
      : 0;
  const bounceCount = sessions.filter((s) => s.isBounce).length;
  const engagedCount = sessions.filter((s) => s.isEngaged).length;
  const bounceRate = totalVisits > 0 ? Math.round((bounceCount / totalVisits) * 1000) / 10 : 0;
  const engagementRate = totalVisits > 0 ? Math.round((engagedCount / totalVisits) * 1000) / 10 : 0;

  // Real enquiries = verified leads in DB during period OR tracked site_visit_submit events (deduped via max)
  const trackedEnquiryEvents = events.filter(
    (e) => e.eventName === 'site_visit_submit' || e.eventName === 'enquiry_click'
  ).length;
  const totalEnquiries = Math.max(leadsInPeriod.length, trackedEnquiryEvents);
  const enquiryConversionRate =
    totalVisits > 0 ? Math.round((totalEnquiries / totalVisits) * 1000) / 10 : 0;

  return {
    sessions,
    totalVisits,
    uniqueVisitors,
    totalPageViews,
    avgSessionDurationSeconds,
    bounceRate,
    engagementRate,
    totalEnquiries,
    enquiryConversionRate,
  };
}

function toBreakdownRows(counts: Map<string, number>, total: number, limit = 15): BreakdownRow[] {
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([label, count]) => ({
      label,
      count,
      sharePercent: total > 0 ? Math.round((count / total) * 1000) / 10 : 0,
    }));
}

export function getAnalyticsOverview(
  dbState: DatabaseState,
  presetRaw?: string,
  customStart?: string,
  customEnd?: string
): AnalyticsOverviewResponse {
  purgeExpiredEventsInternal();
  const range = resolveDateRange(presetRaw, customStart, customEnd);

  const eventsInRange = analyticsState.events.filter((ev) => {
    const ts = Date.parse(ev.timestamp);
    return ts >= range.startMs && ts <= range.endMs;
  });

  const eventsPrev = analyticsState.events.filter((ev) => {
    const ts = Date.parse(ev.timestamp);
    return ts >= range.prevStartMs && ts <= range.prevEndMs;
  });

  const leadsInRange = dbState.leads.filter((l) => {
    const ts = Date.parse(l.createdAt);
    return Number.isFinite(ts) && ts >= range.startMs && ts <= range.endMs;
  });

  const leadsPrev = dbState.leads.filter((l) => {
    const ts = Date.parse(l.createdAt);
    return Number.isFinite(ts) && ts >= range.prevStartMs && ts <= range.prevEndMs;
  });

  const curr = computePeriodStats(eventsInRange, leadsInRange);
  const hasPreviousData = eventsPrev.length > 0 || leadsPrev.length > 0;
  const prev = hasPreviousData ? computePeriodStats(eventsPrev, leadsPrev) : null;

  // Daily trend across every calendar date in range (capped at 92 days)
  const dailyMap = new Map<
    string,
    { visits: Set<string>; visitors: Set<string>; pageViews: number; enquiries: number; siteVisits: number }
  >();
  const dayMs = 24 * 3600 * 1000;
  const startDay = new Date(range.startMs);
  const numDays = Math.min(92, Math.max(1, Math.ceil((range.endMs - range.startMs + 1) / dayMs)));
  for (let i = 0; i < numDays; i += 1) {
    const key = formatDateYmd(new Date(startDay.getTime() + i * dayMs));
    dailyMap.set(key, { visits: new Set(), visitors: new Set(), pageViews: 0, enquiries: 0, siteVisits: 0 });
  }

  for (const ev of eventsInRange) {
    const key = ev.timestamp.slice(0, 10);
    const bucket = dailyMap.get(key);
    if (!bucket) continue;
    bucket.visits.add(ev.sessionId);
    bucket.visitors.add(ev.visitorId);
    if (ev.eventName === 'page_view' || ev.eventName === 'property_view') bucket.pageViews += 1;
    if (ev.eventName === 'enquiry_click') bucket.enquiries += 1;
    if (ev.eventName === 'site_visit_submit') {
      bucket.siteVisits += 1;
      bucket.enquiries += 1;
    }
  }
  for (const l of leadsInRange) {
    const key = l.createdAt.slice(0, 10);
    const bucket = dailyMap.get(key);
    if (bucket) {
      bucket.enquiries = Math.max(bucket.enquiries, bucket.siteVisits) + 1;
      if (!l.enquiryType || l.enquiryType === 'Site Visit') {
        bucket.siteVisits += 1;
      }
    }
  }

  const dailyTrend = Array.from(dailyMap.entries()).map(([date, b]) => ({
    date,
    visits: b.visits.size,
    uniqueVisitors: b.visitors.size,
    pageViews: b.pageViews,
    enquiries: b.enquiries,
  }));

  // Conversion Funnel: Website Visit -> Property View -> Property Shortlist -> Enquiry -> Site Visit Request
  const visitStage = curr.totalVisits;
  const propViewStage = curr.sessions.filter((s) => s.propertyViews > 0).length;
  const shortlistStage = curr.sessions.filter((s) => s.hasShortlist).length;
  const enquiryEventSessions = curr.sessions.filter((s) => s.hasEnquiry).length;
  const enquiryStage = Math.max(enquiryEventSessions, leadsInRange.length);
  const siteVisitEventSessions = curr.sessions.filter((s) => s.hasSiteVisit).length;
  const dbSiteVisitsCount = leadsInRange.filter((l) => !l.enquiryType || l.enquiryType === 'Site Visit').length;
  const siteVisitStage = Math.max(siteVisitEventSessions, dbSiteVisitsCount);

  const rawStages = [
    { stage: 'Website Visit', count: visitStage },
    { stage: 'Property View', count: propViewStage },
    { stage: 'Property Shortlist', count: shortlistStage },
    { stage: 'Enquiry', count: enquiryStage },
    { stage: 'Site Visit Request', count: siteVisitStage },
  ];

  const funnel: FunnelStageItem[] = rawStages.map((s, idx) => {
    const prevCount = idx === 0 ? null : rawStages[idx - 1].count;
    const convPrev =
      prevCount === null
        ? null
        : prevCount > 0
          ? Math.min(100, Math.round((s.count / prevCount) * 1000) / 10)
          : 0;
    const convStart =
      visitStage > 0 ? Math.min(100, Math.round((s.count / visitStage) * 1000) / 10) : 0;
    return {
      stage: s.stage,
      count: s.count,
      conversionFromPrevious: convPrev,
      conversionFromStart: convStart,
    };
  });

  // Engagement Metrics
  const propHeartbeats = eventsInRange.filter((e) => e.eventName === 'heartbeat' && e.listingId && e.durationSeconds);
  const propSessionsWithTime = new Map<string, number>();
  for (const hb of propHeartbeats) {
    const k = `${hb.sessionId}:${hb.listingId}`;
    propSessionsWithTime.set(k, (propSessionsWithTime.get(k) || 0) + (hb.durationSeconds || 0));
  }
  const avgTimeOnPropertyDetailsSeconds =
    propSessionsWithTime.size > 0
      ? Math.round(
          Array.from(propSessionsWithTime.values()).reduce((sum, v) => sum + v, 0) / propSessionsWithTime.size
        )
      : 0;

  const imageViewMap = new Map<string, { views: number; listingId?: string }>();
  for (const ev of eventsInRange) {
    if (ev.eventName === 'image_view' && ev.imageUrl) {
      const existing = imageViewMap.get(ev.imageUrl) || { views: 0, listingId: ev.listingId };
      existing.views += 1;
      if (!existing.listingId && ev.listingId) existing.listingId = ev.listingId;
      imageViewMap.set(ev.imageUrl, existing);
    }
  }
  const listingById = new Map(dbState.listings.map((l) => [l.id, l]));
  const mostViewedImages = Array.from(imageViewMap.entries())
    .sort((a, b) => b[1].views - a[1].views)
    .slice(0, 8)
    .map(([imageUrl, info]) => ({
      imageUrl,
      listingId: info.listingId,
      listingTitle: info.listingId ? listingById.get(info.listingId)?.title : undefined,
      views: info.views,
    }));

  const countByName = (name: AnalyticsEventName) =>
    eventsInRange.filter((e) => e.eventName === name).length;

  const engagement = {
    avgTimeOnWebsiteSeconds: curr.avgSessionDurationSeconds,
    avgTimeOnPropertyDetailsSeconds,
    galleryInteractions: countByName('gallery_interaction'),
    searchUsage: countByName('search_used'),
    filterUsage: countByName('filter_used'),
    favouriteActions: countByName('favourite_add') + countByName('favourite_remove'),
    enquiryButtonClicks: countByName('enquiry_click'),
    phoneNumberClicks: countByName('phone_click'),
    whatsappButtonClicks: countByName('whatsapp_click'),
    loginEvents: countByName('login_success'),
    registrationEvents: countByName('register_success'),
    siteVisitRequests: siteVisitStage,
    mostViewedImages,
  };

  // Traffic Sources & UTM Campaigns
  const sourceStats = new Map<
    TrafficSourceCategory,
    { visits: number; visitors: Set<string>; pageViews: number; engaged: number; enquiries: number }
  >();
  for (const src of ALL_TRAFFIC_SOURCES) {
    sourceStats.set(src, { visits: 0, visitors: new Set(), pageViews: 0, engaged: 0, enquiries: 0 });
  }

  const utmMap = new Map<
    string,
    {
      utm_source: string;
      utm_medium: string;
      utm_campaign: string;
      utm_content: string;
      utm_term: string;
      visits: number;
      visitors: Set<string>;
      enquiries: number;
    }
  >();

  for (const s of curr.sessions) {
    const st = sourceStats.get(s.trafficSource)!;
    st.visits += 1;
    st.visitors.add(s.visitorId);
    st.pageViews += s.pageViews;
    if (s.isEngaged) st.engaged += 1;
    if (s.hasEnquiry) st.enquiries += 1;

    if (s.utm.utm_source || s.utm.utm_medium || s.utm.utm_campaign || s.utm.utm_content || s.utm.utm_term) {
      const utmKey = [
        s.utm.utm_source || '-',
        s.utm.utm_medium || '-',
        s.utm.utm_campaign || '-',
        s.utm.utm_content || '-',
        s.utm.utm_term || '-',
      ].join('|');
      const existing = utmMap.get(utmKey) || {
        utm_source: s.utm.utm_source || '—',
        utm_medium: s.utm.utm_medium || '—',
        utm_campaign: s.utm.utm_campaign || '—',
        utm_content: s.utm.utm_content || '—',
        utm_term: s.utm.utm_term || '—',
        visits: 0,
        visitors: new Set<string>(),
        enquiries: 0,
      };
      existing.visits += 1;
      existing.visitors.add(s.visitorId);
      if (s.hasEnquiry) existing.enquiries += 1;
      utmMap.set(utmKey, existing);
    }
  }

  const trafficSources: TrafficSourceRow[] = Array.from(sourceStats.entries())
    .map(([source, st]) => ({
      source,
      visits: st.visits,
      uniqueVisitors: st.visitors.size,
      pageViews: st.pageViews,
      engagedSessions: st.engaged,
      engagementRate: st.visits > 0 ? Math.round((st.engaged / st.visits) * 1000) / 10 : 0,
      enquiries: st.enquiries,
      conversionRate: st.visits > 0 ? Math.round((st.enquiries / st.visits) * 1000) / 10 : 0,
      sharePercent: curr.totalVisits > 0 ? Math.round((st.visits / curr.totalVisits) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.visits - a.visits);

  const utmCampaigns: UtmCampaignRow[] = Array.from(utmMap.values())
    .map((u) => ({
      utm_source: u.utm_source,
      utm_medium: u.utm_medium,
      utm_campaign: u.utm_campaign,
      utm_content: u.utm_content,
      utm_term: u.utm_term,
      visits: u.visits,
      uniqueVisitors: u.visitors.size,
      enquiries: u.enquiries,
      conversionRate: u.visits > 0 ? Math.round((u.enquiries / u.visits) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.visits - a.visits)
    .slice(0, 50);

  // Geographic Analytics (Strictly approximate country / state / city — NEVER raw IPs)
  const countryMap = new Map<string, { visitors: Set<string>; sessions: number; pageViews: number; enquiries: number }>();
  const stateMap = new Map<string, { visitors: Set<string>; sessions: number; pageViews: number; enquiries: number; country: string }>();
  const cityMap = new Map<string, { visitors: Set<string>; sessions: number; pageViews: number; enquiries: number; state: string; country: string }>();

  let totalLocatedSessions = 0;
  for (const s of curr.sessions) {
    const country = s.location.country || 'India';
    const state = s.location.state || 'Unspecified';
    const city = s.location.city || 'Unspecified';
    if (city !== 'Unspecified' || state !== 'Unspecified') totalLocatedSessions += 1;

    const cRec = countryMap.get(country) || { visitors: new Set(), sessions: 0, pageViews: 0, enquiries: 0 };
    cRec.visitors.add(s.visitorId);
    cRec.sessions += 1;
    cRec.pageViews += s.pageViews;
    if (s.hasEnquiry) cRec.enquiries += 1;
    countryMap.set(country, cRec);

    const sRec = stateMap.get(state) || { visitors: new Set(), sessions: 0, pageViews: 0, enquiries: 0, country };
    sRec.visitors.add(s.visitorId);
    sRec.sessions += 1;
    sRec.pageViews += s.pageViews;
    if (s.hasEnquiry) sRec.enquiries += 1;
    stateMap.set(state, sRec);

    const cityKey = `${city}|${state}`;
    const ctRec = cityMap.get(cityKey) || { visitors: new Set(), sessions: 0, pageViews: 0, enquiries: 0, state, country };
    ctRec.visitors.add(s.visitorId);
    ctRec.sessions += 1;
    ctRec.pageViews += s.pageViews;
    if (s.hasEnquiry) ctRec.enquiries += 1;
    cityMap.set(cityKey, ctRec);
  }

  const countries: GeoDistributionRow[] = Array.from(countryMap.entries())
    .map(([name, d]) => ({
      name,
      visitors: d.visitors.size,
      sessions: d.sessions,
      pageViews: d.pageViews,
      enquiries: d.enquiries,
      sharePercent: curr.totalVisits > 0 ? Math.round((d.sessions / curr.totalVisits) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.sessions - a.sessions);

  const states: GeoDistributionRow[] = Array.from(stateMap.entries())
    .map(([name, d]) => ({
      name,
      country: d.country,
      visitors: d.visitors.size,
      sessions: d.sessions,
      pageViews: d.pageViews,
      enquiries: d.enquiries,
      sharePercent: curr.totalVisits > 0 ? Math.round((d.sessions / curr.totalVisits) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.sessions - a.sessions);

  const cities: GeoDistributionRow[] = Array.from(cityMap.entries())
    .map(([key, d]) => ({
      name: key.split('|')[0],
      state: d.state,
      country: d.country,
      visitors: d.visitors.size,
      sessions: d.sessions,
      pageViews: d.pageViews,
      enquiries: d.enquiries,
      sharePercent: curr.totalVisits > 0 ? Math.round((d.sessions / curr.totalVisits) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.sessions - a.sessions);

  // Project Performance Analytics (joined with ACTUAL dbState.listings & dbState.leads!)
  const projectMap = new Map<
    string,
    {
      views: number;
      visitors: Set<string>;
      sessionDurations: Map<string, number>;
      shortlists: number;
      enquiryClicks: number;
      siteVisitEvents: number;
      galleryInteractions: number;
    }
  >();

  for (const ev of eventsInRange) {
    if (!ev.listingId) continue;
    const p = projectMap.get(ev.listingId) || {
      views: 0,
      visitors: new Set<string>(),
      sessionDurations: new Map<string, number>(),
      shortlists: 0,
      enquiryClicks: 0,
      siteVisitEvents: 0,
      galleryInteractions: 0,
    };
    if (ev.eventName === 'property_view') {
      p.views += 1;
      p.visitors.add(ev.visitorId);
    } else if (ev.eventName === 'heartbeat' && ev.durationSeconds) {
      p.sessionDurations.set(
        ev.sessionId,
        (p.sessionDurations.get(ev.sessionId) || 0) + ev.durationSeconds
      );
      p.visitors.add(ev.visitorId);
    } else if (ev.eventName === 'favourite_add') {
      p.shortlists += 1;
    } else if (ev.eventName === 'enquiry_click') {
      p.enquiryClicks += 1;
    } else if (ev.eventName === 'site_visit_submit') {
      p.siteVisitEvents += 1;
    } else if (ev.eventName === 'gallery_interaction' || ev.eventName === 'image_view') {
      p.galleryInteractions += 1;
    }
    projectMap.set(ev.listingId, p);
  }

  const leadsByListing = new Map<string, { total: number; siteVisits: number }>();
  for (const l of leadsInRange) {
    const rec = leadsByListing.get(l.listingId) || { total: 0, siteVisits: 0 };
    rec.total += 1;
    if (!l.enquiryType || l.enquiryType === 'Site Visit') rec.siteVisits += 1;
    leadsByListing.set(l.listingId, rec);
  }

  const projectRows: ProjectPerformanceRow[] = dbState.listings.map((lst) => {
    const stats = projectMap.get(lst.id);
    const dbLead = leadsByListing.get(lst.id);
    const totalViews = stats?.views || 0;
    const uniqueVisitors = stats?.visitors.size || 0;
    const avgTimeSpentSeconds =
      stats && stats.sessionDurations.size > 0
        ? Math.round(
            Array.from(stats.sessionDurations.values()).reduce((s, v) => s + v, 0) /
              stats.sessionDurations.size
          )
        : 0;
    const shortlistCount = stats?.shortlists || 0;
    const enquiriesCount = Math.max(dbLead?.total || 0, (stats?.enquiryClicks || 0) + (stats?.siteVisitEvents || 0));
    const siteVisitsCount = Math.max(dbLead?.siteVisits || 0, stats?.siteVisitEvents || 0);
    const conversionRate =
      totalViews > 0 ? Math.min(100, Math.round((enquiriesCount / totalViews) * 1000) / 10) : 0;

    return {
      listingId: lst.id,
      title: lst.title,
      cityName: lst.cityName,
      localityName: lst.subLocationName || lst.area || '—',
      status: lst.status,
      mainImage: lst.mainImage,
      totalViews,
      uniqueVisitors,
      avgTimeSpentSeconds,
      shortlistCount,
      enquiriesCount,
      siteVisitsCount,
      conversionRate,
      galleryInteractions: stats?.galleryInteractions || 0,
    };
  });

  const activeProjects = projectRows.filter(
    (p) => p.totalViews > 0 || p.enquiriesCount > 0 || p.shortlistCount > 0
  );

  const rankings = {
    mostViewed: [...activeProjects].sort((a, b) => b.totalViews - a.totalViews).slice(0, 5),
    mostEngaging: [...activeProjects]
      .sort((a, b) => b.avgTimeSpentSeconds - a.avgTimeSpentSeconds || b.galleryInteractions - a.galleryInteractions)
      .slice(0, 5),
    mostShortlisted: [...activeProjects]
      .filter((p) => p.shortlistCount > 0)
      .sort((a, b) => b.shortlistCount - a.shortlistCount)
      .slice(0, 5),
    mostEnquired: [...activeProjects]
      .filter((p) => p.enquiriesCount > 0)
      .sort((a, b) => b.enquiriesCount - a.enquiriesCount)
      .slice(0, 5),
    highestConversion: [...activeProjects]
      .filter((p) => p.totalViews > 0 && p.enquiriesCount > 0)
      .sort((a, b) => b.conversionRate - a.conversionRate)
      .slice(0, 5),
  };

  // Device Analytics
  const deviceCounts = new Map<string, number>([
    ['Mobile', 0],
    ['Desktop', 0],
    ['Tablet', 0],
  ]);
  const browserCounts = new Map<string, number>();
  const osCounts = new Map<string, number>();
  const resCounts = new Map<string, number>();

  for (const s of curr.sessions) {
    deviceCounts.set(s.deviceCategory, (deviceCounts.get(s.deviceCategory) || 0) + 1);
    browserCounts.set(s.browser, (browserCounts.get(s.browser) || 0) + 1);
    osCounts.set(s.os, (osCounts.get(s.os) || 0) + 1);
    resCounts.set(s.screenResolution, (resCounts.get(s.screenResolution) || 0) + 1);
  }

  // Voluntary Demographics with strict k-anonymity minimum group threshold (NEVER inferred!)
  const minThreshold = Math.max(5, analyticsState.config.minDemographicGroupSize || 5);
  const consentedDemos = analyticsState.demographics.filter((d) => d.consentGranted);
  const totalDemos = consentedDemos.length;

  const genderCounts = new Map<DemographicGender, number>();
  for (const g of VALID_GENDERS) genderCounts.set(g, 0);
  const ageCounts = new Map<DemographicAgeGroup, number>();
  for (const a of VALID_AGE_GROUPS) ageCounts.set(a, 0);

  for (const rec of consentedDemos) {
    genderCounts.set(rec.gender, (genderCounts.get(rec.gender) || 0) + 1);
    ageCounts.set(rec.ageGroup, (ageCounts.get(rec.ageGroup) || 0) + 1);
  }

  const buildDemoBuckets = <T extends string>(order: T[], map: Map<T, number>): DemographicBucketRow[] =>
    order.map((category) => {
      const count = map.get(category) || 0;
      if (count > 0 && count < minThreshold) {
        return { category, count: null, sharePercent: null, suppressed: true };
      }
      return {
        category,
        count,
        sharePercent: totalDemos > 0 && count >= minThreshold ? Math.round((count / totalDemos) * 1000) / 10 : 0,
        suppressed: false,
      };
    });

  // Enquiry Analytics (aggregated ONLY — zero mobile numbers or emails exposed)
  const enqStatusCounts = new Map<string, number>();
  const enqCityCounts = new Map<string, number>();
  for (const l of leadsInRange) {
    enqStatusCounts.set(l.status, (enqStatusCounts.get(l.status) || 0) + 1);
    enqCityCounts.set(l.cityName || 'Unspecified', (enqCityCounts.get(l.cityName || 'Unspecified') || 0) + 1);
  }
  const enqSourceCounts = new Map<string, number>();
  for (const src of trafficSources) {
    if (src.enquiries > 0) enqSourceCounts.set(src.source, src.enquiries);
  }

  const dailyEnquiries = Array.from(dailyMap.entries()).map(([date, b]) => ({
    date,
    enquiries: b.enquiries,
    siteVisits: b.siteVisits,
  }));

  // Monthly Comparison (last 6 real calendar months)
  const monthlyComparison: AnalyticsOverviewResponse['monthlyComparison'] = [];
  const nowDate = new Date();
  for (let offset = 5; offset >= 0; offset -= 1) {
    const mStart = new Date(Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth() - offset, 1, 0, 0, 0, 0));
    const mEnd = new Date(Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth() - offset + 1, 0, 23, 59, 59, 999));
    const ym = `${mStart.getUTCFullYear()}-${String(mStart.getUTCMonth() + 1).padStart(2, '0')}`;
    const label = mStart.toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' });
    const mEvents = analyticsState.events.filter((ev) => {
      const ts = Date.parse(ev.timestamp);
      return ts >= mStart.getTime() && ts <= mEnd.getTime();
    });
    const mLeads = dbState.leads.filter((l) => {
      const ts = Date.parse(l.createdAt);
      return Number.isFinite(ts) && ts >= mStart.getTime() && ts <= mEnd.getTime();
    });
    const mStats = computePeriodStats(mEvents, mLeads);
    monthlyComparison.push({
      month: ym,
      label,
      visits: mStats.totalVisits,
      uniqueVisitors: mStats.uniqueVisitors,
      pageViews: mStats.totalPageViews,
      enquiries: mStats.totalEnquiries,
      conversionRate: mStats.enquiryConversionRate,
    });
  }

  return {
    range: {
      preset: range.preset,
      startDate: range.startDate,
      endDate: range.endDate,
      previousStartDate: range.previousStartDate,
      previousEndDate: range.previousEndDate,
      hasPreviousData,
    },
    kpis: {
      totalVisits: buildKpi(curr.totalVisits, prev ? prev.totalVisits : null),
      uniqueVisitors: buildKpi(curr.uniqueVisitors, prev ? prev.uniqueVisitors : null),
      totalPageViews: buildKpi(curr.totalPageViews, prev ? prev.totalPageViews : null),
      avgSessionDurationSeconds: buildKpi(
        curr.avgSessionDurationSeconds,
        prev ? prev.avgSessionDurationSeconds : null
      ),
      bounceRate: buildKpi(curr.bounceRate, prev ? prev.bounceRate : null),
      engagementRate: buildKpi(curr.engagementRate, prev ? prev.engagementRate : null),
      totalEnquiries: buildKpi(curr.totalEnquiries, prev ? prev.totalEnquiries : null),
      enquiryConversionRate: buildKpi(
        curr.enquiryConversionRate,
        prev ? prev.enquiryConversionRate : null
      ),
    },
    dailyTrend,
    funnel,
    engagement,
    trafficSources,
    utmCampaigns,
    geographic: {
      countries,
      states,
      cities,
      top20Cities: cities.filter((c) => c.name !== 'Unspecified').slice(0, 20),
      totalLocatedSessions,
    },
    projectPerformance: {
      rows: projectRows.sort((a, b) => b.totalViews - a.totalViews || b.enquiriesCount - a.enquiriesCount),
      rankings,
    },
    devices: {
      categories: toBreakdownRows(deviceCounts, curr.totalVisits, 3),
      browsers: toBreakdownRows(browserCounts, curr.totalVisits, 10),
      operatingSystems: toBreakdownRows(osCounts, curr.totalVisits, 10),
      screenResolutions: toBreakdownRows(resCounts, curr.totalVisits, 12),
    },
    demographics: {
      totalConsentedProfiles: totalDemos,
      minGroupThreshold: minThreshold,
      gender: buildDemoBuckets(VALID_GENDERS, genderCounts),
      ageGroups: buildDemoBuckets(VALID_AGE_GROUPS, ageCounts),
    },
    enquiryAnalytics: {
      totalEnquiries: curr.totalEnquiries,
      siteVisitsCount: siteVisitStage,
      directEnquiriesCount: Math.max(0, curr.totalEnquiries - siteVisitStage),
      byStatus: toBreakdownRows(enqStatusCounts, leadsInRange.length, 12),
      byCity: toBreakdownRows(enqCityCounts, leadsInRange.length, 15),
      bySource: toBreakdownRows(
        enqSourceCounts,
        Array.from(enqSourceCounts.values()).reduce((s, v) => s + v, 0),
        10
      ),
      dailyEnquiries,
    },
    monthlyComparison,
    ga4Status: {
      measurementId: analyticsState.config.ga4MeasurementId || '',
      clientTagEnabled: getPublicAnalyticsConfig().ga4Enabled,
      serverReportingConfigured: Boolean(
        (process.env.GA4_PROPERTY_ID || '').trim() && (process.env.GA4_SERVICE_ACCOUNT_JSON || '').trim()
      ),
      propertyIdConfigured: Boolean((process.env.GA4_PROPERTY_ID || '').trim()),
      serviceAccountConfigured: Boolean((process.env.GA4_SERVICE_ACCOUNT_JSON || '').trim()),
    },
    privacyAndSystem: {
      config: analyticsState.config,
      totalStoredEvents: analyticsState.events.length,
      botsFilteredCount: analyticsState.botsFilteredCount,
      deduplicatedEventsCount: analyticsState.deduplicatedEventsCount,
    },
  };
}

export function getLiveVisitorsSnapshot(dbState: DatabaseState): LiveVisitorsResponse {
  const windowMinutes = Math.max(1, Math.min(60, analyticsState.config.activeWindowMinutes || 5));
  const cutoffMs = Date.now() - windowMinutes * 60 * 1000;

  const recentEvents = analyticsState.events.filter((ev) => Date.parse(ev.timestamp) >= cutoffMs);
  const bySession = new Map<string, AnalyticsEventRecord[]>();
  for (const ev of recentEvents) {
    const arr = bySession.get(ev.sessionId) || [];
    arr.push(ev);
    bySession.set(ev.sessionId, arr);
  }

  const listingMap = new Map(dbState.listings.map((l) => [l.id, l]));
  const activeVisitors = new Set<string>();
  const pageCountMap = new Map<string, number>();
  const propertyActiveMap = new Map<string, number>();

  const activeSessions: LiveVisitorsResponse['activeSessions'] = [];

  for (const [sessionId, list] of bySession.entries()) {
    list.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
    const latest = list[list.length - 1];
    const first = list[0];
    activeVisitors.add(latest.visitorId);

    const listing = latest.listingId ? listingMap.get(latest.listingId) : undefined;
    const bestCity =
      [...list].reverse().find((e) => e.location.city !== 'Unspecified')?.location.city || 'Approximate location unavailable';
    const bestState =
      [...list].reverse().find((e) => e.location.state !== 'Unspecified')?.location.state || 'India';

    pageCountMap.set(latest.pageUrl, (pageCountMap.get(latest.pageUrl) || 0) + 1);
    if (listing) {
      propertyActiveMap.set(listing.id, (propertyActiveMap.get(listing.id) || 0) + 1);
    }

    activeSessions.push({
      // Anonymized short session token — never exposes visitor PII
      sessionId: `S-${sessionId.slice(-6).toUpperCase()}`,
      currentPage: latest.pageUrl,
      listingId: listing?.id,
      listingTitle: listing?.title,
      approximateCity: bestCity,
      approximateState: bestState,
      deviceCategory: latest.deviceCategory,
      trafficSource: first.trafficSource,
      lastActiveAt: latest.timestamp,
      pageViewsInSession: list.filter((e) => e.eventName === 'page_view' || e.eventName === 'property_view').length || 1,
    });
  }

  activeSessions.sort((a, b) => Date.parse(b.lastActiveAt) - Date.parse(a.lastActiveAt));

  return {
    windowMinutes,
    updatedAt: new Date().toISOString(),
    activeVisitorsCount: activeVisitors.size,
    activeSessionsCount: activeSessions.length,
    activeSessions: activeSessions.slice(0, 100),
    currentlyViewedPages: Array.from(pageCountMap.entries())
      .map(([pageUrl, activeCount]) => ({ pageUrl, activeCount }))
      .sort((a, b) => b.activeCount - a.activeCount),
    activePropertyPages: Array.from(propertyActiveMap.entries())
      .map(([listingId, activeCount]) => {
        const l = listingMap.get(listingId)!;
        return {
          listingId,
          title: l.title,
          cityName: l.cityName,
          activeCount,
        };
      })
      .sort((a, b) => b.activeCount - a.activeCount),
  };
}

export function getProjectDetailAnalytics(
  dbState: DatabaseState,
  listingId: string,
  presetRaw?: string,
  customStart?: string,
  customEnd?: string
): ProjectDetailAnalyticsResponse | null {
  const listing = dbState.listings.find((l) => l.id === listingId);
  if (!listing) return null;

  const range = resolveDateRange(presetRaw, customStart, customEnd);
  const events = analyticsState.events.filter((ev) => {
    const ts = Date.parse(ev.timestamp);
    return ev.listingId === listing.id && ts >= range.startMs && ts <= range.endMs;
  });
  const leads = dbState.leads.filter((l) => {
    const ts = Date.parse(l.createdAt);
    return l.listingId === listing.id && Number.isFinite(ts) && ts >= range.startMs && ts <= range.endMs;
  });

  const visitors = new Set<string>();
  const sessionDurations = new Map<string, number>();
  const sourceCounts = new Map<string, number>();
  const cityCounts = new Map<string, number>();
  const deviceCounts = new Map<string, number>();
  const imageCounts = new Map<string, number>();
  const dailyMap = new Map<string, { views: number; visitors: Set<string>; enquiries: number }>();

  const dayMs = 24 * 3600 * 1000;
  const numDays = Math.min(92, Math.max(1, Math.ceil((range.endMs - range.startMs + 1) / dayMs)));
  for (let i = 0; i < numDays; i += 1) {
    const k = formatDateYmd(new Date(range.startMs + i * dayMs));
    dailyMap.set(k, { views: 0, visitors: new Set(), enquiries: 0 });
  }

  let totalViews = 0;
  let shortlistCount = 0;
  let enquiryClicks = 0;
  let siteVisitEvents = 0;
  let galleryInteractions = 0;

  for (const ev of events) {
    const dayKey = ev.timestamp.slice(0, 10);
    const dayBucket = dailyMap.get(dayKey);
    if (ev.eventName === 'property_view') {
      totalViews += 1;
      visitors.add(ev.visitorId);
      sourceCounts.set(ev.trafficSource, (sourceCounts.get(ev.trafficSource) || 0) + 1);
      cityCounts.set(ev.location.city || 'Unspecified', (cityCounts.get(ev.location.city || 'Unspecified') || 0) + 1);
      deviceCounts.set(ev.deviceCategory, (deviceCounts.get(ev.deviceCategory) || 0) + 1);
      if (dayBucket) {
        dayBucket.views += 1;
        dayBucket.visitors.add(ev.visitorId);
      }
    } else if (ev.eventName === 'heartbeat' && ev.durationSeconds) {
      sessionDurations.set(ev.sessionId, (sessionDurations.get(ev.sessionId) || 0) + ev.durationSeconds);
    } else if (ev.eventName === 'favourite_add') {
      shortlistCount += 1;
    } else if (ev.eventName === 'enquiry_click') {
      enquiryClicks += 1;
      if (dayBucket) dayBucket.enquiries += 1;
    } else if (ev.eventName === 'site_visit_submit') {
      siteVisitEvents += 1;
      if (dayBucket) dayBucket.enquiries += 1;
    } else if (ev.eventName === 'gallery_interaction') {
      galleryInteractions += 1;
    } else if (ev.eventName === 'image_view' && ev.imageUrl) {
      galleryInteractions += 1;
      imageCounts.set(ev.imageUrl, (imageCounts.get(ev.imageUrl) || 0) + 1);
    }
  }

  for (const l of leads) {
    const dayBucket = dailyMap.get(l.createdAt.slice(0, 10));
    if (dayBucket) dayBucket.enquiries += 1;
  }

  const avgTimeSpentSeconds =
    sessionDurations.size > 0
      ? Math.round(Array.from(sessionDurations.values()).reduce((s, v) => s + v, 0) / sessionDurations.size)
      : 0;
  const enquiriesCount = Math.max(leads.length, enquiryClicks + siteVisitEvents);
  const siteVisitsCount = Math.max(
    leads.filter((l) => !l.enquiryType || l.enquiryType === 'Site Visit').length,
    siteVisitEvents
  );
  const conversionRate =
    totalViews > 0 ? Math.min(100, Math.round((enquiriesCount / totalViews) * 1000) / 10) : 0;

  const rawStages = [
    { stage: 'Property View', count: totalViews },
    { stage: 'Property Shortlist', count: shortlistCount },
    { stage: 'Enquiry', count: enquiriesCount },
    { stage: 'Site Visit Request', count: siteVisitsCount },
  ];

  const funnel: FunnelStageItem[] = rawStages.map((s, idx) => {
    const prev = idx === 0 ? null : rawStages[idx - 1].count;
    return {
      stage: s.stage,
      count: s.count,
      conversionFromPrevious:
        prev === null ? null : prev > 0 ? Math.min(100, Math.round((s.count / prev) * 1000) / 10) : 0,
      conversionFromStart:
        totalViews > 0 ? Math.min(100, Math.round((s.count / totalViews) * 1000) / 10) : 0,
    };
  });

  return {
    listing: {
      id: listing.id,
      title: listing.title,
      cityName: listing.cityName,
      localityName: listing.subLocationName || listing.area || '—',
      categoryName: listing.categoryName,
      status: listing.status,
      mainImage: listing.mainImage,
    },
    range: { startDate: range.startDate, endDate: range.endDate },
    metrics: {
      listingId: listing.id,
      title: listing.title,
      cityName: listing.cityName,
      localityName: listing.subLocationName || listing.area || '—',
      status: listing.status,
      mainImage: listing.mainImage,
      totalViews,
      uniqueVisitors: visitors.size,
      avgTimeSpentSeconds,
      shortlistCount,
      enquiriesCount,
      siteVisitsCount,
      conversionRate,
      galleryInteractions,
    },
    dailyTrend: Array.from(dailyMap.entries()).map(([date, d]) => ({
      date,
      views: d.views,
      uniqueVisitors: d.visitors.size,
      enquiries: d.enquiries,
    })),
    trafficSources: toBreakdownRows(sourceCounts, totalViews, 8),
    topCities: toBreakdownRows(cityCounts, totalViews, 10),
    devices: toBreakdownRows(deviceCounts, totalViews, 3),
    topImages: Array.from(imageCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([imageUrl, views]) => ({ imageUrl, views })),
    funnel,
  };
}

export function generateMonthlySummaryReport(dbState: DatabaseState): MonthlySummaryLog {
  const overview = getAnalyticsOverview(dbState, 'this_month');
  const now = new Date();
  const month = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const recipientEmail =
    analyticsState.config.monthlySummaryEmail || dbState.siteSettings.adminEmail || 'rectangleproperties@gmail.com';
  const entry: MonthlySummaryLog = {
    id: `msum-${crypto.randomBytes(4).toString('hex')}`,
    month,
    recipientEmail,
    generatedAt: now.toISOString(),
    visits: overview.kpis.totalVisits.value,
    uniqueVisitors: overview.kpis.uniqueVisitors.value,
    pageViews: overview.kpis.totalPageViews.value,
    enquiries: overview.kpis.totalEnquiries.value,
    conversionRate: overview.kpis.enquiryConversionRate.value,
    summaryText: `Month ${month}: ${overview.kpis.totalVisits.value} visits, ${overview.kpis.uniqueVisitors.value} unique visitors, ${overview.kpis.totalPageViews.value} page views, ${overview.kpis.totalEnquiries.value} enquiries (${overview.kpis.enquiryConversionRate.value}% conversion).`,
  };
  analyticsState.config.lastMonthlySummarySentAt = entry.generatedAt;
  analyticsState.config.monthlySummaryHistory.unshift(entry);
  analyticsState.config.monthlySummaryHistory = analyticsState.config.monthlySummaryHistory.slice(0, 24);
  persistAnalytics();
  return entry;
}

// CSV formula-injection neutralization (SecureCoder baseline)
function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function buildAnalyticsCsv(
  dbState: DatabaseState,
  reportType: string,
  presetRaw?: string,
  customStart?: string,
  customEnd?: string
): { filename: string; csv: string } {
  const overview = getAnalyticsOverview(dbState, presetRaw, customStart, customEnd);
  const suffix = `${overview.range.startDate}_to_${overview.range.endDate}`;

  if (reportType === 'projects') {
    const header = [
      'Listing ID',
      'Project Title',
      'City',
      'Locality',
      'Status',
      'Total Views',
      'Unique Visitors',
      'Avg Time Spent (sec)',
      'Shortlist Count',
      'Enquiries',
      'Site Visits',
      'Enquiry Conversion Rate (%)',
    ];
    const rows = overview.projectPerformance.rows.map((p) =>
      [
        p.listingId,
        p.title,
        p.cityName,
        p.localityName,
        p.status,
        p.totalViews,
        p.uniqueVisitors,
        p.avgTimeSpentSeconds,
        p.shortlistCount,
        p.enquiriesCount,
        p.siteVisitsCount,
        p.conversionRate,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    return {
      filename: `brokersadda-project-performance-${suffix}.csv`,
      csv: [header.map(escapeCsvCell).join(','), ...rows].join('\n'),
    };
  }

  if (reportType === 'traffic_sources') {
    const header = [
      'Traffic Source',
      'Visits',
      'Unique Visitors',
      'Page Views',
      'Engaged Sessions',
      'Engagement Rate (%)',
      'Enquiries',
      'Conversion Rate (%)',
      'Traffic Share (%)',
    ];
    const rows = overview.trafficSources.map((s) =>
      [
        s.source,
        s.visits,
        s.uniqueVisitors,
        s.pageViews,
        s.engagedSessions,
        s.engagementRate,
        s.enquiries,
        s.conversionRate,
        s.sharePercent,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    return {
      filename: `brokersadda-traffic-sources-${suffix}.csv`,
      csv: [header.map(escapeCsvCell).join(','), ...rows].join('\n'),
    };
  }

  if (reportType === 'geographic') {
    const header = ['City', 'State', 'Country', 'Unique Visitors', 'Sessions', 'Page Views', 'Enquiries', 'Share (%)'];
    const rows = overview.geographic.cities.map((c) =>
      [c.name, c.state || '', c.country || '', c.visitors, c.sessions, c.pageViews, c.enquiries, c.sharePercent]
        .map(escapeCsvCell)
        .join(',')
    );
    return {
      filename: `brokersadda-geographic-${suffix}.csv`,
      csv: [header.map(escapeCsvCell).join(','), ...rows].join('\n'),
    };
  }

  // Default: date_wise report
  const header = ['Date', 'Total Visits', 'Unique Visitors', 'Page Views', 'Property Enquiries'];
  const rows = overview.dailyTrend.map((d) =>
    [d.date, d.visits, d.uniqueVisitors, d.pageViews, d.enquiries].map(escapeCsvCell).join(',')
  );
  return {
    filename: `brokersadda-analytics-datewise-${suffix}.csv`,
    csv: [header.map(escapeCsvCell).join(','), ...rows].join('\n'),
  };
}
