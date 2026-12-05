/// <reference types="google.maps" />
import React, { useEffect, useMemo, useState } from 'react';
import {
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  InfoWindow,
  useMap,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  APILoadingStatus,
} from '@vis.gl/react-google-maps';
import { ArrowUpRight, List, Lock, MapPin, Navigation } from 'lucide-react';
import type { ListingPublicSummary } from '../types/domain.ts';
import { ResilientImage } from './BrandChrome.tsx';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
const INDIA_DEFAULT_CENTER = { lat: 20.5937, lng: 78.9629 };
const INDIA_DEFAULT_ZOOM = 5;

interface PropertyMapViewProps {
  listings: ListingPublicSummary[];
  searchCenter?: { lat: number; lng: number; label?: string };
  onSelectListing: (id: string) => void;
  onReturnToList: () => void;
}

interface MappableListing extends ListingPublicSummary {
  latitude: number;
  longitude: number;
}

function hasValidCoordinates(item: ListingPublicSummary): item is MappableListing {
  return (
    typeof item.latitude === 'number' &&
    typeof item.longitude === 'number' &&
    Number.isFinite(item.latitude) &&
    Number.isFinite(item.longitude) &&
    item.latitude >= -90 &&
    item.latitude <= 90 &&
    item.longitude >= -180 &&
    item.longitude <= 180
  );
}

function MapBoundsController({
  markers,
  searchCenter,
}: {
  markers: MappableListing[];
  searchCenter?: { lat: number; lng: number; label?: string };
}) {
  const map = useMap();

  const boundsKey = useMemo(() => {
    const markerSig = markers
      .map((m) => `${m.id}:${m.latitude.toFixed(4)},${m.longitude.toFixed(4)}`)
      .join('|');
    const centerSig = searchCenter
      ? `${searchCenter.lat.toFixed(4)},${searchCenter.lng.toFixed(4)}`
      : '';
    return `${markerSig}#${centerSig}`;
  }, [markers, searchCenter]);

  useEffect(() => {
    if (!map) return;

    if (markers.length === 0) {
      if (searchCenter) {
        map.panTo({ lat: searchCenter.lat, lng: searchCenter.lng });
        map.setZoom(13);
      } else {
        map.panTo(INDIA_DEFAULT_CENTER);
        map.setZoom(INDIA_DEFAULT_ZOOM);
      }
      return;
    }

    if (markers.length === 1 && !searchCenter) {
      map.panTo({ lat: markers[0].latitude, lng: markers[0].longitude });
      map.setZoom(14);
      return;
    }

    if (typeof google === 'undefined' || !google.maps?.LatLngBounds) return;
    const bounds = new google.maps.LatLngBounds();
    markers.forEach((m) => {
      bounds.extend({ lat: m.latitude, lng: m.longitude });
    });
    if (searchCenter) {
      bounds.extend({ lat: searchCenter.lat, lng: searchCenter.lng });
    }
    map.fitBounds(bounds, { top: 56, right: 48, bottom: 56, left: 48 });

    // Prevent over-zooming when all pins are very close together
    const listener = google.maps.event.addListenerOnce(map, 'idle', () => {
      const z = map.getZoom();
      if (typeof z === 'number' && z > 15) {
        map.setZoom(15);
      }
    });
    return () => {
      if (listener) google.maps.event.removeListener(listener);
    };
  }, [map, boundsKey, markers, searchCenter]);

  return null;
}

function PropertyMarkerWithInfo({
  item,
  isSelected,
  onSelectMarker,
  onCloseInfo,
  onOpenDetail,
}: {
  item: MappableListing;
  isSelected: boolean;
  onSelectMarker: () => void;
  onCloseInfo: () => void;
  onOpenDetail: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: item.latitude, lng: item.longitude }}
        title={item.title}
        onClick={onSelectMarker}
        zIndex={isSelected ? 50 : 10}
      >
        <Pin
          background={isSelected ? '#C8A96B' : '#263B59'}
          borderColor={isSelected ? '#263B59' : '#FFFFFF'}
          glyphColor="#FFFFFF"
          scale={isSelected ? 1.15 : 1}
        />
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow
          anchor={marker}
          onCloseClick={onCloseInfo}
          maxWidth={290}
        >
          <div className="w-[250px] sm:w-[264px] text-[#252B33] font-sans">
            <div
              onClick={onOpenDetail}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpenDetail();
                }
              }}
              className="cursor-pointer group"
            >
              <div className="aspect-[16/10] w-full overflow-hidden bg-[#F7F8FA] mb-2.5 border border-[#E8EBEF]">
                <ResilientImage
                  src={item.mainImage}
                  alt={item.title}
                  fallbackTitle={item.title}
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                />
              </div>
              <p className="text-[11px] text-[#78818C] mb-1">
                {item.subLocationName
                  ? `${item.subLocationName}, ${item.cityName}`
                  : item.cityName}
                {' · '}
                {item.categoryName}
              </p>
              <h3 className="text-sm font-semibold text-[#263B59] leading-snug group-hover:underline">
                {item.title}
              </h3>
              {item.maskedReraNumbers && item.maskedReraNumbers.length > 0 && (
                <p className="mt-1 text-[10px] font-mono text-[#78818C]">
                  MahaRERA: {item.maskedReraNumbers[0]}
                </p>
              )}
              {item.distanceKm !== undefined && (
                <p className="mt-1 text-[11px] font-mono text-[#263B59]">
                  ~{item.distanceKm} km from searched location
                </p>
              )}
            </div>

            <div className="mt-3 pt-2.5 border-t border-[#E8EBEF] flex items-center justify-between gap-2">
              {item.isLocked ? (
                <span className="inline-flex items-center gap-1 text-[11px] text-[#78818C]">
                  <Lock className="w-3 h-3 text-[#C8A96B]" /> Verified Dossier
                </span>
              ) : (
                <span className="text-[11px] font-medium text-[#26845B]">Unlocked</span>
              )}
              <button
                type="button"
                onClick={onOpenDetail}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#263B59] text-white text-[11px] font-medium hover:bg-[#1c2d45] transition-colors"
              >
                View Property <ArrowUpRight className="w-3 h-3" />
              </button>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

export function PropertyMapView({
  listings,
  searchCenter,
  onSelectListing,
  onReturnToList,
}: PropertyMapViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mapLoadError, setMapLoadError] = useState<string | null>(null);
  const apiStatus = useApiLoadingStatus();

  useEffect(() => {
    const onMapsError = (evt: Event) => {
      const detail = (evt as CustomEvent<{ code?: string; message?: string }>).detail;
      if (detail?.message) {
        setMapLoadError(detail.message);
      }
    };
    window.addEventListener('gmp-maps-error', onMapsError);
    return () => window.removeEventListener('gmp-maps-error', onMapsError);
  }, []);

  useEffect(() => {
    if (apiStatus === APILoadingStatus.FAILED || apiStatus === APILoadingStatus.AUTH_FAILURE) {
      setMapLoadError(
        apiStatus === APILoadingStatus.AUTH_FAILURE
          ? 'Google Maps JavaScript API authentication failed. Verify HTTP referrer restrictions and billing.'
          : 'Unable to load Google Maps JavaScript API right now. Please try again or switch to List View.'
      );
    }
  }, [apiStatus]);

  const mappableListings = useMemo(() => listings.filter(hasValidCoordinates), [listings]);
  const unmappedCount = listings.length - mappableListings.length;

  useEffect(() => {
    if (selectedId && !mappableListings.some((l) => l.id === selectedId)) {
      setSelectedId(null);
    }
  }, [mappableListings, selectedId]);

  const initialCenter = useMemo(() => {
    if (mappableListings.length > 0) {
      return { lat: mappableListings[0].latitude, lng: mappableListings[0].longitude };
    }
    if (searchCenter) {
      return { lat: searchCenter.lat, lng: searchCenter.lng };
    }
    return INDIA_DEFAULT_CENTER;
  }, [mappableListings, searchCenter]);

  return (
    <div className="border border-[#E8EBEF] bg-white">
      {/* Top Map Toolbar */}
      <div className="px-4 py-3 border-b border-[#E8EBEF] bg-[#F7F8FA] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#263B59]">
            <MapPin className="w-3.5 h-3.5 text-[#C8A96B]" />
            Showing {mappableListings.length} mapped{' '}
            {mappableListings.length === 1 ? 'property' : 'properties'}
          </span>
          {unmappedCount > 0 && (
            <span className="text-[#78818C]">
              ({unmappedCount} {unmappedCount === 1 ? 'listing lacks' : 'listings lack'} stored map coordinates — view in List View)
            </span>
          )}
          {searchCenter?.label && (
            <span className="inline-flex items-center gap-1 text-[#78818C]">
              <Navigation className="w-3 h-3 text-[#263B59]" /> Near {searchCenter.label}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onReturnToList}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 border border-[#263B59] bg-white text-[#263B59] text-xs font-medium hover:bg-[#263B59] hover:text-white transition-colors"
        >
          <List className="w-3.5 h-3.5" /> Return to List View
        </button>
      </div>

      {/* Map Canvas */}
      {!MAPS_API_KEY || mapLoadError ? (
        <div className="h-[460px] flex flex-col items-center justify-center p-8 text-center bg-[#F7F8FA]">
          <MapPin className="w-8 h-8 text-[#8295A9] mb-3 stroke-[1.5]" />
          <h3 className="text-base font-semibold text-[#263B59] mb-1">
            Interactive Map Temporarily Unavailable
          </h3>
          <p className="text-xs text-[#78818C] max-w-md mb-5 leading-relaxed">
            {mapLoadError ||
              'Google Maps JavaScript API key is not configured for this environment. You can browse all matching properties in List View.'}
          </p>
          <button
            type="button"
            onClick={onReturnToList}
            className="px-5 py-2.5 bg-[#263B59] text-white text-xs font-medium hover:bg-[#1c2d45]"
          >
            Return to List View
          </button>
        </div>
      ) : (
        <div className="relative h-[520px] md:h-[600px] w-full">
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={initialCenter}
            defaultZoom={mappableListings.length > 0 ? 12 : INDIA_DEFAULT_ZOOM}
            gestureHandling="greedy"
            streetViewControl={false}
            mapTypeControl={true}
            fullscreenControl={true}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            onClick={() => setSelectedId(null)}
            style={{ width: '100%', height: '100%' }}
          >
            <MapBoundsController markers={mappableListings} searchCenter={searchCenter} />

            {searchCenter && (
              <AdvancedMarker
                position={{ lat: searchCenter.lat, lng: searchCenter.lng }}
                title={searchCenter.label || 'Searched Location'}
                zIndex={5}
              >
                <div className="w-4 h-4 rounded-full bg-[#C8A96B] border-2 border-white shadow-md" />
              </AdvancedMarker>
            )}

            {mappableListings.map((item) => (
              <PropertyMarkerWithInfo
                key={item.id}
                item={item}
                isSelected={selectedId === item.id}
                onSelectMarker={() => setSelectedId(item.id)}
                onCloseInfo={() => setSelectedId(null)}
                onOpenDetail={() => onSelectListing(item.id)}
              />
            ))}
          </GoogleMap>

          {mappableListings.length === 0 && (
            <div className="pointer-events-auto absolute top-4 left-1/2 -translate-x-1/2 bg-white/95 border border-[#E8EBEF] shadow-md px-4 py-2.5 text-xs text-[#252B33] flex items-center gap-3 max-w-[90%]">
              <span>No matching properties have stored map coordinates for this filter.</span>
              <button
                type="button"
                onClick={onReturnToList}
                className="text-[#263B59] font-semibold underline whitespace-nowrap"
              >
                View List
              </button>
            </div>
          )}
        </div>
      )}

      {/* Quick Synchronized Strip Below Map */}
      {mappableListings.length > 0 && (
        <div className="border-t border-[#E8EBEF] bg-[#F7F8FA] px-4 py-3">
          <p className="text-[11px] font-medium uppercase tracking-wider text-[#8295A9] mb-2">
            Click a map pin or property below to inspect &amp; open
          </p>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {mappableListings.map((item) => {
              const active = selectedId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`shrink-0 text-left w-60 px-3 py-2 border transition-colors ${
                    active
                      ? 'border-[#263B59] bg-white'
                      : 'border-[#E8EBEF] bg-white/80 hover:border-[#263B59]/50'
                  }`}
                >
                  <p className="text-[11px] text-[#78818C] truncate">
                    {item.subLocationName
                      ? `${item.subLocationName}, ${item.cityName}`
                      : item.cityName}
                  </p>
                  <p className="text-xs font-semibold text-[#263B59] truncate mt-0.5">
                    {item.title}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
