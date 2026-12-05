import type { CityItem } from '../types/domain.ts';
import type { DatabaseState, InternalListingRecord } from './seedData.ts';

export const DOMBIVLI_CITY_RECORD: CityItem = {
  id: 'city-dombivli',
  stateId: 'st-mh',
  stateName: 'Maharashtra',
  name: 'Dombivli',
  slug: 'dombivli',
  openForRealtorRegistration: true,
  openForListingSubmission: true,
  priority: 8,
  seoTitle: 'Verified Properties in Dombivli | BrokersAdda.in',
  seoDescription:
    'Explore brand-neutral apartments, luxury villas, and gated residential communities across Dombivli East with verified realtors on BrokersAdda.in.',
  active: true,
};

export const IMPORTED_DOMBIVLI_PROJECTS: InternalListingRecord[] = [
  // 1. Lodha Hanging Gardens
  {
    id: 'lst-domb-01',
    slug: 'cascading-garden-deck-riverside-residences-dombivli-east',
    title: 'Cascading Garden-Deck 3 & 4 BHK Riverside Residences in Dombivli East',
    cityId: 'city-dombivli',
    cityName: 'Dombivli',
    stateName: 'Maharashtra',
    categoryId: 'cat-apartments',
    categoryName: 'Apartments',
    mainImage:
      'https://www.lodhagroup.com/sites/default/files/projects/banner/1928764311_HG---Images-Resize-for-Website_SK_1903-X-800_6.jpg',
    galleryImages: [
      'https://www.lodhagroup.com/sites/default/files/projects/banner/1928764311_HG---Images-Resize-for-Website_SK_1903-X-800_6.jpg',
      'https://www.lodhagroup.com/sites/default/files/2024-11/LHG_website-image_390x347.jpg',
      'https://www.lodhagroup.com/sites/default/files/2024-11/USP-3-website-images_390x347_4_0.jpg',
      'https://www.lodhagroup.com/sites/default/files/2024-11/USP-4-1928764311_HG---Images-Resize-for-Website_SK_390x347_7_0.jpg',
      'https://www.lodhagroup.com/sites/default/files/projects/gallery/Image-A.jpg',
      'https://www.lodhagroup.com/sites/default/files/projects/gallery/LHG_New_Tower_374x374_lounge-2.webp',
      'https://www.lodhagroup.com/sites/default/files/projects/gallery/LHG_New_Tower_374x374_music_room-_3.webp',
    ],
    floorPlanImages: [
      'https://www.lodhagroup.com/sites/default/files/styles/webp/public/2026-11/Hanging_Gardens_3-BED_RIVERSIDE-Typical-refuge_floor_plan_2000x1111%20.webp?itok=9c00KQsy',
      'https://www.lodhagroup.com/sites/default/files/styles/webp/public/2026-11/Hanging_Gardens_4-BED_RIVERSIDE-_Typical-refuge_floor_plan_2000x1111.webp?itok=urYtEjl1',
      'https://www.lodhagroup.com/sites/default/files/styles/webp/public/2026-11/Hanging_Gardens_5-bed-refuge_floor_plan_2000x1111.webp?itok=o3yd7p40',
    ],
    area: 'Riverbank Township Corridor, Dombivli East',
    postalCode: '421204',
    propertyType: 'Luxury High-Rise Residences',
    status: 'Pending Review',
    configurations: [
      {
        id: 'cfg-domb01-1',
        configuration: '3 BHK Residence',
        carpetArea: 'Pending Verification (Not published on official project page)',
        startingPrice: 0,
        maxPrice: 0,
        unitAvailability: 'Pending Verification',
        priceNote: 'Price not published on official project page',
      },
      {
        id: 'cfg-domb01-2',
        configuration: '4 BHK Residence',
        carpetArea: 'Pending Verification (Not published on official project page)',
        startingPrice: 0,
        maxPrice: 0,
        unitAvailability: 'Pending Verification',
        priceNote: 'Price not published on official project page',
      },
      {
        id: 'cfg-domb01-3',
        configuration: '5 BHK Residence (Select Floor Plans)',
        carpetArea: 'Pending Verification (Not published on official project page)',
        startingPrice: 0,
        maxPrice: 0,
        unitAvailability: 'Pending Verification',
        priceNote: 'Price not published on official project page',
      },
    ],
    highlights: {
      bedrooms: '3, 4 & 5 BHK',
      bathrooms: '3 to 5 Bathrooms (Pending exact unit verification)',
      balconies: 'Grand private viewing decks with cascading tiered gardens',
      possessionDate: 'Pending Verification',
      loanEligibilityPercentage: 0,
      totalTowersAndFloors: 'Art Deco high-rise towers (Exact tower count & floor height: Pending Verification)',
      landParcel: '3-Acre Central Green Park & 10-Acre Riverside Park precinct (Exact project land parcel: Pending Verification)',
      floorInformation: 'Multi-storey Art Deco residential towers with sky decks',
      parkingAvailability: 'Covered resident parking (Exact allocation: Pending Verification)',
      constructionStatus: 'Under Construction (Verify current stage on MahaRERA)',
    },
    featuredAmenities: [
      '3-Acre Central Green Park',
      '10-Acre Riverside Park',
      'Private Clubhouse & Concierge',
      'Swimming Pool',
      '24x7 Security',
    ],
    allAmenities: [
      '3-Acre Central Green Park',
      '10-Acre Riverside Park',
      'Private Clubhouse & Concierge',
      'Swimming Pool',
      '24x7 Security',
      'Cascading Tiered Gardens',
      'Resident Lounge',
      'Music Room',
      'Fitness Centre',
      'Children Play Area',
    ],
    description:
      'Set along a tranquil green riverbank precinct in Dombivli East, these cascading garden-deck residences bring together Art Deco architectural expression, expansive private viewing decks, and curated hospitality-grade clubhouse living.\n\nResidents benefit from proximity to a 3-acre central green park, a 10-acre riverside park, landscaped terraced gardens, resident lounge spaces, and direct road access toward upcoming metro, bullet train, and freeway corridors. Schedule a verified consultation on BrokersAdda.in for updated RERA carpet areas, possession timelines, and cost sheets.',
    nearbyPlaces: [
      { id: 'np-d1-1', category: 'Schools', genericLabel: 'K-12 Universal & CBSE School Campus', distanceText: '4 mins' },
      { id: 'np-d1-2', category: 'Metro Stations', genericLabel: 'Upcoming Hedutane Metro Corridor Station', distanceText: '5 mins' },
      { id: 'np-d1-3', category: 'Railway Stations', genericLabel: 'Upcoming High-Speed Rail Station Corridor', distanceText: '10 mins' },
      { id: 'np-d1-4', category: 'Highways', genericLabel: 'Airoli–Mulund–Katai Freeway Corridor', distanceText: '25 mins to Airoli' },
      { id: 'np-d1-5', category: 'Hospitals', genericLabel: 'Multi-Specialty Regional Hospital', distanceText: '15–20 mins' },
      { id: 'np-d1-6', category: 'Highways', genericLabel: 'Navi Mumbai International Airport Corridor', distanceText: '40 mins' },
    ],
    realtorBadge: {
      city: 'Dombivli',
      yearsOfExperience: 11,
      reraVerified: true,
    },
    privateAdminData: {
      originalDeveloperName: 'Macrotech Developers Limited (Lodha Group)',
      originalProjectName: 'Lodha Hanging Gardens',
      propertyAddress:
        'Palava Phase 2 (Riverbank Precinct), Off Kalyan-Shil Road, Dombivli East, Thane, Maharashtra 421204 (Exact survey/plot address: Pending Verification)',
      mapCoordinates: '19.1678, 73.0812',
      latitude: 19.1678,
      longitude: 73.0812,
      postalCode: '421204',
      locality: 'Palava Riverbank, Dombivli East',
      assignedRealtorId: 'rel-101',
      assignedRealtorName: 'Rohan Deshmukh',
      brandAlertTriggered: false,
      reraNumbers: ['P51700077356'],
      reraVerificationStatus:
        'Extracted from official developer website and cross-checked with MahaRERA index (P51700077356); exact possession date and inventory pending manual MahaRERA portal certificate review.',
      sourceUrl: 'https://www.lodhagroup.com/projects/residential-property-in-dombivli/lodha-hanging-gardens',
      sourceType: 'Official Developer Website',
      officialContact: 'Pending Verification (Official website uses web enquiry form only)',
      missingFields: [
        'RERA Carpet Area per configuration',
        'Starting Price & Price Range',
        'Possession Date',
        'Exact Total Towers & Floors',
        'Exact Land Parcel Area',
        'Exact Plot/Survey Address',
        'Official Direct Phone/Email',
      ],
      adminNotes: 'Imported from official Lodha Group project page. Awaiting Super Admin verification prior to publishing.',
    },
  },

  // 2. Lodha Villa Royale Palava
  {
    id: 'lst-domb-02',
    slug: 'private-courtyard-luxury-villas-dombivli-east',
    title: 'Private Courtyard Luxury Villas on Landscaped Plots in Dombivli East',
    cityId: 'city-dombivli',
    cityName: 'Dombivli',
    stateName: 'Maharashtra',
    categoryId: 'cat-villas',
    categoryName: 'Villas',
    mainImage:
      'https://www.lodhagroup.com/sites/default/files/projects/banner/Lodha-Villa-Royale_Bunglow_1903X800.jpg',
    galleryImages: [
      'https://www.lodhagroup.com/sites/default/files/projects/banner/Lodha-Villa-Royale_Bunglow_1903X800.jpg',
      'https://www.lodhagroup.com/sites/default/files/2024-09/USP-1_390x347_0.jpg',
      'https://www.lodhagroup.com/sites/default/files/2024-09/USP-2_390x347_0.jpg',
      'https://www.lodhagroup.com/sites/default/files/2024-09/USP-3_390x347_1.jpg',
      'https://www.lodhagroup.com/sites/default/files/projects/gallery/Amenity1_Lodha-Villa-Royale.png',
      'https://www.lodhagroup.com/sites/default/files/projects/gallery/Amenity2_Lodha-Villa-Royale.png',
    ],
    floorPlanImages: [
      'https://www.lodhagroup.com/sites/default/files/styles/webp/public/2024-06/250-W-NORTH-GROUND-FLOOR-PLAN-Lodha-Villa-Royale.png.webp?itok=dnRuazrW',
      'https://www.lodhagroup.com/sites/default/files/styles/webp/public/2024-06/250-W-NORTH-FIRST-FLOOR-PLAN-Lodha-Villa-Royale.png.webp?itok=CQKz-Qsi',
      'https://www.lodhagroup.com/sites/default/files/styles/webp/public/2024-06/350-W_NORTH-LANDSCAPE-GROUND-FLOOR-PLAN_Lodha-Villa-Royale.png.webp?itok=_kxOTmZ0',
      'https://www.lodhagroup.com/sites/default/files/styles/webp/public/2024-06/350-W-NORTH-FIRST-FLOOR-PLAN_Lodha-Villa-Royale.png.webp?itok=loI2PPDx',
      'https://www.lodhagroup.com/sites/default/files/styles/webp/public/2024-06/450-B--villa-ground-floor-plan_Lodha-Villa-Royale.png.webp?itok=JaW4ZO1t',
    ],
    area: 'Khoni–Antarli Township Corridor, Dombivli East',
    postalCode: '421204',
    propertyType: 'Independent Gated Luxury Villas',
    status: 'Pending Review',
    configurations: [
      {
        id: 'cfg-domb02-1',
        configuration: 'Grand Villa (250 sq. yds. Plot)',
        carpetArea: '250 sq. yds. plot (Exact RERA carpet area in sq. ft.: Pending Verification)',
        startingPrice: 0,
        maxPrice: 0,
        unitAvailability: 'Pending Verification',
        priceNote: 'Price not published on official project page',
      },
      {
        id: 'cfg-domb02-2',
        configuration: 'Ultimate Villa (350 sq. yds. Plot)',
        carpetArea: '350 sq. yds. plot (Exact RERA carpet area in sq. ft.: Pending Verification)',
        startingPrice: 0,
        maxPrice: 0,
        unitAvailability: 'Pending Verification',
        priceNote: 'Price not published on official project page',
      },
      {
        id: 'cfg-domb02-3',
        configuration: 'Large Estate Villa (450 sq. yds. Plot Plan)',
        carpetArea: '450 sq. yds. plot (Exact RERA carpet area in sq. ft.: Pending Verification)',
        startingPrice: 0,
        maxPrice: 0,
        unitAvailability: 'Pending Verification',
        priceNote: 'Price not published on official project page',
      },
    ],
    highlights: {
      bedrooms: '4 & 5 Bedroom Independent Villas',
      bathrooms: '4+ Bathrooms (Pending exact unit verification)',
      balconies: 'Private garden lawns, sit-out verandas & upper terrace decks',
      possessionDate: 'Pending Verification',
      loanEligibilityPercentage: 0,
      totalTowersAndFloors: 'Low-density G+1 Independent Luxury Villas (Exact total villa count: Pending Verification)',
      landParcel: 'Integrated green township enclave (Exact villa precinct acreage: Pending Verification)',
      floorInformation: 'Ground + First Floor independent villa layouts',
      parkingAvailability: 'Dedicated private in-plot car parking',
      constructionStatus: 'Phased Development / Under Construction (Verify phase-wise status on MahaRERA)',
    },
    featuredAmenities: [
      'Exclusive Resident Clubhouse',
      'Swimming Pool',
      'Sauna & Wellness Suite',
      'Badminton & Indoor Sports',
      'Jogging Track & Landscaped Greens',
    ],
    allAmenities: [
      'Exclusive Resident Clubhouse',
      'Swimming Pool',
      'Sauna & Wellness Suite',
      'Badminton & Indoor Sports',
      'Jogging Track & Landscaped Greens',
      'Gymnasium',
      'Children Play Area',
      'Gated Perimeter Security',
    ],
    description:
      'Nestled amidst expansive open green landscapes off Kalyan-Shil Road in Dombivli East, this low-density gated villa enclave offers independent ground-plus-first-floor residences set on generous private plots with landscaped gardens and upper decks.\n\nThe community combines private villa serenity with access to a dedicated clubhouse, swimming pool, sauna, indoor games, and rapid connectivity to Kalyan-Shil Road, the upcoming Manpada Metro Station, and the Airoli-Katai Naka Freeway. Arrange a private consultation through BrokersAdda.in to review exact carpet statements and phase availability.',
    nearbyPlaces: [
      { id: 'np-d2-1', category: 'Highways', genericLabel: 'Kalyan-Shil Arterial Road Access', distanceText: '5 mins' },
      { id: 'np-d2-2', category: 'Metro Stations', genericLabel: 'Upcoming Manpada Metro Station', distanceText: '5 mins' },
      { id: 'np-d2-3', category: 'Highways', genericLabel: 'Airoli–Katai Naka Freeway Corridor', distanceText: '8 mins' },
      { id: 'np-d2-4', category: 'Schools', genericLabel: 'Township International & CBSE Schools', distanceText: '5–8 mins' },
      { id: 'np-d2-5', category: 'Highways', genericLabel: 'Navi Mumbai International Airport Corridor', distanceText: '35–40 mins' },
    ],
    realtorBadge: {
      city: 'Dombivli',
      yearsOfExperience: 11,
      reraVerified: true,
    },
    privateAdminData: {
      originalDeveloperName: 'Macrotech Developers Limited / Lodha Developers Limited',
      originalProjectName: 'Lodha Villa Royale Palava',
      propertyAddress: 'Palava, Khoni & Antarli Precinct, Off Kalyan-Shil Road, Dombivli East, Thane, Maharashtra 421204',
      mapCoordinates: '19.1636, 73.0894',
      latitude: 19.1636,
      longitude: 73.0894,
      postalCode: '421204',
      locality: 'Palava (Khoni–Antarli), Dombivli East',
      assignedRealtorId: 'rel-101',
      assignedRealtorName: 'Rohan Deshmukh',
      brandAlertTriggered: false,
      reraNumbers: ['P51700047245', 'P51700020155', 'P51700020159', 'P51700020124', 'P51700020253'],
      reraVerificationStatus:
        'Primary registration P51700047245 and associated phase registrations extracted from official developer website and cross-checked with MahaRERA index; phase-wise possession dates pending manual MahaRERA portal review.',
      sourceUrl: 'https://www.lodhagroup.com/projects/residential-property-in-dombivli/villa-royale-palava',
      sourceType: 'Official Developer Website',
      officialContact: 'Pending Verification (Official website uses web enquiry form only)',
      missingFields: [
        'Exact RERA Carpet Area (sq. ft.) per villa',
        'Starting Price & Price Range',
        'Possession Date',
        'Exact Villa Count & Enclave Land Parcel',
        'Official Direct Phone/Email',
      ],
      adminNotes: 'Imported from official Lodha Group Villa Royale Palava page. Awaiting Super Admin verification prior to publishing.',
    },
  },

  // 3. Unimax Life Dombivli
  {
    id: 'lst-domb-03',
    slug: 'contemporary-high-rise-lifestyle-residences-umborli-dombivli-east',
    title: 'Contemporary 1 & 2 BHK High-Rise Lifestyle Residences in Umborli, Dombivli East',
    cityId: 'city-dombivli',
    cityName: 'Dombivli',
    stateName: 'Maharashtra',
    categoryId: 'cat-apartments',
    categoryName: 'Apartments',
    mainImage: 'https://unimaxlife.com/assets/images/slider/01.jpg',
    galleryImages: [
      'https://unimaxlife.com/assets/images/slider/01.jpg',
      'https://unimaxlife.com/assets/images/slider/02.jpg',
      'https://unimaxlife.com/assets/images/slider/03.jpg',
      'https://unimaxlife.com/assets/images/slider/04.jpg',
      'https://unimaxlife.com/assets/images/01.jpg',
    ],
    floorPlanImages: [
      'https://unimaxlife.com/assets/images/plans/master-layout.jpg',
      'https://unimaxlife.com/assets/images/plans/01.jpg',
      'https://unimaxlife.com/assets/images/plans/02.jpg',
      'https://unimaxlife.com/assets/images/plans/03.jpg',
      'https://unimaxlife.com/assets/images/plans/04.jpg',
    ],
    area: 'Mauje Umborli, Dombivli East',
    postalCode: '421201',
    propertyType: 'High-Rise Residential Apartments',
    status: 'Pending Review',
    configurations: [
      {
        id: 'cfg-domb03-1',
        configuration: '1 BHK Residence',
        carpetArea: '496 sq. ft. (per project website; verify exact RERA breakup)',
        startingPrice: 0,
        maxPrice: 0,
        unitAvailability: 'Pending Verification',
        priceNote: 'Price not published on project website',
      },
      {
        id: 'cfg-domb03-2',
        configuration: '2 BHK Residence',
        carpetArea: '592 sq. ft. (per project website; verify exact RERA breakup)',
        startingPrice: 0,
        maxPrice: 0,
        unitAvailability: 'Pending Verification',
        priceNote: 'Price not published on project website',
      },
    ],
    highlights: {
      bedrooms: '1 & 2 BHK',
      bathrooms: '1 to 2 Bathrooms',
      balconies: 'Scenic city & open-space decks',
      possessionDate: 'Pending Verification',
      loanEligibilityPercentage: 0,
      totalTowersAndFloors: '4 Towers of G+28, G+27 & G+19 Storeys',
      landParcel: 'Pending Verification (Includes 15,500 sq. ft. dedicated amenity zone & 17,500 sq. ft. 4-level clubhouse)',
      floorInformation: 'Four multi-storey residential towers up to 28 floors',
      parkingAvailability: 'Structured resident parking (Exact allocation: Pending Verification)',
      constructionStatus: 'Under Construction (Verify stage on MahaRERA)',
    },
    featuredAmenities: [
      '17,500 sq.ft. 4-Level Clubhouse',
      'Infinity Pool & Kids Pool',
      'Floodlit Box Cricket',
      '15,500 sq.ft. Amenity Zone',
      '50+ Lifestyle Amenities',
    ],
    allAmenities: [
      '17,500 sq.ft. 4-Level Clubhouse',
      'Infinity Pool & Kids Pool',
      'Floodlit Box Cricket',
      '15,500 sq.ft. Amenity Zone',
      '50+ Lifestyle Amenities',
      'Oxygen-Rich Landscaped Zones',
      'Gymnasium',
      'Indoor Games',
      '24x7 Security',
    ],
    description:
      'Located in the fast-developing Mauje Umborli residential pocket of Dombivli East near the upcoming Metro Line 12 and Airoli-Katai Freeway corridor, this four-tower residential community spans G+19 to G+28 storey elevations with thoughtfully planned 1 & 2 BHK apartments.\n\nCommunity highlights include a 17,500 sq. ft. four-level clubhouse, an infinity pool with kids pool, floodlit box cricket, and a 15,500 sq. ft. lifestyle amenity zone. Connect through BrokersAdda.in to obtain verified pricing, payment plans, and possession schedules.',
    nearbyPlaces: [
      { id: 'np-d3-1', category: 'Markets', genericLabel: 'Dombivli East Neighborhood Market', distanceText: '5 mins' },
      { id: 'np-d3-2', category: 'Restaurants', genericLabel: 'Fine Dining & Family Restaurants', distanceText: '10 mins' },
      { id: 'np-d3-3', category: 'Shopping Malls', genericLabel: 'Regional Shopping Mall Hub', distanceText: '15 mins' },
      { id: 'np-d3-4', category: 'Metro Stations', genericLabel: 'Upcoming Metro Line 12 Corridor', distanceText: 'Short drive' },
      { id: 'np-d3-5', category: 'Highways', genericLabel: 'Airoli–Katai Freeway Access', distanceText: 'Short drive' },
    ],
    realtorBadge: {
      city: 'Dombivli',
      yearsOfExperience: 11,
      reraVerified: true,
    },
    privateAdminData: {
      originalDeveloperName: 'Growmore Lifespaces LLP (Unimax World)',
      originalProjectName: 'Unimax Life Dombivli',
      propertyAddress: 'Plot A, Survey No. 16, H. No. 1(PT), Mauje Umborli, Dombivli East, District – Thane, Maharashtra',
      mapCoordinates: '19.1932, 73.1128',
      latitude: 19.1932,
      longitude: 73.1128,
      postalCode: '421201',
      locality: 'Mauje Umborli, Dombivli East',
      assignedRealtorId: 'rel-101',
      assignedRealtorName: 'Rohan Deshmukh',
      brandAlertTriggered: false,
      reraNumbers: ['PR1330002502340'],
      reraVerificationStatus:
        'Extracted from project website (PR1330002502340); live MahaRERA portal certificate & possession date pending manual verification.',
      sourceUrl: 'https://unimaxlife.com/',
      sourceType: 'Project Website',
      officialContact: 'Email: marketing@unimaxworld.com | Phone: 022 4890 5901',
      missingFields: [
        'Starting Price & Price Range',
        'Possession Date',
        'Exact Total Land Parcel Area',
        'Unit Availability / Live Inventory',
      ],
      adminNotes: 'Imported from official project website unimaxlife.com. Awaiting Super Admin verification prior to publishing.',
    },
  },

  // 4. Balaji Dombivli Hotspot (Secondary Channel-Partner Reference)
  {
    id: 'lst-domb-04',
    slug: 'high-rise-balcony-residences-jodi-options-umbharli-dombivli-east',
    title: 'High-Rise 1 & 2 BHK Balcony Residences with Jodi Options in Umbharli Gaon, Dombivli East',
    cityId: 'city-dombivli',
    cityName: 'Dombivli',
    stateName: 'Maharashtra',
    categoryId: 'cat-apartments',
    categoryName: 'Apartments',
    mainImage:
      'https://balajidombivli.in/public/admin/images/Balaji-Dombivli-Hotspot-Elevation-18032026151641.jpg',
    galleryImages: [
      'https://balajidombivli.in/public/admin/images/Balaji-Dombivli-Hotspot-Elevation-18032026151641.jpg',
      'https://balajidombivli.in/public/admin/images/Balaji-Dombivli-Hotspot-Elevation-Township-view-18032026151658.jpg',
      'https://balajidombivli.in/public/admin/images/Balaji-Dombivli-Hotspot-Clubhouse-18032026151623.jpg',
      'https://balajidombivli.in/public/admin/images/Balaji-Dombivli-Hotspot-Yoga-Meditation-zone-18032026151715.jpg',
      'https://balajidombivli.in/public/admin/images/Balaji-Dombivli-Hotspot-AC-Gymnasium-18032026152556.jpg',
    ],
    floorPlanImages: [
      'https://balajidombivli.in/public/admin/images/Balaji-Dombivli-Hotspot-1BHK-345sqft-unit-plan_1773846845.jpg',
      'https://balajidombivli.in/public/admin/images/Balaji-Dombivli-Hotspot-1BHK-395sqft-unit-plan_1773846916.jpg',
      'https://balajidombivli.in/public/admin/images/Balaji-Dombivli-Hotspot-2BHK-480sqft-unit-plan_1773846928.jpg',
      'https://balajidombivli.in/public/admin/images/Balaji-Dombivli-Hotspot-2BHK-511sqft-unit-plan_1773846941.jpg',
    ],
    area: 'Umbharli Gaon, Dombivli East',
    postalCode: '421201',
    propertyType: 'High-Rise Residential Apartments',
    status: 'Pending Review',
    configurations: [
      {
        id: 'cfg-domb04-1',
        configuration: '1 BHK (Compact)',
        carpetArea: '345 sq. ft. (per secondary reference; verify RERA carpet)',
        startingPrice: 32.8,
        maxPrice: 0,
        unitAvailability: 'Pending Verification',
        priceNote: 'Indicative secondary source — Pending Official Developer Verification',
      },
      {
        id: 'cfg-domb04-2',
        configuration: '1 BHK (Spacious)',
        carpetArea: '395 sq. ft. (per secondary reference; verify RERA carpet)',
        startingPrice: 0,
        maxPrice: 0,
        unitAvailability: 'Pending Verification',
        priceNote: 'Pending Official Developer Verification',
      },
      {
        id: 'cfg-domb04-3',
        configuration: '2 BHK (Compact)',
        carpetArea: '480 sq. ft. (per secondary reference; verify RERA carpet)',
        startingPrice: 0,
        maxPrice: 0,
        unitAvailability: 'Pending Verification',
        priceNote: 'Pending Official Developer Verification',
      },
      {
        id: 'cfg-domb04-4',
        configuration: '2 BHK (Spacious / Jodi Option)',
        carpetArea: '511 sq. ft. (per secondary reference; verify RERA carpet)',
        startingPrice: 0,
        maxPrice: 0,
        unitAvailability: 'Pending Verification',
        priceNote: 'Pending Official Developer Verification',
      },
    ],
    highlights: {
      bedrooms: '1 & 2 BHK (Jodi Apartment Options Available)',
      bathrooms: '1 to 2 Bathrooms',
      balconies: 'Balcony homes across configurations',
      possessionDate: 'Pending Verification',
      loanEligibilityPercentage: 0,
      totalTowersAndFloors: '2 Towers of G+24/27 Storeys (per secondary reference; verify on MahaRERA)',
      landParcel: 'Pending Verification',
      floorInformation: 'Two high-rise residential towers (G+24 / G+27 Storeys)',
      parkingAvailability: 'Pending Verification',
      constructionStatus: 'Under Construction (per secondary reference)',
    },
    featuredAmenities: [
      '8,000 sq.ft. Separate Clubhouse',
      'Swimming Pool',
      'AC Gymnasium',
      'Yoga & Meditation Zone',
      'Banquet Hall & Kids Play Area',
    ],
    allAmenities: [
      '8,000 sq.ft. Separate Clubhouse',
      'Swimming Pool',
      'AC Gymnasium',
      'Yoga & Meditation Zone',
      'Banquet Hall & Kids Play Area',
      'Indoor Games',
    ],
    description:
      'Situated in the emerging Umbharli Gaon residential belt of Dombivli East, this twin-tower residential project offers 1 & 2 BHK balcony apartments along with flexible Jodi residence options.\n\nPlanned amenities include a separate 8,000 sq. ft. clubhouse, swimming pool, air-conditioned gymnasium, yoga and meditation zone, banquet hall, indoor games, and children play areas. Note: Initial specifications are sourced from an independent secondary reference and remain subject to official developer and MahaRERA verification before publication.',
    nearbyPlaces: [
      { id: 'np-d4-1', category: 'Markets', genericLabel: 'Dombivli East Daily Essentials Market', distanceText: '5–10 mins' },
      { id: 'np-d4-2', category: 'Schools', genericLabel: 'Neighborhood Schools & Colleges', distanceText: '5–10 mins' },
      { id: 'np-d4-3', category: 'Railway Stations', genericLabel: 'Dombivli Suburban Rail Station', distanceText: '12–15 mins' },
      { id: 'np-d4-4', category: 'Highways', genericLabel: 'Kalyan-Shil & Katai Road Corridor', distanceText: '10 mins' },
      { id: 'np-d4-5', category: 'Hospitals', genericLabel: 'Multi-Specialty Healthcare Centres', distanceText: '10–12 mins' },
    ],
    realtorBadge: {
      city: 'Dombivli',
      yearsOfExperience: 11,
      reraVerified: true,
    },
    privateAdminData: {
      originalDeveloperName: 'Balaji Estate / Dhanveer Enterprises (Verify exact promoter entity on MahaRERA)',
      originalProjectName: 'Balaji Dombivli Hotspot',
      propertyAddress:
        'Umbharli Gaon, Dombivli East, Thane, Maharashtra (Exact survey/plot address: Pending Official Developer Verification)',
      mapCoordinates: '19.1945, 73.1112',
      latitude: 19.1945,
      longitude: 73.1112,
      postalCode: '421201',
      locality: 'Umbharli Gaon, Dombivli East',
      assignedRealtorId: 'rel-101',
      assignedRealtorName: 'Rohan Deshmukh',
      brandAlertTriggered: false,
      reraNumbers: ['P51700055656'],
      reraVerificationStatus:
        'Extracted from independent channel-partner reference (P51700055656; agent RERA A51700026634 excluded). Official developer website unavailable — manual MahaRERA portal & developer verification required.',
      sourceUrl: 'https://balajidombivli.in/',
      sourceType: 'Secondary Channel Partner Reference',
      officialContact: 'Channel Partner Contact (Non-Official): +91-9930502720 — Verify official developer contact',
      missingFields: [
        'Official Developer Website & Contact',
        'Verified Current Pricing across all configurations',
        'Possession Date',
        'Total Land Parcel Area',
        'Exact Plot/Survey Address',
        'Parking Allocation',
        'Official MahaRERA Certificate Cross-Check',
      ],
      adminNotes:
        'SECONDARY REFERENCE WARNING: balajidombivli.in is an independent channel-partner managed website, NOT an official developer site. Verify all details directly with developer & MahaRERA before publishing.',
    },
  },

  // 5. Rustomjee Urban Woods Dombivli East
  {
    id: 'lst-domb-05',
    slug: 'eight-acre-gated-community-deck-residences-dombivli-east',
    title: '8-Acre Gated Community 1, 2 & 3 BHK Deck Residences in Dombivli East',
    cityId: 'city-dombivli',
    cityName: 'Dombivli',
    stateName: 'Maharashtra',
    categoryId: 'cat-apartments',
    categoryName: 'Apartments',
    mainImage:
      'https://www.rustomjee.com/publicupload/desktop_banner_90ce16075b_0568c45273.webp',
    galleryImages: [
      'https://www.rustomjee.com/publicupload/desktop_banner_90ce16075b_0568c45273.webp',
      'https://www.rustomjee.com/publicupload/00_1280x735_302a5b72dc.webp',
      'https://www.rustomjee.com/publicupload/00_1280x735_f2a3cf78cb.webp',
      'https://www.rustomjee.com/publicupload/00_1280x735_ffd779f7f6.webp',
      'https://www.rustomjee.com/publicupload/1771244136896-kbtay5mpby.webp',
    ],
    floorPlanImages: [],
    area: 'Off Kalyan-Shil & Pipeline Road, Dombivli East',
    postalCode: '421201',
    propertyType: 'Gated Community Apartments',
    status: 'Pending Review',
    configurations: [
      {
        id: 'cfg-domb05-1',
        configuration: '1 BHK Residence',
        carpetArea: '495 – 516 sq. ft. (per official developer website)',
        startingPrice: 59.99,
        maxPrice: 0,
        unitAvailability: 'Pending Verification',
        priceNote: 'Starting ₹59.99 L all-inclusive per official page (verify latest pricing)',
      },
      {
        id: 'cfg-domb05-2',
        configuration: '2 BHK Residence',
        carpetArea: '589 – 692 sq. ft. (per official developer website)',
        startingPrice: 0,
        maxPrice: 0,
        unitAvailability: 'Pending Verification',
        priceNote: 'Price pending verification',
      },
      {
        id: 'cfg-domb05-3',
        configuration: '3 BHK Residence',
        carpetArea: '884 – 971 sq. ft. (per official developer website)',
        startingPrice: 0,
        maxPrice: 0,
        unitAvailability: 'Pending Verification',
        priceNote: 'Price pending verification',
      },
    ],
    highlights: {
      bedrooms: '1, 2 & 3 BHK',
      bathrooms: '1 to 3 Bathrooms',
      balconies: 'Sun-lit private decks in every home',
      possessionDate: 'Pending Verification',
      loanEligibilityPercentage: 0,
      totalTowersAndFloors: '4 Registered Residential Wings (Exact floor count: Pending Verification)',
      landParcel: '8-Acre Gated Community',
      floorInformation: 'Four residential wings with elevated recreational decks',
      parkingAvailability: 'Dedicated community parking (Exact allocation: Pending Verification)',
      constructionStatus: 'Under Construction (Verify wing-wise status on MahaRERA)',
    },
    featuredAmenities: [
      'Sprawling Clubhouse',
      'Swimming Pool & Fitness Centre',
      'Mini Theatre & Banquet Hall',
      'Landscaped Gardens & Jogging Track',
      'Creche & Children Play Area',
    ],
    allAmenities: [
      'Sprawling Clubhouse',
      'Swimming Pool & Fitness Centre',
      'Mini Theatre & Banquet Hall',
      'Landscaped Gardens & Jogging Track',
      'Creche & Children Play Area',
      'Indoor Games Lounge',
      '20+ Lifestyle Amenities',
      '24x7 Gated Security',
    ],
    description:
      'Spanning an 8-acre gated residential enclave in Dombivli East, this thoughtfully master-planned community features 1, 2, and 3 BHK homes designed with sun-lit decks in every residence across four distinct residential wings.\n\nOver 20 lifestyle amenities—including a sprawling clubhouse, swimming pool, fitness centre, mini theatre, creche, banquet hall, indoor games lounge, and landscaped jogging tracks—create a balanced neighborhood environment. Floor plans and wing-wise possession schedules are available on request during a verified BrokersAdda.in site visit.',
    nearbyPlaces: [
      { id: 'np-d5-1', category: 'Highways', genericLabel: 'Kalyan-Shil & Pipeline Road Corridor', distanceText: '5–8 mins' },
      { id: 'np-d5-2', category: 'Railway Stations', genericLabel: 'Dombivli Suburban Rail Junction', distanceText: '12–15 mins' },
      { id: 'np-d5-3', category: 'Metro Stations', genericLabel: 'Upcoming Metro Line 12 Corridor', distanceText: '5–10 mins' },
      { id: 'np-d5-4', category: 'Schools', genericLabel: 'Reputed CBSE & ICSE Schools', distanceText: '5–10 mins' },
      { id: 'np-d5-5', category: 'Hospitals', genericLabel: 'Multi-Specialty Hospitals & Clinics', distanceText: '8–12 mins' },
    ],
    realtorBadge: {
      city: 'Dombivli',
      yearsOfExperience: 11,
      reraVerified: true,
    },
    privateAdminData: {
      originalDeveloperName: 'Rustomjee Group (Keyblue Realtors Private Limited)',
      originalProjectName: 'Rustomjee Urban Woods Dombivli East',
      propertyAddress:
        'Dombivli East, Off Kalyan-Shil Road & Pipeline Road, Thane, Maharashtra (Exact survey/plot number: Pending Verification)',
      mapCoordinates: '19.2085, 73.1032',
      latitude: 19.2085,
      longitude: 73.1032,
      postalCode: '421201',
      locality: 'Dombivli East',
      assignedRealtorId: 'rel-101',
      assignedRealtorName: 'Rohan Deshmukh',
      brandAlertTriggered: false,
      reraNumbers: [
        'Palm - P51700079096',
        'Oak - P51700079484',
        'Maple - P51700079209',
        'Walnut - P51700079483',
      ],
      reraVerificationStatus:
        'All 4 wing MahaRERA registrations extracted from official Rustomjee project page and cross-checked with MahaRERA index; possession timelines pending manual MahaRERA portal review.',
      sourceUrl: 'https://www.rustomjee.com/mumbai/new-projects-in-dombivli/',
      sourceType: 'Official Developer Website',
      officialContact: 'Pending Verification (Official website uses web enquiry form; detail page: https://www.rustomjee.com/projects/residential/rustomjee-urban-woods/)',
      missingFields: [
        '2 BHK & 3 BHK Pricing',
        'Possession Date',
        'Exact Floor Count per Wing',
        'Floor Plan Images (Not published publicly on official page)',
        'Exact Plot/Survey Street Address',
        'Official Direct Phone/Email',
      ],
      adminNotes:
        'Imported from official Rustomjee Dombivli reference (https://www.rustomjee.com/mumbai/new-projects-in-dombivli/ and linked project page https://www.rustomjee.com/projects/residential/rustomjee-urban-woods/). Floor plans not publicly published on site.',
    },
  },

  // 6. Paradise Sai World Dreams
  {
    id: 'lst-domb-06',
    slug: 'thirty-five-storey-sky-tower-themed-community-dombivli-east',
    title: '35-Storey Sky-Tower 1, 2, 2.5 & 3 BHK Themed Community Residences in Dombivli East',
    cityId: 'city-dombivli',
    cityName: 'Dombivli',
    stateName: 'Maharashtra',
    categoryId: 'cat-apartments',
    categoryName: 'Apartments',
    mainImage: 'https://www.paradisegroup.co.in/assets/img/slider/sai-world-dreams-01.webp',
    galleryImages: [
      'https://www.paradisegroup.co.in/assets/img/slider/sai-world-dreams-01.webp',
      'https://www.paradisegroup.co.in/assets/img/slider/sai-world-dreams-02.webp',
      'https://www.paradisegroup.co.in/assets/img/slider/sai-world-dreams-03.webp',
      'https://www.paradisegroup.co.in/assets/img/Sai-World-Dreams/Overview/01.jpg',
      'https://www.paradisegroup.co.in/assets/img/Sai-World-Dreams/Overview/02.jpg',
      'https://www.paradisegroup.co.in/assets/img/Sai-World-Dreams/Amenities/01/3_LEISURE-POOL-AND-LAP-POOL-WITH-SUNKEN-POOL-BAR.jpg',
    ],
    floorPlanImages: [
      'https://www.paradisegroup.co.in/assets/img/Sai-World-Dreams/Plans/Popup/01-MASTER-PLAN.jpg',
      'https://www.paradisegroup.co.in/assets/img/Sai-World-Dreams/Plans/Popup/02-MASTER-LAYOUT.jpg',
      'https://www.paradisegroup.co.in/assets/img/Sai-World-Dreams/Plans/Popup/05_TOWER-1-CASTLE_2-BHK-UNIT-PLAN.jpg',
      'https://www.paradisegroup.co.in/assets/img/Sai-World-Dreams/Plans/Popup/06_TOWER-1-CASTLE_3-BHK-UNIT-PLAN.jpg',
    ],
    area: 'Kalyan-Shil Road, Dombivli East',
    postalCode: '421204',
    propertyType: 'Mixed-Use Sky-Tower Township Apartments',
    status: 'Pending Review',
    configurations: [
      {
        id: 'cfg-domb06-1',
        configuration: '1 BHK Residence',
        carpetArea: 'Pending Verification (Not published on official project page)',
        startingPrice: 0,
        maxPrice: 0,
        unitAvailability: 'Pending Verification',
        priceNote: 'Price not published on official project page',
      },
      {
        id: 'cfg-domb06-2',
        configuration: '2 BHK Residence',
        carpetArea: 'Pending Verification (Not published on official project page)',
        startingPrice: 0,
        maxPrice: 0,
        unitAvailability: 'Pending Verification',
        priceNote: 'Price not published on official project page',
      },
      {
        id: 'cfg-domb06-3',
        configuration: '2.5 BHK Residence',
        carpetArea: 'Pending Verification (Not published on official project page)',
        startingPrice: 0,
        maxPrice: 0,
        unitAvailability: 'Pending Verification',
        priceNote: 'Price not published on official project page',
      },
      {
        id: 'cfg-domb06-4',
        configuration: '3 BHK Residence',
        carpetArea: 'Pending Verification (Not published on official project page)',
        startingPrice: 0,
        maxPrice: 0,
        unitAvailability: 'Pending Verification',
        priceNote: 'Price not published on official project page',
      },
    ],
    highlights: {
      bedrooms: '1, 2, 2.5 & 3 BHK',
      bathrooms: '1 to 3 Bathrooms',
      balconies: 'Elevated sky-tower viewing balconies',
      possessionDate: 'Pending Verification',
      loanEligibilityPercentage: 0,
      totalTowersAndFloors: '8 G+35 Storey Residential Towers (+ G+33 Business Complex & G+3 High-Street Retail Plaza)',
      landParcel: '6 Acres Themed Landscaping (Total mixed-use township land parcel: Pending Verification)',
      floorInformation: 'Eight G+35 storey residential towers',
      parkingAvailability: 'Multi-level covered parking (Exact allocation: Pending Verification)',
      constructionStatus: 'Under Construction — Work in Full Swing (per official website; verify phase-wise status on MahaRERA)',
    },
    featuredAmenities: [
      'Leisure & Lap Pool with Sunken Pool Bar',
      '6-Acre Themed Landscaping',
      'Lavish Club Life & Open-Air Gym',
      'Floodlit Futsal & Lawn Tennis Courts',
      'High-Street Retail Plaza',
    ],
    allAmenities: [
      'Leisure & Lap Pool with Sunken Pool Bar',
      '6-Acre Themed Landscaping',
      'Lavish Club Life & Open-Air Gym',
      'Floodlit Futsal & Lawn Tennis Courts',
      'High-Street Retail Plaza',
      'Kids Play Area with Rubber Flooring',
      'Business Complex',
      '24x7 Multi-Tier Security',
    ],
    description:
      'Positioned directly on Kalyan-Shil Road in Dombivli East, this integrated mixed-use community features eight G+35 storey residential towers alongside a G+33 storey business complex and G+3 high-street retail plaza framed by 6 acres of themed landscaping.\n\nOffering 1, 2, 2.5, and 3 BHK layouts, the development delivers leisure and lap pools with a sunken pool bar, floodlit futsal and lawn tennis courts, an open-air gymnasium, and seamless connectivity to upcoming metro, freeway, bullet train, and airport corridors. Request a private BrokersAdda.in site consultation for phase-wise carpet areas, cost sheets, and possession dates.',
    nearbyPlaces: [
      { id: 'np-d6-1', category: 'Highways', genericLabel: 'Kalyan-Shil Arterial Road', distanceText: '0 min' },
      { id: 'np-d6-2', category: 'Metro Stations', genericLabel: 'Upcoming Kalyan–Taloja Metro Corridor', distanceText: '2 mins' },
      { id: 'np-d6-3', category: 'Highways', genericLabel: 'Airoli–Katai Naka Freeway Access', distanceText: '3 mins' },
      { id: 'np-d6-4', category: 'Schools', genericLabel: 'High Schools & Junior Colleges', distanceText: '5–6 mins' },
      { id: 'np-d6-5', category: 'Railway Stations', genericLabel: 'Upcoming Bullet Train Station Corridor', distanceText: '7 mins' },
      { id: 'np-d6-6', category: 'Railway Stations', genericLabel: 'Dombivli Suburban Railway Station', distanceText: '12 mins' },
      { id: 'np-d6-7', category: 'Highways', genericLabel: 'Navi Mumbai International Airport & Samruddhi Highway', distanceText: '30 mins' },
    ],
    realtorBadge: {
      city: 'Dombivli',
      yearsOfExperience: 11,
      reraVerified: true,
    },
    privateAdminData: {
      originalDeveloperName: 'Paradise Group (Paradise Infra-Con Private Limited)',
      originalProjectName: 'Paradise Sai World Dreams',
      propertyAddress: 'Kalyan-Shil Road, Dombivli East, Thane, Maharashtra (Exact survey/plot number: Pending Verification)',
      mapCoordinates: '19.1816, 73.0954',
      latitude: 19.1816,
      longitude: 73.0954,
      postalCode: '421204',
      locality: 'Kalyan-Shil Road, Dombivli East',
      assignedRealtorId: 'rel-101',
      assignedRealtorName: 'Rohan Deshmukh',
      brandAlertTriggered: false,
      reraNumbers: [
        'Phase I - P51700035191',
        'Phase II - P51700052710',
        'Phase III - P51700080658',
        'Commercial - P51700080118',
      ],
      reraVerificationStatus:
        'All 4 phase/commercial MahaRERA registrations extracted from official developer website and cross-checked with MahaRERA index; phase-wise possession dates pending manual MahaRERA portal review.',
      sourceUrl: 'https://www.paradisegroup.co.in/sai-world-dreams.php',
      sourceType: 'Official Developer Website',
      officialContact: 'Phone: +91 98330 90000 | Email: sales@paradisegroup.co.in',
      missingFields: [
        'RERA Carpet Area per configuration',
        'Starting Price & Price Range',
        'Phase-wise Possession Dates',
        'Total Township Land Parcel Area',
        'Exact Survey/Plot Street Address',
      ],
      adminNotes: 'Imported from official Paradise Group Sai World Dreams page. Awaiting Super Admin verification prior to publishing.',
    },
  },
];

export function ensureDombivliProjectsImported(state: DatabaseState): {
  changed: boolean;
  addedCity: boolean;
  insertedIds: string[];
  skippedDuplicates: string[];
} {
  if (!state.migrations) {
    state.migrations = {};
  }
  const suppressedSet = new Set(state.migrations.suppressedListingIds || []);

  // Once the initial one-time import has completed, never re-import or resurrect deleted/modified records
  if (state.migrations.dombivliImported) {
    return { changed: false, addedCity: false, insertedIds: [], skippedDuplicates: [] };
  }

  let changed = false;
  let addedCity = false;

  const hasDombivli = state.cities.some(
    (c) => c.id === DOMBIVLI_CITY_RECORD.id || c.slug.toLowerCase() === 'dombivli' || c.name.toLowerCase() === 'dombivli'
  );
  if (!hasDombivli) {
    state.cities.push({ ...DOMBIVLI_CITY_RECORD });
    addedCity = true;
    changed = true;
  }

  const dombivliCity = state.cities.find(
    (c) => c.id === DOMBIVLI_CITY_RECORD.id || c.slug.toLowerCase() === 'dombivli' || c.name.toLowerCase() === 'dombivli'
  );
  const resolvedCityId = dombivliCity?.id || DOMBIVLI_CITY_RECORD.id;

  const insertedIds: string[] = [];
  const skippedDuplicates: string[] = [];

  for (const project of IMPORTED_DOMBIVLI_PROJECTS) {
    if (suppressedSet.has(project.id)) {
      skippedDuplicates.push(project.privateAdminData.originalProjectName);
      continue;
    }

    const normalizedSource = (project.privateAdminData.sourceUrl || '').trim().toLowerCase().replace(/\/+$/, '');
    const normalizedOrigName = (project.privateAdminData.originalProjectName || '').trim().toLowerCase();

    const duplicate = state.listings.find((existing) => {
      if (existing.id === project.id) return true;
      const exSource = (existing.privateAdminData?.sourceUrl || '').trim().toLowerCase().replace(/\/+$/, '');
      if (normalizedSource && exSource && exSource === normalizedSource) return true;
      const exOrigName = (existing.privateAdminData?.originalProjectName || '').trim().toLowerCase();
      if (normalizedOrigName && exOrigName && exOrigName === normalizedOrigName) return true;
      return false;
    });

    if (duplicate) {
      skippedDuplicates.push(project.privateAdminData.originalProjectName);
      continue;
    }

    state.listings.push({
      ...project,
      isDemo: false,
      cityId: resolvedCityId,
    });
    insertedIds.push(project.id);
    changed = true;
  }

  state.migrations.dombivliImported = true;
  changed = true;

  return { changed, addedCity, insertedIds, skippedDuplicates };
}
