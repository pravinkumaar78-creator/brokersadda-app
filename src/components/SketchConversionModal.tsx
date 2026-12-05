import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  Image as ImageIcon,
  Loader2,
  PenTool,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type { PropertySketchItem, SketchStyle } from '../types/domain.ts';

const SKETCH_STYLE_OPTIONS: { key: SketchStyle; label: string; desc: string }[] = [
  { key: 'pencil_sketch', label: 'Architectural Pencil Sketch', desc: 'Graphite hand-drawn sketch with subtle shading' },
  { key: 'line_drawing', label: 'Clean Line Drawing', desc: 'Crisp black ink technical elevation lines on white' },
  { key: 'blueprint', label: 'Blueprint Style', desc: 'Navy technical blueprint with white drafting lines' },
];

function getStyleLabel(style?: SketchStyle): string {
  return SKETCH_STYLE_OPTIONS.find((s) => s.key === style)?.label || 'Architectural Pencil Sketch';
}

interface SketchConversionModalProps {
  listingId: string;
  listingTitle: string;
  onClose: () => void;
  onUpdated: () => void;
}

interface SketchFetchResponse {
  listingId: string;
  listingTitle: string;
  eligibleImages: string[];
  sketches: PropertySketchItem[];
  configured: boolean;
}

export const SketchConversionModal: React.FC<SketchConversionModalProps> = ({
  listingId,
  listingTitle,
  onClose,
  onUpdated,
}) => {
  const [loading, setLoading] = useState(true);
  const [eligibleImages, setEligibleImages] = useState<string[]>([]);
  const [sketches, setSketches] = useState<PropertySketchItem[]>([]);
  const [configured, setConfigured] = useState(true);
  const [selectedStyle, setSelectedStyle] = useState<SketchStyle>('pencil_sketch');
  const [selectedUrls, setSelectedUrls] = useState<string[]>([]);
  const [convertingUrls, setConvertingUrls] = useState<string[]>([]);
  const [bulkProgress, setBulkProgress] = useState<{ current: number; total: number } | null>(null);
  const [perImageErrors, setPerImageErrors] = useState<Record<string, string>>({});
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState('');
  const [bannerSuccess, setBannerSuccess] = useState('');
  const [previewSketch, setPreviewSketch] = useState<PropertySketchItem | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setBannerError('');
    try {
      const data = await apiRequest<SketchFetchResponse>(`/api/admin/listings/${listingId}/sketches`);
      setEligibleImages(data.eligibleImages || []);
      setSketches(data.sketches || []);
      setConfigured(data.configured);
      setSelectedUrls((prev) => prev.filter((u) => data.eligibleImages.includes(u)));
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to load property photographs.');
    } finally {
      setLoading(false);
    }
  }, [listingId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const toggleSelect = (url: string) => {
    setSelectedUrls((prev) => (prev.includes(url) ? prev.filter((u) => u !== url) : [...prev, url]));
  };

  const toggleSelectAll = () => {
    if (selectedUrls.length === eligibleImages.length) {
      setSelectedUrls([]);
    } else {
      setSelectedUrls([...eligibleImages]);
    }
  };

  const convertImages = async (urls: string[]) => {
    if (urls.length === 0) {
      setBannerError('Select at least one original property photograph to convert.');
      return;
    }
    setBannerError('');
    setBannerSuccess('');
    setBulkProgress({ current: 0, total: urls.length });

    let successCount = 0;
    let lastError = '';

    for (let i = 0; i < urls.length; i++) {
      const targetUrl = urls[i];
      setBulkProgress({ current: i + 1, total: urls.length });
      setConvertingUrls((prev) => (prev.includes(targetUrl) ? prev : [...prev, targetUrl]));
      setPerImageErrors((prev) => {
        const next = { ...prev };
        delete next[targetUrl];
        return next;
      });

      try {
        const res = await apiRequest<{
          ok: boolean;
          sketches: PropertySketchItem[];
          results?: { sourceImageUrl: string; ok: boolean; error?: string; code?: string }[];
        }>(`/api/admin/listings/${listingId}/sketches/convert`, {
          method: 'POST',
          body: { sourceImageUrl: targetUrl, style: selectedStyle },
        });
        if (Array.isArray(res.sketches)) {
          setSketches(res.sketches);
        }
        successCount += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '2D sketch conversion failed.';
        lastError = msg;
        setPerImageErrors((prev) => ({ ...prev, [targetUrl]: msg }));
        // Stop remaining batch if API key is missing, invalid, or quota exceeded
        if (
          msg.toLowerCase().includes('not configured') ||
          msg.toLowerCase().includes('rejected') ||
          msg.toLowerCase().includes('quota')
        ) {
          setConvertingUrls((prev) => prev.filter((u) => u !== targetUrl));
          break;
        }
      } finally {
        setConvertingUrls((prev) => prev.filter((u) => u !== targetUrl));
      }
    }

    setBulkProgress(null);

    if (successCount > 0) {
      setBannerSuccess(
        `Generated ${successCount} 2D architectural sketch${successCount > 1 ? 'es' : ''}. Review and approve below before adding to the property gallery.`
      );
      onUpdated();
    }
    if (lastError) {
      setBannerError(lastError);
    }
  };

  const handleModerate = async (sketchId: string, action: 'approve' | 'reject') => {
    setActionBusyId(sketchId);
    setBannerError('');
    setBannerSuccess('');
    try {
      const res = await apiRequest<{ ok: boolean; sketches: PropertySketchItem[] }>(
        `/api/admin/listings/${listingId}/sketches/${sketchId}`,
        {
          method: 'PATCH',
          body: { action },
        }
      );
      setSketches(res.sketches || []);
      setBannerSuccess(
        action === 'approve'
          ? '2D sketch approved and added to the property gallery (original photographs preserved).'
          : '2D sketch marked as rejected and removed from the property gallery.'
      );
      onUpdated();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to update sketch status.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRegenerateSketch = async (sk: PropertySketchItem) => {
    setActionBusyId(sk.id);
    setBannerError('');
    setBannerSuccess('');
    try {
      const res = await apiRequest<{ ok: boolean; sketches: PropertySketchItem[] }>(
        `/api/admin/listings/${listingId}/sketches/${sk.id}/regenerate`,
        {
          method: 'POST',
          body: { style: selectedStyle },
        }
      );
      setSketches(res.sketches || []);
      setBannerSuccess(`Regenerated ${getStyleLabel(selectedStyle)}. Review and approve below.`);
      onUpdated();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to regenerate sketch.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleDelete = async (sketchId: string) => {
    setActionBusyId(sketchId);
    setBannerError('');
    setBannerSuccess('');
    try {
      const res = await apiRequest<{ ok: boolean; sketches: PropertySketchItem[] }>(
        `/api/admin/listings/${listingId}/sketches/${sketchId}`,
        { method: 'DELETE' }
      );
      setSketches(res.sketches || []);
      if (previewSketch?.id === sketchId) setPreviewSketch(null);
      setBannerSuccess('2D sketch deleted. Original property photographs remain intact.');
      onUpdated();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to delete sketch.');
    } finally {
      setActionBusyId(null);
    }
  };

  const latestSketchForSource = (sourceUrl: string) => sketches.find((s) => s.sourceImageUrl === sourceUrl);

  const isBusy = bulkProgress !== null || convertingUrls.length > 0;

  return (
    <div className="fixed inset-0 z-50 bg-[#1B1917]/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-[#FAF8F5] border border-[#E7E2DA] rounded-2xl max-w-6xl w-full shadow-2xl overflow-hidden my-4 flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="bg-[#1B1917] text-white px-6 py-4 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-amber-400">
              <PenTool className="w-3.5 h-3.5" /> 2D Architectural Sketch Studio
            </div>
            <h3 className="font-serif text-xl font-semibold text-white truncate mt-0.5">{listingTitle}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#D6D0C7] hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors"
            aria-label="Close 2D Sketch modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* Safety & Policy Strip */}
          <div className="bg-white border border-[#E7E2DA] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#57534E]">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0F766E] shrink-0" />
              <span>
                Generates clean black-and-white technical architectural sketches preserving exact structure, floor count, balconies &amp; angle.{' '}
                <strong className="text-[#1B1917]">Original photos are never overwritten</strong>, and sketches require Admin approval before entering the gallery.
              </span>
            </div>
            <span className="font-semibold text-[#1B1917] shrink-0">
              {eligibleImages.length} Original Photo{eligibleImages.length === 1 ? '' : 's'} • {sketches.length} Sketch{sketches.length === 1 ? '' : 'es'}
            </span>
          </div>

          {!configured && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-sm flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Gemini Image Generation Key Pending</p>
                <p className="text-xs mt-0.5">
                  Configure a billing-enabled <code className="bg-amber-100 px-1 rounded">GEMINI_API_KEY</code> in AI Studio Secrets to enable live 2D architectural sketch conversion.
                </p>
              </div>
            </div>
          )}

          {bannerError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{bannerError}</span>
            </div>
          )}

          {bannerSuccess && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
              <span>{bannerSuccess}</span>
            </div>
          )}

          {bulkProgress && (
            <div className="bg-white border border-amber-300 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between text-sm font-semibold text-[#1B1917]">
                <span className="flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#B45309]" />
                  Converting original image {bulkProgress.current} of {bulkProgress.total} to 2D architectural sketch...
                </span>
                <span className="text-xs text-[#78716C]">
                  {Math.round((bulkProgress.current / bulkProgress.total) * 100)}%
                </span>
              </div>
              <div className="w-full h-2 bg-[#F3EFE9] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#B45309] transition-all duration-300"
                  style={{ width: `${Math.round((bulkProgress.current / bulkProgress.total) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {loading ? (
            <div className="py-16 text-center text-sm text-[#78716C]">
              <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-[#B45309]" />
              Loading property photographs...
            </div>
          ) : (
            <>
              {/* Section 1: Eligible Original Photographs & Style Selector */}
              <div className="bg-white border border-[#E7E2DA] rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="font-serif text-lg font-semibold text-[#1B1917]">
                      1. Select Style &amp; Original Project Images
                    </h4>
                    <p className="text-xs text-[#78716C]">
                      Choose a sketch style and convert individual photographs or bulk-convert all original images.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={eligibleImages.length === 0 || isBusy}
                      onClick={toggleSelectAll}
                      className="px-3 py-1.5 rounded-lg border border-[#D6D0C7] text-xs font-semibold text-[#1B1917] hover:bg-[#FAF8F5] disabled:opacity-50"
                    >
                      {selectedUrls.length === eligibleImages.length && eligibleImages.length > 0
                        ? 'Deselect All'
                        : `Select All (${eligibleImages.length})`}
                    </button>
                    <button
                      type="button"
                      disabled={selectedUrls.length === 0 || isBusy}
                      onClick={() => void convertImages(selectedUrls)}
                      className="px-4 py-1.5 rounded-lg bg-[#1B1917] hover:bg-[#B45309] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition-colors"
                    >
                      {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PenTool className="w-3.5 h-3.5" />}
                      Convert Selected ({selectedUrls.length})
                    </button>
                    <button
                      type="button"
                      disabled={eligibleImages.length === 0 || isBusy}
                      onClick={() => void convertImages(eligibleImages)}
                      className="px-4 py-1.5 rounded-lg bg-[#263B59] hover:bg-[#1c2d45] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition-colors"
                    >
                      <PenTool className="w-3.5 h-3.5" />
                      Convert All ({eligibleImages.length})
                    </button>
                  </div>
                </div>

                {/* Sketch Style Selector */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {SKETCH_STYLE_OPTIONS.map((opt) => {
                    const active = selectedStyle === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        disabled={isBusy}
                        onClick={() => setSelectedStyle(opt.key)}
                        className={`text-left p-3 rounded-xl border transition-colors ${
                          active
                            ? 'border-[#263B59] bg-[#263B59]/5 ring-1 ring-[#263B59]'
                            : 'border-[#E7E2DA] bg-[#FAF8F5] hover:border-[#263B59]/40'
                        }`}
                      >
                        <div className="text-xs font-semibold text-[#1B1917]">{opt.label}</div>
                        <div className="text-[11px] text-[#78716C] mt-0.5">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>

                {eligibleImages.length === 0 ? (
                  <div className="p-8 text-center text-sm text-[#78716C] border border-dashed border-[#D6D0C7] rounded-xl">
                    <ImageIcon className="w-7 h-7 mx-auto mb-2 text-[#A8A29E]" />
                    No eligible original photographs found for this listing. Add images via Edit Property first.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {eligibleImages.map((imgUrl, idx) => {
                      const isSelected = selectedUrls.includes(imgUrl);
                      const isConverting = convertingUrls.includes(imgUrl);
                      const latest = latestSketchForSource(imgUrl);
                      const errMsg = perImageErrors[imgUrl];
                      return (
                        <div
                          key={imgUrl}
                          className={`rounded-xl border overflow-hidden transition-all flex flex-col ${
                            isSelected ? 'border-[#B45309] ring-2 ring-amber-200 bg-amber-50/30' : 'border-[#E7E2DA] bg-[#FAF8F5]'
                          }`}
                        >
                          <div className="relative h-40 bg-[#EAE5DC]">
                            <img
                              src={imgUrl}
                              alt={`Original project photo ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => toggleSelect(imgUrl)}
                              className={`absolute top-2.5 left-2.5 w-6 h-6 rounded-md border flex items-center justify-center transition-colors ${
                                isSelected
                                  ? 'bg-[#B45309] border-[#B45309] text-white'
                                  : 'bg-white/95 border-[#D6D0C7] text-transparent hover:border-[#1B1917]'
                              }`}
                              aria-label={`Select image ${idx + 1}`}
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-[#1B1917]/80 text-white text-[10px] font-semibold">
                              {idx === 0 ? 'Cover Photo' : `Gallery #${idx}`}
                            </span>
                            {isConverting && (
                              <div className="absolute inset-0 bg-[#1B1917]/65 flex flex-col items-center justify-center text-white text-xs font-semibold gap-1.5">
                                <Loader2 className="w-5 h-5 animate-spin text-amber-400" />
                                Converting to 2D Sketch...
                              </div>
                            )}
                          </div>
                          <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              {latest ? (
                                <span
                                  className={`px-2 py-0.5 rounded font-semibold text-[11px] ${
                                    latest.status === 'Approved'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : latest.status === 'Rejected'
                                      ? 'bg-red-100 text-red-700'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  {latest.status === 'Approved'
                                    ? 'Approved'
                                    : latest.status === 'Rejected'
                                    ? 'Rejected'
                                    : 'Pending Review'}
                                </span>
                              ) : (
                                <span className="text-[#78716C] text-[11px]">Not yet converted</span>
                              )}
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void convertImages([imgUrl])}
                                className="px-2.5 py-1 rounded bg-[#1B1917] hover:bg-[#B45309] text-white text-[11px] font-semibold disabled:opacity-50"
                              >
                                {latest ? 'Regenerate' : 'Convert 2D'}
                              </button>
                            </div>
                            {errMsg && <p className="text-[11px] text-red-700 leading-snug">{errMsg}</p>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Section 2: Generated 2D Architectural Sketches */}
              <div className="bg-white border border-[#E7E2DA] rounded-2xl p-5">
                <div className="mb-4">
                  <h4 className="font-serif text-lg font-semibold text-[#1B1917]">
                    2. Generated 2D Architectural Sketches &amp; Approval Queue
                  </h4>
                  <p className="text-xs text-[#78716C]">
                    Compare side-by-side against the original photograph. Approving appends the 2D sketch to the property gallery without replacing the original photo.
                  </p>
                </div>

                {sketches.length === 0 ? (
                  <div className="p-8 text-center text-sm text-[#78716C] border border-dashed border-[#D6D0C7] rounded-xl">
                    No 2D sketches generated yet for this listing. Select one or more photographs above to generate architectural sketches.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {sketches.map((sk) => {
                      const busy = actionBusyId === sk.id || isBusy;
                      return (
                        <div
                          key={sk.id}
                          className="border border-[#E7E2DA] rounded-xl p-4 bg-[#FAF8F5] grid grid-cols-1 lg:grid-cols-12 gap-4 items-center"
                        >
                          {/* Side-by-side Original vs Sketch */}
                          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="bg-white border border-[#E7E2DA] rounded-lg overflow-hidden">
                              <div className="px-2.5 py-1.5 bg-[#F3EFE9] text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">
                                Original Photograph
                              </div>
                              <img
                                src={sk.sourceImageUrl}
                                alt="Original building photograph"
                                className="w-full h-44 object-cover"
                              />
                            </div>
                            <div
                              onClick={() => setPreviewSketch(sk)}
                              className="bg-white border border-[#E7E2DA] rounded-lg overflow-hidden cursor-zoom-in group"
                              title="Click to inspect full 2D architectural sketch"
                            >
                              <div className="px-2.5 py-1.5 bg-[#1B1917] text-[10px] font-semibold uppercase tracking-wider text-amber-300 flex items-center justify-between gap-2">
                                <span className="truncate">{getStyleLabel(sk.style)}</span>
                                <span className="text-[9px] text-white/70 group-hover:text-white shrink-0">Click to enlarge</span>
                              </div>
                              <img
                                src={sk.sketchUrl}
                                alt="Generated 2D architectural sketch"
                                className="w-full h-44 object-contain bg-white p-1"
                              />
                            </div>
                          </div>

                          {/* Status & Moderation Controls */}
                          <div className="lg:col-span-4 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`px-2.5 py-1 rounded text-xs font-semibold ${
                                  sk.status === 'Approved'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : sk.status === 'Rejected'
                                    ? 'bg-red-100 text-red-700'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {sk.status === 'Approved'
                                  ? 'Approved • In Gallery'
                                  : sk.status === 'Rejected'
                                  ? 'Rejected'
                                  : 'Pending Admin Review'}
                              </span>
                              <span className="text-[11px] text-[#78716C]">
                                {new Date(sk.createdAt).toLocaleDateString('en-IN')}
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                disabled={busy || sk.status === 'Approved'}
                                onClick={() => void handleModerate(sk.id, 'approve')}
                                className="px-3 py-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-45"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {sk.status === 'Approved' ? 'Approved' : 'Approve'}
                              </button>
                              <button
                                type="button"
                                disabled={busy || sk.status === 'Rejected'}
                                onClick={() => void handleModerate(sk.id, 'reject')}
                                className="px-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-45"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Reject
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleRegenerateSketch(sk)}
                                className="px-3 py-2 rounded-lg border border-[#D6D0C7] bg-white hover:bg-[#F3EFE9] text-[#1B1917] text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-45"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                                Regenerate
                              </button>
                              <a
                                href={sk.sketchUrl}
                                download={`${listingTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${sk.id}.png`}
                                className="px-3 py-2 rounded-lg border border-[#D6D0C7] bg-white hover:bg-[#F3EFE9] text-[#1B1917] text-xs font-semibold flex items-center justify-center gap-1.5"
                              >
                                <Download className="w-3.5 h-3.5" />
                                Download
                              </a>
                            </div>

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDelete(sk.id)}
                              className="w-full px-3 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-45"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Delete Sketch
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-white border-t border-[#E7E2DA] flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-lg bg-[#1B1917] hover:bg-[#B45309] text-white text-sm font-semibold transition-colors"
          >
            Done
          </button>
        </div>
      </div>

      {/* Lightbox Preview */}
      {previewSketch && (
        <div
          onClick={() => setPreviewSketch(null)}
          className="fixed inset-0 z-[60] bg-black/85 flex items-center justify-center p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-4xl w-full overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 bg-[#1B1917] text-white flex items-center justify-between text-sm">
              <span className="font-semibold">2D Architectural Sketch Preview</span>
              <button
                type="button"
                onClick={() => setPreviewSketch(null)}
                className="text-white/80 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-white flex items-center justify-center">
              <img
                src={previewSketch.sketchUrl}
                alt="Full 2D architectural sketch"
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
