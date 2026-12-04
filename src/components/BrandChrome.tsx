import React, { useEffect, useState } from 'react';
import { ExternalLink, Building2 } from 'lucide-react';
import { AdPosition, AdvertisementItem } from '../types/domain.ts';
import { apiRequest } from '../lib/api.ts';

export function BrandWordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}>
      <svg
        width="26"
        height="26"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect x="2" y="2" width="24" height="24" rx="4" stroke="#263B59" strokeWidth="1.75" />
        <path d="M8 19.5V12.5L14 8L20 12.5V19.5" stroke="#263B59" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M11.5 19.5V15H16.5V19.5" stroke="#C8A96B" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="text-[19px] font-semibold tracking-tight text-[#263B59]">
        Brokers<span className="text-[#C8A96B]">Adda</span><span className="text-[14px] font-medium text-[#78818C]">.in</span>
      </span>
    </span>
  );
}

export function ResilientImage({
  src,
  alt,
  className = '',
  fallbackTitle,
}: {
  src?: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#F7F8FA] via-[#EEF1F5] to-[#E8EBEF] text-[#8295A9] p-6 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Building2 className="w-8 h-8 mb-2 stroke-[1.5]" />
        <span className="text-xs font-medium text-[#263B59]/70 max-w-[200px] truncate">
          {fallbackTitle || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

const AD_DIMENSION_MAP: Record<AdPosition, { desktop: string; containerClass: string }> = {
  'Homepage Leaderboard': {
    desktop: '970 × 250',
    containerClass: 'max-w-[970px] mx-auto min-h-[120px] md:min-h-[200px]',
  },
  'Listing Page Banner': {
    desktop: '728 × 90',
    containerClass: 'max-w-[728px] mx-auto min-h-[96px]',
  },
  'Sidebar Advertisement': {
    desktop: '300 × 250',
    containerClass: 'w-full max-w-[320px] min-h-[240px]',
  },
  'In-Article Advertisement': {
    desktop: '336 × 280',
    containerClass: 'max-w-[360px] mx-auto min-h-[220px]',
  },
  'Footer Advertisement': {
    desktop: '970 × 90',
    containerClass: 'max-w-[970px] mx-auto min-h-[96px]',
  },
};

export function AdSlot({
  position,
  advertisements,
  adsenseEnabled = false,
}: {
  position: AdPosition;
  advertisements: AdvertisementItem[];
  adsenseEnabled?: boolean;
}) {
  const ad = advertisements.find((a) => a.position === position && a.active);
  const spec = AD_DIMENSION_MAP[position];

  useEffect(() => {
    if (!ad) return;
    void apiRequest(`/api/ads/${ad.id}/track`, { method: 'POST', body: { type: 'impression' } }).catch(() => {});
  }, [ad?.id]);

  if (!ad && !adsenseEnabled) {
    return null;
  }

  if (!ad && adsenseEnabled) {
    return (
      <div className={`border border-[#E8EBEF] bg-[#F7F8FA] p-4 flex flex-col items-center justify-center ${spec.containerClass}`}>
        <span className="text-[11px] tracking-wider text-[#78818C] mb-1">Advertisement</span>
        <span className="text-xs text-[#8295A9]">Reserved AdSense Container ({spec.desktop})</span>
      </div>
    );
  }

  if (!ad) return null;

  const handleAdClick = () => {
    void apiRequest(`/api/ads/${ad.id}/track`, { method: 'POST', body: { type: 'click' } }).catch(() => {});
  };

  return (
    <aside aria-label={`Advertisement: ${position}`} className={`w-full ${spec.containerClass}`}>
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[11px] tracking-wide text-[#78818C]">Advertisement</span>
        <span className="text-[11px] text-[#8295A9] tabular-nums">{spec.desktop}</span>
      </div>
      <a
        href={ad.landingUrl}
        target="_blank"
        rel="noopener noreferrer sponsored"
        onClick={handleAdClick}
        className="group block relative overflow-hidden border border-[#E8EBEF] bg-[#F7F8FA] transition-colors hover:border-[#C8A96B]"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 items-stretch">
          <div className="md:col-span-5 h-36 md:h-auto overflow-hidden">
            <ResilientImage
              src={ad.imageUrl}
              alt={ad.altText}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            />
          </div>
          <div className="md:col-span-7 p-5 md:p-6 flex flex-col justify-center bg-white">
            <p className="text-xs text-[#C8A96B] font-medium mb-1">Featured Partner</p>
            <h4 className="text-base md:text-lg font-semibold text-[#263B59] leading-snug mb-2">
              {ad.title}
            </h4>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#263B59] group-hover:text-[#C8A96B] transition-colors">
              Visit Partner Website <ExternalLink className="w-3.5 h-3.5" />
            </span>
          </div>
        </div>
      </a>
    </aside>
  );
}
