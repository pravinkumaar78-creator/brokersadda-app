import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import {
  createInitialSeedData,
  DEMO_SEED_LISTING_IDS,
  type DatabaseState,
  type InternalClientRecord,
  type InternalListingRecord,
  type InternalRealtorRecord,
} from './src/server/seedData.ts';
import { ensureDombivliProjectsImported } from './src/server/dombivliProjectsImport.ts';
import {
  buildSubLocationSeo,
  ensureLocationHierarchyMigrated,
  slugifyLocation,
} from './src/server/locationHierarchy.ts';
import {
  ensureCompleteIndiaLocationMaster,
  sortCitiesByPriority,
} from './src/server/indiaLocationMaster.ts';
import {
  deleteSketchFileIfPresent,
  generateArchitecturalSketch,
  isGeminiSketchConfigured,
  normalizeSketchStyle,
  SKETCHES_DIR,
  SketchServiceError,
} from './src/server/sketchService.ts';
import type {
  ContactEnquiryRecord,
  ListingFullDetail,
  ListingPublicSummary,
  ListingStatus,
  PropertySketchItem,
  RealtorProfile,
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
  getPlacesKeyDiagnostics,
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
import {
  buildAnalyticsCsv,
  generateMonthlySummaryReport,
  getAnalyticsOverview,
  getLiveVisitorsSnapshot,
  getProjectDetailAnalytics,
  getPublicAnalyticsConfig,
  ingestAnalyticsEvents,
  loadAnalyticsStore,
  purgeAnalyticsData,
  saveVoluntaryDemographics,
  updateAnalyticsConfig,
  type IncomingAnalyticsEvent,
} from './src/server/analyticsService.ts';
import {
  buildLeadCrmCsv,
  buildLeadCrmPayload,
  CRM_COMM_CHANNELS,
  CRM_LEAD_STATUSES,
  filterLeadsForCrm,
  hydrateLeadsForCrm,
  normalizeLeadSource,
  normalizeLeadStatus,
  upsertLeadWithDeduplication,
} from './src/server/leadCrmService.ts';
import {
  buildUnitPlanPreviewsForResponse,
  generateBlurredUnitPlanPreview,
  resolveListingUnitPlans,
  resolveUnitPlanWhatsAppEnquiry,
  sanitizeUnitPlansInput,
  verifyUnitPlanToken,
} from './src/server/unitPlanService.ts';
import {
  appendApprovalHistory,
  buildResaleRentalApprovalsPayload,
  getRealtorInventorySummary,
  hasImportantLiveListingChanges,
  INVENTORY_COUNTING_STATUSES,
  isResaleOrRental,
  normalizeListingType,
  PENDING_REVIEW_STATUSES,
  pushPlatformNotification,
  REALTOR_RESALE_RENTAL_INVENTORY_LIMIT,
  sanitizeResaleRentalPricing,
  validateResaleRentalPricingForSubmission,
} from './src/server/resaleRentalApprovalService.ts';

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

const SOFT_DELETE_RETENTION_DAYS = 30;
const SOFT_DELETE_RETENTION_MS = SOFT_DELETE_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const DEMO_ID_SET = new Set<string>(DEMO_SEED_LISTING_IDS);

const ALLOWED_LISTING_STATUSES = new Set<ListingStatus>([
  'Draft',
  'Pending Review',
  'Submitted',
  'Under Review',
  'Approved',
  'Published',
  'Changes Requested',
  'Rejected',
  'Suspended',
  'Archived',
  'Deleted',
]);

function isLiveGenuineListing(l: InternalListingRecord): boolean {
  return l.status === 'Published' && !l.isDemo && !l.deletedAt;
}

function parseCarpetAreaSqFt(areaText: string): number {
  const cleaned = String(areaText || '').replace(/,/g, '');
  const match = cleaned.match(/(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : 0;
}

/**
 * Permanently removes soft-deleted listings whose 30-day recovery window has expired.
 * Deletes local sketch files, records suppressed IDs so seed/import scripts never resurrect them,
 * and preserves associated leads cleanly.
 */
function purgeExpiredDeletedListings(state: DatabaseState): number {
  const nowMs = Date.now();
  if (!state.migrations) state.migrations = {};
  if (!Array.isArray(state.migrations.suppressedListingIds)) {
    state.migrations.suppressedListingIds = [];
  }

  const remaining: InternalListingRecord[] = [];
  const purged: InternalListingRecord[] = [];

  for (const listing of state.listings) {
    if (listing.status === 'Deleted') {
      const purgeTime = listing.purgeAt
        ? Date.parse(listing.purgeAt)
        : listing.deletedAt
        ? Date.parse(listing.deletedAt) + SOFT_DELETE_RETENTION_MS
        : NaN;
      if (Number.isFinite(purgeTime) && nowMs >= purgeTime) {
        purged.push(listing);
        continue;
      }
    }
    remaining.push(listing);
  }

  if (purged.length === 0) return 0;

  state.listings = remaining;
  for (const item of purged) {
    for (const sk of item.sketches || []) {
      deleteSketchFileIfPresent(sk.sketchUrl);
    }
    if (!state.migrations.suppressedListingIds.includes(item.id)) {
      state.migrations.suppressedListingIds.push(item.id);
    }
    state.auditLogs.unshift({
      id: `aud-${crypto.randomBytes(4).toString('hex')}`,
      actorName: 'Automated 30-Day Retention Cleanup',
      actorRole: 'super_admin',
      action: `Permanently purged expired deleted listing "${item.title}" after 30-day recovery window`,
      targetType: 'Listing',
      targetId: item.id,
      timestamp: new Date().toISOString(),
    });
  }
  return purged.length;
}

/**
 * Non-destructive idempotent migration:
 * - Tags known demo seed listings with isDemo = true.
 * - Moves auto-published demo seed records out of Published into Archived once so they never appear Live.
 * - Preserves all genuine property listings, images, documents, and leads untouched.
 */
function migrateDemoListingsAndRetention(state: DatabaseState): boolean {
  let changed = false;
  if (!state.migrations) {
    state.migrations = {};
    changed = true;
  }
  if (!Array.isArray(state.migrations.suppressedListingIds)) {
    state.migrations.suppressedListingIds = [];
    changed = true;
  }
  if (!Array.isArray(state.contactEnquiries)) {
    state.contactEnquiries = [];
    changed = true;
  }

  const archivedDemoIds: string[] = [];
  for (const listing of state.listings) {
    const isKnownDemo =
      listing.isDemo === true ||
      DEMO_ID_SET.has(listing.id) ||
      (listing.privateAdminData?.originalDeveloperName || '').startsWith('[Confidential Internal Developer ');

    if (isKnownDemo && listing.isDemo !== true) {
      listing.isDemo = true;
      changed = true;
    }

    // Demo seed properties must NEVER remain Published/Live or clutter Pending Review
    if (isKnownDemo && listing.status !== 'Archived' && listing.status !== 'Deleted') {
      listing.previousStatus = 'Archived';
      listing.status = 'Archived';
      listing.archivedAt = listing.archivedAt || new Date().toISOString();
      listing.publishedAt = undefined;
      listing.statusUpdatedAt = new Date().toISOString();
      archivedDemoIds.push(listing.id);
      changed = true;
    }

    // Backfill purgeAt for any Deleted listing missing an explicit 30-day deadline
    if (listing.status === 'Deleted' && !listing.purgeAt) {
      const baseMs = listing.deletedAt ? Date.parse(listing.deletedAt) : Date.now();
      listing.deletedAt = listing.deletedAt || new Date(baseMs).toISOString();
      listing.purgeAt = new Date(baseMs + SOFT_DELETE_RETENTION_MS).toISOString();
      changed = true;
    }
  }

  if (!state.migrations.demoMigrationDone) {
    state.migrations.demoMigrationDone = true;
    state.migrations.demoSeeded = true;
    if (archivedDemoIds.length > 0) {
      state.auditLogs.unshift({
        id: `aud-${crypto.randomBytes(4).toString('hex')}`,
        actorName: 'System Integrity Migration',
        actorRole: 'super_admin',
        action: `Archived ${archivedDemoIds.length} demo seed listings (${archivedDemoIds.join(', ')}) so demo records never appear Live; genuine listings preserved`,
        targetType: 'Listing',
        targetId: 'demo-migration',
        timestamp: new Date().toISOString(),
      });
    }
    changed = true;
  }

  const purgedCount = purgeExpiredDeletedListings(state);
  if (purgedCount > 0) changed = true;

  return changed;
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
  const masterLocationChanged = ensureCompleteIndiaLocationMaster(state);
  const importResult = ensureDombivliProjectsImported(state);
  const locationMigrated = ensureLocationHierarchyMigrated(state);
  const demoAndRetentionChanged = migrateDemoListingsAndRetention(state);
  const leadsHydrated = hydrateLeadsForCrm(state);
  hydrateListingLocations(state);
  if (
    masterLocationChanged ||
    importResult.changed ||
    locationMigrated ||
    demoAndRetentionChanged ||
    leadsHydrated
  ) {
    persistState(state);
  }
  return state;
}

let dbState: DatabaseState = loadStore();
loadAnalyticsStore();

function saveStore() {
  persistState(dbState);
}

// Automatic scheduled retention cleanup every 6 hours for 30-day soft-deleted listings
const retentionCleanupTimer = setInterval(() => {
  const purged = purgeExpiredDeletedListings(dbState);
  if (purged > 0) {
    saveStore();
  }
}, 6 * 60 * 60 * 1000);
retentionCleanupTimer.unref();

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
const analyticsIpMinuteRate = new Map<string, number[]>();
const authLoginIpRate = new Map<string, number[]>();
const passwordResetIpRate = new Map<string, number[]>();

// Single-use hashed recovery tokens for Buyer Forgot Password flow (15-min TTL)
interface PasswordResetRecord {
  clientId: string;
  mobile: string;
  tokenHash: string;
  expiresAt: number;
  attempts: number;
}
const passwordResetTokens = new Map<string, PasswordResetRecord>();

// Strip sensitive password credential hashes before serializing Realtor or Client records to responses
function sanitizeRealtor(realtor: InternalRealtorRecord): RealtorProfile {
  const { passwordHash, passwordSalt, passwordUpdatedAt: _updatedAt, ...publicFields } = realtor;
  return {
    ...publicFields,
    hasPassword: Boolean(passwordHash && passwordSalt),
  };
}

function sanitizeClient(client: InternalClientRecord) {
  const { passwordHash, passwordSalt, ...publicFields } = client;
  return {
    ...publicFields,
    hasPassword: Boolean(passwordHash && passwordSalt),
  };
}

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
    return res.status(401).json({ error: 'Authentication required. Please sign in to your BrokersAdda.in account.' });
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
    listingType: listing.listingType || 'Primary',
    resaleRentalPricing: listing.resaleRentalPricing,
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
    ? listing.propertyDocuments
        .filter((doc) => isAdminViewer || isOwnerRealtor || doc.docType !== 'Floor Plan PDF')
        .map((doc) => ({
          ...doc,
          title: sanitizePublicRera(doc.title),
        }))
    : undefined;

  const sanitizedVerificationStatus = listing.privateAdminData?.reraVerificationStatus
    ? sanitizePublicRera(listing.privateAdminData.reraVerificationStatus)
    : undefined;

  const { unitPlanPreviews, unitPlanWhatsApp } = buildUnitPlanPreviewsForResponse({
    listing,
    realtors: dbState.realtors,
    siteSettings: dbState.siteSettings,
    signForNonLive: !isLiveGenuineListing(listing) && (isAdminViewer || isOwnerRealtor),
  });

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
    listingType: listing.listingType || 'Primary',
    resaleRentalPricing: listing.resaleRentalPricing,
    publishedAt: listing.publishedAt,
    isLocked: false,
    featured: listing.featured || undefined,
    area: sanitizePublicRera(listing.area),
    postalCode: listing.postalCode || listing.privateAdminData?.postalCode,
    propertyType: sanitizePublicRera(listing.propertyType),
    configurations: sanitizedConfigurations,
    highlights: sanitizedHighlights,
    featuredAmenities: listing.featuredAmenities.slice(0, 5), // Strictly top 5 star-marked
    allAmenities: Array.isArray(listing.allAmenities)
      ? listing.allAmenities.map((a) => sanitizePublicRera(a)).filter(Boolean)
      : [],
    description: sanitizePublicRera(listing.description.replace(/AgentsAdda/gi, 'BrokersAdda.in')),
    nearbyPlaces: sanitizedNearbyPlaces,
    galleryImages: listing.galleryImages,
    // SECURITY: Never expose original high-resolution floor plan URLs to public/buyer viewers!
    // Buyers receive ONLY server-blurred unitPlanPreviews endpoints.
    floorPlanImages: isAdminViewer || isOwnerRealtor ? listing.floorPlanImages || [] : [],
    unitPlans: isAdminViewer || isOwnerRealtor ? listing.unitPlans : undefined,
    unitPlanPreviews,
    unitPlanWhatsApp,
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

  if (isAdminViewer || isOwnerRealtor) {
    base.submittedAt = listing.submittedAt;
    base.approvedAt = listing.approvedAt;
    base.approvedBy = listing.approvedBy;
    base.lastRejectionReason = listing.lastRejectionReason;
    base.lastCorrectionNote = listing.lastCorrectionNote;
    base.approvalHistory = listing.approvalHistory || [];
  }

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
    const publishedListings = dbState.listings.filter(isLiveGenuineListing);
    const publishedArticles = dbState.articles.filter((a) => a.status === 'Published');

    const cityCounts = new Map<string, number>();
    const subCounts = new Map<string, number>();
    const categoryCounts = new Map<string, number>();
    for (const l of publishedListings) {
      cityCounts.set(l.cityId, (cityCounts.get(l.cityId) || 0) + 1);
      categoryCounts.set(l.categoryId, (categoryCounts.get(l.categoryId) || 0) + 1);
      if (l.subLocationId) {
        subCounts.set(l.subLocationId, (subCounts.get(l.subLocationId) || 0) + 1);
      }
    }

    const stateSlugById = new Map(dbState.states.map((s) => [s.id, s.slug || slugifyLocation(s.name)]));
    const citySlugById = new Map(dbState.cities.map((c) => [c.id, c.slug]));

    const urlSet = new Set<string>([`${base}/`]);

    // Only include active, non-empty location & category SEO pages (zero empty indexable pages)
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
      if (cat.enabled && (categoryCounts.get(cat.id) || 0) > 0) {
        urlSet.add(`${base}/categories/${cat.slug}`);
      }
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
    const publishedListings = dbState.listings.filter(isLiveGenuineListing);
    const cityCounts = new Map<string, number>();
    const subLocationCounts = new Map<string, number>();
    const categoryCounts = new Map<string, number>();

    for (const l of publishedListings) {
      cityCounts.set(l.cityId, (cityCounts.get(l.cityId) || 0) + 1);
      categoryCounts.set(l.categoryId, (categoryCounts.get(l.categoryId) || 0) + 1);
      if (l.subLocationId) {
        subLocationCounts.set(l.subLocationId, (subLocationCounts.get(l.subLocationId) || 0) + 1);
      }
    }

    const allActiveStates = dbState.states
      .filter((s) => s.active)
      .map((s) => ({ ...s, slug: s.slug || slugifyLocation(s.name) }))
      .sort((a, b) => a.name.localeCompare(b.name));

    const allActiveCities = sortCitiesByPriority(
      dbState.cities
        .filter((c) => c.active)
        .map((c) => ({
          ...c,
          seoTitle: maskReraInText(normalizeBrandString(c.seoTitle)),
          seoDescription: maskReraInText(normalizeBrandString(c.seoDescription)),
          publishedCount: cityCounts.get(c.id) || 0,
        }))
    );

    const allActiveCityIds = new Set(allActiveCities.map((c) => c.id));
    const allActiveSubLocations = dbState.subLocations
      .filter((sl) => sl.active && allActiveCityIds.has(sl.cityId))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((sl) => ({
        ...sl,
        seoTitle: maskReraInText(normalizeBrandString(sl.seoTitle)),
        seoDescription: maskReraInText(normalizeBrandString(sl.seoDescription)),
        publishedCount: subLocationCounts.get(sl.id) || 0,
      }));

    // PUBLIC VISIBILITY RULE: Only Cities, Localities, States & Categories with >= 1 genuine Live property appear on public discovery
    const publicCities = allActiveCities.filter((c) => c.publishedCount > 0);
    const publicCityIds = new Set(publicCities.map((c) => c.id));
    const publicStateIds = new Set(publicCities.map((c) => c.stateId));
    const publicStates = allActiveStates.filter((s) => publicStateIds.has(s.id));
    const publicSubLocations = allActiveSubLocations.filter(
      (sl) => publicCityIds.has(sl.cityId) && sl.publishedCount > 0
    );

    const allEnabledCategories = dbState.categories
      .filter((c) => c.enabled)
      .sort((a, b) => a.order - b.order)
      .map((c) => ({
        ...c,
        publishedCount: categoryCounts.get(c.id) || 0,
      }));
    const publicCategories = allEnabledCategories.filter((c) => c.publishedCount > 0);

    // Realtor registration & submission forms still see all Admin-opened locations & categories
    const openRegistrationCities = allActiveCities.filter((c) => c.openForRealtorRegistration);
    const openListingCities = allActiveCities.filter((c) => c.openForListingSubmission);
    const openListingSubLocations = allActiveSubLocations.filter((sl) => sl.openForListingSubmission);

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
      // Public discovery locations & categories (strictly >= 1 genuine approved Live property)
      states: publicStates,
      cities: publicCities,
      subLocations: publicSubLocations,
      featuredCities: publicCities,
      categories: publicCategories,
      // Full managed taxonomy for Realtor registration & property submission workflows
      allStates: allActiveStates,
      allCategories: allEnabledCategories,
      openRegistrationCities,
      openListingCities,
      openListingSubLocations,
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
    const diag = getPlacesKeyDiagnostics();
    res.json({
      configured: diag.configured,
      hasPlacesApiKey: diag.hasPlacesApiKey,
      hasMapsJsKey: diag.hasMapsJsKey,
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

    const reqReferer =
      (typeof req.headers.referer === 'string' && req.headers.referer) ||
      (typeof req.headers.origin === 'string' && req.headers.origin) ||
      undefined;

    try {
      const suggestions = await fetchIndiaPlaceAutocomplete({
        input,
        sessionToken: sessionToken || undefined,
        biasCenter,
        referer: reqReferer,
      });
      res.json({ suggestions, configured: true });
    } catch (err) {
      if (err instanceof PlacesApiError) {
        return res.status(err.status).json({ error: err.message, code: err.code, configured: err.code !== 'PLACES_NOT_CONFIGURED' });
      }
      return res.status(502).json({
        error: `Google Places proxy request failed (${err instanceof Error ? err.message : 'unexpected upstream error'}).`,
      });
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

    const reqReferer =
      (typeof req.headers.referer === 'string' && req.headers.referer) ||
      (typeof req.headers.origin === 'string' && req.headers.origin) ||
      undefined;

    try {
      const place = await fetchIndiaPlaceDetails(placeId, sessionToken || undefined, reqReferer);
      res.json({ place });
    } catch (err) {
      if (err instanceof PlacesApiError) {
        return res.status(err.status).json({ error: err.message, code: err.code });
      }
      return res.status(502).json({
        error: `Google Place details proxy failed (${err instanceof Error ? err.message : 'unexpected upstream error'}).`,
      });
    }
  });

  // Public & Authenticated Property Listing Search (Backend-Enforced Field Firewall + 3-Level Location, Area, Budget, Sort & Pagination)
  app.get('/api/listings', (req: AuthedRequest, res: Response) => {
    const stateId = sanitizeText(req.query.stateId, 60);
    const cityId = sanitizeText(req.query.cityId, 60);
    const subLocationId = sanitizeText(req.query.subLocationId, 80);
    const categoryId = sanitizeText(req.query.categoryId, 60);
    const configuration = sanitizeText(req.query.configuration, 40).toLowerCase();
    const budgetRange = sanitizeText(req.query.budgetRange, 40);
    const minBudgetRaw = req.query.minBudget !== undefined && req.query.minBudget !== '' ? Number(req.query.minBudget) : NaN;
    const maxBudgetRaw = req.query.maxBudget !== undefined && req.query.maxBudget !== '' ? Number(req.query.maxBudget) : NaN;
    const minAreaRaw = req.query.minArea !== undefined && req.query.minArea !== '' ? Number(req.query.minArea) : NaN;
    const maxAreaRaw = req.query.maxArea !== undefined && req.query.maxArea !== '' ? Number(req.query.maxArea) : NaN;
    const sortBy = sanitizeText(req.query.sort, 30) || 'latest';
    const pageRaw = req.query.page !== undefined ? Number(req.query.page) : 1;
    const limitRaw = req.query.limit !== undefined ? Number(req.query.limit) : 50;
    const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.floor(pageRaw) : 1;
    const limit = Number.isFinite(limitRaw) && limitRaw >= 1 ? Math.min(100, Math.floor(limitRaw)) : 50;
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

    const listingTypeFilter = sanitizeText(req.query.listingType, 30);
    const purposeFilter = sanitizeText(req.query.purpose, 20).toLowerCase();

    // ONLY genuine approved Live properties appear in public Master Search (never demo/draft/pending/approved-unpublished/rejected/archived/deleted)
    let results = dbState.listings.filter(isLiveGenuineListing);

    if (listingTypeFilter && listingTypeFilter !== 'all') {
      const normalizedType = listingTypeFilter.toLowerCase();
      results = results.filter((l) => (l.listingType || 'Primary').toLowerCase() === normalizedType);
    } else if (purposeFilter === 'rent') {
      results = results.filter((l) => l.listingType === 'Rental');
    } else if (purposeFilter === 'buy') {
      results = results.filter((l) => (l.listingType || 'Primary') !== 'Rental');
    }

    if (stateId && stateId !== 'all') {
      const targetState = dbState.states.find(
        (s) =>
          s.id === stateId ||
          (s.slug || slugifyLocation(s.name)).toLowerCase() === stateId.toLowerCase() ||
          s.name.toLowerCase() === stateId.toLowerCase()
      );
      const resolvedStateId = targetState?.id || stateId;
      const stateCityIds = new Set(dbState.cities.filter((c) => c.stateId === resolvedStateId).map((c) => c.id));
      results = results.filter(
        (l) =>
          l.stateId === resolvedStateId ||
          stateCityIds.has(l.cityId) ||
          (targetState ? l.stateName.toLowerCase() === targetState.name.toLowerCase() : false)
      );
    }
    if (cityId && cityId !== 'all') {
      const targetCity = dbState.cities.find(
        (c) =>
          c.id === cityId ||
          c.slug.toLowerCase() === cityId.toLowerCase() ||
          c.name.toLowerCase() === cityId.toLowerCase()
      );
      const resolvedCityId = targetCity?.id || cityId;
      results = results.filter(
        (l) =>
          l.cityId === resolvedCityId ||
          (targetCity ? l.cityName.toLowerCase() === targetCity.name.toLowerCase() : false)
      );
    }
    if (subLocationId && subLocationId !== 'all') {
      const targetSub = dbState.subLocations.find(
        (sl) =>
          sl.id === subLocationId ||
          sl.slug.toLowerCase() === subLocationId.toLowerCase() ||
          sl.name.toLowerCase() === subLocationId.toLowerCase()
      );
      results = results.filter((l) => {
        if (l.subLocationId === (targetSub?.id || subLocationId)) return true;
        if (targetSub && l.cityId === targetSub.cityId) {
          const needle = targetSub.name.toLowerCase();
          return (
            l.area.toLowerCase().includes(needle) ||
            (l.subLocationName || '').toLowerCase().includes(needle) ||
            (l.privateAdminData?.locality || '').toLowerCase().includes(needle)
          );
        }
        return false;
      });
    }
    if (categoryId && categoryId !== 'all') {
      const targetCat = dbState.categories.find(
        (c) =>
          c.id === categoryId ||
          c.slug.toLowerCase() === categoryId.toLowerCase() ||
          c.name.toLowerCase() === categoryId.toLowerCase()
      );
      const resolvedCatId = targetCat?.id || categoryId;
      results = results.filter(
        (l) =>
          l.categoryId === resolvedCatId ||
          (targetCat ? l.categoryName.toLowerCase() === targetCat.name.toLowerCase() : false)
      );
    }
    if (q) {
      results = results.filter(
        (l) =>
          l.title.toLowerCase().includes(q) ||
          l.cityName.toLowerCase().includes(q) ||
          l.stateName.toLowerCase().includes(q) ||
          (l.subLocationName || '').toLowerCase().includes(q) ||
          l.categoryName.toLowerCase().includes(q) ||
          l.propertyType.toLowerCase().includes(q) ||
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

    const getConfigLabel = (c: unknown): string =>
      typeof c === 'string' ? c : String((c as { configuration?: string })?.configuration || '');
    const getConfigPrices = (l: InternalListingRecord, useMax = false): number[] =>
      (Array.isArray(l.configurations) ? l.configurations : [])
        .map((c) => {
          const start = Number((c as { startingPrice?: number })?.startingPrice);
          const max = Number((c as { maxPrice?: number })?.maxPrice);
          return useMax && Number.isFinite(max) && max > 0 ? max : start;
        })
        .filter((p) => Number.isFinite(p) && p > 0);
    const getConfigAreas = (l: InternalListingRecord): number[] =>
      (Array.isArray(l.configurations) ? l.configurations : [])
        .map((c) => parseCarpetAreaSqFt((c as { carpetArea?: string })?.carpetArea || ''))
        .filter((a) => Number.isFinite(a) && a > 0);
    // Normalize budget query params to Lakhs (configurations store startingPrice/maxPrice in Lakhs)
    const normalizeBudgetToLakhs = (val: number): number => (val >= 100000 ? val / 100000 : val);

    if (configuration && configuration !== 'all') {
      const requestedConfigs = configuration
        .split(',')
        .map((x) => x.trim().toLowerCase())
        .filter(Boolean);
      results = results.filter((l) => {
        const cfgs = Array.isArray(l.configurations) ? l.configurations : [];
        return cfgs.some((c) => {
          const lbl = getConfigLabel(c).toLowerCase();
          return requestedConfigs.some((rc) => lbl.includes(rc));
        });
      });
    }
    if (budgetRange && budgetRange !== 'all') {
      results = results.filter((l) => {
        const priced = getConfigPrices(l, false);
        if (priced.length === 0) return false;
        const minStarting = Math.min(...priced);
        if (budgetRange === 'under-50l') return minStarting < 50;
        if (budgetRange === '50l-1cr') return minStarting >= 50 && minStarting < 100;
        if (budgetRange === 'under-1cr') return minStarting < 100;
        if (budgetRange === '1cr-2.5cr') return minStarting >= 100 && minStarting <= 250;
        if (budgetRange === '2.5cr-5cr') return minStarting > 250 && minStarting <= 500;
        if (budgetRange === 'above-5cr') return minStarting > 500;
        return true;
      });
    }
    if (Number.isFinite(minBudgetRaw) && minBudgetRaw > 0) {
      const minBudgetLakhs = normalizeBudgetToLakhs(minBudgetRaw);
      results = results.filter((l) => {
        const priced = getConfigPrices(l, true);
        return priced.length > 0 && Math.max(...priced) >= minBudgetLakhs;
      });
    }
    if (Number.isFinite(maxBudgetRaw) && maxBudgetRaw > 0) {
      const maxBudgetLakhs = normalizeBudgetToLakhs(maxBudgetRaw);
      results = results.filter((l) => {
        const priced = getConfigPrices(l, false);
        return priced.length > 0 && Math.min(...priced) <= maxBudgetLakhs;
      });
    }
    if (Number.isFinite(minAreaRaw) && minAreaRaw > 0) {
      results = results.filter((l) => {
        const areas = getConfigAreas(l);
        return areas.length > 0 && Math.max(...areas) >= minAreaRaw;
      });
    }
    if (Number.isFinite(maxAreaRaw) && maxAreaRaw > 0) {
      results = results.filter((l) => {
        const areas = getConfigAreas(l);
        return areas.length > 0 && Math.min(...areas) <= maxAreaRaw;
      });
    }

    // Sorting
    const getMinPrice = (l: InternalListingRecord) => {
      const prices = getConfigPrices(l, false);
      return prices.length > 0 ? Math.min(...prices) : Number.MAX_SAFE_INTEGER;
    };
    const getMaxArea = (l: InternalListingRecord) => {
      const areas = getConfigAreas(l);
      return areas.length > 0 ? Math.max(...areas) : 0;
    };

    if (hasCoords && sortBy === 'latest') {
      results.sort((a, b) => {
        const da = distanceMap.get(a.id) ?? 9999;
        const db = distanceMap.get(b.id) ?? 9999;
        return da - db;
      });
    } else if (sortBy === 'price_asc') {
      results.sort((a, b) => getMinPrice(a) - getMinPrice(b));
    } else if (sortBy === 'price_desc') {
      results.sort((a, b) => {
        const pa = getMinPrice(a) === Number.MAX_SAFE_INTEGER ? -1 : getMinPrice(a);
        const pb = getMinPrice(b) === Number.MAX_SAFE_INTEGER ? -1 : getMinPrice(b);
        return pb - pa;
      });
    } else if (sortBy === 'area_desc') {
      results.sort((a, b) => getMaxArea(b) - getMaxArea(a));
    } else {
      results.sort((a, b) => {
        const ta = a.publishedAt ? Date.parse(a.publishedAt) : 0;
        const tb = b.publishedAt ? Date.parse(b.publishedAt) : 0;
        return tb - ta;
      });
    }

    const total = results.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const pagedResults = results.slice((safePage - 1) * limit, safePage * limit);

    // Even on list view, ONLY return public summary fields (1 main image, title, city, category, optional rounded distanceKm)
    // Exact address & coordinates are NEVER leaked to unauthenticated browsers
    const isVerifiedViewer = Boolean(req.session);
    const payload = pagedResults.map((l) => {
      const dist = distanceMap.get(l.id);
      return {
        ...toPublicSummary(l),
        isLocked: !isVerifiedViewer,
        ...(dist !== undefined ? { distanceKm: dist } : {}),
      };
    });

    res.json({
      listings: payload,
      total,
      page: safePage,
      limit,
      totalPages,
    });
  });

  // Property Detail Endpoint — Enforces Backend Visibility Security
  app.get('/api/listings/:id', (req: AuthedRequest, res: Response) => {
    const idOrSlug = sanitizeText(req.params.id, 120);
    const listing = dbState.listings.find((l) => l.id === idOrSlug || l.slug === idOrSlug);
    if (!listing) {
      return res.status(404).json({ error: 'Property listing not found.' });
    }

    const isAdminViewer = req.session?.role === 'super_admin' || req.session?.role === 'admin';
    const isOwnerRealtor =
      req.session?.role === 'realtor' &&
      listing.status !== 'Deleted' &&
      req.session.realtorId === listing.privateAdminData.assignedRealtorId;

    if (!isLiveGenuineListing(listing) && !isAdminViewer && !isOwnerRealtor) {
      return res.status(404).json({ error: 'Property listing not available.' });
    }

    // CRITICAL SECURITY RULE: Never send hidden fields to an unauthenticated browser
    const isVerifiedAccess = Boolean(req.session);

    if (!isVerifiedAccess || !req.session) {
      return res.json({
        listing: toPublicSummary(listing),
        message: 'Sign in to discover complete property information.',
      });
    }

    return res.json({
      listing: toAuthenticatedDetail(listing, req.session),
    });
  });

  // Helper: Authorize access to blurred unit plan preview / WhatsApp enquiry
  const authorizeUnitPlanAccess = (req: AuthedRequest, listing: InternalListingRecord, planIdx: number): boolean => {
    if (isLiveGenuineListing(listing)) return true;
    const isAdminViewer = req.session?.role === 'super_admin' || req.session?.role === 'admin';
    const isOwnerRealtor =
      req.session?.role === 'realtor' &&
      listing.status !== 'Deleted' &&
      req.session.realtorId === listing.privateAdminData?.assignedRealtorId;
    if (isAdminViewer || isOwnerRealtor) return true;
    const exp = typeof req.query.exp === 'string' ? req.query.exp : undefined;
    const sig = typeof req.query.sig === 'string' ? req.query.sig : undefined;
    return verifyUnitPlanToken(listing.id, planIdx, exp, sig);
  };

  const escapeHtml = (input: string): string =>
    input
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  // Server-Blurred Unit Plan Preview Image (NEVER exposes original full-res floor plan!)
  app.get('/api/listings/:id/unit-plans/:index/preview', async (req: AuthedRequest, res: Response) => {
    const idOrSlug = sanitizeText(req.params.id, 120);
    const planIdx = Number(req.params.index);
    if (!Number.isInteger(planIdx) || planIdx < 0 || planIdx > 50) {
      return res.status(400).json({ error: 'Invalid unit plan index.' });
    }
    const listing = dbState.listings.find((l) => l.id === idOrSlug || l.slug === idOrSlug);
    if (!listing || !authorizeUnitPlanAccess(req, listing, planIdx)) {
      return res.status(404).json({ error: 'Unit plan preview not found.' });
    }

    const plans = resolveListingUnitPlans(listing);
    const plan = plans[planIdx];
    if (!plan) {
      return res.status(404).json({ error: 'Unit plan not found for this property.' });
    }

    try {
      const rendered = await generateBlurredUnitPlanPreview(plan.originalImageUrl, plan.configuration);
      res.setHeader('Content-Type', rendered.contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Unit-Plan-Preview', 'blurred');
      return res.send(rendered.buffer);
    } catch {
      return res.status(500).json({ error: 'Unable to render unit plan preview.' });
    }
  });

  // Dynamic Assigned Realtor WhatsApp Redirect for a Specific Unit Plan Configuration
  app.get('/api/listings/:id/unit-plans/:index/whatsapp', (req: AuthedRequest, res: Response) => {
    const idOrSlug = sanitizeText(req.params.id, 120);
    const planIdx = Number(req.params.index);
    if (!Number.isInteger(planIdx) || planIdx < 0 || planIdx > 50) {
      return res.status(400).json({ error: 'Invalid unit plan index.' });
    }
    const listing = dbState.listings.find((l) => l.id === idOrSlug || l.slug === idOrSlug);
    if (!listing || !authorizeUnitPlanAccess(req, listing, planIdx)) {
      return res.status(404).json({ error: 'Property unit plan not found.' });
    }

    const plans = resolveListingUnitPlans(listing);
    const plan = plans[planIdx];
    if (!plan) {
      return res.status(404).json({ error: 'Unit plan configuration not found.' });
    }

    // Live lookup of currently assigned Approved Realtor (reassignment takes effect immediately!)
    const enquiry = resolveUnitPlanWhatsAppEnquiry({
      listing,
      realtors: dbState.realtors,
      siteSettings: dbState.siteSettings,
      configuration: plan.configuration,
    });

    if (enquiry.available && enquiry.whatsappUrl) {
      addAudit(
        req.session || { name: 'Visitor', role: 'client' },
        `Opened WhatsApp unit plan enquiry (${plan.configuration})`,
        'Lead',
        listing.id
      );
      saveStore();
      return res.redirect(302, enquiry.whatsappUrl);
    }

    // Admin-approved fallback view if property has no assigned Approved Realtor or valid WhatsApp number
    const safeMsg = escapeHtml(
      enquiry.fallbackMessage || 'No approved realtor WhatsApp contact is currently assigned to this property.'
    );
    const safeEmail = escapeHtml(enquiry.fallbackContactEmail || '');
    const safePhone = escapeHtml(enquiry.fallbackContactPhone || '');
    const safeConfig = escapeHtml(plan.configuration);
    const safeProject = escapeHtml(enquiry.projectName);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(200).send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Unit Plan Enquiry — BrokersAdda.in</title>
  <style>
    body { font-family: Poppins, -apple-system, BlinkMacSystemFont, sans-serif; background: #F7F8FA; color: #252B33; margin: 0; padding: 32px 16px; }
    .card { max-width: 540px; margin: 40px auto; background: #FFFFFF; border: 1px solid #E8EBEF; padding: 32px; }
    h1 { color: #263B59; font-size: 20px; margin: 0 0 12px; }
    p { color: #55606E; font-size: 14px; line-height: 1.6; margin: 0 0 16px; }
    .meta { background: #F7F8FA; border: 1px solid #E8EBEF; padding: 14px 16px; font-size: 13px; margin-bottom: 18px; }
    .btn { display: inline-block; background: #263B59; color: #FFFFFF; text-decoration: none; padding: 10px 18px; font-size: 13px; font-weight: 500; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Unit Plan Assistance — BrokersAdda.in</h1>
    <p>${safeMsg}</p>
    <div class="meta">
      <div><strong>Property:</strong> ${safeProject}</div>
      <div><strong>Configuration:</strong> ${safeConfig}</div>
      ${safeEmail ? `<div><strong>Platform Desk Email:</strong> ${safeEmail}</div>` : ''}
      ${safePhone ? `<div><strong>Platform Desk Phone:</strong> ${safePhone}</div>` : ''}
    </div>
    <a class="btn" href="/contact">Contact BrokersAdda.in Desk</a>
  </div>
</body>
</html>`);
  });

  // JSON Metadata Endpoint for Dynamic WhatsApp Enquiry Link (respects live assignment & approval)
  app.get('/api/listings/:id/unit-plans/:index/whatsapp-link', (req: AuthedRequest, res: Response) => {
    const idOrSlug = sanitizeText(req.params.id, 120);
    const planIdx = Number(req.params.index);
    if (!Number.isInteger(planIdx) || planIdx < 0 || planIdx > 50) {
      return res.status(400).json({ error: 'Invalid unit plan index.' });
    }
    const listing = dbState.listings.find((l) => l.id === idOrSlug || l.slug === idOrSlug);
    if (!listing || !authorizeUnitPlanAccess(req, listing, planIdx)) {
      return res.status(404).json({ error: 'Property unit plan not found.' });
    }

    const plans = resolveListingUnitPlans(listing);
    const plan = plans[planIdx];
    if (!plan) {
      return res.status(404).json({ error: 'Unit plan configuration not found.' });
    }

    const enquiry = resolveUnitPlanWhatsAppEnquiry({
      listing,
      realtors: dbState.realtors,
      siteSettings: dbState.siteSettings,
      configuration: plan.configuration,
    });

    return res.json({
      ok: true,
      available: enquiry.available,
      realtorAssigned: enquiry.realtorAssigned,
      whatsappUrl: enquiry.whatsappUrl,
      message: enquiry.message,
      projectName: enquiry.projectName,
      configuration: enquiry.configuration,
      propertyId: enquiry.propertyId,
      location: enquiry.location,
      fallbackMessage: enquiry.fallbackMessage,
      fallbackContactEmail: enquiry.fallbackContactEmail,
      fallbackContactPhone: enquiry.fallbackContactPhone,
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
        status: 'Active',
        preferredLocalityIds: [],
        preferredLocalityNames: [],
        savedListingIds: [],
        recentlyViewed: [],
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

  // ---------------------------------------------------------------------------
  // 2B. TEMPORARY PASSWORD-BASED AUTHENTICATION (BUYER & REALTOR)
  // Note: Existing /api/auth/otp/* routes and Twilio/Firebase config above remain
  // safely preserved for future OTP re-integration, but are not called during login.
  // ---------------------------------------------------------------------------
  app.post('/api/auth/buyer/register', (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    if (!checkSlidingWindowLimit(authLoginIpRate, `buyer-reg:${clientIp}`, 15 * 60 * 1000, 15)) {
      return res.status(429).json({ error: 'Too many registration attempts. Please try again in 15 minutes.' });
    }

    const fullName = sanitizeText(req.body?.fullName, 100);
    const norm = normalizeIndianMobile(String(req.body?.mobile || ''));
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const password = String(req.body?.password || '');

    if (!fullName || fullName.length < 2) {
      return res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
    }
    if (!norm.valid) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit Indian (+91) mobile number.' });
    }
    if (email && !isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address or leave it blank.' });
    }
    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'Password must be between 8 and 128 characters long.' });
    }

    const existingClient = dbState.clients.find((c) => c.mobile === norm.national10);
    if (existingClient) {
      return res.status(409).json({
        error: 'An account with this mobile number already exists. Please sign in or use Forgot Password.',
      });
    }

    const { hash, salt } = hashPassword(password);
    const nowIso = new Date().toISOString();
    const newClient: InternalClientRecord = {
      id: `cli-${crypto.randomBytes(4).toString('hex')}`,
      name: fullName,
      mobile: norm.national10,
      email: email || undefined,
      mobileVerified: true,
      status: 'Active',
      passwordHash: hash,
      passwordSalt: salt,
      passwordUpdatedAt: nowIso,
      preferredLocalityIds: [],
      preferredLocalityNames: [],
      savedListingIds: [],
      recentlyViewed: [],
      createdAt: nowIso,
      lastLoginAt: nowIso,
    };
    dbState.clients.unshift(newClient);

    const sessionUser: SessionUser = {
      id: newClient.id,
      role: 'client',
      name: newClient.name,
      mobile: newClient.mobile,
      email: newClient.email,
      mobileVerified: true,
    };
    addAudit(sessionUser, 'Registered new Buyer account with password', 'Session', newClient.id);
    saveStore();

    const token = createSession(sessionUser);
    return res.status(201).json({
      ok: true,
      token,
      user: sessionUser,
      message: `Registration complete! Welcome to BrokersAdda.in, ${newClient.name}.`,
    });
  });

  app.post('/api/auth/buyer/login', (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    if (!checkSlidingWindowLimit(authLoginIpRate, `buyer-login:${clientIp}`, 15 * 60 * 1000, 15)) {
      return res.status(429).json({ error: 'Too many sign-in attempts. Please wait 15 minutes and try again.' });
    }

    const norm = normalizeIndianMobile(String(req.body?.mobile || ''));
    const password = String(req.body?.password || '');

    if (!norm.valid) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit Indian (+91) mobile number.' });
    }
    if (!password) {
      return res.status(400).json({ error: 'Password is required to sign in. Login with mobile number alone is not permitted.' });
    }

    const client = dbState.clients.find((c) => c.mobile === norm.national10);
    if (!client) {
      return res.status(401).json({ error: 'Invalid mobile number or password.' });
    }
    const effectiveStatus = client.status || 'Active';
    if (effectiveStatus !== 'Active') {
      return res.status(403).json({ error: `This Buyer account is currently ${effectiveStatus.toLowerCase()}. Please contact BrokersAdda.in support.` });
    }
    if (!client.passwordHash || !client.passwordSalt) {
      return res.status(403).json({
        code: 'PASSWORD_SETUP_REQUIRED',
        error:
          'Your existing account was created before password login was enabled. Please use "Forgot Password" to verify your account details and set a password.',
      });
    }

    const valid = verifyPassword(password, client.passwordHash, client.passwordSalt);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid mobile number or password.' });
    }

    client.lastLoginAt = new Date().toISOString();
    client.mobileVerified = true;
    const sessionUser: SessionUser = {
      id: client.id,
      role: 'client',
      name: client.name,
      mobile: client.mobile,
      email: client.email,
      mobileVerified: true,
    };
    addAudit(sessionUser, 'Signed in as Buyer with password', 'Session', client.id);
    saveStore();

    const token = createSession(sessionUser);
    return res.json({
      ok: true,
      token,
      user: sessionUser,
      message: `Welcome back, ${client.name}!`,
    });
  });

  app.post('/api/auth/password-reset/request', (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    if (!checkSlidingWindowLimit(passwordResetIpRate, `pw-reset:${clientIp}`, 15 * 60 * 1000, 5)) {
      return res.status(429).json({ error: 'Too many password recovery attempts. Please wait 15 minutes and try again.' });
    }

    const norm = normalizeIndianMobile(String(req.body?.mobile || ''));
    const verificationValue = sanitizeText(req.body?.verificationValue || req.body?.email || req.body?.fullName, 140);

    if (!norm.valid) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit Indian (+91) mobile number.' });
    }
    if (!verificationValue || verificationValue.length < 2) {
      return res.status(400).json({
        error: 'Please enter your registered email address (or registered full name if no email was saved) to verify your identity.',
      });
    }

    const client = dbState.clients.find((c) => c.mobile === norm.national10);
    const genericMismatchError =
      'We could not verify those details against an active Buyer account. Please check your registered mobile number and email address (or registered full name).';

    if (!client || (client.status && client.status !== 'Active')) {
      return res.status(400).json({ error: genericMismatchError });
    }

    const normalizedInput = verificationValue.trim().toLowerCase();
    let identityMatched = false;
    if (client.email) {
      // Account has an email on file — require exact email match
      identityMatched = normalizedInput === client.email.trim().toLowerCase();
    } else {
      // Account was registered without email — require exact registered full name match
      identityMatched = normalizedInput === client.name.trim().toLowerCase();
    }

    if (!identityMatched) {
      return res.status(400).json({ error: genericMismatchError });
    }

    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresInMinutes = 15;
    passwordResetTokens.set(client.mobile, {
      clientId: client.id,
      mobile: client.mobile,
      tokenHash,
      expiresAt: Date.now() + expiresInMinutes * 60 * 1000,
      attempts: 0,
    });

    const nowIso = new Date().toISOString();
    dbState.emailLogs.unshift({
      id: `eml-${crypto.randomBytes(4).toString('hex')}`,
      leadId: `pw-reset-${client.id}`,
      recipientRole: 'Admin',
      recipientEmail: client.email || dbState.siteSettings.adminEmail,
      subject: `[BrokersAdda.in] Buyer Password Recovery Requested (+91 ${client.mobile.slice(0, 2)}******${client.mobile.slice(-2)})`,
      payloadSummary: `Single-use password recovery token issued for client ${client.id}. Expires in ${expiresInMinutes} minutes.`,
      deliveryMode: process.env.SMTP_API_KEY ? 'Sent via SMTP' : 'Demo Mode (SMTP Not Configured)',
      createdAt: nowIso,
    });
    addAudit({ name: client.name, role: 'client' }, 'Requested Buyer password recovery', 'Security', client.id);
    saveStore();

    return res.json({
      ok: true,
      resetToken: rawToken,
      expiresInMinutes,
      message: 'Identity verified. You can now set a new password for your Buyer account.',
    });
  });

  app.post('/api/auth/password-reset/confirm', (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    if (!checkSlidingWindowLimit(passwordResetIpRate, `pw-confirm:${clientIp}`, 15 * 60 * 1000, 10)) {
      return res.status(429).json({ error: 'Too many password reset attempts. Please try again later.' });
    }

    const norm = normalizeIndianMobile(String(req.body?.mobile || ''));
    const resetToken = sanitizeText(req.body?.resetToken, 128);
    const newPassword = String(req.body?.newPassword || '');

    if (!norm.valid || !resetToken) {
      return res.status(400).json({ error: 'Invalid or missing password recovery session. Please restart Forgot Password.' });
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      return res.status(400).json({ error: 'New password must be between 8 and 128 characters long.' });
    }

    const record = passwordResetTokens.get(norm.national10);
    if (!record || Date.now() > record.expiresAt) {
      passwordResetTokens.delete(norm.national10);
      return res.status(400).json({ error: 'Password recovery token has expired or is invalid. Please request a new reset.' });
    }

    record.attempts += 1;
    if (record.attempts > 5) {
      passwordResetTokens.delete(norm.national10);
      return res.status(429).json({ error: 'Too many invalid recovery attempts. Please request a fresh password reset.' });
    }

    const incomingHash = crypto.createHash('sha256').update(resetToken).digest('hex');
    const a = Buffer.from(incomingHash, 'hex');
    const b = Buffer.from(record.tokenHash, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(400).json({ error: 'Invalid password recovery token.' });
    }

    const client = dbState.clients.find((c) => c.id === record.clientId && c.mobile === norm.national10);
    if (!client) {
      passwordResetTokens.delete(norm.national10);
      return res.status(404).json({ error: 'Buyer account not found.' });
    }

    const { hash, salt } = hashPassword(newPassword);
    client.passwordHash = hash;
    client.passwordSalt = salt;
    client.passwordUpdatedAt = new Date().toISOString();
    client.mobileVerified = true;
    passwordResetTokens.delete(norm.national10);

    addAudit({ name: client.name, role: 'client' }, 'Completed Buyer password reset', 'Security', client.id);
    saveStore();

    return res.json({
      ok: true,
      message: 'Password updated successfully. You can now sign in with your mobile number and new password.',
    });
  });

  app.post('/api/auth/realtor/login', (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    if (!checkSlidingWindowLimit(authLoginIpRate, `realtor-login:${clientIp}`, 15 * 60 * 1000, 15)) {
      return res.status(429).json({ error: 'Too many realtor sign-in attempts. Please wait 15 minutes and try again.' });
    }

    const rawIdentifier = sanitizeText(req.body?.identifier || req.body?.mobile || req.body?.email, 140);
    const password = String(req.body?.password || '');

    if (!rawIdentifier) {
      return res.status(400).json({ error: 'Please enter your registered mobile number or email address.' });
    }
    if (!password) {
      return res.status(400).json({ error: 'Password is required to sign in. Login with mobile number alone is not permitted.' });
    }

    const isEmailInput = rawIdentifier.includes('@');
    let realtor: InternalRealtorRecord | undefined;
    if (isEmailInput) {
      const normalizedEmail = rawIdentifier.toLowerCase();
      realtor = dbState.realtors.find((r) => r.email.toLowerCase() === normalizedEmail);
    } else {
      const norm = normalizeIndianMobile(rawIdentifier);
      if (!norm.valid) {
        return res.status(400).json({ error: 'Please enter a valid registered email or 10-digit Indian (+91) mobile number.' });
      }
      realtor = dbState.realtors.find((r) => r.mobile === norm.national10);
    }

    // Never auto-create realtor accounts!
    if (!realtor) {
      return res.status(401).json({ error: 'Invalid realtor credentials.' });
    }

    if (!realtor.passwordHash || !realtor.passwordSalt) {
      return res.status(403).json({
        code: 'REALTOR_PASSWORD_SETUP_REQUIRED',
        error:
          'This legacy realtor account does not yet have a password configured. Please contact the BrokersAdda.in Super Admin to set your secure account password.',
      });
    }

    const valid = verifyPassword(password, realtor.passwordHash, realtor.passwordSalt);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid realtor credentials.' });
    }

    if (realtor.status !== 'Approved') {
      const statusMsg =
        realtor.status === 'Pending'
          ? 'Your realtor profile is currently Pending Approval. You will be able to access the Realtor Portal once an administrator approves your account.'
          : `Your realtor account status is ${realtor.status}. Please contact BrokersAdda.in administration.`;
      return res.status(403).json({ error: statusMsg });
    }

    const sessionUser: SessionUser = {
      id: realtor.id,
      role: 'realtor',
      name: realtor.fullName,
      mobile: realtor.mobile,
      email: realtor.email,
      mobileVerified: true,
      realtorId: realtor.id,
      realtorStatus: realtor.status,
    };
    addAudit(sessionUser, 'Signed into Realtor Portal with password', 'Session', realtor.id);
    saveStore();

    const token = createSession(sessionUser);
    return res.json({
      ok: true,
      token,
      user: sessionUser,
      message: `Welcome back, ${realtor.fullName}!`,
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

      const clientUser: SessionUser = {
        id: fbUser.localId,
        role: 'client',
        name: fbUser.displayName || fbUser.email.split('@')[0],
        email: fbUser.email,
        mobileVerified: true,
      };
      const token = createSession(clientUser);
      res.json({ ok: true, token, user: clientUser });
    } catch (err) {
      console.error('[Auth][GoogleSession] Verification error:', err instanceof Error ? err.message : 'unknown');
      return res.status(500).json({ error: 'Google sign-in verification failed. Please try again.' });
    }
  });

  // ---------------------------------------------------------------------------
  // 3. SITE VISIT REQUEST & DUAL NOTIFICATION + PRIVATE WHATSAPP DEEP-LINK
  // ---------------------------------------------------------------------------
  app.post('/api/listings/:id/site-visits', requireAuth, (req: AuthedRequest, res: Response) => {
    const listing = dbState.listings.find((l) => l.id === req.params.id && isLiveGenuineListing(l));
    if (!listing) {
      return res.status(404).json({ error: 'Published property listing not found.' });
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
    const nowIso = new Date().toISOString();
    const budget = sanitizeText(req.body?.budget, 80);
    const configuration = sanitizeText(req.body?.configuration, 80);
    const source = normalizeLeadSource(req.body?.source, 'Property Details Enquiry');

    const { lead: savedLead, deduplicated, multiPropertyMerged } = upsertLeadWithDeduplication(dbState, {
      clientId: req.session?.role === 'client' ? req.session.id : undefined,
      clientName: name,
      verifiedMobile: mobile,
      email: email || undefined,
      listingId: listing.id,
      listingTitle: listing.title,
      cityName: listing.cityName,
      locality: listing.subLocationName || listing.area || '',
      budget: budget || undefined,
      configuration: configuration || undefined,
      source,
      enquiryType: 'Site Visit',
      preferredVisitDate,
      assignedRealtorId: listing.privateAdminData.assignedRealtorId,
      status: 'New',
      remark,
      actorName: name,
    });
    const leadId = savedLead.id;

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
      subject: `[BrokersAdda.in] ${deduplicated ? 'Updated' : 'New'} Verified Site Visit Request — ${listing.title}`,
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
      deduplicated,
      multiPropertyMerged,
      confirmationMessage: deduplicated
        ? 'Your existing site visit enquiry for this property has been updated and our team has been notified.'
        : multiPropertyMerged
          ? 'This property has been added to your existing BrokersAdda.in enquiry profile and the assigned realtor has been notified.'
          : 'Your verified site visit request has been submitted. Both our platform team and the assigned realtor have been notified.',
      whatsappUrl,
      emailDeliveryMode: deliveryMode,
    });
  });

  // General Website & Client Portal Property Enquiry Endpoint (Direct CRM Integration + Deduplication)
  app.post('/api/enquiries', requireAuth, (req: AuthedRequest, res: Response) => {
    const name = sanitizeText(req.body?.name || req.session?.name, 100);
    const mobile = sanitizeText(req.body?.mobile || req.session?.mobile || '', 15).replace(/\D/g, '');
    const email = sanitizeText(req.body?.email || req.session?.email, 120);
    const listingId = sanitizeText(req.body?.listingId, 80);
    const cityName = sanitizeText(req.body?.cityName, 80);
    const locality = sanitizeText(req.body?.locality, 120);
    const budget = sanitizeText(req.body?.budget, 80);
    const configuration = sanitizeText(req.body?.configuration, 80);
    const remark = sanitizeText(req.body?.remark, 600);
    const preferredVisitDate = sanitizeText(req.body?.preferredVisitDate, 20);
    const source = normalizeLeadSource(req.body?.source, listingId ? 'Property Details Enquiry' : 'Website Enquiry');

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Client name is required.' });
    }
    if (!isValidIndianMobile(mobile)) {
      return res.status(400).json({ error: 'A valid 10-digit Indian mobile number is required.' });
    }
    if (email && !isValidEmail(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }

    const { lead, deduplicated, multiPropertyMerged } = upsertLeadWithDeduplication(dbState, {
      clientId: req.session?.role === 'client' ? req.session.id : undefined,
      clientName: name,
      verifiedMobile: mobile,
      email: email || undefined,
      listingId: listingId || undefined,
      cityName: cityName || undefined,
      locality: locality || undefined,
      budget: budget || undefined,
      configuration: configuration || undefined,
      source,
      enquiryType: preferredVisitDate ? 'Site Visit' : 'Enquiry',
      preferredVisitDate: preferredVisitDate || undefined,
      remark,
      actorName: name,
    });

    saveStore();
    return res.status(201).json({
      ok: true,
      leadId: lead.id,
      deduplicated,
      multiPropertyMerged,
      message: deduplicated
        ? 'Your existing enquiry for this property was updated.'
        : multiPropertyMerged
          ? 'Additional property interest recorded under your client profile.'
          : 'Your property enquiry has been submitted to our Lead Management Desk.',
    });
  });

  // ---------------------------------------------------------------------------
  // 4. REALTOR REGISTRATION & DASHBOARD APIs (Strict City & Ownership Rules)
  // ---------------------------------------------------------------------------
  app.post('/api/realtors/register', (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    if (!checkSlidingWindowLimit(authLoginIpRate, `realtor-reg:${clientIp}`, 15 * 60 * 1000, 10)) {
      return res.status(429).json({ error: 'Too many registration submissions. Please try again shortly.' });
    }

    const fullName = sanitizeText(req.body?.fullName, 100);
    const businessName = sanitizeText(req.body?.businessName, 140);
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const normMob = normalizeIndianMobile(String(req.body?.mobile || ''));
    const normWa = normalizeIndianMobile(String(req.body?.whatsappNumber || req.body?.mobile || ''));
    const mobile = normMob.national10;
    const whatsappNumber = normWa.national10;
    const password = String(req.body?.password || '');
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
    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'Please create an account password between 8 and 128 characters long.' });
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

    const stateObj = dbState.states.find((s) => s.id === stateId) || {
      id: selectedCities[0]!.stateId,
      name: selectedCities[0]!.stateName,
    };

    const derivedOperatingAreas =
      operatingAreas || selectedSubLocations.map((sl) => sl.name).join(', ');

    const { hash, salt } = hashPassword(password);
    const nowIso = new Date().toISOString();
    const newRealtor: InternalRealtorRecord = {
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
      passwordHash: hash,
      passwordSalt: salt,
      passwordUpdatedAt: nowIso,
      createdAt: nowIso,
    };

    dbState.realtors.unshift(newRealtor);
    addAudit({ name: fullName, role: 'realtor' }, 'Submitted new realtor registration (Pending Approval)', 'Realtor', newRealtor.id);
    saveStore();

    res.status(201).json({
      ok: true,
      realtorId: newRealtor.id,
      status: newRealtor.status,
      message: 'Registration received! Your account status is Pending Approval. You can sign in and submit listings once an administrator approves your profile.',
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
      .filter((l) => l.privateAdminData.assignedRealtorId === realtorId && l.status !== 'Deleted')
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
    const inventorySummary = getRealtorInventorySummary(dbState.listings, realtorId || '');
    const notifications = (dbState.platformNotifications || [])
      .filter((n) => n.recipientRole === 'realtor' && n.recipientRealtorId === realtorId)
      .slice(0, 40);

    res.json({
      profile: sanitizeRealtor(profile),
      listings: myListings,
      leads: myLeads,
      serviceLinks,
      inventorySummary,
      notifications,
      unreadNotificationsCount: notifications.filter((n) => !n.read).length,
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
    res.json({ ok: true, profile: sanitizeRealtor(profile) });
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

  // Realtor Create / Update Listing (8-step submission workflow + Resale/Rental strict approval & 50-listing cap)
  app.post('/api/realtor/listings', requireRealtor, (req: AuthedRequest, res: Response) => {
    const realtor = dbState.realtors.find((r) => r.id === req.session!.realtorId);
    if (!realtor || realtor.status !== 'Approved') {
      return res.status(403).json({
        error: 'Only admin-approved realtors can create or submit property listings.',
      });
    }

    const body = req.body || {};

    // STRICT PUBLISHING SECURITY: Realtors can NEVER approve or publish a listing via API
    const requestedStatusRaw = typeof body.status === 'string' ? body.status.trim().toLowerCase() : '';
    if (requestedStatusRaw === 'approved' || requestedStatusRaw === 'published' || requestedStatusRaw === 'live') {
      return res.status(403).json({
        error: 'Realtors cannot directly approve or publish listings. All submissions require Admin approval.',
      });
    }

    const title = sanitizeText(body.title, 180);
    const city = dbState.cities.find((c) => c.id === body.cityId);
    const category = dbState.categories.find((c) => c.id === body.categoryId);
    const listingType = normalizeListingType(body.listingType, 'Primary');
    const resaleRentalPricing = sanitizeResaleRentalPricing(body.resaleRentalPricing);
    const configurations = Array.isArray(body.configurations) ? body.configurations : [];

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

    const isSubmitting = body.submitForApproval === true;
    const isResaleRentalSubmission = listingType === 'Resale' || listingType === 'Rental';

    if (isSubmitting && isResaleRentalSubmission) {
      const pricingErr = validateResaleRentalPricingForSubmission(listingType, resaleRentalPricing, configurations);
      if (pricingErr) {
        return res.status(400).json({ error: pricingErr });
      }
    }

    const nextStatus: ListingStatus = isSubmitting
      ? isResaleRentalSubmission
        ? 'Pending Review'
        : brandCheck.detected
        ? 'Under Review'
        : 'Submitted'
      : 'Draft';

    // Enforce combined 50-listing inventory limit for Resale & Rental listings
    if (isResaleRentalSubmission && INVENTORY_COUNTING_STATUSES.has(nextStatus)) {
      const inventory = getRealtorInventorySummary(dbState.listings, realtor.id);
      if (inventory.used >= inventory.limit) {
        return res.status(400).json({
          code: 'INVENTORY_LIMIT_REACHED',
          error: `You have reached the maximum combined limit of ${REALTOR_RESALE_RENTAL_INVENTORY_LIMIT} active Resale and Rental listings (${inventory.used}/${inventory.limit}). Archive an existing listing before submitting a new one.`,
          inventory,
        });
      }
    }

    if (brandCheck.detected && isSubmitting && !body.acknowledgeBrandReview) {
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
    const nowIso = new Date().toISOString();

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
      unitPlans: sanitizeUnitPlansInput(body.unitPlans, isSafeMediaRef),
      propertyDocuments: sanitizePropertyDocuments(body.propertyDocuments),
      area: resolvedArea,
      postalCode: postalCode || undefined,
      propertyType: sanitizeText(body.propertyType, 100) || category.name,
      listingType,
      resaleRentalPricing,
      submittedAt: isSubmitting ? nowIso : undefined,
      status: nextStatus,
      configurations,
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

    newListing.isDemo = false;
    newListing.statusUpdatedAt = nowIso;

    if (isSubmitting) {
      appendApprovalHistory(newListing, {
        action: 'Submitted',
        toStatus: nextStatus,
        actor: req.session!,
        remarks: isResaleRentalSubmission
          ? `${listingType} listing submitted by ${realtor.fullName} for Admin review.`
          : `Listing submitted by ${realtor.fullName} for Admin review.`,
        timestamp: nowIso,
      });
      if (isResaleRentalSubmission) {
        pushPlatformNotification(dbState, {
          recipientRole: 'admin',
          listingId: newListing.id,
          listingTitle: newListing.title,
          listingType,
          title: `New ${listingType} Submission Pending Review`,
          message: `${realtor.fullName} (${realtor.businessName}) submitted "${newListing.title}" in ${city.name} for Admin approval.`,
          createdAt: nowIso,
        });
      }
    }

    dbState.listings.unshift(newListing);
    addAudit(req.session!, `Created ${listingType} listing (${newListing.status})`, 'Listing', newListing.id);
    saveStore();

    const inventorySummary = getRealtorInventorySummary(dbState.listings, realtor.id);
    res.status(201).json({ ok: true, listing: newListing, inventorySummary });
  });

  // Realtor Edit Existing Listing (Strict ownership, non-publish security, 50-listing cap, & Live-edit re-review trigger)
  app.put('/api/realtor/listings/:id', requireRealtor, (req: AuthedRequest, res: Response) => {
    const listing = dbState.listings.find((l) => l.id === req.params.id && l.status !== 'Deleted');
    if (!listing) return res.status(404).json({ error: 'Listing not found.' });
    if (req.session!.role === 'realtor' && listing.privateAdminData.assignedRealtorId !== req.session!.realtorId) {
      return res.status(403).json({ error: 'Access denied. You can only edit your own listings.' });
    }

    const body = req.body || {};

    // STRICT PUBLISHING SECURITY: Realtors can NEVER approve or publish a listing via API
    const requestedStatusRaw = typeof body.status === 'string' ? body.status.trim().toLowerCase() : '';
    if (
      req.session!.role === 'realtor' &&
      (requestedStatusRaw === 'approved' || requestedStatusRaw === 'published' || requestedStatusRaw === 'live')
    ) {
      return res.status(403).json({
        error: 'Realtors cannot change listing status to Approved or Live. Only authorized Admin actions can approve or publish listings.',
      });
    }

    const title = sanitizeText(body.title, 180) || listing.title;
    const city = dbState.cities.find((c) => c.id === (body.cityId || listing.cityId));
    const category = dbState.categories.find((c) => c.id === (body.categoryId || listing.categoryId));
    const listingType = normalizeListingType(body.listingType ?? listing.listingType, 'Primary');
    const resaleRentalPricing =
      body.resaleRentalPricing !== undefined
        ? sanitizeResaleRentalPricing(body.resaleRentalPricing)
        : listing.resaleRentalPricing;
    const configurations = Array.isArray(body.configurations) ? body.configurations : listing.configurations;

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

    const nextDescription = body.description !== undefined ? sanitizeText(body.description, 4000) : listing.description;
    const nextHighlights = body.highlights
      ? {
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
        }
      : listing.highlights;

    const brandCheck = detectBrandNames(
      {
        'Listing Title': title,
        'Project Description': nextDescription,
        Amenities: allAmenities.join(' '),
        Highlights: JSON.stringify(nextHighlights),
        'Video URL': sanitizeText(body.videoUrl ?? listing.videoUrl ?? '', 300),
      },
      [originalDeveloperName, originalProjectName]
    );

    const isSubmitting = body.submitForApproval === true;
    const isResaleRentalListing = listingType === 'Resale' || listingType === 'Rental';

    if (isSubmitting && isResaleRentalListing) {
      const pricingErr = validateResaleRentalPricingForSubmission(listingType, resaleRentalPricing, configurations);
      if (pricingErr) {
        return res.status(400).json({ error: pricingErr });
      }
    }

    if (brandCheck.detected && isSubmitting && !body.acknowledgeBrandReview) {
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
    const subLoc =
      body.subLocationId !== undefined || body.cityId !== undefined
        ? resolveListingSubLocation(city.id, body.subLocationId, area)
        : {
            subLocationId: listing.subLocationId,
            subLocationName: listing.subLocationName,
            subLocationSlug: listing.subLocationSlug,
          };
    const nextArea = area || subLoc.subLocationName || '';
    const nextMainImage =
      typeof body.mainImage === 'string' && isSafeMediaRef(body.mainImage.trim())
        ? body.mainImage.trim()
        : listing.mainImage;
    const cleanedGallery = Array.isArray(body.galleryImages) ? sanitizeMediaList(body.galleryImages) : [];
    const nextGalleryImages = cleanedGallery.length > 0 ? cleanedGallery : listing.galleryImages;
    const nextFloorPlans = Array.isArray(body.floorPlanImages)
      ? sanitizeMediaList(body.floorPlanImages)
      : listing.floorPlanImages;
    const nextDocs = Array.isArray(body.propertyDocuments)
      ? sanitizePropertyDocuments(body.propertyDocuments)
      : listing.propertyDocuments;

    const previousStatus = listing.status;
    const wasLive = previousStatus === 'Published';
    const importantChangesOnLive =
      wasLive &&
      hasImportantLiveListingChanges(listing, {
        title,
        cityId: city.id,
        subLocationId: subLoc.subLocationId,
        area: nextArea,
        categoryId: category.id,
        propertyType: sanitizeText(body.propertyType ?? listing.propertyType, 100) || category.name,
        listingType,
        resaleRentalPricing,
        configurations,
        highlights: nextHighlights,
        description: nextDescription,
        mainImage: nextMainImage,
        galleryImages: nextGalleryImages,
        floorPlanImages: nextFloorPlans,
        propertyDocuments: nextDocs,
        propertyAddress,
      });

    let nextStatus: ListingStatus;
    let reReviewTriggered = false;
    if (wasLive && importantChangesOnLive) {
      // Editing important details of a Live listing MUST trigger Admin re-review
      nextStatus = 'Pending Review';
      reReviewTriggered = true;
    } else if (wasLive && !importantChangesOnLive) {
      nextStatus = 'Published';
    } else if (isSubmitting) {
      nextStatus = isResaleRentalListing ? 'Pending Review' : brandCheck.detected ? 'Under Review' : 'Submitted';
    } else {
      nextStatus = 'Draft';
    }

    // Enforce combined 50-listing inventory limit for Resale & Rental listings on edit/resubmit
    const ownerRealtorId = listing.privateAdminData.assignedRealtorId || req.session!.realtorId || '';
    if (isResaleRentalListing && INVENTORY_COUNTING_STATUSES.has(nextStatus) && ownerRealtorId) {
      const otherInventory = getRealtorInventorySummary(dbState.listings, ownerRealtorId, listing.id);
      if (otherInventory.used >= otherInventory.limit) {
        return res.status(400).json({
          code: 'INVENTORY_LIMIT_REACHED',
          error: `You have reached the maximum combined limit of ${REALTOR_RESALE_RENTAL_INVENTORY_LIMIT} active Resale and Rental listings (${otherInventory.used}/${otherInventory.limit}). Archive an existing listing before resubmitting.`,
          inventory: otherInventory,
        });
      }
    }

    const nowIso = new Date().toISOString();
    listing.title = title;
    listing.stateId = city.stateId;
    listing.cityId = city.id;
    listing.cityName = city.name;
    listing.stateName = city.stateName;
    listing.subLocationId = subLoc.subLocationId;
    listing.subLocationName = subLoc.subLocationName;
    listing.subLocationSlug = subLoc.subLocationSlug;
    listing.categoryId = category.id;
    listing.categoryName = category.name;
    listing.area = nextArea;
    listing.postalCode = postalCode || undefined;
    listing.propertyType = sanitizeText(body.propertyType ?? listing.propertyType, 100) || category.name;
    listing.listingType = listingType;
    listing.resaleRentalPricing = resaleRentalPricing;
    listing.configurations = configurations;
    listing.highlights = nextHighlights;
    listing.featuredAmenities = featuredAmenities;
    listing.allAmenities = allAmenities;
    listing.description = nextDescription;
    if (Array.isArray(body.nearbyPlaces)) listing.nearbyPlaces = body.nearbyPlaces;
    listing.mainImage = nextMainImage;
    listing.galleryImages = nextGalleryImages;
    listing.floorPlanImages = nextFloorPlans;
    if (Array.isArray(body.unitPlans)) {
      listing.unitPlans = sanitizeUnitPlansInput(body.unitPlans, isSafeMediaRef);
    }
    listing.propertyDocuments = nextDocs;
    if (body.seoTitle !== undefined) listing.seoTitle = sanitizeText(body.seoTitle, 180) || undefined;
    if (body.seoDescription !== undefined) listing.seoDescription = sanitizeText(body.seoDescription, 320) || undefined;
    listing.videoUrl = sanitizeText(body.videoUrl ?? listing.videoUrl ?? '', 300) || undefined;
    if (body.videoPlatform) listing.videoPlatform = body.videoPlatform;
    if (body.videoThumbnail !== undefined) listing.videoThumbnail = sanitizeText(body.videoThumbnail, 400) || undefined;

    // Preserve historical approvalHistory & previous rejection reasons — NEVER wipe them!
    listing.status = nextStatus;
    listing.statusUpdatedAt = nowIso;
    if (nextStatus === 'Pending Review' || nextStatus === 'Submitted' || nextStatus === 'Under Review') {
      listing.submittedAt = nowIso;
    }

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
      reraNumbers: Array.isArray(body.reraNumbers)
        ? body.reraNumbers.map((r: unknown) => sanitizeText(r, 80)).filter(Boolean)
        : listing.privateAdminData.reraNumbers,
      reraVerificationStatus:
        body.reraVerificationStatus !== undefined
          ? sanitizeText(body.reraVerificationStatus, 260) || undefined
          : listing.privateAdminData.reraVerificationStatus,
      brandAlertTriggered: brandCheck.detected,
      brandAlertMatches: brandCheck.matches,
    };

    const realtorName = listing.privateAdminData.assignedRealtorName || req.session!.name;
    if (reReviewTriggered) {
      appendApprovalHistory(listing, {
        action: 'Re-Review Triggered',
        fromStatus: previousStatus,
        toStatus: 'Pending Review',
        actor: req.session!,
        remarks: 'Important details of a Live listing were modified by Realtor — automatically moved to Pending Review for Admin re-approval.',
        timestamp: nowIso,
      });
      pushPlatformNotification(dbState, {
        recipientRole: 'admin',
        listingId: listing.id,
        listingTitle: listing.title,
        listingType,
        title: `Live ${listingType} Listing Modified — Re-Review Required`,
        message: `${realtorName} edited important details on "${listing.title}". The listing has been moved to Pending Review until re-approved.`,
        createdAt: nowIso,
      });
    } else if (isSubmitting && (previousStatus === 'Rejected' || previousStatus === 'Changes Requested')) {
      appendApprovalHistory(listing, {
        action: 'Resubmitted',
        fromStatus: previousStatus,
        toStatus: nextStatus,
        actor: req.session!,
        remarks: `Listing updated and resubmitted by ${realtorName} after ${previousStatus}.`,
        timestamp: nowIso,
      });
      if (isResaleRentalListing) {
        pushPlatformNotification(dbState, {
          recipientRole: 'admin',
          listingId: listing.id,
          listingTitle: listing.title,
          listingType,
          title: `${listingType} Listing Resubmitted for Review`,
          message: `${realtorName} updated and resubmitted "${listing.title}" (${city.name}) for Admin approval.`,
          createdAt: nowIso,
        });
      }
    } else if (isSubmitting && previousStatus !== nextStatus) {
      appendApprovalHistory(listing, {
        action: 'Submitted',
        fromStatus: previousStatus,
        toStatus: nextStatus,
        actor: req.session!,
        remarks: `Listing submitted by ${realtorName} for Admin review.`,
        timestamp: nowIso,
      });
      if (isResaleRentalListing) {
        pushPlatformNotification(dbState, {
          recipientRole: 'admin',
          listingId: listing.id,
          listingTitle: listing.title,
          listingType,
          title: `New ${listingType} Submission Pending Review`,
          message: `${realtorName} submitted "${listing.title}" (${city.name}) for Admin review.`,
          createdAt: nowIso,
        });
      }
    }

    addAudit(
      req.session!,
      reReviewTriggered
        ? `Edited Live ${listingType} listing — moved to Pending Review for Admin re-approval`
        : `Updated ${listingType} listing (${previousStatus} → ${listing.status})`,
      'Listing',
      listing.id
    );
    saveStore();

    const inventorySummary = ownerRealtorId
      ? getRealtorInventorySummary(dbState.listings, ownerRealtorId)
      : undefined;
    res.json({ ok: true, listing, reReviewTriggered, inventorySummary });
  });

  // Realtor Lead Status Update (Enforces strict Realtor Lead Isolation!)
  app.patch('/api/realtor/leads/:id', requireRealtor, (req: AuthedRequest, res: Response) => {
    const lead = dbState.leads.find((l) => l.id === req.params.id);
    if (!lead) return res.status(404).json({ error: 'Lead not found.' });

    // CRITICAL PRIVACY RULE: Realtors must NEVER access or mutate another realtor's leads
    if (req.session!.role === 'realtor' && lead.assignedRealtorId !== req.session!.realtorId) {
      return res.status(403).json({ error: 'Access denied. This lead is not assigned to your account.' });
    }

    const allowedStatuses = [
      ...CRM_LEAD_STATUSES,
      'Visit Scheduled',
      'Visit Completed',
      'Not Interested',
      'Closed',
    ];
    const nowIso = new Date().toISOString();
    let modified = false;
    if (allowedStatuses.includes(req.body?.status)) {
      const nextStatus = normalizeLeadStatus(req.body.status);
      if (lead.status !== nextStatus) {
        lead.statusHistory = lead.statusHistory || [];
        lead.statusHistory.unshift({
          id: `st-${crypto.randomBytes(3).toString('hex')}`,
          fromStatus: lead.status,
          toStatus: nextStatus,
          changedBy: req.session!.name,
          note: sanitizeText(req.body?.note, 300) || undefined,
          timestamp: nowIso,
        });
        lead.status = nextStatus;
        modified = true;
      }
    }
    if (typeof req.body?.realtorNotes === 'string') {
      const note = sanitizeText(req.body.realtorNotes, 800);
      lead.realtorNotes = note;
      if (note) {
        lead.communications = lead.communications || [];
        lead.communications.unshift({
          id: `comm-${crypto.randomBytes(3).toString('hex')}`,
          channel: 'Phone Call',
          summary: note,
          loggedBy: req.session!.name,
          timestamp: nowIso,
        });
      }
      modified = true;
    }
    if (modified) {
      lead.updatedAt = nowIso;
      saveStore();
    }
    res.json({ ok: true, lead });
  });

  // ---------------------------------------------------------------------------
  // 5. SUPER ADMIN MANAGEMENT APIs
  // ---------------------------------------------------------------------------
  app.get('/api/admin/overview', requireAdmin, (_req: AuthedRequest, res: Response) => {
    // Opportunistically purge expired 30-day deleted records before rendering Admin overview
    if (purgeExpiredDeletedListings(dbState) > 0) {
      saveStore();
    }

    const activeListings = dbState.listings.filter((l) => l.status !== 'Deleted');
    const publishedCount = dbState.listings.filter(isLiveGenuineListing).length;
    const pendingListingCount = dbState.listings.filter(
      (l) => !l.isDemo && (l.status === 'Pending Review' || l.status === 'Submitted' || l.status === 'Under Review')
    ).length;
    const rejectedListingCount = dbState.listings.filter((l) => l.status === 'Rejected').length;
    const archivedListingCount = dbState.listings.filter((l) => l.status === 'Archived').length;
    const deletedListingCount = dbState.listings.filter((l) => l.status === 'Deleted').length;
    const demoListingCount = dbState.listings.filter((l) => Boolean(l.isDemo) && l.status !== 'Deleted').length;
    const pendingRealtorCount = dbState.realtors.filter((r) => r.status === 'Pending').length;
    const approvedRealtorCount = dbState.realtors.filter((r) => r.status === 'Approved').length;
    const totalAdImpressions = dbState.advertisements.reduce((sum, a) => sum + a.impressions, 0);
    const totalAdClicks = dbState.advertisements.reduce((sum, a) => sum + a.clicks, 0);
    const contactEnquiries = dbState.contactEnquiries || [];

    const pendingResaleRentalCount = dbState.listings.filter(
      (l) => !l.isDemo && l.status !== 'Deleted' && isResaleOrRental(l) && PENDING_REVIEW_STATUSES.has(l.status)
    ).length;
    const unreadAdminNotifications = (dbState.platformNotifications || []).filter(
      (n) => n.recipientRole === 'admin' && !n.read
    ).length;

    res.json({
      metrics: {
        totalRealtors: dbState.realtors.length,
        pendingRealtorApprovals: pendingRealtorCount,
        approvedRealtors: approvedRealtorCount,
        totalListings: activeListings.length,
        pendingListingApprovals: pendingListingCount,
        pendingResaleRentalApprovals: pendingResaleRentalCount,
        unreadAdminNotifications,
        publishedListings: publishedCount,
        rejectedListings: rejectedListingCount,
        archivedListings: archivedListingCount,
        deletedListings: deletedListingCount,
        demoListings: demoListingCount,
        totalClientLeads: dbState.leads.length,
        siteVisitRequests: dbState.leads.length,
        activeCities: dbState.cities.filter((c) => c.openForRealtorRegistration).length,
        totalStates: dbState.states.length,
        totalCities: dbState.cities.length,
        totalSubLocations: dbState.subLocations.length,
        contactEnquiriesNew: contactEnquiries.filter((e) => e.status === 'New').length,
        totalAdImpressions,
        totalAdClicks,
      },
      realtors: dbState.realtors.map(sanitizeRealtor),
      listings: dbState.listings,
      leads: dbState.leads,
      emailLogs: dbState.emailLogs,
      states: [...dbState.states].sort((a, b) => a.name.localeCompare(b.name)),
      cities: sortCitiesByPriority(dbState.cities),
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
      clients: dbState.clients.map(sanitizeClient),
      auditLogs: dbState.auditLogs,
      privacyRequests: dbState.privacyRequests,
      contactEnquiries,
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
    res.json({ ok: true, realtor: sanitizeRealtor(realtor) });
  });

  // Admin: Set or Reset Password for a Realtor Account (securely enables legacy OTP-only realtors)
  app.post('/api/admin/realtors/:id/set-password', requireAdmin, (req: AuthedRequest, res: Response) => {
    const realtor = dbState.realtors.find((r) => r.id === req.params.id);
    if (!realtor) return res.status(404).json({ error: 'Realtor not found.' });

    const password = String(req.body?.password || '');
    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'Realtor password must be between 8 and 128 characters long.' });
    }

    const { hash, salt } = hashPassword(password);
    realtor.passwordHash = hash;
    realtor.passwordSalt = salt;
    realtor.passwordUpdatedAt = new Date().toISOString();

    addAudit(req.session!, `Set/reset login password for realtor ${realtor.fullName}`, 'Security', realtor.id);
    saveStore();
    res.json({
      ok: true,
      realtor: sanitizeRealtor(realtor),
      message: `Password updated for ${realtor.fullName}. They can now sign into the Realtor Portal.`,
    });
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
      unitPlans: sanitizeUnitPlansInput(body.unitPlans, isSafeMediaRef),
      propertyDocuments: sanitizePropertyDocuments(body.propertyDocuments),
      area: resolvedArea,
      postalCode: postalCode || undefined,
      propertyType: sanitizeText(body.propertyType, 100) || category.name,
      listingType: normalizeListingType(body.listingType, 'Primary'),
      resaleRentalPricing: sanitizeResaleRentalPricing(body.resaleRentalPricing),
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

    newListing.isDemo = false;
    newListing.statusUpdatedAt = new Date().toISOString();
    dbState.listings.unshift(newListing);
    addAudit(req.session!, `Admin created listing (${newListing.status})`, 'Listing', newListing.id);
    saveStore();
    res.status(201).json({ ok: true, listing: newListing });
  });

  // Admin: Manage & Fully Edit Listings (Preserves unmodified fields; updates every property section safely)
  app.patch('/api/admin/listings/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const listing = dbState.listings.find((l) => l.id === req.params.id);
    if (!listing) return res.status(404).json({ error: 'Listing not found.' });

    if (listing.status === 'Deleted') {
      return res.status(400).json({
        error: 'Deleted listings must be restored via the 30-day recovery workflow before editing or changing status.',
      });
    }

    const previousStatus = listing.status;
    let statusChanged = false;

    if (req.body.title !== undefined) {
      const nextTitle = sanitizeText(req.body.title, 180);
      if (nextTitle.length < 8) {
        return res.status(400).json({ error: 'Please provide a descriptive brand-neutral listing title (min 8 characters).' });
      }
      listing.title = nextTitle;
    }
    if (req.body.status !== undefined) {
      const requestedStatus = req.body.status as ListingStatus;
      if (!ALLOWED_LISTING_STATUSES.has(requestedStatus)) {
        return res.status(400).json({ error: `Invalid listing status "${String(req.body.status)}".` });
      }
      if (requestedStatus === 'Deleted') {
        return res.status(400).json({ error: 'Use DELETE /api/admin/listings/:id to move a listing to Recently Deleted.' });
      }
      if (listing.isDemo && requestedStatus === 'Published') {
        return res.status(400).json({
          error: 'Demo/sample properties are blocked from being published Live on BrokersAdda.in.',
        });
      }
      if (requestedStatus !== listing.status) {
        listing.status = requestedStatus;
        listing.statusUpdatedAt = new Date().toISOString();
        statusChanged = true;
        if (requestedStatus === 'Published') {
          listing.publishedAt = new Date().toISOString();
          listing.archivedAt = undefined;
        } else if (requestedStatus === 'Archived') {
          listing.archivedAt = new Date().toISOString();
        }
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
    if (req.body.listingType !== undefined) {
      listing.listingType = normalizeListingType(req.body.listingType, listing.listingType || 'Primary');
    }
    if (req.body.resaleRentalPricing !== undefined) {
      listing.resaleRentalPricing = sanitizeResaleRentalPricing(req.body.resaleRentalPricing);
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
    if (Array.isArray(req.body.unitPlans)) {
      listing.unitPlans = sanitizeUnitPlansInput(req.body.unitPlans, isSafeMediaRef);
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
    if (req.body.assignedRealtorId !== undefined) {
      const nextRelId = sanitizeText(req.body.assignedRealtorId, 80);
      if (!nextRelId) {
        listing.privateAdminData.assignedRealtorId = '';
        listing.privateAdminData.assignedRealtorName = 'Unassigned';
        listing.realtorBadge = undefined;
      } else {
        const targetRel = dbState.realtors.find((r) => r.id === nextRelId);
        if (targetRel) {
          listing.privateAdminData.assignedRealtorId = targetRel.id;
          listing.privateAdminData.assignedRealtorName = targetRel.fullName;
          listing.realtorBadge = {
            city: listing.cityName,
            yearsOfExperience: targetRel.yearsOfExperience,
            reraVerified: Boolean(targetRel.reraNumber),
          };
        }
      }
    }
    if (req.body.adminNotes !== undefined) {
      listing.privateAdminData.adminNotes = sanitizeText(req.body.adminNotes, 500);
    }
    if (req.body.clearBrandAlert) {
      listing.privateAdminData.brandAlertTriggered = false;
    }

    const auditSummary = statusChanged
      ? `Changed listing status: ${previousStatus} → ${listing.status}`
      : `Updated listing (${listing.status})`;
    addAudit(req.session!, auditSummary, 'Listing', listing.id);
    saveStore();
    res.json({ ok: true, listing });
  });

  // Admin: Soft Delete Listing -> Moves to Recently Deleted (30-Day Recovery Window)
  app.delete('/api/admin/listings/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const listing = dbState.listings.find((l) => l.id === req.params.id);
    if (!listing) return res.status(404).json({ error: 'Listing not found.' });
    if (listing.status === 'Deleted') {
      return res.status(400).json({ error: 'Listing is already in Recently Deleted.' });
    }

    const now = new Date();
    const purgeAt = new Date(now.getTime() + SOFT_DELETE_RETENTION_MS);
    listing.previousStatus = listing.status;
    listing.status = 'Deleted';
    listing.deletedAt = now.toISOString();
    listing.deletedBy = req.session!.name;
    listing.purgeAt = purgeAt.toISOString();
    listing.statusUpdatedAt = now.toISOString();

    addAudit(
      req.session!,
      `Soft-deleted listing "${listing.title}" (${listing.previousStatus} → Deleted; recoverable until ${purgeAt.toISOString().slice(0, 10)})`,
      'Listing',
      listing.id
    );
    saveStore();
    res.json({
      ok: true,
      listing,
      message: `Listing moved to Recently Deleted. Recoverable for ${SOFT_DELETE_RETENTION_DAYS} days.`,
    });
  });

  // Admin: Restore Soft-Deleted Listing within 30 Days
  // Previously Published properties NEVER auto-publish on restore — they return to Pending Review for explicit Admin approval.
  app.post('/api/admin/listings/:id/restore', requireAdmin, (req: AuthedRequest, res: Response) => {
    const listing = dbState.listings.find((l) => l.id === req.params.id);
    if (!listing) return res.status(404).json({ error: 'Listing not found.' });
    if (listing.status !== 'Deleted') {
      return res.status(409).json({ error: 'Listing is not in Recently Deleted (already active or restored).' });
    }

    const purgeMs = listing.purgeAt
      ? Date.parse(listing.purgeAt)
      : listing.deletedAt
      ? Date.parse(listing.deletedAt) + SOFT_DELETE_RETENTION_MS
      : NaN;
    if (Number.isFinite(purgeMs) && Date.now() >= purgeMs) {
      purgeExpiredDeletedListings(dbState);
      saveStore();
      return res.status(410).json({ error: '30-day recovery period has expired and this listing has been permanently purged.' });
    }

    const originalPrev = listing.previousStatus || 'Draft';
    const restoredStatus: ListingStatus =
      originalPrev === 'Published' || originalPrev === 'Deleted' ? 'Pending Review' : originalPrev;

    listing.status = restoredStatus;
    listing.deletedAt = undefined;
    listing.deletedBy = undefined;
    listing.purgeAt = undefined;
    listing.previousStatus = undefined;
    listing.statusUpdatedAt = new Date().toISOString();

    addAudit(
      req.session!,
      `Restored listing "${listing.title}" from Recently Deleted → ${restoredStatus} (previous: ${originalPrev})`,
      'Listing',
      listing.id
    );
    saveStore();
    res.json({
      ok: true,
      listing,
      restoredStatus,
      message:
        originalPrev === 'Published'
          ? 'Property restored to Pending Review. Review and explicitly publish it to make it Live again.'
          : `Property restored to ${restoredStatus}.`,
    });
  });

  // Admin: Permanent Purge of a Recently Deleted Listing (Removes record & local sketches, suppresses re-seeding)
  app.delete('/api/admin/listings/:id/permanent', requireAdmin, (req: AuthedRequest, res: Response) => {
    const idx = dbState.listings.findIndex((l) => l.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Listing not found.' });
    const target = dbState.listings[idx];
    if (target.status !== 'Deleted') {
      return res.status(400).json({ error: 'Only listings in Recently Deleted can be permanently purged.' });
    }

    const [removed] = dbState.listings.splice(idx, 1);
    for (const sk of removed.sketches || []) {
      deleteSketchFileIfPresent(sk.sketchUrl);
    }
    if (!dbState.migrations) dbState.migrations = {};
    if (!Array.isArray(dbState.migrations.suppressedListingIds)) {
      dbState.migrations.suppressedListingIds = [];
    }
    if (!dbState.migrations.suppressedListingIds.includes(removed.id)) {
      dbState.migrations.suppressedListingIds.push(removed.id);
    }

    addAudit(req.session!, `Permanently purged listing "${removed.title}"`, 'Listing', removed.id);
    saveStore();
    res.json({ ok: true, id: removed.id });
  });

  // ---------------------------------------------------------------------------
  // 5A-2. ADMIN RESALE & RENTAL LISTING APPROVALS + NOTIFICATIONS
  // ---------------------------------------------------------------------------
  app.get('/api/admin/resale-rental-approvals', requireAdmin, (_req: AuthedRequest, res: Response) => {
    const payload = buildResaleRentalApprovalsPayload(dbState);
    res.json(payload);
  });

  app.post('/api/admin/resale-rental-approvals/:id/decision', requireAdmin, (req: AuthedRequest, res: Response) => {
    const listing = dbState.listings.find((l) => l.id === req.params.id && l.status !== 'Deleted');
    if (!listing) {
      return res.status(404).json({ error: 'Listing not found.' });
    }
    if (!isResaleOrRental(listing)) {
      return res.status(400).json({ error: 'This endpoint manages Resale and Rental property approvals only.' });
    }
    if (listing.isDemo) {
      return res.status(400).json({ error: 'Demo properties cannot be approved or published Live.' });
    }

    const action = sanitizeText(req.body?.action, 40).toLowerCase();
    const remarks = sanitizeText(req.body?.remarks, 800);
    const allowedActions = new Set([
      'approve',
      'publish',
      'reject',
      'request_changes',
      'return_to_realtor',
      'archive',
    ]);
    if (!allowedActions.has(action)) {
      return res.status(400).json({ error: 'Invalid approval decision action.' });
    }

    if (action === 'reject' && remarks.length < 5) {
      return res.status(400).json({ error: 'A clear rejection reason (minimum 5 characters) is mandatory when rejecting a listing.' });
    }
    if ((action === 'request_changes' || action === 'return_to_realtor') && remarks.length < 5) {
      return res.status(400).json({ error: 'Please specify the required corrections or documents (minimum 5 characters) before returning the listing.' });
    }

    const previousStatus = listing.status;
    const nowIso = new Date().toISOString();
    let nextStatus: ListingStatus = listing.status;
    let historyAction: 'Approved' | 'Published Live' | 'Rejected' | 'Changes Requested' | 'Returned to Realtor' | 'Archived' = 'Approved';
    let notificationTitle = '';
    let notificationMessage = '';

    if (action === 'approve') {
      nextStatus = 'Approved';
      historyAction = 'Approved';
      listing.approvedAt = nowIso;
      listing.approvedBy = req.session!.name;
      notificationTitle = `${listing.listingType} Listing Approved by Admin`;
      notificationMessage = `"${listing.title}" has been approved by Admin${remarks ? ` — Note: ${remarks}` : '. It is now queued for Live publishing.'}`;
    } else if (action === 'publish') {
      nextStatus = 'Published';
      historyAction = 'Published Live';
      listing.approvedAt = listing.approvedAt || nowIso;
      listing.approvedBy = listing.approvedBy || req.session!.name;
      listing.publishedAt = nowIso;
      listing.archivedAt = undefined;
      notificationTitle = `${listing.listingType} Listing Published Live`;
      notificationMessage = `"${listing.title}" is now Live on BrokersAdda.in${remarks ? ` — Note: ${remarks}` : '.'}`;
    } else if (action === 'reject') {
      nextStatus = 'Rejected';
      historyAction = 'Rejected';
      listing.lastRejectionReason = remarks;
      notificationTitle = `${listing.listingType} Listing Rejected`;
      notificationMessage = `"${listing.title}" was rejected by Admin. Reason: ${remarks}. You may edit and resubmit the listing for re-review.`;
    } else if (action === 'request_changes') {
      nextStatus = 'Changes Requested';
      historyAction = 'Changes Requested';
      listing.lastCorrectionNote = remarks;
      notificationTitle = `Corrections Requested on ${listing.listingType} Listing`;
      notificationMessage = `Admin requested updates/documents for "${listing.title}": ${remarks}. Please edit and resubmit.`;
    } else if (action === 'return_to_realtor') {
      nextStatus = 'Changes Requested';
      historyAction = 'Returned to Realtor';
      listing.lastCorrectionNote = remarks;
      notificationTitle = `${listing.listingType} Listing Returned for Editing`;
      notificationMessage = `Admin returned "${listing.title}" for editing: ${remarks}. Please update the listing and resubmit for approval.`;
    } else if (action === 'archive') {
      nextStatus = 'Archived';
      historyAction = 'Archived';
      listing.archivedAt = nowIso;
      notificationTitle = `${listing.listingType} Listing Archived`;
      notificationMessage = `"${listing.title}" has been archived by Admin${remarks ? ` — Note: ${remarks}` : '.'}`;
    }

    listing.status = nextStatus;
    listing.statusUpdatedAt = nowIso;

    const historyEntry = appendApprovalHistory(listing, {
      action: historyAction,
      fromStatus: previousStatus,
      toStatus: nextStatus,
      actor: req.session!,
      remarks: remarks || undefined,
      timestamp: nowIso,
    });

    const assignedRealtorId = listing.privateAdminData?.assignedRealtorId;
    if (assignedRealtorId) {
      pushPlatformNotification(dbState, {
        recipientRole: 'realtor',
        recipientRealtorId: assignedRealtorId,
        listingId: listing.id,
        listingTitle: listing.title,
        listingType: listing.listingType,
        title: notificationTitle,
        message: notificationMessage,
        createdAt: nowIso,
      });
    }

    addAudit(
      req.session!,
      `Resale/Rental approval: ${historyAction} "${listing.title}" (${previousStatus} → ${nextStatus})${remarks ? ` — ${remarks}` : ''}`,
      'Listing',
      listing.id
    );
    saveStore();

    return res.json({
      ok: true,
      listing,
      historyEntry,
      inventorySummary: assignedRealtorId
        ? getRealtorInventorySummary(dbState.listings, assignedRealtorId)
        : undefined,
    });
  });

  app.post('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res: Response) => {
    const notifications = dbState.platformNotifications || [];
    const target = notifications.find((n) => n.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'Notification not found.' });

    const isAdminUser = req.session!.role === 'super_admin' || req.session!.role === 'admin';
    const isOwnerRealtor =
      req.session!.role === 'realtor' &&
      target.recipientRole === 'realtor' &&
      target.recipientRealtorId === req.session!.realtorId;
    if (!(isAdminUser && target.recipientRole === 'admin') && !isOwnerRealtor) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    target.read = true;
    saveStore();
    return res.json({ ok: true, notification: target });
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res: Response) => {
    const notifications = dbState.platformNotifications || [];
    const isAdminUser = req.session!.role === 'super_admin' || req.session!.role === 'admin';
    let updated = 0;
    for (const n of notifications) {
      if (isAdminUser && n.recipientRole === 'admin' && !n.read) {
        n.read = true;
        updated += 1;
      } else if (
        req.session!.role === 'realtor' &&
        n.recipientRole === 'realtor' &&
        n.recipientRealtorId === req.session!.realtorId &&
        !n.read
      ) {
        n.read = true;
        updated += 1;
      }
    }
    if (updated > 0) saveStore();
    return res.json({ ok: true, updated });
  });

  // ---------------------------------------------------------------------------
  // 5B. 2D ARCHITECTURAL SKETCH CONVERSION & MEDIA SERVING (Admin Studio)
  // ---------------------------------------------------------------------------
  app.get('/api/sketches/:filename', (req: Request, res: Response) => {
    const filename = path.basename(String(req.params.filename || ''));
    if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
      return res.status(400).json({ error: 'Invalid sketch filename.' });
    }
    const fullPath = path.resolve(SKETCHES_DIR, filename);
    if (!fullPath.startsWith(SKETCHES_DIR + path.sep) || !fs.existsSync(fullPath)) {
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
    const style = normalizeSketchStyle(req.body?.style);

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
          style,
        });
        const newItem: PropertySketchItem = {
          id: generated.sketchId,
          sourceImageUrl: sourceUrl,
          sketchUrl: generated.sketchUrl,
          status: 'Pending',
          style: generated.style,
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
        `Generated ${succeeded.length} architectural sketch(es) [${style}] for ${listing.title} (Pending Review)`,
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

  app.post('/api/admin/listings/:id/sketches/:sketchId/regenerate', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const listing = dbState.listings.find((l) => l.id === req.params.id);
    if (!listing) return res.status(404).json({ error: 'Listing not found.' });
    const existing = (listing.sketches || []).find((s) => s.id === req.params.sketchId);
    if (!existing) return res.status(404).json({ error: 'Sketch not found.' });

    const style = normalizeSketchStyle(req.body?.style || existing.style);
    try {
      const generated = await generateArchitecturalSketch({
        listingId: listing.id,
        sourceImageUrl: existing.sourceImageUrl,
        listingTitle: listing.title,
        style,
      });
      const newItem: PropertySketchItem = {
        id: generated.sketchId,
        sourceImageUrl: existing.sourceImageUrl,
        sketchUrl: generated.sketchUrl,
        status: 'Pending',
        style: generated.style,
        createdAt: new Date().toISOString(),
        modelUsed: generated.modelUsed,
      };
      if (!Array.isArray(listing.sketches)) listing.sketches = [];
      listing.sketches.unshift(newItem);
      addAudit(req.session!, `Regenerated architectural sketch [${style}] from ${existing.id}`, 'Sketch', listing.id);
      saveStore();
      return res.json({ ok: true, sketch: newItem, sketches: listing.sketches });
    } catch (err) {
      const status = err instanceof SketchServiceError ? err.status : 502;
      const code = err instanceof SketchServiceError ? err.code : 'SKETCH_ERROR';
      return res.status(status).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Sketch regeneration failed.',
        code,
      });
    }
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
      sketch.approvedAt = new Date().toISOString();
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

  // ---------------------------------------------------------------------------
  // Admin: Complete Lead Management CRM (Dashboard, Assignment, Follow-ups, Reports, CSV)
  // ---------------------------------------------------------------------------
  app.get('/api/admin/leads/crm', requireAdmin, (req: AuthedRequest, res: Response) => {
    const payload = buildLeadCrmPayload(dbState, {
      q: sanitizeText(req.query.q, 120) || undefined,
      status: sanitizeText(req.query.status, 40) || undefined,
      source: sanitizeText(req.query.source, 50) || undefined,
      city: sanitizeText(req.query.city, 80) || undefined,
      realtorId: sanitizeText(req.query.realtorId, 80) || undefined,
      followUp: (sanitizeText(req.query.followUp, 20) as 'all' | 'due' | 'overdue' | 'today' | 'scheduled') || 'all',
    });
    res.json(payload);
  });

  app.get('/api/admin/leads/export', requireAdmin, (req: AuthedRequest, res: Response) => {
    hydrateLeadsForCrm(dbState);
    const filtered = filterLeadsForCrm(dbState.leads, {
      q: sanitizeText(req.query.q, 120) || undefined,
      status: sanitizeText(req.query.status, 40) || undefined,
      source: sanitizeText(req.query.source, 50) || undefined,
      city: sanitizeText(req.query.city, 80) || undefined,
      realtorId: sanitizeText(req.query.realtorId, 80) || undefined,
      followUp: (sanitizeText(req.query.followUp, 20) as 'all' | 'due' | 'overdue' | 'today' | 'scheduled') || 'all',
    });
    const csv = buildLeadCrmCsv(filtered);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="brokersadda-leads-crm.csv"');
    res.send(csv);
  });

  app.post('/api/admin/leads', requireAdmin, (req: AuthedRequest, res: Response) => {
    const clientName = sanitizeText(req.body?.clientName, 100);
    const normMobile = normalizeIndianMobile(String(req.body?.mobile || req.body?.verifiedMobile || ''));
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const listingId = sanitizeText(req.body?.listingId, 80);
    const listingTitle = sanitizeText(req.body?.listingTitle, 200);
    const cityName = sanitizeText(req.body?.cityName, 80);
    const locality = sanitizeText(req.body?.locality, 120);
    const budget = sanitizeText(req.body?.budget, 80);
    const configuration = sanitizeText(req.body?.configuration, 80);
    const source = normalizeLeadSource(req.body?.source, 'Website Enquiry');
    const assignedRealtorId = sanitizeText(req.body?.assignedRealtorId, 80);
    const status = normalizeLeadStatus(req.body?.status || 'New');
    const preferredVisitDate = sanitizeText(req.body?.preferredVisitDate, 20);
    const nextFollowUpAt = sanitizeText(req.body?.nextFollowUpAt, 40);
    const remark = sanitizeText(req.body?.remark, 600);
    const adminNotes = sanitizeText(req.body?.adminNotes, 1200);

    if (!clientName || clientName.length < 2) {
      return res.status(400).json({ error: 'Client name is required.' });
    }
    if (!normMobile.valid) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit Indian (+91) mobile number.' });
    }
    if (email && !isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address or leave it blank.' });
    }

    const { lead, deduplicated, multiPropertyMerged } = upsertLeadWithDeduplication(dbState, {
      clientName,
      verifiedMobile: normMobile.national10,
      email: email || undefined,
      listingId: listingId || undefined,
      listingTitle: listingTitle || undefined,
      cityName: cityName || undefined,
      locality: locality || undefined,
      budget: budget || undefined,
      configuration: configuration || undefined,
      source,
      enquiryType: preferredVisitDate ? 'Site Visit' : 'Enquiry',
      preferredVisitDate: preferredVisitDate || undefined,
      assignedRealtorId: assignedRealtorId || undefined,
      status,
      nextFollowUpAt: nextFollowUpAt || undefined,
      remark,
      adminNotes: adminNotes || undefined,
      actorName: req.session!.name,
    });

    addAudit(
      req.session!,
      deduplicated
        ? `Merged duplicate enquiry into lead ${lead.id}`
        : multiPropertyMerged
          ? `Added property interest to existing lead ${lead.id}`
          : `Created CRM lead ${lead.id} (${clientName})`,
      'Lead',
      lead.id
    );
    saveStore();
    return res.status(201).json({ ok: true, lead, deduplicated, multiPropertyMerged });
  });

  app.get('/api/admin/leads/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    hydrateLeadsForCrm(dbState);
    const lead = dbState.leads.find((l) => l.id === req.params.id);
    if (!lead) return res.status(404).json({ error: 'Lead not found.' });
    return res.json({ lead });
  });

  app.patch('/api/admin/leads/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    hydrateLeadsForCrm(dbState);
    const lead = dbState.leads.find((l) => l.id === req.params.id);
    if (!lead) return res.status(404).json({ error: 'Lead not found.' });

    const nowIso = new Date().toISOString();
    const actor = req.session!.name;

    if (typeof req.body?.clientName === 'string' && req.body.clientName.trim().length >= 2) {
      lead.clientName = sanitizeText(req.body.clientName, 100);
    }
    if (typeof req.body?.email === 'string') {
      const email = sanitizeText(req.body.email, 120).toLowerCase();
      if (email && !isValidEmail(email)) {
        return res.status(400).json({ error: 'Invalid email address.' });
      }
      lead.email = email || undefined;
    }
    if (typeof req.body?.cityName === 'string' && req.body.cityName.trim()) {
      lead.cityName = sanitizeText(req.body.cityName, 80);
    }
    if (typeof req.body?.locality === 'string') {
      const loc = sanitizeText(req.body.locality, 120);
      lead.locality = loc || undefined;
      lead.subLocationName = loc || undefined;
    }
    if (typeof req.body?.budget === 'string') {
      lead.budget = sanitizeText(req.body.budget, 80) || undefined;
    }
    if (typeof req.body?.configuration === 'string') {
      lead.configuration = sanitizeText(req.body.configuration, 80) || undefined;
    }
    if (req.body?.source) {
      lead.source = normalizeLeadSource(req.body.source, lead.source || 'Website Enquiry');
    }
    if (typeof req.body?.preferredVisitDate === 'string') {
      lead.preferredVisitDate = sanitizeText(req.body.preferredVisitDate, 20);
    }
    if (typeof req.body?.nextFollowUpAt === 'string') {
      lead.nextFollowUpAt = sanitizeText(req.body.nextFollowUpAt, 40) || undefined;
    }
    if (typeof req.body?.adminNotes === 'string') {
      lead.adminNotes = sanitizeText(req.body.adminNotes, 2000);
    }

    // Lead Status Pipeline Update + Status History
    if (req.body?.status) {
      const nextStatus = normalizeLeadStatus(req.body.status);
      if (lead.status !== nextStatus) {
        lead.statusHistory = lead.statusHistory || [];
        lead.statusHistory.unshift({
          id: `st-${crypto.randomBytes(3).toString('hex')}`,
          fromStatus: lead.status,
          toStatus: nextStatus,
          changedBy: actor,
          note: sanitizeText(req.body?.statusNote, 300) || undefined,
          timestamp: nowIso,
        });
        lead.status = nextStatus;
      }
    }

    // Realtor Assignment / Reassignment + Complete Assignment History
    if (req.body?.assignedRealtorId !== undefined) {
      const nextRealtorId = sanitizeText(req.body.assignedRealtorId, 80);
      if (nextRealtorId !== lead.assignedRealtorId) {
        const rel = nextRealtorId ? dbState.realtors.find((r) => r.id === nextRealtorId) : undefined;
        const nextRealtorName = rel ? rel.fullName : 'Unassigned';
        lead.assignmentHistory = lead.assignmentHistory || [];
        lead.assignmentHistory.unshift({
          id: `asgn-${crypto.randomBytes(3).toString('hex')}`,
          fromRealtorId: lead.assignedRealtorId || undefined,
          fromRealtorName: lead.assignedRealtorName || 'Unassigned',
          toRealtorId: rel ? rel.id : '',
          toRealtorName: nextRealtorName,
          assignedBy: actor,
          reason: sanitizeText(req.body?.assignmentReason, 240) || 'Admin reassignment',
          timestamp: nowIso,
        });
        lead.assignedRealtorId = rel ? rel.id : '';
        lead.assignedRealtorName = nextRealtorName;
      }
    }

    lead.updatedAt = nowIso;
    addAudit(req.session!, `Updated CRM lead ${lead.id}`, 'Lead', lead.id);
    saveStore();
    res.json({ ok: true, lead });
  });

  app.post('/api/admin/leads/:id/communications', requireAdmin, (req: AuthedRequest, res: Response) => {
    hydrateLeadsForCrm(dbState);
    const lead = dbState.leads.find((l) => l.id === req.params.id);
    if (!lead) return res.status(404).json({ error: 'Lead not found.' });

    const summary = sanitizeText(req.body?.summary, 1000);
    if (!summary) {
      return res.status(400).json({ error: 'Communication / call note summary is required.' });
    }
    const rawChannel = sanitizeText(req.body?.channel, 30);
    const channel = CRM_COMM_CHANNELS.includes(rawChannel as (typeof CRM_COMM_CHANNELS)[number])
      ? (rawChannel as (typeof CRM_COMM_CHANNELS)[number])
      : 'Phone Call';
    const outcome = sanitizeText(req.body?.outcome, 240) || undefined;
    const nextFollowUpAt = sanitizeText(req.body?.nextFollowUpAt, 40) || undefined;
    const nowIso = new Date().toISOString();

    const entry = {
      id: `comm-${crypto.randomBytes(4).toString('hex')}`,
      channel,
      summary,
      outcome,
      nextFollowUpAt,
      loggedBy: req.session!.name,
      timestamp: nowIso,
    };

    lead.communications = lead.communications || [];
    lead.communications.unshift(entry);

    if (nextFollowUpAt !== undefined) {
      lead.nextFollowUpAt = nextFollowUpAt;
    }

    if (req.body?.status) {
      const nextStatus = normalizeLeadStatus(req.body.status);
      if (lead.status !== nextStatus) {
        lead.statusHistory = lead.statusHistory || [];
        lead.statusHistory.unshift({
          id: `st-${crypto.randomBytes(3).toString('hex')}`,
          fromStatus: lead.status,
          toStatus: nextStatus,
          changedBy: req.session!.name,
          note: `Updated during ${channel}: ${summary.slice(0, 120)}`,
          timestamp: nowIso,
        });
        lead.status = nextStatus;
      }
    }

    lead.updatedAt = nowIso;
    addAudit(req.session!, `Logged ${channel} interaction on lead ${lead.id}`, 'Lead', lead.id);
    saveStore();
    return res.status(201).json({ ok: true, communication: entry, lead });
  });

  app.post('/api/admin/leads/:id/properties', requireAdmin, (req: AuthedRequest, res: Response) => {
    hydrateLeadsForCrm(dbState);
    const lead = dbState.leads.find((l) => l.id === req.params.id);
    if (!lead) return res.status(404).json({ error: 'Lead not found.' });

    const listingId = sanitizeText(req.body?.listingId, 80);
    const listing = dbState.listings.find((l) => l.id === listingId);
    if (!listing) {
      return res.status(404).json({ error: 'Selected property listing not found.' });
    }

    lead.interestedProperties = lead.interestedProperties || [];
    const exists = lead.interestedProperties.some((p) => p.listingId === listing.id);
    if (exists) {
      return res.status(409).json({ error: 'This property is already linked to the client lead profile.' });
    }

    const nowIso = new Date().toISOString();
    lead.interestedProperties.unshift({
      listingId: listing.id,
      listingTitle: listing.title,
      cityName: listing.cityName,
      locality: listing.subLocationName || listing.area || undefined,
      configuration: sanitizeText(req.body?.configuration, 80) || lead.configuration,
      budget: sanitizeText(req.body?.budget, 80) || lead.budget,
      source: lead.source || 'Website Enquiry',
      enquiryType: 'Enquiry',
      remark: sanitizeText(req.body?.remark, 400) || undefined,
      enquiredAt: nowIso,
    });
    lead.communications = lead.communications || [];
    lead.communications.unshift({
      id: `comm-${crypto.randomBytes(3).toString('hex')}`,
      channel: 'Internal Note',
      summary: `Linked additional property interest: "${listing.title}" (${listing.cityName})`,
      loggedBy: req.session!.name,
      timestamp: nowIso,
    });
    lead.updatedAt = nowIso;
    addAudit(req.session!, `Attached property ${listing.id} to lead ${lead.id}`, 'Lead', lead.id);
    saveStore();
    return res.status(201).json({ ok: true, lead });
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

  // Public Contact Us Form Submission (Full Name, Indian Mobile, Email, Subject, Message)
  app.post('/api/contact', (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    if (!checkSlidingWindowLimit(placesIpMinuteRate, `contact:${clientIp}`, 10 * 60 * 1000, 10)) {
      return res.status(429).json({ error: 'Too many contact submissions from this network. Please try again in a few minutes.' });
    }

    const fullName = sanitizeText(req.body?.fullName, 100);
    const rawMobile = sanitizeText(req.body?.mobile, 20).replace(/\D/g, '');
    const normalizedMobile = rawMobile.length === 12 && rawMobile.startsWith('91') ? rawMobile.slice(2) : rawMobile;
    const email = sanitizeText(req.body?.email, 140).toLowerCase();
    const subject = sanitizeText(req.body?.subject, 120);
    const message = sanitizeText(req.body?.message, 1500);

    if (fullName.length < 2) {
      return res.status(400).json({ error: 'Please enter your full name.' });
    }
    if (!isValidIndianMobile(normalizedMobile)) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number (starting with 6-9).' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (!subject) {
      return res.status(400).json({ error: 'Please select or enter an enquiry subject.' });
    }
    if (message.length < 10) {
      return res.status(400).json({ error: 'Please enter a brief message (at least 10 characters).' });
    }

    if (!Array.isArray(dbState.contactEnquiries)) {
      dbState.contactEnquiries = [];
    }

    // Prevent rapid duplicate submissions (same mobile + email + subject within 10 minutes)
    const tenMinsAgo = Date.now() - 10 * 60 * 1000;
    const duplicate = dbState.contactEnquiries.find(
      (existing) =>
        existing.mobile === normalizedMobile &&
        existing.email === email &&
        existing.subject.toLowerCase() === subject.toLowerCase() &&
        Date.parse(existing.createdAt) >= tenMinsAgo
    );
    if (duplicate) {
      return res.status(409).json({
        error: `We have already received your enquiry (Ref: ${duplicate.id}). Our team will get back to you shortly.`,
        referenceId: duplicate.id,
      });
    }

    const nowIso = new Date().toISOString();
    const enquiry: ContactEnquiryRecord = {
      id: `cnt-${crypto.randomBytes(4).toString('hex')}`,
      fullName,
      mobile: normalizedMobile,
      email,
      subject,
      message,
      status: 'New',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    dbState.contactEnquiries.unshift(enquiry);
    saveStore();

    return res.status(201).json({
      ok: true,
      referenceId: enquiry.id,
      message: `Thank you, ${fullName}. Your enquiry (${enquiry.id}) has been submitted to the BrokersAdda.in Desk.`,
    });
  });

  // Admin: View & Manage Contact Us Enquiries (Never exposed publicly)
  app.get('/api/admin/contact-enquiries', requireAdmin, (_req: AuthedRequest, res: Response) => {
    res.json({ enquiries: dbState.contactEnquiries || [] });
  });

  app.patch('/api/admin/contact-enquiries/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const enquiries = dbState.contactEnquiries || [];
    const enquiry = enquiries.find((e) => e.id === req.params.id);
    if (!enquiry) return res.status(404).json({ error: 'Contact enquiry not found.' });

    if (req.body?.status !== undefined) {
      const validStatuses: ContactEnquiryRecord['status'][] = ['New', 'In Progress', 'Resolved'];
      if (!validStatuses.includes(req.body.status)) {
        return res.status(400).json({ error: 'Status must be New, In Progress, or Resolved.' });
      }
      enquiry.status = req.body.status;
    }
    if (req.body?.adminNotes !== undefined) {
      enquiry.adminNotes = sanitizeText(req.body.adminNotes, 600);
    }
    enquiry.updatedAt = new Date().toISOString();
    addAudit(req.session!, `Updated contact enquiry ${enquiry.id} (${enquiry.status})`, 'ContactEnquiry', enquiry.id);
    saveStore();
    return res.json({ ok: true, enquiry });
  });

  // ---------------------------------------------------------------------------
  // 8. FIRST-PARTY ANALYTICS & VISITOR INSIGHTS (CONSENT-AWARE + ADMIN RBAC)
  // ---------------------------------------------------------------------------

  app.get('/api/analytics/public-config', (_req: Request, res: Response) => {
    res.json(getPublicAnalyticsConfig());
  });

  app.post(
    '/api/analytics/collect',
    express.text({ type: 'text/plain', limit: '256kb' }),
    (req: Request, res: Response) => {
      const clientIp = getClientIp(req);
      if (!checkSlidingWindowLimit(analyticsIpMinuteRate, `col:${clientIp}`, 60 * 1000, 120)) {
        return res.status(429).json({ error: 'Analytics rate limit reached.' });
      }

      let payload: Record<string, unknown> = {};
      if (typeof req.body === 'string') {
        try {
          payload = JSON.parse(req.body) as Record<string, unknown>;
        } catch {
          return res.status(400).json({ error: 'Malformed analytics payload.' });
        }
      } else if (req.body && typeof req.body === 'object') {
        payload = req.body as Record<string, unknown>;
      }

      if (payload.consent !== true) {
        return res.status(200).json({ ok: true, accepted: 0, consentRequired: true });
      }

      const events = Array.isArray(payload.events) ? (payload.events as IncomingAnalyticsEvent[]) : [];
      if (events.length === 0) {
        return res.status(200).json({ ok: true, accepted: 0, deduplicated: 0 });
      }

      const result = ingestAnalyticsEvents(req, events, dbState);
      return res.json({ ok: true, ...result });
    }
  );

  app.post('/api/analytics/demographics', (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    if (!checkSlidingWindowLimit(analyticsIpMinuteRate, `demo:${clientIp}`, 60 * 1000, 20)) {
      return res.status(429).json({ error: 'Too many preference updates. Please try again shortly.' });
    }
    const visitorId = sanitizeText(req.body?.visitorId, 80);
    const consentGranted = Boolean(req.body?.consentGranted);
    const gender = sanitizeText(req.body?.gender, 40);
    const ageGroup = sanitizeText(req.body?.ageGroup, 40);
    const result = saveVoluntaryDemographics({ visitorId, gender, ageGroup, consentGranted });
    if (!result.ok) {
      return res.status(400).json({ error: result.error || 'Unable to save demographic preferences.' });
    }
    return res.json({ ok: true });
  });

  // Super Admin & Admin ONLY Analytics Endpoints
  app.get('/api/admin/analytics/overview', requireAdmin, (req: AuthedRequest, res: Response) => {
    const preset = sanitizeText(req.query.preset, 30) || '30d';
    const startDate = sanitizeText(req.query.startDate, 20) || undefined;
    const endDate = sanitizeText(req.query.endDate, 20) || undefined;
    const overview = getAnalyticsOverview(dbState, preset, startDate, endDate);
    res.json(overview);
  });

  app.get('/api/admin/analytics/live', requireAdmin, (_req: AuthedRequest, res: Response) => {
    res.json(getLiveVisitorsSnapshot(dbState));
  });

  app.get('/api/admin/analytics/project/:listingId', requireAdmin, (req: AuthedRequest, res: Response) => {
    const listingId = sanitizeText(req.params.listingId, 80);
    const preset = sanitizeText(req.query.preset, 30) || '30d';
    const startDate = sanitizeText(req.query.startDate, 20) || undefined;
    const endDate = sanitizeText(req.query.endDate, 20) || undefined;
    const detail = getProjectDetailAnalytics(dbState, listingId, preset, startDate, endDate);
    if (!detail) {
      return res.status(404).json({ error: 'Property listing not found for analytics.' });
    }
    return res.json(detail);
  });

  app.patch('/api/admin/analytics/config', requireAdmin, (req: AuthedRequest, res: Response) => {
    const patch: Record<string, unknown> = {};
    if (req.body?.retentionDays !== undefined) patch.retentionDays = Number(req.body.retentionDays);
    if (req.body?.minDemographicGroupSize !== undefined) {
      patch.minDemographicGroupSize = Number(req.body.minDemographicGroupSize);
    }
    if (req.body?.activeWindowMinutes !== undefined) {
      patch.activeWindowMinutes = Number(req.body.activeWindowMinutes);
    }
    if (typeof req.body?.ga4MeasurementId === 'string') {
      patch.ga4MeasurementId = req.body.ga4MeasurementId.trim();
    }
    if (typeof req.body?.ga4Enabled === 'boolean') {
      patch.ga4Enabled = req.body.ga4Enabled;
    }
    if (typeof req.body?.monthlySummaryEnabled === 'boolean') {
      patch.monthlySummaryEnabled = req.body.monthlySummaryEnabled;
    }
    if (typeof req.body?.monthlySummaryEmail === 'string') {
      const email = sanitizeText(req.body.monthlySummaryEmail, 140).toLowerCase();
      if (email && !isValidEmail(email)) {
        return res.status(400).json({ error: 'Please enter a valid recipient email for monthly summaries.' });
      }
      patch.monthlySummaryEmail = email;
    }

    const updated = updateAnalyticsConfig(patch);
    addAudit(req.session!, 'Updated Analytics & Privacy configuration', 'AnalyticsConfig', 'analytics-config');
    saveStore();
    return res.json({ ok: true, config: updated });
  });

  app.post('/api/admin/analytics/retention-purge', requireAdmin, (req: AuthedRequest, res: Response) => {
    const beforeDate = sanitizeText(req.body?.beforeDate, 30);
    let beforeIso: string | undefined;
    if (beforeDate) {
      const parsed = Date.parse(beforeDate);
      if (!Number.isFinite(parsed)) {
        return res.status(400).json({ error: 'Invalid purge cutoff date.' });
      }
      beforeIso = new Date(parsed).toISOString();
    }
    const result = purgeAnalyticsData(beforeIso);
    addAudit(
      req.session!,
      `Purged ${result.removedEvents} analytics event(s) (${beforeIso ? `before ${beforeIso.slice(0, 10)}` : 'retention policy'})`,
      'AnalyticsData',
      'analytics-store'
    );
    saveStore();
    return res.json({ ok: true, ...result });
  });

  app.post('/api/admin/analytics/monthly-summary/generate', requireAdmin, (_req: AuthedRequest, res: Response) => {
    const entry = generateMonthlySummaryReport(dbState);
    addAudit(
      _req.session!,
      `Generated monthly analytics summary for ${entry.month}`,
      'AnalyticsReport',
      entry.id
    );
    saveStore();
    return res.status(201).json({ ok: true, summary: entry });
  });

  app.get('/api/admin/analytics/export.csv', requireAdmin, (req: AuthedRequest, res: Response) => {
    const reportType = sanitizeText(req.query.type, 40) || 'date_wise';
    const preset = sanitizeText(req.query.preset, 30) || '30d';
    const startDate = sanitizeText(req.query.startDate, 20) || undefined;
    const endDate = sanitizeText(req.query.endDate, 20) || undefined;
    const { filename, csv } = buildAnalyticsCsv(dbState, reportType, preset, startDate, endDate);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(csv);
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
        ws: false,
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    // In middlewareMode with HMR/WS disabled, Vite's @vite/client still calls transport.connect()
    // against port 24678, throwing an unhandled WebSocket rejection in hosted preview iframes.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) return next();
        const patched = result.code.replace(
          /transport\.connect\(createHMRHandler\(handleMessage\)\);?/,
          '/* WebSocket HMR disabled in hosted preview */'
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        return res.send(patched);
      } catch (err) {
        return next(err);
      }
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
