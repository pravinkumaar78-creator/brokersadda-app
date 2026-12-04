import type { NearbyPlaceItem, PlaceSuggestion, ResolvedPlaceLocation } from '../types/domain.ts';

// Required Google Maps Platform usage attribution ID (AI Studio override)
const GMP_SOLUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';
const PLACES_API_BASE = 'https://places.googleapis.com/v1';

// Official Place Details (New) Essentials SKU field mask — minimizes cost while returning
// full address, structured address components (city, locality, state, PIN), and lat/lng.
// Ref: https://developers.google.com/maps/documentation/places/web-service/place-details?utm_campaign=gmp_mcp_codeassist_v1_aistudio
const PLACE_DETAILS_ESSENTIALS_FIELDS = [
  'id',
  'formattedAddress',
  'shortFormattedAddress',
  'addressComponents',
  'location',
  'types',
].join(',');

const AUTOCOMPLETE_FIELDS = [
  'suggestions.placePrediction.placeId',
  'suggestions.placePrediction.text.text',
  'suggestions.placePrediction.structuredFormat',
  'suggestions.placePrediction.types',
].join(',');

export function getPlacesApiKey(): string {
  return (process.env.PLACES_API_KEY || '').trim();
}

export function isPlacesApiConfigured(): boolean {
  return getPlacesApiKey().length > 0;
}

export function isValidPlaceId(placeId: string): boolean {
  return /^[A-Za-z0-9_-]{8,200}$/.test(placeId);
}

export function parseCoordinates(
  mapCoordinates?: string,
  latitude?: number,
  longitude?: number
): { latitude: number; longitude: number } | null {
  if (
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  ) {
    return { latitude, longitude };
  }
  if (typeof mapCoordinates === 'string' && mapCoordinates.trim()) {
    const parts = mapCoordinates.split(',').map((p) => Number(p.trim()));
    if (
      parts.length === 2 &&
      Number.isFinite(parts[0]) &&
      Number.isFinite(parts[1]) &&
      parts[0] >= -90 &&
      parts[0] <= 90 &&
      parts[1] >= -180 &&
      parts[1] <= 180
    ) {
      return { latitude: parts[0], longitude: parts[1] };
    }
  }
  return null;
}

export function extractIndianPinCode(address?: string): string {
  if (!address) return '';
  const match = address.match(/\b([1-9]\d{5})\b/);
  return match ? match[1] : '';
}

export function haversineDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371; // Earth radius in km
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export class PlacesApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code = 'PLACES_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

interface GoogleAutocompleteResponse {
  suggestions?: Array<{
    placePrediction?: {
      placeId?: string;
      text?: { text?: string };
      structuredFormat?: {
        mainText?: { text?: string };
        secondaryText?: { text?: string };
      };
      types?: string[];
    };
  }>;
  error?: { message?: string; status?: string; code?: number };
}

export async function fetchIndiaPlaceAutocomplete(params: {
  input: string;
  sessionToken?: string;
  biasCenter?: { latitude: number; longitude: number; radiusMeters?: number };
}): Promise<PlaceSuggestion[]> {
  const apiKey = getPlacesApiKey();
  if (!apiKey) {
    throw new PlacesApiError(
      'Google Places API key (PLACES_API_KEY) is not configured on the server.',
      503,
      'PLACES_NOT_CONFIGURED'
    );
  }

  const body: Record<string, unknown> = {
    input: params.input,
    includedRegionCodes: ['in'],
    regionCode: 'in',
    languageCode: 'en',
  };

  if (params.sessionToken) {
    body.sessionToken = params.sessionToken;
  }

  if (
    params.biasCenter &&
    Number.isFinite(params.biasCenter.latitude) &&
    Number.isFinite(params.biasCenter.longitude)
  ) {
    const radius = Math.max(500, Math.min(50000, params.biasCenter.radiusMeters || 35000));
    body.locationBias = {
      circle: {
        center: {
          latitude: params.biasCenter.latitude,
          longitude: params.biasCenter.longitude,
        },
        radius,
      },
    };
  }

  // Places API (New) Autocomplete endpoint (no automatic retry on 429/403/400)
  // Ref: https://developers.google.com/maps/documentation/places/web-service/place-autocomplete?utm_campaign=gmp_mcp_codeassist_v1_aistudio
  const response = await fetch(`${PLACES_API_BASE}/places:autocomplete`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
      'X-Goog-FieldMask': AUTOCOMPLETE_FIELDS,
    },
    body: JSON.stringify(body),
  });

  const data = (await response.json().catch(() => ({}))) as GoogleAutocompleteResponse;

  if (!response.ok) {
    const status = response.status;
    if (status === 429) {
      throw new PlacesApiError('Location search rate limit reached. Please wait a moment and try again.', 429, 'RESOURCE_EXHAUSTED');
    }
    if (status === 403) {
      throw new PlacesApiError(
        'Google Places API (New) permission denied. Verify that Places API (New) is enabled for PLACES_API_KEY.',
        403,
        'PERMISSION_DENIED'
      );
    }
    throw new PlacesApiError(
      data.error?.message || 'Unable to fetch location suggestions right now.',
      status >= 400 && status < 600 ? status : 502,
      data.error?.status || 'UPSTREAM_ERROR'
    );
  }

  const suggestions = data.suggestions || [];
  return suggestions
    .filter((s) => Boolean(s.placePrediction?.placeId))
    .map((s) => {
      const pred = s.placePrediction!;
      const description = pred.text?.text || '';
      const mainText = pred.structuredFormat?.mainText?.text || description.split(',')[0]?.trim() || description;
      const secondaryText =
        pred.structuredFormat?.secondaryText?.text ||
        description.split(',').slice(1).join(',').trim();
      return {
        placeId: pred.placeId!,
        description,
        mainText,
        secondaryText,
        types: Array.isArray(pred.types) ? pred.types : [],
      };
    });
}

interface GoogleAddressComponent {
  longText?: string;
  shortText?: string;
  types?: string[];
}

interface GooglePlaceDetailsResponse {
  id?: string;
  formattedAddress?: string;
  shortFormattedAddress?: string;
  addressComponents?: GoogleAddressComponent[];
  location?: { latitude?: number; longitude?: number };
  types?: string[];
  error?: { message?: string; status?: string; code?: number };
}

function findAddressComponent(components: GoogleAddressComponent[], preferredTypes: string[]): string {
  for (const targetType of preferredTypes) {
    const match = components.find((comp) => Array.isArray(comp.types) && comp.types.includes(targetType));
    if (match?.longText) return match.longText.trim();
  }
  return '';
}

export async function fetchIndiaPlaceDetails(
  placeId: string,
  sessionToken?: string
): Promise<ResolvedPlaceLocation> {
  const apiKey = getPlacesApiKey();
  if (!apiKey) {
    throw new PlacesApiError(
      'Google Places API key (PLACES_API_KEY) is not configured on the server.',
      503,
      'PLACES_NOT_CONFIGURED'
    );
  }
  if (!isValidPlaceId(placeId)) {
    throw new PlacesApiError('Invalid place identifier.', 400, 'INVALID_ARGUMENT');
  }

  const url = new URL(`${PLACES_API_BASE}/places/${encodeURIComponent(placeId)}`);
  url.searchParams.set('languageCode', 'en');
  url.searchParams.set('regionCode', 'in');
  if (sessionToken) {
    url.searchParams.set('sessionToken', sessionToken);
  }

  // Places API (New) Place Details endpoint using Essentials SKU field mask
  const response = await fetch(url.toString(), {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
      'X-Goog-FieldMask': PLACE_DETAILS_ESSENTIALS_FIELDS,
    },
  });

  const data = (await response.json().catch(() => ({}))) as GooglePlaceDetailsResponse;

  if (!response.ok) {
    const status = response.status;
    if (status === 429) {
      throw new PlacesApiError('Location details rate limit reached. Please retry shortly.', 429, 'RESOURCE_EXHAUSTED');
    }
    if (status === 403) {
      throw new PlacesApiError(
        'Google Places API (New) permission denied. Verify Places API (New) is enabled for PLACES_API_KEY.',
        403,
        'PERMISSION_DENIED'
      );
    }
    throw new PlacesApiError(
      data.error?.message || 'Unable to retrieve place details.',
      status >= 400 && status < 600 ? status : 502,
      data.error?.status || 'UPSTREAM_ERROR'
    );
  }

  const components = Array.isArray(data.addressComponents) ? data.addressComponents : [];
  const fullAddress = data.formattedAddress || data.shortFormattedAddress || '';
  const shortAddress = data.shortFormattedAddress || fullAddress;

  const city = findAddressComponent(components, [
    'locality',
    'administrative_area_level_2',
    'administrative_area_level_3',
  ]);
  const state = findAddressComponent(components, ['administrative_area_level_1']);
  const postalCode =
    findAddressComponent(components, ['postal_code']) || extractIndianPinCode(fullAddress);
  const locality =
    findAddressComponent(components, [
      'sublocality_level_1',
      'sublocality',
      'neighborhood',
      'sublocality_level_2',
      'sublocality_level_3',
      'route',
      'locality',
    ]) || city;

  const latitude = typeof data.location?.latitude === 'number' ? data.location.latitude : 0;
  const longitude = typeof data.location?.longitude === 'number' ? data.location.longitude : 0;

  return {
    placeId: data.id || placeId,
    fullAddress,
    shortAddress,
    locality,
    city,
    state,
    postalCode,
    latitude: Number(latitude.toFixed(6)),
    longitude: Number(longitude.toFixed(6)),
    types: Array.isArray(data.types) ? data.types : [],
  };
}

interface GoogleNearbyResponse {
  places?: Array<{
    types?: string[];
    location?: { latitude?: number; longitude?: number };
  }>;
}

const NEARBY_CATEGORY_QUERIES: Array<{
  category: NearbyPlaceItem['category'];
  includedTypes: string[];
  genericLabel: string;
}> = [
  { category: 'Hospitals', includedTypes: ['hospital'], genericLabel: 'Multi-Specialty Nearby Hospital' },
  { category: 'Schools', includedTypes: ['school'], genericLabel: 'Established International & CBSE School' },
  { category: 'Metro Stations', includedTypes: ['subway_station', 'transit_station'], genericLabel: 'Urban Metro / Transit Station' },
  { category: 'Shopping Malls', includedTypes: ['shopping_mall'], genericLabel: 'Regional Shopping & Lifestyle Mall' },
  { category: 'Banks', includedTypes: ['bank'], genericLabel: 'Commercial Banking & ATM Cluster' },
  { category: 'Restaurants', includedTypes: ['restaurant'], genericLabel: 'Fine Dining & Neighborhood Cafe Strip' },
];

/**
 * Fetches real proximity distances around coordinates via Places API (New) Nearby Search
 * while returning strictly brand-neutral generic labels (no business names or map links).
 */
export async function fetchBrandNeutralNearbyAdvantages(
  latitude: number,
  longitude: number
): Promise<NearbyPlaceItem[] | null> {
  const apiKey = getPlacesApiKey();
  if (!apiKey) return null;

  const results: NearbyPlaceItem[] = [];

  for (const spec of NEARBY_CATEGORY_QUERIES) {
    try {
      const response = await fetch(`${PLACES_API_BASE}/places:searchNearby`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
          // Strictly request only location & types (no business names or Google Maps URIs)
          'X-Goog-FieldMask': 'places.location,places.types',
        },
        body: JSON.stringify({
          includedTypes: spec.includedTypes,
          maxResultCount: 3,
          rankPreference: 'DISTANCE',
          locationRestriction: {
            circle: {
              center: { latitude, longitude },
              radius: 5000.0,
            },
          },
        }),
      });

      if (!response.ok) {
        if (response.status === 429 || response.status === 403 || response.status === 400) {
          // Stop immediately on rate limit / permission / bad request (no retry)
          return results.length > 0 ? results : null;
        }
        continue;
      }

      const data = (await response.json()) as GoogleNearbyResponse;
      const nearest = data.places?.[0];
      if (nearest?.location?.latitude !== undefined && nearest.location.longitude !== undefined) {
        const distKm = haversineDistanceKm(
          latitude,
          longitude,
          nearest.location.latitude,
          nearest.location.longitude
        );
        const roundedKm = Math.max(0.2, Math.round(distKm * 10) / 10);
        const mins = Math.max(2, Math.round(roundedKm * 3.2));
        results.push({
          id: `np-gmp-${spec.category.toLowerCase().replace(/\s+/g, '-')}`,
          category: spec.category,
          genericLabel: spec.genericLabel,
          distanceText: `${roundedKm.toFixed(1)} km (${mins} mins)`,
        });
      }
    } catch {
      continue;
    }
  }

  return results.length > 0 ? results : null;
}
