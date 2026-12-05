import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Lock,
  Star,
  MapPin,
  PlayCircle,
  CheckCircle2,
  Bookmark,
  ExternalLink,
  Calendar,
  MessageCircle,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Waves,
  Dumbbell,
  Trees,
  Building2,
  Trophy,
  Footprints,
  Baby,
  HeartPulse,
  Film,
  Car,
  Zap,
  Droplets,
  Wifi,
} from 'lucide-react';
import {
  AdvertisementItem,
  ListingFullDetail,
  ListingPublicSummary,
  ServiceLinkItem,
  SessionUser,
} from '../types/domain.ts';
import { apiRequest } from '../lib/api.ts';
import { maskReraInText } from '../lib/reraMask.ts';
import { auth, removeListingBookmark, saveListingBookmark } from '../lib/firebase.ts';
import { AdSlot, ResilientImage } from './BrandChrome.tsx';
import { AppRoute } from './Header.tsx';
import { trackEvent } from '../lib/analyticsTracker.ts';

interface PropertyDetailViewProps {
  listingId: string;
  user: SessionUser | null;
  advertisements: AdvertisementItem[];
  serviceLinks: ServiceLinkItem[];
  adsenseEnabled: boolean;
  savedIds: string[];
  onToggleSavedLocal: (listingId: string) => void;
  onNavigate: (next: AppRoute) => void;
  onOpenAuth: (tab?: 'client' | 'realtor' | 'admin') => void;
}

function formatInrLakhs(lakhs: number): string {
  if (lakhs >= 100) {
    return `₹${(lakhs / 100).toFixed(2)} Cr`;
  }
  return `₹${lakhs} L`;
}

function formatPriceRange(startingPrice: number, maxPrice: number): string {
  if (!startingPrice || startingPrice <= 0) {
    return 'Pending Verification';
  }
  if (!maxPrice || maxPrice <= startingPrice) {
    return `Starting ${formatInrLakhs(startingPrice)}`;
  }
  return `${formatInrLakhs(startingPrice)} – ${formatInrLakhs(maxPrice)}`;
}

function getEmbedUrl(url: string, platform?: string): string | null {
  try {
    const parsed = new URL(url);
    if (platform === 'YouTube' || parsed.hostname.includes('youtube.com') || parsed.hostname.includes('youtu.be')) {
      const videoId = parsed.searchParams.get('v') || parsed.pathname.split('/').filter(Boolean).pop();
      if (videoId) return `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1`;
    }
    if (platform === 'Vimeo' || parsed.hostname.includes('vimeo.com')) {
      const id = parsed.pathname.split('/').filter(Boolean).pop();
      if (id) return `https://player.vimeo.com/video/${id}`;
    }
  } catch {
    return null;
  }
  return null;
}

function getAmenityIcon(label: string): React.ReactNode {
  const lower = label.toLowerCase();
  const cls = 'w-4 h-4 text-[#263B59] shrink-0 stroke-[1.75]';
  if (/pool|swim|aqua|splash/.test(lower)) return <Waves className={cls} />;
  if (/gym|fitness|workout|crossfit/.test(lower)) return <Dumbbell className={cls} />;
  if (/park|garden|green|landscape|oxygen|lawn|tree|nature|terrace/.test(lower)) return <Trees className={cls} />;
  if (/security|cctv|gated|intercom|access|fire|guard/.test(lower)) return <ShieldCheck className={cls} />;
  if (/club|lounge|banquet|hall|retail|plaza|business|concierge|caf/.test(lower)) return <Building2 className={cls} />;
  if (/cricket|badminton|tennis|futsal|sport|court|indoor game|billiard|squash/.test(lower)) return <Trophy className={cls} />;
  if (/jog|walk|cycle|track|reflexology/.test(lower)) return <Footprints className={cls} />;
  if (/kid|child|creche|play area|tot/.test(lower)) return <Baby className={cls} />;
  if (/yoga|meditation|sauna|spa|wellness|steam|jacuzzi/.test(lower)) return <HeartPulse className={cls} />;
  if (/theatre|theater|cinema|amphitheat|mini/.test(lower)) return <Film className={cls} />;
  if (/park(ing)|ev |charg|valet/.test(lower)) return <Car className={cls} />;
  if (/power|backup|solar|lift|elevator/.test(lower)) return <Zap className={cls} />;
  if (/water|rain|stp|harvest/.test(lower)) return <Droplets className={cls} />;
  if (/wi-?fi|fiber|smart|broadband/.test(lower)) return <Wifi className={cls} />;
  return <CheckCircle2 className={cls} />;
}

export function PropertyDetailView({
  listingId,
  user,
  advertisements,
  serviceLinks,
  adsenseEnabled,
  savedIds,
  onToggleSavedLocal,
  onNavigate,
  onOpenAuth,
}: PropertyDetailViewProps) {
  const [data, setData] = useState<ListingPublicSummary | ListingFullDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeImage, setActiveImage] = useState<string>('');
  const [fallbackNoticePlanId, setFallbackNoticePlanId] = useState<string | null>(null);
  const [showVideo, setShowVideo] = useState(false);
  const [showAllAmenities, setShowAllAmenities] = useState(false);

  // Site Visit Request State
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const [visitName, setVisitName] = useState(user?.name || '');
  const [visitMobile, setVisitMobile] = useState(user?.mobile || '');
  const [visitEmail, setVisitEmail] = useState(user?.email || '');
  const [visitDate, setVisitDate] = useState(tomorrow);
  const [visitRemark, setVisitRemark] = useState('');
  const [consentChecked, setConsentChecked] = useState(true);
  const [submittingVisit, setSubmittingVisit] = useState(false);
  const [visitError, setVisitError] = useState<string | null>(null);
  const [visitResult, setVisitResult] = useState<{
    leadId: string;
    confirmationMessage: string;
    whatsappUrl: string | null;
    emailDeliveryMode: string;
  } | null>(null);

  useEffect(() => {
    setVisitName(user?.name || '');
    setVisitMobile(user?.mobile || '');
    setVisitEmail(user?.email || '');
  }, [user]);

  useEffect(() => {
    let active = true;
    setShowAllAmenities(false);
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiRequest<{ listing: ListingPublicSummary | ListingFullDetail }>(
          `/api/listings/${encodeURIComponent(listingId)}`
        );
        if (active) {
          setData(res.listing);
          setActiveImage(res.listing.mainImage);
          trackEvent('property_view', {
            listingId: res.listing.id,
            pageUrl: `/property/${encodeURIComponent(res.listing.id)}`,
            pageTitle: res.listing.title,
            imageUrl: res.listing.mainImage,
          });
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load listing.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [listingId, user?.id, user?.mobileVerified]);

  // Sync SEO & social sharing metadata strictly with masked RERA numbers (never exposing complete RERA codes)
  useEffect(() => {
    if (!data) return;
    const isUnlocked = !data.isLocked;
    const fullDetail = isUnlocked ? (data as ListingFullDetail) : null;
    const maskedReraTag =
      data.maskedReraNumbers && data.maskedReraNumbers.length > 0
        ? ` | MahaRERA: ${data.maskedReraNumbers[0]}`
        : '';

    const rawTitle = fullDetail?.seoTitle || `${data.title} in ${data.cityName} | BrokersAdda.in`;
    const safeTitle = maskReraInText(rawTitle);

    const rawDesc =
      fullDetail?.seoDescription ||
      `${data.title} — ${data.categoryName} in ${data.cityName}, ${data.stateName}${maskedReraTag}. Discover verified, brand-neutral property details on BrokersAdda.in.`;
    const safeDesc = maskReraInText(rawDesc);

    document.title = safeTitle;
    const setMeta = (selector: string, content: string) => {
      const el = document.querySelector(selector);
      if (el) el.setAttribute('content', content);
    };
    setMeta('meta[name="description"]', safeDesc);
    setMeta('meta[property="og:title"]', safeTitle);
    setMeta('meta[property="og:description"]', safeDesc);
    setMeta('meta[name="twitter:title"]', safeTitle);
    setMeta('meta[name="twitter:description"]', safeDesc);
  }, [data]);

  const handleBookmark = async () => {
    if (!data) return;
    onToggleSavedLocal(data.id);
    if (auth.currentUser) {
      if (savedIds.includes(data.id)) {
        await removeListingBookmark(auth.currentUser.uid, data.id).catch(() => {});
      } else {
        await saveListingBookmark(auth.currentUser.uid, {
          id: data.id,
          title: data.title,
          cityName: data.cityName,
          categoryName: data.categoryName,
        }).catch(() => {});
      }
    }
  };

  const handleSiteVisitSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    if (!consentChecked) {
      setVisitError('Please provide consent so the assigned realtor can contact you regarding your visit.');
      return;
    }
    setSubmittingVisit(true);
    setVisitError(null);
    try {
      const res = await apiRequest<{
        ok: boolean;
        leadId: string;
        confirmationMessage: string;
        whatsappUrl: string | null;
        emailDeliveryMode: string;
      }>(`/api/listings/${data.id}/site-visits`, {
        method: 'POST',
        body: {
          name: visitName,
          mobile: visitMobile,
          email: visitEmail,
          preferredVisitDate: visitDate,
          remark: visitRemark,
        },
      });
      setVisitResult(res);
      trackEvent('site_visit_submit', {
        listingId: data.id,
        pageUrl: `/property/${encodeURIComponent(data.id)}`,
        pageTitle: data.title,
      });
    } catch (err) {
      setVisitError(err instanceof Error ? err.message : 'Failed to submit site visit request.');
    } finally {
      setSubmittingVisit(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-[1160px] mx-auto px-5 md:px-8 py-14 animate-pulse space-y-6">
        <div className="h-4 w-32 bg-[#E8EBEF]" />
        <div className="h-10 w-3/4 bg-[#E8EBEF]" />
        <div className="aspect-[16/9] bg-[#F7F8FA]" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-[900px] mx-auto px-5 md:px-8 py-20 text-center">
        <h1 className="text-2xl font-semibold text-[#263B59] mb-2">Listing Unavailable</h1>
        <p className="text-sm text-[#78818C] mb-6">{error || 'This property could not be found.'}</p>
        <button
          type="button"
          onClick={() => onNavigate({ page: 'explore' })}
          className="px-5 py-2.5 bg-[#263B59] text-white text-sm font-medium"
        >
          Back to Explore Properties
        </button>
      </div>
    );
  }

  // PUBLIC LOCKED VIEW (Backend literally returned ONLY title, city, category, mainImage)
  if (data.isLocked) {
    return (
      <article className="max-w-[1040px] mx-auto px-5 md:px-8 py-12 md:py-16">
        <button
          type="button"
          onClick={() => onNavigate({ page: 'explore' })}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#78818C] hover:text-[#263B59] mb-8"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Properties
        </button>

        {/* Section 1: Publicly Visible Introduction */}
        <header className="mb-8">
          <div className="flex items-center gap-2 text-xs text-[#78818C] mb-3">
            <span className="text-[#C8A96B] font-medium">{data.categoryName}</span>
            <span aria-hidden="true">·</span>
            <span>{data.cityName}, {data.stateName}</span>
          </div>
          <h1 className="text-3xl md:text-4xl font-semibold text-[#263B59] leading-tight max-w-3xl">
            {data.title}
          </h1>
          {data.maskedReraNumbers && data.maskedReraNumbers.length > 0 && (
            <p className="mt-3 text-xs font-mono text-[#78818C] tracking-wide">
              MahaRERA Registration: {data.maskedReraNumbers.join(' · ')}
            </p>
          )}
        </header>

        <div className="aspect-[16/10] w-full overflow-hidden border border-[#E8EBEF] bg-[#F7F8FA] mb-10">
          <ResilientImage
            src={data.mainImage}
            alt={`${data.title} in ${data.cityName}`}
            className="w-full h-full object-cover"
          />
        </div>

        {/* Protected Gate Panel */}
        <div className="border border-[#E8EBEF] bg-[#F7F8FA] p-8 md:p-12 text-center max-w-2xl mx-auto">
          <div className="w-11 h-11 mx-auto mb-4 border border-[#C8A96B]/40 bg-white flex items-center justify-center text-[#263B59]">
            <Lock className="w-5 h-5 text-[#C8A96B]" />
          </div>
          <h2 className="text-2xl font-semibold text-[#263B59] mb-2.5">
            Login to discover complete property information.
          </h2>
          <p className="text-sm text-[#78818C] leading-relaxed mb-7">
            Sign in with your BrokersAdda.in account to unlock carpet areas, configurations, pricing ranges, possession timeline, loan eligibility, top five amenities, nearby location advantages, property video, and private site visit booking.
          </p>
          <button
            type="button"
            onClick={() => {
              trackEvent('enquiry_click', {
                listingId: data.id,
                pageUrl: `/property/${encodeURIComponent(data.id)}`,
                pageTitle: data.title,
              });
              onOpenAuth('client');
            }}
            className="px-7 py-3 bg-[#263B59] text-white text-sm font-medium hover:bg-[#1c2d45] transition-colors"
          >
            Unlock Property Details
          </button>
          <p className="text-[11px] text-[#8295A9] mt-5">
            Brand-neutral discovery protected at server level · No public phone numbers · Verified realtor advisory
          </p>
        </div>
      </article>
    );
  }

  // AUTHENTICATED EDITORIAL FULL LISTING DOSSIER
  const full = data as ListingFullDetail;
  const isSaved = savedIds.includes(full.id);
  const embedSrc = full.videoUrl ? getEmbedUrl(full.videoUrl, full.videoPlatform) : null;

  return (
    <article className="max-w-[1240px] mx-auto px-5 md:px-8 py-10 md:py-14">
      <div className="flex items-center justify-between mb-8">
        <button
          type="button"
          onClick={() => onNavigate({ page: 'explore' })}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#78818C] hover:text-[#263B59]"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Explore Properties
        </button>

        <button
          type="button"
          onClick={() => void handleBookmark()}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium border transition-colors ${
            isSaved
              ? 'border-[#C8A96B] bg-[#C8A96B]/10 text-[#263B59]'
              : 'border-[#E8EBEF] text-[#78818C] hover:text-[#263B59]'
          }`}
        >
          <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-[#C8A96B] text-[#C8A96B]' : ''}`} />
          {isSaved ? 'Shortlisted' : 'Shortlist Property'}
        </button>
      </div>

      {/* SECTION 1: PROPERTY INTRODUCTION */}
      <header className="mb-8 border-b border-[#E8EBEF] pb-8">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#78818C] mb-3">
          <span className="text-[#C8A96B] font-medium">{full.categoryName}</span>
          <span aria-hidden="true">·</span>
          <span>{full.cityName}, {full.stateName}</span>
          {full.area && (
            <>
              <span aria-hidden="true">·</span>
              <span>{full.area}</span>
            </>
          )}
          {full.realtorBadge?.reraVerified && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#26845B] font-medium">Represented by Verified Realtor</span>
            </>
          )}
        </div>
        <h1 className="text-3xl md:text-4xl font-semibold text-[#263B59] leading-tight max-w-4xl">
          {full.title}
        </h1>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
        {/* MAIN EDITORIAL COLUMN (8 COLS) */}
        <div className="lg:col-span-8 space-y-14">
          {/* Main Image + Private Gallery Selector */}
          <section>
            <div className="aspect-[16/10] overflow-hidden border border-[#E8EBEF] bg-[#F7F8FA]">
              <ResilientImage
                src={activeImage || full.mainImage}
                alt={`${full.title} architectural showcase`}
                className="w-full h-full object-cover"
              />
            </div>
            {full.galleryImages && full.galleryImages.length > 1 && (
              <div className="grid grid-cols-4 sm:grid-cols-5 gap-3 mt-3">
                {full.galleryImages.map((imgUrl, i) => (
                  <button
                    key={`${imgUrl}-${i}`}
                    type="button"
                    onClick={() => {
                      setActiveImage(imgUrl);
                      trackEvent('gallery_interaction', {
                        listingId: full.id,
                        imageUrl: imgUrl,
                        pageUrl: `/property/${encodeURIComponent(full.id)}`,
                      });
                      trackEvent('image_view', {
                        listingId: full.id,
                        imageUrl: imgUrl,
                        pageUrl: `/property/${encodeURIComponent(full.id)}`,
                      });
                    }}
                    className={`aspect-[4/3] overflow-hidden border transition-colors ${
                      activeImage === imgUrl ? 'border-[#263B59]' : 'border-[#E8EBEF] opacity-75 hover:opacity-100'
                    }`}
                  >
                    <ResilientImage src={imgUrl} alt={`View ${i + 1}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* SECTION 2: CONFIGURATIONS AND CARPET AREA */}
          <section className="border-t border-[#E8EBEF] pt-10">
            <p className="text-xs font-medium tracking-widest uppercase text-[#C8A96B] mb-1.5">
              01. Spatial Specifications
            </p>
            <h2 className="text-2xl font-semibold text-[#263B59] mb-6">
              Configurations & Carpet Area
            </h2>
            <div className="overflow-x-auto border border-[#E8EBEF]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F7F8FA] border-b border-[#E8EBEF] text-xs font-medium text-[#78818C]">
                    <th className="py-3.5 px-4">Configuration</th>
                    <th className="py-3.5 px-4">Carpet Area</th>
                    <th className="py-3.5 px-4">Indicative Range</th>
                    <th className="py-3.5 px-4">Availability</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EBEF] text-sm">
                  {full.configurations.map((cfg) => (
                    <tr key={cfg.id} className="hover:bg-[#F7F8FA]/60">
                      <td className="py-4 px-4 font-semibold text-[#263B59]">{cfg.configuration}</td>
                      <td className="py-4 px-4 text-[#252B33] tabular-nums">{cfg.carpetArea}</td>
                      <td className="py-4 px-4 text-[#252B33] font-medium tabular-nums">
                        <div>{formatPriceRange(cfg.startingPrice, cfg.maxPrice)}</div>
                        {cfg.priceNote && (
                          <div className="text-[11px] font-normal text-[#78818C] mt-0.5">{cfg.priceNote}</div>
                        )}
                      </td>
                      <td className="py-4 px-4 text-xs text-[#26845B] font-medium">{cfg.unitAvailability}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-[#78818C] mt-3">
              Indicative pricing excludes statutory taxes and stamp duty unless stated. Exact current cost sheets and inventory are verified by the allotted realtor during consultation.
            </p>
          </section>

          {/* SECTION 3: PROPERTY HIGHLIGHTS */}
          <section className="border-t border-[#E8EBEF] pt-10">
            <p className="text-xs font-medium tracking-widest uppercase text-[#C8A96B] mb-1.5">
              02. Structural Overview
            </p>
            <h2 className="text-2xl font-semibold text-[#263B59] mb-6">
              Property Highlights
            </h2>
            <dl className="grid grid-cols-1 sm:grid-cols-2 border-t border-[#E8EBEF]">
              {[
                { label: 'Bedrooms', value: full.highlights.bedrooms },
                { label: 'Bathrooms', value: full.highlights.bathrooms },
                { label: 'Balcony / Deck', value: full.highlights.balconies },
                { label: 'Possession Timeline', value: full.highlights.possessionDate },
                {
                  label: 'Loan Eligibility',
                  value:
                    full.highlights.loanEligibilityPercentage > 0
                      ? `Up to ${full.highlights.loanEligibilityPercentage}% (Subject to Bank Approval)`
                      : 'Pending Verification',
                },
                { label: 'Total Towers & Floors', value: full.highlights.totalTowersAndFloors },
                { label: 'Land Parcel', value: full.highlights.landParcel },
                { label: 'Floor Information', value: full.highlights.floorInformation },
                { label: 'Parking Availability', value: full.highlights.parkingAvailability },
                { label: 'Construction Status', value: full.highlights.constructionStatus },
              ]
                .filter((row) => row.value)
                .map((row) => (
                  <div key={row.label} className="py-4 pr-6 border-b border-[#E8EBEF]">
                    <dt className="text-xs text-[#78818C] mb-1">{row.label}</dt>
                    <dd className="text-sm font-medium text-[#252B33]">{row.value}</dd>
                  </div>
                ))}
            </dl>

            {/* MASKED MAHARERA REGISTRATION (Complete RERA numbers stay strictly private in Admin) */}
            {full.maskedReraNumbers && full.maskedReraNumbers.length > 0 && (
              <div className="mt-6 border border-[#E8EBEF] bg-[#F7F8FA] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-[#C8A96B] mb-1">
                    MahaRERA Registration (Masked for Privacy)
                  </p>
                  <p className="text-sm font-mono font-semibold text-[#263B59] tracking-wide">
                    {full.maskedReraNumbers.join(' · ')}
                  </p>
                  {full.reraVerificationStatus && (
                    <p className="text-[11px] text-[#78818C] mt-1">{full.reraVerificationStatus}</p>
                  )}
                </div>
                <span className="text-[11px] text-[#78818C] sm:text-right max-w-[220px]">
                  Complete MahaRERA certificate details are shared during scheduled site consultation.
                </span>
              </div>
            )}
          </section>

          {/* UNIT PLANS & FLOOR PLANS (SERVER-BLURRED PREVIEW + GET ON WHATSAPP) */}
          {(((full.unitPlanPreviews && full.unitPlanPreviews.length > 0) || full.reraVerificationStatus)) && (
            <section className="border-t border-[#E8EBEF] pt-10">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-2">
                <div>
                  <p className="text-xs font-medium tracking-widest uppercase text-[#C8A96B] mb-1.5">
                    02B. Layout &amp; Unit Plans
                  </p>
                  <h2 className="text-2xl font-semibold text-[#263B59]">
                    Unit Plans &amp; Floor Plans
                  </h2>
                </div>
                {full.unitPlanPreviews && full.unitPlanPreviews.length > 0 && (
                  <p className="text-xs text-[#78818C] tabular-nums">
                    {full.unitPlanPreviews.length}{' '}
                    {full.unitPlanPreviews.length === 1 ? 'Unit Plan' : 'Unit Plans'} Available
                  </p>
                )}
              </div>

              {full.unitPlanPreviews && full.unitPlanPreviews.length > 0 ? (
                <>
                  <p className="text-xs text-[#78818C] mb-6 leading-relaxed">
                    Preview each layout below and request the complete high-resolution floor plan directly from the assigned BrokersAdda.in realtor on WhatsApp.
                  </p>

                  {!full.unitPlanWhatsApp?.available && (
                    <div
                      className="mb-5 border border-[#D99A37]/40 bg-[#D99A37]/5 p-4 text-xs text-[#252B33] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      role="status"
                    >
                      <div className="space-y-1">
                        <p className="font-semibold text-[#263B59]">
                          Direct Realtor WhatsApp Currently Unavailable
                        </p>
                        <p className="text-[#78818C] leading-relaxed">
                          {full.unitPlanWhatsApp?.fallbackMessage ||
                            'No approved realtor WhatsApp contact is currently assigned to this property. Please use our verified platform desk below.'}
                        </p>
                        {(full.unitPlanWhatsApp?.fallbackContactEmail ||
                          full.unitPlanWhatsApp?.fallbackContactPhone) && (
                          <p className="text-[#263B59] font-medium pt-0.5">
                            {full.unitPlanWhatsApp.fallbackContactEmail && (
                              <span>Desk Email: {full.unitPlanWhatsApp.fallbackContactEmail}</span>
                            )}
                            {full.unitPlanWhatsApp.fallbackContactEmail &&
                              full.unitPlanWhatsApp.fallbackContactPhone && <span> · </span>}
                            {full.unitPlanWhatsApp.fallbackContactPhone && (
                              <span>Phone: {full.unitPlanWhatsApp.fallbackContactPhone}</span>
                            )}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate({ page: 'legal', doc: 'contact' })}
                        className="px-4 py-2 bg-[#263B59] text-white text-xs font-medium hover:bg-[#1c2d45] transition-colors whitespace-nowrap shrink-0"
                      >
                        Contact Platform Desk
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    {full.unitPlanPreviews.map((plan) => {
                      const canOpenWhatsApp = Boolean(
                        full.unitPlanWhatsApp?.available && plan.whatsappRedirectUrl
                      );
                      const showingFallback = fallbackNoticePlanId === plan.id;

                      return (
                        <div
                          key={plan.id}
                          className="border border-[#E8EBEF] bg-white flex flex-col justify-between overflow-hidden"
                        >
                          {/* Blurred Preview Image (Server-blurred WebP — original URL never exposed) */}
                          <div
                            className="relative aspect-[16/10] bg-[#F7F8FA] overflow-hidden select-none"
                            onContextMenu={(e) => e.preventDefault()}
                          >
                            <ResilientImage
                              src={plan.previewUrl}
                              alt={`Blurred ${plan.configuration} unit plan preview for ${full.title}`}
                              className="w-full h-full object-cover blur-[2px] scale-[1.04] pointer-events-none select-none"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-[#263B59]/55 via-[#263B59]/10 to-transparent pointer-events-none" />
                            <div className="absolute inset-x-3 bottom-3 flex items-center justify-center pointer-events-none">
                              <span className="inline-flex items-center gap-1.5 bg-white/92 text-[#263B59] px-3 py-1.5 text-[11px] font-medium border border-[#E8EBEF] shadow-xs">
                                <Lock className="w-3 h-3 text-[#C8A96B] shrink-0" />
                                <span>Blurred Preview · Full Plan on WhatsApp</span>
                              </span>
                            </div>
                          </div>

                          {/* Configuration Name + Get on WhatsApp Button */}
                          <div className="p-4 flex flex-col gap-3 flex-1 justify-between border-t border-[#E8EBEF]">
                            <div>
                              <h3 className="text-sm font-semibold text-[#263B59] leading-snug">
                                {plan.configuration}
                              </h3>
                              {plan.carpetArea && (
                                <p className="text-xs text-[#78818C] mt-0.5 tabular-nums">
                                  Carpet Area: {plan.carpetArea}
                                </p>
                              )}
                            </div>

                            {canOpenWhatsApp ? (
                              <a
                                href={plan.whatsappRedirectUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() =>
                                  trackEvent('enquiry_click', {
                                    listingId: full.id,
                                    pageUrl: `/property/${encodeURIComponent(full.id)}`,
                                    pageTitle: `${full.title} — ${plan.configuration} Unit Plan`,
                                  })
                                }
                                className="w-full min-h-[42px] py-2.5 px-4 bg-[#1B7F50] hover:bg-[#156942] text-white text-xs font-medium transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                              >
                                <svg
                                  className="w-4 h-4 shrink-0 fill-current"
                                  viewBox="0 0 24 24"
                                  aria-hidden="true"
                                >
                                  <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.79 14.01c-.24.68-1.41 1.3-1.95 1.38-.5.08-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.94-4.37-.14-.2-1.18-1.57-1.18-3 0-1.43.75-2.13 1.01-2.42.27-.29.58-.36.78-.36.19 0 .39 0 .56.01.18.01.42-.07.66.5.24.58.82 2 .89 2.15.07.14.12.31.02.5-.1.2-.15.31-.29.48-.15.17-.31.38-.44.51-.15.15-.3.31-.13.6.17.29.76 1.25 1.63 2.02 1.12 1 2.07 1.31 2.36 1.46.29.14.46.12.63-.07.17-.2.73-.85.92-1.14.2-.29.39-.24.66-.14.27.1 1.7.8 1.99.95.29.14.49.22.56.34.07.12.07.7-.17 1.38z" />
                                </svg>
                                <span>Get on WhatsApp</span>
                              </a>
                            ) : (
                              <div className="space-y-2.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setFallbackNoticePlanId(showingFallback ? null : plan.id)
                                  }
                                  className="w-full min-h-[42px] py-2.5 px-4 bg-[#263B59] hover:bg-[#1c2d45] text-white text-xs font-medium transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                                >
                                  <svg
                                    className="w-4 h-4 shrink-0 fill-current"
                                    viewBox="0 0 24 24"
                                    aria-hidden="true"
                                  >
                                    <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.79 14.01c-.24.68-1.41 1.3-1.95 1.38-.5.08-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.94-4.37-.14-.2-1.18-1.57-1.18-3 0-1.43.75-2.13 1.01-2.42.27-.29.58-.36.78-.36.19 0 .39 0 .56.01.18.01.42-.07.66.5.24.58.82 2 .89 2.15.07.14.12.31.02.5-.1.2-.15.31-.29.48-.15.17-.31.38-.44.51-.15.15-.3.31-.13.6.17.29.76 1.25 1.63 2.02 1.12 1 2.07 1.31 2.36 1.46.29.14.46.12.63-.07.17-.2.73-.85.92-1.14.2-.29.39-.24.66-.14.27.1 1.7.8 1.99.95.29.14.49.22.56.34.07.12.07.7-.17 1.38z" />
                                  </svg>
                                  <span>Get on WhatsApp</span>
                                </button>
                                {showingFallback && (
                                  <div
                                    className="border border-[#E8EBEF] bg-[#F7F8FA] p-3 text-[11px] text-[#78818C] space-y-2"
                                    role="status"
                                  >
                                    <p className="text-[#252B33] font-medium">
                                      No verified realtor WhatsApp contact is assigned to this property yet.
                                    </p>
                                    <p>
                                      {full.unitPlanWhatsApp?.fallbackMessage ||
                                        'Submit a site visit enquiry on this page or contact the BrokersAdda.in desk to receive the detailed floor plan.'}
                                    </p>
                                    <div className="flex flex-wrap gap-2 pt-1">
                                      <button
                                        type="button"
                                        onClick={() => onNavigate({ page: 'legal', doc: 'contact' })}
                                        className="px-3 py-1.5 bg-[#263B59] text-white text-[11px] font-medium"
                                      >
                                        Contact BrokersAdda.in Desk
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="border border-[#E8EBEF] bg-[#F7F8FA] p-5 text-xs text-[#78818C]">
                  Unit plans are currently marked as <strong className="text-[#263B59]">Pending Verification</strong>. Official layouts will be shared by the assigned realtor during consultation.
                </div>
              )}
            </section>
          )}

          {/* SECTION 4: TOP FIVE STAR-MARKED AMENITIES + VIEW ALL AMENITIES */}
          {(() => {
            const featuredFive = (full.featuredAmenities || []).slice(0, 5);
            const featuredKeys = new Set(featuredFive.map((a) => a.trim().toLowerCase()));
            const remainingAmenities: string[] = [];
            const seenExtra = new Set<string>();
            for (const raw of full.allAmenities || []) {
              const cleaned = raw.trim();
              if (!cleaned) continue;
              const key = cleaned.toLowerCase();
              if (featuredKeys.has(key) || seenExtra.has(key)) continue;
              seenExtra.add(key);
              remainingAmenities.push(cleaned);
            }

            return (
              <section className="border-t border-[#E8EBEF] pt-10">
                <p className="text-xs font-medium tracking-widest uppercase text-[#C8A96B] mb-1.5">
                  03. Selected Lifestyle Privileges
                </p>
                <h2 className="text-2xl font-semibold text-[#263B59] mb-2">
                  Top Five Features &amp; Amenities
                </h2>
                <p className="text-xs text-[#78818C] mb-6">
                  Curated and star-marked by the representing realtor as the five defining conveniences of this property.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                  {featuredFive.map((amenity) => (
                    <div
                      key={amenity}
                      className="border border-[#E8EBEF] bg-[#F7F8FA] p-4 flex flex-col justify-between min-h-[96px]"
                    >
                      <Star className="w-4 h-4 text-[#C8A96B] fill-[#C8A96B]" />
                      <span className="text-xs font-semibold text-[#263B59] mt-3 leading-snug">{amenity}</span>
                    </div>
                  ))}
                </div>

                {remainingAmenities.length > 0 && (
                  <div className="mt-5">
                    {showAllAmenities && (
                      <div className="mb-4 pt-4 border-t border-[#E8EBEF]">
                        <p className="text-[11px] font-medium uppercase tracking-wider text-[#78818C] mb-3">
                          Additional Project Amenities ({remainingAmenities.length})
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                          {remainingAmenities.map((amenity) => (
                            <div
                              key={amenity}
                              className="border border-[#E8EBEF] bg-white px-4 py-3 flex items-center gap-2.5"
                            >
                              {getAmenityIcon(amenity)}
                              <span className="text-xs font-medium text-[#252B33] leading-snug">{amenity}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowAllAmenities((prev) => !prev)}
                      aria-expanded={showAllAmenities}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#263B59] border border-[#263B59] hover:bg-[#263B59] hover:text-white transition-colors"
                    >
                      {showAllAmenities ? (
                        <>
                          Show Less <ChevronUp className="w-3.5 h-3.5" />
                        </>
                      ) : (
                        <>
                          View All Amenities (+{remainingAmenities.length}) <ChevronDown className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </div>
                )}
              </section>
            );
          })()}

          {/* SECTION 5: BRAND-NEUTRAL PROJECT DESCRIPTION */}
          <section className="border-t border-[#E8EBEF] pt-10">
            <p className="text-xs font-medium tracking-widest uppercase text-[#C8A96B] mb-1.5">
              04. Architectural Perspective
            </p>
            <h2 className="text-2xl font-semibold text-[#263B59] mb-6">
              Property Description
            </h2>
            <div className="max-w-2xl space-y-5 text-[15px] text-[#252B33] leading-[1.8]">
              {full.description.split(/\n+/).map((para, idx) => (
                <p key={idx} className={idx === 0 ? 'editorial-dropcap' : ''}>
                  {para}
                </p>
              ))}
            </div>
          </section>

          {/* SECTION 6: NEARBY PLACES AND LOCATION ADVANTAGES (GENERIC, NO BUSINESS NAMES) */}
          <section className="border-t border-[#E8EBEF] pt-10">
            <p className="text-xs font-medium tracking-widest uppercase text-[#C8A96B] mb-1.5">
              05. Neighborhood Context
            </p>
            <h2 className="text-2xl font-semibold text-[#263B59] mb-2">
              Nearby Places & Location Advantages
            </h2>
            <p className="text-xs text-[#78818C] mb-6">
              Verified proximity to essential civic and transit categories—presented generically without exposing private project addresses or third-party links.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {full.nearbyPlaces.map((place) => (
                <div
                  key={place.id}
                  className="border border-[#E8EBEF] bg-white p-4 flex items-start justify-between gap-3"
                >
                  <div>
                    <p className="text-[11px] font-medium text-[#C8A96B] mb-0.5">{place.category}</p>
                    <p className="text-sm font-medium text-[#263B59]">{place.genericLabel}</p>
                  </div>
                  <span className="text-xs font-mono text-[#78818C] whitespace-nowrap tabular-nums">
                    {place.distanceText}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* SECTION 7: PROPERTY VIDEO (VERIFIED LOGIN ONLY) */}
          {full.videoUrl && (
            <section className="border-t border-[#E8EBEF] pt-10">
              <p className="text-xs font-medium tracking-widest uppercase text-[#C8A96B] mb-1.5">
                06. Visual Walkthrough
              </p>
              <h2 className="text-2xl font-semibold text-[#263B59] mb-6">
                Property Video
              </h2>
              {!showVideo ? (
                <button
                  type="button"
                  onClick={() => setShowVideo(true)}
                  className="group relative w-full aspect-video overflow-hidden border border-[#E8EBEF] bg-[#F7F8FA] block text-left"
                >
                  <ResilientImage
                    src={full.videoThumbnail || full.mainImage}
                    alt="Property walkthrough video preview"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#252B33]/80 via-[#252B33]/30 to-transparent flex flex-col items-center justify-center text-white p-6">
                    <PlayCircle className="w-14 h-14 stroke-[1.25] mb-3 group-hover:scale-105 transition-transform" />
                    <span className="text-sm font-medium">Play Brand-Neutral Walkthrough</span>
                    <span className="text-xs text-white/80 mt-1">
                      {full.videoTitleHidden ? 'Original platform title masked for privacy' : full.videoPlatform}
                    </span>
                  </div>
                </button>
              ) : embedSrc ? (
                <div className="aspect-video border border-[#E8EBEF] bg-black overflow-hidden">
                  <iframe
                    src={embedSrc}
                    title="BrokersAdda.in Property Walkthrough"
                    className="w-full h-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              ) : (
                <video controls className="w-full aspect-video border border-[#E8EBEF] bg-black">
                  <source src={full.videoUrl} />
                </video>
              )}
            </section>
          )}

          {/* PRIVATE ADMIN-ONLY PANEL (Shown ONLY if viewer is Admin/SuperAdmin or Listing Owner) */}
          {full.privateAdminData && (
            <section className="border border-[#C8A96B]/50 bg-[#F7F8FA] p-6">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#263B59] mb-3">
                <ShieldCheck className="w-4 h-4 text-[#C8A96B]" />
                Internal Private Reference (Visible Strictly to Authorized Admin / Listing Owner)
              </div>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-[#78818C]">Original Developer</dt>
                  <dd className="font-medium text-[#252B33]">{full.privateAdminData.originalDeveloperName}</dd>
                </div>
                <div>
                  <dt className="text-[#78818C]">Original Project Name</dt>
                  <dd className="font-medium text-[#252B33]">{full.privateAdminData.originalProjectName}</dd>
                </div>
                <div>
                  <dt className="text-[#78818C]">Assigned Realtor</dt>
                  <dd className="font-medium text-[#252B33]">{full.privateAdminData.assignedRealtorName}</dd>
                </div>
                <div>
                  <dt className="text-[#78818C]">Internal Address</dt>
                  <dd className="font-medium text-[#252B33]">{full.privateAdminData.propertyAddress || '—'}</dd>
                </div>
                {(user?.role === 'super_admin' || user?.role === 'admin') &&
                  full.privateAdminData.reraNumbers &&
                  full.privateAdminData.reraNumbers.length > 0 && (
                    <div className="sm:col-span-2">
                      <dt className="text-[#78818C]">Complete MahaRERA Registration Number(s) (Private Admin Only)</dt>
                      <dd className="font-mono font-semibold text-[#263B59]">
                        {full.privateAdminData.reraNumbers.join(' | ')}
                      </dd>
                    </div>
                  )}
                {full.privateAdminData.sourceUrl && (
                  <div className="sm:col-span-2">
                    <dt className="text-[#78818C]">
                      Reference Source ({full.privateAdminData.sourceType || 'Official Source'})
                    </dt>
                    <dd className="font-medium text-[#263B59] break-all">
                      <a
                        href={full.privateAdminData.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline hover:text-[#1c2d45]"
                      >
                        {full.privateAdminData.sourceUrl}
                      </a>
                    </dd>
                  </div>
                )}
                {full.privateAdminData.officialContact && (
                  <div>
                    <dt className="text-[#78818C]">Published Reference Contact</dt>
                    <dd className="font-medium text-[#252B33]">{full.privateAdminData.officialContact}</dd>
                  </div>
                )}
                {full.privateAdminData.missingFields && full.privateAdminData.missingFields.length > 0 && (
                  <div className="sm:col-span-2">
                    <dt className="text-[#78818C]">Pending Verification Fields</dt>
                    <dd className="font-medium text-[#B45309]">{full.privateAdminData.missingFields.join(', ')}</dd>
                  </div>
                )}
              </dl>
            </section>
          )}
        </div>

        {/* STICKY RIGHT SIDEBAR: SECTION 8 REQUEST A SITE VISIT + SIDEBAR AD */}
        <aside className="lg:col-span-4 space-y-8 lg:sticky lg:top-24">
          <div className="border border-[#E8EBEF] bg-white p-6">
            <p className="text-xs font-medium tracking-widest uppercase text-[#C8A96B] mb-1">
              Private Appointment
            </p>
            <h2 className="text-xl font-semibold text-[#263B59] mb-2">
              Request a Site Visit
            </h2>
            <p className="text-xs text-[#78818C] leading-relaxed mb-5">
              Connect directly with the allotted BrokersAdda.in realtor. Your verified mobile number is shared exclusively with the representing realtor and platform desk.
            </p>

            {visitResult ? (
              <div className="space-y-4">
                <div className="border border-[#26845B]/30 bg-[#26845B]/5 p-4 space-y-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#26845B]">
                    <CheckCircle2 className="w-4 h-4" /> Site Visit Request Confirmed
                  </div>
                  <p className="text-xs text-[#252B33] leading-relaxed">
                    {visitResult.confirmationMessage}
                  </p>
                  <p className="text-[11px] font-mono text-[#78818C]">
                    Ref: {visitResult.leadId} · Email Alert: {visitResult.emailDeliveryMode}
                  </p>
                </div>

                {visitResult.whatsappUrl && (
                  <a
                    href={visitResult.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() =>
                      trackEvent('whatsapp_click', {
                        listingId: full.id,
                        pageUrl: `/property/${encodeURIComponent(full.id)}`,
                      })
                    }
                    className="w-full py-3 px-4 bg-[#26845B] text-white text-sm font-medium hover:bg-[#1e6d4b] transition-colors flex items-center justify-center gap-2"
                  >
                    <MessageCircle className="w-4 h-4" /> Continue on WhatsApp
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => setVisitResult(null)}
                  className="w-full py-2 text-xs text-[#78818C] hover:text-[#263B59]"
                >
                  Schedule another visit date
                </button>
              </div>
            ) : (
              <form onSubmit={handleSiteVisitSubmit} className="space-y-3.5">
                {visitError && (
                  <div className="border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
                    {visitError}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#252B33] mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={visitName}
                    onChange={(e) => setVisitName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full px-3 py-2 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#252B33] mb-1">
                    Verified Mobile Number (+91) *
                  </label>
                  <input
                    type="tel"
                    required
                    maxLength={10}
                    value={visitMobile}
                    onChange={(e) => setVisitMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="10-digit Indian mobile"
                    className="w-full px-3 py-2 text-sm border border-[#E8EBEF] bg-[#F7F8FA] focus:bg-white focus:outline-none focus:border-[#263B59] tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#252B33] mb-1">
                    Email Address (Optional)
                  </label>
                  <input
                    type="email"
                    value={visitEmail}
                    onChange={(e) => setVisitEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full px-3 py-2 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#252B33] mb-1">
                    Preferred Site Visit Date *
                  </label>
                  <div className="relative">
                    <input
                      type="date"
                      required
                      min={new Date().toISOString().slice(0, 10)}
                      value={visitDate}
                      onChange={(e) => setVisitDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#252B33] mb-1">
                    Remark / Message
                  </label>
                  <textarea
                    rows={3}
                    value={visitRemark}
                    onChange={(e) => setVisitRemark(e.target.value)}
                    placeholder="Preferred configuration, timing, or questions..."
                    className="w-full px-3 py-2 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                  />
                </div>

                <label className="flex items-start gap-2 text-[11px] text-[#78818C] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentChecked}
                    onChange={(e) => setConsentChecked(e.target.checked)}
                    className="mt-0.5 accent-[#263B59]"
                  />
                  <span>
                    I consent to BrokersAdda.in sharing my verified enquiry details with the assigned realtor for scheduling this site visit.
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={submittingVisit}
                  className="w-full py-3 px-4 bg-[#263B59] text-white text-sm font-medium hover:bg-[#1c2d45] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
                >
                  <Calendar className="w-4 h-4" />
                  {submittingVisit ? 'Submitting Request...' : 'Submit Site Visit Request'}
                </button>
              </form>
            )}
          </div>

          <AdSlot position="Sidebar Advertisement" advertisements={advertisements} adsenseEnabled={adsenseEnabled} />

          {/* Logged-in Only Property Services */}
          {serviceLinks.length > 0 && (
            <div className="border border-[#E8EBEF] bg-[#F7F8FA] p-5 space-y-3">
              <p className="text-xs font-semibold text-[#263B59]">More Services for Your Property</p>
              {serviceLinks.map((srv) => (
                <a
                  key={srv.id}
                  href={srv.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block bg-white border border-[#E8EBEF] p-3.5 hover:border-[#263B59] transition-colors"
                >
                  <div className="flex items-center justify-between text-xs font-medium text-[#263B59] mb-1">
                    <span>{srv.title}</span>
                    <ExternalLink className="w-3.5 h-3.5 text-[#8295A9]" />
                  </div>
                  <p className="text-[11px] text-[#78818C] leading-snug">{srv.description}</p>
                </a>
              ))}
            </div>
          )}
        </aside>
      </div>
    </article>
  );
}
