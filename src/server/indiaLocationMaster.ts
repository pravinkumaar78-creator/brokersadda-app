import type { CityItem, StateItem, SubLocationItem } from '../types/domain.ts';
import type { DatabaseState } from './seedData.ts';
import { buildSubLocationSeo, slugifyLocation } from './locationHierarchy.ts';

export const LOCATION_MASTER_VERSION = 2;

/**
 * Canonical priority ordering for the Cities page (/cities) and featured public markets.
 * Exact order requested: Dombivli, Kalyan, Thane, Navi Mumbai, Central Mumbai, Western Mumbai.
 */
export const PRIORITY_CITY_ORDER: readonly string[] = [
  'dombivli',
  'kalyan',
  'thane',
  'navi mumbai',
  'central mumbai',
  'western mumbai',
];

export function getCityPriorityRank(cityName: string): number {
  const normalized = cityName.trim().toLowerCase();
  const idx = PRIORITY_CITY_ORDER.indexOf(normalized);
  return idx === -1 ? 999 : idx + 1;
}

export function sortCitiesByPriority<T extends { name: string; priority?: number }>(cities: T[]): T[] {
  return [...cities].sort((a, b) => {
    const rankA = getCityPriorityRank(a.name);
    const rankB = getCityPriorityRank(b.name);
    if (rankA !== rankB) return rankA - rankB;
    return a.name.localeCompare(b.name);
  });
}

interface MasterStateSpec {
  id: string;
  name: string;
  code: string;
  isUnionTerritory?: boolean;
}

/**
 * Complete official list of all 28 Indian States and 8 Union Territories (36 total).
 * Preserves existing primary IDs (st-mh, st-ka, st-ts, st-hr, st-gj, st-tn) for zero FK breakage.
 */
export const ALL_INDIA_STATES_AND_UTS: MasterStateSpec[] = [
  // 28 States
  { id: 'st-ap', name: 'Andhra Pradesh', code: 'AP' },
  { id: 'st-ar', name: 'Arunachal Pradesh', code: 'AR' },
  { id: 'st-as', name: 'Assam', code: 'AS' },
  { id: 'st-br', name: 'Bihar', code: 'BR' },
  { id: 'st-cg', name: 'Chhattisgarh', code: 'CG' },
  { id: 'st-ga', name: 'Goa', code: 'GA' },
  { id: 'st-gj', name: 'Gujarat', code: 'GJ' },
  { id: 'st-hr', name: 'Haryana', code: 'HR' },
  { id: 'st-hp', name: 'Himachal Pradesh', code: 'HP' },
  { id: 'st-jh', name: 'Jharkhand', code: 'JH' },
  { id: 'st-ka', name: 'Karnataka', code: 'KA' },
  { id: 'st-kl', name: 'Kerala', code: 'KL' },
  { id: 'st-mp', name: 'Madhya Pradesh', code: 'MP' },
  { id: 'st-mh', name: 'Maharashtra', code: 'MH' },
  { id: 'st-mn', name: 'Manipur', code: 'MN' },
  { id: 'st-ml', name: 'Meghalaya', code: 'ML' },
  { id: 'st-mz', name: 'Mizoram', code: 'MZ' },
  { id: 'st-nl', name: 'Nagaland', code: 'NL' },
  { id: 'st-or', name: 'Odisha', code: 'OR' },
  { id: 'st-pb', name: 'Punjab', code: 'PB' },
  { id: 'st-rj', name: 'Rajasthan', code: 'RJ' },
  { id: 'st-sk', name: 'Sikkim', code: 'SK' },
  { id: 'st-tn', name: 'Tamil Nadu', code: 'TN' },
  { id: 'st-ts', name: 'Telangana', code: 'TS' },
  { id: 'st-tr', name: 'Tripura', code: 'TR' },
  { id: 'st-up', name: 'Uttar Pradesh', code: 'UP' },
  { id: 'st-uk', name: 'Uttarakhand', code: 'UK' },
  { id: 'st-wb', name: 'West Bengal', code: 'WB' },
  // 8 Union Territories
  { id: 'st-an', name: 'Andaman and Nicobar Islands', code: 'AN', isUnionTerritory: true },
  { id: 'st-ch', name: 'Chandigarh', code: 'CH', isUnionTerritory: true },
  { id: 'st-dn', name: 'Dadra and Nagar Haveli and Daman and Diu', code: 'DN', isUnionTerritory: true },
  { id: 'st-dl', name: 'Delhi', code: 'DL', isUnionTerritory: true },
  { id: 'st-jk', name: 'Jammu and Kashmir', code: 'JK', isUnionTerritory: true },
  { id: 'st-la', name: 'Ladakh', code: 'LA', isUnionTerritory: true },
  { id: 'st-ld', name: 'Lakshadweep', code: 'LD', isUnionTerritory: true },
  { id: 'st-py', name: 'Puducherry', code: 'PY', isUnionTerritory: true },
];

interface MasterCityGroup {
  stateCode: string;
  cities: {
    id?: string;
    name: string;
    priority?: number;
    openReg?: boolean;
    openListing?: boolean;
  }[];
}

const INDIA_CITIES_BY_STATE: MasterCityGroup[] = [
  {
    stateCode: 'MH',
    cities: [
      { id: 'city-dombivli', name: 'Dombivli', priority: 1, openReg: true, openListing: true },
      { id: 'city-kalyan', name: 'Kalyan', priority: 2, openReg: true, openListing: true },
      { id: 'city-thane', name: 'Thane', priority: 3, openReg: true, openListing: true },
      { id: 'city-navi-mumbai', name: 'Navi Mumbai', priority: 4, openReg: true, openListing: true },
      { id: 'city-central-mumbai', name: 'Central Mumbai', priority: 5, openReg: true, openListing: true },
      { id: 'city-western-mumbai', name: 'Western Mumbai', priority: 6, openReg: true, openListing: true },
      { id: 'city-mumbai', name: 'Mumbai', priority: 7, openReg: true, openListing: true },
      { id: 'city-pune', name: 'Pune', priority: 8, openReg: true, openListing: true },
      { name: 'Panvel', priority: 10, openReg: true, openListing: true },
      { name: 'Badlapur', priority: 11, openReg: true, openListing: true },
      { name: 'Ambernath', priority: 12, openReg: true, openListing: true },
      { name: 'Ulhasnagar', priority: 13, openListing: true },
      { name: 'Mira-Bhayandar', priority: 14, openListing: true },
      { name: 'Vasai-Virar', priority: 15, openListing: true },
      { name: 'Nagpur', priority: 20, openListing: true },
      { name: 'Nashik', priority: 21, openListing: true },
      { name: 'Chhatrapati Sambhajinagar', priority: 22 },
      { name: 'Solapur', priority: 23 },
      { name: 'Kolhapur', priority: 24 },
      { name: 'Pimpri-Chinchwad', priority: 25, openListing: true },
    ],
  },
  {
    stateCode: 'KA',
    cities: [
      { id: 'city-bengaluru', name: 'Bengaluru', priority: 10, openReg: true, openListing: true },
      { name: 'Mysuru', priority: 30 },
      { name: 'Mangaluru', priority: 31 },
      { name: 'Hubballi-Dharwad', priority: 32 },
      { name: 'Belagavi', priority: 33 },
    ],
  },
  {
    stateCode: 'TS',
    cities: [
      { id: 'city-hyderabad', name: 'Hyderabad', priority: 10, openReg: true, openListing: true },
      { name: 'Warangal', priority: 35 },
      { name: 'Secunderabad', priority: 36 },
      { name: 'Nizamabad', priority: 37 },
    ],
  },
  {
    stateCode: 'HR',
    cities: [
      { id: 'city-gurugram', name: 'Gurugram', priority: 12, openReg: true, openListing: true },
      { name: 'Faridabad', priority: 30 },
      { name: 'Panchkula', priority: 31 },
      { name: 'Sonipat', priority: 32 },
      { name: 'Panipat', priority: 33 },
    ],
  },
  {
    stateCode: 'GJ',
    cities: [
      { id: 'city-ahmedabad', name: 'Ahmedabad', priority: 14, openReg: true, openListing: true },
      { name: 'Surat', priority: 25 },
      { name: 'Vadodara', priority: 26 },
      { name: 'Rajkot', priority: 27 },
      { name: 'Gandhinagar', priority: 28 },
    ],
  },
  {
    stateCode: 'TN',
    cities: [
      { id: 'city-chennai', name: 'Chennai', priority: 15, openListing: true },
      { name: 'Coimbatore', priority: 28 },
      { name: 'Madurai', priority: 29 },
      { name: 'Tiruchirappalli', priority: 30 },
      { name: 'Salem', priority: 31 },
    ],
  },
  {
    stateCode: 'DL',
    cities: [
      { name: 'New Delhi', priority: 10, openListing: true },
      { name: 'South Delhi', priority: 11, openListing: true },
      { name: 'Dwarka', priority: 12, openListing: true },
    ],
  },
  {
    stateCode: 'UP',
    cities: [
      { name: 'Noida', priority: 12, openListing: true },
      { name: 'Greater Noida', priority: 13, openListing: true },
      { name: 'Ghaziabad', priority: 14, openListing: true },
      { name: 'Lucknow', priority: 20 },
      { name: 'Kanpur', priority: 21 },
      { name: 'Agra', priority: 22 },
      { name: 'Varanasi', priority: 23 },
      { name: 'Prayagraj', priority: 24 },
    ],
  },
  {
    stateCode: 'WB',
    cities: [
      { name: 'Kolkata', priority: 15, openListing: true },
      { name: 'Howrah', priority: 30 },
      { name: 'Siliguri', priority: 31 },
      { name: 'Durgapur', priority: 32 },
    ],
  },
  {
    stateCode: 'RJ',
    cities: [
      { name: 'Jaipur', priority: 18, openListing: true },
      { name: 'Udaipur', priority: 30 },
      { name: 'Jodhpur', priority: 31 },
      { name: 'Kota', priority: 32 },
      { name: 'Ajmer', priority: 33 },
    ],
  },
  {
    stateCode: 'MP',
    cities: [
      { name: 'Indore', priority: 20, openListing: true },
      { name: 'Bhopal', priority: 21 },
      { name: 'Gwalior', priority: 22 },
      { name: 'Jabalpur', priority: 23 },
    ],
  },
  {
    stateCode: 'KL',
    cities: [
      { name: 'Kochi', priority: 20, openListing: true },
      { name: 'Thiruvananthapuram', priority: 21 },
      { name: 'Kozhikode', priority: 22 },
      { name: 'Thrissur', priority: 23 },
    ],
  },
  {
    stateCode: 'AP',
    cities: [
      { name: 'Visakhapatnam', priority: 20 },
      { name: 'Vijayawada', priority: 21 },
      { name: 'Guntur', priority: 22 },
      { name: 'Tirupati', priority: 23 },
    ],
  },
  {
    stateCode: 'PB',
    cities: [
      { name: 'Mohali', priority: 20 },
      { name: 'Ludhiana', priority: 21 },
      { name: 'Amritsar', priority: 22 },
      { name: 'Jalandhar', priority: 23 },
    ],
  },
  {
    stateCode: 'BR',
    cities: [
      { name: 'Patna', priority: 25 },
      { name: 'Gaya', priority: 26 },
      { name: 'Muzaffarpur', priority: 27 },
    ],
  },
  {
    stateCode: 'OR',
    cities: [
      { name: 'Bhubaneswar', priority: 25 },
      { name: 'Cuttack', priority: 26 },
      { name: 'Puri', priority: 27 },
    ],
  },
  {
    stateCode: 'JH',
    cities: [
      { name: 'Ranchi', priority: 25 },
      { name: 'Jamshedpur', priority: 26 },
      { name: 'Dhanbad', priority: 27 },
    ],
  },
  {
    stateCode: 'CG',
    cities: [
      { name: 'Raipur', priority: 25 },
      { name: 'Bilaspur', priority: 26 },
      { name: 'Bhilai', priority: 27 },
    ],
  },
  {
    stateCode: 'AS',
    cities: [
      { name: 'Guwahati', priority: 25 },
      { name: 'Dibrugarh', priority: 26 },
      { name: 'Silchar', priority: 27 },
    ],
  },
  {
    stateCode: 'UK',
    cities: [
      { name: 'Dehradun', priority: 22 },
      { name: 'Haridwar', priority: 23 },
      { name: 'Haldwani', priority: 24 },
      { name: 'Rishikesh', priority: 25 },
    ],
  },
  {
    stateCode: 'HP',
    cities: [
      { name: 'Shimla', priority: 25 },
      { name: 'Dharamshala', priority: 26 },
      { name: 'Solan', priority: 27 },
    ],
  },
  {
    stateCode: 'GA',
    cities: [
      { name: 'Panaji', priority: 20 },
      { name: 'Margao', priority: 21 },
      { name: 'Mapusa', priority: 22 },
      { name: 'Vasco da Gama', priority: 23 },
    ],
  },
  {
    stateCode: 'JK',
    cities: [
      { name: 'Jammu', priority: 28 },
      { name: 'Srinagar', priority: 29 },
    ],
  },
  { stateCode: 'TR', cities: [{ name: 'Agartala', priority: 35 }] },
  { stateCode: 'ML', cities: [{ name: 'Shillong', priority: 35 }] },
  { stateCode: 'MN', cities: [{ name: 'Imphal', priority: 35 }] },
  { stateCode: 'NL', cities: [{ name: 'Dimapur', priority: 35 }, { name: 'Kohima', priority: 36 }] },
  { stateCode: 'AR', cities: [{ name: 'Itanagar', priority: 35 }] },
  { stateCode: 'MZ', cities: [{ name: 'Aizawl', priority: 35 }] },
  { stateCode: 'SK', cities: [{ name: 'Gangtok', priority: 35 }] },
  { stateCode: 'CH', cities: [{ name: 'Chandigarh', priority: 18, openListing: true }] },
  { stateCode: 'PY', cities: [{ name: 'Puducherry', priority: 30 }] },
  { stateCode: 'LA', cities: [{ name: 'Leh', priority: 40 }] },
  { stateCode: 'AN', cities: [{ name: 'Sri Vijaya Puram (Port Blair)', priority: 40 }] },
  { stateCode: 'DN', cities: [{ name: 'Silvassa', priority: 38 }, { name: 'Daman', priority: 39 }] },
  { stateCode: 'LD', cities: [{ name: 'Kavaratti', priority: 45 }] },
];

interface MasterLocalityGroup {
  stateCode: string;
  cityName: string;
  localities: { name: string; pinCode?: string }[];
}

const INDIA_LOCALITIES_BY_CITY: MasterLocalityGroup[] = [
  {
    stateCode: 'MH',
    cityName: 'Dombivli',
    localities: [
      { name: 'Manpada', pinCode: '421204' },
      { name: 'Palava', pinCode: '421204' },
      { name: 'Kalyan-Shilphata Road', pinCode: '421204' },
      { name: 'Dombivli East', pinCode: '421201' },
      { name: 'Dombivli West', pinCode: '421202' },
      { name: 'Sonarpada', pinCode: '421203' },
      { name: 'MIDC', pinCode: '421203' },
      { name: 'Deslepada', pinCode: '421201' },
      { name: 'Ayre', pinCode: '421201' },
      { name: 'Sagaon', pinCode: '421204' },
      { name: 'Thakurli', pinCode: '421201' },
      { name: 'Kopar', pinCode: '421202' },
      { name: 'Phadke Road', pinCode: '421201' },
      { name: 'Nilje', pinCode: '421204' },
      { name: 'Kolegaon', pinCode: '421204' },
    ],
  },
  {
    stateCode: 'MH',
    cityName: 'Kalyan',
    localities: [
      { name: 'Khadakpada', pinCode: '421301' },
      { name: 'Adharwadi', pinCode: '421301' },
      { name: 'Godrej Hill', pinCode: '421301' },
      { name: 'Wayle Nagar', pinCode: '421301' },
      { name: 'Murbad Road', pinCode: '421301' },
      { name: 'Kalyan West', pinCode: '421301' },
      { name: 'Kalyan East', pinCode: '421306' },
      { name: 'Shahad', pinCode: '421103' },
      { name: 'Rambaug', pinCode: '421301' },
      { name: 'Chikanghar', pinCode: '421301' },
    ],
  },
  {
    stateCode: 'MH',
    cityName: 'Thane',
    localities: [
      { name: 'Majiwada', pinCode: '400601' },
      { name: 'Kolshet', pinCode: '400607' },
      { name: 'Ghodbunder Road', pinCode: '400615' },
      { name: 'Manpada', pinCode: '400607' },
      { name: 'Kasarvadavali', pinCode: '400615' },
      { name: 'Hiranandani Estate', pinCode: '400607' },
      { name: 'Pokhran Road 1', pinCode: '400606' },
      { name: 'Pokhran Road 2', pinCode: '400610' },
      { name: 'Vartak Nagar', pinCode: '400606' },
      { name: 'Balkum', pinCode: '400608' },
      { name: 'Wagle Estate', pinCode: '400604' },
    ],
  },
  {
    stateCode: 'MH',
    cityName: 'Navi Mumbai',
    localities: [
      { name: 'Vashi', pinCode: '400703' },
      { name: 'Kharghar', pinCode: '410210' },
      { name: 'Nerul', pinCode: '400706' },
      { name: 'Seawoods', pinCode: '400706' },
      { name: 'Airoli', pinCode: '400708' },
      { name: 'Ghansoli', pinCode: '400701' },
      { name: 'Kopar Khairane', pinCode: '400709' },
      { name: 'Sanpada', pinCode: '400705' },
      { name: 'Ulwe', pinCode: '410206' },
      { name: 'Taloja', pinCode: '410208' },
      { name: 'CBD Belapur', pinCode: '400614' },
      { name: 'Kamothe', pinCode: '410209' },
    ],
  },
  {
    stateCode: 'MH',
    cityName: 'Central Mumbai',
    localities: [
      { name: 'Mulund West', pinCode: '400080' },
      { name: 'Mulund East', pinCode: '400081' },
      { name: 'Bhandup West', pinCode: '400078' },
      { name: 'Kanjurmarg', pinCode: '400042' },
      { name: 'Vikhroli', pinCode: '400079' },
      { name: 'Ghatkopar East', pinCode: '400077' },
      { name: 'Ghatkopar West', pinCode: '400086' },
      { name: 'Powai', pinCode: '400076' },
      { name: 'Chembur', pinCode: '400071' },
      { name: 'Sion', pinCode: '400022' },
      { name: 'Wadala', pinCode: '400031' },
      { name: 'Matunga', pinCode: '400019' },
      { name: 'Dadar East', pinCode: '400014' },
      { name: 'Parel', pinCode: '400012' },
      { name: 'Lower Parel', pinCode: '400013' },
    ],
  },
  {
    stateCode: 'MH',
    cityName: 'Western Mumbai',
    localities: [
      { name: 'Bandra West', pinCode: '400050' },
      { name: 'Bandra East', pinCode: '400051' },
      { name: 'Santacruz West', pinCode: '400054' },
      { name: 'Vile Parle', pinCode: '400057' },
      { name: 'Andheri West', pinCode: '400053' },
      { name: 'Andheri East', pinCode: '400069' },
      { name: 'Jogeshwari', pinCode: '400102' },
      { name: 'Goregaon East', pinCode: '400063' },
      { name: 'Goregaon West', pinCode: '400104' },
      { name: 'Malad West', pinCode: '400064' },
      { name: 'Kandivali East', pinCode: '400101' },
      { name: 'Kandivali West', pinCode: '400067' },
      { name: 'Borivali West', pinCode: '400092' },
      { name: 'Borivali East', pinCode: '400066' },
      { name: 'Dahisar', pinCode: '400068' },
    ],
  },
  {
    stateCode: 'MH',
    cityName: 'Pune',
    localities: [
      { name: 'Balewadi', pinCode: '411045' },
      { name: 'Baner', pinCode: '411045' },
      { name: 'Wakad', pinCode: '411057' },
      { name: 'Hinjawadi', pinCode: '411057' },
      { name: 'Kharadi', pinCode: '411014' },
      { name: 'Viman Nagar', pinCode: '411014' },
      { name: 'Koregaon Park', pinCode: '411001' },
      { name: 'Kalyani Nagar', pinCode: '411006' },
      { name: 'Hadapsar', pinCode: '411028' },
      { name: 'Magarpatta', pinCode: '411013' },
    ],
  },
  {
    stateCode: 'KA',
    cityName: 'Bengaluru',
    localities: [
      { name: 'Whitefield', pinCode: '560066' },
      { name: 'Varthur', pinCode: '560087' },
      { name: 'Sarjapur Road', pinCode: '560035' },
      { name: 'Indiranagar', pinCode: '560038' },
      { name: 'Hebbal', pinCode: '560024' },
      { name: 'Electronic City', pinCode: '560100' },
      { name: 'Yelahanka', pinCode: '560064' },
      { name: 'HSR Layout', pinCode: '560102' },
    ],
  },
  {
    stateCode: 'TS',
    cityName: 'Hyderabad',
    localities: [
      { name: 'HITEC City', pinCode: '500081' },
      { name: 'Gachibowli', pinCode: '500032' },
      { name: 'Kokapet', pinCode: '500075' },
      { name: 'Kondapur', pinCode: '500084' },
      { name: 'Jubilee Hills', pinCode: '500033' },
      { name: 'Banjara Hills', pinCode: '500034' },
      { name: 'Financial District', pinCode: '500032' },
    ],
  },
  {
    stateCode: 'HR',
    cityName: 'Gurugram',
    localities: [
      { name: 'Golf Course Road', pinCode: '122002' },
      { name: 'Golf Course Extension Road', pinCode: '122018' },
      { name: 'Dwarka Expressway', pinCode: '122006' },
      { name: 'Sohna Road', pinCode: '122018' },
      { name: 'DLF Phase 4', pinCode: '122009' },
    ],
  },
  {
    stateCode: 'UP',
    cityName: 'Noida',
    localities: [
      { name: 'Sector 150', pinCode: '201310' },
      { name: 'Sector 62', pinCode: '201309' },
      { name: 'Noida Expressway', pinCode: '201304' },
      { name: 'Sector 75', pinCode: '201304' },
    ],
  },
  {
    stateCode: 'DL',
    cityName: 'New Delhi',
    localities: [
      { name: 'Vasant Kunj', pinCode: '110070' },
      { name: 'Saket', pinCode: '110017' },
      { name: 'Greater Kailash', pinCode: '110048' },
      { name: 'Hauz Khas', pinCode: '110016' },
    ],
  },
  {
    stateCode: 'GJ',
    cityName: 'Ahmedabad',
    localities: [
      { name: 'SG Highway', pinCode: '380054' },
      { name: 'Bopal', pinCode: '380058' },
      { name: 'Prahlad Nagar', pinCode: '380015' },
      { name: 'Sindhu Bhavan Road', pinCode: '380059' },
    ],
  },
  {
    stateCode: 'TN',
    cityName: 'Chennai',
    localities: [
      { name: 'OMR', pinCode: '600097' },
      { name: 'Adyar', pinCode: '600020' },
      { name: 'Velachery', pinCode: '600042' },
      { name: 'Anna Nagar', pinCode: '600040' },
    ],
  },
  {
    stateCode: 'WB',
    cityName: 'Kolkata',
    localities: [
      { name: 'New Town', pinCode: '700156' },
      { name: 'Salt Lake', pinCode: '700091' },
      { name: 'Ballygunge', pinCode: '700019' },
      { name: 'Rajarhat', pinCode: '700135' },
    ],
  },
];

/**
 * Idempotently populates all 28 Indian States + 8 Union Territories (36 total),
 * standard Indian cities (including priority MMR markets), and standard sub-locations/localities.
 * - Never duplicates existing records.
 * - Never deletes or overwrites Admin edits (such as active flags or SEO text).
 */
export function ensureCompleteIndiaLocationMaster(state: DatabaseState): boolean {
  let mutated = false;

  if (!Array.isArray(state.states)) {
    state.states = [];
    mutated = true;
  }
  if (!Array.isArray(state.cities)) {
    state.cities = [];
    mutated = true;
  }
  if (!Array.isArray(state.subLocations)) {
    state.subLocations = [];
    mutated = true;
  }

  // 1. Ensure all 36 States & Union Territories exist without duplicates
  for (const spec of ALL_INDIA_STATES_AND_UTS) {
    const slug = slugifyLocation(spec.name);
    const existing = state.states.find(
      (s) =>
        s.id === spec.id ||
        s.code.toUpperCase() === spec.code.toUpperCase() ||
        slugifyLocation(s.name) === slug
    );
    if (!existing) {
      const item: StateItem = {
        id: spec.id,
        name: spec.name,
        code: spec.code,
        slug,
        active: true,
      };
      state.states.push(item);
      mutated = true;
    } else if (!existing.slug) {
      existing.slug = slug;
      mutated = true;
    }
  }

  // Build lookup by state code
  const stateByCode = new Map<string, StateItem>();
  for (const st of state.states) {
    stateByCode.set(st.code.toUpperCase(), st);
  }

  // 2. Ensure standard Indian Cities exist without duplicates
  for (const group of INDIA_CITIES_BY_STATE) {
    const targetState = stateByCode.get(group.stateCode.toUpperCase());
    if (!targetState) continue;

    for (const citySpec of group.cities) {
      const slug = slugifyLocation(citySpec.name);
      const existing = state.cities.find(
        (c) =>
          (citySpec.id && c.id === citySpec.id) ||
          (c.stateId === targetState.id &&
            (c.slug === slug || c.name.trim().toLowerCase() === citySpec.name.toLowerCase()))
      );
      if (!existing) {
        const newCity: CityItem = {
          id: citySpec.id || `city-${slug}`,
          stateId: targetState.id,
          stateName: targetState.name,
          name: citySpec.name,
          slug,
          openForRealtorRegistration: Boolean(citySpec.openReg),
          openForListingSubmission: citySpec.openListing !== false,
          priority: citySpec.priority ?? 50,
          seoTitle: `Verified Residential & Commercial Properties in ${citySpec.name} | BrokersAdda.in`,
          seoDescription: `Explore brand-neutral apartments, villas, plots, and commercial properties in ${citySpec.name}, ${targetState.name} through verified local realtors on BrokersAdda.in.`,
          active: true,
        };
        state.cities.push(newCity);
        mutated = true;
      } else {
        // Align canonical priority for the 6 priority MMR cities without changing admin flags
        const canonicalRank = getCityPriorityRank(existing.name);
        if (canonicalRank <= PRIORITY_CITY_ORDER.length && existing.priority !== canonicalRank) {
          existing.priority = canonicalRank;
          mutated = true;
        }
      }
    }
  }

  // 3. Ensure standard Localities / Sub-locations exist without duplicates
  for (const locGroup of INDIA_LOCALITIES_BY_CITY) {
    const targetState = stateByCode.get(locGroup.stateCode.toUpperCase());
    if (!targetState) continue;
    const targetCity = state.cities.find(
      (c) =>
        c.stateId === targetState.id &&
        (c.slug === slugifyLocation(locGroup.cityName) ||
          c.name.trim().toLowerCase() === locGroup.cityName.toLowerCase())
    );
    if (!targetCity) continue;

    for (const loc of locGroup.localities) {
      const locSlug = slugifyLocation(loc.name);
      const existing = state.subLocations.find(
        (sl) =>
          sl.cityId === targetCity.id &&
          (sl.slug === locSlug || sl.name.trim().toLowerCase() === loc.name.toLowerCase())
      );
      if (!existing) {
        const seo = buildSubLocationSeo(loc.name, targetCity.name, targetCity.stateName);
        const item: SubLocationItem = {
          id: `sub-${targetCity.slug}-${locSlug}`,
          stateId: targetCity.stateId,
          stateName: targetCity.stateName,
          cityId: targetCity.id,
          cityName: targetCity.name,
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

  if (!state.migrations) state.migrations = {};
  if (state.migrations.locationMasterVersion !== LOCATION_MASTER_VERSION) {
    state.migrations.locationMasterVersion = LOCATION_MASTER_VERSION;
    mutated = true;
  }

  return mutated;
}
