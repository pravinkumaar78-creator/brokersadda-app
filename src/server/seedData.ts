import type {
  AdvertisementItem,
  AmenityItem,
  AuditLogEntry,
  BlogArticle,
  CategoryItem,
  CityItem,
  ClientNotificationItem,
  ClientStatus,
  ContactEnquiryRecord,
  EmailNotificationLog,
  LeadRecord,
  ListingFullDetail,
  OtpSettings,
  PlatformNotificationItem,
  RealtorProfile,
  ServiceLinkItem,
  SiteSettings,
  StateItem,
  SubLocationItem,
} from '../types/domain.ts';

export const DEMO_SEED_LISTING_IDS = [
  'lst-1001',
  'lst-1002',
  'lst-1003',
  'lst-1004',
  'lst-1005',
  'lst-1006',
] as const;

export const IMAGES = {
  hero: '/src/assets/images/hero_indian_residence_1796357468619.jpg',
  apartment: '/src/assets/images/listing_sky_apartment_1796357468247.jpg',
  villa: '/src/assets/images/listing_courtyard_villa_1796357468350.jpg',
  commercial: '/src/assets/images/listing_commercial_tower_1796357469431.jpg',
  plots: '/src/assets/images/listing_plotted_estate_1796357469542.jpg',
  editorial: '/src/assets/images/editorial_interior_guide_1796357470937.jpg',
};

export interface InternalListingRecord extends Omit<ListingFullDetail, 'isLocked'> {
  privateAdminData: {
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
    assignedRealtorName: string;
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

export interface InternalClientRecord {
  id: string;
  name: string;
  mobile: string;
  email?: string;
  mobileVerified: boolean;
  status: ClientStatus;
  passwordHash?: string;
  passwordSalt?: string;
  passwordUpdatedAt?: string;
  googleUid?: string;
  profilePhoto?: string;
  preferredCityId?: string;
  preferredCityName?: string;
  preferredLocalityIds: string[];
  preferredLocalityNames: string[];
  preferredPropertyType?: string;
  budgetRange?: string;
  preferredConfiguration?: string;
  savedListingIds: string[];
  recentlyViewed: { listingId: string; viewedAt: string }[];
  createdAt: string;
  lastLoginAt: string;
}

export interface InternalRealtorRecord extends RealtorProfile {
  passwordHash?: string;
  passwordSalt?: string;
  passwordUpdatedAt?: string;
}

export interface EncryptedCredentialRecord {
  id: string;
  serviceName: string;
  provider: string;
  username: string;
  encryptedSecret: string;
  iv: string;
  authTag: string;
  maskedSecret: string;
  notes: string;
  updatedAt: string;
}

export interface DatabaseState {
  states: StateItem[];
  cities: CityItem[];
  subLocations: SubLocationItem[];
  categories: CategoryItem[];
  amenities: AmenityItem[];
  realtors: InternalRealtorRecord[];
  listings: InternalListingRecord[];
  leads: LeadRecord[];
  emailLogs: EmailNotificationLog[];
  advertisements: AdvertisementItem[];
  articles: BlogArticle[];
  serviceLinks: ServiceLinkItem[];
  siteSettings: SiteSettings;
  otpSettings: OtpSettings;
  credentials: EncryptedCredentialRecord[];
  clients: InternalClientRecord[];
  clientNotifications: ClientNotificationItem[];
  auditLogs: AuditLogEntry[];
  adminPasswordHash?: string;
  adminPasswordSalt?: string;
  adminTwoFactorEnabled: boolean;
  privacyRequests: {
    id: string;
    type: 'Access' | 'Deletion';
    name: string;
    mobileOrEmail: string;
    details: string;
    status: 'Received' | 'Processed';
    createdAt: string;
  }[];
  contactEnquiries?: ContactEnquiryRecord[];
  platformNotifications?: PlatformNotificationItem[];
  migrations?: {
    demoSeeded?: boolean;
    demoMigrationDone?: boolean;
    dombivliImported?: boolean;
    locationMasterVersion?: number;
    suppressedListingIds?: string[];
  };
}

export function createInitialSeedData(): DatabaseState {
  const states: StateItem[] = [
    { id: 'st-mh', name: 'Maharashtra', code: 'MH', active: true },
    { id: 'st-ka', name: 'Karnataka', code: 'KA', active: true },
    { id: 'st-ts', name: 'Telangana', code: 'TS', active: true },
    { id: 'st-hr', name: 'Haryana', code: 'HR', active: true },
    { id: 'st-gj', name: 'Gujarat', code: 'GJ', active: true },
    { id: 'st-tn', name: 'Tamil Nadu', code: 'TN', active: true },
  ];

  const cities: CityItem[] = [
    {
      id: 'city-pune',
      stateId: 'st-mh',
      stateName: 'Maharashtra',
      name: 'Pune',
      slug: 'pune',
      openForRealtorRegistration: true,
      openForListingSubmission: true,
      priority: 1,
      seoTitle: 'Verified Residential & Commercial Properties in Pune | BrokersAdda.in',
      seoDescription: 'Discover brand-neutral apartments, villas, plots, and commercial properties in Pune via approved local realtors.',
      active: true,
    },
    {
      id: 'city-mumbai',
      stateId: 'st-mh',
      stateName: 'Maharashtra',
      name: 'Mumbai',
      slug: 'mumbai',
      openForRealtorRegistration: true,
      openForListingSubmission: true,
      priority: 2,
      seoTitle: 'Curated Luxury Apartments & Offices in Mumbai | BrokersAdda.in',
      seoDescription: 'Explore curated Mumbai real estate opportunities and schedule verified site visits with trusted realtors.',
      active: true,
    },
    {
      id: 'city-bengaluru',
      stateId: 'st-ka',
      stateName: 'Karnataka',
      name: 'Bengaluru',
      slug: 'bengaluru',
      openForRealtorRegistration: true,
      openForListingSubmission: true,
      priority: 3,
      seoTitle: 'Villas, Plots & High-Rise Homes in Bengaluru | BrokersAdda.in',
      seoDescription: 'Connect with verified Bengaluru realtors for brand-neutral residential and commercial listings.',
      active: true,
    },
    {
      id: 'city-hyderabad',
      stateId: 'st-ts',
      stateName: 'Telangana',
      name: 'Hyderabad',
      slug: 'hyderabad',
      openForRealtorRegistration: true,
      openForListingSubmission: true,
      priority: 4,
      seoTitle: 'Exclusive Residences & Commercial Spaces in Hyderabad | BrokersAdda.in',
      seoDescription: 'Discover vetted Hyderabad property listings through approved BrokersAdda.in realtors.',
      active: true,
    },
    {
      id: 'city-gurugram',
      stateId: 'st-hr',
      stateName: 'Haryana',
      name: 'Gurugram',
      slug: 'gurugram',
      openForRealtorRegistration: false, // Closed for registration to demonstrate admin city restriction!
      openForListingSubmission: true,
      priority: 5,
      seoTitle: 'Curated Real Estate Opportunities in Gurugram | BrokersAdda.in',
      seoDescription: 'Explore selective residential and commercial properties in Gurugram.',
      active: true,
    },
    {
      id: 'city-ahmedabad',
      stateId: 'st-gj',
      stateName: 'Gujarat',
      name: 'Ahmedabad',
      slug: 'ahmedabad',
      openForRealtorRegistration: true,
      openForListingSubmission: true,
      priority: 6,
      seoTitle: 'Residential Plots & Commercial Showrooms in Ahmedabad | BrokersAdda.in',
      seoDescription: 'Discover brand-neutral properties in Ahmedabad with approved realtor guidance.',
      active: true,
    },
    {
      id: 'city-chennai',
      stateId: 'st-tn',
      stateName: 'Tamil Nadu',
      name: 'Chennai',
      slug: 'chennai',
      openForRealtorRegistration: false, // Closed city
      openForListingSubmission: false,
      priority: 7,
      seoTitle: 'Upcoming Properties in Chennai | BrokersAdda.in',
      seoDescription: 'Expanding verified realtor network across Chennai.',
      active: true,
    },
  ];

  const categories: CategoryItem[] = [
    { id: 'cat-plots', name: 'Plots', slug: 'plots', subcategories: ['Residential Plots', 'Gated Community Plots', 'Corner Plots'], order: 1, enabled: true },
    { id: 'cat-apartments', name: 'Apartments', slug: 'apartments', subcategories: ['1 BHK', '2 BHK', '3 BHK', '4 BHK'], order: 2, enabled: true },
    { id: 'cat-duplex', name: 'Duplex', slug: 'duplex', subcategories: ['Sky Duplex', 'Garden Duplex'], order: 3, enabled: true },
    { id: 'cat-penthouse', name: 'Penthouse', slug: 'penthouse', subcategories: ['Terrace Penthouse', 'Duplex Penthouse'], order: 4, enabled: true },
    { id: 'cat-villas', name: 'Villas', slug: 'villas', subcategories: ['Independent Villa', 'Courtyard Villa', 'Gated Villa'], order: 5, enabled: true },
    { id: 'cat-bungalows', name: 'Bungalows', slug: 'bungalows', subcategories: ['Heritage Bungalow', 'Modern Bungalow'], order: 6, enabled: true },
    { id: 'cat-row-houses', name: 'Row Houses', slug: 'row-houses', subcategories: ['Triplex Row House', 'Corner Row House'], order: 7, enabled: true },
    { id: 'cat-office', name: 'Office Space', slug: 'office-space', subcategories: ['Boutique Office', 'Grade-A Floor Plate'], order: 8, enabled: true },
    { id: 'cat-shops', name: 'Shops', slug: 'shops', subcategories: ['High-Street Shop', 'Neighborhood Retail'], order: 9, enabled: true },
    { id: 'cat-showrooms', name: 'Showrooms', slug: 'showrooms', subcategories: ['Double-Height Showroom', 'Corner Flagship'], order: 10, enabled: true },
    { id: 'cat-commercial', name: 'Commercial Properties', slug: 'commercial-properties', subcategories: ['Mixed-Use Commercial', 'Pre-Leased Commercial'], order: 11, enabled: true },
    { id: 'cat-industrial', name: 'Industrial Properties', slug: 'industrial-properties', subcategories: ['Industrial Shed', 'MIDC Plot'], order: 12, enabled: true },
    { id: 'cat-warehouses', name: 'Warehouses', slug: 'warehouses', subcategories: ['Logistics Park', 'Cold Storage'], order: 13, enabled: true },
    { id: 'cat-agri', name: 'Agricultural Land', slug: 'agricultural-land', subcategories: ['Farm Plot', 'Orchard Land'], order: 14, enabled: true },
    { id: 'cat-other', name: 'Other Properties', slug: 'other-properties', subcategories: ['Institutional', 'Hospitality'], order: 15, enabled: true },
  ];

  const amenityNames = [
    'Swimming Pool',
    'Gymnasium',
    'Clubhouse',
    'Garden',
    'Children Play Area',
    'Jogging Track',
    'Indoor Games',
    'Sports Court',
    'Security',
    'CCTV',
    'Power Backup',
    'Lift',
    'Parking',
    'Rainwater Harvesting',
    'EV Charging',
    'Senior Citizen Area',
    'Yoga Area',
    'Multipurpose Hall',
    'Fire Safety',
    'Library',
    'Other',
  ];

  const amenities: AmenityItem[] = amenityNames.map((name, idx) => ({
    id: `am-${idx + 1}`,
    name,
    icon: 'Check',
    enabled: true,
  }));

  const realtors: RealtorProfile[] = [
    {
      id: 'rel-101',
      fullName: 'Rohan Deshmukh',
      businessName: 'Deccan Horizon Advisory (Private)',
      email: 'rohan.deshmukh@example-realtor.in',
      mobile: '9820011223',
      whatsappNumber: '9820011223',
      stateId: 'st-mh',
      stateName: 'Maharashtra',
      cityIds: ['city-pune', 'city-mumbai'],
      cityNames: ['Pune', 'Mumbai'],
      operatingAreas: 'Baner, Koregaon Park, Kharadi, Worli, Bandra West',
      reraNumber: 'A52100029418',
      reraCertificateName: 'maharera-rohan-deshmukh.pdf',
      officeAddress: 'Suite 402, Civic Avenue, Baner Road, Pune 411045',
      yearsOfExperience: 11,
      shortIntroduction: 'Specializing in low-density residential developments, bespoke villas, and boutique commercial assets across Pune and Mumbai.',
      status: 'Approved',
      createdAt: '2026-08-14T10:15:00.000Z',
    },
    {
      id: 'rel-102',
      fullName: 'Ananya Rao',
      businessName: 'SouthCrest Property Consultants (Private)',
      email: 'ananya.rao@example-realtor.in',
      mobile: '9845099887',
      whatsappNumber: '9845099887',
      stateId: 'st-ka',
      stateName: 'Karnataka',
      cityIds: ['city-bengaluru', 'city-hyderabad'],
      cityNames: ['Bengaluru', 'Hyderabad'],
      operatingAreas: 'Indiranagar, Whitefield, Sarjapur, Jubilee Hills, Kokapet',
      reraNumber: 'PRM/KA/RERA/1251/446/AG/210412/003190',
      reraCertificateName: 'karera-ananya-rao.pdf',
      officeAddress: '100 Feet Road, Indiranagar, Bengaluru 560038',
      yearsOfExperience: 9,
      shortIntroduction: 'Advisory focus on architectural villas, plotted estates, and Grade-A boutique workspaces across Southern metropolitan corridors.',
      status: 'Approved',
      createdAt: '2026-09-02T09:30:00.000Z',
    },
    {
      id: 'rel-103',
      fullName: 'Vikramaditya Mehta',
      businessName: 'Western Corridor Realty Partners (Private)',
      email: 'vikram.mehta@example-realtor.in',
      mobile: '9898012345',
      whatsappNumber: '9898012345',
      stateId: 'st-gj',
      stateName: 'Gujarat',
      cityIds: ['city-ahmedabad'],
      cityNames: ['Ahmedabad'],
      operatingAreas: 'SG Highway, Sindhu Bhavan Road, Ambli-Bopal',
      reraNumber: 'AG/GJ/AHMEDABAD/AHMEDABAD CITY/AUDA/AA00912/240827R1',
      officeAddress: 'Sindhu Bhavan Marg, Bodakdev, Ahmedabad 380054',
      yearsOfExperience: 7,
      shortIntroduction: 'Representing residential plots, luxury bungalows, and high-visibility retail showrooms across West Ahmedabad.',
      status: 'Pending',
      createdAt: '2026-11-28T14:20:00.000Z',
    },
  ];

  const listings: InternalListingRecord[] = [
    {
      id: 'lst-1001',
      slug: 'sunlit-canopy-residences-west-pune',
      title: 'Sunlit Canopy 3 & 4 BHK Residences Overlooking Botanical Greens',
      cityId: 'city-pune',
      cityName: 'Pune',
      stateName: 'Maharashtra',
      categoryId: 'cat-apartments',
      categoryName: 'Apartments',
      mainImage: IMAGES.apartment,
      galleryImages: [IMAGES.apartment, IMAGES.hero, IMAGES.editorial],
      area: 'West Parkland Corridor',
      propertyType: 'High-Rise Residential',
      status: 'Archived',
      isDemo: true,
      archivedAt: '2026-12-01T00:00:00.000Z',
      configurations: [
        { id: 'cfg-1', configuration: '2 BHK', carpetArea: '820 Sq. Ft.', startingPrice: 98, maxPrice: 112, unitAvailability: 'Limited Inventory', bookingAmount: '₹2,00,000' },
        { id: 'cfg-2', configuration: '3 BHK', carpetArea: '1,180 Sq. Ft.', startingPrice: 142, maxPrice: 165, unitAvailability: 'Available', bookingAmount: '₹3,00,000' },
        { id: 'cfg-3', configuration: '4 BHK', carpetArea: '1,640 Sq. Ft.', startingPrice: 215, maxPrice: 245, unitAvailability: 'Select Higher Floors', bookingAmount: '₹5,00,000' },
      ],
      highlights: {
        bedrooms: '2, 3 & 4 Bedrooms',
        bathrooms: '2 to 4 Attached Baths',
        balconies: '2 Wide Deck Balconies',
        possessionDate: 'December 2027',
        loanEligibilityPercentage: 85,
        floorInformation: '22-Storey Low-Density Towers (4 Units per Floor)',
        parkingAvailability: '2 Covered Basement Car Parks',
        constructionStatus: 'Superstructure Nearing Completion',
      },
      featuredAmenities: ['Swimming Pool', 'Clubhouse', 'Garden', 'EV Charging', 'Security'],
      allAmenities: ['Swimming Pool', 'Gymnasium', 'Clubhouse', 'Garden', 'EV Charging', 'Security', 'CCTV', 'Power Backup', 'Lift', 'Rainwater Harvesting'],
      description:
        'Sunlit Canopy Residences offers an architectural sanctuary in Pune’s sought-after western parkland corridor. Thoughtfully oriented to capture year-round cross breezes and uninterrupted green canopy views, each residence pairs generous travertine-inspired living decks with zero-wastage interior proportions.\n\nDesigned around a vehicle-free landscaped podium, the community balances quiet residential privacy with everyday convenience. Eligible homebuyers can access up to 85% financing through leading scheduled banks, with verified site walkthroughs arranged exclusively via an approved BrokersAdda.in realtor.',
      nearbyPlaces: [
        { id: 'np-101', category: 'Hospitals', genericLabel: 'Multi-Specialty Nearby Hospital', distanceText: '1.4 km (5 mins)' },
        { id: 'np-102', category: 'Schools', genericLabel: 'International Curriculum School Cluster', distanceText: '1.1 km (4 mins)' },
        { id: 'np-103', category: 'Metro Stations', genericLabel: 'Upcoming Urban Metro Station', distanceText: '2.0 km (7 mins)' },
        { id: 'np-104', category: 'Shopping Malls', genericLabel: 'Regional Lifestyle & Shopping Centre', distanceText: '2.8 km (9 mins)' },
        { id: 'np-105', category: 'Highways', genericLabel: 'Mumbai–Pune Arterial Highway Access', distanceText: '2.2 km (6 mins)' },
        { id: 'np-106', category: 'Banks', genericLabel: 'Commercial Banking & ATM Strip', distanceText: '0.6 km (2 mins)' },
      ],
      videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      videoPlatform: 'YouTube',
      videoThumbnail: IMAGES.hero,
      videoTitleHidden: true,
      realtorBadge: { city: 'Pune', yearsOfExperience: 11, reraVerified: true },
      privateAdminData: {
        originalDeveloperName: '[Confidential Internal Developer A]',
        originalProjectName: '[Confidential Project Code PN-402]',
        propertyAddress: 'Plot 14, Balewadi High Street Extension, Pune 411045',
        mapCoordinates: '18.5754, 73.7712',
        latitude: 18.5754,
        longitude: 73.7712,
        postalCode: '411045',
        locality: 'Balewadi',
        assignedRealtorId: 'rel-101',
        assignedRealtorName: 'Rohan Deshmukh',
        brandAlertTriggered: false,
      },
    },
    {
      id: 'lst-1002',
      slug: 'white-courtyard-teak-villas-east-bengaluru',
      title: 'Private Courtyard Villas with Teak Screens & Reflecting Lap Pool',
      cityId: 'city-bengaluru',
      cityName: 'Bengaluru',
      stateName: 'Karnataka',
      categoryId: 'cat-villas',
      categoryName: 'Villas',
      mainImage: IMAGES.villa,
      galleryImages: [IMAGES.villa, IMAGES.hero, IMAGES.editorial],
      area: 'Eastern Lakefront Precinct',
      propertyType: 'Gated Luxury Villa Enclave',
      status: 'Archived',
      isDemo: true,
      archivedAt: '2026-12-01T00:00:00.000Z',
      configurations: [
        { id: 'cfg-201', configuration: '4 BHK Courtyard Villa', carpetArea: '2,850 Sq. Ft.', startingPrice: 360, maxPrice: 410, unitAvailability: '6 Villas Remaining', bookingAmount: '₹10,00,000' },
        { id: 'cfg-202', configuration: '5 BHK Corner Estate Villa', carpetArea: '3,620 Sq. Ft.', startingPrice: 465, maxPrice: 520, unitAvailability: '2 Corner Units', bookingAmount: '₹15,00,000' },
      ],
      highlights: {
        bedrooms: '4 & 5 En-Suite Bedrooms',
        bathrooms: '5 Designer Bathrooms',
        balconies: 'Private Courtyard + Upper Sit-Out Deck',
        possessionDate: 'Ready for Interior Fit-Out (Q2 2027)',
        loanEligibilityPercentage: 80,
        floorInformation: 'G + 1 Independent Low-Rise Configuration',
        parkingAvailability: 'Private 3-Car Covered Pavilion',
        constructionStatus: 'Finishing Stage',
      },
      featuredAmenities: ['Swimming Pool', 'Clubhouse', 'Yoga Area', 'Rainwater Harvesting', 'Security'],
      allAmenities: ['Swimming Pool', 'Clubhouse', 'Yoga Area', 'Rainwater Harvesting', 'Security', 'Gymnasium', 'Jogging Track', 'EV Charging', 'Library'],
      description:
        'An intimate, low-density villa enclave set amidst mature rain trees in Bengaluru’s eastern lakefront precinct. Inspired by tropical modernism, each villa centers around a private sunlit stone courtyard, perforated teak louvers, and double-height living volumes that dissolve the boundary between indoors and garden.\n\nCrafted for multi-generational privacy with zero shared walls and underground utility infrastructure, the community offers quiet sanctuary living within rapid reach of key employment corridors.',
      nearbyPlaces: [
        { id: 'np-201', category: 'Schools', genericLabel: 'Tier-1 International School Campus', distanceText: '1.6 km (5 mins)' },
        { id: 'np-202', category: 'Hospitals', genericLabel: 'Tertiary Care Nearby Hospital', distanceText: '2.4 km (8 mins)' },
        { id: 'np-203', category: 'Metro Stations', genericLabel: 'East Corridor Metro Station', distanceText: '3.2 km (10 mins)' },
        { id: 'np-204', category: 'Markets', genericLabel: 'Organic Produce & Neighborhood Market', distanceText: '0.9 km (3 mins)' },
        { id: 'np-205', category: 'Restaurants', genericLabel: 'Artisanal Cafes & Fine Dining Avenue', distanceText: '1.5 km (5 mins)' },
      ],
      realtorBadge: { city: 'Bengaluru', yearsOfExperience: 9, reraVerified: true },
      privateAdminData: {
        originalDeveloperName: '[Confidential Internal Developer B]',
        originalProjectName: '[Confidential Project Code BLR-118]',
        propertyAddress: 'Survey 88, Varthur Lake Precinct, Bengaluru 560087',
        mapCoordinates: '12.9416, 77.7478',
        latitude: 12.9416,
        longitude: 77.7478,
        postalCode: '560087',
        locality: 'Varthur',
        assignedRealtorId: 'rel-102',
        assignedRealtorName: 'Ananya Rao',
        brandAlertTriggered: false,
      },
    },
    {
      id: 'lst-1003',
      slug: 'boutique-sandstone-office-suites-mumbai',
      title: 'Boutique Sandstone & Glass Commercial Office Suites on Tree-Lined Avenue',
      cityId: 'city-mumbai',
      cityName: 'Mumbai',
      stateName: 'Maharashtra',
      categoryId: 'cat-office',
      categoryName: 'Office Space',
      mainImage: IMAGES.commercial,
      galleryImages: [IMAGES.commercial, IMAGES.apartment],
      area: 'Central Business Corridor',
      propertyType: 'Grade-A Boutique Commercial',
      status: 'Archived',
      isDemo: true,
      archivedAt: '2026-12-01T00:00:00.000Z',
      configurations: [
        { id: 'cfg-301', configuration: 'Executive Office Suite', carpetArea: '940 Sq. Ft.', startingPrice: 280, maxPrice: 315, unitAvailability: 'Available', bookingAmount: '₹5,00,000' },
        { id: 'cfg-302', configuration: 'Half Floor Plate', carpetArea: '2,450 Sq. Ft.', startingPrice: 710, maxPrice: 790, unitAvailability: '2 Floors Open', bookingAmount: '₹15,00,000' },
      ],
      highlights: {
        bedrooms: 'N/A (Commercial Shell / Warm Shell)',
        bathrooms: 'Private Executive Restrooms & Pantry',
        balconies: 'Landscaped Terrace Breakout Deck',
        possessionDate: 'Immediate / OC Received',
        loanEligibilityPercentage: 70,
        floorInformation: '6-Storey Boutique Glass & Stone Facade',
        parkingAvailability: 'Automated Multi-Level Stack Parking',
        constructionStatus: 'Ready to Move',
      },
      featuredAmenities: ['Lift', 'Power Backup', 'Security', 'Fire Safety', 'Parking'],
      allAmenities: ['Lift', 'Power Backup', 'Security', 'Fire Safety', 'Parking', 'CCTV', 'EV Charging'],
      description:
        'Positioned on a prominent tree-lined business avenue in Mumbai, this boutique Grade-A commercial address is tailored for family offices, design studios, legal practices, and advisory firms seeking architectural dignity over congested corporate parks.\n\nFeaturing double-glazed floor-to-ceiling facades, high-speed destination elevators, 100% DG power backup, and a landscaped rooftop terrace lounge, suites are ready for bespoke interior fit-out.',
      nearbyPlaces: [
        { id: 'np-301', category: 'Railway Stations', genericLabel: 'Suburban Rail Commercial Junction', distanceText: '1.1 km (4 mins)' },
        { id: 'np-302', category: 'Metro Stations', genericLabel: 'Underground Metro Line Station', distanceText: '0.5 km (2 mins)' },
        { id: 'np-303', category: 'Banks', genericLabel: 'Financial District Banking Hub', distanceText: '0.3 km (1 min)' },
        { id: 'np-304', category: 'Restaurants', genericLabel: 'Executive Dining & Hospitality Strip', distanceText: '0.4 km (2 mins)' },
        { id: 'np-305', category: 'Highways', genericLabel: 'Coastal Arterial Connector', distanceText: '1.9 km (6 mins)' },
      ],
      realtorBadge: { city: 'Mumbai', yearsOfExperience: 11, reraVerified: true },
      privateAdminData: {
        originalDeveloperName: '[Confidential Internal Developer C]',
        originalProjectName: '[Confidential Project Code BOM-09]',
        propertyAddress: 'Plot 21, Lower Parel Business Avenue, Mumbai 400013',
        mapCoordinates: '18.9977, 72.8305',
        latitude: 18.9977,
        longitude: 72.8305,
        postalCode: '400013',
        locality: 'Lower Parel',
        assignedRealtorId: 'rel-101',
        assignedRealtorName: 'Rohan Deshmukh',
        brandAlertTriggered: false,
      },
    },
    {
      id: 'lst-1004',
      slug: 'avenue-park-plotted-estate-hyderabad',
      title: 'Tree-Lined Avenue Residential Plots Around Landscaped Central Park',
      cityId: 'city-hyderabad',
      cityName: 'Hyderabad',
      stateName: 'Telangana',
      categoryId: 'cat-plots',
      categoryName: 'Plots',
      mainImage: IMAGES.plots,
      galleryImages: [IMAGES.plots, IMAGES.hero],
      area: 'Western Foothills Growth Belt',
      propertyType: 'Clear-Title Gated Plotted Community',
      status: 'Archived',
      isDemo: true,
      archivedAt: '2026-12-01T00:00:00.000Z',
      configurations: [
        { id: 'cfg-401', configuration: 'East-Facing Villa Plot', carpetArea: '2,400 Sq. Ft. (267 Sq. Yds)', startingPrice: 135, maxPrice: 158, unitAvailability: '14 Plots Available', bookingAmount: '₹2,50,000' },
        { id: 'cfg-402', configuration: 'Park-Facing Corner Plot', carpetArea: '3,600 Sq. Ft. (400 Sq. Yds)', startingPrice: 210, maxPrice: 245, unitAvailability: '4 Corner Plots', bookingAmount: '₹5,00,000' },
      ],
      highlights: {
        bedrooms: 'Custom Build Up to G + 2',
        bathrooms: 'Per Custom Villa Architecture',
        balconies: 'Open Setback Garden Provisions',
        possessionDate: 'Immediate Registration Ready',
        loanEligibilityPercentage: 75,
        floorInformation: '60-ft & 40-ft Cobblestone Internal Boulevards',
        parkingAvailability: 'Within Private Plot Footprint',
        constructionStatus: 'Developed Infrastructure Complete',
      },
      featuredAmenities: ['Garden', 'Clubhouse', 'Jogging Track', 'Security', 'Rainwater Harvesting'],
      allAmenities: ['Garden', 'Clubhouse', 'Jogging Track', 'Security', 'Rainwater Harvesting', 'CCTV', 'Children Play Area', 'Senior Citizen Area'],
      description:
        'Spread across gentle elevated terrain along Hyderabad’s western foothills corridor, this gated plotted estate pairs clear-title land ownership with completed resort-grade infrastructure. Wide avenue-planted stone boulevards encircle a serene central park and natural water retention pond.\n\nAll underground electrical cabling, municipal water lines, and perimeter security systems are operational, enabling immediate villa construction or long-term capital appreciation.',
      nearbyPlaces: [
        { id: 'np-401', category: 'Highways', genericLabel: 'Outer Ring Expressway Exit', distanceText: '2.9 km (6 mins)' },
        { id: 'np-402', category: 'Schools', genericLabel: 'Residential Boarding & Day School', distanceText: '3.4 km (9 mins)' },
        { id: 'np-403', category: 'Hospitals', genericLabel: 'Regional Multi-Specialty Hospital', distanceText: '4.1 km (11 mins)' },
        { id: 'np-404', category: 'Colleges', genericLabel: 'Higher Education & Tech University', distanceText: '5.2 km (13 mins)' },
        { id: 'np-405', category: 'Temples', genericLabel: 'Hilltop Community Temple Complex', distanceText: '2.1 km (6 mins)' },
      ],
      realtorBadge: { city: 'Hyderabad', yearsOfExperience: 9, reraVerified: true },
      privateAdminData: {
        originalDeveloperName: '[Confidential Internal Developer D]',
        originalProjectName: '[Confidential Project Code HYD-307]',
        propertyAddress: 'Mokila–Shankarpally Corridor, Hyderabad 501203',
        mapCoordinates: '17.4482, 78.1879',
        latitude: 17.4482,
        longitude: 78.1879,
        postalCode: '501203',
        locality: 'Mokila',
        assignedRealtorId: 'rel-102',
        assignedRealtorName: 'Ananya Rao',
        brandAlertTriggered: false,
      },
    },
    {
      id: 'lst-1005',
      slug: 'sandstone-pavilion-duplex-penthouse-pune',
      title: 'Architectural Sandstone Pavilion Duplex with Private Poolside Deck',
      cityId: 'city-pune',
      cityName: 'Pune',
      stateName: 'Maharashtra',
      categoryId: 'cat-penthouse',
      categoryName: 'Penthouse',
      mainImage: IMAGES.hero,
      galleryImages: [IMAGES.hero, IMAGES.apartment, IMAGES.editorial],
      area: 'Central Heritage Enclave',
      propertyType: 'Limited-Edition Sky Duplex',
      status: 'Archived',
      isDemo: true,
      archivedAt: '2026-12-01T00:00:00.000Z',
      configurations: [
        { id: 'cfg-501', configuration: '4 BHK Sky Duplex', carpetArea: '2,980 Sq. Ft.', startingPrice: 440, maxPrice: 495, unitAvailability: '3 Residences Left', bookingAmount: '₹15,00,000' },
      ],
      highlights: {
        bedrooms: '4 Master Suites + Study',
        bathrooms: '4 Full Baths + Powder Room',
        balconies: 'Wrap-Around Landscaped Verandah',
        possessionDate: 'September 2027',
        loanEligibilityPercentage: 80,
        floorInformation: 'Single Residence per Floor with Private Lift Lobby',
        parkingAvailability: '3 Dedicated EV-Ready Bays',
        constructionStatus: 'Internal Stonework Underway',
      },
      featuredAmenities: ['Swimming Pool', 'Lift', 'Gymnasium', 'EV Charging', 'Security'],
      allAmenities: ['Swimming Pool', 'Lift', 'Gymnasium', 'EV Charging', 'Security', 'CCTV', 'Power Backup', 'Clubhouse', 'Library'],
      description:
        'A collector-grade sandstone and teak pavilion duplex offering single-floor exclusivity in Pune’s serene heritage enclave. Double-height glass corners frame private palm terraces while natural stone claddings keep living volumes naturally cool across seasons.\n\nAccessible exclusively by appointment through verified BrokersAdda.in realtors to preserve resident discretion.',
      nearbyPlaces: [
        { id: 'np-501', category: 'Hospitals', genericLabel: 'Boutique Multi-Specialty Hospital', distanceText: '1.0 km (4 mins)' },
        { id: 'np-502', category: 'Restaurants', genericLabel: 'Tree-Lined Gourmet Dining Precinct', distanceText: '0.6 km (3 mins)' },
        { id: 'np-503', category: 'Shopping Malls', genericLabel: 'Curated Luxury Retail Gallery', distanceText: '1.8 km (6 mins)' },
        { id: 'np-504', category: 'Schools', genericLabel: 'Established Heritage Academy', distanceText: '1.5 km (5 mins)' },
      ],
      realtorBadge: { city: 'Pune', yearsOfExperience: 11, reraVerified: true },
      privateAdminData: {
        originalDeveloperName: '[Confidential Internal Developer E]',
        originalProjectName: '[Confidential Project Code PN-771]',
        propertyAddress: 'Lane 6, Koregaon Park Enclave, Pune 411001',
        mapCoordinates: '18.5362, 73.8939',
        latitude: 18.5362,
        longitude: 73.8939,
        postalCode: '411001',
        locality: 'Koregaon Park',
        assignedRealtorId: 'rel-101',
        assignedRealtorName: 'Rohan Deshmukh',
        brandAlertTriggered: false,
      },
    },
    {
      id: 'lst-1006',
      slug: 'pending-review-row-house-bengaluru',
      title: 'Triplex Garden Row Houses near Southern Tech Corridor',
      cityId: 'city-bengaluru',
      cityName: 'Bengaluru',
      stateName: 'Karnataka',
      categoryId: 'cat-row-houses',
      categoryName: 'Row Houses',
      mainImage: IMAGES.editorial,
      galleryImages: [IMAGES.editorial, IMAGES.villa],
      area: 'Southern Orbital Belt',
      propertyType: 'Low-Rise Row Housing',
      status: 'Archived',
      isDemo: true,
      archivedAt: '2026-12-01T00:00:00.000Z',
      configurations: [
        { id: 'cfg-601', configuration: '3 BHK Triplex Row House', carpetArea: '1,920 Sq. Ft.', startingPrice: 195, maxPrice: 220, unitAvailability: 'Pre-Release', bookingAmount: '₹4,00,000' },
      ],
      highlights: {
        bedrooms: '3 Bedrooms + Terrace Den',
        bathrooms: '3 Bathrooms',
        balconies: 'Private Front Lawn & Sky Terrace',
        possessionDate: 'March 2028',
        loanEligibilityPercentage: 80,
        floorInformation: 'G + 2 Independent Entry',
        parkingAvailability: '2 Covered Car Bays',
        constructionStatus: 'Foundation Stage',
      },
      featuredAmenities: ['Clubhouse', 'Garden', 'Children Play Area', 'Security', 'Power Backup'],
      allAmenities: ['Clubhouse', 'Garden', 'Children Play Area', 'Security', 'Power Backup', 'Jogging Track'],
      description:
        'Thoughtfully crafted triplex garden row houses situated along Bengaluru’s emerging southern orbital corridor. Each home combines independent ground-level entry with landscaped community greens and clubhouse conveniences.',
      nearbyPlaces: [
        { id: 'np-601', category: 'Schools', genericLabel: 'CBSE & IB School Belt', distanceText: '1.9 km (6 mins)' },
        { id: 'np-602', category: 'Hospitals', genericLabel: 'Nearby Multi-Specialty Hospital', distanceText: '2.5 km (8 mins)' },
      ],
      realtorBadge: { city: 'Bengaluru', yearsOfExperience: 9, reraVerified: true },
      privateAdminData: {
        originalDeveloperName: '[Confidential Internal Developer F]',
        originalProjectName: '[Confidential Project Code BLR-512]',
        propertyAddress: 'Sarjapur–Attibele Road, Bengaluru 562125',
        mapCoordinates: '12.8522, 77.7845',
        latitude: 12.8522,
        longitude: 77.7845,
        postalCode: '562125',
        locality: 'Sarjapur',
        assignedRealtorId: 'rel-102',
        assignedRealtorName: 'Ananya Rao',
        brandAlertTriggered: false,
      },
    },
  ];

  const leads: LeadRecord[] = [
    {
      id: 'lead-501',
      listingId: 'lst-1001',
      listingTitle: 'Sunlit Canopy 3 & 4 BHK Residences Overlooking Botanical Greens',
      cityName: 'Pune',
      assignedRealtorId: 'rel-101',
      assignedRealtorName: 'Rohan Deshmukh',
      clientName: 'Siddharth Kulkarni',
      verifiedMobile: '9876543210',
      email: 'siddharth.k@example.in',
      preferredVisitDate: '2026-12-10',
      remark: 'Looking for a 3 BHK higher-floor east-facing unit for self-use.',
      status: 'Visit Scheduled',
      createdAt: '2026-12-01T10:12:00.000Z',
    },
    {
      id: 'lead-502',
      listingId: 'lst-1002',
      listingTitle: 'Private Courtyard Villas with Teak Screens & Reflecting Lap Pool',
      cityId: undefined,
      cityName: 'Bengaluru',
      assignedRealtorId: 'rel-102',
      assignedRealtorName: 'Ananya Rao',
      clientName: 'Meera Nair',
      verifiedMobile: '9880123456',
      email: 'meera.nair@example.in',
      preferredVisitDate: '2026-12-12',
      remark: 'Interested in the 4 BHK courtyard villa configuration. Weekend morning preferred.',
      status: 'New',
      createdAt: '2026-12-02T16:40:00.000Z',
    } as LeadRecord,
  ];

  const emailLogs: EmailNotificationLog[] = [
    {
      id: 'eml-1',
      leadId: 'lead-501',
      recipientRole: 'Admin',
      recipientEmail: 'rectangleproperties@gmail.com',
      subject: 'New Verified Site Visit Request — Sunlit Canopy Residences (Pune)',
      payloadSummary: 'Client: Siddharth Kulkarni | Mobile: 9876543210 | Visit Date: 2026-12-10',
      deliveryMode: 'Demo Mode (SMTP Not Configured)',
      createdAt: '2026-12-01T10:12:05.000Z',
    },
    {
      id: 'eml-2',
      leadId: 'lead-501',
      recipientRole: 'Realtor',
      recipientEmail: 'rohan.deshmukh@example-realtor.in',
      subject: 'Assigned Site Visit Lead — Sunlit Canopy Residences (Pune)',
      payloadSummary: 'Client: Siddharth Kulkarni | Verified Mobile: 9876543210 | Visit Date: 2026-12-10',
      deliveryMode: 'Demo Mode (SMTP Not Configured)',
      createdAt: '2026-12-01T10:12:06.000Z',
    },
  ];

  const advertisements: AdvertisementItem[] = [
    {
      id: 'ad-1',
      title: 'Bespoke Architectural Interior Execution — Pan India Studios',
      imageUrl: IMAGES.editorial,
      landingUrl: 'https://example.com/interior-design-partner',
      altText: 'Contemporary travertine and fluted oak modular kitchen design studio showcase',
      position: 'Homepage Leaderboard',
      startDate: '2026-11-01',
      endDate: '2027-06-30',
      active: true,
      priority: 1,
      impressions: 1248,
      clicks: 64,
    },
    {
      id: 'ad-2',
      title: 'Private Home Loan Concierge — Compare Scheduled Bank Rates',
      imageUrl: IMAGES.commercial,
      landingUrl: 'https://example.com/home-finance-partner',
      altText: 'Commercial architecture financing advisory banner',
      position: 'Sidebar Advertisement',
      startDate: '2026-11-01',
      endDate: '2027-06-30',
      active: true,
      priority: 1,
      impressions: 842,
      clicks: 39,
    },
    {
      id: 'ad-3',
      title: 'Turnkey Modular Kitchen & Custom Furniture Installations',
      imageUrl: IMAGES.villa,
      landingUrl: 'https://example.com/modular-kitchen-partner',
      altText: 'Turnkey modular kitchen and villa furniture studio banner',
      position: 'Listing Page Banner',
      startDate: '2026-11-01',
      endDate: '2027-06-30',
      active: true,
      priority: 1,
      impressions: 615,
      clicks: 28,
    },
  ];

  const articles: BlogArticle[] = [
    {
      id: 'art-1',
      slug: 'evaluating-carpet-area-and-ventilation-in-indian-apartments',
      title: 'Beyond Brochure Numbers: Evaluating True Carpet Efficiency & Natural Light',
      category: 'Buying Guides',
      featuredImage: IMAGES.apartment,
      shortSummary: 'Why discerning Indian homebuyers are shifting focus from super built-up claims to RERA carpet geometry, daylight orientation, and floor-plate density.',
      content: [
        'Across India’s major residential markets, the gap between headline marketing specifications and everyday livability has never been sharper. Experienced realtors increasingly guide families to inspect net usable carpet geometry, column placement, and cross-ventilation corridors before comparing per-square-foot quotes.',
        'Low-density towers with four or fewer residences per floor typically preserve dual-aspect daylighting—reducing daytime cooling loads while maintaining acoustic privacy between neighboring units. East and north-east balconies remain preferred across western and southern Indian climates for gentle morning sun without harsh late-afternoon heat gain.',
        'When reviewing a property during a verified site visit, ask your realtor for the approved RERA carpet area breakdown, sanctioned floor plan dimensions, and realistic timeline milestones rather than relying solely on brochure renderings.',
      ],
      author: 'BrokersAdda.in Editorial Desk',
      publicationDate: '2026-11-24',
      status: 'Published',
      seoTitle: 'Evaluating Carpet Area & Natural Light in Indian Apartments | BrokersAdda.in',
      seoDescription: 'A practical editorial guide to assessing carpet area efficiency, floor-plate density, and daylighting in Indian homes.',
      relatedListingIds: ['lst-1001', 'lst-1005'],
    },
    {
      id: 'art-2',
      slug: 'plotted-estates-vs-gated-villas-ten-year-capital-outlook',
      title: 'Plotted Estates vs. Gated Villas: A 10-Year Pan-India Ownership Perspective',
      category: 'Investment Insights',
      featuredImage: IMAGES.plots,
      shortSummary: 'Comparing land appreciation, recurring maintenance, infrastructure readiness, and custom build flexibility across emerging metropolitan corridors.',
      content: [
        'Over the past decade, clear-title plotted developments along expressway corridors in Hyderabad, Bengaluru, and Pune have quietly outperformed several high-density vertical micro-markets on net capital retention. The primary driver is simple: land scarcity intensifies as ring roads and metro links mature.',
        'Gated villas, on the other hand, eliminate construction oversight risk and deliver immediate lifestyle cohesion—landscaped avenues, operational clubhouses, and architectural harmony across the entire enclave. For families seeking turnkey residency within 12 to 24 months, ready or near-completion villas remain compelling.',
        'Regardless of format, title diligence, municipal layout approvals, and working through an accredited local realtor who knows the micro-market’s genuine transaction benchmarks are indispensable.',
      ],
      author: 'Priya Subramanian, Market Research',
      publicationDate: '2026-11-19',
      status: 'Published',
      seoTitle: 'Plotted Estates vs Gated Villas in India | BrokersAdda.in Insights',
      seoDescription: 'Editorial comparison of plotted residential estates and gated villas across Indian metro growth corridors.',
      relatedListingIds: ['lst-1002', 'lst-1004'],
    },
    {
      id: 'art-3',
      slug: 'quiet-luxury-material-palette-for-contemporary-indian-homes',
      title: 'Warm Travertine & Fluted Oak: Material Palettes Built for Indian Climates',
      category: 'Home Interior Ideas',
      featuredImage: IMAGES.editorial,
      shortSummary: 'How contemporary architects are pairing honed natural stones, cane accents, and matte timber cabinetry for timeless, low-maintenance residences.',
      content: [
        'Modern Indian residential interiors are moving gracefully past high-gloss laminates toward tactile, climate-responsive materials. Honed travertine, Kota stone, and matte lime plasters age with patina while keeping interior micro-climates noticeably cooler.',
        'In modular kitchens, fluted natural oak veneers combined with concealed quartz worktops and brushed brass hardware deliver architectural warmth without visual clutter. Thoughtful utility zoning—separating wet prep areas from open dining islands—ensures editorial serenity even in active family households.',
      ],
      author: 'Studio Design Notes',
      publicationDate: '2026-11-12',
      status: 'Published',
      seoTitle: 'Warm Travertine & Fluted Oak Interiors for Indian Homes | BrokersAdda.in',
      seoDescription: 'Design ideas for contemporary Indian kitchens, living rooms, and bespoke furniture palettes.',
      relatedListingIds: ['lst-1001', 'lst-1002'],
    },
  ];

  const serviceLinks: ServiceLinkItem[] = [
    {
      id: 'srv-interior',
      title: 'Interior Design',
      description: 'End-to-end architectural interior planning, space styling, and turnkey execution solutions.',
      url: 'https://brokersadda.in/services/interiors',
      icon: 'Palette',
      enabled: true,
      displayOrder: 1,
    },
    {
      id: 'srv-kitchen',
      title: 'Modular Kitchen',
      description: 'Precision-engineered contemporary modular kitchens tailored for Indian cooking workflows.',
      url: 'https://brokersadda.in/services/modular-kitchen',
      icon: 'ChefHat',
      enabled: true,
      displayOrder: 2,
    },
    {
      id: 'srv-furniture',
      title: 'Furniture Solutions',
      description: 'Curated solid-wood furniture, bespoke cabinetry, and residential soft furnishings.',
      url: 'https://brokersadda.in/services/furniture',
      icon: 'Armchair',
      enabled: true,
      displayOrder: 3,
    },
  ];

  const siteSettings: SiteSettings = {
    websiteName: 'BrokersAdda.in',
    tagline: 'Discover Properties. Connect with Realtors.',
    adminEmail: 'rectangleproperties@gmail.com',
    defaultCountry: 'India',
    defaultCurrency: 'INR (₹)',
    timezone: 'Asia/Kolkata (IST)',
    maintenanceMode: false,
    globalMetaTitle: 'BrokersAdda.in — Discover Properties. Connect with Realtors.',
    globalMetaDescription: 'Explore brand-neutral residential and commercial properties across India on BrokersAdda.in and connect directly with verified realtors.',
    canonicalBaseUrl: 'https://brokersadda.in',
    robotsTxt: 'User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /realtor\nSitemap: https://brokersadda.in/sitemap.xml',
    noindexUnpublished: true,
    adsenseEnabled: false,
    adsenseClientId: '',
  };

  const otpSettings: OtpSettings = {
    enabled: true,
    provider: 'Demo OTP (Development)',
    senderId: 'BRADDA',
    otpLength: 6,
    otpExpiryMinutes: 5,
    resendTimerSeconds: 30,
    maxAttempts: 5,
    dailyOtpLimit: 10,
    rateLimitPerHour: 5,
    hasApiKeyConfigured: Boolean(process.env.OTP_PROVIDER_API_KEY),
    maskedApiKey: process.env.OTP_PROVIDER_API_KEY ? '••••••••' + process.env.OTP_PROVIDER_API_KEY.slice(-4) : 'Not configured (Demo Mode)',
  };

  const clients: InternalClientRecord[] = [
    {
      id: 'cli-1',
      name: 'Siddharth Kulkarni',
      mobile: '9876543210',
      email: 'siddharth.k@example.in',
      mobileVerified: true,
      status: 'Active',
      preferredCityId: 'city-pune',
      preferredCityName: 'Pune',
      preferredLocalityIds: [],
      preferredLocalityNames: [],
      preferredPropertyType: 'Residential Apartments',
      budgetRange: '₹75 Lakh – ₹1.5 Cr',
      preferredConfiguration: '3 BHK',
      savedListingIds: ['lst-1001'],
      recentlyViewed: [{ listingId: 'lst-1001', viewedAt: '2026-12-01T10:05:00.000Z' }],
      createdAt: '2026-11-29T09:00:00.000Z',
      lastLoginAt: '2026-12-01T10:05:00.000Z',
    },
  ];

  const clientNotifications: ClientNotificationItem[] = [
    {
      id: 'cnot-1',
      clientId: 'cli-1',
      type: 'site_visit',
      title: 'Site Visit Request Logged',
      message: 'Your site visit request for Premium 3 BHK & 4 BHK High-Rise Residences in Baner, Pune has been received and assigned to a verified realtor.',
      listingId: 'lst-1001',
      leadId: 'lead-1',
      read: false,
      createdAt: '2026-12-01T10:15:00.000Z',
    },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: 'aud-1',
      actorName: 'Platform Admin',
      actorRole: 'super_admin',
      action: 'Published brand-neutral listing after verification',
      targetType: 'Listing',
      targetId: 'lst-1001',
      timestamp: '2026-11-18T08:00:00.000Z',
    },
    {
      id: 'aud-2',
      actorName: 'Platform Admin',
      actorRole: 'super_admin',
      action: 'Approved realtor registration & assigned Pune, Mumbai',
      targetType: 'Realtor',
      targetId: 'rel-101',
      timestamp: '2026-08-14T11:00:00.000Z',
    },
  ];

  return {
    states,
    cities,
    subLocations: [],
    categories,
    amenities,
    realtors,
    listings,
    leads,
    emailLogs,
    advertisements,
    articles,
    serviceLinks,
    siteSettings,
    otpSettings,
    credentials: [],
    clients,
    clientNotifications,
    auditLogs,
    adminTwoFactorEnabled: false,
    privacyRequests: [],
    contactEnquiries: [],
    migrations: {
      demoSeeded: true,
      demoMigrationDone: true,
      dombivliImported: false,
      suppressedListingIds: [],
    },
  };
}
