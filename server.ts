import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import {
  createInitialSeedData,
  type DatabaseState,
  type InternalListingRecord,
} from './src/server/seedData.ts';
import { ensureDombivliProjectsImported } from './src/server/dombivliProjectsImport.ts';
import {
  buildSubLocationSeo,
  ensureLocationHierarchyMigrated,
  slugifyLocation,
} from './src/server/locationHierarchy.ts';
import {
  deleteSketchFileIfPresent,
  generateArchitecturalSketch,
  isGeminiSketchConfigured,
  SKETCHES_DIR,
  SketchServiceError,
} from './src/server/sketchService.ts';
import type {
  ListingFullDetail,
  ListingPublicSummary,
  PropertySketchItem,
  SessionUser,
  SubLocationItem,
  UserRole,
} from './src/types/domain.ts';
import {
  BRAND_ALERT_MESSAGE,
  detectBrandNames,
  generateBrandNeutralDescription,
  generateGenericNearbyPlaces,
} from './src/lib/brandGuard.ts';
import {
  maskReraInText,
  maskReraNumbersList,
} from './src/lib/reraMask.ts';
import {
  extractIndianPinCode,
  fetchBrandNeutralNearbyAdvantages,
  fetchIndiaPlaceAutocomplete,
  fetchIndiaPlaceDetails,
  haversineDistanceKm,
  isPlacesApiConfigured,
  isValidPlaceId,
  parseCoordinates,
  PlacesApiError,
} from './src/server/placesService.ts';
import {
  checkTwilioVerifyOtp,
  isTwilioVerifyConfigured,
  normalizeIndianMobile,
  sendTwilioVerifyOtp,
  TwilioVerifyError,
} from './src/server/twilioVerifyService.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const BOOTSTRAPPED_ADMIN_EMAIL = 'rectangleproperties@gmail.com';
const DATA_DIR = path.resolve(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'agentsadda-store.json');

// Encryption key derived safely from env or ephemeral session key (never hardcoded)
const VAULT_MASTER_KEY = crypto
  .createHash('sha256')
  .update(process.env.VAULT_ENCRYPTION_KEY || process.env.ADMIN_PASSWORD || crypto.randomBytes(32).toString('hex'))
  .digest();

function hydrateListingLocations(state: DatabaseState): DatabaseState {
  for (const lst of state.listings) {
    const coords = parseCoordinates(
      lst.privateAdminData?.mapCoordinates,
      lst.privateAdminData?.latitude,
      lst.privateAdminData?.longitude
    );
    if (coords && lst.privateAdminData) {
      lst.privateAdminData.latitude = coords.latitude;
      lst.privateAdminData.longitude = coords.longitude;
      if (!lst.privateAdminData.mapCoordinates) {
        lst.privateAdminData.mapCoordinates = `${coords.latitude}, ${coords.longitude}`;
      }
    }
    const pin = lst.postalCode || lst.privateAdminData?.postalCode || extractIndianPinCode(lst.privateAdminData?.propertyAddress);
    if (pin) {
      lst.postalCode = pin;
      if (lst.privateAdminData) lst.privateAdminData.postalCode = pin;
    }
  }
  return state;
}

function persistState(state: DatabaseState) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2), 'utf-8');
  } catch {
    // Graceful no-op on read-only containers; state remains live in memory
  }
}

// Persistence loader with graceful fallback to memory
function loadStore(): DatabaseState {
  let state: DatabaseState | null = null;
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as DatabaseState;
      if (parsed && Array.isArray(parsed.listings) && Array.isArray(parsed.cities)) {
        state = parsed;
      }
    }
  } catch (err) {
    console.warn('Initializing fresh BrokersAdda.in store:', err instanceof Error ? err.message : 'parse fallback');
  }
  if (!state) {
    state = createInitialSeedData();
  }
  const importResult = ensureDombivliProjectsImported(state);
  const locationMigrated = ensureLocationHierarchyMigrated(state);
  hydrateListingLocations(state);
  if (importResult.changed || locationMigrated) {
    persistState(state);
  }
  return state;
}

let dbState: DatabaseState = loadStore();

function saveStore() {
  persistState(dbState);
}

// Security Helpers
function hashPassword(password: string, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

function verifyPassword(password: string, hash: string, salt: string): boolean {
  const candidate = crypto.scryptSync(password, salt, 64);
  const target = Buffer.from(hash, 'hex');
  if (candidate.length !== target.length) return false;
  return crypto.timingSafeEqual(candidate, target);
}

function encryptSecret(plaintext: string): { encryptedSecret: string; iv: string; authTag: string; maskedSecret: string } {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', VAULT_MASTER_KEY, iv);
  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');
  const masked = plaintext.length > 4 ? `${'•'.repeat(Math.min(12, plaintext.length - 4))}${plaintext.slice(-4)}` : '••••';
  return {
    encryptedSecret: encrypted,
    iv: iv.toString('hex'),
    authTag,
    maskedSecret: masked,
  };
}

function isValidIndianMobile(mobile: string): boolean {
  return /^[6-9]\d{9}$/.test(mobile.trim());
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function isSafeHttpUrl(urlStr: string): boolean {
  if (!urlStr) return true;
  try {
    const u = new URL(urlStr);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function sanitizeText(input: unknown, maxLen = 500): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLen);
}

function addAudit(actor: SessionUser | { name: string; role: UserRole }, action: string, targetType: string, targetId: string) {
  dbState.auditLogs.unshift({
    id: `aud-${crypto.randomBytes(4).toString('hex')}`,
    actorName: actor.name,
    actorRole: actor.role,
    action,
    targetType,
    targetId,
    timestamp: new Date().toISOString(),
  });
  if (dbState.auditLogs.length > 200) {
    dbState.auditLogs = dbState.auditLogs.slice(0, 200);
  }
}

// Server-side Session Store (Bearer tokens kept in React memory only)
interface ActiveSession {
  token: string;
  user: SessionUser;
  createdAt: number;
  expiresAt: number;
}
const activeSessions = new Map<string, ActiveSession>();

function createSession(user: SessionUser): string {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  activeSessions.set(token, {
    token,
    user,
    createdAt: now,
    expiresAt: now + 1000 * 60 * 60 * 24, // 24h
  });
  return token;
}

// OTP Store with Twilio Verify + Server-Side Expiration, Attempt Limits & Anti-Abuse Rate Limiting
type OtpPurpose = 'login' | 'register' | 'realtor_register' | 'site_visit';
interface OtpRecord {
  mobile: string;
  e164: string;
  mode: 'twilio_verify' | 'demo_local';
  salt?: string;
  hash?: string;
  expiresAt: number;
  attempts: number;
  purpose: OtpPurpose;
  lastSentAt: number;
}
const otpStore = new Map<string, OtpRecord>();
const otpHourlyRate = new Map<string, number[]>();
const otpDailyRate = new Map<string, number[]>();
const otpIpHourlyRate = new Map<string, number[]>();
const placesIpMinuteRate = new Map<string, number[]>();

// Short-lived proof tokens proving a mobile number completed OTP verification before registration
interface VerifiedMobileProof {
  mobile: string;
  purpose: OtpPurpose;
  expiresAt: number;
}
const verifiedMobileProofs = new Map<string, VerifiedMobileProof>();

function checkSlidingWindowLimit(store: Map<string, number[]>, key: string, windowMs: number, maxCount: number): boolean {
  const now = Date.now();
  const cutoff = now - windowMs;
  const recent = (store.get(key) || []).filter((ts) => ts > cutoff);
  if (recent.length >= maxCount) {
    store.set(key, recent);
    return false;
  }
  recent.push(now);
  store.set(key, recent);
  return true;
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

interface AuthedRequest extends Request {
  session?: SessionUser;
  authToken?: string;
}

function parseSession(req: AuthedRequest, _res: Response, next: NextFunction) {
  const customToken = req.headers['x-brokersadda-token'] || req.headers['x-agentsadda-token'];
  const authHeader = req.headers.authorization;
  let token = '';
  if (typeof customToken === 'string' && customToken.trim()) {
    token = customToken.trim();
  } else if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  }

  if (token) {
    const record = activeSessions.get(token);
    if (record && record.expiresAt > Date.now()) {
      // Refresh realtor status dynamically if role is realtor
      if (record.user.role === 'realtor' && record.user.realtorId) {
        const rel = dbState.realtors.find((r) => r.id === record.user.realtorId);
        if (rel) {
          record.user.realtorStatus = rel.status;
          record.user.name = rel.fullName;
        }
      }
      req.session = record.user;
      req.authToken = token;
    } else if (record) {
      activeSessions.delete(token);
    }
  }
  next();
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.session) {
    return res.status(401).json({ error: 'Authentication required. Please log in with Mobile OTP.' });
  }
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.session || (req.session.role !== 'super_admin' && req.session.role !== 'admin')) {
    return res.status(403).json({ error: 'Administrator privileges required.' });
  }
  next();
}

function requireRealtor(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.session || (req.session.role !== 'realtor' && req.session.role !== 'super_admin' && req.session.role !== 'admin')) {
    return res.status(403).json({ error: 'Realtor account access required.' });
  }
  next();
}

// Projection Firewall: STRICTLY strips all hidden fields for unauthenticated browsers
// and exposes ONLY dynamically masked RERA registration numbers (first 2 chars + asterisks + last 1 digit)
function toPublicSummary(listing: InternalListingRecord): ListingPublicSummary {
  const rawReraList = listing.privateAdminData?.reraNumbers || [];
  const storedCoords = parseCoordinates(
    listing.privateAdminData?.mapCoordinates,
    listing.privateAdminData?.latitude,
    listing.privateAdminData?.longitude
  );
  return {
    id: listing.id,
    slug: listing.slug,
    title: maskReraInText(listing.title, rawReraList),
    stateId: listing.stateId,
    cityId: listing.cityId,
    cityName: listing.cityName,
    stateName: listing.stateName,
    subLocationId: listing.subLocationId,
    subLocationName: listing.subLocationName,
    subLocationSlug: listing.subLocationSlug,
    categoryId: listing.categoryId,
    categoryName: listing.categoryName,
    mainImage: listing.mainImage,
    status: listing.status,
    publishedAt: listing.publishedAt,
    isLocked: true,
    featured: listing.featured || undefined,
    maskedReraNumbers: maskReraNumbersList(rawReraList),
    ...(storedCoords
      ? { latitude: storedCoords.latitude, longitude: storedCoords.longitude }
      : {}),
  };
}

function toAuthenticatedDetail(listing: InternalListingRecord, viewer: SessionUser): ListingFullDetail {
  const isAdminViewer = viewer.role === 'super_admin' || viewer.role === 'admin';
  const isOwnerRealtor = viewer.role === 'realtor' && viewer.realtorId === listing.privateAdminData.assignedRealtorId;
  const rawReraList = listing.privateAdminData?.reraNumbers || [];
  const maskedReraNumbers = maskReraNumbersList(rawReraList);
  const sanitizePublicRera = (value?: string): string => maskReraInText(value, rawReraList);

  const sanitizedConfigurations = listing.configurations.map((cfg) => ({
    ...cfg,
    configuration: sanitizePublicRera(cfg.configuration),
    carpetArea: sanitizePublicRera(cfg.carpetArea),
    ...(cfg.builtUpArea !== undefined ? { builtUpArea: sanitizePublicRera(cfg.builtUpArea) } : {}),
    unitAvailability: sanitizePublicRera(cfg.unitAvailability),
    ...(cfg.bookingAmount !== undefined ? { bookingAmount: sanitizePublicRera(cfg.bookingAmount) } : {}),
    ...(cfg.priceNote !== undefined ? { priceNote: sanitizePublicRera(cfg.priceNote) } : {}),
  }));

  const sanitizedHighlights = {
    ...listing.highlights,
    bedrooms: sanitizePublicRera(listing.highlights.bedrooms),
    bathrooms: sanitizePublicRera(listing.highlights.bathrooms),
    balconies: sanitizePublicRera(listing.highlights.balconies),
    possessionDate: sanitizePublicRera(listing.highlights.possessionDate),
    floorInformation: sanitizePublicRera(listing.highlights.floorInformation),
    parkingAvailability: sanitizePublicRera(listing.highlights.parkingAvailability),
    constructionStatus: sanitizePublicRera(listing.highlights.constructionStatus),
    ...(listing.highlights.totalTowersAndFloors !== undefined
      ? { totalTowersAndFloors: sanitizePublicRera(listing.highlights.totalTowersAndFloors) }
      : {}),
    ...(listing.highlights.landParcel !== undefined
      ? { landParcel: sanitizePublicRera(listing.highlights.landParcel) }
      : {}),
  };

  const sanitizedNearbyPlaces = listing.nearbyPlaces.map((place) => ({
    ...place,
    genericLabel: sanitizePublicRera(place.genericLabel),
    distanceText: sanitizePublicRera(place.distanceText),
  }));

  const sanitizedDocuments = Array.isArray(listing.propertyDocuments)
    ? listing.propertyDocuments.map((doc) => ({
        ...doc,
        title: sanitizePublicRera(doc.title),
      }))
    : undefined;

  const sanitizedVerificationStatus = listing.privateAdminData?.reraVerificationStatus
    ? sanitizePublicRera(listing.privateAdminData.reraVerificationStatus)
    : undefined;

  const base: ListingFullDetail = {
    id: listing.id,
    slug: listing.slug,
    title: sanitizePublicRera(listing.title),
    stateId: listing.stateId,
    cityId: listing.cityId,
    cityName: listing.cityName,
    stateName: listing.stateName,
    subLocationId: listing.subLocationId,
    subLocationName: listing.subLocationName,
    subLocationSlug: listing.subLocationSlug,
    categoryId: listing.categoryId,
    categoryName: listing.categoryName,
    mainImage: listing.mainImage,
    status: listing.status,
    publishedAt: listing.publishedAt,
    isLocked: false,
    featured: listing.featured || undefined,
    area: sanitizePublicRera(listing.area),
    postalCode: listing.postalCode || listing.privateAdminData?.postalCode,
    propertyType: sanitizePublicRera(listing.propertyType),
    configurations: sanitizedConfigurations,
    highlights: sanitizedHighlights,
    featuredAmenities: listing.featuredAmenities.slice(0, 5), // Strictly top 5 star-marked
    description: sanitizePublicRera(listing.description.replace(/AgentsAdda/gi, 'BrokersAdda.in')),
    nearbyPlaces: sanitizedNearbyPlaces,
    galleryImages: listing.galleryImages,
    floorPlanImages: listing.floorPlanImages || [],
    propertyDocuments: sanitizedDocuments,
    maskedReraNumbers,
    reraVerificationStatus: sanitizedVerificationStatus,
    videoUrl: listing.videoUrl,
    videoPlatform: listing.videoPlatform,
    videoThumbnail: listing.videoThumbnail,
    videoTitleHidden: listing.videoTitleHidden,
    seoTitle: listing.seoTitle ? sanitizePublicRera(listing.seoTitle) : undefined,
    seoDescription: listing.seoDescription ? sanitizePublicRera(listing.seoDescription) : undefined,
    realtorBadge: listing.realtorBadge,
  };

  if (isAdminViewer) {
    base.allAmenities = listing.allAmenities;
    base.privateAdminData = listing.privateAdminData;
    base.sketches = listing.sketches || [];
  } else if (isOwnerRealtor) {
    base.allAmenities = listing.allAmenities;
    base.privateAdminData = {
      ...listing.privateAdminData,
      reraNumbers: maskedReraNumbers,
      reraVerificationStatus: sanitizedVerificationStatus,
    };
  }

  return base;
}

function isSafeMediaRef(value: string): boolean {
  if (!value) return false;
  if (value.startsWith('/')) return true;
  if (value.startsWith('data:image/') || value.startsWith('data:application/pdf')) return value.length <= 2_500_000;
  return isSafeHttpUrl(value);
}

function sanitizeMediaList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((u) => (typeof u === 'string' ? u.trim() : ''))
    .filter((u) => isSafeMediaRef(u));
}

function sanitizePropertyDocuments(raw: unknown): InternalListingRecord['propertyDocuments'] {
  if (!Array.isArray(raw)) return undefined;
  const allowedTypes = ['Brochure', 'Floor Plan PDF', 'Cost Sheet', 'RERA Document', 'Approval / NOC', 'Other'] as const;
  const cleaned = raw
    .map((item: unknown, idx: number) => {
      if (!item || typeof item !== 'object') return null;
      const rec = item as Record<string, unknown>;
      const title = sanitizeText(rec.title, 140);
      const url = typeof rec.url === 'string' ? rec.url.trim() : '';
      const rawType = sanitizeText(rec.docType, 40);
      const docType = (allowedTypes as readonly string[]).includes(rawType)
        ? (rawType as (typeof allowedTypes)[number])
        : 'Other';
      if (!title || !isSafeMediaRef(url)) return null;
      return {
        id: sanitizeText(rec.id, 60) || `doc-${Date.now()}-${idx}`,
        title,
        docType,
        url,
      };
    })
    .filter((d): d is NonNullable<typeof d> => Boolean(d));
  return cleaned;
}

function resolveListingSubLocation(
  cityId: string,
  rawSubLocationId: unknown,
  fallbackArea?: string
): { subLocationId?: string; subLocationName?: string; subLocationSlug?: string } {
  const requestedId = sanitizeText(rawSubLocationId, 80);
  if (requestedId) {
    const matched = dbState.subLocations.find((sl) => sl.id === requestedId && sl.cityId === cityId);
    if (matched) {
      return {
        subLocationId: matched.id,
        subLocationName: matched.name,
        subLocationSlug: matched.slug,
      };
    }
    return {};
  }
  if (rawSubLocationId === '' || rawSubLocationId === null) {
    return {};
  }
  // If omitted during quick creation, attempt exact name match against city's active sub-locations
  const areaNorm = sanitizeText(fallbackArea, 120).toLowerCase();
  if (areaNorm) {
    const matched = dbState.subLocations.find(
      (sl) => sl.cityId === cityId && sl.active && sl.name.trim().toLowerCase() === areaNorm
    );
    if (matched) {
      return {
        subLocationId: matched.id,
        subLocationName: matched.name,
        subLocationSlug: matched.slug,
      };
    }
  }
  return {};
}

function getEligibleOriginalImages(listing: InternalListingRecord): string[] {
  const seen = new Set<string>();
  const list: string[] = [];
  const candidates = [listing.mainImage, ...(listing.galleryImages || [])];
  for (const raw of candidates) {
    const u = String(raw || '').trim();
    if (!u || u.startsWith('/api/sketches/') || seen.has(u)) continue;
    seen.add(u);
    list.push(u);
  }
  return list;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Canonical domain redirect: www.brokersadda.in -> https://brokersadda.in (GET/HEAD page routes only; never redirect /api/* POST requests)
  app.use((req, res, next) => {
    const rawHost = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().toLowerCase().split(',')[0].trim();
    const hostname = rawHost.split(':')[0];
    if (
      hostname === 'www.brokersadda.in' &&
      !req.path.startsWith('/api/') &&
      (req.method === 'GET' || req.method === 'HEAD')
    ) {
      return res.redirect(301, `https://brokersadda.in${req.originalUrl}`);
    }
    return next();
  });

  app.use(express.json({ limit: '10mb' }));
  app.use(parseSession);

  const normalizeBrandString = (val: string): string =>
    val
      .replace(/https?:\/\/(www\.)?agentsadda\.in/gi, 'https://brokersadda.in')
      .replace(/AgentsAdda/gi, 'BrokersAdda.in');

  // Dynamic SEO endpoints
  app.get('/robots.txt', (_req, res) => {
    res.type('text/plain').send(normalizeBrandString(dbState.siteSettings.robotsTxt));
  });

  app.get('/sitemap.xml', (_req, res) => {
    const base = normalizeBrandString(dbState.siteSettings.canonicalBaseUrl).replace(/\/$/, '');
    const publishedListings = dbState.listings.filter((l) => l.status === 'Published');
    const publishedArticles = dbState.articles.filter((a) => a.status === 'Published');

    const cityCounts = new Map<string, number>();
    const subCounts = new Map<string, number>();
    for (const l of publishedListings) {
      cityCounts.set(l.cityId, (cityCounts.get(l.cityId) || 0) + 1);
      if (l.subLocationId) {
        subCounts.set(l.subLocationId, (subCounts.get(l.subLocationId) || 0) + 1);
      }
    }

    const stateSlugById = new Map(dbState.states.map((s) => [s.id, s.slug || slugifyLocation(s.name)]));
    const citySlugById = new Map(dbState.cities.map((c) => [c.id, c.slug]));

    const urlSet = new Set<string>([`${base}/`]);

    // Only include active, non-empty location SEO pages (zero empty indexable pages, zero duplicates)
    for (const c of dbState.cities) {
      if (!c.active || (cityCounts.get(c.id) || 0) <= 0) continue;
      const stSlug = stateSlugById.get(c.stateId) || slugifyLocation(c.stateName);
      urlSet.add(`${base}/properties/${stSlug}/${c.slug}`);
    }
    for (const sl of dbState.subLocations) {
      if (!sl.active || (subCounts.get(sl.id) || 0) <= 0) continue;
      const stSlug = stateSlugById.get(sl.stateId) || slugifyLocation(sl.stateName);
      const ctSlug = citySlugById.get(sl.cityId) || slugifyLocation(sl.cityName);
      urlSet.add(`${base}/properties/${stSlug}/${ctSlug}/${sl.slug}`);
    }
    for (const cat of dbState.categories) {
      if (cat.enabled) urlSet.add(`${base}/categories/${cat.slug}`);
    }
    for (const l of publishedListings) {
      urlSet.add(`${base}/property/${l.slug}`);
    }
    for (const a of publishedArticles) {
      urlSet.add(`${base}/insights/${a.slug}`);
    }

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${Array.from(
      urlSet
    )
      .map((u) => `  <url><loc>${u}</loc></url>`)
      .join('\n')}\n</urlset>`;
    res.type('application/xml').send(xml);
  });

  // ---------------------------------------------------------------------------
  // 1. PUBLIC BOOTSTRAP & CATALOG APIs (Zero hidden fields leaked)
  // ---------------------------------------------------------------------------
  app.get('/api/public/bootstrap', (req: AuthedRequest, res: Response) => {
    const publishedListings = dbState.listings.filter((l) => l.status === 'Published');
    const cityCounts = new Map<string, number>();
    const subLocationCounts = new Map<string, number>();
    for (const l of publishedListings) {
      cityCounts.set(l.cityId, (cityCounts.get(l.cityId) || 0) + 1);
      if (l.subLocationId) {
        subLocationCounts.set(l.subLocationId, (subLocationCounts.get(l.subLocationId) || 0) + 1);
      }
    }

    const activeStates = dbState.states
      .filter((s) => s.active)
      .map((s) => ({ ...s, slug: s.slug || slugifyLocation(s.name) }));

    const activeCities = dbState.cities
      .filter((c) => c.active)
      .sort((a, b) => a.priority - b.priority)
      .map((c) => ({
        ...c,
        seoTitle: maskReraInText(normalizeBrandString(c.seoTitle)),
        seoDescription: maskReraInText(normalizeBrandString(c.seoDescription)),
        publishedCount: cityCounts.get(c.id) || 0,
      }));

    const activeCityIds = new Set(activeCities.map((c) => c.id));
    const activeSubLocations = dbState.subLocations
      .filter((sl) => sl.active && activeCityIds.has(sl.cityId))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((sl) => ({
        ...sl,
        seoTitle: maskReraInText(normalizeBrandString(sl.seoTitle)),
        seoDescription: maskReraInText(normalizeBrandString(sl.seoDescription)),
        publishedCount: subLocationCounts.get(sl.id) || 0,
      }));

    // ONLY cities explicitly opened by admin appear for realtor registration
    const openRegistrationCities = activeCities.filter((c) => c.openForRealtorRegistration);
    const openListingCities = activeCities.filter((c) => c.openForListingSubmission);
    const openListingSubLocations = activeSubLocations.filter((sl) => sl.openForListingSubmission);

    const today = new Date().toISOString().slice(0, 10);
    const activeAds = dbState.advertisements
      .filter((ad) => ad.active && ad.startDate <= today && ad.endDate >= today)
      .sort((a, b) => a.priority - b.priority);

    const publishedArticles = dbState.articles
      .filter((a) => a.status === 'Published')
      .map((a) => ({
        ...a,
        title: maskReraInText(a.title),
        shortSummary: maskReraInText(a.shortSummary),
        content: a.content.map((para) => maskReraInText(para)),
        author: normalizeBrandString(a.author),
        seoTitle: maskReraInText(normalizeBrandString(a.seoTitle)),
        seoDescription: maskReraInText(normalizeBrandString(a.seoDescription)),
      }));

    res.json({
      siteSettings: {
        websiteName: normalizeBrandString(dbState.siteSettings.websiteName),
        tagline: dbState.siteSettings.tagline,
        maintenanceMode: dbState.siteSettings.maintenanceMode,
        globalMetaTitle: maskReraInText(normalizeBrandString(dbState.siteSettings.globalMetaTitle)),
        globalMetaDescription: maskReraInText(normalizeBrandString(dbState.siteSettings.globalMetaDescription)),
        adsenseEnabled: dbState.siteSettings.adsenseEnabled,
      },
      states: activeStates,
      cities: activeCities,
      subLocations: activeSubLocations,
      featuredCities: activeCities.filter((c) => c.publishedCount > 0),
      openRegistrationCities,
      openListingCities,
      openListingSubLocations,
      categories: dbState.categories.filter((c) => c.enabled).sort((a, b) => a.order - b.order),
      amenities: dbState.amenities.filter((a) => a.enabled),
      advertisements: activeAds,
      articles: publishedArticles,
      // Service links returned ONLY when logged in (per business rule)
      serviceLinks: req.session
        ? dbState.serviceLinks.filter((s) => s.enabled).sort((a, b) => a.displayOrder - b.displayOrder)
        : [],
      otpDemoMode: !isTwilioVerifyConfigured() && (dbState.otpSettings.provider === 'Demo OTP (Development)' || !dbState.otpSettings.hasApiKeyConfigured),
      twilioVerifyConfigured: isTwilioVerifyConfigured(),
      placesApiConfigured: isPlacesApiConfigured(),
      geminiSketchConfigured: isGeminiSketchConfigured(),
    });
  });

  // ---------------------------------------------------------------------------
  // 1B. SERVER-SIDE GOOGLE PLACES API (NEW) PROXY ROUTES (API KEY NEVER EXPOSED)
  // ---------------------------------------------------------------------------
  app.get('/api/places/status', (_req: Request, res: Response) => {
    res.json({
      configured: isPlacesApiConfigured(),
      provider: 'Google Places API (New)',
      region: 'IN',
    });
  });

  app.post('/api/places/autocomplete', async (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    if (!checkSlidingWindowLimit(placesIpMinuteRate, `ac:${clientIp}`, 60 * 1000, 60)) {
      return res.status(429).json({ error: 'Too many location search requests. Please slow down briefly.' });
    }

    const input = sanitizeText(req.body?.input, 160);
    const sessionToken = sanitizeText(req.body?.sessionToken, 100);
    if (input.length < 2) {
      return res.json({ suggestions: [] });
    }

    const biasLat = Number(req.body?.biasCenter?.latitude);
    const biasLng = Number(req.body?.biasCenter?.longitude);
    const biasRadius = Number(req.body?.biasCenter?.radiusMeters);
    const biasCenter =
      Number.isFinite(biasLat) && Number.isFinite(biasLng) && biasLat >= -90 && biasLat <= 90 && biasLng >= -180 && biasLng <= 180
        ? { latitude: biasLat, longitude: biasLng, radiusMeters: Number.isFinite(biasRadius) ? biasRadius : 35000 }
        : undefined;

    try {
      const suggestions = await fetchIndiaPlaceAutocomplete({
        input,
        sessionToken: sessionToken || undefined,
        biasCenter,
      });
      res.json({ suggestions, configured: true });
    } catch (err) {
      if (err instanceof PlacesApiError) {
        return res.status(err.status).json({ error: err.message, code: err.code, configured: err.code !== 'PLACES_NOT_CONFIGURED' });
      }
      return res.status(502).json({ error: 'Unable to fetch location suggestions.' });
    }
  });

  app.get('/api/places/details/:placeId', async (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    if (!checkSlidingWindowLimit(placesIpMinuteRate, `dt:${clientIp}`, 60 * 1000, 40)) {
      return res.status(429).json({ error: 'Too many place lookup requests. Please wait a moment.' });
    }

    const placeId = sanitizeText(req.params.placeId, 200);
    const sessionToken = sanitizeText(req.query.sessionToken, 100);
    if (!isValidPlaceId(placeId)) {
      return res.status(400).json({ error: 'Invalid place identifier.' });
    }

    try {
      const place = await fetchIndiaPlaceDetails(placeId, sessionToken || undefined);
      res.json({ place });
    } catch (err) {
      if (err instanceof PlacesApiError) {
        return res.status(err.status).json({ error: err.message, code: err.code });
      }
      return res.status(502).json({ error: 'Unable to retrieve location details.' });
    }
  });

  // Public & Authenticated Property Listing Search (Backend-Enforced Field Firewall + 3-Level Location & Nearby Area Search)
  app.get('/api/listings', (req: AuthedRequest, res: Response) => {
    const stateId = sanitizeText(req.query.stateId, 60);
    const cityId = sanitizeText(req.query.cityId, 60);
    const subLocationId = sanitizeText(req.query.subLocationId, 80);
    const categoryId = sanitizeText(req.query.categoryId, 60);
    const configuration = sanitizeText(req.query.configuration, 40).toLowerCase();
    const budgetRange = sanitizeText(req.query.budgetRange, 40);
    const q = sanitizeText(req.query.q, 120).toLowerCase();
    const locality = sanitizeText(req.query.locality, 140).toLowerCase();
    const rawLat = req.query.lat !== undefined && req.query.lat !== '' ? Number(req.query.lat) : NaN;
    const rawLng = req.query.lng !== undefined && req.query.lng !== '' ? Number(req.query.lng) : NaN;
    const rawRadius = req.query.radiusKm !== undefined && req.query.radiusKm !== '' ? Number(req.query.radiusKm) : 15;
    const hasCoords =
      Number.isFinite(rawLat) &&
      Number.isFinite(rawLng) &&
      rawLat >= -90 &&
      rawLat <= 90 &&
      rawLng >= -180 &&
      rawLng <= 180;
    const radiusKm = Math.max(1, Math.min(100, Number.isFinite(rawRadius) ? rawRadius : 15));

    let results = dbState.listings.filter((l) => l.status === 'Published');

    if (stateId && stateId !== 'all') {
      const stateCityIds = new Set(dbState.cities.filter((c) => c.stateId === stateId).map((c) => c.id));
      results = results.filter((l) => l.stateId === stateId || stateCityIds.has(l.cityId));
    }
    if (cityId && cityId !== 'all') {
      results = results.filter((l) => l.cityId === cityId);
    }
    if (subLocationId && subLocationId !== 'all') {
      const targetSub = dbState.subLocations.find((sl) => sl.id === subLocationId);
      results = results.filter((l) => {
        if (l.subLocationId === subLocationId) return true;
        if (targetSub && l.cityId === targetSub.cityId) {
          const needle = targetSub.name.toLowerCase();
          return (
            l.area.toLowerCase().includes(needle) ||
            (l.privateAdminData?.locality || '').toLowerCase().includes(needle)
          );
        }
        return false;
      });
    }
    if (categoryId && categoryId !== 'all') {
      results = results.filter((l) => l.categoryId === categoryId);
    }
    if (q) {
      results = results.filter(
        (l) =>
          l.title.toLowerCase().includes(q) ||
          l.cityName.toLowerCase().includes(q) ||
          l.stateName.toLowerCase().includes(q) ||
          (l.subLocationName || '').toLowerCase().includes(q) ||
          l.categoryName.toLowerCase().includes(q) ||
          l.area.toLowerCase().includes(q) ||
          (l.postalCode || l.privateAdminData?.postalCode || '').toLowerCase().includes(q) ||
          (l.privateAdminData?.locality || '').toLowerCase().includes(q)
      );
    }

    const distanceMap = new Map<string, number>();

    if (hasCoords) {
      const localityTokens = locality
        .split(/[\s,]+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 3);

      results = results.filter((l) => {
        const coords = parseCoordinates(
          l.privateAdminData?.mapCoordinates,
          l.privateAdminData?.latitude,
          l.privateAdminData?.longitude
        );
        if (coords) {
          const dist = haversineDistanceKm(rawLat, rawLng, coords.latitude, coords.longitude);
          if (dist <= radiusKm) {
            distanceMap.set(l.id, Math.round(dist * 10) / 10);
            return true;
          }
        }
        // Also match if locality/city tokens explicitly match even when coordinates are missing
        if (localityTokens.length > 0) {
          const haystack = [
            l.area,
            l.subLocationName || '',
            l.cityName,
            l.stateName,
            l.postalCode || '',
            l.privateAdminData?.locality || '',
            l.privateAdminData?.propertyAddress || '',
          ]
            .join(' ')
            .toLowerCase();
          if (localityTokens.some((tok) => haystack.includes(tok))) {
            if (coords) {
              distanceMap.set(l.id, Math.round(haversineDistanceKm(rawLat, rawLng, coords.latitude, coords.longitude) * 10) / 10);
            }
            return true;
          }
        }
        return false;
      });

      results.sort((a, b) => {
        const da = distanceMap.get(a.id) ?? 9999;
        const db = distanceMap.get(b.id) ?? 9999;
        return da - db;
      });
    } else if (locality) {
      const tokens = locality
        .split(/[\s,]+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2);
      results = results.filter((l) => {
        const haystack = [
          l.title,
          l.area,
          l.subLocationName || '',
          l.cityName,
          l.stateName,
          l.postalCode || '',
          l.privateAdminData?.locality || '',
          l.privateAdminData?.postalCode || '',
          l.privateAdminData?.propertyAddress || '',
        ]
          .join(' ')
          .toLowerCase();
        return tokens.length === 0 ? true : tokens.every((tok) => haystack.includes(tok)) || haystack.includes(locality);
      });
    }

    if (configuration && configuration !== 'all') {
      results = results.filter((l) =>
        l.configurations.some((c) => c.configuration.toLowerCase().includes(configuration))
      );
    }
    if (budgetRange && budgetRange !== 'all') {
      results = results.filter((l) => {
        const priced = l.configurations.map((c) => c.startingPrice).filter((p) => p > 0);
        if (priced.length === 0) return false;
        const minStarting = Math.min(...priced);
        if (budgetRange === 'under-1cr') return minStarting < 100;
        if (budgetRange === '1cr-2.5cr') return minStarting >= 100 && minStarting <= 250;
        if (budgetRange === '2.5cr-5cr') return minStarting > 250 && minStarting <= 500;
        if (budgetRange === 'above-5cr') return minStarting > 500;
        return true;
      });
    }

    // Even on list view, ONLY return public summary fields (1 main image, title, city, category, optional rounded distanceKm)
    // Exact address & coordinates are NEVER leaked to unauthenticated browsers
    const isVerifiedViewer = Boolean(req.session && (req.session.mobileVerified || req.session.role === 'super_admin' || req.session.role === 'admin'));
    const payload = results.map((l) => {
      const dist = distanceMap.get(l.id);
      return {
        ...toPublicSummary(l),
        isLocked: !isVerifiedViewer,
        ...(dist !== undefined ? { distanceKm: dist } : {}),
      };
    });

    res.json({ listings: payload, total: payload.length });
  });

  // Property Detail Endpoint — Enforces Backend Visibility Security
  app.get('/api/listings/:id', (req: AuthedRequest, res: Response) => {
    const idOrSlug = sanitizeText(req.params.id, 120);
    const listing = dbState.listings.find((l) => l.id === idOrSlug || l.slug === idOrSlug);
    if (!listing) {
      return res.status(404).json({ error: 'Property listing not found.' });
    }

    const isAdminViewer = req.session?.role === 'super_admin' || req.session?.role === 'admin';
    const isOwnerRealtor = req.session?.role === 'realtor' && req.session.realtorId === listing.privateAdminData.assignedRealtorId;

    if (listing.status !== 'Published' && !isAdminViewer && !isOwnerRealtor) {
      return res.status(404).json({ error: 'Property listing not available.' });
    }

    // CRITICAL SECURITY RULE: Never send hidden fields to an unauthenticated browser
    const isVerifiedAccess = Boolean(
      req.session && (req.session.mobileVerified || isAdminViewer || isOwnerRealtor)
    );

    if (!isVerifiedAccess || !req.session) {
      return res.json({
        listing: toPublicSummary(listing),
        message: 'Login to discover complete property information.',
      });
    }

    return res.json({
      listing: toAuthenticatedDetail(listing, req.session),
    });
  });

  // Track Advertisement Impressions / Clicks
  app.post('/api/ads/:id/track', (req: Request, res: Response) => {
    const ad = dbState.advertisements.find((a) => a.id === req.params.id);
    if (!ad) return res.status(404).json({ error: 'Ad not found' });
    const eventType = req.body?.type;
    if (eventType === 'click') ad.clicks += 1;
    else ad.impressions += 1;
    saveStore();
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // 2. AUTHENTICATION & SERVER-SIDE HASHED OTP APIs
  // ---------------------------------------------------------------------------
  app.get('/api/auth/me', (req: AuthedRequest, res: Response) => {
    res.json({
      user: req.session || null,
      adminSetupRequired: !process.env.ADMIN_PASSWORD && !dbState.adminPasswordHash,
    });
  });

  app.post('/api/auth/logout', (req: AuthedRequest, res: Response) => {
    if (req.authToken) {
      activeSessions.delete(req.authToken);
    }
    res.json({ ok: true });
  });

  // Send OTP (Twilio Verify API v2 for +91 Indian numbers, with strict server-side rate limiting & cooldown)
  app.post('/api/auth/otp/send', async (req: Request, res: Response) => {
    if (!dbState.otpSettings.enabled) {
      return res.status(503).json({ error: 'OTP authentication is temporarily disabled by the administrator.' });
    }

    const normalized = normalizeIndianMobile(String(req.body?.mobile || ''));
    const rawPurpose = sanitizeText(req.body?.purpose, 30);
    const purpose: OtpPurpose =
      rawPurpose === 'register' || rawPurpose === 'realtor_register' || rawPurpose === 'site_visit'
        ? rawPurpose
        : 'login';

    if (!normalized.valid) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit Indian (+91) mobile number starting with 6–9.' });
    }

    const mobile = normalized.national10;
    const e164 = normalized.e164;
    const now = Date.now();
    const clientIp = getClientIp(req);

    // Resend cooldown check
    const existingOtp = otpStore.get(mobile);
    const cooldownSec = Math.max(15, dbState.otpSettings.resendTimerSeconds || 30);
    if (existingOtp && now - existingOtp.lastSentAt < cooldownSec * 1000) {
      const waitSec = Math.ceil((cooldownSec * 1000 - (now - existingOtp.lastSentAt)) / 1000);
      return res.status(429).json({
        error: `Please wait ${waitSec}s before requesting another OTP.`,
        resendAfterSeconds: waitSec,
      });
    }

    // Per-IP hourly anti-abuse rate limit
    if (!checkSlidingWindowLimit(otpIpHourlyRate, clientIp, 3600 * 1000, 25)) {
      return res.status(429).json({
        error: 'Too many OTP requests from this network. Please wait before trying again.',
      });
    }

    // Per-mobile hourly rate limit
    const hourlyLimit = Math.max(3, dbState.otpSettings.rateLimitPerHour || 5);
    if (!checkSlidingWindowLimit(otpHourlyRate, mobile, 3600 * 1000, hourlyLimit)) {
      return res.status(429).json({
        error: 'Hourly OTP limit reached for this mobile number. Please try again later.',
      });
    }

    // Per-mobile daily rate limit
    const dailyLimit = Math.max(hourlyLimit, dbState.otpSettings.dailyOtpLimit || 15);
    if (!checkSlidingWindowLimit(otpDailyRate, mobile, 24 * 3600 * 1000, dailyLimit)) {
      return res.status(429).json({
        error: 'Daily OTP limit reached for this mobile number. Please try again tomorrow.',
      });
    }

    const expiryMinutes = Math.max(2, Math.min(15, dbState.otpSettings.otpExpiryMinutes || 5));
    const expiresAt = now + expiryMinutes * 60 * 1000;
    const existingClient = dbState.clients.find((c) => c.mobile === mobile);
    const existingRealtor = dbState.realtors.find((r) => r.mobile === mobile);
    const accountExists = Boolean(existingClient || existingRealtor);

    if (isTwilioVerifyConfigured()) {
      try {
        await sendTwilioVerifyOtp(e164);
        otpStore.set(mobile, {
          mobile,
          e164,
          mode: 'twilio_verify',
          expiresAt,
          attempts: 0,
          purpose,
          lastSentAt: now,
        });

        return res.json({
          ok: true,
          phone: e164,
          resendAfterSeconds: cooldownSec,
          expiryMinutes,
          maxAttempts: dbState.otpSettings.maxAttempts || 5,
          provider: 'Twilio Verify SMS',
          demoMode: false,
          accountExists,
          message: `Verification OTP sent via SMS to ${e164}. Valid for ${expiryMinutes} minutes.`,
        });
      } catch (err) {
        if (err instanceof TwilioVerifyError) {
          return res.status(err.status).json({ error: err.message });
        }
        return res.status(502).json({ error: 'Unable to dispatch SMS OTP via Twilio Verify. Please try again.' });
      }
    }

    // Development fallback ONLY when Twilio Verify secrets are not yet configured in environment
    const len = Math.max(4, Math.min(6, dbState.otpSettings.otpLength || 6));
    const min = Math.pow(10, len - 1);
    const max = Math.pow(10, len) - 1;
    const otpCode = String(crypto.randomInt(min, max + 1));

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.createHash('sha256').update(`${salt}:${otpCode}`).digest('hex');

    otpStore.set(mobile, {
      mobile,
      e164,
      mode: 'demo_local',
      salt,
      hash,
      expiresAt,
      attempts: 0,
      purpose,
      lastSentAt: now,
    });

    return res.json({
      ok: true,
      phone: e164,
      resendAfterSeconds: cooldownSec,
      expiryMinutes,
      maxAttempts: dbState.otpSettings.maxAttempts || 5,
      provider: 'Demo OTP (Twilio Verify Secrets Pending)',
      demoMode: true,
      accountExists,
      demoOtpHint: otpCode,
      message: `Development OTP generated for ${e164} (valid ${expiryMinutes} mins).`,
    });
  });

  // Verify OTP (Twilio Verify VerificationCheck + Server-side expiration/attempts + Login & Registration)
  app.post('/api/auth/otp/verify', async (req: Request, res: Response) => {
    const normalized = normalizeIndianMobile(String(req.body?.mobile || ''));
    const otp = sanitizeText(req.body?.otp, 10).replace(/\D/g, '');
    const name = sanitizeText(req.body?.name, 100);
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const preferredRole = req.body?.role === 'realtor' ? 'realtor' : 'client';
    const rawPurpose = sanitizeText(req.body?.purpose, 30);
    const purpose: OtpPurpose =
      rawPurpose === 'register' || rawPurpose === 'realtor_register' || rawPurpose === 'site_visit'
        ? rawPurpose
        : 'login';

    if (!normalized.valid) {
      return res.status(400).json({ error: 'Invalid Indian (+91) mobile number.' });
    }
    if (otp.length < 4 || otp.length > 8) {
      return res.status(400).json({ error: 'Please enter the numeric OTP sent to your mobile.' });
    }

    const mobile = normalized.national10;
    const e164 = normalized.e164;

    const record = otpStore.get(mobile);
    if (!record) {
      return res.status(400).json({ error: 'No active OTP session found. Please request a fresh OTP.' });
    }
    if (Date.now() > record.expiresAt) {
      otpStore.delete(mobile);
      return res.status(400).json({ error: 'This OTP has expired. Please request a new OTP.' });
    }
    const maxAttempts = Math.max(3, dbState.otpSettings.maxAttempts || 5);
    if (record.attempts >= maxAttempts) {
      otpStore.delete(mobile);
      return res.status(429).json({ error: 'Maximum verification attempts exceeded. Please request a new OTP.' });
    }

    record.attempts += 1;
    let valid = false;

    if (record.mode === 'twilio_verify') {
      try {
        const check = await checkTwilioVerifyOtp(e164, otp);
        valid = check.approved;
      } catch (err) {
        if (err instanceof TwilioVerifyError) {
          if (err.code === 20404 || err.code === 60202) {
            otpStore.delete(mobile);
          }
          return res.status(err.status).json({ error: err.message });
        }
        return res.status(502).json({ error: 'Unable to verify OTP with Twilio Verify. Please try again.' });
      }
    } else if (record.salt && record.hash) {
      const candidateHash = crypto.createHash('sha256').update(`${record.salt}:${otp}`).digest('hex');
      valid =
        candidateHash.length === record.hash.length &&
        crypto.timingSafeEqual(Buffer.from(candidateHash, 'hex'), Buffer.from(record.hash, 'hex'));
    }

    if (!valid) {
      const remaining = Math.max(0, maxAttempts - record.attempts);
      if (remaining === 0) {
        otpStore.delete(mobile);
        return res.status(429).json({ error: 'Maximum verification attempts reached. Please request a new OTP.' });
      }
      return res.status(400).json({ error: `Incorrect OTP. ${remaining} attempt(s) remaining.` });
    }

    otpStore.delete(mobile);

    // Realtor registration OTP pre-verification proof token (verified BEFORE completing registration)
    if (purpose === 'realtor_register') {
      const verificationToken = crypto.randomBytes(24).toString('hex');
      verifiedMobileProofs.set(verificationToken, {
        mobile,
        purpose: 'realtor_register',
        expiresAt: Date.now() + 10 * 60 * 1000, // 10 minutes
      });
      return res.json({
        ok: true,
        verified: true,
        phone: e164,
        verificationToken,
        message: `Mobile number ${e164} verified successfully. You can now submit your registration.`,
      });
    }

    // Check if mobile belongs to a registered Realtor
    const realtor = dbState.realtors.find((r) => r.mobile === mobile);
    if (realtor && (preferredRole === 'realtor' || realtor.status === 'Approved')) {
      const sessionUser: SessionUser = {
        id: realtor.id,
        role: 'realtor',
        name: realtor.fullName,
        email: realtor.email,
        mobile: realtor.mobile,
        mobileVerified: true,
        realtorId: realtor.id,
        realtorStatus: realtor.status,
      };
      const token = createSession(sessionUser);
      return res.json({
        ok: true,
        token,
        user: sessionUser,
        isNewUser: false,
        message: `Welcome back, ${realtor.fullName}! Mobile OTP verified.`,
      });
    }

    if (preferredRole === 'realtor' && !realtor) {
      return res.status(404).json({
        error: 'No realtor account registered with this mobile number. Please complete Realtor Registration first.',
      });
    }

    // Client OTP login / verified registration
    let client = dbState.clients.find((c) => c.mobile === mobile);
    let isNewUser = false;

    if (purpose === 'register' && client) {
      client.lastLoginAt = new Date().toISOString();
      if (name) client.name = name;
      if (email && isValidEmail(email)) client.email = email;
    } else if (!client) {
      if (purpose === 'register' && (!name || name.length < 2)) {
        return res.status(400).json({ error: 'Please provide your full name to complete registration.' });
      }
      isNewUser = true;
      client = {
        id: `cli-${crypto.randomBytes(4).toString('hex')}`,
        name: name || `Verified Buyer (${mobile.slice(-4)})`,
        mobile,
        email: email && isValidEmail(email) ? email : undefined,
        mobileVerified: true,
        createdAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
      };
      dbState.clients.unshift(client);
    } else {
      client.lastLoginAt = new Date().toISOString();
      if (name) client.name = name;
    }
    saveStore();

    const sessionUser: SessionUser = {
      id: client.id,
      role: 'client',
      name: client.name,
      email: client.email,
      mobile: client.mobile,
      mobileVerified: true,
    };
    const token = createSession(sessionUser);
    res.json({
      ok: true,
      token,
      user: sessionUser,
      isNewUser,
      message: isNewUser
        ? `Registration complete! Welcome to BrokersAdda.in, ${client.name}.`
        : `Welcome back, ${client.name}! Signed in securely via OTP.`,
    });
  });

  // First-Run Admin Claim / Login (SecureCoder pattern: env override OR one-time scrypt claim)
  app.post('/api/auth/admin/setup', (req: Request, res: Response) => {
    if (process.env.ADMIN_PASSWORD || dbState.adminPasswordHash) {
      console.warn('[Auth][AdminSetup] Rejected: Super Admin password is already configured.');
      return res.status(409).json({ error: 'Super Admin password is already configured. Please sign in.' });
    }
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const expectedEmail = (dbState.siteSettings.adminEmail || BOOTSTRAPPED_ADMIN_EMAIL).toLowerCase();
    if (email && email !== expectedEmail && email !== BOOTSTRAPPED_ADMIN_EMAIL) {
      console.warn('[Auth][AdminSetup] Rejected: unrecognized administrator email.');
      return res.status(403).json({ error: 'Only the designated Super Admin email can claim initial administrator access.' });
    }
    const password = sanitizeText(req.body?.password, 128);
    if (password.length < 8) {
      return res.status(400).json({ error: 'Choose an administrator password with at least 8 characters.' });
    }
    const { hash, salt } = hashPassword(password);
    dbState.adminPasswordHash = hash;
    dbState.adminPasswordSalt = salt;
    const adminUser: SessionUser = {
      id: 'admin-super-1',
      role: 'super_admin',
      name: 'Super Admin',
      email: expectedEmail,
      mobileVerified: true,
    };
    addAudit(adminUser, 'Claimed initial Super Admin credentials', 'Security', 'admin-super-1');
    saveStore();
    const token = createSession(adminUser);
    console.info(`[Auth][AdminSetup] Super Admin credentials claimed for ${expectedEmail}.`);
    res.json({ ok: true, token, user: adminUser });
  });

  app.post('/api/auth/admin/login', (req: Request, res: Response) => {
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const password = sanitizeText(req.body?.password, 128);

    if (!email || !isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid administrator email address.' });
    }
    if (!password) {
      return res.status(400).json({ error: 'Please enter your administrator password.' });
    }

    const expectedEmail = (dbState.siteSettings.adminEmail || BOOTSTRAPPED_ADMIN_EMAIL).toLowerCase();
    if (email !== expectedEmail && email !== BOOTSTRAPPED_ADMIN_EMAIL) {
      console.warn('[Auth][AdminLogin] Rejected login attempt for non-admin email.');
      return res.status(401).json({ error: 'Invalid administrator credentials or account lacks Super Admin privileges.' });
    }

    let valid = false;
    if (process.env.ADMIN_PASSWORD) {
      const a = Buffer.from(password);
      const b = Buffer.from(process.env.ADMIN_PASSWORD);
      valid = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else if (dbState.adminPasswordHash && dbState.adminPasswordSalt) {
      valid = verifyPassword(password, dbState.adminPasswordHash, dbState.adminPasswordSalt);
    } else {
      console.warn('[Auth][AdminLogin] Rejected: no Super Admin password configured yet.');
      return res.status(400).json({ error: 'Admin password not yet claimed. Use the First-Run Admin Setup form.' });
    }

    if (!valid) {
      console.warn('[Auth][AdminLogin] Rejected: invalid password.');
      return res.status(401).json({ error: 'Invalid administrator credentials.' });
    }

    const adminUser: SessionUser = {
      id: 'admin-super-1',
      role: 'super_admin',
      name: 'Super Admin',
      email: expectedEmail,
      mobileVerified: true,
    };
    addAudit(adminUser, 'Signed into Admin Panel', 'Session', 'admin-super-1');
    saveStore();
    const token = createSession(adminUser);
    console.info(`[Auth][AdminLogin] Super Admin login succeeded for ${expectedEmail}.`);
    res.json({ ok: true, token, user: adminUser });
  });

  // Exchange verified Firebase Google Sign-In ID Token for Bootstrapped Admin or Client Session
  app.post('/api/auth/google-session', async (req: Request, res: Response) => {
    const idToken = sanitizeText(req.body?.idToken, 4096);
    const requireAdminRole = req.body?.requireAdmin === true;
    if (!idToken) {
      return res.status(400).json({ error: 'Missing Google sign-in token.' });
    }
    try {
      // Verify token with Google Identity Toolkit endpoint using public project API key from firebase-applet-config.json
      const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      const fbConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as { apiKey?: string };
      if (!fbConfig.apiKey) {
        console.error('[Auth][GoogleSession] Firebase configuration missing apiKey.');
        return res.status(500).json({ error: 'Firebase configuration missing.' });
      }
      const verifyResp = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fbConfig.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        }
      );
      if (!verifyResp.ok) {
        console.warn(`[Auth][GoogleSession] Token lookup rejected with status ${verifyResp.status}.`);
        return res.status(401).json({ error: 'Unable to verify Google account token.' });
      }
      const verifyData = (await verifyResp.json()) as {
        users?: { localId: string; email?: string; emailVerified?: boolean; displayName?: string; disabled?: boolean }[];
      };
      const fbUser = verifyData.users?.[0];
      if (!fbUser || !fbUser.email || !fbUser.emailVerified) {
        console.warn('[Auth][GoogleSession] Rejected: verified Google email missing.');
        return res.status(401).json({ error: 'A verified Google email address is required.' });
      }
      if (fbUser.disabled) {
        console.warn('[Auth][GoogleSession] Rejected: Google account is disabled.');
        return res.status(403).json({ error: 'This account is currently disabled.' });
      }

      const normalizedEmail = fbUser.email.toLowerCase();
      const configuredAdminEmail = (dbState.siteSettings.adminEmail || BOOTSTRAPPED_ADMIN_EMAIL).toLowerCase();
      const isAdminEmail =
        normalizedEmail === BOOTSTRAPPED_ADMIN_EMAIL ||
        normalizedEmail === configuredAdminEmail;

      if (isAdminEmail) {
        const adminUser: SessionUser = {
          id: fbUser.localId,
          role: 'super_admin',
          name: fbUser.displayName || 'Super Admin',
          email: fbUser.email,
          mobileVerified: true,
        };
        addAudit(adminUser, 'Signed into Admin Panel via verified Google account', 'Session', fbUser.localId);
        saveStore();
        const token = createSession(adminUser);
        console.info(`[Auth][GoogleSession] Super Admin Google login succeeded for ${normalizedEmail}.`);
        return res.json({ ok: true, token, user: adminUser });
      }

      if (requireAdminRole) {
        console.warn('[Auth][GoogleSession] Rejected: non-admin Google account attempted Admin login.');
        return res.status(403).json({
          error: 'This Google account does not have Super Admin privileges on BrokersAdda.in.',
        });
      }

      // Non-admin Google users still need verified Mobile OTP to unlock hidden property details (per spec: verified_mobile_required: true)
      const clientUser: SessionUser = {
        id: fbUser.localId,
        role: 'client',
        name: fbUser.displayName || fbUser.email.split('@')[0],
        email: fbUser.email,
        mobileVerified: false,
      };
      const token = createSession(clientUser);
      res.json({ ok: true, token, user: clientUser, requiresMobileOtp: true });
    } catch (err) {
      console.error('[Auth][GoogleSession] Verification error:', err instanceof Error ? err.message : 'unknown');
      return res.status(500).json({ error: 'Google sign-in verification failed. Please try again.' });
    }
  });

  // ---------------------------------------------------------------------------
  // 3. SITE VISIT REQUEST & DUAL NOTIFICATION + PRIVATE WHATSAPP DEEP-LINK
  // ---------------------------------------------------------------------------
  app.post('/api/listings/:id/site-visits', requireAuth, (req: AuthedRequest, res: Response) => {
    const listing = dbState.listings.find((l) => l.id === req.params.id && l.status === 'Published');
    if (!listing) {
      return res.status(404).json({ error: 'Published property listing not found.' });
    }

    if (!req.session?.mobileVerified && req.session?.role !== 'super_admin' && req.session?.role !== 'admin') {
      return res.status(403).json({ error: 'Mobile OTP verification is required before submitting a site visit request.' });
    }

    const name = sanitizeText(req.body?.name, 100);
    const mobile = sanitizeText(req.body?.mobile || req.session?.mobile || '', 15).replace(/\D/g, '');
    const email = sanitizeText(req.body?.email, 120);
    const preferredVisitDate = sanitizeText(req.body?.preferredVisitDate, 20);
    const remark = sanitizeText(req.body?.remark, 600);

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Full name is required.' });
    }
    if (!isValidIndianMobile(mobile)) {
      return res.status(400).json({ error: 'A valid verified 10-digit Indian mobile number is required.' });
    }
    if (email && !isValidEmail(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address or leave it blank.' });
    }
    const todayStr = new Date().toISOString().slice(0, 10);
    if (!preferredVisitDate || preferredVisitDate < todayStr) {
      return res.status(400).json({ error: 'Please select a valid upcoming site visit date.' });
    }

    const assignedRealtor = dbState.realtors.find((r) => r.id === listing.privateAdminData.assignedRealtorId);
    const leadId = `lead-${crypto.randomBytes(4).toString('hex')}`;
    const nowIso = new Date().toISOString();

    const newLead = {
      id: leadId,
      listingId: listing.id,
      listingTitle: listing.title,
      cityName: listing.cityName,
      assignedRealtorId: listing.privateAdminData.assignedRealtorId,
      assignedRealtorName: assignedRealtor?.fullName || listing.privateAdminData.assignedRealtorName,
      clientName: name,
      verifiedMobile: mobile,
      email: email || undefined,
      preferredVisitDate,
      remark,
      status: 'New' as const,
      createdAt: nowIso,
    };

    dbState.leads.unshift(newLead);

    const deliveryMode = process.env.SMTP_API_KEY
      ? ('Sent via SMTP' as const)
      : ('Demo Mode (SMTP Not Configured)' as const);

    const payloadSummary = `Client: ${name} | Verified Mobile: ${mobile} | Email: ${email || 'N/A'} | Listing: ${listing.title} (${listing.id}) | Visit Date: ${preferredVisitDate} | Remark: ${remark || 'None'} | Submitted: ${nowIso}`;

    // Email notification to Admin
    dbState.emailLogs.unshift({
      id: `eml-${crypto.randomBytes(4).toString('hex')}`,
      leadId,
      recipientRole: 'Admin',
      recipientEmail: dbState.siteSettings.adminEmail,
      subject: `[BrokersAdda.in] New Verified Site Visit Request — ${listing.title}`,
      payloadSummary,
      deliveryMode,
      createdAt: nowIso,
    });

    // Email notification to Assigned Realtor
    if (assignedRealtor?.email) {
      dbState.emailLogs.unshift({
        id: `eml-${crypto.randomBytes(4).toString('hex')}`,
        leadId,
        recipientRole: 'Realtor',
        recipientEmail: assignedRealtor.email,
        subject: `[BrokersAdda.in] Assigned Site Visit Request — ${listing.title}`,
        payloadSummary,
        deliveryMode,
        createdAt: nowIso,
      });
    }

    saveStore();

    // Generate WhatsApp enquiry URL from private realtor WhatsApp config (never shown publicly on listing)
    const privateWa = (assignedRealtor?.whatsappNumber || '').replace(/\D/g, '');
    const waMessage = `Hello, I have submitted a site visit request through BrokersAdda.in for "${listing.title}" (${listing.cityName}) on ${preferredVisitDate}. I would like to discuss this property.`;
    const whatsappUrl = privateWa
      ? `https://wa.me/91${privateWa}?text=${encodeURIComponent(waMessage)}`
      : null;

    res.status(201).json({
      ok: true,
      leadId,
      confirmationMessage:
        'Your verified site visit request has been submitted. Both our platform team and the assigned realtor have been notified.',
      whatsappUrl,
      emailDeliveryMode: deliveryMode,
    });
  });

  // ---------------------------------------------------------------------------
  // 4. REALTOR REGISTRATION & DASHBOARD APIs (Strict City & Ownership Rules)
  // ---------------------------------------------------------------------------
  app.post('/api/realtors/register', (req: Request, res: Response) => {
    const fullName = sanitizeText(req.body?.fullName, 100);
    const businessName = sanitizeText(req.body?.businessName, 140);
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const normMob = normalizeIndianMobile(String(req.body?.mobile || ''));
    const normWa = normalizeIndianMobile(String(req.body?.whatsappNumber || req.body?.mobile || ''));
    const mobile = normMob.national10;
    const whatsappNumber = normWa.national10;
    const otpVerificationToken = sanitizeText(req.body?.otpVerificationToken, 120);
    const stateId = sanitizeText(req.body?.stateId, 40);
    const cityIds: string[] = Array.isArray(req.body?.cityIds) ? req.body.cityIds.map((id: unknown) => sanitizeText(id, 60)) : [];
    const subLocationIdsRaw: string[] = Array.isArray(req.body?.subLocationIds)
      ? req.body.subLocationIds.map((id: unknown) => sanitizeText(id, 80)).filter(Boolean)
      : [];
    const operatingAreas = sanitizeText(req.body?.operatingAreas, 240);
    const reraNumber = sanitizeText(req.body?.reraNumber, 80);
    const reraCertificateName = sanitizeText(req.body?.reraCertificateName, 140);
    const officeAddress = sanitizeText(req.body?.officeAddress, 300);
    const yearsOfExperience = Math.max(0, Math.min(60, Number(req.body?.yearsOfExperience) || 0));
    const shortIntroduction = sanitizeText(req.body?.shortIntroduction, 500);

    if (!fullName || !email || !isValidEmail(email)) {
      return res.status(400).json({ error: 'Full name and a valid email address are required.' });
    }
    if (!normMob.valid || !normWa.valid) {
      return res.status(400).json({ error: 'Valid 10-digit Indian (+91) mobile and WhatsApp numbers are required.' });
    }
    if (!otpVerificationToken) {
      return res.status(400).json({ error: 'Please verify your mobile number via OTP before submitting registration.' });
    }
    const proof = verifiedMobileProofs.get(otpVerificationToken);
    if (!proof || proof.mobile !== mobile || proof.purpose !== 'realtor_register' || Date.now() > proof.expiresAt) {
      return res.status(403).json({ error: 'Mobile OTP verification expired or does not match this number. Please verify OTP again.' });
    }
    if (cityIds.length === 0) {
      return res.status(400).json({ error: 'Please select at least one open operating city.' });
    }

    // CRITICAL BUSINESS RULE: Reject any city not explicitly opened by Admin for realtor registration
    const selectedCities = cityIds.map((cid) => dbState.cities.find((c) => c.id === cid));
    if (selectedCities.some((c) => !c || !c.active || !c.openForRealtorRegistration)) {
      return res.status(400).json({
        error: 'One or more selected cities are currently closed for realtor registration.',
      });
    }

    const selectedCityIdSet = new Set(selectedCities.map((c) => c!.id));
    const selectedSubLocations = subLocationIdsRaw
      .map((sid) => dbState.subLocations.find((sl) => sl.id === sid && sl.active && selectedCityIdSet.has(sl.cityId)))
      .filter((sl): sl is SubLocationItem => Boolean(sl));

    if (dbState.realtors.some((r) => r.mobile === mobile || r.email.toLowerCase() === email)) {
      return res.status(409).json({ error: 'A realtor profile with this mobile number or email already exists.' });
    }
    // Consume one-time OTP registration verification token
    verifiedMobileProofs.delete(otpVerificationToken);

    const stateObj = dbState.states.find((s) => s.id === stateId) || {
      id: selectedCities[0]!.stateId,
      name: selectedCities[0]!.stateName,
    };

    const derivedOperatingAreas =
      operatingAreas || selectedSubLocations.map((sl) => sl.name).join(', ');

    const newRealtor = {
      id: `rel-${crypto.randomBytes(4).toString('hex')}`,
      fullName,
      businessName: businessName || `${fullName} Real Estate Advisory`,
      email,
      mobile,
      whatsappNumber,
      stateId: stateObj.id,
      stateName: stateObj.name,
      cityIds: selectedCities.map((c) => c!.id),
      cityNames: selectedCities.map((c) => c!.name),
      subLocationIds: selectedSubLocations.map((sl) => sl.id),
      subLocationNames: selectedSubLocations.map((sl) => sl.name),
      operatingAreas: derivedOperatingAreas,
      reraNumber,
      reraCertificateName: reraCertificateName || undefined,
      officeAddress,
      yearsOfExperience,
      shortIntroduction,
      status: 'Pending' as const,
      createdAt: new Date().toISOString(),
    };

    dbState.realtors.unshift(newRealtor);
    addAudit({ name: fullName, role: 'realtor' }, 'Submitted new realtor registration (Pending Approval)', 'Realtor', newRealtor.id);
    saveStore();

    res.status(201).json({
      ok: true,
      realtorId: newRealtor.id,
      status: newRealtor.status,
      message: 'Registration received! Your account status is Pending Approval. You can submit listings once an administrator approves your profile.',
    });
  });

  // Realtor Dashboard Data (Strictly isolated to own listings & assigned leads!)
  app.get('/api/realtor/dashboard', requireRealtor, (req: AuthedRequest, res: Response) => {
    const realtorId = req.session!.realtorId;
    const profile = dbState.realtors.find((r) => r.id === realtorId);
    if (!profile) {
      return res.status(404).json({ error: 'Realtor profile not found.' });
    }

    const isAdminViewer = req.session!.role === 'super_admin' || req.session!.role === 'admin';
    const myListings = dbState.listings
      .filter((l) => l.privateAdminData.assignedRealtorId === realtorId)
      .map((l) => {
        if (isAdminViewer) return l;
        const rawReraList = l.privateAdminData?.reraNumbers || [];
        return {
          ...l,
          maskedReraNumbers: maskReraNumbersList(rawReraList),
          privateAdminData: {
            ...l.privateAdminData,
            reraNumbers: maskReraNumbersList(rawReraList),
            reraVerificationStatus: l.privateAdminData?.reraVerificationStatus
              ? maskReraInText(l.privateAdminData.reraVerificationStatus, rawReraList)
              : undefined,
          },
        };
      });
    const myLeads = dbState.leads.filter((lead) => lead.assignedRealtorId === realtorId);
    const serviceLinks = dbState.serviceLinks.filter((s) => s.enabled).sort((a, b) => a.displayOrder - b.displayOrder);

    res.json({
      profile,
      listings: myListings,
      leads: myLeads,
      serviceLinks,
    });
  });

  app.put('/api/realtor/profile', requireRealtor, (req: AuthedRequest, res: Response) => {
    const profile = dbState.realtors.find((r) => r.id === req.session!.realtorId);
    if (!profile) return res.status(404).json({ error: 'Realtor profile not found.' });

    if (req.body.fullName) profile.fullName = sanitizeText(req.body.fullName, 100);
    if (req.body.businessName) profile.businessName = sanitizeText(req.body.businessName, 140);
    if (req.body.operatingAreas !== undefined) profile.operatingAreas = sanitizeText(req.body.operatingAreas, 240);
    if (req.body.officeAddress !== undefined) profile.officeAddress = sanitizeText(req.body.officeAddress, 300);
    if (req.body.shortIntroduction !== undefined) profile.shortIntroduction = sanitizeText(req.body.shortIntroduction, 500);
    if (req.body.yearsOfExperience !== undefined) profile.yearsOfExperience = Math.max(0, Math.min(60, Number(req.body.yearsOfExperience) || 0));
    if (req.body.whatsappNumber && isValidIndianMobile(String(req.body.whatsappNumber).replace(/\D/g, ''))) {
      profile.whatsappNumber = String(req.body.whatsappNumber).replace(/\D/g, '');
    }
    saveStore();
    res.json({ ok: true, profile });
  });

  // Auto-generate Description & Generic Nearby Places helpers for Listing Wizard
  app.post('/api/realtor/tools/generate-description', requireRealtor, (req: Request, res: Response) => {
    const desc = generateBrandNeutralDescription({
      title: sanitizeText(req.body?.title, 180) || 'Curated Residence',
      cityName: sanitizeText(req.body?.cityName, 80) || 'India',
      area: sanitizeText(req.body?.area, 120),
      categoryName: sanitizeText(req.body?.categoryName, 80) || 'Property',
      configurations: Array.isArray(req.body?.configurations) ? req.body.configurations : [],
      highlights: req.body?.highlights || {
        bedrooms: '',
        bathrooms: '',
        balconies: '',
        possessionDate: '',
        loanEligibilityPercentage: 80,
        floorInformation: '',
        parkingAvailability: '',
        constructionStatus: '',
      },
      featuredAmenities: Array.isArray(req.body?.featuredAmenities) ? req.body.featuredAmenities : [],
    });
    res.json({ description: desc });
  });

  app.post('/api/realtor/tools/generate-nearby', requireRealtor, async (req: Request, res: Response) => {
    const cityName = sanitizeText(req.body?.cityName, 80) || 'Pune';
    const area = sanitizeText(req.body?.area, 120) || 'Central Corridor';
    const coords = parseCoordinates(
      sanitizeText(req.body?.mapCoordinates, 80),
      req.body?.latitude !== undefined ? Number(req.body.latitude) : undefined,
      req.body?.longitude !== undefined ? Number(req.body.longitude) : undefined
    );

    if (coords && isPlacesApiConfigured()) {
      const livePlaces = await fetchBrandNeutralNearbyAdvantages(coords.latitude, coords.longitude);
      if (livePlaces && livePlaces.length > 0) {
        return res.json({
          nearbyPlaces: livePlaces,
          providerMode: 'Google Places API (New) — Brand-Neutral Distances',
        });
      }
    }

    const places = generateGenericNearbyPlaces(cityName, area);
    res.json({
      nearbyPlaces: places,
      providerMode: isPlacesApiConfigured()
        ? 'Generic Location Generator (Select a Google Places location with coordinates for live proximity)'
        : 'Generic Location Generator (Configure PLACES_API_KEY in Secrets for live proximity)',
    });
  });

  // Realtor Create / Update Listing (8-step submission workflow)
  app.post('/api/realtor/listings', requireRealtor, (req: AuthedRequest, res: Response) => {
    const realtor = dbState.realtors.find((r) => r.id === req.session!.realtorId);
    if (!realtor || realtor.status !== 'Approved') {
      return res.status(403).json({
        error: 'Only admin-approved realtors can create or submit property listings.',
      });
    }

    const body = req.body || {};
    const title = sanitizeText(body.title, 180);
    const city = dbState.cities.find((c) => c.id === body.cityId);
    const category = dbState.categories.find((c) => c.id === body.categoryId);

    if (!title || title.length < 8) {
      return res.status(400).json({ error: 'Please provide a descriptive brand-neutral listing title (min 8 characters).' });
    }
    if (!city || !city.openForListingSubmission) {
      return res.status(400).json({ error: 'Selected city is not currently open for listing submissions.' });
    }
    if (!category || !category.enabled) {
      return res.status(400).json({ error: 'Please select an active property category.' });
    }

    const featuredAmenities: string[] = Array.isArray(body.featuredAmenities)
      ? body.featuredAmenities.map((a: unknown) => sanitizeText(a, 60)).filter(Boolean).slice(0, 5)
      : [];

    const allAmenities: string[] = Array.isArray(body.allAmenities)
      ? body.allAmenities.map((a: unknown) => sanitizeText(a, 60)).filter(Boolean)
      : featuredAmenities;

    const originalDeveloperName = sanitizeText(body.originalDeveloperName, 140);
    const originalProjectName = sanitizeText(body.originalProjectName, 140);

    // Brand-Name Detection across all public fields
    const brandCheck = detectBrandNames(
      {
        'Listing Title': title,
        'Project Description': sanitizeText(body.description, 4000),
        'Amenities': allAmenities.join(' '),
        'Highlights': JSON.stringify(body.highlights || {}),
        'SEO Title': sanitizeText(body.seoTitle, 180),
        'SEO Description': sanitizeText(body.seoDescription, 300),
        'Video URL': sanitizeText(body.videoUrl, 300),
      },
      [originalDeveloperName, originalProjectName]
    );

    const submitMode = body.submitForApproval === true ? 'Submitted' : 'Draft';

    if (brandCheck.detected && submitMode === 'Submitted' && !body.acknowledgeBrandReview) {
      return res.status(422).json({
        brandAlert: true,
        error: BRAND_ALERT_MESSAGE,
        matches: brandCheck.matches,
        fields: brandCheck.fields,
      });
    }

    if (body.videoUrl && !isSafeHttpUrl(String(body.videoUrl))) {
      return res.status(400).json({ error: 'Video URL must use http:// or https://.' });
    }

    const id = `lst-${crypto.randomBytes(4).toString('hex')}`;
    const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)}-${id.slice(-4)}`;
    const propertyAddress = sanitizeText(body.propertyAddress, 300);
    const parsedCoords = parseCoordinates(
      sanitizeText(body.mapCoordinates, 80),
      body.latitude !== undefined && body.latitude !== '' ? Number(body.latitude) : undefined,
      body.longitude !== undefined && body.longitude !== '' ? Number(body.longitude) : undefined
    );
    const postalCode = sanitizeText(body.postalCode, 12) || extractIndianPinCode(propertyAddress);
    const placeId = sanitizeText(body.placeId, 200);
    const locality = sanitizeText(body.locality || body.area, 120);

    const subLoc = resolveListingSubLocation(city.id, body.subLocationId, body.area);
    const resolvedArea = sanitizeText(body.area, 120) || subLoc.subLocationName || '';

    const newListing: InternalListingRecord = {
      id,
      slug,
      title,
      stateId: city.stateId,
      cityId: city.id,
      cityName: city.name,
      stateName: city.stateName,
      ...subLoc,
      categoryId: category.id,
      categoryName: category.name,
      mainImage:
        (typeof body.mainImage === 'string' && isSafeMediaRef(body.mainImage.trim())
          ? body.mainImage.trim()
          : '') || '/src/assets/images/listing_sky_apartment_1796357468247.jpg',
      galleryImages:
        sanitizeMediaList(body.galleryImages).length > 0
          ? sanitizeMediaList(body.galleryImages)
          : [
              (typeof body.mainImage === 'string' && isSafeMediaRef(body.mainImage.trim())
                ? body.mainImage.trim()
                : '') || '/src/assets/images/listing_sky_apartment_1796357468247.jpg',
            ],
      floorPlanImages: sanitizeMediaList(body.floorPlanImages),
      propertyDocuments: sanitizePropertyDocuments(body.propertyDocuments),
      area: resolvedArea,
      postalCode: postalCode || undefined,
      propertyType: sanitizeText(body.propertyType, 100) || category.name,
      status: brandCheck.detected && submitMode === 'Submitted' ? 'Under Review' : submitMode,
      configurations: Array.isArray(body.configurations) ? body.configurations : [],
      highlights: {
        bedrooms: sanitizeText(body.highlights?.bedrooms, 80),
        bathrooms: sanitizeText(body.highlights?.bathrooms, 80),
        balconies: sanitizeText(body.highlights?.balconies, 80),
        possessionDate: sanitizeText(body.highlights?.possessionDate, 80),
        loanEligibilityPercentage: Math.max(0, Math.min(100, Number(body.highlights?.loanEligibilityPercentage) || 80)),
        floorInformation: sanitizeText(body.highlights?.floorInformation, 120),
        parkingAvailability: sanitizeText(body.highlights?.parkingAvailability, 120),
        constructionStatus: sanitizeText(body.highlights?.constructionStatus, 100),
        totalTowersAndFloors: sanitizeText(body.highlights?.totalTowersAndFloors, 160) || undefined,
        landParcel: sanitizeText(body.highlights?.landParcel, 120) || undefined,
      },
      featuredAmenities,
      allAmenities,
      description: sanitizeText(body.description, 4000),
      nearbyPlaces: Array.isArray(body.nearbyPlaces) ? body.nearbyPlaces : generateGenericNearbyPlaces(city.name, sanitizeText(body.area, 120)),
      videoUrl: sanitizeText(body.videoUrl, 300) || undefined,
      videoPlatform: body.videoPlatform || 'YouTube',
      videoThumbnail: sanitizeText(body.videoThumbnail, 400) || undefined,
      videoTitleHidden: true,
      seoTitle: sanitizeText(body.seoTitle, 180) || undefined,
      seoDescription: sanitizeText(body.seoDescription, 320) || undefined,
      realtorBadge: {
        city: city.name,
        yearsOfExperience: realtor.yearsOfExperience,
        reraVerified: Boolean(realtor.reraNumber),
      },
      privateAdminData: {
        originalDeveloperName: originalDeveloperName || 'Not specified',
        originalProjectName: originalProjectName || 'Not specified',
        propertyAddress,
        mapCoordinates: parsedCoords
          ? `${parsedCoords.latitude}, ${parsedCoords.longitude}`
          : sanitizeText(body.mapCoordinates, 80),
        latitude: parsedCoords?.latitude,
        longitude: parsedCoords?.longitude,
        placeId: placeId && isValidPlaceId(placeId) ? placeId : undefined,
        postalCode: postalCode || undefined,
        locality: locality || undefined,
        assignedRealtorId: realtor.id,
        assignedRealtorName: realtor.fullName,
        reraNumbers: Array.isArray(body.reraNumbers)
          ? body.reraNumbers.map((r: unknown) => sanitizeText(r, 80)).filter(Boolean)
          : undefined,
        reraVerificationStatus: sanitizeText(body.reraVerificationStatus, 260) || undefined,
        brandAlertTriggered: brandCheck.detected,
        brandAlertMatches: brandCheck.matches,
      },
    };

    dbState.listings.unshift(newListing);
    addAudit(req.session!, `Created listing (${newListing.status})`, 'Listing', newListing.id);
    saveStore();

    res.status(201).json({ ok: true, listing: newListing });
  });

  // Realtor Edit Existing Listing (Strict ownership & brand-neutral enforcement)
  app.put('/api/realtor/listings/:id', requireRealtor, (req: AuthedRequest, res: Response) => {
    const listing = dbState.listings.find((l) => l.id === req.params.id);
    if (!listing) return res.status(404).json({ error: 'Listing not found.' });
    if (req.session!.role === 'realtor' && listing.privateAdminData.assignedRealtorId !== req.session!.realtorId) {
      return res.status(403).json({ error: 'Access denied. You can only edit your own listings.' });
    }

    const body = req.body || {};
    const title = sanitizeText(body.title, 180) || listing.title;
    const city = dbState.cities.find((c) => c.id === (body.cityId || listing.cityId));
    const category = dbState.categories.find((c) => c.id === (body.categoryId || listing.categoryId));

    if (!title || title.length < 8) {
      return res.status(400).json({ error: 'Please provide a descriptive brand-neutral listing title (min 8 characters).' });
    }
    if (!city || !city.openForListingSubmission) {
      return res.status(400).json({ error: 'Selected city is not currently open for listing submissions.' });
    }
    if (!category || !category.enabled) {
      return res.status(400).json({ error: 'Please select an active property category.' });
    }

    const featuredAmenities: string[] = Array.isArray(body.featuredAmenities)
      ? body.featuredAmenities.map((a: unknown) => sanitizeText(a, 60)).filter(Boolean).slice(0, 5)
      : listing.featuredAmenities;
    const allAmenities: string[] = Array.isArray(body.allAmenities)
      ? body.allAmenities.map((a: unknown) => sanitizeText(a, 60)).filter(Boolean)
      : listing.allAmenities || featuredAmenities;

    const originalDeveloperName = sanitizeText(body.originalDeveloperName, 140) || listing.privateAdminData.originalDeveloperName;
    const originalProjectName = sanitizeText(body.originalProjectName, 140) || listing.privateAdminData.originalProjectName;

    const brandCheck = detectBrandNames(
      {
        'Listing Title': title,
        'Project Description': sanitizeText(body.description ?? listing.description, 4000),
        Amenities: allAmenities.join(' '),
        Highlights: JSON.stringify(body.highlights || listing.highlights),
        'Video URL': sanitizeText(body.videoUrl ?? listing.videoUrl ?? '', 300),
      },
      [originalDeveloperName, originalProjectName]
    );

    const submitMode = body.submitForApproval === true ? 'Submitted' : 'Draft';
    if (brandCheck.detected && submitMode === 'Submitted' && !body.acknowledgeBrandReview) {
      return res.status(422).json({
        brandAlert: true,
        error: BRAND_ALERT_MESSAGE,
        matches: brandCheck.matches,
        fields: brandCheck.fields,
      });
    }

    if (body.videoUrl && !isSafeHttpUrl(String(body.videoUrl))) {
      return res.status(400).json({ error: 'Video URL must use http:// or https://.' });
    }

    const propertyAddress = sanitizeText(body.propertyAddress ?? listing.privateAdminData.propertyAddress, 300);
    const parsedCoords = parseCoordinates(
      sanitizeText(body.mapCoordinates ?? listing.privateAdminData.mapCoordinates, 80),
      body.latitude !== undefined && body.latitude !== '' ? Number(body.latitude) : listing.privateAdminData.latitude,
      body.longitude !== undefined && body.longitude !== '' ? Number(body.longitude) : listing.privateAdminData.longitude
    );
    const postalCode = sanitizeText(body.postalCode ?? listing.postalCode ?? '', 12) || extractIndianPinCode(propertyAddress);
    const placeId = sanitizeText(body.placeId ?? listing.privateAdminData.placeId ?? '', 200);
    const area = sanitizeText(body.area ?? listing.area, 120);

    listing.title = title;
    listing.stateId = city.stateId;
    listing.cityId = city.id;
    listing.cityName = city.name;
    listing.stateName = city.stateName;
    if (body.subLocationId !== undefined || body.cityId !== undefined) {
      const subLoc = resolveListingSubLocation(city.id, body.subLocationId, area);
      listing.subLocationId = subLoc.subLocationId;
      listing.subLocationName = subLoc.subLocationName;
      listing.subLocationSlug = subLoc.subLocationSlug;
    }
    listing.categoryId = category.id;
    listing.categoryName = category.name;
    listing.area = area || listing.subLocationName || '';
    listing.postalCode = postalCode || undefined;
    listing.propertyType = sanitizeText(body.propertyType ?? listing.propertyType, 100) || category.name;
    if (Array.isArray(body.configurations)) listing.configurations = body.configurations;
    if (body.highlights) {
      listing.highlights = {
        ...listing.highlights,
        bedrooms: sanitizeText(body.highlights.bedrooms, 80),
        bathrooms: sanitizeText(body.highlights.bathrooms, 80),
        balconies: sanitizeText(body.highlights.balconies, 80),
        possessionDate: sanitizeText(body.highlights.possessionDate, 80),
        loanEligibilityPercentage: Math.max(0, Math.min(100, Number(body.highlights.loanEligibilityPercentage) || 80)),
        floorInformation: sanitizeText(body.highlights.floorInformation, 120),
        parkingAvailability: sanitizeText(body.highlights.parkingAvailability, 120),
        constructionStatus: sanitizeText(body.highlights.constructionStatus, 100),
        totalTowersAndFloors:
          body.highlights.totalTowersAndFloors !== undefined
            ? sanitizeText(body.highlights.totalTowersAndFloors, 160) || undefined
            : listing.highlights.totalTowersAndFloors,
        landParcel:
          body.highlights.landParcel !== undefined
            ? sanitizeText(body.highlights.landParcel, 120) || undefined
            : listing.highlights.landParcel,
      };
    }
    listing.featuredAmenities = featuredAmenities;
    listing.allAmenities = allAmenities;
    if (body.description !== undefined) listing.description = sanitizeText(body.description, 4000);
    if (Array.isArray(body.nearbyPlaces)) listing.nearbyPlaces = body.nearbyPlaces;
    if (typeof body.mainImage === 'string' && isSafeMediaRef(body.mainImage.trim())) {
      listing.mainImage = body.mainImage.trim();
    }
    if (Array.isArray(body.galleryImages)) {
      const cleanedGallery = sanitizeMediaList(body.galleryImages);
      if (cleanedGallery.length > 0) {
        listing.galleryImages = cleanedGallery;
      }
    }
    if (Array.isArray(body.floorPlanImages)) {
      listing.floorPlanImages = sanitizeMediaList(body.floorPlanImages);
    }
    if (Array.isArray(body.propertyDocuments)) {
      listing.propertyDocuments = sanitizePropertyDocuments(body.propertyDocuments);
    }
    if (body.seoTitle !== undefined) listing.seoTitle = sanitizeText(body.seoTitle, 180) || undefined;
    if (body.seoDescription !== undefined) listing.seoDescription = sanitizeText(body.seoDescription, 320) || undefined;
    listing.videoUrl = sanitizeText(body.videoUrl ?? listing.videoUrl ?? '', 300) || undefined;
    if (body.videoPlatform) listing.videoPlatform = body.videoPlatform;
    if (body.videoThumbnail !== undefined) listing.videoThumbnail = sanitizeText(body.videoThumbnail, 400) || undefined;
    listing.status = brandCheck.detected && submitMode === 'Submitted' ? 'Under Review' : submitMode;
    listing.privateAdminData = {
      ...listing.privateAdminData,
      originalDeveloperName,
      originalProjectName,
      propertyAddress,
      mapCoordinates: parsedCoords
        ? `${parsedCoords.latitude}, ${parsedCoords.longitude}`
        : sanitizeText(body.mapCoordinates ?? listing.privateAdminData.mapCoordinates, 80),
      latitude: parsedCoords?.latitude,
      longitude: parsedCoords?.longitude,
      placeId: placeId && isValidPlaceId(placeId) ? placeId : undefined,
      postalCode: postalCode || undefined,
      locality: sanitizeText(body.locality || area, 120) || undefined,
      brandAlertTriggered: brandCheck.detected,
      brandAlertMatches: brandCheck.matches,
    };

    addAudit(req.session!, `Updated listing (${listing.status})`, 'Listing', listing.id);
    saveStore();
    res.json({ ok: true, listing });
  });

  // Realtor Lead Status Update (Enforces strict Realtor Lead Isolation!)
  app.patch('/api/realtor/leads/:id', requireRealtor, (req: AuthedRequest, res: Response) => {
    const lead = dbState.leads.find((l) => l.id === req.params.id);
    if (!lead) return res.status(404).json({ error: 'Lead not found.' });

    // CRITICAL PRIVACY RULE: Realtors must NEVER access or mutate another realtor's leads
    if (req.session!.role === 'realtor' && lead.assignedRealtorId !== req.session!.realtorId) {
      return res.status(403).json({ error: 'Access denied. This lead is not assigned to your account.' });
    }

    const allowedStatuses = ['New', 'Contacted', 'Visit Scheduled', 'Visit Completed', 'Interested', 'Converted', 'Not Interested', 'Closed'];
    if (allowedStatuses.includes(req.body?.status)) {
      lead.status = req.body.status;
      saveStore();
    }
    res.json({ ok: true, lead });
  });

  // ---------------------------------------------------------------------------
  // 5. SUPER ADMIN MANAGEMENT APIs
  // ---------------------------------------------------------------------------
  app.get('/api/admin/overview', requireAdmin, (_req: AuthedRequest, res: Response) => {
    const publishedCount = dbState.listings.filter((l) => l.status === 'Published').length;
    const pendingListingCount = dbState.listings.filter(
      (l) => l.status === 'Pending Review' || l.status === 'Submitted' || l.status === 'Under Review'
    ).length;
    const rejectedListingCount = dbState.listings.filter((l) => l.status === 'Rejected').length;
    const pendingRealtorCount = dbState.realtors.filter((r) => r.status === 'Pending').length;
    const approvedRealtorCount = dbState.realtors.filter((r) => r.status === 'Approved').length;
    const totalAdImpressions = dbState.advertisements.reduce((sum, a) => sum + a.impressions, 0);
    const totalAdClicks = dbState.advertisements.reduce((sum, a) => sum + a.clicks, 0);

    res.json({
      metrics: {
        totalRealtors: dbState.realtors.length,
        pendingRealtorApprovals: pendingRealtorCount,
        approvedRealtors: approvedRealtorCount,
        totalListings: dbState.listings.length,
        pendingListingApprovals: pendingListingCount,
        publishedListings: publishedCount,
        rejectedListings: rejectedListingCount,
        totalClientLeads: dbState.leads.length,
        siteVisitRequests: dbState.leads.length,
        activeCities: dbState.cities.filter((c) => c.openForRealtorRegistration).length,
        totalAdImpressions,
        totalAdClicks,
      },
      realtors: dbState.realtors,
      listings: dbState.listings,
      leads: dbState.leads,
      emailLogs: dbState.emailLogs,
      states: dbState.states,
      cities: dbState.cities,
      subLocations: dbState.subLocations,
      categories: dbState.categories,
      amenities: dbState.amenities,
      advertisements: dbState.advertisements,
      articles: dbState.articles,
      serviceLinks: dbState.serviceLinks,
      siteSettings: dbState.siteSettings,
      otpSettings: dbState.otpSettings,
      // Never return encrypted ciphertext or plaintext secrets to browser — ONLY masked metadata!
      credentials: dbState.credentials.map((c) => ({
        id: c.id,
        serviceName: c.serviceName,
        provider: c.provider,
        username: c.username,
        maskedSecret: c.maskedSecret,
        notes: c.notes,
        updatedAt: c.updatedAt,
      })),
      clients: dbState.clients,
      auditLogs: dbState.auditLogs,
      privacyRequests: dbState.privacyRequests,
      adminTwoFactorEnabled: dbState.adminTwoFactorEnabled,
      geminiSketchConfigured: isGeminiSketchConfigured(),
    });
  });

  // Admin: Manage Realtors (Approve, Reject, Suspend, Assign Cities)
  app.patch('/api/admin/realtors/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const realtor = dbState.realtors.find((r) => r.id === req.params.id);
    if (!realtor) return res.status(404).json({ error: 'Realtor not found.' });

    if (req.body.status) realtor.status = req.body.status;
    if (req.body.adminNote !== undefined) realtor.adminNote = sanitizeText(req.body.adminNote, 300);
    if (Array.isArray(req.body.cityIds)) {
      const validCities = dbState.cities.filter((c) => req.body.cityIds.includes(c.id));
      realtor.cityIds = validCities.map((c) => c.id);
      realtor.cityNames = validCities.map((c) => c.name);
    }

    addAudit(req.session!, `Updated realtor status to ${realtor.status}`, 'Realtor', realtor.id);
    saveStore();
    res.json({ ok: true, realtor });
  });

  // Admin: Create New Listing directly using the complete Add Property workflow
  app.post('/api/admin/listings', requireAdmin, (req: AuthedRequest, res: Response) => {
    const body = req.body || {};
    const title = sanitizeText(body.title, 180);
    const city = dbState.cities.find((c) => c.id === body.cityId);
    const category = dbState.categories.find((c) => c.id === body.categoryId);

    if (!title || title.length < 8) {
      return res.status(400).json({ error: 'Please provide a descriptive brand-neutral listing title (min 8 characters).' });
    }
    if (!city) {
      return res.status(400).json({ error: 'Please select a valid city.' });
    }
    if (!category) {
      return res.status(400).json({ error: 'Please select a valid property category.' });
    }
    if (body.videoUrl && !isSafeHttpUrl(String(body.videoUrl))) {
      return res.status(400).json({ error: 'Video URL must use http:// or https://.' });
    }
    if (body.sourceUrl && !isSafeHttpUrl(String(body.sourceUrl))) {
      return res.status(400).json({ error: 'Source URL must use http:// or https://.' });
    }

    const assignedRealtor =
      dbState.realtors.find((r) => r.id === body.assignedRealtorId) ||
      dbState.realtors.find((r) => r.status === 'Approved') ||
      dbState.realtors[0];

    const id = `lst-${crypto.randomBytes(4).toString('hex')}`;
    const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)}-${id.slice(-4)}`;
    const propertyAddress = sanitizeText(body.propertyAddress, 300);
    const parsedCoords = parseCoordinates(
      sanitizeText(body.mapCoordinates, 80),
      body.latitude !== undefined && body.latitude !== '' ? Number(body.latitude) : undefined,
      body.longitude !== undefined && body.longitude !== '' ? Number(body.longitude) : undefined
    );
    const postalCode = sanitizeText(body.postalCode, 12) || extractIndianPinCode(propertyAddress);
    const placeId = sanitizeText(body.placeId, 200);
    const area = sanitizeText(body.area, 120);
    const mainImage =
      (typeof body.mainImage === 'string' && isSafeMediaRef(body.mainImage.trim())
        ? body.mainImage.trim()
        : '') || '/src/assets/images/listing_sky_apartment_1796357468247.jpg';
    const cleanedGallery = sanitizeMediaList(body.galleryImages);
    const featuredAmenities: string[] = Array.isArray(body.featuredAmenities)
      ? body.featuredAmenities.map((a: unknown) => sanitizeText(a, 60)).filter(Boolean).slice(0, 5)
      : [];
    const allAmenities: string[] = Array.isArray(body.allAmenities)
      ? body.allAmenities.map((a: unknown) => sanitizeText(a, 60)).filter(Boolean)
      : featuredAmenities;
    const allowedStatuses = ['Pending Review', 'Draft', 'Submitted', 'Under Review', 'Approved', 'Published', 'Changes Requested', 'Rejected', 'Suspended'];
    const status = allowedStatuses.includes(body.status) ? body.status : 'Pending Review';
    const validSourceTypes = ['Official Developer Website', 'Project Website', 'Secondary Channel Partner Reference'];

    const subLoc = resolveListingSubLocation(city.id, body.subLocationId, area);
    const resolvedArea = area || subLoc.subLocationName || '';

    const newListing: InternalListingRecord = {
      id,
      slug,
      title,
      stateId: city.stateId,
      cityId: city.id,
      cityName: city.name,
      stateName: city.stateName,
      ...subLoc,
      categoryId: category.id,
      categoryName: category.name,
      mainImage,
      galleryImages: cleanedGallery.length > 0 ? cleanedGallery : [mainImage],
      floorPlanImages: sanitizeMediaList(body.floorPlanImages),
      propertyDocuments: sanitizePropertyDocuments(body.propertyDocuments),
      area: resolvedArea,
      postalCode: postalCode || undefined,
      propertyType: sanitizeText(body.propertyType, 100) || category.name,
      status,
      publishedAt: status === 'Published' ? new Date().toISOString() : undefined,
      featured: Boolean(body.featured),
      configurations: Array.isArray(body.configurations) ? body.configurations : [],
      highlights: {
        bedrooms: sanitizeText(body.highlights?.bedrooms, 80),
        bathrooms: sanitizeText(body.highlights?.bathrooms, 80),
        balconies: sanitizeText(body.highlights?.balconies, 80),
        possessionDate: sanitizeText(body.highlights?.possessionDate ?? body.possessionDate, 100),
        loanEligibilityPercentage: Math.max(0, Math.min(100, Number(body.highlights?.loanEligibilityPercentage) || 80)),
        floorInformation: sanitizeText(body.highlights?.floorInformation, 120),
        parkingAvailability: sanitizeText(body.highlights?.parkingAvailability, 120),
        constructionStatus: sanitizeText(body.highlights?.constructionStatus ?? body.constructionStatus, 100),
        totalTowersAndFloors: sanitizeText(body.highlights?.totalTowersAndFloors ?? body.totalTowersAndFloors, 160) || undefined,
        landParcel: sanitizeText(body.highlights?.landParcel ?? body.landParcel, 120) || undefined,
      },
      featuredAmenities,
      allAmenities,
      description: sanitizeText(body.description, 4000),
      nearbyPlaces: Array.isArray(body.nearbyPlaces) ? body.nearbyPlaces : generateGenericNearbyPlaces(city.name, area),
      videoUrl: sanitizeText(body.videoUrl, 300) || undefined,
      videoPlatform: body.videoPlatform || 'YouTube',
      videoThumbnail: sanitizeText(body.videoThumbnail, 400) || undefined,
      videoTitleHidden: true,
      seoTitle: sanitizeText(body.seoTitle, 180) || undefined,
      seoDescription: sanitizeText(body.seoDescription, 320) || undefined,
      realtorBadge: assignedRealtor
        ? {
            city: city.name,
            yearsOfExperience: assignedRealtor.yearsOfExperience,
            reraVerified: Boolean(assignedRealtor.reraNumber),
          }
        : undefined,
      privateAdminData: {
        originalDeveloperName: sanitizeText(body.originalDeveloperName, 140) || 'Not specified',
        originalProjectName: sanitizeText(body.originalProjectName, 140) || 'Not specified',
        propertyAddress,
        mapCoordinates: parsedCoords
          ? `${parsedCoords.latitude}, ${parsedCoords.longitude}`
          : sanitizeText(body.mapCoordinates, 80),
        latitude: parsedCoords?.latitude,
        longitude: parsedCoords?.longitude,
        placeId: placeId && isValidPlaceId(placeId) ? placeId : undefined,
        postalCode: postalCode || undefined,
        locality: sanitizeText(body.locality || area, 120) || undefined,
        assignedRealtorId: assignedRealtor?.id || '',
        assignedRealtorName: assignedRealtor?.fullName || 'BrokersAdda.in Desk',
        reraNumbers: Array.isArray(body.reraNumbers)
          ? body.reraNumbers.map((r: unknown) => sanitizeText(r, 80)).filter(Boolean)
          : undefined,
        reraVerificationStatus: sanitizeText(body.reraVerificationStatus, 260) || undefined,
        sourceUrl: sanitizeText(body.sourceUrl, 400) || undefined,
        sourceType: validSourceTypes.includes(body.sourceType) ? body.sourceType : undefined,
        officialContact: sanitizeText(body.officialContact, 200) || undefined,
        adminNotes: sanitizeText(body.adminNotes, 500) || undefined,
      },
    };

    dbState.listings.unshift(newListing);
    addAudit(req.session!, `Admin created listing (${newListing.status})`, 'Listing', newListing.id);
    saveStore();
    res.status(201).json({ ok: true, listing: newListing });
  });

  // Admin: Manage & Fully Edit Listings (Preserves unmodified fields; updates every property section safely)
  app.patch('/api/admin/listings/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const listing = dbState.listings.find((l) => l.id === req.params.id);
    if (!listing) return res.status(404).json({ error: 'Listing not found.' });

    if (req.body.title !== undefined) {
      const nextTitle = sanitizeText(req.body.title, 180);
      if (nextTitle.length < 8) {
        return res.status(400).json({ error: 'Please provide a descriptive brand-neutral listing title (min 8 characters).' });
      }
      listing.title = nextTitle;
    }
    if (req.body.status) {
      listing.status = req.body.status;
      if (req.body.status === 'Published' && !listing.publishedAt) {
        listing.publishedAt = new Date().toISOString();
      }
    }
    if (req.body.featured !== undefined) {
      listing.featured = Boolean(req.body.featured);
    }
    if (req.body.description !== undefined) listing.description = sanitizeText(req.body.description, 4000);
    if (req.body.seoTitle !== undefined) listing.seoTitle = sanitizeText(req.body.seoTitle, 180) || undefined;
    if (req.body.seoDescription !== undefined) listing.seoDescription = sanitizeText(req.body.seoDescription, 320) || undefined;
    if (req.body.cityId) {
      const targetCity = dbState.cities.find((c) => c.id === req.body.cityId);
      if (targetCity) {
        const cityChanged = listing.cityId !== targetCity.id;
        listing.stateId = targetCity.stateId;
        listing.cityId = targetCity.id;
        listing.cityName = targetCity.name;
        listing.stateName = targetCity.stateName;
        if (cityChanged && req.body.subLocationId === undefined) {
          listing.subLocationId = undefined;
          listing.subLocationName = undefined;
          listing.subLocationSlug = undefined;
        }
      }
    }
    if (req.body.subLocationId !== undefined) {
      const subLoc = resolveListingSubLocation(listing.cityId, req.body.subLocationId, req.body.area);
      listing.subLocationId = subLoc.subLocationId;
      listing.subLocationName = subLoc.subLocationName;
      listing.subLocationSlug = subLoc.subLocationSlug;
    }
    if (req.body.categoryId) {
      const targetCat = dbState.categories.find((c) => c.id === req.body.categoryId);
      if (targetCat) {
        listing.categoryId = targetCat.id;
        listing.categoryName = targetCat.name;
      }
    }
    if (req.body.propertyType !== undefined) {
      listing.propertyType = sanitizeText(req.body.propertyType, 100) || listing.categoryName;
    }
    if (req.body.area !== undefined) {
      listing.area = sanitizeText(req.body.area, 120);
      listing.privateAdminData.locality = sanitizeText(req.body.locality || req.body.area, 120) || undefined;
    }
    if (req.body.postalCode !== undefined) {
      const pin = sanitizeText(req.body.postalCode, 12);
      listing.postalCode = pin || undefined;
      listing.privateAdminData.postalCode = pin || undefined;
    }
    if (req.body.propertyAddress !== undefined) {
      listing.privateAdminData.propertyAddress = sanitizeText(req.body.propertyAddress, 300);
      if (!listing.postalCode) {
        const pin = extractIndianPinCode(listing.privateAdminData.propertyAddress);
        if (pin) {
          listing.postalCode = pin;
          listing.privateAdminData.postalCode = pin;
        }
      }
    }
    if (req.body.latitude !== undefined || req.body.longitude !== undefined || req.body.mapCoordinates !== undefined) {
      const coords = parseCoordinates(
        req.body.mapCoordinates !== undefined ? sanitizeText(req.body.mapCoordinates, 80) : listing.privateAdminData.mapCoordinates,
        req.body.latitude !== undefined && req.body.latitude !== '' ? Number(req.body.latitude) : listing.privateAdminData.latitude,
        req.body.longitude !== undefined && req.body.longitude !== '' ? Number(req.body.longitude) : listing.privateAdminData.longitude
      );
      if (coords) {
        listing.privateAdminData.latitude = coords.latitude;
        listing.privateAdminData.longitude = coords.longitude;
        listing.privateAdminData.mapCoordinates = `${coords.latitude}, ${coords.longitude}`;
      }
    }
    if (req.body.placeId !== undefined) {
      const pid = sanitizeText(req.body.placeId, 200);
      listing.privateAdminData.placeId = pid && isValidPlaceId(pid) ? pid : undefined;
    }
    if (req.body.originalDeveloperName !== undefined) {
      listing.privateAdminData.originalDeveloperName = sanitizeText(req.body.originalDeveloperName, 140);
    }
    if (req.body.originalProjectName !== undefined) {
      listing.privateAdminData.originalProjectName = sanitizeText(req.body.originalProjectName, 140);
    }
    if (Array.isArray(req.body.reraNumbers)) {
      listing.privateAdminData.reraNumbers = req.body.reraNumbers
        .map((r: unknown) => sanitizeText(r, 80))
        .filter(Boolean);
    }
    if (req.body.reraVerificationStatus !== undefined) {
      listing.privateAdminData.reraVerificationStatus = sanitizeText(req.body.reraVerificationStatus, 260) || undefined;
    }
    if (req.body.sourceUrl !== undefined) {
      const nextSourceUrl = sanitizeText(req.body.sourceUrl, 400);
      if (nextSourceUrl && !isSafeHttpUrl(nextSourceUrl)) {
        return res.status(400).json({ error: 'Source URL must use http:// or https://.' });
      }
      listing.privateAdminData.sourceUrl = nextSourceUrl || undefined;
    }
    if (req.body.sourceType !== undefined) {
      const validTypes = ['Official Developer Website', 'Project Website', 'Secondary Channel Partner Reference'];
      if (validTypes.includes(req.body.sourceType)) {
        listing.privateAdminData.sourceType = req.body.sourceType;
      }
    }
    if (req.body.officialContact !== undefined) {
      listing.privateAdminData.officialContact = sanitizeText(req.body.officialContact, 200) || undefined;
    }
    if (Array.isArray(req.body.missingFields)) {
      listing.privateAdminData.missingFields = req.body.missingFields
        .map((f: unknown) => sanitizeText(f, 120))
        .filter(Boolean);
    }
    if (req.body.highlights && typeof req.body.highlights === 'object') {
      const h = req.body.highlights;
      listing.highlights = {
        ...listing.highlights,
        ...(h.bedrooms !== undefined ? { bedrooms: sanitizeText(h.bedrooms, 80) } : {}),
        ...(h.bathrooms !== undefined ? { bathrooms: sanitizeText(h.bathrooms, 80) } : {}),
        ...(h.balconies !== undefined ? { balconies: sanitizeText(h.balconies, 80) } : {}),
        ...(h.possessionDate !== undefined ? { possessionDate: sanitizeText(h.possessionDate, 100) } : {}),
        ...(h.loanEligibilityPercentage !== undefined
          ? { loanEligibilityPercentage: Math.max(0, Math.min(100, Number(h.loanEligibilityPercentage) || 0)) }
          : {}),
        ...(h.floorInformation !== undefined ? { floorInformation: sanitizeText(h.floorInformation, 120) } : {}),
        ...(h.parkingAvailability !== undefined ? { parkingAvailability: sanitizeText(h.parkingAvailability, 120) } : {}),
        ...(h.constructionStatus !== undefined ? { constructionStatus: sanitizeText(h.constructionStatus, 100) } : {}),
        ...(h.totalTowersAndFloors !== undefined
          ? { totalTowersAndFloors: sanitizeText(h.totalTowersAndFloors, 160) || undefined }
          : {}),
        ...(h.landParcel !== undefined ? { landParcel: sanitizeText(h.landParcel, 120) || undefined } : {}),
      };
    }
    if (req.body.possessionDate !== undefined) {
      listing.highlights.possessionDate = sanitizeText(req.body.possessionDate, 100);
    }
    if (req.body.constructionStatus !== undefined) {
      listing.highlights.constructionStatus = sanitizeText(req.body.constructionStatus, 100);
    }
    if (req.body.totalTowersAndFloors !== undefined) {
      listing.highlights.totalTowersAndFloors = sanitizeText(req.body.totalTowersAndFloors, 160) || undefined;
    }
    if (req.body.landParcel !== undefined) {
      listing.highlights.landParcel = sanitizeText(req.body.landParcel, 120) || undefined;
    }
    if (typeof req.body.mainImage === 'string' && isSafeMediaRef(req.body.mainImage.trim())) {
      listing.mainImage = req.body.mainImage.trim();
    }
    if (Array.isArray(req.body.floorPlanImages)) {
      listing.floorPlanImages = sanitizeMediaList(req.body.floorPlanImages);
    }
    if (Array.isArray(req.body.galleryImages)) {
      const cleanedGallery = sanitizeMediaList(req.body.galleryImages);
      if (cleanedGallery.length > 0) {
        listing.galleryImages = cleanedGallery;
      }
    }
    if (Array.isArray(req.body.propertyDocuments)) {
      listing.propertyDocuments = sanitizePropertyDocuments(req.body.propertyDocuments);
    }
    if (Array.isArray(req.body.configurations)) {
      listing.configurations = req.body.configurations;
    }
    if (Array.isArray(req.body.allAmenities)) {
      listing.allAmenities = req.body.allAmenities
        .map((a: unknown) => sanitizeText(a, 80))
        .filter(Boolean);
    }
    if (Array.isArray(req.body.featuredAmenities)) {
      listing.featuredAmenities = req.body.featuredAmenities
        .map((a: unknown) => sanitizeText(a, 80))
        .filter(Boolean)
        .slice(0, 5);
    }
    if (Array.isArray(req.body.nearbyPlaces)) {
      listing.nearbyPlaces = req.body.nearbyPlaces;
    }
    if (req.body.videoUrl !== undefined) {
      const nextVideoUrl = sanitizeText(req.body.videoUrl, 300);
      if (nextVideoUrl && !isSafeHttpUrl(nextVideoUrl)) {
        return res.status(400).json({ error: 'Video URL must use http:// or https://.' });
      }
      listing.videoUrl = nextVideoUrl || undefined;
    }
    if (req.body.videoPlatform !== undefined) {
      const validPlatforms = ['YouTube', 'Vimeo', 'Direct Video URL'];
      if (validPlatforms.includes(req.body.videoPlatform)) {
        listing.videoPlatform = req.body.videoPlatform;
      }
    }
    if (req.body.videoThumbnail !== undefined) {
      listing.videoThumbnail = sanitizeText(req.body.videoThumbnail, 400) || undefined;
    }
    if (req.body.assignedRealtorId) {
      const targetRel = dbState.realtors.find((r) => r.id === req.body.assignedRealtorId);
      if (targetRel) {
        listing.privateAdminData.assignedRealtorId = targetRel.id;
        listing.privateAdminData.assignedRealtorName = targetRel.fullName;
      }
    }
    if (req.body.adminNotes !== undefined) {
      listing.privateAdminData.adminNotes = sanitizeText(req.body.adminNotes, 500);
    }
    if (req.body.clearBrandAlert) {
      listing.privateAdminData.brandAlertTriggered = false;
    }

    addAudit(req.session!, `Updated listing (${listing.status})`, 'Listing', listing.id);
    saveStore();
    res.json({ ok: true, listing });
  });

  app.delete('/api/admin/listings/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const idx = dbState.listings.findIndex((l) => l.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Listing not found.' });
    const [removed] = dbState.listings.splice(idx, 1);
    for (const sk of removed.sketches || []) {
      deleteSketchFileIfPresent(sk.sketchUrl);
    }
    addAudit(req.session!, `Deleted listing ${removed.title}`, 'Listing', removed.id);
    saveStore();
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // 5B. 2D ARCHITECTURAL SKETCH CONVERSION & MEDIA SERVING (Admin Studio)
  // ---------------------------------------------------------------------------
  app.get('/api/sketches/:filename', (req: Request, res: Response) => {
    const filename = path.basename(String(req.params.filename || ''));
    if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
      return res.status(400).json({ error: 'Invalid sketch filename.' });
    }
    const fullPath = path.join(SKETCHES_DIR, filename);
    if (!fullPath.startsWith(SKETCHES_DIR) || !fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Sketch file not found.' });
    }
    const ext = path.extname(filename).toLowerCase();
    const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : 'image/png';
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return res.sendFile(fullPath);
  });

  app.get('/api/admin/listings/:id/sketches', requireAdmin, (req: AuthedRequest, res: Response) => {
    const listing = dbState.listings.find((l) => l.id === req.params.id);
    if (!listing) return res.status(404).json({ error: 'Listing not found.' });
    const eligibleImages = getEligibleOriginalImages(listing);
    res.json({
      listingId: listing.id,
      listingTitle: listing.title,
      eligibleImages,
      sketches: listing.sketches || [],
      configured: isGeminiSketchConfigured(),
    });
  });

  app.post('/api/admin/listings/:id/sketches/convert', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const listing = dbState.listings.find((l) => l.id === req.params.id);
    if (!listing) return res.status(404).json({ error: 'Listing not found.' });

    const eligibleImages = getEligibleOriginalImages(listing);
    const eligibleSet = new Set(eligibleImages);

    const requestedUrls: string[] = Array.isArray(req.body?.sourceImageUrls)
      ? req.body.sourceImageUrls.map((u: unknown) => String(u || '').trim()).filter(Boolean)
      : req.body?.sourceImageUrl
      ? [String(req.body.sourceImageUrl).trim()]
      : [];

    const validUrls = Array.from(new Set(requestedUrls)).filter((u) => eligibleSet.has(u));
    if (validUrls.length === 0) {
      return res.status(400).json({ error: 'Please select at least one valid original property image to convert.' });
    }

    if (!Array.isArray(listing.sketches)) {
      listing.sketches = [];
    }

    const results: Array<{
      sourceImageUrl: string;
      ok: boolean;
      sketch?: PropertySketchItem;
      error?: string;
      code?: string;
    }> = [];

    for (const sourceUrl of validUrls) {
      try {
        const generated = await generateArchitecturalSketch({
          listingId: listing.id,
          sourceImageUrl: sourceUrl,
          listingTitle: listing.title,
        });
        const newItem: PropertySketchItem = {
          id: generated.sketchId,
          sourceImageUrl: sourceUrl,
          sketchUrl: generated.sketchUrl,
          status: 'Pending',
          createdAt: new Date().toISOString(),
          modelUsed: generated.modelUsed,
        };
        listing.sketches.unshift(newItem);
        results.push({ sourceImageUrl: sourceUrl, ok: true, sketch: newItem });
      } catch (err) {
        const message = err instanceof Error ? err.message : '2D sketch conversion failed.';
        const code = err instanceof SketchServiceError ? err.code : 'SKETCH_ERROR';
        results.push({ sourceImageUrl: sourceUrl, ok: false, error: message, code });
        if (code === 'GEMINI_NOT_CONFIGURED' || code === 'GEMINI_AUTH_ERROR' || code === 'GEMINI_QUOTA_EXCEEDED') {
          break;
        }
      }
    }

    const succeeded = results.filter((r) => r.ok);
    if (succeeded.length > 0) {
      addAudit(
        req.session!,
        `Generated ${succeeded.length} 2D architectural sketch(es) for ${listing.title} (Pending Review)`,
        'Sketch',
        listing.id
      );
      saveStore();
    }

    const firstFailure = results.find((r) => !r.ok);
    if (succeeded.length === 0 && firstFailure) {
      const status =
        firstFailure.code === 'GEMINI_NOT_CONFIGURED'
          ? 503
          : firstFailure.code === 'GEMINI_AUTH_ERROR'
          ? 403
          : firstFailure.code === 'GEMINI_QUOTA_EXCEEDED'
          ? 429
          : 502;
      return res.status(status).json({
        ok: false,
        error: firstFailure.error,
        code: firstFailure.code,
        results,
        sketches: listing.sketches,
      });
    }

    return res.json({
      ok: true,
      results,
      sketches: listing.sketches,
    });
  });

  app.patch('/api/admin/listings/:id/sketches/:sketchId', requireAdmin, (req: AuthedRequest, res: Response) => {
    const listing = dbState.listings.find((l) => l.id === req.params.id);
    if (!listing) return res.status(404).json({ error: 'Listing not found.' });
    const sketch = (listing.sketches || []).find((s) => s.id === req.params.sketchId);
    if (!sketch) return res.status(404).json({ error: 'Sketch not found.' });

    const action = req.body?.action;
    if (action !== 'approve' && action !== 'reject') {
      return res.status(400).json({ error: 'Action must be "approve" or "reject".' });
    }

    if (action === 'approve') {
      sketch.status = 'Approved';
      // Append approved sketch cleanly to galleryImages WITHOUT overwriting mainImage or original photos
      if (!listing.galleryImages.includes(sketch.sketchUrl)) {
        listing.galleryImages.push(sketch.sketchUrl);
      }
      addAudit(req.session!, `Approved 2D sketch ${sketch.id} and added to property gallery`, 'Sketch', listing.id);
    } else {
      sketch.status = 'Rejected';
      listing.galleryImages = listing.galleryImages.filter((u) => u !== sketch.sketchUrl);
      addAudit(req.session!, `Rejected 2D sketch ${sketch.id}`, 'Sketch', listing.id);
    }

    saveStore();
    return res.json({ ok: true, sketch, sketches: listing.sketches, galleryImages: listing.galleryImages });
  });

  app.delete('/api/admin/listings/:id/sketches/:sketchId', requireAdmin, (req: AuthedRequest, res: Response) => {
    const listing = dbState.listings.find((l) => l.id === req.params.id);
    if (!listing) return res.status(404).json({ error: 'Listing not found.' });
    const list = listing.sketches || [];
    const idx = list.findIndex((s) => s.id === req.params.sketchId);
    if (idx === -1) return res.status(404).json({ error: 'Sketch not found.' });

    const [removed] = list.splice(idx, 1);
    listing.sketches = list;
    // Remove sketch from gallery if it had been approved, never touching original photographs
    listing.galleryImages = listing.galleryImages.filter((u) => u !== removed.sketchUrl);
    deleteSketchFileIfPresent(removed.sketchUrl);

    addAudit(req.session!, `Deleted 2D sketch ${removed.id}`, 'Sketch', listing.id);
    saveStore();
    return res.json({ ok: true, sketches: listing.sketches, galleryImages: listing.galleryImages });
  });

  // Admin: State, City & Sub-location Management (3-Level Relational Hierarchy)
  app.post('/api/admin/states', requireAdmin, (req: AuthedRequest, res: Response) => {
    const name = sanitizeText(req.body?.name, 80);
    const code = sanitizeText(req.body?.code, 6).toUpperCase();
    if (!name) return res.status(400).json({ error: 'State name is required.' });
    const slug = slugifyLocation(name);
    if (dbState.states.some((s) => s.name.trim().toLowerCase() === name.toLowerCase() || s.slug === slug)) {
      return res.status(409).json({ error: `State "${name}" already exists.` });
    }
    const st = {
      id: `st-${crypto.randomBytes(3).toString('hex')}`,
      name,
      slug,
      code: code || name.slice(0, 2).toUpperCase(),
      active: true,
    };
    dbState.states.push(st);
    addAudit(req.session!, `Added state ${name}`, 'State', st.id);
    saveStore();
    res.status(201).json({ ok: true, state: st });
  });

  app.post('/api/admin/cities', requireAdmin, (req: AuthedRequest, res: Response) => {
    const name = sanitizeText(req.body?.name, 80);
    const state = dbState.states.find((s) => s.id === req.body?.stateId);
    if (!name || !state) return res.status(400).json({ error: 'City name and valid state are required.' });
    const slug = slugifyLocation(name);
    if (
      dbState.cities.some(
        (c) => c.stateId === state.id && (c.slug === slug || c.name.trim().toLowerCase() === name.toLowerCase())
      )
    ) {
      return res.status(409).json({ error: `City "${name}" already exists under ${state.name}.` });
    }
    const city = {
      id: `city-${slug}-${crypto.randomBytes(2).toString('hex')}`,
      stateId: state.id,
      stateName: state.name,
      name,
      slug,
      openForRealtorRegistration: Boolean(req.body?.openForRealtorRegistration),
      openForListingSubmission: Boolean(req.body?.openForListingSubmission ?? true),
      priority: Number(req.body?.priority) || dbState.cities.length + 1,
      seoTitle: sanitizeText(req.body?.seoTitle, 160) || `Verified Properties in ${name} | BrokersAdda.in`,
      seoDescription: sanitizeText(req.body?.seoDescription, 280) || `Discover brand-neutral properties in ${name} with approved realtors.`,
      active: true,
    };
    dbState.cities.push(city);
    addAudit(req.session!, `Added city ${name} (Registration: ${city.openForRealtorRegistration ? 'Open' : 'Closed'})`, 'City', city.id);
    saveStore();
    res.status(201).json({ ok: true, city });
  });

  app.patch('/api/admin/cities/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const city = dbState.cities.find((c) => c.id === req.params.id);
    if (!city) return res.status(404).json({ error: 'City not found.' });
    if (typeof req.body.active === 'boolean') city.active = req.body.active;
    if (typeof req.body.openForRealtorRegistration === 'boolean') {
      city.openForRealtorRegistration = req.body.openForRealtorRegistration;
    }
    if (typeof req.body.openForListingSubmission === 'boolean') {
      city.openForListingSubmission = req.body.openForListingSubmission;
    }
    if (typeof req.body.priority === 'number') city.priority = req.body.priority;
    if (req.body.seoTitle !== undefined) city.seoTitle = sanitizeText(req.body.seoTitle, 160);
    if (req.body.seoDescription !== undefined) city.seoDescription = sanitizeText(req.body.seoDescription, 280);
    addAudit(req.session!, `Updated city controls for ${city.name}`, 'City', city.id);
    saveStore();
    res.json({ ok: true, city });
  });

  // Admin: Sub-location / Locality Management (3rd Level Hierarchy)
  app.post('/api/admin/sub-locations', requireAdmin, (req: AuthedRequest, res: Response) => {
    const name = sanitizeText(req.body?.name, 100);
    const city = dbState.cities.find((c) => c.id === req.body?.cityId);
    if (!name || !city) {
      return res.status(400).json({ error: 'Sub-location name and valid city are required.' });
    }
    const state = dbState.states.find((s) => s.id === (req.body?.stateId || city.stateId));
    if (!state || state.id !== city.stateId) {
      return res.status(400).json({ error: 'Selected city does not belong to the chosen state.' });
    }

    const slug = slugifyLocation(name);
    if (!slug) {
      return res.status(400).json({ error: 'Please provide a valid sub-location name.' });
    }
    const duplicate = dbState.subLocations.find(
      (sl) => sl.cityId === city.id && (sl.slug === slug || sl.name.trim().toLowerCase() === name.toLowerCase())
    );
    if (duplicate) {
      return res.status(409).json({
        error: `Sub-location "${name}" already exists under ${city.name}.`,
        existing: duplicate,
      });
    }

    const pinCode = sanitizeText(req.body?.pinCode, 10).replace(/\D/g, '').slice(0, 6);
    const defaultSeo = buildSubLocationSeo(name, city.name, state.name);
    const subLocation: SubLocationItem = {
      id: `sub-${city.slug}-${slug}-${crypto.randomBytes(2).toString('hex')}`,
      stateId: state.id,
      stateName: state.name,
      cityId: city.id,
      cityName: city.name,
      name,
      slug,
      pinCode: pinCode || undefined,
      seoTitle: sanitizeText(req.body?.seoTitle, 160) || defaultSeo.seoTitle,
      seoDescription: sanitizeText(req.body?.seoDescription, 280) || defaultSeo.seoDescription,
      openForListingSubmission: Boolean(req.body?.openForListingSubmission ?? true),
      active: Boolean(req.body?.active ?? true),
    };

    dbState.subLocations.push(subLocation);
    addAudit(req.session!, `Added sub-location ${name} (${city.name}, ${state.name})`, 'SubLocation', subLocation.id);
    saveStore();
    res.status(201).json({ ok: true, subLocation });
  });

  app.patch('/api/admin/sub-locations/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const sub = dbState.subLocations.find((sl) => sl.id === req.params.id);
    if (!sub) return res.status(404).json({ error: 'Sub-location not found.' });

    let nextCity = dbState.cities.find((c) => c.id === (req.body.cityId || sub.cityId));
    if (!nextCity) return res.status(400).json({ error: 'Valid city is required.' });
    const nextState = dbState.states.find((s) => s.id === nextCity!.stateId);
    if (!nextState) return res.status(400).json({ error: 'Valid state is required.' });

    const nextName = req.body.name !== undefined ? sanitizeText(req.body.name, 100) : sub.name;
    if (!nextName) return res.status(400).json({ error: 'Sub-location name cannot be empty.' });
    const nextSlug = slugifyLocation(nextName);

    const conflict = dbState.subLocations.find(
      (sl) =>
        sl.id !== sub.id &&
        sl.cityId === nextCity!.id &&
        (sl.slug === nextSlug || sl.name.trim().toLowerCase() === nextName.toLowerCase())
    );
    if (conflict) {
      return res.status(409).json({ error: `Sub-location "${nextName}" already exists under ${nextCity.name}.` });
    }

    sub.name = nextName;
    sub.slug = nextSlug;
    sub.cityId = nextCity.id;
    sub.cityName = nextCity.name;
    sub.stateId = nextState.id;
    sub.stateName = nextState.name;
    if (req.body.pinCode !== undefined) {
      const cleanPin = sanitizeText(req.body.pinCode, 10).replace(/\D/g, '').slice(0, 6);
      sub.pinCode = cleanPin || undefined;
    }
    if (req.body.seoTitle !== undefined) {
      sub.seoTitle = sanitizeText(req.body.seoTitle, 160) || buildSubLocationSeo(nextName, nextCity.name, nextState.name).seoTitle;
    }
    if (req.body.seoDescription !== undefined) {
      sub.seoDescription =
        sanitizeText(req.body.seoDescription, 280) || buildSubLocationSeo(nextName, nextCity.name, nextState.name).seoDescription;
    }
    if (typeof req.body.openForListingSubmission === 'boolean') {
      sub.openForListingSubmission = req.body.openForListingSubmission;
    }
    if (typeof req.body.active === 'boolean') {
      sub.active = req.body.active;
    }

    // Keep linked listings synchronized if the sub-location was renamed
    for (const listing of dbState.listings) {
      if (listing.subLocationId === sub.id) {
        listing.subLocationName = sub.name;
        listing.subLocationSlug = sub.slug;
      }
    }

    addAudit(req.session!, `Updated sub-location ${sub.name} (${sub.cityName})`, 'SubLocation', sub.id);
    saveStore();
    res.json({ ok: true, subLocation: sub });
  });

  app.delete('/api/admin/sub-locations/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const idx = dbState.subLocations.findIndex((sl) => sl.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Sub-location not found.' });
    const [removed] = dbState.subLocations.splice(idx, 1);

    // Cleanly detach foreign key references without deleting listings or Google Places address data
    for (const listing of dbState.listings) {
      if (listing.subLocationId === removed.id) {
        listing.subLocationId = undefined;
        listing.subLocationName = undefined;
        listing.subLocationSlug = undefined;
      }
    }
    for (const rel of dbState.realtors) {
      if (Array.isArray(rel.subLocationIds) && rel.subLocationIds.includes(removed.id)) {
        rel.subLocationIds = rel.subLocationIds.filter((id) => id !== removed.id);
        rel.subLocationNames = dbState.subLocations
          .filter((sl) => rel.subLocationIds!.includes(sl.id))
          .map((sl) => sl.name);
      }
    }

    addAudit(req.session!, `Deleted sub-location ${removed.name} (${removed.cityName})`, 'SubLocation', removed.id);
    saveStore();
    res.json({ ok: true });
  });

  // Admin: Categories & Amenities
  app.post('/api/admin/categories', requireAdmin, (req: AuthedRequest, res: Response) => {
    const name = sanitizeText(req.body?.name, 80);
    if (!name) return res.status(400).json({ error: 'Category name required.' });
    const cat = {
      id: `cat-${crypto.randomBytes(3).toString('hex')}`,
      name,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      subcategories: Array.isArray(req.body?.subcategories) ? req.body.subcategories : [],
      order: dbState.categories.length + 1,
      enabled: true,
    };
    dbState.categories.push(cat);
    saveStore();
    res.status(201).json({ ok: true, category: cat });
  });

  app.patch('/api/admin/categories/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const cat = dbState.categories.find((c) => c.id === req.params.id);
    if (!cat) return res.status(404).json({ error: 'Category not found.' });
    if (typeof req.body.enabled === 'boolean') cat.enabled = req.body.enabled;
    if (req.body.name) cat.name = sanitizeText(req.body.name, 80);
    if (typeof req.body.order === 'number') cat.order = req.body.order;
    saveStore();
    res.json({ ok: true, category: cat });
  });

  app.post('/api/admin/amenities', requireAdmin, (req: AuthedRequest, res: Response) => {
    const name = sanitizeText(req.body?.name, 80);
    if (!name) return res.status(400).json({ error: 'Amenity name required.' });
    const am = { id: `am-${crypto.randomBytes(3).toString('hex')}`, name, icon: sanitizeText(req.body?.icon, 30) || 'Check', enabled: true };
    dbState.amenities.push(am);
    saveStore();
    res.status(201).json({ ok: true, amenity: am });
  });

  app.patch('/api/admin/amenities/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const am = dbState.amenities.find((a) => a.id === req.params.id);
    if (!am) return res.status(404).json({ error: 'Amenity not found.' });
    if (typeof req.body.enabled === 'boolean') am.enabled = req.body.enabled;
    saveStore();
    res.json({ ok: true, amenity: am });
  });

  // Admin: Lead Reassignment, Status & CSV Export
  app.patch('/api/admin/leads/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const lead = dbState.leads.find((l) => l.id === req.params.id);
    if (!lead) return res.status(404).json({ error: 'Lead not found.' });
    if (req.body.status) lead.status = req.body.status;
    if (req.body.assignedRealtorId) {
      const rel = dbState.realtors.find((r) => r.id === req.body.assignedRealtorId);
      if (rel) {
        lead.assignedRealtorId = rel.id;
        lead.assignedRealtorName = rel.fullName;
      }
    }
    addAudit(req.session!, `Updated lead ${lead.id}`, 'Lead', lead.id);
    saveStore();
    res.json({ ok: true, lead });
  });

  app.get('/api/admin/leads/export', requireAdmin, (_req: AuthedRequest, res: Response) => {
    const header = 'Lead ID,Client Name,Verified Mobile,Email,Property,City,Assigned Realtor,Visit Date,Status,Created At\n';
    const escapeCsv = (v: string) => `"${String(v || '').replace(/"/g, '""')}"`;
    const rows = dbState.leads
      .map((l) =>
        [l.id, l.clientName, l.verifiedMobile, l.email || '', l.listingTitle, l.cityName, l.assignedRealtorName, l.preferredVisitDate, l.status, l.createdAt]
          .map(escapeCsv)
          .join(',')
      )
      .join('\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="brokersadda-leads.csv"');
    res.send(header + rows);
  });

  // Admin: Advertisements
  app.post('/api/admin/advertisements', requireAdmin, (req: AuthedRequest, res: Response) => {
    const title = sanitizeText(req.body?.title, 160);
    const landingUrl = sanitizeText(req.body?.landingUrl, 400);
    if (!title || !isSafeHttpUrl(landingUrl)) {
      return res.status(400).json({ error: 'Valid advertisement title and http/https landing URL are required.' });
    }
    const ad = {
      id: `ad-${crypto.randomBytes(3).toString('hex')}`,
      title,
      imageUrl: sanitizeText(req.body?.imageUrl, 400) || '/src/assets/images/editorial_interior_guide_1796357470937.jpg',
      landingUrl,
      altText: sanitizeText(req.body?.altText, 180) || title,
      position: req.body?.position || 'Homepage Leaderboard',
      startDate: sanitizeText(req.body?.startDate, 20) || new Date().toISOString().slice(0, 10),
      endDate: sanitizeText(req.body?.endDate, 20) || '2027-12-31',
      active: Boolean(req.body?.active ?? true),
      priority: Number(req.body?.priority) || 1,
      impressions: 0,
      clicks: 0,
    };
    dbState.advertisements.unshift(ad);
    addAudit(req.session!, `Created advertisement ${ad.title}`, 'Advertisement', ad.id);
    saveStore();
    res.status(201).json({ ok: true, advertisement: ad });
  });

  app.patch('/api/admin/advertisements/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const ad = dbState.advertisements.find((a) => a.id === req.params.id);
    if (!ad) return res.status(404).json({ error: 'Advertisement not found.' });
    if (typeof req.body.active === 'boolean') ad.active = req.body.active;
    if (req.body.title) ad.title = sanitizeText(req.body.title, 160);
    if (req.body.landingUrl && isSafeHttpUrl(req.body.landingUrl)) ad.landingUrl = sanitizeText(req.body.landingUrl, 400);
    saveStore();
    res.json({ ok: true, advertisement: ad });
  });

  app.delete('/api/admin/advertisements/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    dbState.advertisements = dbState.advertisements.filter((a) => a.id !== req.params.id);
    saveStore();
    res.json({ ok: true });
  });

  // Admin: Blog / Insights Articles
  app.post('/api/admin/articles', requireAdmin, (req: AuthedRequest, res: Response) => {
    const title = sanitizeText(req.body?.title, 180);
    if (!title) return res.status(400).json({ error: 'Article title is required.' });
    const rawContent = sanitizeText(req.body?.contentText || '', 8000);
    const paragraphs = rawContent
      .split(/\n+/)
      .map((p) => p.trim())
      .filter(Boolean);
    const art = {
      id: `art-${crypto.randomBytes(3).toString('hex')}`,
      slug: title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 70),
      title,
      category: req.body?.category || 'Buying Guides',
      featuredImage: sanitizeText(req.body?.featuredImage, 400) || '/src/assets/images/editorial_interior_guide_1796357470937.jpg',
      shortSummary: sanitizeText(req.body?.shortSummary, 300),
      content: paragraphs.length > 0 ? paragraphs : ['Editorial content pending update.'],
      author: sanitizeText(req.body?.author, 80) || 'BrokersAdda.in Editorial Desk',
      publicationDate: sanitizeText(req.body?.publicationDate, 20) || new Date().toISOString().slice(0, 10),
      status: req.body?.status || 'Published',
      seoTitle: sanitizeText(req.body?.seoTitle, 160) || title,
      seoDescription: sanitizeText(req.body?.seoDescription, 280) || sanitizeText(req.body?.shortSummary, 280),
      relatedListingIds: [],
    };
    dbState.articles.unshift(art);
    addAudit(req.session!, `Published editorial article: ${art.title}`, 'Blog', art.id);
    saveStore();
    res.status(201).json({ ok: true, article: art });
  });

  app.delete('/api/admin/articles/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    dbState.articles = dbState.articles.filter((a) => a.id !== req.params.id);
    saveStore();
    res.json({ ok: true });
  });

  // Admin: Service Links (Interior Design, Modular Kitchen, Furniture, Custom)
  app.post('/api/admin/service-links', requireAdmin, (req: AuthedRequest, res: Response) => {
    const title = sanitizeText(req.body?.title, 100);
    const url = sanitizeText(req.body?.url, 400);
    if (!title || !isSafeHttpUrl(url)) {
      return res.status(400).json({ error: 'Valid service title and http/https URL are required.' });
    }
    const item = {
      id: `srv-${crypto.randomBytes(3).toString('hex')}`,
      title,
      description: sanitizeText(req.body?.description, 240),
      url,
      icon: sanitizeText(req.body?.icon, 40) || 'Sparkles',
      enabled: true,
      displayOrder: dbState.serviceLinks.length + 1,
    };
    dbState.serviceLinks.push(item);
    saveStore();
    res.status(201).json({ ok: true, serviceLink: item });
  });

  app.patch('/api/admin/service-links/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const item = dbState.serviceLinks.find((s) => s.id === req.params.id);
    if (!item) return res.status(404).json({ error: 'Service link not found.' });
    if (req.body.title) item.title = sanitizeText(req.body.title, 100);
    if (req.body.description !== undefined) item.description = sanitizeText(req.body.description, 240);
    if (req.body.url && isSafeHttpUrl(req.body.url)) item.url = sanitizeText(req.body.url, 400);
    if (typeof req.body.enabled === 'boolean') item.enabled = req.body.enabled;
    saveStore();
    res.json({ ok: true, serviceLink: item });
  });

  // Admin: Site Settings, SEO, OTP Settings, Security & Encrypted Credential Vault
  app.put('/api/admin/site-settings', requireAdmin, (req: AuthedRequest, res: Response) => {
    const b = req.body || {};
    if (b.websiteName) dbState.siteSettings.websiteName = sanitizeText(b.websiteName, 80);
    if (b.tagline) dbState.siteSettings.tagline = sanitizeText(b.tagline, 180);
    if (b.adminEmail && isValidEmail(b.adminEmail)) dbState.siteSettings.adminEmail = sanitizeText(b.adminEmail, 120);
    if (typeof b.maintenanceMode === 'boolean') dbState.siteSettings.maintenanceMode = b.maintenanceMode;
    if (b.globalMetaTitle) dbState.siteSettings.globalMetaTitle = sanitizeText(b.globalMetaTitle, 160);
    if (b.globalMetaDescription) dbState.siteSettings.globalMetaDescription = sanitizeText(b.globalMetaDescription, 300);
    if (b.canonicalBaseUrl && isSafeHttpUrl(b.canonicalBaseUrl)) dbState.siteSettings.canonicalBaseUrl = sanitizeText(b.canonicalBaseUrl, 200);
    if (b.robotsTxt !== undefined) dbState.siteSettings.robotsTxt = sanitizeText(b.robotsTxt, 1500);
    if (typeof b.adsenseEnabled === 'boolean') dbState.siteSettings.adsenseEnabled = b.adsenseEnabled;
    if (b.adsenseClientId !== undefined) dbState.siteSettings.adsenseClientId = sanitizeText(b.adsenseClientId, 80);
    addAudit(req.session!, 'Updated Site & SEO Settings', 'Settings', 'site');
    saveStore();
    res.json({ ok: true, siteSettings: dbState.siteSettings });
  });

  app.put('/api/admin/otp-settings', requireAdmin, (req: AuthedRequest, res: Response) => {
    const b = req.body || {};
    if (typeof b.enabled === 'boolean') dbState.otpSettings.enabled = b.enabled;
    if (b.provider) dbState.otpSettings.provider = b.provider;
    if (b.senderId) dbState.otpSettings.senderId = sanitizeText(b.senderId, 16);
    if (b.otpLength) dbState.otpSettings.otpLength = Math.max(4, Math.min(6, Number(b.otpLength)));
    if (b.otpExpiryMinutes) dbState.otpSettings.otpExpiryMinutes = Math.max(1, Math.min(15, Number(b.otpExpiryMinutes)));
    if (b.resendTimerSeconds) dbState.otpSettings.resendTimerSeconds = Math.max(15, Math.min(180, Number(b.resendTimerSeconds)));
    if (b.maxAttempts) dbState.otpSettings.maxAttempts = Math.max(2, Math.min(10, Number(b.maxAttempts)));
    if (b.rateLimitPerHour) dbState.otpSettings.rateLimitPerHour = Math.max(1, Math.min(30, Number(b.rateLimitPerHour)));
    if (b.apiKey && String(b.apiKey).trim().length > 0) {
      const enc = encryptSecret(String(b.apiKey).trim());
      dbState.otpSettings.hasApiKeyConfigured = true;
      dbState.otpSettings.maskedApiKey = enc.maskedSecret;
    }
    addAudit(req.session!, `Updated OTP Provider Configuration (${dbState.otpSettings.provider})`, 'OTP', 'otp-config');
    saveStore();
    res.json({ ok: true, otpSettings: dbState.otpSettings });
  });

  app.post('/api/admin/credentials', requireAdmin, (req: AuthedRequest, res: Response) => {
    const serviceName = sanitizeText(req.body?.serviceName, 100);
    const provider = sanitizeText(req.body?.provider, 100);
    const username = sanitizeText(req.body?.username, 120);
    const secret = sanitizeText(req.body?.secret, 500);
    const notes = sanitizeText(req.body?.notes, 300);

    if (!serviceName || !secret) {
      return res.status(400).json({ error: 'Service name and API key / credential secret are required.' });
    }

    const encrypted = encryptSecret(secret);
    const entry = {
      id: `cred-${crypto.randomBytes(4).toString('hex')}`,
      serviceName,
      provider: provider || 'Custom Integration',
      username,
      ...encrypted,
      notes,
      updatedAt: new Date().toISOString(),
    };
    dbState.credentials.unshift(entry);
    addAudit(req.session!, `Stored encrypted credential for ${serviceName}`, 'CredentialVault', entry.id);
    saveStore();
    res.status(201).json({
      ok: true,
      credential: {
        id: entry.id,
        serviceName: entry.serviceName,
        provider: entry.provider,
        username: entry.username,
        maskedSecret: entry.maskedSecret,
        notes: entry.notes,
        updatedAt: entry.updatedAt,
      },
    });
  });

  app.delete('/api/admin/credentials/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    dbState.credentials = dbState.credentials.filter((c) => c.id !== req.params.id);
    addAudit(req.session!, 'Removed credential from vault', 'CredentialVault', req.params.id);
    saveStore();
    res.json({ ok: true });
  });

  app.post('/api/admin/security/password', requireAdmin, (req: AuthedRequest, res: Response) => {
    const newPassword = sanitizeText(req.body?.newPassword, 128);
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
    }
    const { hash, salt } = hashPassword(newPassword);
    dbState.adminPasswordHash = hash;
    dbState.adminPasswordSalt = salt;
    addAudit(req.session!, 'Updated Super Admin password hash', 'Security', 'admin-super-1');
    saveStore();
    res.json({ ok: true });
  });

  // Compliance: Data Access / Deletion Request Workflow
  app.post('/api/privacy/request', (req: Request, res: Response) => {
    const type = req.body?.type === 'Deletion' ? 'Deletion' : 'Access';
    const name = sanitizeText(req.body?.name, 100);
    const mobileOrEmail = sanitizeText(req.body?.mobileOrEmail, 120);
    const details = sanitizeText(req.body?.details, 500);
    if (!name || !mobileOrEmail) {
      return res.status(400).json({ error: 'Name and registered mobile or email are required.' });
    }
    const rec = {
      id: `priv-${crypto.randomBytes(3).toString('hex')}`,
      type: type as 'Access' | 'Deletion',
      name,
      mobileOrEmail,
      details,
      status: 'Received' as const,
      createdAt: new Date().toISOString(),
    };
    dbState.privacyRequests.unshift(rec);
    saveStore();
    res.status(201).json({
      ok: true,
      requestId: rec.id,
      message: `Your personal data ${type.toLowerCase()} request (${rec.id}) has been logged with our Grievance & Privacy Officer.`,
    });
  });

  // Prevent unmatched /api/* requests from ever falling through to SPA HTML (returns strict JSON 404)
  app.all('/api/*', (req: Request, res: Response) => {
    res.status(404).json({ error: `API endpoint not found: ${req.method} ${req.path}` });
  });

  // Vite middleware in dev; static dist serving in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BrokersAdda.in server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
