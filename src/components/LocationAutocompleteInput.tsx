/// <reference types="google.maps" />
import React, { useEffect, useRef, useState } from 'react';
import { APILoadingStatus, useApiLoadingStatus, useMapsLibrary } from '@vis.gl/react-google-maps';
import { Loader2, MapPin, RefreshCw, Search, X } from 'lucide-react';
import type { PlaceSuggestion, ResolvedPlaceLocation } from '../types/domain.ts';
import { apiRequest } from '../lib/api.ts';

const HAS_MAPS_JS_KEY = Boolean((import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim());
const GMP_ATTRIBUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';

function generateSessionToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sess-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function extractIndianPinCode(address?: string): string {
  if (!address) return '';
  const match = address.match(/\b([1-9]\d{5})\b/);
  return match ? match[1] : '';
}

function findJsAddressComponent(
  components: google.maps.places.AddressComponent[] | null | undefined,
  preferredTypes: string[]
): string {
  if (!Array.isArray(components)) return '';
  for (const targetType of preferredTypes) {
    const match = components.find((comp) => Array.isArray(comp.types) && comp.types.includes(targetType));
    if (match?.longText) return match.longText.trim();
  }
  return '';
}

function formatReadablePlacesError(err: unknown, mapsSdkGlobalError?: string | null): string {
  if (mapsSdkGlobalError) {
    return mapsSdkGlobalError;
  }

  const typed = err as (Error & { status?: number; code?: string }) | null;
  const rawMsg = typed?.message || (typeof err === 'string' ? err : '');
  const code = typed?.code || '';
  const status = typed?.status;

  if (
    status === 429 ||
    code === 'RESOURCE_EXHAUSTED' ||
    /RESOURCE_EXHAUSTED|OverQuotaMapError|QuotaExceeded|OVER_QUERY_LIMIT|rate limit/i.test(rawMsg)
  ) {
    return 'Google Places API quota or rate limit reached. Please wait a moment and click Retry.';
  }

  if (
    code === 'API_KEY_HTTP_REFERRER_BLOCKED' ||
    /RefererNotAllowedMapError|HTTP_REFERRER|referer|referrer/i.test(rawMsg)
  ) {
    return 'Google API key HTTP referrer restriction blocked this domain. Allow both the AI Studio preview host and https://brokersadda.in/* in Google Cloud Console.';
  }

  if (code === 'BILLING_DISABLED' || /BillingNotEnabledMapError|BILLING_DISABLED|billing/i.test(rawMsg)) {
    return 'Google Cloud billing is not enabled for the configured Google Maps Platform project.';
  }

  if (
    code === 'SERVICE_DISABLED' ||
    code === 'PERMISSION_DENIED' ||
    /ApiNotActivatedMapError|PERMISSION_DENIED|REQUEST_DENIED|has not been used|not enabled/i.test(rawMsg)
  ) {
    return rawMsg && !/^Load failed$/i.test(rawMsg)
      ? rawMsg
      : 'Places API (New) or Maps JavaScript API is not enabled or permitted for this API key.';
  }

  if (code === 'API_KEY_INVALID' || /InvalidKeyMapError|API_KEY_INVALID|API key not valid/i.test(rawMsg)) {
    return 'Configured Google Maps / Places API key is invalid or revoked.';
  }

  if (/^(Load failed|Failed to fetch|NetworkError|TypeError: Load failed)/i.test(rawMsg.trim())) {
    return 'Network request to Google Places was interrupted (browser could not reach the API endpoint). Check connectivity and click Retry.';
  }

  if (rawMsg) {
    return rawMsg;
  }

  return 'Unable to reach Google Places API right now. Check API key configuration and click Retry.';
}

interface InternalSuggestion extends PlaceSuggestion {
  source: 'js-sdk' | 'server-proxy';
  rawPrediction?: google.maps.places.PlacePrediction;
}

interface LocationAutocompleteInputProps {
  value: string;
  onChange: (text: string) => void;
  onSelectPlace: (place: ResolvedPlaceLocation) => void;
  onClear?: () => void;
  placeholder?: string;
  label?: string;
  helperText?: string;
  compact?: boolean;
  icon?: 'pin' | 'search';
  biasCenter?: { latitude: number; longitude: number; radiusMeters?: number };
  disabled?: boolean;
}

/**
 * Isolated hook bridge so useMapsLibrary('places') & useApiLoadingStatus()
 * only run when mounted inside App's root <APIProvider>.
 */
function PlacesLibraryObserver({
  onLibraryChange,
  onStatusChange,
}: {
  onLibraryChange: (lib: google.maps.PlacesLibrary | null) => void;
  onStatusChange: (status: APILoadingStatus) => void;
}) {
  const placesLib = useMapsLibrary('places');
  const apiStatus = useApiLoadingStatus();

  useEffect(() => {
    onLibraryChange(placesLib);
  }, [placesLib, onLibraryChange]);

  useEffect(() => {
    onStatusChange(apiStatus);
  }, [apiStatus, onStatusChange]);

  return null;
}

export function LocationAutocompleteInput({
  value,
  onChange,
  onSelectPlace,
  onClear,
  placeholder = 'Search city, locality, area, PIN code or address in India...',
  label,
  helperText,
  compact = false,
  icon = 'pin',
  biasCenter,
  disabled = false,
}: LocationAutocompleteInputProps) {
  const [placesLib, setPlacesLib] = useState<google.maps.PlacesLibrary | null>(null);
  const [mapsApiStatus, setMapsApiStatus] = useState<APILoadingStatus | null>(null);
  const [mapsGlobalError, setMapsGlobalError] = useState<string | null>(null);

  const [suggestions, setSuggestions] = useState<InternalSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const jsSessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const proxySessionTokenRef = useRef<string>(generateSessionToken());
  const lastFetchedKeyRef = useRef<string | null>(null);
  const skipNextFetchRef = useRef<boolean>(false);
  const requestSeqRef = useRef<number>(0);

  // Store object/callback props in refs to enforce primitive-only useEffect dependencies
  const biasCenterRef = useRef(biasCenter);
  biasCenterRef.current = biasCenter;
  const placesLibRef = useRef(placesLib);
  placesLibRef.current = placesLib;
  const mapsGlobalErrorRef = useRef(mapsGlobalError);
  mapsGlobalErrorRef.current = mapsGlobalError;

  const biasKey = biasCenter
    ? `${biasCenter.latitude.toFixed(4)},${biasCenter.longitude.toFixed(4)},${biasCenter.radiusMeters || 35000}`
    : '';
  const placesReady = Boolean(placesLib?.AutocompleteSuggestion?.fetchAutocompleteSuggestions);
  const sdkFailed =
    mapsApiStatus === APILoadingStatus.FAILED || mapsApiStatus === APILoadingStatus.AUTH_FAILURE;

  // Listen to global Maps JS API diagnostic errors captured in main.tsx
  useEffect(() => {
    const onMapsError = (evt: Event) => {
      const detail = (evt as CustomEvent<{ code?: string; message?: string }>).detail;
      if (detail?.message) {
        setMapsGlobalError(detail.message);
      }
    };
    window.addEventListener('gmp-maps-error', onMapsError);
    return () => window.removeEventListener('gmp-maps-error', onMapsError);
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced Google Places Autocomplete (New):
  // Primary: Maps JavaScript API importLibrary("places") -> AutocompleteSuggestion.fetchAutocompleteSuggestions
  // Secondary fallback: Server proxy /api/places/autocomplete (only if Maps JS SDK unavailable/blocked on host)
  useEffect(() => {
    if (disabled) return;
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }

    const trimmed = value.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setOpen(false);
      setStatusError(null);
      lastFetchedKeyRef.current = null;
      return;
    }

    const requestKey = `${trimmed}::${biasKey}::${retryNonce}::${placesReady ? 'js' : 'proxy'}`;
    if (lastFetchedKeyRef.current === requestKey) {
      return;
    }

    let cancelled = false;
    const seq = ++requestSeqRef.current;

    const timer = window.setTimeout(async () => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;
      setLoading(true);
      setStatusError(null);

      const currentBias = biasCenterRef.current;
      const lib = placesLibRef.current;
      let jsSdkError: unknown = null;

      // 1. Primary path: Modern Maps JavaScript API (importLibrary("places"))
      if (lib?.AutocompleteSuggestion?.fetchAutocompleteSuggestions && !sdkFailed) {
        try {
          if (!jsSessionTokenRef.current && lib.AutocompleteSessionToken) {
            jsSessionTokenRef.current = new lib.AutocompleteSessionToken();
          }

          const jsRequest: google.maps.places.AutocompleteRequest = {
            input: trimmed,
            includedRegionCodes: ['in'],
            region: 'in',
            language: 'en',
            ...(jsSessionTokenRef.current ? { sessionToken: jsSessionTokenRef.current } : {}),
            ...(currentBias &&
            Number.isFinite(currentBias.latitude) &&
            Number.isFinite(currentBias.longitude)
              ? {
                  locationBias: {
                    center: { lat: currentBias.latitude, lng: currentBias.longitude },
                    radius: Math.max(500, Math.min(50000, currentBias.radiusMeters || 35000)),
                  },
                }
              : {}),
          };
          (jsRequest as unknown as Record<string, unknown>).internalUsageAttributionIds = [
            GMP_ATTRIBUTION_ID,
          ];

          const { suggestions: rawSuggestions } =
            await lib.AutocompleteSuggestion.fetchAutocompleteSuggestions(jsRequest);

          if (cancelled || seq !== requestSeqRef.current) return;

          const mapped: InternalSuggestion[] = (rawSuggestions || [])
            .filter((s) => Boolean(s.placePrediction?.placeId))
            .map((s) => {
              const pred = s.placePrediction!;
              const description = pred.text?.text || pred.text?.toString() || '';
              const mainText =
                pred.mainText?.text ||
                description.split(',')[0]?.trim() ||
                description;
              const secondaryText =
                pred.secondaryText?.text ||
                description.split(',').slice(1).join(',').trim();
              return {
                placeId: pred.placeId,
                description,
                mainText,
                secondaryText,
                types: Array.isArray(pred.types) ? pred.types : [],
                source: 'js-sdk' as const,
                rawPrediction: pred,
              };
            });

          setSuggestions(mapped);
          setActiveIndex(-1);
          setOpen(true);
          setLoading(false);
          return;
        } catch (err) {
          jsSdkError = err;
          console.error('[GooglePlaces][JS SDK] Autocomplete error:', err);
          const errMsg = err instanceof Error ? err.message : String(err);
          if (/RESOURCE_EXHAUSTED|OverQuota|QuotaExceeded|OVER_QUERY_LIMIT/i.test(errMsg)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
            if (!cancelled && seq === requestSeqRef.current) {
              setSuggestions([]);
              setStatusError(formatReadablePlacesError(err, mapsGlobalErrorRef.current));
              setOpen(true);
              setLoading(false);
            }
            return;
          }
          // Fall through ONCE to server proxy if JS SDK failed due to referrer/loader issue
        }
      }

      // 2. Fallback path: Repaired Server-Side Places API (New) Proxy (never dummy data)
      try {
        const res = await apiRequest<{
          suggestions: PlaceSuggestion[];
          configured?: boolean;
        }>('/api/places/autocomplete', {
          method: 'POST',
          body: {
            input: trimmed,
            sessionToken: proxySessionTokenRef.current,
            ...(currentBias ? { biasCenter: currentBias } : {}),
          },
        });

        if (cancelled || seq !== requestSeqRef.current) return;

        const mapped: InternalSuggestion[] = (res.suggestions || []).map((item) => ({
          ...item,
          source: 'server-proxy' as const,
        }));
        setSuggestions(mapped);
        setActiveIndex(-1);
        setOpen(true);
      } catch (proxyErr) {
        if (cancelled || seq !== requestSeqRef.current) return;
        console.error('[GooglePlaces][Proxy] Autocomplete error:', proxyErr);
        const typedProxy = proxyErr as Error & { status?: number };
        const readable = formatReadablePlacesError(
          jsSdkError && /Load failed|Failed to fetch/i.test(typedProxy?.message || '')
            ? jsSdkError
            : proxyErr,
          mapsGlobalErrorRef.current
        );
        setSuggestions([]);
        setStatusError(readable);
        setOpen(true);
        if (
          typedProxy?.status === 429 ||
          /RESOURCE_EXHAUSTED|OverQuota|QuotaExceeded|quota/i.test(readable)
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
      } finally {
        if (!cancelled && seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [value, biasKey, disabled, retryNonce, placesReady, sdkFailed]);

  const handleChooseSuggestion = async (item: InternalSuggestion) => {
    setSelecting(true);
    setStatusError(null);
    setOpen(false);
    skipNextFetchRef.current = true;
    onChange(item.description || item.mainText);

    try {
      // 1. Resolve via Maps JS SDK Place.fetchFields() when suggestion came from JS SDK
      if (item.source === 'js-sdk' && item.rawPrediction) {
        const place = item.rawPrediction.toPlace();
        await place.fetchFields({
          fields: [
            'id',
            'displayName',
            'formattedAddress',
            'addressComponents',
            'location',
            'types',
          ],
        });

        // Rotate JS session token immediately after fetchFields consumes the session
        jsSessionTokenRef.current = null;

        const components = place.addressComponents || [];
        const fullAddress = place.formattedAddress || item.description || item.mainText;
        const displayName = (place.displayName || item.mainText || '').trim();

        const city = findJsAddressComponent(components, [
          'locality',
          'administrative_area_level_2',
          'administrative_area_level_3',
        ]);
        const state = findJsAddressComponent(components, ['administrative_area_level_1']);
        const postalCode =
          findJsAddressComponent(components, ['postal_code']) || extractIndianPinCode(fullAddress);
        const subLocalityComp = findJsAddressComponent(components, [
          'sublocality_level_1',
          'sublocality',
          'neighborhood',
          'sublocality_level_2',
          'sublocality_level_3',
          'route',
        ]);
        const locality =
          subLocalityComp ||
          (displayName && displayName.toLowerCase() !== city.toLowerCase() ? displayName : '') ||
          city;

        const latVal = place.location ? place.location.lat() : 0;
        const lngVal = place.location ? place.location.lng() : 0;

        const resolved: ResolvedPlaceLocation = {
          placeId: place.id || item.placeId,
          fullAddress,
          shortAddress: displayName || fullAddress,
          locality,
          city,
          state,
          postalCode,
          latitude: Number(latVal.toFixed(6)),
          longitude: Number(lngVal.toFixed(6)),
          types: Array.isArray(place.types) ? place.types : item.types,
        };

        lastFetchedKeyRef.current = `${resolved.fullAddress}::${biasKey}::${retryNonce}::js`;
        onSelectPlace(resolved);
        return;
      }

      // 2. Resolve via server-side Place Details (New) proxy
      const token = proxySessionTokenRef.current;
      const res = await apiRequest<{ place: ResolvedPlaceLocation }>(
        `/api/places/details/${encodeURIComponent(item.placeId)}?sessionToken=${encodeURIComponent(token)}`
      );
      proxySessionTokenRef.current = generateSessionToken();
      lastFetchedKeyRef.current = `${res.place.fullAddress || item.description}::${biasKey}::${retryNonce}::proxy`;
      onSelectPlace(res.place);
    } catch (err) {
      console.error('[GooglePlaces] Place Details fetch failed:', err);
      const readable = formatReadablePlacesError(err, mapsGlobalErrorRef.current);
      setStatusError(readable);
      setOpen(true);
      if (/RESOURCE_EXHAUSTED|OverQuota|QuotaExceeded|quota/i.test(readable)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
    } finally {
      setSelecting(false);
    }
  };

  const handleManualRetry = () => {
    lastFetchedKeyRef.current = null;
    setStatusError(null);
    setRetryNonce((n) => n + 1);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open || suggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((idx) => (idx + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((idx) => (idx <= 0 ? suggestions.length - 1 : idx - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0 && suggestions[activeIndex]) {
      e.preventDefault();
      void handleChooseSuggestion(suggestions[activeIndex]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const handleClear = () => {
    skipNextFetchRef.current = true;
    onChange('');
    setSuggestions([]);
    setStatusError(null);
    setOpen(false);
    lastFetchedKeyRef.current = null;
    jsSessionTokenRef.current = null;
    proxySessionTokenRef.current = generateSessionToken();
    onClear?.();
  };

  return (
    <div ref={containerRef} className="relative w-full min-w-0">
      {HAS_MAPS_JS_KEY && (
        <PlacesLibraryObserver
          onLibraryChange={setPlacesLib}
          onStatusChange={setMapsApiStatus}
        />
      )}

      {label && (
        <label className="block text-xs font-medium text-[#252B33] mb-1.5 truncate" title={label}>
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        <span className="pointer-events-none absolute left-3 text-[#8295A9]">
          {loading || selecting ? (
            <Loader2 className="w-4 h-4 animate-spin text-[#263B59]" />
          ) : icon === 'search' ? (
            <Search className="w-4 h-4" />
          ) : (
            <MapPin className="w-4 h-4 text-[#C8A96B]" />
          )}
        </span>
        <input
          type="text"
          value={value}
          disabled={disabled}
          onChange={(e) => {
            lastFetchedKeyRef.current = null;
            onChange(e.target.value);
          }}
          onFocus={() => {
            if (suggestions.length > 0 || statusError) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={open}
          className={`w-full bg-white border border-[#E8EBEF] pl-9 pr-8 text-sm text-[#252B33] placeholder:text-[#8295A9] focus:outline-none focus:border-[#263B59] disabled:bg-[#F7F8FA] transition-colors ${
            compact ? 'h-10' : 'h-11'
          }`}
        />
        {value && !disabled && (
          <button
            type="button"
            onClick={handleClear}
            aria-label="Clear location"
            className="absolute right-2.5 p-1 text-[#8295A9] hover:text-[#263B59]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {helperText && (
        <p className="text-[11px] text-[#78818C] mt-1">{helperText}</p>
      )}

      {open && (suggestions.length > 0 || statusError) && (
        <div
          role="listbox"
          className="absolute z-50 left-0 right-0 mt-1 bg-white border border-[#E8EBEF] shadow-lg max-h-72 overflow-y-auto"
        >
          {statusError ? (
            <div className="px-3.5 py-3 text-xs text-[#78818C] bg-[#F7F8FA] space-y-2">
              <p className="text-[#252B33] font-medium">Google Places suggestions unavailable</p>
              <p className="text-[11px] leading-relaxed">{statusError}</p>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleManualRetry();
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-[#263B59] bg-white text-[#263B59] text-[11px] font-medium hover:bg-[#263B59] hover:text-white transition-colors"
              >
                <RefreshCw className="w-3 h-3" /> Retry Search
              </button>
            </div>
          ) : (
            <>
              {suggestions.map((item, idx) => (
                <button
                  key={item.placeId}
                  type="button"
                  role="option"
                  aria-selected={idx === activeIndex}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    void handleChooseSuggestion(item);
                  }}
                  className={`w-full text-left px-3.5 py-2.5 flex items-start gap-2.5 border-b border-[#E8EBEF] last:border-b-0 transition-colors ${
                    idx === activeIndex ? 'bg-[#F7F8FA]' : 'hover:bg-[#F7F8FA]'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5 text-[#C8A96B] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#263B59] truncate">{item.mainText}</p>
                    {item.secondaryText && (
                      <p className="text-[11px] text-[#78818C] truncate">{item.secondaryText}</p>
                    )}
                  </div>
                </button>
              ))}
              <div className="px-3.5 py-1.5 bg-[#F7F8FA] border-t border-[#E8EBEF] flex items-center justify-between text-[10px] text-[#8295A9]">
                <span>India · Cities, Localities, PIN &amp; Addresses</span>
                <span className="font-medium tracking-wide">Powered by Google</span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
