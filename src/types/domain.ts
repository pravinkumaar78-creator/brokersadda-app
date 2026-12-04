export type UserRole = 'super_admin' | 'admin' | 'realtor' | 'client';

export type RealtorStatus = 'Pending' | 'Approved' | 'Rejected' | 'Suspended' | 'Inactive';

export type ListingStatus =
  | 'Draft'
  | 'Pending Review'
  | 'Submitted'
  | 'Under Review'
  | 'Approved'
  | 'Published'
  | 'Changes Requested'
  | 'Rejected'
  | 'Suspended';

export type LeadStatus =
  | 'New'
  | 'Contacted'
  | 'Visit Scheduled'
  | 'Visit Completed'
  | 'Interested'
  | 'Converted'
  | 'Not Interested'
  | 'Closed';

export interface StateItem {
  id: string;
  name: string;
  code: string;
  slug?: string;
  active: boolean;
}

export interface CityItem {
  id: string;
  stateId: string;
  stateName: string;
  name: string;
  slug: string;
  openForRealtorRegistration: boolean;
  openForListingSubmission: boolean;
  priority: number;
  seoTitle: string;
  seoDescription: string;
  active: boolean;
}

export interface SubLocationItem {
  id: string;
  stateId: string;
  stateName: string;
  cityId: string;
  cityName: string;
  name: string;
  slug: string;
  pinCode?: string;
  seoTitle: string;
  seoDescription: string;
  openForListingSubmission: boolean;
  active: boolean;
}

export interface PropertySketchItem {
  id: string;
  sourceImageUrl: string;
  sketchUrl: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  modelUsed: string;
  createdAt: string;
  approvedAt?: string;
}

export interface CategoryItem {
  id: string;
  name: string;
  slug: string;
  subcategories: string[];
  order: number;
  enabled: boolean;
  seoTitle?: string;
  seoDescription?: string;
}

export interface AmenityItem {
  id: string;
  name: string;
  icon: string;
  enabled: boolean;
}

export interface ListingConfiguration {
  id: string;
  configuration: string;
  carpetArea: string;
  builtUpArea?: string;
  startingPrice: number; // in INR Lakhs (0 means Pending Verification)
  maxPrice: number; // in INR Lakhs (0 means Pending Verification / On Request)
  unitAvailability: string;
  bookingAmount?: string;
  priceNote?: string;
}

export interface PropertyDocumentItem {
  id: string;
  title: string;
  docType: 'Brochure' | 'Floor Plan PDF' | 'Cost Sheet' | 'RERA Document' | 'Approval / NOC' | 'Other';
  url: string;
}

export interface ListingHighlights {
  bedrooms: string;
  bathrooms: string;
  balconies: string;
  possessionDate: string;
  loanEligibilityPercentage: number;
  floorInformation: string;
  parkingAvailability: string;
  constructionStatus: string;
  totalTowersAndFloors?: string;
  landParcel?: string;
}

export interface NearbyPlaceItem {
  id: string;
  category:
    | 'Hospitals'
    | 'Schools'
    | 'Colleges'
    | 'Temples'
    | 'Banks'
    | 'Markets'
    | 'Shopping Malls'
    | 'Railway Stations'
    | 'Metro Stations'
    | 'Bus Stops'
    | 'Highways'
    | 'Restaurants';
  genericLabel: string;
  distanceText: string;
}

export interface PlaceSuggestion {
  placeId: string;
  description: string;
  mainText: string;
  secondaryText: string;
  types: string[];
}

export interface ResolvedPlaceLocation {
  placeId: string;
  fullAddress: string;
  shortAddress: string;
  locality: string;
  city: string;
  state: string;
  postalCode: string;
  latitude: number;
  longitude: number;
  types: string[];
}

export interface ListingPublicSummary {
  id: string;
  slug: string;
  title: string;
  stateId?: string;
  cityId: string;
  cityName: string;
  stateName: string;
  subLocationId?: string;
  subLocationName?: string;
  subLocationSlug?: string;
  categoryId: string;
  categoryName: string;
  mainImage: string;
  status: ListingStatus;
  publishedAt?: string;
  isLocked: boolean;
  featured?: boolean;
  /** Server-masked MahaRERA/RERA registration numbers (first 2 chars + asterisks + last 1 digit) */
  maskedReraNumbers?: string[];
  /** Rounded distance in km ONLY populated when an active location proximity search is used */
  distanceKm?: number;
  /** Stored map coordinates for interactive Map View plotting (omitted if listing has no stored coordinates) */
  latitude?: number;
  longitude?: number;
}

export interface ListingFullDetail extends ListingPublicSummary {
  isLocked: false;
  area: string;
  postalCode?: string;
  propertyType: string;
  configurations: ListingConfiguration[];
  highlights: ListingHighlights;
  featuredAmenities: string[]; // Strictly max 5 star-marked
  allAmenities?: string[];
  description: string;
  nearbyPlaces: NearbyPlaceItem[];
  galleryImages: string[];
  floorPlanImages?: string[];
  propertyDocuments?: PropertyDocumentItem[];
  sketches?: PropertySketchItem[];
  reraVerificationStatus?: string;
  videoUrl?: string;
  videoPlatform?: 'YouTube' | 'Vimeo' | 'Direct Video URL';
  videoThumbnail?: string;
  videoTitleHidden?: boolean;
  seoTitle?: string;
  seoDescription?: string;
  realtorBadge?: {
    city: string;
    yearsOfExperience: number;
    reraVerified: boolean;
  };
  // Admin-only & Realtor-own private fields (NEVER sent to clients or public)
  privateAdminData?: {
    originalDeveloperName: string;
    originalProjectName: string;
    propertyAddress: string;
    mapCoordinates: string;
    latitude?: number;
    longitude?: number;
    placeId?: string;
    postalCode?: string;
    locality?: string;
    assignedRealtorId: string;
    assignedRealtorName?: string;
    brandAlertTriggered?: boolean;
    brandAlertMatches?: string[];
    adminNotes?: string;
    reraNumbers?: string[];
    reraVerificationStatus?: string;
    sourceUrl?: string;
    sourceType?: 'Official Developer Website' | 'Project Website' | 'Secondary Channel Partner Reference';
    officialContact?: string;
    missingFields?: string[];
  };
}

export interface RealtorProfile {
  id: string;
  fullName: string;
  businessName: string; // Private field
  email: string;
  mobile: string;
  whatsappNumber: string; // Private field
  stateId: string;
  stateName: string;
  cityIds: string[];
  cityNames: string[];
  subLocationIds?: string[];
  subLocationNames?: string[];
  operatingAreas: string;
  reraNumber: string;
  reraCertificateName?: string;
  profilePhoto?: string;
  officeAddress: string;
  yearsOfExperience: number;
  shortIntroduction: string;
  status: RealtorStatus;
  adminNote?: string;
  createdAt: string;
}

export interface LeadRecord {
  id: string;
  listingId: string;
  listingTitle: string;
  cityName: string;
  assignedRealtorId: string;
  assignedRealtorName: string;
  clientName: string;
  verifiedMobile: string;
  email?: string;
  preferredVisitDate: string;
  remark: string;
  status: LeadStatus;
  createdAt: string;
}

export interface EmailNotificationLog {
  id: string;
  leadId: string;
  recipientRole: 'Admin' | 'Realtor';
  recipientEmail: string;
  subject: string;
  payloadSummary: string;
  deliveryMode: 'Demo Mode (SMTP Not Configured)' | 'Sent via SMTP';
  createdAt: string;
}

export type AdPosition =
  | 'Homepage Leaderboard'
  | 'Listing Page Banner'
  | 'Sidebar Advertisement'
  | 'In-Article Advertisement'
  | 'Footer Advertisement';

export interface AdvertisementItem {
  id: string;
  title: string;
  imageUrl: string;
  landingUrl: string;
  altText: string;
  position: AdPosition;
  startDate: string;
  endDate: string;
  active: boolean;
  priority: number;
  impressions: number;
  clicks: number;
}

export interface BlogArticle {
  id: string;
  slug: string;
  title: string;
  category:
    | 'Real Estate News'
    | 'City Guides'
    | 'Buying Guides'
    | 'Investment Insights'
    | 'Home Buying Tips'
    | 'Property Market Updates'
    | 'Home Interior Ideas';
  featuredImage: string;
  shortSummary: string;
  content: string[];
  author: string;
  publicationDate: string;
  status: 'Draft' | 'Published' | 'Scheduled';
  seoTitle: string;
  seoDescription: string;
  relatedListingIds: string[];
}

export interface ServiceLinkItem {
  id: string;
  title: string;
  description: string;
  url: string;
  icon: string;
  enabled: boolean;
  displayOrder: number;
}

export interface SiteSettings {
  websiteName: string;
  tagline: string;
  adminEmail: string;
  defaultCountry: string;
  defaultCurrency: string;
  timezone: string;
  maintenanceMode: boolean;
  globalMetaTitle: string;
  globalMetaDescription: string;
  canonicalBaseUrl: string;
  robotsTxt: string;
  noindexUnpublished: boolean;
  adsenseEnabled: boolean;
  adsenseClientId: string;
}

export interface OtpSettings {
  enabled: boolean;
  provider: 'Demo OTP (Development)' | 'SMS OTP Gateway' | 'WhatsApp OTP Gateway' | 'Future Provider Integration';
  senderId: string;
  otpLength: number;
  otpExpiryMinutes: number;
  resendTimerSeconds: number;
  maxAttempts: number;
  dailyOtpLimit: number;
  rateLimitPerHour: number;
  hasApiKeyConfigured: boolean;
  maskedApiKey: string;
}

export interface CredentialVaultEntry {
  id: string;
  serviceName: string;
  provider: string;
  username: string;
  maskedSecret: string;
  notes: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  targetType: string;
  targetId: string;
  timestamp: string;
}

export interface SessionUser {
  id: string;
  role: UserRole;
  name: string;
  email?: string;
  mobile?: string;
  mobileVerified: boolean;
  realtorId?: string;
  realtorStatus?: RealtorStatus;
}
