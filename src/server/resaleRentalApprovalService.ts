import crypto from 'crypto';
import type { DatabaseState, InternalListingRecord, InternalRealtorRecord } from './seedData.ts';
import type {
  ListingApprovalAction,
  ListingApprovalHistoryEntry,
  ListingStatus,
  ListingTransactionType,
  PlatformNotificationItem,
  RealtorInventorySummary,
  ResaleRentalPricing,
  SessionUser,
} from '../types/domain.ts';

export const REALTOR_RESALE_RENTAL_INVENTORY_LIMIT = 50;

export const INVENTORY_COUNTING_STATUSES = new Set<ListingStatus>([
  'Pending Review',
  'Submitted',
  'Under Review',
  'Approved',
  'Published',
  'Changes Requested',
]);

export const PENDING_REVIEW_STATUSES = new Set<ListingStatus>([
  'Pending Review',
  'Submitted',
  'Under Review',
]);

const ALLOWED_LISTING_TYPES = new Set<ListingTransactionType>(['Primary', 'Resale', 'Rental']);
const ALLOWED_FURNISHING = new Set<NonNullable<ResaleRentalPricing['furnishingStatus']>>([
  'Unfurnished',
  'Semi-Furnished',
  'Fully Furnished',
]);

function cleanText(value: unknown, maxLen = 400): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function parseNonNegativeNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return undefined;
  return Math.round(num);
}

export function normalizeListingType(raw: unknown, fallback: ListingTransactionType = 'Primary'): ListingTransactionType {
  if (typeof raw === 'string' && ALLOWED_LISTING_TYPES.has(raw as ListingTransactionType)) {
    return raw as ListingTransactionType;
  }
  return fallback;
}

export function isResaleOrRental(listing: Pick<InternalListingRecord, 'listingType'>): boolean {
  return listing.listingType === 'Resale' || listing.listingType === 'Rental';
}

export function sanitizeResaleRentalPricing(raw: unknown): ResaleRentalPricing | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const rec = raw as Record<string, unknown>;
  const sellingPriceInr = parseNonNegativeNumber(rec.sellingPriceInr);
  const monthlyRentInr = parseNonNegativeNumber(rec.monthlyRentInr);
  const securityDepositInr = parseNonNegativeNumber(rec.securityDepositInr);
  const maintenanceChargesInr = parseNonNegativeNumber(rec.maintenanceChargesInr);
  const furnishingRaw = cleanText(rec.furnishingStatus, 40);
  const furnishingStatus = ALLOWED_FURNISHING.has(
    furnishingRaw as NonNullable<ResaleRentalPricing['furnishingStatus']>
  )
    ? (furnishingRaw as NonNullable<ResaleRentalPricing['furnishingStatus']>)
    : undefined;
  const availableFrom = cleanText(rec.availableFrom, 60) || undefined;
  const ownershipType = cleanText(rec.ownershipType, 80) || undefined;

  if (
    sellingPriceInr === undefined &&
    monthlyRentInr === undefined &&
    securityDepositInr === undefined &&
    maintenanceChargesInr === undefined &&
    !furnishingStatus &&
    !availableFrom &&
    !ownershipType
  ) {
    return undefined;
  }

  return {
    ...(sellingPriceInr !== undefined ? { sellingPriceInr } : {}),
    ...(monthlyRentInr !== undefined ? { monthlyRentInr } : {}),
    ...(securityDepositInr !== undefined ? { securityDepositInr } : {}),
    ...(maintenanceChargesInr !== undefined ? { maintenanceChargesInr } : {}),
    ...(furnishingStatus ? { furnishingStatus } : {}),
    ...(availableFrom ? { availableFrom } : {}),
    ...(ownershipType ? { ownershipType } : {}),
  };
}

export function validateResaleRentalPricingForSubmission(
  listingType: ListingTransactionType,
  pricing: ResaleRentalPricing | undefined,
  configurations: InternalListingRecord['configurations']
): string | null {
  if (listingType === 'Resale') {
    const hasExplicitPrice = Boolean(pricing?.sellingPriceInr && pricing.sellingPriceInr > 0);
    const hasConfigPrice = Array.isArray(configurations) && configurations.some((c) => Number(c.startingPrice) > 0);
    if (!hasExplicitPrice && !hasConfigPrice) {
      return 'Please enter a valid Selling Price (INR) or configuration price for Resale properties.';
    }
  }
  if (listingType === 'Rental') {
    if (!pricing?.monthlyRentInr || pricing.monthlyRentInr <= 0) {
      return 'Please enter a valid Monthly Rent (INR) for Rental properties.';
    }
  }
  return null;
}

export function getRealtorInventorySummary(
  listings: InternalListingRecord[],
  realtorId: string,
  excludeListingId?: string
): RealtorInventorySummary {
  let resaleCount = 0;
  let rentalCount = 0;

  for (const l of listings) {
    if (excludeListingId && l.id === excludeListingId) continue;
    if (l.isDemo) continue;
    if (l.privateAdminData?.assignedRealtorId !== realtorId) continue;
    if (!isResaleOrRental(l)) continue;
    if (!INVENTORY_COUNTING_STATUSES.has(l.status)) continue;

    if (l.listingType === 'Resale') resaleCount += 1;
    else if (l.listingType === 'Rental') rentalCount += 1;
  }

  const used = resaleCount + rentalCount;
  const remaining = Math.max(0, REALTOR_RESALE_RENTAL_INVENTORY_LIMIT - used);
  return {
    used,
    limit: REALTOR_RESALE_RENTAL_INVENTORY_LIMIT,
    remaining,
    resaleCount,
    rentalCount,
  };
}

export function appendApprovalHistory(
  listing: InternalListingRecord,
  params: {
    action: ListingApprovalAction;
    fromStatus?: ListingStatus;
    toStatus: ListingStatus;
    actor: Pick<SessionUser, 'id' | 'name' | 'role'>;
    remarks?: string;
    timestamp?: string;
  }
): ListingApprovalHistoryEntry {
  const entry: ListingApprovalHistoryEntry = {
    id: `apr-${crypto.randomBytes(4).toString('hex')}`,
    action: params.action,
    fromStatus: params.fromStatus,
    toStatus: params.toStatus,
    actorId: params.actor.id,
    actorName: params.actor.name,
    actorRole: params.actor.role,
    remarks: params.remarks ? cleanText(params.remarks, 800) : undefined,
    createdAt: params.timestamp || new Date().toISOString(),
  };
  if (!Array.isArray(listing.approvalHistory)) {
    listing.approvalHistory = [];
  }
  // Immutable append-only log (never deletes or overwrites historical records)
  listing.approvalHistory.unshift(entry);
  return entry;
}

export function pushPlatformNotification(
  dbState: DatabaseState,
  payload: Omit<PlatformNotificationItem, 'id' | 'read' | 'createdAt'> & { createdAt?: string }
): PlatformNotificationItem {
  if (!Array.isArray(dbState.platformNotifications)) {
    dbState.platformNotifications = [];
  }
  const item: PlatformNotificationItem = {
    id: `ntf-${crypto.randomBytes(4).toString('hex')}`,
    recipientRole: payload.recipientRole,
    recipientRealtorId: payload.recipientRealtorId,
    listingId: payload.listingId,
    listingTitle: payload.listingTitle,
    listingType: payload.listingType,
    title: cleanText(payload.title, 160),
    message: cleanText(payload.message, 500),
    read: false,
    createdAt: payload.createdAt || new Date().toISOString(),
  };
  dbState.platformNotifications.unshift(item);
  dbState.platformNotifications = dbState.platformNotifications.slice(0, 500);
  return item;
}

export function hasImportantLiveListingChanges(
  existing: InternalListingRecord,
  proposed: {
    title: string;
    cityId: string;
    subLocationId?: string;
    area: string;
    categoryId: string;
    propertyType: string;
    listingType: ListingTransactionType;
    resaleRentalPricing?: ResaleRentalPricing;
    configurations: InternalListingRecord['configurations'];
    highlights: InternalListingRecord['highlights'];
    description: string;
    mainImage: string;
    galleryImages: string[];
    floorPlanImages?: string[];
    propertyDocuments?: InternalListingRecord['propertyDocuments'];
    propertyAddress: string;
  }
): boolean {
  if (existing.title !== proposed.title) return true;
  if (existing.cityId !== proposed.cityId) return true;
  if ((existing.subLocationId || '') !== (proposed.subLocationId || '')) return true;
  if (existing.area !== proposed.area) return true;
  if (existing.categoryId !== proposed.categoryId) return true;
  if (existing.propertyType !== proposed.propertyType) return true;
  if ((existing.listingType || 'Primary') !== proposed.listingType) return true;
  if (existing.description !== proposed.description) return true;
  if (existing.mainImage !== proposed.mainImage) return true;
  if ((existing.privateAdminData?.propertyAddress || '') !== proposed.propertyAddress) return true;
  if (JSON.stringify(existing.resaleRentalPricing || null) !== JSON.stringify(proposed.resaleRentalPricing || null)) {
    return true;
  }
  if (JSON.stringify(existing.configurations || []) !== JSON.stringify(proposed.configurations || [])) return true;
  if (JSON.stringify(existing.highlights || {}) !== JSON.stringify(proposed.highlights || {})) return true;
  if (JSON.stringify(existing.galleryImages || []) !== JSON.stringify(proposed.galleryImages || [])) return true;
  if (JSON.stringify(existing.floorPlanImages || []) !== JSON.stringify(proposed.floorPlanImages || [])) return true;
  if (JSON.stringify(existing.propertyDocuments || []) !== JSON.stringify(proposed.propertyDocuments || [])) {
    return true;
  }
  return false;
}

export interface ResaleRentalApprovalItem {
  listing: InternalListingRecord;
  realtor: {
    id: string;
    fullName: string;
    businessName: string;
    email: string;
    mobile: string;
    whatsappNumber: string;
    reraNumber: string;
    reraCertificateName?: string;
    status: InternalRealtorRecord['status'];
    cityNames: string[];
    yearsOfExperience: number;
    officeAddress: string;
    createdAt: string;
    inventorySummary: RealtorInventorySummary;
  } | null;
}

export interface ResaleRentalApprovalsPayload {
  stats: {
    totalResaleSubmissions: number;
    totalRentalSubmissions: number;
    pendingResaleApprovals: number;
    pendingRentalApprovals: number;
    approvedListings: number;
    liveResaleListings: number;
    liveRentalListings: number;
    rejectedListings: number;
    awaitingCorrections: number;
  };
  tabCounts: {
    all: number;
    pending: number;
    approved: number;
    live: number;
    rejected: number;
    archived: number;
  };
  typeCounts: {
    resale: number;
    rental: number;
  };
  items: ResaleRentalApprovalItem[];
  notifications: PlatformNotificationItem[];
  unreadNotificationsCount: number;
  filters: {
    realtors: Array<{ id: string; fullName: string; businessName: string; status: string }>;
    cities: Array<{ id: string; name: string }>;
    localities: string[];
  };
}

export function buildResaleRentalApprovalsPayload(dbState: DatabaseState): ResaleRentalApprovalsPayload {
  const resaleRentalListings = dbState.listings
    .filter((l) => !l.isDemo && l.status !== 'Deleted' && isResaleOrRental(l))
    .sort((a, b) => {
      const ta = Date.parse(a.submittedAt || a.statusUpdatedAt || a.publishedAt || '') || 0;
      const tb = Date.parse(b.submittedAt || b.statusUpdatedAt || b.publishedAt || '') || 0;
      return tb - ta;
    });

  const realtorById = new Map(dbState.realtors.map((r) => [r.id, r]));
  const inventoryCache = new Map<string, RealtorInventorySummary>();
  const getInv = (realtorId: string): RealtorInventorySummary => {
    const cached = inventoryCache.get(realtorId);
    if (cached) return cached;
    const computed = getRealtorInventorySummary(dbState.listings, realtorId);
    inventoryCache.set(realtorId, computed);
    return computed;
  };

  let totalResaleSubmissions = 0;
  let totalRentalSubmissions = 0;
  let pendingResaleApprovals = 0;
  let pendingRentalApprovals = 0;
  let approvedListings = 0;
  let liveResaleListings = 0;
  let liveRentalListings = 0;
  let rejectedListings = 0;
  let awaitingCorrections = 0;
  let archivedCount = 0;

  const localitySet = new Set<string>();
  const cityMap = new Map<string, string>();
  const realtorFilterMap = new Map<string, { id: string; fullName: string; businessName: string; status: string }>();

  const items: ResaleRentalApprovalItem[] = resaleRentalListings.map((listing) => {
    const isResale = listing.listingType === 'Resale';
    const isRental = listing.listingType === 'Rental';
    if (isResale) totalResaleSubmissions += 1;
    if (isRental) totalRentalSubmissions += 1;

    if (PENDING_REVIEW_STATUSES.has(listing.status)) {
      if (isResale) pendingResaleApprovals += 1;
      if (isRental) pendingRentalApprovals += 1;
    } else if (listing.status === 'Approved') {
      approvedListings += 1;
    } else if (listing.status === 'Published') {
      if (isResale) liveResaleListings += 1;
      if (isRental) liveRentalListings += 1;
    } else if (listing.status === 'Rejected') {
      rejectedListings += 1;
    } else if (listing.status === 'Changes Requested') {
      awaitingCorrections += 1;
    } else if (listing.status === 'Archived') {
      archivedCount += 1;
    }

    if (listing.cityId && listing.cityName) {
      cityMap.set(listing.cityId, listing.cityName);
    }
    const loc = (listing.subLocationName || listing.area || listing.privateAdminData?.locality || '').trim();
    if (loc) localitySet.add(loc);

    const assignedId = listing.privateAdminData?.assignedRealtorId || '';
    const rel = assignedId ? realtorById.get(assignedId) : undefined;
    if (rel) {
      realtorFilterMap.set(rel.id, {
        id: rel.id,
        fullName: rel.fullName,
        businessName: rel.businessName,
        status: rel.status,
      });
    }

    return {
      listing,
      realtor: rel
        ? {
            id: rel.id,
            fullName: rel.fullName,
            businessName: rel.businessName,
            email: rel.email,
            mobile: rel.mobile,
            whatsappNumber: rel.whatsappNumber,
            reraNumber: rel.reraNumber,
            reraCertificateName: rel.reraCertificateName,
            status: rel.status,
            cityNames: rel.cityNames,
            yearsOfExperience: rel.yearsOfExperience,
            officeAddress: rel.officeAddress,
            createdAt: rel.createdAt,
            inventorySummary: getInv(rel.id),
          }
        : null,
    };
  });

  const adminNotifications = (dbState.platformNotifications || []).filter((n) => n.recipientRole === 'admin');
  const unreadNotificationsCount = adminNotifications.filter((n) => !n.read).length;

  return {
    stats: {
      totalResaleSubmissions,
      totalRentalSubmissions,
      pendingResaleApprovals,
      pendingRentalApprovals,
      approvedListings,
      liveResaleListings,
      liveRentalListings,
      rejectedListings,
      awaitingCorrections,
    },
    tabCounts: {
      all: resaleRentalListings.length,
      pending: pendingResaleApprovals + pendingRentalApprovals,
      approved: approvedListings,
      live: liveResaleListings + liveRentalListings,
      rejected: rejectedListings + awaitingCorrections,
      archived: archivedCount,
    },
    typeCounts: {
      resale: totalResaleSubmissions,
      rental: totalRentalSubmissions,
    },
    items,
    notifications: adminNotifications.slice(0, 40),
    unreadNotificationsCount,
    filters: {
      realtors: Array.from(realtorFilterMap.values()).sort((a, b) => a.fullName.localeCompare(b.fullName)),
      cities: Array.from(cityMap.entries())
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      localities: Array.from(localitySet).sort((a, b) => a.localeCompare(b)),
    },
  };
}
