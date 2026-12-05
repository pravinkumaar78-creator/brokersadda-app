import React, { useState, useEffect } from 'react';
import {
  Search,
  Lock,
  ArrowUpRight,
  MapPin,
  Building2,
  ExternalLink,
  SlidersHorizontal,
  BookOpen,
  List,
  Map as MapIcon,
} from 'lucide-react';
import {
  AdvertisementItem,
  BlogArticle,
  CategoryItem,
  CityItem,
  ListingPublicSummary,
  ResolvedPlaceLocation,
  ServiceLinkItem,
  SessionUser,
  StateItem,
  SubLocationItem,
} from '../types/domain.ts';
import { apiRequest } from '../lib/api.ts';
import { AdSlot, ResilientImage } from './BrandChrome.tsx';
import { AppRoute } from './Header.tsx';
import { LocationAutocompleteInput } from './LocationAutocompleteInput.tsx';
import { LocalityAutocompleteInput } from './LocalityAutocompleteInput.tsx';
import { PropertyMapView } from './PropertyMapView.tsx';
import { setVoluntaryLocation, trackEvent } from '../lib/analyticsTracker.ts';

export interface CityWithCount extends CityItem {
  publishedCount: number;
}

export interface SubLocationWithCount extends SubLocationItem {
  publishedCount: number;
}

interface HomeAndCatalogProps {
  mode: 'home' | 'explore' | 'categories' | 'cities';
  route: AppRoute;
  states: StateItem[];
  cities: CityWithCount[];
  subLocations: SubLocationWithCount[];
  featuredCities: CityWithCount[];
  categories: CategoryItem[];
  advertisements: AdvertisementItem[];
  articles: BlogArticle[];
  serviceLinks: ServiceLinkItem[];
  adsenseEnabled: boolean;
  user: SessionUser | null;
  onNavigate: (next: AppRoute) => void;
  onOpenAuth: (tab?: 'client' | 'realtor' | 'admin') => void;
}

export function HomeAndCatalog({
  mode,
  route,
  states,
  cities,
  subLocations,
  featuredCities,
  categories,
  advertisements,
  articles,
  serviceLinks,
  adsenseEnabled,
  user,
  onNavigate,
  onOpenAuth,
}: HomeAndCatalogProps) {
  const exploreRoute = route.page === 'explore' ? route : undefined;
  const [stateId, setStateId] = useState(exploreRoute?.stateId || 'all');
  const [cityId, setCityId] = useState(exploreRoute?.cityId || 'all');
  const [subLocationId, setSubLocationId] = useState(exploreRoute?.subLocationId || 'all');
  const [localityQuery, setLocalityQuery] = useState(() => {
    if (exploreRoute?.subLocationId) {
      const found = subLocations.find((s) => s.id === exploreRoute.subLocationId);
      if (found) return found.name;
    }
    return '';
  });
  const [categoryId, setCategoryId] = useState(exploreRoute?.categoryId || 'all');
  const [configuration, setConfiguration] = useState(exploreRoute?.configuration || 'all');
  const [budgetRange, setBudgetRange] = useState(exploreRoute?.budgetRange || 'all');
  const [searchQuery, setSearchQuery] = useState(exploreRoute?.q || '');
  const [locationInput, setLocationInput] = useState(exploreRoute?.locationLabel || exploreRoute?.locality || '');
  const [selectedLocality, setSelectedLocality] = useState(exploreRoute?.locality || '');
  const [locationLat, setLocationLat] = useState<number | undefined>(exploreRoute?.lat);
  const [locationLng, setLocationLng] = useState<number | undefined>(exploreRoute?.lng);
  const [radiusKm, setRadiusKm] = useState<number>(exploreRoute?.radiusKm || 15);
  const [viewMode, setViewMode] = useState<'list' | 'map'>(exploreRoute?.view === 'map' ? 'map' : 'list');

  // Track whether user manually picked a valid City or Locality so Google Places never silently overwrites it
  const [manualCitySelected, setManualCitySelected] = useState<boolean>(
    Boolean(exploreRoute?.cityId && exploreRoute.cityId !== 'all')
  );
  const [manualLocalitySelected, setManualLocalitySelected] = useState<boolean>(
    Boolean(exploreRoute?.subLocationId && exploreRoute.subLocationId !== 'all')
  );
  const [pendingPlaceSync, setPendingPlaceSync] = useState<{
    placeLabel: string;
    stateId: string;
    cityId: string;
    cityName: string;
    subLocationId: string;
    subLocationName?: string;
  } | null>(null);

  const [listings, setListings] = useState<ListingPublicSummary[]>([]);
  const [totalListings, setTotalListings] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [sortBy, setSortBy] = useState<'latest' | 'price_asc' | 'price_desc' | 'area_desc'>('latest');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (route.page === 'explore') {
      const nextCity = route.cityId ? cities.find((c) => c.id === route.cityId) : undefined;
      const nextSub = route.subLocationId ? subLocations.find((s) => s.id === route.subLocationId) : undefined;
      setStateId(route.stateId || nextSub?.stateId || nextCity?.stateId || 'all');
      setCityId(route.cityId || nextSub?.cityId || 'all');
      setSubLocationId(route.subLocationId || 'all');
      setLocalityQuery(nextSub ? nextSub.name : '');
      setCategoryId(route.categoryId || 'all');
      setConfiguration(route.configuration || 'all');
      setBudgetRange(route.budgetRange || 'all');
      setSearchQuery(route.q || '');
      setLocationInput(route.locationLabel || route.locality || '');
      setSelectedLocality(route.locality || '');
      setLocationLat(route.lat);
      setLocationLng(route.lng);
      setRadiusKm(route.radiusKm || 15);
      if (route.view === 'map' || route.view === 'list') {
        setViewMode(route.view);
      }
      setPendingPlaceSync(null);
    }
  }, [route, cities, subLocations]);

  const filteredCitiesForDropdown =
    stateId === 'all' ? cities : cities.filter((c) => c.stateId === stateId);
  const filteredSubLocationsForDropdown =
    cityId !== 'all'
      ? subLocations.filter((s) => s.active && s.cityId === cityId)
      : stateId !== 'all'
      ? subLocations.filter((s) => s.active && s.stateId === stateId)
      : [];

  const activeStateObj = stateId !== 'all' ? states.find((st) => st.id === stateId) : undefined;
  const activeCityObj = cityId !== 'all' ? cities.find((c) => c.id === cityId) : undefined;
  const activeSubLocationObj =
    subLocationId !== 'all' ? subLocations.find((s) => s.id === subLocationId) : undefined;

  const handleStateFilterChange = (nextStateId: string) => {
    setStateId(nextStateId);
    setCityId('all');
    setSubLocationId('all');
    setLocalityQuery('');
    setManualCitySelected(false);
    setManualLocalitySelected(false);
    setPendingPlaceSync(null);
    if (mode === 'explore') {
      onNavigate({
        page: 'explore',
        stateId: nextStateId === 'all' ? undefined : nextStateId,
        categoryId: categoryId === 'all' ? undefined : categoryId,
        configuration: configuration === 'all' ? undefined : configuration,
        budgetRange: budgetRange === 'all' ? undefined : budgetRange,
        q: searchQuery || undefined,
        locality: selectedLocality || undefined,
        locationLabel: locationInput || undefined,
        lat: locationLat,
        lng: locationLng,
        radiusKm: locationLat !== undefined ? radiusKm : undefined,
        view: viewMode,
      });
    }
  };

  const handleCityFilterChange = (nextCityId: string) => {
    const matchedCity = nextCityId !== 'all' ? cities.find((c) => c.id === nextCityId) : undefined;
    const resolvedStateId = matchedCity ? matchedCity.stateId : stateId;
    setStateId(resolvedStateId);
    setCityId(nextCityId);
    // Clear previous locality selection when City changes so new city's localities load cleanly
    setSubLocationId('all');
    setLocalityQuery('');
    setManualCitySelected(nextCityId !== 'all');
    setManualLocalitySelected(false);
    setPendingPlaceSync(null);
    if (mode === 'explore') {
      onNavigate({
        page: 'explore',
        stateId: resolvedStateId === 'all' ? undefined : resolvedStateId,
        cityId: nextCityId === 'all' ? undefined : nextCityId,
        categoryId: categoryId === 'all' ? undefined : categoryId,
        configuration: configuration === 'all' ? undefined : configuration,
        budgetRange: budgetRange === 'all' ? undefined : budgetRange,
        q: searchQuery || undefined,
        locality: selectedLocality || undefined,
        locationLabel: locationInput || undefined,
        lat: locationLat,
        lng: locationLng,
        radiusKm: locationLat !== undefined ? radiusKm : undefined,
        view: viewMode,
      });
    }
  };

  const handleSubLocationFilterChange = (nextSubId: string) => {
    const matchedSub = nextSubId !== 'all' ? subLocations.find((s) => s.id === nextSubId) : undefined;
    const resolvedCityId = matchedSub ? matchedSub.cityId : cityId;
    const resolvedStateId = matchedSub ? matchedSub.stateId : stateId;
    setStateId(resolvedStateId);
    setCityId(resolvedCityId);
    setSubLocationId(nextSubId);
    setLocalityQuery(matchedSub ? matchedSub.name : '');
    setManualLocalitySelected(nextSubId !== 'all');
    setPendingPlaceSync(null);
    if (mode === 'explore') {
      onNavigate({
        page: 'explore',
        stateId: resolvedStateId === 'all' ? undefined : resolvedStateId,
        cityId: resolvedCityId === 'all' ? undefined : resolvedCityId,
        subLocationId: nextSubId === 'all' ? undefined : nextSubId,
        categoryId: categoryId === 'all' ? undefined : categoryId,
        configuration: configuration === 'all' ? undefined : configuration,
        budgetRange: budgetRange === 'all' ? undefined : budgetRange,
        q: searchQuery || undefined,
        locality: selectedLocality || undefined,
        locationLabel: locationInput || undefined,
        lat: locationLat,
        lng: locationLng,
        radiusKm: locationLat !== undefined ? radiusKm : undefined,
        view: viewMode,
      });
    }
  };

  useEffect(() => {
    setPage(1);
  }, [
    mode,
    stateId,
    cityId,
    subLocationId,
    localityQuery,
    categoryId,
    configuration,
    budgetRange,
    searchQuery,
    selectedLocality,
    locationInput,
    locationLat,
    locationLng,
    radiusKm,
    sortBy,
  ]);

  useEffect(() => {
    let active = true;
    const fetchListings = async () => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (mode === 'explore') {
          if (stateId !== 'all') params.set('stateId', stateId);
          if (cityId !== 'all') params.set('cityId', cityId);
          if (subLocationId !== 'all') params.set('subLocationId', subLocationId);
          if (categoryId !== 'all') params.set('categoryId', categoryId);
          if (configuration !== 'all') params.set('configuration', configuration);
          if (budgetRange !== 'all') params.set('budgetRange', budgetRange);
          if (searchQuery.trim()) params.set('q', searchQuery.trim());
          // Support typed locality query when no structured subLocationId is picked, or Google Place locality text
          const typedCityLocality = subLocationId === 'all' ? localityQuery.trim() : '';
          const effectiveLocality = selectedLocality || typedCityLocality || locationInput.trim();
          if (effectiveLocality) params.set('locality', effectiveLocality);
          if (locationLat !== undefined && locationLng !== undefined) {
            params.set('lat', String(locationLat));
            params.set('lng', String(locationLng));
            params.set('radiusKm', String(radiusKm));
          }
          params.set('sort', sortBy);
          params.set('page', String(page));
          params.set('limit', '12');
        }
        const qs = params.toString();
        const data = await apiRequest<{
          listings: ListingPublicSummary[];
          total?: number;
          page?: number;
          totalPages?: number;
        }>(`/api/listings${qs ? `?${qs}` : ''}`);
        if (active) {
          setListings(data.listings || []);
          setTotalListings(typeof data.total === 'number' ? data.total : (data.listings || []).length);
          setTotalPages(typeof data.totalPages === 'number' ? Math.max(1, data.totalPages) : 1);
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load properties.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void fetchListings();
    return () => {
      active = false;
    };
  }, [
    mode,
    stateId,
    cityId,
    subLocationId,
    localityQuery,
    categoryId,
    configuration,
    budgetRange,
    searchQuery,
    selectedLocality,
    locationInput,
    locationLat,
    locationLng,
    radiusKm,
    sortBy,
    page,
    user?.id,
    user?.mobileVerified,
  ]);

  const handlePlacePicked = (place: ResolvedPlaceLocation) => {
    const label = [place.locality, place.city, place.postalCode].filter(Boolean).join(', ') || place.fullAddress;
    setLocationInput(label);
    setSelectedLocality(place.locality || place.city || place.postalCode);
    setLocationLat(place.latitude);
    setLocationLng(place.longitude);

    // Match Google Place against Admin-managed Cities and active Sub-locations
    const lowerCity = (place.city || '').toLowerCase();
    const lowerLoc = (place.locality || '').toLowerCase();
    const lowerFull = (place.fullAddress || '').toLowerCase();

    let matchedCity = lowerCity
      ? cities.find(
          (c) =>
            c.name.toLowerCase() === lowerCity ||
            lowerCity.includes(c.name.toLowerCase()) ||
            c.name.toLowerCase().includes(lowerCity)
        )
      : undefined;

    if (!matchedCity && lowerFull) {
      matchedCity = cities.find((c) => lowerFull.includes(c.name.toLowerCase()));
    }

    let matchedSub = matchedCity && lowerLoc
      ? subLocations.find(
          (s) =>
            s.active &&
            s.cityId === matchedCity!.id &&
            (s.name.toLowerCase() === lowerLoc ||
              lowerLoc.includes(s.name.toLowerCase()) ||
              s.name.toLowerCase().includes(lowerLoc))
        )
      : undefined;

    if (!matchedSub && lowerLoc) {
      matchedSub = subLocations.find(
        (s) =>
          s.active &&
          (s.name.toLowerCase() === lowerLoc ||
            lowerLoc.includes(s.name.toLowerCase()))
      );
      if (matchedSub && !matchedCity) {
        matchedCity = cities.find((c) => c.id === matchedSub!.cityId);
      }
    }

    if (!matchedCity) {
      setPendingPlaceSync(null);
      return;
    }

    const nextCityId = matchedCity.id;
    const nextSubId = matchedSub ? matchedSub.id : 'all';

    // CRITICAL: Never silently overwrite a valid manually selected City or Locality without user confirmation
    const hasManualCityConflict =
      manualCitySelected && cityId !== 'all' && cityId !== nextCityId;
    const hasManualLocalityConflict =
      manualLocalitySelected &&
      subLocationId !== 'all' &&
      subLocationId !== nextSubId;

    if (hasManualCityConflict || hasManualLocalityConflict) {
      setPendingPlaceSync({
        placeLabel: label,
        stateId: matchedCity.stateId,
        cityId: nextCityId,
        cityName: matchedCity.name,
        subLocationId: nextSubId,
        subLocationName: matchedSub?.name,
      });
      return;
    }

    setPendingPlaceSync(null);
    setStateId(matchedCity.stateId);
    setCityId(nextCityId);
    setSubLocationId(nextSubId);
    setLocalityQuery(matchedSub ? matchedSub.name : '');
  };

  const applyPendingPlaceSync = () => {
    if (!pendingPlaceSync) return;
    setStateId(pendingPlaceSync.stateId);
    setCityId(pendingPlaceSync.cityId);
    setSubLocationId(pendingPlaceSync.subLocationId);
    setLocalityQuery(pendingPlaceSync.subLocationName || '');
    setManualCitySelected(true);
    setManualLocalitySelected(pendingPlaceSync.subLocationId !== 'all');
    const applied = pendingPlaceSync;
    setPendingPlaceSync(null);
    if (mode === 'explore') {
      onNavigate({
        page: 'explore',
        stateId: applied.stateId,
        cityId: applied.cityId,
        subLocationId: applied.subLocationId === 'all' ? undefined : applied.subLocationId,
        categoryId: categoryId === 'all' ? undefined : categoryId,
        configuration: configuration === 'all' ? undefined : configuration,
        budgetRange: budgetRange === 'all' ? undefined : budgetRange,
        q: searchQuery || undefined,
        locality: selectedLocality || undefined,
        locationLabel: locationInput || undefined,
        lat: locationLat,
        lng: locationLng,
        radiusKm: locationLat !== undefined ? radiusKm : undefined,
        view: viewMode,
      });
    }
  };

  const clearLocationFilter = () => {
    setLocationInput('');
    setSelectedLocality('');
    setLocationLat(undefined);
    setLocationLng(undefined);
    setRadiusKm(15);
    setPendingPlaceSync(null);
  };

  const resetAllFilters = () => {
    setStateId('all');
    setCityId('all');
    setSubLocationId('all');
    setLocalityQuery('');
    setCategoryId('all');
    setConfiguration('all');
    setBudgetRange('all');
    setSearchQuery('');
    setManualCitySelected(false);
    setManualLocalitySelected(false);
    clearLocationFilter();
    if (mode === 'explore') {
      onNavigate({ page: 'explore', view: viewMode });
    }
  };

  const submitSearchFilters = (targetView?: 'list' | 'map') => {
    // Resolve exact typed locality name to its Admin-managed subLocationId when available
    let resolvedSubId = subLocationId;
    if (resolvedSubId === 'all' && cityId !== 'all' && localityQuery.trim()) {
      const exactSub = subLocations.find(
        (s) =>
          s.active &&
          s.cityId === cityId &&
          s.name.toLowerCase() === localityQuery.trim().toLowerCase()
      );
      if (exactSub) {
        resolvedSubId = exactSub.id;
        setSubLocationId(exactSub.id);
      }
    }

    const nextView = targetView || viewMode;
    if (targetView) setViewMode(targetView);

    const typedLocalityFallback =
      resolvedSubId === 'all' && localityQuery.trim() ? localityQuery.trim() : undefined;

    if (cityId !== 'all') {
      const matchedCity = cities.find((c) => c.id === cityId);
      if (matchedCity) {
        setVoluntaryLocation(matchedCity.name, matchedCity.stateName);
      }
    }
    if (searchQuery.trim() || locationInput.trim() || localityQuery.trim()) {
      trackEvent('search_used', {
        metadata: {
          hasKeyword: searchQuery.trim() ? 1 : 0,
          hasLocation: locationInput.trim() || localityQuery.trim() ? 1 : 0,
        },
      });
    }
    if (
      stateId !== 'all' ||
      cityId !== 'all' ||
      resolvedSubId !== 'all' ||
      categoryId !== 'all' ||
      configuration !== 'all' ||
      budgetRange !== 'all'
    ) {
      trackEvent('filter_used', {
        metadata: {
          view: nextView,
        },
      });
    }

    onNavigate({
      page: 'explore',
      stateId: stateId === 'all' ? undefined : stateId,
      cityId: cityId === 'all' ? undefined : cityId,
      subLocationId: resolvedSubId === 'all' ? undefined : resolvedSubId,
      categoryId: categoryId === 'all' ? undefined : categoryId,
      configuration: configuration === 'all' ? undefined : configuration,
      budgetRange: budgetRange === 'all' ? undefined : budgetRange,
      q: searchQuery || undefined,
      locality: selectedLocality || typedLocalityFallback || locationInput.trim() || undefined,
      locationLabel: locationInput.trim() || undefined,
      lat: locationLat,
      lng: locationLng,
      radiusKm: locationLat !== undefined ? radiusKm : undefined,
      view: nextView,
    });
  };

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    submitSearchFilters('list');
  };

  if (mode === 'categories') {
    const liveCategories = categories.filter((cat) => (cat.publishedCount || 0) > 0);
    return (
      <section className="max-w-[1280px] mx-auto px-5 md:px-8 py-14 md:py-20">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-medium tracking-widest uppercase text-[#C8A96B] mb-2">
            Active Property Categories
          </p>
          <h1 className="text-3xl md:text-4xl font-semibold text-[#263B59] mb-3">
            Explore Properties by Category
          </h1>
          <p className="text-sm md:text-base text-[#78818C] leading-relaxed">
            Showing only property categories with active, admin-approved Live listings across India—updated automatically as inventory changes.
          </p>
        </div>

        {liveCategories.length === 0 ? (
          <div className="border border-[#E8EBEF] bg-[#F7F8FA] p-12 text-center space-y-3">
            <Building2 className="w-8 h-8 text-[#8295A9] mx-auto stroke-[1.5]" />
            <h2 className="text-lg font-semibold text-[#263B59]">No Live Categories Available Yet</h2>
            <p className="text-sm text-[#78818C] max-w-md mx-auto">
              Categories appear here automatically once genuine property listings are reviewed and published Live by our Admin team.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {liveCategories.map((cat, idx) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => onNavigate({ page: 'explore', categoryId: cat.id })}
                className="group text-left border border-[#E8EBEF] bg-white p-6 hover:border-[#263B59] transition-colors flex flex-col justify-between min-h-[156px]"
              >
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-mono text-[#8295A9] tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="font-mono tabular-nums font-medium text-[#263B59]">
                      {cat.publishedCount} {cat.publishedCount === 1 ? 'Live Property' : 'Live Properties'}
                    </span>
                  </div>
                  <h2 className="text-lg font-semibold text-[#263B59] mt-1 group-hover:text-[#C8A96B] transition-colors">
                    {cat.name}
                  </h2>
                  {cat.subcategories.length > 0 && (
                    <p className="text-xs text-[#78818C] mt-2 leading-relaxed">
                      {cat.subcategories.join(' · ')}
                    </p>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#263B59] mt-4">
                  Browse Live Listings <ArrowUpRight className="w-3.5 h-3.5" />
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
    );
  }

  if (mode === 'cities') {
    const priorityOrder = [
      'dombivli',
      'kalyan',
      'thane',
      'navi mumbai',
      'central mumbai',
      'western mumbai',
    ];
    const liveCities = [...cities]
      .filter((c) => c.publishedCount > 0)
      .sort((a, b) => {
        const idxA = priorityOrder.indexOf(a.name.trim().toLowerCase());
        const idxB = priorityOrder.indexOf(b.name.trim().toLowerCase());
        const rankA = idxA === -1 ? 999 : idxA;
        const rankB = idxB === -1 ? 999 : idxB;
        if (rankA !== rankB) return rankA - rankB;
        return a.name.localeCompare(b.name);
      });

    return (
      <section className="max-w-[1280px] mx-auto px-5 md:px-8 py-14 md:py-20">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-medium tracking-widest uppercase text-[#C8A96B] mb-2">
            Pan-India Active Markets
          </p>
          <h1 className="text-3xl md:text-4xl font-semibold text-[#263B59] mb-3">
            Active Property Cities Across India
          </h1>
          <p className="text-sm md:text-base text-[#78818C] leading-relaxed">
            Showing cities with verified, admin-approved Live listings—prioritizing MMR corridors followed by active Indian markets.
          </p>
        </div>

        {liveCities.length === 0 ? (
          <div className="border border-[#E8EBEF] bg-[#F7F8FA] p-12 text-center space-y-3">
            <MapPin className="w-8 h-8 text-[#8295A9] mx-auto stroke-[1.5]" />
            <h2 className="text-lg font-semibold text-[#263B59]">No Cities Have Live Properties Yet</h2>
            <p className="text-sm text-[#78818C] max-w-md mx-auto">
              Cities appear automatically once genuine property listings are approved and published Live by our Admin team.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {liveCities.map((city) => {
              const citySubs = subLocations.filter(
                (s) => s.active && s.cityId === city.id && s.publishedCount > 0
              );
              return (
                <div
                  key={city.id}
                  className="border border-[#E8EBEF] bg-white p-6 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs text-[#78818C] mb-2">
                      <span>{city.stateName}</span>
                      <span className="font-mono tabular-nums font-medium text-[#263B59]">
                        {city.publishedCount} {city.publishedCount === 1 ? 'Live Listing' : 'Live Listings'}
                      </span>
                    </div>
                    <h2 className="text-xl font-semibold text-[#263B59] mb-2">{city.name}</h2>
                    <p className="text-xs text-[#78818C] leading-relaxed mb-4">
                      {city.seoDescription}
                    </p>
                    {citySubs.length > 0 && (
                      <div className="mb-4 pt-3 border-t border-[#E8EBEF]">
                        <p className="text-[11px] font-medium uppercase tracking-wider text-[#8295A9] mb-2">
                          Active Localities ({citySubs.length})
                        </p>
                        <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs">
                          {citySubs.slice(0, 10).map((sub) => (
                            <button
                              key={sub.id}
                              type="button"
                              onClick={() =>
                                onNavigate({
                                  page: 'explore',
                                  stateId: city.stateId,
                                  cityId: city.id,
                                  subLocationId: sub.id,
                                })
                              }
                              className="text-[#263B59] hover:text-[#C8A96B] underline decoration-[#E8EBEF] underline-offset-4 transition-colors"
                            >
                              {sub.name} ({sub.publishedCount})
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="pt-4 border-t border-[#E8EBEF] flex items-center justify-between">
                    <span className={`text-xs font-medium ${city.openForRealtorRegistration ? 'text-[#26845B]' : 'text-[#78818C]'}`}>
                      {city.openForRealtorRegistration ? 'Realtor Registration Open' : 'Verified Market'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate({ page: 'explore', stateId: city.stateId, cityId: city.id })}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#263B59] hover:text-[#C8A96B]"
                    >
                      View City <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    );
  }

  return (
    <div>
      {/* HOMEPAGE HERO */}
      {mode === 'home' && (
        <section className="border-b border-[#E8EBEF] bg-white">
          <div className="max-w-[1280px] mx-auto px-5 md:px-8 py-12 lg:py-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center">
                <p className="text-xs font-medium tracking-widest uppercase text-[#C8A96B] mb-4">
                  Pan-India Editorial Property Discovery
                </p>
                <h1 className="text-3xl sm:text-4xl lg:text-[44px] font-semibold text-[#263B59] leading-[1.15] tracking-tight mb-5">
                  Find Your Next Property. Connect With The Right Realtor.
                </h1>
                <p className="text-base text-[#78818C] leading-relaxed max-w-xl mb-8">
                  Explore residential and commercial opportunities across India. Every listing is curated brand-neutral so buyers evaluate true architectural merit and connect directly with an approved local realtor.
                </p>
                <div className="flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: 'explore' })}
                    className="px-6 py-3 bg-[#263B59] text-white text-sm font-medium hover:bg-[#1c2d45] transition-colors whitespace-nowrap"
                  >
                    Explore Properties
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: 'realtor-register' })}
                    className="px-6 py-3 border border-[#E8EBEF] text-[#263B59] text-sm font-medium hover:border-[#263B59] transition-colors whitespace-nowrap"
                  >
                    Register as Realtor
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6 flex flex-col">
                <div className="relative flex-1 min-h-[300px] lg:min-h-[420px] overflow-hidden border border-[#E8EBEF]">
                  <ResilientImage
                    src="/src/assets/images/hero_indian_residence_1796357468619.jpg"
                    alt="Contemporary Indian luxury residence courtyard architecture"
                    className="w-full h-full object-cover"
                  />
                </div>
                <p className="text-xs text-[#78818C] mt-2.5 flex items-center justify-between">
                  <span className="font-serif italic">Curated Architectural Showcase · Pan-India Inventory</span>
                  <span>Brand-Neutral Listings</span>
                </p>
              </div>
            </div>

            {/* Full-Width Location & Property Search Bar Below Hero Split */}
            <form
              onSubmit={handleHeroSearch}
              className="mt-10 bg-[#F7F8FA] border border-[#E8EBEF] p-4 md:p-5 space-y-4"
            >
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Left Column: Google Places Search + State, Category, Budget */}
                <div className="lg:col-span-7 space-y-3.5">
                  <LocationAutocompleteInput
                    label="Location, Locality, Area or PIN Code (India)"
                    value={locationInput}
                    onChange={(txt) => {
                      setLocationInput(txt);
                      if (!txt.trim()) {
                        clearLocationFilter();
                      } else {
                        setSelectedLocality(txt.trim());
                        setLocationLat(undefined);
                        setLocationLng(undefined);
                      }
                    }}
                    onSelectPlace={handlePlacePicked}
                    onClear={clearLocationFilter}
                    placeholder="e.g. Palava Dombivli, Manpada, Baner Pune, 421201..."
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div>
                      <label className="block text-xs font-medium text-[#252B33] mb-1.5">State</label>
                      <select
                        value={stateId}
                        onChange={(e) => handleStateFilterChange(e.target.value)}
                        className="w-full h-11 bg-white border border-[#E8EBEF] px-3 text-sm text-[#252B33] focus:outline-none focus:border-[#263B59] transition-colors"
                      >
                        <option value="all">All States</option>
                        {states.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#252B33] mb-1.5">Category</label>
                      <select
                        value={categoryId}
                        onChange={(e) => setCategoryId(e.target.value)}
                        className="w-full h-11 bg-white border border-[#E8EBEF] px-3 text-sm text-[#252B33] focus:outline-none focus:border-[#263B59] transition-colors"
                      >
                        <option value="all">All Categories</option>
                        {categories.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {cat.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#252B33] mb-1.5">Budget</label>
                      <select
                        value={budgetRange}
                        onChange={(e) => setBudgetRange(e.target.value)}
                        className="w-full h-11 bg-white border border-[#E8EBEF] px-3 text-sm text-[#252B33] focus:outline-none focus:border-[#263B59] transition-colors"
                      >
                        <option value="all">Any Budget</option>
                        <option value="under-1cr">Under ₹1 Cr</option>
                        <option value="1cr-2.5cr">₹1 Cr – ₹2.5 Cr</option>
                        <option value="2.5cr-5cr">₹2.5 Cr – ₹5 Cr</option>
                        <option value="above-5cr">Above ₹5 Cr</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Right Column: City Dropdown with Searchable Locality / Sub-location Immediately Below */}
                <div className="lg:col-span-5 space-y-3.5">
                  <div>
                    <label htmlFor="hero-city-select" className="block text-xs font-medium text-[#252B33] mb-1.5">
                      City
                    </label>
                    <select
                      id="hero-city-select"
                      value={cityId}
                      onChange={(e) => handleCityFilterChange(e.target.value)}
                      className="w-full h-11 bg-white border border-[#E8EBEF] px-3 text-sm text-[#252B33] focus:outline-none focus:border-[#263B59] transition-colors"
                    >
                      <option value="all">All Active Cities</option>
                      {filteredCitiesForDropdown.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <LocalityAutocompleteInput
                    id="hero-locality-search"
                    label="Locality / Sub-location"
                    cityId={cityId}
                    cityName={activeCityObj?.name}
                    subLocations={subLocations}
                    selectedSubLocationId={subLocationId}
                    query={localityQuery}
                    onQueryChange={(txt) => setLocalityQuery(txt)}
                    onSelectSubLocation={(sub) => handleSubLocationFilterChange(sub ? sub.id : 'all')}
                  />
                </div>
              </div>

              {pendingPlaceSync && (
                <div className="border border-[#C8A96B]/60 bg-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[#252B33]">
                    Google Places matched{' '}
                    <strong className="text-[#263B59]">
                      {pendingPlaceSync.subLocationName
                        ? `${pendingPlaceSync.subLocationName}, ${pendingPlaceSync.cityName}`
                        : pendingPlaceSync.cityName}
                    </strong>
                    . Switch your selected City &amp; Locality filter?
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={applyPendingPlaceSync}
                      className="px-3 py-1 bg-[#263B59] text-white font-medium hover:bg-[#1c2d45]"
                    >
                      Update Filter
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingPlaceSync(null)}
                      className="px-3 py-1 border border-[#E8EBEF] text-[#78818C] hover:text-[#263B59]"
                    >
                      Keep Current
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-[#E8EBEF] flex flex-wrap items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => submitSearchFilters('map')}
                  className="h-11 px-5 border border-[#263B59] bg-white text-[#263B59] text-sm font-medium hover:bg-[#263B59] hover:text-white transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <MapIcon className="w-4 h-4 shrink-0" /> Explore on Map
                </button>
                <button
                  type="submit"
                  className="h-11 px-6 bg-[#263B59] text-white text-sm font-medium hover:bg-[#1c2d45] active:bg-[#152236] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <Search className="w-4 h-4 shrink-0" /> Search Properties
                </button>
              </div>
            </form>
          </div>
        </section>
      )}

      {/* EXPLORE FILTERS HEADER */}
      {mode === 'explore' && (
        <section className="border-b border-[#E8EBEF] bg-[#F7F8FA]">
          <div className="max-w-[1280px] mx-auto px-5 md:px-8 py-10 md:py-12">
            {/* Section Heading & OTP Verification Context */}
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 lg:gap-8 mb-8">
              <div className="max-w-2xl">
                <p className="text-xs font-medium tracking-widest uppercase text-[#C8A96B] mb-2">
                  {activeSubLocationObj
                    ? `${activeSubLocationObj.stateName} · ${activeSubLocationObj.cityName} · ${activeSubLocationObj.name}`
                    : activeCityObj
                    ? `${activeCityObj.stateName} · ${activeCityObj.name}`
                    : activeStateObj
                    ? `${activeStateObj.name} · Pan-India Inventory`
                    : 'Brand-Neutral Inventory'}
                </p>
                <h1 className="text-3xl md:text-4xl font-semibold text-[#263B59] tracking-tight leading-tight">
                  {activeSubLocationObj
                    ? `Properties in ${activeSubLocationObj.name}, ${activeSubLocationObj.cityName}`
                    : activeCityObj
                    ? `Properties in ${activeCityObj.name}, ${activeCityObj.stateName}`
                    : activeStateObj
                    ? `Approved Properties in ${activeStateObj.name}`
                    : 'Explore Approved Properties'}
                </h1>
                {(activeSubLocationObj?.seoDescription || activeCityObj?.seoDescription) && (
                  <p className="text-sm text-[#78818C] mt-2.5 leading-relaxed">
                    {activeSubLocationObj?.seoDescription || activeCityObj?.seoDescription}
                  </p>
                )}
              </div>
              <p className="text-sm text-[#78818C] leading-relaxed max-w-md lg:text-right">
                {user
                  ? 'Account active — select any listing to view its full dossier, pricing, top five amenities, and schedule a site visit.'
                  : 'Public listings display title, city, and category. Sign in with your BrokersAdda.in account to unlock full property dossiers.'}
              </p>
            </div>

            {/* Redesigned 3-Row Responsive Search Panel */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitSearchFilters();
              }}
              className="bg-white border border-[#E8EBEF] p-5 md:p-6 space-y-5"
            >
              {/* ROW 1: Google Places Search | City | Locality / Sub-location */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
                <div className="md:col-span-2 lg:col-span-1 min-w-0">
                  <LocationAutocompleteInput
                    label="Google Places Search (City, Locality, PIN or Address)"
                    value={locationInput}
                    onChange={(txt) => {
                      setLocationInput(txt);
                      if (!txt.trim()) {
                        clearLocationFilter();
                      } else {
                        setSelectedLocality(txt.trim());
                        setLocationLat(undefined);
                        setLocationLng(undefined);
                      }
                    }}
                    onSelectPlace={handlePlacePicked}
                    onClear={clearLocationFilter}
                    placeholder="e.g. Palava, Manpada, 421201, Baner Pune..."
                  />
                </div>

                <div className="min-w-0">
                  <label
                    htmlFor="explore-city-select"
                    className="block text-xs font-medium text-[#252B33] mb-1.5 truncate"
                  >
                    City
                  </label>
                  <select
                    id="explore-city-select"
                    aria-label="Filter by City"
                    value={cityId}
                    onChange={(e) => handleCityFilterChange(e.target.value)}
                    className="w-full h-11 px-3 text-sm text-[#252B33] border border-[#E8EBEF] bg-white focus:outline-none focus:border-[#263B59] transition-colors"
                  >
                    <option value="all">All Active Cities</option>
                    {filteredCitiesForDropdown.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>

                <div className="min-w-0">
                  <LocalityAutocompleteInput
                    id="explore-locality-search"
                    label="Locality / Sub-location"
                    cityId={cityId}
                    cityName={activeCityObj?.name}
                    subLocations={subLocations}
                    selectedSubLocationId={subLocationId}
                    query={localityQuery}
                    onQueryChange={(txt) => setLocalityQuery(txt)}
                    onSelectSubLocation={(sub) => handleSubLocationFilterChange(sub ? sub.id : 'all')}
                  />
                </div>
              </div>

              {/* ROW 2: State | Category | Configuration | Nearby Radius */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                <div className="min-w-0">
                  <label
                    htmlFor="explore-state-select"
                    className="block text-xs font-medium text-[#252B33] mb-1.5 truncate"
                  >
                    State
                  </label>
                  <select
                    id="explore-state-select"
                    aria-label="Filter by State"
                    value={stateId}
                    onChange={(e) => handleStateFilterChange(e.target.value)}
                    className="w-full h-11 px-3 text-sm text-[#252B33] border border-[#E8EBEF] bg-white focus:outline-none focus:border-[#263B59] transition-colors"
                  >
                    <option value="all">All States</option>
                    {states.map((st) => (
                      <option key={st.id} value={st.id}>{st.name}</option>
                    ))}
                  </select>
                </div>

                <div className="min-w-0">
                  <label
                    htmlFor="explore-category-select"
                    className="block text-xs font-medium text-[#252B33] mb-1.5 truncate"
                  >
                    Category
                  </label>
                  <select
                    id="explore-category-select"
                    aria-label="Filter by Category"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full h-11 px-3 text-sm text-[#252B33] border border-[#E8EBEF] bg-white focus:outline-none focus:border-[#263B59] transition-colors"
                  >
                    <option value="all">All Categories</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>{cat.name}</option>
                    ))}
                  </select>
                </div>

                <div className="min-w-0">
                  <label
                    htmlFor="explore-config-select"
                    className="block text-xs font-medium text-[#252B33] mb-1.5 truncate"
                  >
                    Configuration
                  </label>
                  <select
                    id="explore-config-select"
                    aria-label="Filter by Configuration"
                    value={configuration}
                    onChange={(e) => setConfiguration(e.target.value)}
                    className="w-full h-11 px-3 text-sm text-[#252B33] border border-[#E8EBEF] bg-white focus:outline-none focus:border-[#263B59] transition-colors"
                  >
                    <option value="all">Any Configuration</option>
                    <option value="1 bhk">1 BHK</option>
                    <option value="2 bhk">2 BHK</option>
                    <option value="3 bhk">3 BHK</option>
                    <option value="4 bhk">4 BHK / Villa</option>
                    <option value="office">Office Suite</option>
                    <option value="plot">Plot</option>
                  </select>
                </div>

                <div className="min-w-0">
                  <label
                    htmlFor="explore-radius-select"
                    className="block text-xs font-medium text-[#252B33] mb-1.5 truncate"
                  >
                    Nearby Radius
                  </label>
                  <select
                    id="explore-radius-select"
                    value={radiusKm}
                    onChange={(e) => setRadiusKm(Number(e.target.value))}
                    disabled={locationLat === undefined}
                    aria-label="Nearby Search Radius"
                    className="w-full h-11 px-3 text-sm text-[#252B33] border border-[#E8EBEF] bg-white disabled:bg-[#F7F8FA] disabled:text-[#8295A9] focus:outline-none focus:border-[#263B59] transition-colors"
                  >
                    <option value={5}>Within 5 km</option>
                    <option value={10}>Within 10 km</option>
                    <option value={15}>Within 15 km</option>
                    <option value={25}>Within 25 km</option>
                    <option value={50}>Within 50 km</option>
                  </select>
                </div>
              </div>

              {/* ROW 3: Budget | Keyword | Apply Search Button */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
                <div className="min-w-0">
                  <label
                    htmlFor="explore-budget-select"
                    className="block text-xs font-medium text-[#252B33] mb-1.5 truncate"
                  >
                    Budget
                  </label>
                  <select
                    id="explore-budget-select"
                    aria-label="Filter by Budget"
                    value={budgetRange}
                    onChange={(e) => setBudgetRange(e.target.value)}
                    className="w-full h-11 px-3 text-sm text-[#252B33] border border-[#E8EBEF] bg-white focus:outline-none focus:border-[#263B59] transition-colors"
                  >
                    <option value="all">Any Budget</option>
                    <option value="under-1cr">Under ₹1 Cr</option>
                    <option value="1cr-2.5cr">₹1 Cr – ₹2.5 Cr</option>
                    <option value="2.5cr-5cr">₹2.5 Cr – ₹5 Cr</option>
                    <option value="above-5cr">Above ₹5 Cr</option>
                  </select>
                </div>

                <div className="min-w-0">
                  <label
                    htmlFor="explore-keyword-input"
                    className="block text-xs font-medium text-[#252B33] mb-1.5 truncate"
                  >
                    Keyword
                  </label>
                  <input
                    id="explore-keyword-input"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Project title, type, or PIN..."
                    className="w-full h-11 px-3 text-sm text-[#252B33] placeholder:text-[#8295A9] border border-[#E8EBEF] bg-white focus:outline-none focus:border-[#263B59] transition-colors"
                  />
                </div>

                <div className="md:col-span-2 lg:col-span-1 min-w-0">
                  <button
                    type="submit"
                    className="w-full h-11 px-6 bg-[#263B59] text-white text-sm font-medium hover:bg-[#1c2d45] active:bg-[#152236] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <Search className="w-4 h-4 shrink-0" /> Apply Search
                  </button>
                </div>
              </div>

              {pendingPlaceSync && (
                <div className="border border-[#C8A96B]/60 bg-[#F7F8FA] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <span className="text-[#252B33]">
                    Google Places matched{' '}
                    <strong className="text-[#263B59]">
                      {pendingPlaceSync.subLocationName
                        ? `${pendingPlaceSync.subLocationName}, ${pendingPlaceSync.cityName}`
                        : pendingPlaceSync.cityName}
                    </strong>
                    . Switch your selected City &amp; Locality filter?
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={applyPendingPlaceSync}
                      className="px-3.5 py-1.5 bg-[#263B59] text-white text-xs font-medium hover:bg-[#1c2d45] transition-colors whitespace-nowrap"
                    >
                      Update Filter
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingPlaceSync(null)}
                      className="px-3.5 py-1.5 border border-[#E8EBEF] bg-white text-[#78818C] text-xs font-medium hover:text-[#263B59] transition-colors whitespace-nowrap"
                    >
                      Keep Current
                    </button>
                  </div>
                </div>
              )}

              {/* Quick Locality Links when browsing a specific City */}
              {activeCityObj && filteredSubLocationsForDropdown.length > 0 && (
                <div className="pt-4 border-t border-[#E8EBEF] flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                  <span className="text-[#8295A9] font-medium">Localities in {activeCityObj.name}:</span>
                  <button
                    type="button"
                    onClick={() => handleSubLocationFilterChange('all')}
                    className={
                      subLocationId === 'all'
                        ? 'text-[#263B59] font-semibold underline underline-offset-4'
                        : 'text-[#78818C] hover:text-[#263B59] transition-colors'
                    }
                  >
                    All {activeCityObj.name}
                  </button>
                  {filteredSubLocationsForDropdown.map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => handleSubLocationFilterChange(sub.id)}
                      className={
                        subLocationId === sub.id
                          ? 'text-[#263B59] font-semibold underline underline-offset-4'
                          : 'text-[#78818C] hover:text-[#263B59] transition-colors'
                      }
                    >
                      {sub.name}
                      {sub.publishedCount > 0 ? ` (${sub.publishedCount})` : ''}
                    </button>
                  ))}
                </div>
              )}

              {/* Active Filters Utility Strip (Location Status & Reset All) */}
              {(stateId !== 'all' ||
                cityId !== 'all' ||
                subLocationId !== 'all' ||
                localityQuery ||
                categoryId !== 'all' ||
                configuration !== 'all' ||
                budgetRange !== 'all' ||
                searchQuery ||
                locationInput ||
                locationLat !== undefined ||
                selectedLocality) && (
                <div className="pt-3.5 border-t border-[#E8EBEF] flex flex-wrap items-center justify-between gap-3 text-xs text-[#78818C]">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    {(locationLat !== undefined || selectedLocality) ? (
                      <span className="inline-flex items-center gap-1.5 text-[#263B59]">
                        <MapPin className="w-3.5 h-3.5 text-[#C8A96B] shrink-0" />
                        {locationLat !== undefined
                          ? `Showing properties within ${radiusKm} km of ${locationInput || selectedLocality}`
                          : `Filtering location: "${selectedLocality}"`}
                      </span>
                    ) : (
                      <span>Active search filters applied</span>
                    )}
                    {(locationLat !== undefined || selectedLocality) && (
                      <button
                        type="button"
                        onClick={clearLocationFilter}
                        className="text-xs font-medium text-[#263B59] underline underline-offset-2 hover:text-[#C8A96B] transition-colors"
                      >
                        Clear Location
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="text-xs font-medium text-[#78818C] hover:text-[#263B59] underline underline-offset-2 transition-colors whitespace-nowrap"
                  >
                    Reset All Filters
                  </button>
                </div>
              )}
            </form>
          </div>
        </section>
      )}

      {/* LATEST / FILTERED EDITORIAL LISTINGS */}
      <section className="max-w-[1280px] mx-auto px-5 md:px-8 py-14 md:py-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <p className="text-xs font-medium tracking-widest uppercase text-[#C8A96B] mb-1.5">
              {mode === 'home' ? 'Curated Folio' : 'Filtered Results'}
            </p>
            <h2 className="text-2xl md:text-3xl font-semibold text-[#263B59]">
              {mode === 'home'
                ? 'Latest Approved Listings'
                : `${totalListings} Approved ${totalListings === 1 ? 'Property' : 'Properties'}`}
            </h2>
          </div>
          {mode === 'home' ? (
            <div className="flex items-center gap-4 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => onNavigate({ page: 'explore', view: 'map' })}
                className="text-sm font-medium text-[#78818C] hover:text-[#263B59] inline-flex items-center gap-1.5"
              >
                <MapIcon className="w-4 h-4 text-[#C8A96B]" /> Map View
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ page: 'explore', view: 'list' })}
                className="text-sm font-medium text-[#263B59] hover:text-[#C8A96B] inline-flex items-center gap-1"
              >
                View All Properties <ArrowUpRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
              <select
                aria-label="Sort listings"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'latest' | 'price_asc' | 'price_desc' | 'area_desc')}
                className="h-9 px-3 text-xs border border-[#E8EBEF] bg-white text-[#252B33] focus:outline-none focus:border-[#263B59]"
              >
                <option value="latest">Sort: Latest Published</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="area_desc">Area: Largest First</option>
              </select>
              <div
                role="group"
                aria-label="Results display mode"
                className="inline-flex border border-[#E8EBEF] bg-[#F7F8FA] p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium transition-colors ${
                    viewMode === 'list'
                      ? 'bg-[#263B59] text-white'
                      : 'text-[#78818C] hover:text-[#263B59]'
                  }`}
                >
                  <List className="w-3.5 h-3.5" /> List View
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('map')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium transition-colors ${
                    viewMode === 'map'
                      ? 'bg-[#263B59] text-white'
                      : 'text-[#78818C] hover:text-[#263B59]'
                  }`}
                >
                  <MapIcon className="w-3.5 h-3.5" /> Map View
                </button>
              </div>
            </div>
          )}
        </div>

        {(user?.role === 'super_admin' || user?.role === 'admin') && (
          <div className="mb-8 border border-[#C8A96B]/50 bg-[#F7F8FA] px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-[#252B33]">
              <strong className="text-[#263B59]">Admin Notice:</strong> Public pages only show <em>Published</em> listings. Newly imported projects stay in <strong>Pending Review</strong> until you approve and publish them.
            </p>
            <button
              type="button"
              onClick={() => onNavigate({ page: 'admin-dashboard' })}
              className="px-4 py-1.5 bg-[#263B59] text-white text-xs font-medium whitespace-nowrap self-start sm:self-auto hover:bg-[#1c2d45]"
            >
              Review Pending Projects →
            </button>
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {[1, 2, 3].map((i) => (
              <div key={i} className="border border-[#E8EBEF] bg-white animate-pulse">
                <div className="aspect-[4/3] bg-[#F7F8FA]" />
                <div className="p-6 space-y-3">
                  <div className="h-3 w-28 bg-[#E8EBEF]" />
                  <div className="h-5 w-full bg-[#E8EBEF]" />
                  <div className="h-4 w-36 bg-[#F7F8FA]" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="border border-red-200 bg-red-50 p-6 text-sm text-red-700">{error}</div>
        ) : listings.length === 0 ? (
          <div className="border border-[#E8EBEF] bg-[#F7F8FA] p-12 text-center">
            <SlidersHorizontal className="w-8 h-8 text-[#8295A9] mx-auto mb-3 stroke-[1.5]" />
            <h3 className="text-lg font-semibold text-[#263B59] mb-1">No properties match your current filters</h3>
            <p className="text-sm text-[#78818C] mb-5">
              Try broadening your city, locality, category, or configuration filters to discover available Pan-India listings.
            </p>
            <button
              type="button"
              onClick={resetAllFilters}
              className="px-5 py-2.5 bg-[#263B59] text-white text-xs font-medium"
            >
              Clear All Filters
            </button>
          </div>
        ) : mode === 'explore' && viewMode === 'map' ? (
          <PropertyMapView
            listings={listings}
            searchCenter={
              locationLat !== undefined && locationLng !== undefined
                ? {
                    lat: locationLat,
                    lng: locationLng,
                    label: locationInput || selectedLocality || undefined,
                  }
                : undefined
            }
            onSelectListing={(id) => onNavigate({ page: 'property', id })}
            onReturnToList={() => setViewMode('list')}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {listings.map((item) => (
              <article
                key={item.id}
                onClick={() => onNavigate({ page: 'property', id: item.id })}
                className="group cursor-pointer border border-[#E8EBEF] bg-white flex flex-col justify-between transition-colors hover:border-[#263B59]/40"
              >
                <div>
                  <div className="aspect-[4/3] overflow-hidden bg-[#F7F8FA]">
                    <ResilientImage
                      src={item.mainImage}
                      alt={`${item.title} in ${item.cityName}`}
                      fallbackTitle={item.title}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </div>
                  <div className="p-6 pb-4">
                    {/* Clean unboxed metadata (zero pills) */}
                    <div className="flex items-center flex-wrap gap-2 text-xs text-[#78818C] mb-2.5">
                      <span>{item.subLocationName ? `${item.subLocationName}, ${item.cityName}` : item.cityName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.categoryName}</span>
                      {item.distanceKm !== undefined && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-[#263B59]">~{item.distanceKm} km</span>
                        </>
                      )}
                    </div>
                    <h3 className="text-lg font-semibold text-[#263B59] leading-snug group-hover:text-[#1b2b42]">
                      {item.title}
                    </h3>
                    {item.maskedReraNumbers && item.maskedReraNumbers.length > 0 && (
                      <p className="mt-2 text-[11px] font-mono text-[#78818C] tracking-wide">
                        MahaRERA: {item.maskedReraNumbers[0]}
                        {item.maskedReraNumbers.length > 1 ? ` (+${item.maskedReraNumbers.length - 1})` : ''}
                      </p>
                    )}
                  </div>
                </div>

                <div className="px-6 py-4 border-t border-[#E8EBEF] flex items-center justify-between text-xs">
                  {item.isLocked ? (
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#263B59]">
                      <Lock className="w-3.5 h-3.5 text-[#C8A96B]" /> Login to View Details
                    </span>
                  ) : (
                    <span className="font-medium text-[#26845B]">Unlocked · View Full Dossier</span>
                  )}
                  <ArrowUpRight className="w-4 h-4 text-[#8295A9] group-hover:text-[#263B59] transition-colors" />
                </div>
              </article>
            ))}
          </div>
        )}
        {mode === 'explore' && !loading && totalPages > 1 && viewMode === 'list' && (
          <div className="mt-10 pt-6 border-t border-[#E8EBEF] flex items-center justify-between text-xs">
            <span className="text-[#78818C] font-mono tabular-nums">
              Page {page} of {totalPages} ({totalListings} properties)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3.5 py-2 border border-[#E8EBEF] bg-white text-[#263B59] font-medium disabled:opacity-40 hover:border-[#263B59]"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3.5 py-2 border border-[#E8EBEF] bg-white text-[#263B59] font-medium disabled:opacity-40 hover:border-[#263B59]"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>

      {/* EXPLORE PAGE BANNER AD */}
      {mode === 'explore' && (
        <div className="max-w-[1280px] mx-auto px-5 md:px-8 pb-14">
          <AdSlot position="Listing Page Banner" advertisements={advertisements} adsenseEnabled={adsenseEnabled} />
        </div>
      )}

      {/* HOMEPAGE EDITORIAL SECTIONS */}
      {mode === 'home' && (
        <>
          {/* FEATURED CITIES (Dynamic based on published inventory) */}
          <section className="bg-[#F7F8FA] border-y border-[#E8EBEF]">
            <div className="max-w-[1280px] mx-auto px-5 md:px-8 py-14 md:py-16">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
                <div>
                  <p className="text-xs font-medium tracking-widest uppercase text-[#C8A96B] mb-1.5">
                    Active Markets
                  </p>
                  <h2 className="text-2xl md:text-3xl font-semibold text-[#263B59]">
                    Featured Cities with Verified Inventory
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate({ page: 'cities' })}
                  className="text-sm font-medium text-[#263B59] hover:text-[#C8A96B] inline-flex items-center gap-1 self-start sm:self-auto"
                >
                  All Cities <ArrowUpRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {featuredCities.map((city) => (
                  <button
                    key={city.id}
                    type="button"
                    onClick={() => onNavigate({ page: 'explore', stateId: city.stateId, cityId: city.id })}
                    className="group bg-white border border-[#E8EBEF] p-6 text-left hover:border-[#263B59] transition-colors"
                  >
                    <div className="flex items-center justify-between text-xs text-[#78818C] mb-3">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#C8A96B]" /> {city.stateName}
                      </span>
                      <span className="font-mono tabular-nums text-[#263B59] font-medium">
                        {city.publishedCount} {city.publishedCount === 1 ? 'Property' : 'Properties'}
                      </span>
                    </div>
                    <h3 className="text-lg font-semibold text-[#263B59] group-hover:text-[#C8A96B] transition-colors">
                      {city.name}
                    </h3>
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* HOMEPAGE LEADERBOARD ADVERTISEMENT */}
          <section className="max-w-[1280px] mx-auto px-5 md:px-8 pt-14">
            <AdSlot position="Homepage Leaderboard" advertisements={advertisements} adsenseEnabled={adsenseEnabled} />
          </section>

          {/* FEATURED PROPERTY CATEGORIES INDEX */}
          <section className="max-w-[1280px] mx-auto px-5 md:px-8 py-14 md:py-16">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
              <div>
                <p className="text-xs font-medium tracking-widest uppercase text-[#C8A96B] mb-1.5">
                  Across Residential & Commercial
                </p>
                <h2 className="text-2xl md:text-3xl font-semibold text-[#263B59]">
                  Property Categories
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate({ page: 'categories' })}
                className="text-sm font-medium text-[#263B59] hover:text-[#C8A96B] inline-flex items-center gap-1 self-start sm:self-auto"
              >
                Explore Directory <ArrowUpRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 border-t border-l border-[#E8EBEF]">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onNavigate({ page: 'explore', categoryId: cat.id })}
                  className="border-r border-b border-[#E8EBEF] p-5 text-left hover:bg-[#F7F8FA] transition-colors flex flex-col justify-between min-h-[96px]"
                >
                  <Building2 className="w-4 h-4 text-[#8295A9] stroke-[1.5]" />
                  <span className="text-sm font-medium text-[#263B59] mt-3">{cat.name}</span>
                </button>
              ))}
            </div>
          </section>

          {/* PROPERTY INSIGHTS (EDITORIAL MAGAZINE) */}
          <section className="bg-[#F7F8FA] border-t border-[#E8EBEF]">
            <div className="max-w-[1280px] mx-auto px-5 md:px-8 py-14 md:py-16">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
                <div>
                  <p className="text-xs font-medium tracking-widest uppercase text-[#C8A96B] mb-1.5">
                    Editorial Journal
                  </p>
                  <h2 className="text-2xl md:text-3xl font-semibold text-[#263B59]">
                    Property Insights & Buying Guides
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate({ page: 'insights' })}
                  className="text-sm font-medium text-[#263B59] hover:text-[#C8A96B] inline-flex items-center gap-1 self-start sm:self-auto"
                >
                  Read All Articles <ArrowUpRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {articles.slice(0, 3).map((article) => (
                  <article
                    key={article.id}
                    onClick={() => onNavigate({ page: 'insights', articleSlug: article.slug })}
                    className="group cursor-pointer bg-white border border-[#E8EBEF] flex flex-col justify-between hover:border-[#263B59]/40 transition-colors"
                  >
                    <div>
                      <div className="aspect-[4/3] overflow-hidden bg-[#F7F8FA]">
                        <ResilientImage
                          src={article.featuredImage}
                          alt={article.title}
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      </div>
                      <div className="p-6">
                        <div className="flex items-center gap-2 text-xs text-[#78818C] mb-2">
                          <span className="text-[#C8A96B] font-medium">{article.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{article.publicationDate}</span>
                        </div>
                        <h3 className="text-lg font-semibold text-[#263B59] leading-snug mb-2.5 group-hover:text-[#1c2d45]">
                          {article.title}
                        </h3>
                        <p className="text-xs text-[#78818C] leading-relaxed">
                          {article.shortSummary}
                        </p>
                      </div>
                    </div>
                    <div className="px-6 py-3.5 border-t border-[#E8EBEF] flex items-center justify-between text-xs text-[#263B59] font-medium">
                      <span className="inline-flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5 text-[#8295A9]" /> Read Article
                      </span>
                      <span>{article.author.split(',')[0]}</span>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>

          {/* MORE SERVICES FOR YOUR PROPERTY (STRICTLY LOGGED-IN USERS ONLY) */}
          {user && serviceLinks.length > 0 && (
            <section className="max-w-[1280px] mx-auto px-5 md:px-8 py-14 border-t border-[#E8EBEF]">
              <div className="mb-8">
                <p className="text-xs font-medium tracking-widest uppercase text-[#C8A96B] mb-1.5">
                  Member Benefits
                </p>
                <h2 className="text-2xl font-semibold text-[#263B59]">
                  More Services for Your Property
                </h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {serviceLinks.map((srv) => (
                  <a
                    key={srv.id}
                    href={srv.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group border border-[#E8EBEF] bg-white p-6 hover:border-[#263B59] transition-colors flex flex-col justify-between"
                  >
                    <div>
                      <h3 className="text-base font-semibold text-[#263B59] mb-2 group-hover:text-[#C8A96B] transition-colors">
                        {srv.title}
                      </h3>
                      <p className="text-xs text-[#78818C] leading-relaxed mb-4">
                        {srv.description}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#263B59]">
                      Explore Service <ExternalLink className="w-3.5 h-3.5" />
                    </span>
                  </a>
                ))}
              </div>
            </section>
          )}

          {/* SUBTLE REALTOR INVITATION BAND (WHEN LOGGED OUT) */}
          {!user && (
            <section className="max-w-[1280px] mx-auto px-5 md:px-8 py-14">
              <div className="border border-[#E8EBEF] bg-[#F7F8FA] p-8 md:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="max-w-2xl">
                  <p className="text-xs font-medium tracking-widest uppercase text-[#C8A96B] mb-2">
                    For Accredited Realtors & Brokers
                  </p>
                  <h2 className="text-2xl font-semibold text-[#263B59] mb-2">
                    Protect Your Property Marketing & Client Relationships
                  </h2>
                  <p className="text-sm text-[#78818C] leading-relaxed">
                    BrokersAdda.in showcases your curated inventory in an editorial brand-neutral format—ensuring verified buyers connect directly with you rather than bypassing your advisory work.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: 'realtor-register' })}
                    className="px-6 py-3 bg-[#263B59] text-white text-sm font-medium hover:bg-[#1c2d45] transition-colors whitespace-nowrap"
                  >
                    Register as Realtor
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('client')}
                    className="px-6 py-3 bg-white border border-[#E8EBEF] text-[#263B59] text-sm font-medium hover:border-[#263B59] transition-colors whitespace-nowrap"
                  >
                    Buyer Login / Register
                  </button>
                </div>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
