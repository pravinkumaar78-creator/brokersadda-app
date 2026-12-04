import React, { useEffect, useRef, useState } from 'react';
import { Loader2, MapPin, Search, X } from 'lucide-react';
import type { PlaceSuggestion, ResolvedPlaceLocation } from '../types/domain.ts';
import { apiRequest } from '../lib/api.ts';

function generateSessionToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sess-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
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
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [statusError, setStatusError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const sessionTokenRef = useRef<string>(generateSessionToken());
  const lastFetchedQueryRef = useRef<string>('');
  const latchedErrorQueryRef = useRef<string | null>(null);
  const skipNextFetchRef = useRef<boolean>(false);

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

  // Debounced server-side Google Places Autocomplete (New) lookup (>= 300ms, no auto-retry on 429/403/400)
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
      lastFetchedQueryRef.current = '';
      latchedErrorQueryRef.current = null;
      return;
    }

    // Deduplicate identical requests & respect latched error guard
    if (trimmed === lastFetchedQueryRef.current || trimmed === latchedErrorQueryRef.current) {
      return;
    }

    const timer = window.setTimeout(async () => {
      setLoading(true);
      setStatusError(null);
      try {
        const res = await apiRequest<{
          suggestions: PlaceSuggestion[];
          configured?: boolean;
        }>('/api/places/autocomplete', {
          method: 'POST',
          body: {
            input: trimmed,
            sessionToken: sessionTokenRef.current,
            ...(biasCenter ? { biasCenter } : {}),
          },
        });
        lastFetchedQueryRef.current = trimmed;
        latchedErrorQueryRef.current = null;
        setSuggestions(res.suggestions || []);
        setActiveIndex(-1);
        setOpen(true);
      } catch (err) {
        const typed = err as Error & { status?: number };
        // Halt & latch failed query on 400/403/429/503 without auto-retrying
        latchedErrorQueryRef.current = trimmed;
        setSuggestions([]);
        const msg = typed.message || 'Location suggestions temporarily unavailable.';
        setStatusError(msg);
        setOpen(true);
        if (typed.status === 429 || /RESOURCE_EXHAUSTED|OverQuota|QuotaExceeded|quota/i.test(msg)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
      } finally {
        setLoading(false);
      }
    }, 320);

    return () => window.clearTimeout(timer);
  }, [value, biasCenter, disabled]);

  const handleChooseSuggestion = async (item: PlaceSuggestion) => {
    setSelecting(true);
    setStatusError(null);
    setOpen(false);
    skipNextFetchRef.current = true;
    onChange(item.description || item.mainText);

    try {
      const token = sessionTokenRef.current;
      const res = await apiRequest<{ place: ResolvedPlaceLocation }>(
        `/api/places/details/${encodeURIComponent(item.placeId)}?sessionToken=${encodeURIComponent(token)}`
      );
      // Rotate session token after completing a Place Details call (per Google Places session billing best practice)
      sessionTokenRef.current = generateSessionToken();
      lastFetchedQueryRef.current = res.place.fullAddress || item.description;
      onSelectPlace(res.place);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Unable to fetch location coordinates.');
      setOpen(true);
    } finally {
      setSelecting(false);
    }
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
    lastFetchedQueryRef.current = '';
    latchedErrorQueryRef.current = null;
    sessionTokenRef.current = generateSessionToken();
    onClear?.();
  };

  return (
    <div ref={containerRef} className="relative w-full">
      {label && (
        <label className="block text-xs font-medium text-[#252B33] mb-1.5">{label}</label>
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
            latchedErrorQueryRef.current = null;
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
          className={`w-full bg-white border border-[#E8EBEF] pl-9 pr-8 text-sm text-[#252B33] placeholder:text-[#8295A9] focus:outline-none focus:border-[#263B59] disabled:bg-[#F7F8FA] ${
            compact ? 'py-2' : 'py-2.5'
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
            <div className="px-3.5 py-2.5 text-xs text-[#78818C] bg-[#F7F8FA]">
              <p className="text-[#252B33] font-medium mb-0.5">Live Google Places suggestions unavailable</p>
              <p className="text-[11px] leading-relaxed">{statusError}</p>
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
                <span>India · Cities, Localities, PIN & Addresses</span>
                <span className="font-medium tracking-wide">Powered by Google</span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
