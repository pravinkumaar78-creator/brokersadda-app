import type { ListingConfiguration, ListingHighlights, NearbyPlaceItem } from '../types/domain.ts';

// Curated Pan-India developer & branded project names monitored to keep listings brand-neutral
export const RESTRICTED_BRAND_TERMS = [
  'dlf',
  'godrej',
  'lodha',
  'macrotech',
  'oberoi',
  'prestige',
  'brigade',
  'sobha',
  'hiranandani',
  'tata housing',
  'shapoorji',
  'pallonji',
  'kalpataru',
  'ruparel',
  'rustomjee',
  'raheja',
  'mahindra lifespaces',
  'puravankara',
  'salarpuria',
  'sattva',
  'embassy',
  'kolte patil',
  'panchshil',
  'vtp realty',
  'm3m',
  'emaar',
  'ats',
  'gaur',
  'supertech',
  'ace group',
  'casagrand',
  'my home',
  'aparna',
  'shriram properties',
  'runwal',
  'piramal',
  'adani realty',
  'birla estates',
  'l&t realty',
  'raymond realty',
  'assetz',
  'total environment',
  'trump tower',
  'world towers',
  'camellias',
  'magnolias',
  'aralias',
];

export const BRAND_ALERT_MESSAGE =
  'Please avoid mentioning developer names or original project names. BrokersAdda.in uses brand-neutral property listings.';

export function detectBrandNames(
  texts: Record<string, string | undefined>,
  customForbidden?: string[]
): { detected: boolean; matches: string[]; fields: string[] } {
  const matches = new Set<string>();
  const fields = new Set<string>();

  const dynamicTerms = [
    ...RESTRICTED_BRAND_TERMS,
    ...(customForbidden || [])
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.length >= 3),
  ];

  for (const [fieldName, rawValue] of Object.entries(texts)) {
    if (!rawValue) continue;
    const normalized = rawValue.toLowerCase();
    for (const term of dynamicTerms) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`\\b${escaped}\\b`, 'i');
      if (regex.test(normalized)) {
        matches.add(term);
        fields.add(fieldName);
      }
    }
  }

  return {
    detected: matches.size > 0,
    matches: Array.from(matches),
    fields: Array.from(fields),
  };
}

export function generateBrandNeutralDescription(params: {
  title: string;
  cityName: string;
  area: string;
  categoryName: string;
  configurations: ListingConfiguration[];
  highlights: ListingHighlights;
  featuredAmenities: string[];
}): string {
  const { title, cityName, area, categoryName, configurations, highlights, featuredAmenities } = params;
  const configSummary =
    configurations.length > 0
      ? configurations
          .map((c) => `${c.configuration}${c.carpetArea ? ` (${c.carpetArea})` : ''}`)
          .join(', ')
      : 'flexible layout options';

  const amenitySummary =
    featuredAmenities.length > 0
      ? featuredAmenities.slice(0, 5).join(', ')
      : 'modern resident conveniences and thoughtfully planned open areas';

  const areaPhrase = area ? `in the well-connected ${area} corridor of ${cityName}` : `in a prime micro-market of ${cityName}`;
  const possessionPhrase = highlights.possessionDate
    ? `Targeted possession is scheduled for ${highlights.possessionDate}, with ${highlights.constructionStatus || 'steady on-site progress'}.`
    : `Available with clear possession milestones and structured payment schedules.`;
  const loanPhrase =
    highlights.loanEligibilityPercentage > 0
      ? `Eligible buyers can avail up to ${highlights.loanEligibilityPercentage}% home loan financing through leading scheduled banks and housing finance institutions.`
      : '';

  return `${title} presents a refined ${categoryName.toLowerCase()} opportunity situated ${areaPhrase}. Designed for discerning end-users and long-term investors, the development offers thoughtfully proportioned ${configSummary} with abundant natural light, cross-ventilation, and efficient carpet utilization.

Key architectural and lifestyle highlights include ${highlights.floorInformation || 'well-elevated floor plates'}, ${highlights.parkingAvailability || 'dedicated covered parking'}, and ${amenitySummary}. ${possessionPhrase} ${loanPhrase}

Schedule a private site visit through an approved BrokersAdda.in realtor to inspect floor plans, view sample spaces, and review verified project documentation in person.`.trim();
}

export function generateGenericNearbyPlaces(cityName: string, area: string): NearbyPlaceItem[] {
  const seed = (cityName.length + (area?.length || 3)) % 3;
  const baseDistances = [
    ['1.2 km', '1.8 km', '2.4 km'],
    ['0.9 km', '1.5 km', '2.1 km'],
    ['1.4 km', '2.2 km', '3.0 km'],
  ][seed];

  return [
    { id: 'np-1', category: 'Hospitals', genericLabel: 'Multi-Specialty Nearby Hospital', distanceText: `${baseDistances[0]} (5 mins)` },
    { id: 'np-2', category: 'Schools', genericLabel: 'International & CBSE School Cluster', distanceText: `${baseDistances[1]} (6 mins)` },
    { id: 'np-3', category: 'Metro Stations', genericLabel: 'Nearest Urban Metro Corridor Station', distanceText: `${baseDistances[2]} (8 mins)` },
    { id: 'np-4', category: 'Shopping Malls', genericLabel: 'Regional Retail & Shopping Centre', distanceText: '3.1 km (10 mins)' },
    { id: 'np-5', category: 'Highways', genericLabel: 'Major Arterial Expressway Access', distanceText: '2.6 km (7 mins)' },
    { id: 'np-6', category: 'Banks', genericLabel: 'Commercial Banking & ATM Avenue', distanceText: '0.7 km (3 mins)' },
    { id: 'np-7', category: 'Markets', genericLabel: 'Daily Essentials & Fresh Produce Market', distanceText: '0.8 km (4 mins)' },
    { id: 'np-8', category: 'Restaurants', genericLabel: 'Fine Dining & Neighborhood Cafes', distanceText: '1.1 km (5 mins)' },
    { id: 'np-9', category: 'Colleges', genericLabel: 'Higher Education & University Campus', distanceText: '4.2 km (14 mins)' },
    { id: 'np-10', category: 'Temples', genericLabel: 'Community Spiritual & Cultural Centre', distanceText: '1.3 km (5 mins)' },
    { id: 'np-11', category: 'Railway Stations', genericLabel: 'City Suburban Rail Junction', distanceText: '5.5 km (16 mins)' },
    { id: 'np-12', category: 'Bus Stops', genericLabel: 'Municipal Public Transit Hub', distanceText: '0.6 km (3 mins)' },
  ];
}
