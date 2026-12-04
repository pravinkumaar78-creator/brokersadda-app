import type { CityItem, SubLocationItem } from '../types/domain.ts';
import type { DatabaseState } from './seedData.ts';

export function slugifyLocation(value: string): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

interface SeedCitySpec {
  id: string;
  stateId: string;
  name: string;
  openForRealtorRegistration: boolean;
  openForListingSubmission: boolean;
  priority: number;
}

interface SeedSubLocationSpec {
  cityName: string;
  stateId: string;
  localities: { name: string; pinCode?: string }[];
}

const REQUIRED_MAHARASHTRA_CITIES: SeedCitySpec[] = [
  {
    id: 'city-dombivli',
    stateId: 'st-mh',
    name: 'Dombivli',
    openForRealtorRegistration: true,
    openForListingSubmission: true,
    priority: 2,
  },
  {
    id: 'city-kalyan',
    stateId: 'st-mh',
    name: 'Kalyan',
    openForRealtorRegistration: true,
    openForListingSubmission: true,
    priority: 3,
  },
  {
    id: 'city-thane',
    stateId: 'st-mh',
    name: 'Thane',
    openForRealtorRegistration: true,
    openForListingSubmission: true,
    priority: 4,
  },
];

const INITIAL_SUB_LOCATIONS: SeedSubLocationSpec[] = [
  {
    stateId: 'st-mh',
    cityName: 'Dombivli',
    localities: [
      { name: 'Manpada', pinCode: '421204' },
      { name: 'Palava', pinCode: '421204' },
      { name: 'Sonarpada', pinCode: '421203' },
      { name: 'MIDC', pinCode: '421203' },
      { name: 'Deslepada', pinCode: '421201' },
      { name: 'Ayre', pinCode: '421201' },
      { name: 'Sagaon', pinCode: '421204' },
      { name: 'Thakurli', pinCode: '421201' },
      { name: 'Kopar', pinCode: '421202' },
      { name: 'Phadke Road', pinCode: '421201' },
    ],
  },
  {
    stateId: 'st-mh',
    cityName: 'Kalyan',
    localities: [
      { name: 'Khadakpada', pinCode: '421301' },
      { name: 'Adharwadi', pinCode: '421301' },
      { name: 'Godrej Hill', pinCode: '421301' },
      { name: 'Wayle Nagar', pinCode: '421301' },
      { name: 'Murbad Road', pinCode: '421301' },
      { name: 'Kalyan West', pinCode: '421301' },
      { name: 'Kalyan East', pinCode: '421306' },
    ],
  },
  {
    stateId: 'st-mh',
    cityName: 'Thane',
    localities: [
      { name: 'Majiwada', pinCode: '400601' },
      { name: 'Kolshet', pinCode: '400607' },
      { name: 'Ghodbunder Road', pinCode: '400615' },
      { name: 'Manpada', pinCode: '400607' },
      { name: 'Kasarvadavali', pinCode: '400615' },
    ],
  },
  {
    stateId: 'st-mh',
    cityName: 'Pune',
    localities: [
      { name: 'Balewadi', pinCode: '411045' },
      { name: 'Baner', pinCode: '411045' },
      { name: 'Wakad', pinCode: '411057' },
      { name: 'Koregaon Park', pinCode: '411001' },
      { name: 'Hinjawadi', pinCode: '411057' },
      { name: 'Kharadi', pinCode: '411014' },
    ],
  },
  {
    stateId: 'st-mh',
    cityName: 'Mumbai',
    localities: [
      { name: 'Lower Parel', pinCode: '400013' },
      { name: 'Worli', pinCode: '400018' },
      { name: 'Bandra West', pinCode: '400050' },
      { name: 'Powai', pinCode: '400076' },
      { name: 'Andheri West', pinCode: '400053' },
    ],
  },
  {
    stateId: 'st-ka',
    cityName: 'Bengaluru',
    localities: [
      { name: 'Whitefield', pinCode: '560066' },
      { name: 'Varthur', pinCode: '560087' },
      { name: 'Indiranagar', pinCode: '560038' },
      { name: 'Sarjapur Road', pinCode: '560035' },
      { name: 'Hebbal', pinCode: '560024' },
    ],
  },
  {
    stateId: 'st-ts',
    cityName: 'Hyderabad',
    localities: [
      { name: 'HITEC City', pinCode: '500081' },
      { name: 'Gachibowli', pinCode: '500032' },
      { name: 'Jubilee Hills', pinCode: '500033' },
      { name: 'Kokapet', pinCode: '500075' },
    ],
  },
  {
    stateId: 'st-gj',
    cityName: 'Ahmedabad',
    localities: [
      { name: 'SG Highway', pinCode: '380054' },
      { name: 'Bopal', pinCode: '380058' },
      { name: 'Prahlad Nagar', pinCode: '380015' },
    ],
  },
];

export function buildSubLocationSeo(name: string, cityName: string, stateName: string) {
  return {
    seoTitle: `Verified Properties in ${name}, ${cityName} | BrokersAdda.in`,
    seoDescription: `Explore brand-neutral residential and commercial properties in ${name}, ${cityName}, ${stateName} through verified local realtors on BrokersAdda.in.`,
  };
}

/**
 * Idempotently upgrades the store to the 3-level State -> City -> Sub-location relational hierarchy:
 * - Preserves all existing states, cities, listings, realtors, and Google Places address records.
 * - Avoids duplicate cities or sub-locations.
 * - Migrates existing listings to relational stateId / subLocationId foreign keys where a matching managed locality exists.
 */
export function ensureLocationHierarchyMigrated(state: DatabaseState): boolean {
  let mutated = false;

  if (!Array.isArray(state.subLocations)) {
    state.subLocations = [];
    mutated = true;
  }

  // 1. Ensure every state has a clean URL slug
  for (const st of state.states) {
    const expectedSlug = slugifyLocation(st.name);
    if (!st.slug) {
      st.slug = expectedSlug;
      mutated = true;
    }
  }

  // 2. Ensure Maharashtra has Dombivli, Kalyan, Thane (reusing existing records without duplicates)
  const mhState = state.states.find((s) => s.id === 'st-mh' || slugifyLocation(s.name) === 'maharashtra');
  if (mhState) {
    for (const spec of REQUIRED_MAHARASHTRA_CITIES) {
      const slug = slugifyLocation(spec.name);
      const exists = state.cities.find(
        (c) =>
          c.stateId === mhState.id &&
          (c.slug === slug || c.name.trim().toLowerCase() === spec.name.toLowerCase())
      );
      if (!exists) {
        const newCity: CityItem = {
          id: spec.id,
          stateId: mhState.id,
          stateName: mhState.name,
          name: spec.name,
          slug,
          openForRealtorRegistration: spec.openForRealtorRegistration,
          openForListingSubmission: spec.openForListingSubmission,
          priority: spec.priority,
          seoTitle: `Verified Residential & Commercial Properties in ${spec.name} | BrokersAdda.in`,
          seoDescription: `Discover brand-neutral apartments, villas, plots, and commercial properties in ${spec.name}, ${mhState.name} via approved local realtors on BrokersAdda.in.`,
          active: true,
        };
        state.cities.push(newCity);
        mutated = true;
      }
    }
  }

  // 3. Seed initial sub-locations idempotently (no duplicates per cityId + slug)
  for (const group of INITIAL_SUB_LOCATIONS) {
    const city = state.cities.find(
      (c) =>
        c.stateId === group.stateId &&
        (c.slug === slugifyLocation(group.cityName) || c.name.trim().toLowerCase() === group.cityName.toLowerCase())
    );
    if (!city) continue;

    for (const loc of group.localities) {
      const locSlug = slugifyLocation(loc.name);
      const existing = state.subLocations.find(
        (sl) => sl.cityId === city.id && (sl.slug === locSlug || sl.name.trim().toLowerCase() === loc.name.toLowerCase())
      );
      if (!existing) {
        const seo = buildSubLocationSeo(loc.name, city.name, city.stateName);
        const item: SubLocationItem = {
          id: `sub-${city.slug}-${locSlug}`,
          stateId: city.stateId,
          stateName: city.stateName,
          cityId: city.id,
          cityName: city.name,
          name: loc.name,
          slug: locSlug,
          pinCode: loc.pinCode,
          seoTitle: seo.seoTitle,
          seoDescription: seo.seoDescription,
          openForListingSubmission: true,
          active: true,
        };
        state.subLocations.push(item);
        mutated = true;
      }
    }
  }

  // 4. Migrate existing listings to relational stateId + subLocationId (without altering Google Places address/coords)
  for (const listing of state.listings) {
    const city = state.cities.find((c) => c.id === listing.cityId);
    if (city && !listing.stateId) {
      listing.stateId = city.stateId;
      mutated = true;
    }

    if (city && !listing.subLocationId) {
      const citySubs = state.subLocations.filter((sl) => sl.cityId === city.id);
      const haystack = [
        listing.area || '',
        listing.privateAdminData?.locality || '',
        listing.privateAdminData?.propertyAddress || '',
      ]
        .join(' ')
        .toLowerCase();

      // Match longest locality name first to prefer specific names like "Phadke Road" or "Kalyan West"
      const sortedSubs = [...citySubs].sort((a, b) => b.name.length - a.name.length);
      const matched = sortedSubs.find((sl) => haystack.includes(sl.name.toLowerCase()));
      if (matched) {
        listing.subLocationId = matched.id;
        listing.subLocationName = matched.name;
        listing.subLocationSlug = matched.slug;
        mutated = true;
      }
    } else if (listing.subLocationId) {
      const sub = state.subLocations.find((sl) => sl.id === listing.subLocationId);
      if (sub && (listing.subLocationName !== sub.name || listing.subLocationSlug !== sub.slug)) {
        listing.subLocationName = sub.name;
        listing.subLocationSlug = sub.slug;
        mutated = true;
      }
    }
  }

  // 5. Ensure realtors have initialized subLocationIds/subLocationNames arrays if missing
  for (const realtor of state.realtors) {
    if (!Array.isArray(realtor.subLocationIds)) {
      const matchedSubs = state.subLocations.filter(
        (sl) =>
          realtor.cityIds.includes(sl.cityId) &&
          (realtor.operatingAreas || '').toLowerCase().includes(sl.name.toLowerCase())
      );
      realtor.subLocationIds = matchedSubs.map((sl) => sl.id);
      realtor.subLocationNames = matchedSubs.map((sl) => sl.name);
      mutated = true;
    }
  }

  return mutated;
}
