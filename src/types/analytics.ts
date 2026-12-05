export type AnalyticsEventName =
  | 'page_view'
  | 'property_view'
  | 'heartbeat'
  | 'gallery_interaction'
  | 'image_view'
  | 'search_used'
  | 'filter_used'
  | 'favourite_add'
  | 'favourite_remove'
  | 'enquiry_click'
  | 'phone_click'
  | 'whatsapp_click'
  | 'login_success'
  | 'register_success'
  | 'site_visit_submit';

export type TrafficSourceCategory =
  | 'Direct Traffic'
  | 'Google Organic Search'
  | 'Google Ads'
  | 'Facebook'
  | 'Instagram'
  | 'WhatsApp'
  | 'Other Referral Websites'
  | 'UTM Campaign Sources';

export type DeviceCategory = 'Mobile' | 'Desktop' | 'Tablet';

export type DemographicGender =
  | 'Male'
  | 'Female'
  | 'Other'
  | 'Prefer Not to Say'
  | 'Not Provided';

export type DemographicAgeGroup =
  | 'Under 18'
  | '18–24'
  | '25–34'
  | '35–44'
  | '45–54'
  | '55+'
  | 'Not Provided';

export type AnalyticsDatePreset =
  | 'today'
  | 'yesterday'
  | '7d'
  | '30d'
  | '90d'
  | 'this_month'
  | 'last_month'
  | 'custom';

export interface UtmParams {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
}

export interface ApproximateLocation {
  country: string;
  state: string;
  city: string;
  source: 'ip_geo' | 'voluntary' | 'unknown';
}

export interface AnalyticsEventRecord {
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
  trafficSource: TrafficSourceCategory;
  referrerDomain?: string;
  utm: UtmParams;
  deviceCategory: DeviceCategory;
  browser: string;
  os: string;
  screenResolution: string;
  location: ApproximateLocation;
  metadata?: Record<string, string | number>;
}

export interface VoluntaryDemographicRecord {
  visitorId: string;
  gender: DemographicGender;
  ageGroup: DemographicAgeGroup;
  consentGranted: boolean;
  updatedAt: string;
}

export interface MonthlySummaryLog {
  id: string;
  month: string;
  recipientEmail: string;
  generatedAt: string;
  visits: number;
  uniqueVisitors: number;
  pageViews: number;
  enquiries: number;
  conversionRate: number;
  summaryText: string;
}

export interface AnalyticsConfig {
  retentionDays: number;
  minDemographicGroupSize: number;
  activeWindowMinutes: number;
  ga4MeasurementId: string;
  ga4Enabled: boolean;
  monthlySummaryEnabled: boolean;
  monthlySummaryEmail: string;
  lastMonthlySummarySentAt?: string;
  monthlySummaryHistory: MonthlySummaryLog[];
}

export interface AnalyticsKpiValue {
  value: number;
  previousValue: number | null;
  changePercent: number | null;
}

export interface FunnelStageItem {
  stage: string;
  count: number;
  conversionFromPrevious: number | null;
  conversionFromStart: number;
}

export interface ProjectPerformanceRow {
  listingId: string;
  title: string;
  cityName: string;
  localityName: string;
  status: string;
  mainImage: string;
  totalViews: number;
  uniqueVisitors: number;
  avgTimeSpentSeconds: number;
  shortlistCount: number;
  enquiriesCount: number;
  siteVisitsCount: number;
  conversionRate: number;
  galleryInteractions: number;
}

export interface TrafficSourceRow {
  source: TrafficSourceCategory;
  visits: number;
  uniqueVisitors: number;
  pageViews: number;
  engagedSessions: number;
  engagementRate: number;
  enquiries: number;
  conversionRate: number;
  sharePercent: number;
}

export interface UtmCampaignRow {
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  utm_content: string;
  utm_term: string;
  visits: number;
  uniqueVisitors: number;
  enquiries: number;
  conversionRate: number;
}

export interface GeoDistributionRow {
  name: string;
  state?: string;
  country?: string;
  visitors: number;
  sessions: number;
  pageViews: number;
  enquiries: number;
  sharePercent: number;
}

export interface BreakdownRow {
  label: string;
  count: number;
  sharePercent: number;
}

export interface DemographicBucketRow {
  category: string;
  count: number | null;
  sharePercent: number | null;
  suppressed: boolean;
}

export interface AnalyticsOverviewResponse {
  range: {
    preset: AnalyticsDatePreset;
    startDate: string;
    endDate: string;
    previousStartDate: string;
    previousEndDate: string;
    hasPreviousData: boolean;
  };
  kpis: {
    totalVisits: AnalyticsKpiValue;
    uniqueVisitors: AnalyticsKpiValue;
    totalPageViews: AnalyticsKpiValue;
    avgSessionDurationSeconds: AnalyticsKpiValue;
    bounceRate: AnalyticsKpiValue;
    engagementRate: AnalyticsKpiValue;
    totalEnquiries: AnalyticsKpiValue;
    enquiryConversionRate: AnalyticsKpiValue;
  };
  dailyTrend: Array<{
    date: string;
    visits: number;
    uniqueVisitors: number;
    pageViews: number;
    enquiries: number;
  }>;
  funnel: FunnelStageItem[];
  engagement: {
    avgTimeOnWebsiteSeconds: number;
    avgTimeOnPropertyDetailsSeconds: number;
    galleryInteractions: number;
    searchUsage: number;
    filterUsage: number;
    favouriteActions: number;
    enquiryButtonClicks: number;
    phoneNumberClicks: number;
    whatsappButtonClicks: number;
    loginEvents: number;
    registrationEvents: number;
    siteVisitRequests: number;
    mostViewedImages: Array<{
      imageUrl: string;
      listingId?: string;
      listingTitle?: string;
      views: number;
    }>;
  };
  trafficSources: TrafficSourceRow[];
  utmCampaigns: UtmCampaignRow[];
  geographic: {
    countries: GeoDistributionRow[];
    states: GeoDistributionRow[];
    cities: GeoDistributionRow[];
    top20Cities: GeoDistributionRow[];
    totalLocatedSessions: number;
  };
  projectPerformance: {
    rows: ProjectPerformanceRow[];
    rankings: {
      mostViewed: ProjectPerformanceRow[];
      mostEngaging: ProjectPerformanceRow[];
      mostShortlisted: ProjectPerformanceRow[];
      mostEnquired: ProjectPerformanceRow[];
      highestConversion: ProjectPerformanceRow[];
    };
  };
  devices: {
    categories: BreakdownRow[];
    browsers: BreakdownRow[];
    operatingSystems: BreakdownRow[];
    screenResolutions: BreakdownRow[];
  };
  demographics: {
    totalConsentedProfiles: number;
    minGroupThreshold: number;
    gender: DemographicBucketRow[];
    ageGroups: DemographicBucketRow[];
  };
  enquiryAnalytics: {
    totalEnquiries: number;
    siteVisitsCount: number;
    directEnquiriesCount: number;
    byStatus: BreakdownRow[];
    byCity: BreakdownRow[];
    bySource: BreakdownRow[];
    dailyEnquiries: Array<{ date: string; enquiries: number; siteVisits: number }>;
  };
  monthlyComparison: Array<{
    month: string;
    label: string;
    visits: number;
    uniqueVisitors: number;
    pageViews: number;
    enquiries: number;
    conversionRate: number;
  }>;
  ga4Status: {
    measurementId: string;
    clientTagEnabled: boolean;
    serverReportingConfigured: boolean;
    propertyIdConfigured: boolean;
    serviceAccountConfigured: boolean;
  };
  privacyAndSystem: {
    config: AnalyticsConfig;
    totalStoredEvents: number;
    botsFilteredCount: number;
    deduplicatedEventsCount: number;
  };
}

export interface LiveVisitorsResponse {
  windowMinutes: number;
  updatedAt: string;
  activeVisitorsCount: number;
  activeSessionsCount: number;
  activeSessions: Array<{
    sessionId: string;
    currentPage: string;
    listingId?: string;
    listingTitle?: string;
    approximateCity: string;
    approximateState: string;
    deviceCategory: DeviceCategory;
    trafficSource: TrafficSourceCategory;
    lastActiveAt: string;
    pageViewsInSession: number;
  }>;
  currentlyViewedPages: Array<{ pageUrl: string; activeCount: number }>;
  activePropertyPages: Array<{
    listingId: string;
    title: string;
    cityName: string;
    activeCount: number;
  }>;
}

export interface ProjectDetailAnalyticsResponse {
  listing: {
    id: string;
    title: string;
    cityName: string;
    localityName: string;
    categoryName: string;
    status: string;
    mainImage: string;
  };
  range: { startDate: string; endDate: string };
  metrics: ProjectPerformanceRow;
  dailyTrend: Array<{
    date: string;
    views: number;
    uniqueVisitors: number;
    enquiries: number;
  }>;
  trafficSources: BreakdownRow[];
  topCities: BreakdownRow[];
  devices: BreakdownRow[];
  topImages: Array<{ imageUrl: string; views: number }>;
  funnel: FunnelStageItem[];
}
