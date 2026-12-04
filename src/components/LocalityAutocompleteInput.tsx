import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, MapPin, X } from 'lucide-react';
import type { SubLocationItem } from '../types/domain.ts';

export interface LocalityOption extends SubLocationItem {
  publishedCount: number;
}

interface LocalityAutocompleteInputProps {
  cityId: string;
  cityName?: string;
  subLocations: LocalityOption[];
  selectedSubLocationId: string;
  query: string;
  onQueryChange: (text: string) => void;
  onSelectSubLocation: (sub: LocalityOption | null) => void;
  label?: string;
  compact?: boolean;
  id?: string;
}

export function LocalityAutocompleteInput({
  cityId,
  cityName,
  subLocations,
  selectedSubLocationId,
  query,
  onQueryChange,
  onSelectSubLocation,
  label = 'Locality / Sub-location',
  compact = false,
  id,
}: LocalityAutocompleteInputProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);

  const cityLocalities = useMemo(() => {
    if (!cityId || cityId === 'all') return [];
    return subLocations
      .filter((s) => s.active && s.cityId === cityId)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [cityId, subLocations]);

  const selectedSub = useMemo(() => {
    if (!selectedSubLocationId || selectedSubLocationId === 'all') return null;
    return cityLocalities.find((s) => s.id === selectedSubLocationId) || null;
  }, [selectedSubLocationId, cityLocalities]);

  const filteredLocalities = useMemo(() => {
    const q = query.trim().toLowerCase();
    // If input text exactly matches the currently selected locality name, show all city localities on focus so user can switch easily
    if (!q || (selectedSub && q === selectedSub.name.toLowerCase())) {
      return cityLocalities;
    }
    return cityLocalities.filter(
      (loc) =>
        loc.name.toLowerCase().includes(q) ||
        (loc.pinCode && loc.pinCode.toLowerCase().includes(q)) ||
        (loc.slug && loc.slug.toLowerCase().includes(q))
    );
  }, [cityLocalities, query, selectedSub]);

  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, []);

  const isDisabled = !cityId || cityId === 'all';

  const handleSelect = (sub: LocalityOption | null) => {
    onSelectSubLocation(sub);
    onQueryChange(sub ? sub.name : '');
    setOpen(false);
    setActiveIndex(-1);
  };

  const handleClear = () => {
    onSelectSubLocation(null);
    onQueryChange('');
    setActiveIndex(-1);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (isDisabled) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(0);
      } else if (filteredLocalities.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filteredLocalities.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (open && filteredLocalities.length > 0) {
        setActiveIndex((prev) => (prev <= 0 ? filteredLocalities.length - 1 : prev - 1));
      }
    } else if (e.key === 'Enter' && open && activeIndex >= 0 && filteredLocalities[activeIndex]) {
      e.preventDefault();
      handleSelect(filteredLocalities[activeIndex]);
    } else if (e.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
    }
  };

  return (
    <div ref={containerRef} className="relative w-full">
      {label && (
        <label htmlFor={id} className="block text-xs font-medium text-[#252B33] mb-1.5">
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        <span className="pointer-events-none absolute left-3 text-[#8295A9]">
          <MapPin className="w-3.5 h-3.5 text-[#C8A96B]" />
        </span>
        <input
          id={id}
          type="text"
          value={query}
          disabled={isDisabled}
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-label={label}
          placeholder={
            isDisabled
              ? 'Select a city above to search localities'
              : cityLocalities.length > 0
              ? `Search locality in ${cityName || 'selected city'} (e.g. ${cityLocalities
                  .slice(0, 3)
                  .map((l) => l.name)
                  .join(', ')})...`
              : `No active localities configured for ${cityName || 'this city'}`
          }
          onFocus={() => {
            if (!isDisabled) {
              setOpen(true);
              setActiveIndex(-1);
            }
          }}
          onChange={(e) => {
            const nextText = e.target.value;
            onQueryChange(nextText);
            if (selectedSub && nextText.trim().toLowerCase() !== selectedSub.name.toLowerCase()) {
              onSelectSubLocation(null);
            }
            if (!open && !isDisabled) setOpen(true);
            setActiveIndex(-1);
          }}
          onKeyDown={handleKeyDown}
          className={`w-full bg-white border border-[#E8EBEF] pl-9 pr-14 text-sm text-[#252B33] placeholder:text-[#8295A9] focus:outline-none focus:border-[#263B59] disabled:bg-[#F7F8FA] disabled:text-[#8295A9] ${
            compact ? 'py-2' : 'py-2.5'
          }`}
        />
        <div className="absolute right-2 flex items-center gap-0.5">
          {!isDisabled && (query || selectedSub) && (
            <button
              type="button"
              onClick={handleClear}
              aria-label="Clear selected locality"
              className="p-1 text-[#8295A9] hover:text-[#263B59]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          {!isDisabled && (
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setOpen((prev) => !prev)}
              aria-label="Toggle locality suggestions"
              className="p-1 text-[#8295A9] hover:text-[#263B59]"
            >
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
          )}
        </div>
      </div>

      {open && !isDisabled && (
        <div
          role="listbox"
          className="absolute z-50 left-0 right-0 mt-1 bg-white border border-[#E8EBEF] shadow-lg max-h-64 overflow-y-auto"
        >
          {cityLocalities.length === 0 ? (
            <div className="px-3.5 py-2.5 text-xs text-[#78818C]">
              No active localities configured for {cityName || 'this city'} yet. Searching will return all properties in {cityName || 'this city'}.
            </div>
          ) : (
            <>
              <button
                type="button"
                role="option"
                aria-selected={selectedSubLocationId === 'all'}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelect(null);
                }}
                className={`w-full text-left px-3.5 py-2 text-xs border-b border-[#E8EBEF] flex items-center justify-between transition-colors ${
                  selectedSubLocationId === 'all' && !query.trim()
                    ? 'bg-[#F7F8FA] font-semibold text-[#263B59]'
                    : 'text-[#78818C] hover:bg-[#F7F8FA] hover:text-[#263B59]'
                }`}
              >
                <span>All Localities in {cityName || 'Selected City'}</span>
                <span className="text-[11px] font-mono tabular-nums text-[#8295A9]">
                  {cityLocalities.length} areas
                </span>
              </button>

              {filteredLocalities.length === 0 ? (
                <div className="px-3.5 py-2.5 text-xs text-[#78818C]">
                  No matching localities in {cityName || 'this city'} for &ldquo;{query.trim()}&rdquo;.
                </div>
              ) : (
                filteredLocalities.map((sub, idx) => {
                  const isSelected = sub.id === selectedSubLocationId;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected || idx === activeIndex}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelect(sub);
                      }}
                      className={`w-full text-left px-3.5 py-2 border-b border-[#E8EBEF] last:border-b-0 flex items-center justify-between gap-2 transition-colors ${
                        isSelected || idx === activeIndex
                          ? 'bg-[#F7F8FA] text-[#263B59]'
                          : 'hover:bg-[#F7F8FA] text-[#252B33]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className={`text-xs truncate ${isSelected ? 'font-semibold text-[#263B59]' : 'font-medium'}`}>
                          {sub.name}
                        </p>
                        {sub.pinCode && (
                          <p className="text-[11px] text-[#8295A9] font-mono tabular-nums">
                            PIN {sub.pinCode}
                          </p>
                        )}
                      </div>
                      {sub.publishedCount > 0 && (
                        <span className="text-[11px] font-mono tabular-nums text-[#78818C] shrink-0">
                          {sub.publishedCount} {sub.publishedCount === 1 ? 'listing' : 'listings'}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
