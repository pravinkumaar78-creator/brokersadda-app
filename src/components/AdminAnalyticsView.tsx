import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpDown,
  ArrowUpRight,
  BarChart3,
  Building2,
  Calendar,
  Download,
  Eye,
  FileSpreadsheet,
  Globe2,
  Inbox,
  MapPin,
  MonitorSmartphone,
  RefreshCw,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import type {
  AnalyticsDatePreset,
  AnalyticsKpiValue,
  AnalyticsOverviewResponse,
  BreakdownRow,
  LiveVisitorsResponse,
  ProjectDetailAnalyticsResponse,
  ProjectPerformanceRow,
} from '../types/analytics.ts';
import { apiRequest, downloadCsvWithAuth } from '../lib/api.ts';
import { ResilientImage } from './BrandChrome.tsx';
import type { AppRoute } from './Header.tsx';

type AnalyticsSubTab =
  | 'overview'
  | 'live'
  | 'traffic'
  | 'geographic'
  | 'projects'
  | 'devices'
  | 'demographics'
  | 'enquiries'
  | 'reports';

const SUB_TABS: { key: AnalyticsSubTab; label: string; icon: React.ReactNode }[] = [
  { key: 'overview', label: 'Overview', icon: <BarChart3 className="w-3.5 h-3.5" /> },
  { key: 'live', label: 'Live Visitors', icon: <Activity className="w-3.5 h-3.5" /> },
  { key: 'traffic', label: 'Traffic Sources', icon: <TrendingUp className="w-3.5 h-3.5" /> },
  { key: 'geographic', label: 'Geographic Analytics', icon: <Globe2 className="w-3.5 h-3.5" /> },
  { key: 'projects', label: 'Project Performance', icon: <Building2 className="w-3.5 h-3.5" /> },
  { key: 'devices', label: 'Device Analytics', icon: <MonitorSmartphone className="w-3.5 h-3.5" /> },
  { key: 'demographics', label: 'Visitor Demographics', icon: <Users className="w-3.5 h-3.5" /> },
  { key: 'enquiries', label: 'Enquiry Analytics', icon: <Inbox className="w-3.5 h-3.5" /> },
  { key: 'reports', label: 'Reports', icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
];

const DATE_PRESETS: { key: AnalyticsDatePreset; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: '7d', label: 'Last 7 Days' },
  { key: '30d', label: 'Last 30 Days' },
  { key: '90d', label: 'Last 90 Days' },
  { key: 'this_month', label: 'This Month' },
  { key: 'last_month', label: 'Last Month' },
  { key: 'custom', label: 'Custom Range' },
];

// Geographic tile-map grid of Indian States & UTs for crisp interactive SVG visualization
const INDIA_STATE_TILES: Array<{ code: string; name: string; col: number; row: number }> = [
  { code: 'JK', name: 'Jammu and Kashmir', col: 2, row: 0 },
  { code: 'LA', name: 'Ladakh', col: 3, row: 0 },
  { code: 'HP', name: 'Himachal Pradesh', col: 3, row: 1 },
  { code: 'PB', name: 'Punjab', col: 2, row: 1 },
  { code: 'CH', name: 'Chandigarh', col: 2, row: 2 },
  { code: 'UK', name: 'Uttarakhand', col: 4, row: 1 },
  { code: 'HR', name: 'Haryana', col: 1, row: 2 },
  { code: 'DL', name: 'Delhi', col: 3, row: 2 },
  { code: 'RJ', name: 'Rajasthan', col: 1, row: 3 },
  { code: 'UP', name: 'Uttar Pradesh', col: 4, row: 2 },
  { code: 'BR', name: 'Bihar', col: 5, row: 2 },
  { code: 'SK', name: 'Sikkim', col: 6, row: 1 },
  { code: 'AR', name: 'Arunachal Pradesh', col: 8, row: 1 },
  { code: 'AS', name: 'Assam', col: 7, row: 2 },
  { code: 'NL', name: 'Nagaland', col: 8, row: 2 },
  { code: 'ML', name: 'Meghalaya', col: 7, row: 3 },
  { code: 'MN', name: 'Manipur', col: 8, row: 3 },
  { code: 'TR', name: 'Tripura', col: 6, row: 3 },
  { code: 'MZ', name: 'Mizoram', col: 7, row: 4 },
  { code: 'GJ', name: 'Gujarat', col: 0, row: 4 },
  { code: 'MP', name: 'Madhya Pradesh', col: 2, row: 3 },
  { code: 'JH', name: 'Jharkhand', col: 5, row: 3 },
  { code: 'WB', name: 'West Bengal', col: 6, row: 2 },
  { code: 'CT', name: 'Chhattisgarh', col: 4, row: 3 },
  { code: 'OR', name: 'Odisha', col: 5, row: 4 },
  { code: 'MH', name: 'Maharashtra', col: 1, row: 4 },
  { code: 'TG', name: 'Telangana', col: 3, row: 4 },
  { code: 'GA', name: 'Goa', col: 1, row: 5 },
  { code: 'KA', name: 'Karnataka', col: 2, row: 5 },
  { code: 'AP', name: 'Andhra Pradesh', col: 4, row: 4 },
  { code: 'KL', name: 'Kerala', col: 2, row: 6 },
  { code: 'TN', name: 'Tamil Nadu', col: 3, row: 6 },
  { code: 'PY', name: 'Puducherry', col: 4, row: 6 },
];

function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '0s';
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  if (m === 0) return `${s}s`;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

function formatNumber(n: number): string {
  return Number.isFinite(n) ? n.toLocaleString('en-IN') : '0';
}

function formatPercent(n: number): string {
  return `${Number.isFinite(n) ? n.toFixed(1) : '0.0'}%`;
}

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const m = Math.floor(diffSec / 60);
  return `${m}m ago`;
}

function KpiCard({
  label,
  metric,
  formatted,
  invertTrendColor = false,
}: {
  label: string;
  metric: AnalyticsKpiValue;
  formatted: string;
  invertTrendColor?: boolean;
}) {
  const delta = metric.changePercent;
  const hasDelta = delta !== null && Number.isFinite(delta);
  const isPositive = hasDelta && delta > 0;
  const isNegative = hasDelta && delta < 0;
  const isGood = invertTrendColor ? isNegative : isPositive;
  const isBad = invertTrendColor ? isPositive : isNegative;

  return (
    <div className="bg-white border border-[#E8EBEF] p-4 flex flex-col justify-between min-h-[112px]">
      <p className="text-[11px] font-medium text-[#78818C] leading-snug">{label}</p>
      <p className="text-2xl font-semibold text-[#263B59] tabular-nums mt-2">{formatted}</p>
      <div className="mt-2 text-[11px] flex items-center gap-1">
        {hasDelta ? (
          <>
            {isPositive && (
              <ArrowUpRight className={`w-3.5 h-3.5 ${isGood ? 'text-[#26845B]' : 'text-[#B45309]'}`} />
            )}
            {isNegative && (
              <ArrowDownRight className={`w-3.5 h-3.5 ${isGood ? 'text-[#26845B]' : 'text-red-600'}`} />
            )}
            <span
              className={`font-medium tabular-nums ${
                isGood ? 'text-[#26845B]' : isBad ? 'text-red-700' : 'text-[#78818C]'
              }`}
            >
              {delta > 0 ? `+${delta.toFixed(1)}%` : `${delta.toFixed(1)}%`}
            </span>
            <span className="text-[#8295A9]">vs prior period</span>
          </>
        ) : (
          <span className="text-[#8295A9]">No prior period data</span>
        )}
      </div>
    </div>
  );
}

function HorizontalBarList({
  rows,
  emptyMessage,
}: {
  rows: BreakdownRow[];
  emptyMessage: string;
}) {
  if (!rows || rows.length === 0) {
    return <p className="text-xs text-[#78818C] py-6 text-center">{emptyMessage}</p>;
  }
  const maxVal = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="space-y-3">
      {rows.map((row) => (
        <div key={row.label} className="space-y-1">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-medium text-[#252B33] truncate">{row.label}</span>
            <span className="font-mono text-[11px] text-[#78818C] tabular-nums shrink-0">
              {formatNumber(row.count)} ({row.sharePercent.toFixed(1)}%)
            </span>
          </div>
          <div className="h-2 bg-[#F7F8FA] border border-[#E8EBEF] overflow-hidden">
            <div
              className="h-full bg-[#263B59] transition-all"
              style={{ width: `${Math.max(2, Math.round((row.count / maxVal) * 100))}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function DailyTrendChart({
  data,
}: {
  data: Array<{ date: string; visits: number; pageViews: number; enquiries: number }>;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-xs text-[#78818C] border border-dashed border-[#E8EBEF]">
        No traffic recorded in this date range yet.
      </div>
    );
  }

  const width = 760;
  const height = 220;
  const padL = 42;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxY = Math.max(1, ...data.map((d) => Math.max(d.visits, d.pageViews)));
  const xStep = data.length > 1 ? plotW / (data.length - 1) : 0;

  const toX = (i: number) => (data.length === 1 ? padL + plotW / 2 : padL + i * xStep);
  const toY = (v: number) => padT + plotH - (v / maxY) * plotH;

  const visitsPoints = data.map((d, i) => `${toX(i)},${toY(d.visits)}`).join(' ');
  const pageViewsPoints = data.map((d, i) => `${toX(i)},${toY(d.pageViews)}`).join(' ');
  const barWidth = Math.max(4, Math.min(20, Math.floor(plotW / Math.max(data.length, 6)) - 4));

  const labelStep = Math.max(1, Math.ceil(data.length / 7));
  const activePoint = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#78818C]">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-[#263B59] inline-block" /> Page Views
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-[#C8A96B] inline-block" /> Visits
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 bg-[#26845B]/35 border border-[#26845B] inline-block" /> Enquiries
          </span>
        </div>
        {activePoint && (
          <div className="font-mono text-[#263B59] tabular-nums">
            {activePoint.date} · Visits: {activePoint.visits} · Views: {activePoint.pageViews} · Enquiries: {activePoint.enquiries}
          </div>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[520px] h-56 select-none">
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const y = padT + plotH * (1 - t);
            const val = Math.round(maxY * t);
            return (
              <g key={t}>
                <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#E8EBEF" strokeDasharray="3 3" />
                <text x={padL - 8} y={y + 3} textAnchor="end" fontSize="10" fill="#8295A9">
                  {val}
                </text>
              </g>
            );
          })}

          {data.map((d, i) => {
            const cx = toX(i);
            const enqHeight = d.enquiries > 0 ? Math.max(4, (d.enquiries / maxY) * plotH) : 0;
            return (
              <g key={d.date}>
                {enqHeight > 0 && (
                  <rect
                    x={cx - barWidth / 2}
                    y={padT + plotH - enqHeight}
                    width={barWidth}
                    height={enqHeight}
                    fill="#26845B"
                    fillOpacity="0.28"
                    stroke="#26845B"
                    strokeWidth="0.75"
                  />
                )}
              </g>
            );
          })}

          {data.length > 1 && (
            <>
              <polyline fill="none" stroke="#263B59" strokeWidth="2" points={pageViewsPoints} />
              <polyline fill="none" stroke="#C8A96B" strokeWidth="2" points={visitsPoints} />
            </>
          )}

          {data.map((d, i) => {
            const cx = toX(i);
            return (
              <g key={`pt-${d.date}`}>
                <circle
                  cx={cx}
                  cy={toY(d.pageViews)}
                  r={hoveredIdx === i ? 4.5 : 2.5}
                  fill="#263B59"
                />
                <circle
                  cx={cx}
                  cy={toY(d.visits)}
                  r={hoveredIdx === i ? 4.5 : 2.5}
                  fill="#C8A96B"
                />
                <rect
                  x={cx - Math.max(8, xStep / 2)}
                  y={padT}
                  width={Math.max(16, xStep || 24)}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHoveredIdx(i)}
                  onMouseLeave={() => setHoveredIdx(null)}
                />
                {(i % labelStep === 0 || i === data.length - 1) && (
                  <text x={cx} y={height - 10} textAnchor="middle" fontSize="10" fill="#78818C">
                    {d.date.slice(5)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

function DeviceDonutChart({ categories }: { categories: BreakdownRow[] }) {
  const total = categories.reduce((s, c) => s + c.count, 0);
  const colors: Record<string, string> = {
    Mobile: '#263B59',
    Desktop: '#C8A96B',
    Tablet: '#26845B',
  };
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative w-40 h-40 shrink-0">
        <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90">
          <circle cx="80" cy="80" r={radius} fill="none" stroke="#F7F8FA" strokeWidth="18" />
          {total > 0 &&
            categories.map((cat) => {
              const frac = cat.count / total;
              const dash = frac * circumference;
              const currentOffset = offset;
              offset += dash;
              return (
                <circle
                  key={cat.label}
                  cx="80"
                  cy="80"
                  r={radius}
                  fill="none"
                  stroke={colors[cat.label] || '#8295A9'}
                  strokeWidth="18"
                  strokeDasharray={`${dash} ${circumference - dash}`}
                  strokeDashoffset={-currentOffset}
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-xl font-semibold text-[#263B59] tabular-nums">{formatNumber(total)}</span>
          <span className="text-[10px] uppercase tracking-wider text-[#78818C]">Sessions</span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2.5">
        {categories.map((cat) => (
          <div key={cat.label} className="flex items-center justify-between border border-[#E8EBEF] px-3.5 py-2.5 bg-[#F7F8FA]/50">
            <div className="flex items-center gap-2.5 text-xs font-medium text-[#252B33]">
              <span
                className="w-3 h-3 inline-block shrink-0"
                style={{ backgroundColor: colors[cat.label] || '#8295A9' }}
              />
              <span>{cat.label}</span>
            </div>
            <div className="text-xs font-mono text-[#263B59] tabular-nums">
              {formatNumber(cat.count)} <span className="text-[#78818C]">({cat.sharePercent.toFixed(1)}%)</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminAnalyticsView({
  onNavigate,
}: {
  onNavigate: (next: AppRoute) => void;
}) {
  const [subTab, setSubTab] = useState<AnalyticsSubTab>('overview');
  const [preset, setPreset] = useState<AnalyticsDatePreset>('30d');
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date(Date.now() - 29 * 86400000);
    return d.toISOString().slice(0, 10);
  });
  const [customEnd, setCustomEnd] = useState(() => new Date().toISOString().slice(0, 10));

  const [overview, setOverview] = useState<AnalyticsOverviewResponse | null>(null);
  const [live, setLive] = useState<LiveVisitorsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Live auto-refresh
  const [autoRefreshLive, setAutoRefreshLive] = useState(true);

  // Geographic map inspector
  const [selectedStateName, setSelectedStateName] = useState<string | null>(null);

  // Project performance table filters & detail modal
  const [projectSearch, setProjectSearch] = useState('');
  const [projectSortBy, setProjectSortBy] = useState<
    'totalViews' | 'uniqueVisitors' | 'avgTimeSpentSeconds' | 'shortlistCount' | 'enquiriesCount' | 'conversionRate'
  >('totalViews');
  const [projectSortDir, setProjectSortDir] = useState<'desc' | 'asc'>('desc');
  const [rankingView, setRankingView] = useState<
    'mostViewed' | 'mostEngaging' | 'mostShortlisted' | 'mostEnquired' | 'highestConversion'
  >('mostViewed');
  const [projectDetail, setProjectDetail] = useState<ProjectDetailAnalyticsResponse | null>(null);
  const [loadingProjectDetail, setLoadingProjectDetail] = useState(false);

  // Reports / GA4 / Privacy settings form state
  const [ga4Input, setGa4Input] = useState('');
  const [ga4EnabledInput, setGa4EnabledInput] = useState(false);
  const [retentionInput, setRetentionInput] = useState(180);
  const [activeWindowInput, setActiveWindowInput] = useState(5);
  const [minDemoGroupInput, setMinDemoGroupInput] = useState(5);
  const [monthlyEnabledInput, setMonthlyEnabledInput] = useState(false);
  const [monthlyEmailInput, setMonthlyEmailInput] = useState('');
  const [purgeBeforeDate, setPurgeBeforeDate] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const buildQueryParams = useCallback(() => {
    const sp = new URLSearchParams({ preset });
    if (preset === 'custom') {
      sp.set('startDate', customStart);
      sp.set('endDate', customEnd);
    }
    return sp.toString();
  }, [preset, customStart, customEnd]);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<AnalyticsOverviewResponse>(
        `/api/admin/analytics/overview?${buildQueryParams()}`
      );
      setOverview(res);
      setGa4Input(res.privacyAndSystem.config.ga4MeasurementId || '');
      setGa4EnabledInput(Boolean(res.privacyAndSystem.config.ga4Enabled));
      setRetentionInput(res.privacyAndSystem.config.retentionDays || 180);
      setActiveWindowInput(res.privacyAndSystem.config.activeWindowMinutes || 5);
      setMinDemoGroupInput(res.privacyAndSystem.config.minDemographicGroupSize || 5);
      setMonthlyEnabledInput(Boolean(res.privacyAndSystem.config.monthlySummaryEnabled));
      setMonthlyEmailInput(res.privacyAndSystem.config.monthlySummaryEmail || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load analytics data.');
    } finally {
      setLoading(false);
    }
  }, [buildQueryParams]);

  const loadLive = useCallback(async () => {
    try {
      const res = await apiRequest<LiveVisitorsResponse>('/api/admin/analytics/live');
      setLive(res);
    } catch {
      // Keep previous live snapshot on transient error
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    void loadLive();
  }, [loadLive]);

  useEffect(() => {
    if (subTab !== 'live' || !autoRefreshLive) return;
    const id = window.setInterval(() => {
      void loadLive();
    }, 10_000);
    return () => window.clearInterval(id);
  }, [subTab, autoRefreshLive, loadLive]);

  const openProjectDetail = async (listingId: string) => {
    setLoadingProjectDetail(true);
    try {
      const detail = await apiRequest<ProjectDetailAnalyticsResponse>(
        `/api/admin/analytics/project/${encodeURIComponent(listingId)}?${buildQueryParams()}`
      );
      setProjectDetail(detail);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Unable to load project analytics.');
    } finally {
      setLoadingProjectDetail(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await apiRequest('/api/admin/analytics/config', {
        method: 'PATCH',
        body: {
          ga4MeasurementId: ga4Input.trim(),
          ga4Enabled: ga4EnabledInput,
          retentionDays: retentionInput,
          activeWindowMinutes: activeWindowInput,
          minDemographicGroupSize: minDemoGroupInput,
          monthlySummaryEnabled: monthlyEnabledInput,
          monthlySummaryEmail: monthlyEmailInput.trim(),
        },
      });
      await loadOverview();
      showNotice('Analytics, GA4, and privacy settings updated.');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Failed to save analytics settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleRetentionPurge = async (customBefore?: string) => {
    try {
      const res = await apiRequest<{ removedEvents: number; remainingEvents: number }>(
        '/api/admin/analytics/retention-purge',
        {
          method: 'POST',
          body: customBefore ? { beforeDate: customBefore } : {},
        }
      );
      await loadOverview();
      showNotice(`Purged ${res.removedEvents} analytics event(s). Remaining: ${res.remainingEvents}.`);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Failed to purge analytics data.');
    }
  };

  const handleGenerateMonthlySummary = async () => {
    try {
      await apiRequest('/api/admin/analytics/monthly-summary/generate', { method: 'POST' });
      await loadOverview();
      showNotice('Monthly analytics summary generated and logged.');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Unable to generate monthly summary.');
    }
  };

  const handleExportCsv = async (type: 'date_wise' | 'projects' | 'traffic_sources' | 'geographic') => {
    try {
      const url = `/api/admin/analytics/export.csv?type=${type}&${buildQueryParams()}`;
      const dateStamp = overview ? `${overview.range.startDate}_to_${overview.range.endDate}` : 'report';
      await downloadCsvWithAuth(url, `brokersadda-${type}-${dateStamp}.csv`);
      showNotice(`Exported ${type.replace('_', ' ')} CSV report.`);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Unable to export CSV report.');
    }
  };

  const sortedProjects = useMemo(() => {
    if (!overview) return [];
    const q = projectSearch.trim().toLowerCase();
    const filtered = overview.projectPerformance.rows.filter(
      (p) =>
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.cityName.toLowerCase().includes(q) ||
        p.localityName.toLowerCase().includes(q)
    );
    return [...filtered].sort((a, b) => {
      const diff = a[projectSortBy] - b[projectSortBy];
      return projectSortDir === 'desc' ? -diff : diff;
    });
  }, [overview, projectSearch, projectSortBy, projectSortDir]);

  const stateMetricMap = useMemo(() => {
    const map = new Map<string, { visitors: number; sessions: number; enquiries: number; sharePercent: number }>();
    if (!overview) return map;
    for (const st of overview.geographic.states) {
      map.set(st.name.toLowerCase(), {
        visitors: st.visitors,
        sessions: st.sessions,
        enquiries: st.enquiries,
        sharePercent: st.sharePercent,
      });
    }
    return map;
  }, [overview]);

  const maxStateVisitors = useMemo(() => {
    if (!overview || overview.geographic.states.length === 0) return 1;
    return Math.max(1, ...overview.geographic.states.map((s) => s.visitors));
  }, [overview]);

  const toggleProjectSort = (
    col: 'totalViews' | 'uniqueVisitors' | 'avgTimeSpentSeconds' | 'shortlistCount' | 'enquiriesCount' | 'conversionRate'
  ) => {
    if (projectSortBy === col) {
      setProjectSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setProjectSortBy(col);
      setProjectSortDir('desc');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Sub-Navigation */}
      <div className="bg-white border border-[#E8EBEF] p-5 md:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-widest text-[#C8A96B]">
              First-Party Intelligence · Privacy Compliant
            </p>
            <h2 className="text-2xl font-semibold text-[#263B59] mt-0.5">
              Analytics & Visitor Insights
            </h2>
            <p className="text-xs text-[#78818C] mt-1">
              Connected directly to live BrokersAdda.in traffic, property views, and verified database enquiries. Zero sample or fabricated figures.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {live && (
              <button
                type="button"
                onClick={() => setSubTab('live')}
                className="inline-flex items-center gap-2 px-3 py-2 border border-[#26845B]/30 bg-[#26845B]/5 text-xs font-medium text-[#26845B]"
              >
                <span className="w-2 h-2 bg-[#26845B] rounded-full animate-pulse" />
                <span className="tabular-nums">{live.activeVisitorsCount} Live Now</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                void loadOverview();
                void loadLive();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#E8EBEF] text-xs font-medium text-[#263B59] hover:border-[#263B59] transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </div>

        {/* 9 Subsection Tabs */}
        <div className="flex flex-wrap gap-1.5 border-t border-[#E8EBEF] pt-4">
          {SUB_TABS.map((t) => {
            const active = subTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setSubTab(t.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border transition-colors ${
                  active
                    ? 'bg-[#263B59] text-white border-[#263B59]'
                    : 'bg-white text-[#252B33] border-[#E8EBEF] hover:border-[#263B59]'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Global Date Range Filter (hidden only on Live Visitors) */}
        {subTab !== 'live' && (
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-t border-[#E8EBEF] pt-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#78818C] mr-1">
                <Calendar className="w-3.5 h-3.5 text-[#C8A96B]" /> Period:
              </span>
              {DATE_PRESETS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setPreset(p.key)}
                  className={`px-2.5 py-1.5 text-[11px] font-medium border transition-colors ${
                    preset === p.key
                      ? 'border-[#C8A96B] bg-[#C8A96B]/15 text-[#263B59]'
                      : 'border-[#E8EBEF] bg-[#F7F8FA] text-[#78818C] hover:text-[#263B59]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {preset === 'custom' && (
                <>
                  <input
                    type="date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    aria-label="Custom start date"
                    className="h-8 px-2.5 text-xs border border-[#E8EBEF] bg-white focus:outline-none focus:border-[#263B59]"
                  />
                  <span className="text-xs text-[#78818C]">to</span>
                  <input
                    type="date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    aria-label="Custom end date"
                    className="h-8 px-2.5 text-xs border border-[#E8EBEF] bg-white focus:outline-none focus:border-[#263B59]"
                  />
                  <button
                    type="button"
                    onClick={() => void loadOverview()}
                    className="h-8 px-3 bg-[#263B59] text-white text-xs font-medium hover:bg-[#1c2d45]"
                  >
                    Apply
                  </button>
                </>
              )}
              {overview && (
                <span className="text-[11px] font-mono text-[#78818C] tabular-nums">
                  {overview.range.startDate} → {overview.range.endDate}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {notice && (
        <div className="border border-[#26845B]/30 bg-[#26845B]/5 px-4 py-3 text-xs text-[#26845B] font-medium">
          {notice}
        </div>
      )}

      {error && (
        <div className="border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {loading && !overview ? (
        <div className="bg-white border border-[#E8EBEF] p-12 text-center text-xs text-[#78818C]">
          Loading analytics metrics...
        </div>
      ) : !overview ? null : (
        <>
          {/* ================================================================ */}
          {/* 1. OVERVIEW DASHBOARD                                           */}
          {/* ================================================================ */}
          {subTab === 'overview' && (
            <div className="space-y-6">
              {/* 8 KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <KpiCard
                  label="Total Website Visits"
                  metric={overview.kpis.totalVisits}
                  formatted={formatNumber(overview.kpis.totalVisits.value)}
                />
                <KpiCard
                  label="Unique Visitors"
                  metric={overview.kpis.uniqueVisitors}
                  formatted={formatNumber(overview.kpis.uniqueVisitors.value)}
                />
                <KpiCard
                  label="Total Page Views"
                  metric={overview.kpis.totalPageViews}
                  formatted={formatNumber(overview.kpis.totalPageViews.value)}
                />
                <KpiCard
                  label="Average Session Duration"
                  metric={overview.kpis.avgSessionDurationSeconds}
                  formatted={formatDuration(overview.kpis.avgSessionDurationSeconds.value)}
                />
                <KpiCard
                  label="Bounce Rate"
                  metric={overview.kpis.bounceRate}
                  formatted={formatPercent(overview.kpis.bounceRate.value)}
                  invertTrendColor
                />
                <KpiCard
                  label="Engagement Rate"
                  metric={overview.kpis.engagementRate}
                  formatted={formatPercent(overview.kpis.engagementRate.value)}
                />
                <KpiCard
                  label="Total Property Enquiries"
                  metric={overview.kpis.totalEnquiries}
                  formatted={formatNumber(overview.kpis.totalEnquiries.value)}
                />
                <KpiCard
                  label="Enquiry Conversion Rate"
                  metric={overview.kpis.enquiryConversionRate}
                  formatted={formatPercent(overview.kpis.enquiryConversionRate.value)}
                />
              </div>

              {/* Daily Traffic & Enquiry Trend */}
              <div className="bg-white border border-[#E8EBEF] p-5 md:p-6">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-sm font-semibold text-[#263B59]">
                      Daily Visits, Page Views & Enquiries
                    </h3>
                    <p className="text-[11px] text-[#78818C]">
                      Hover any day to inspect exact traffic and enquiry totals.
                    </p>
                  </div>
                </div>
                <DailyTrendChart data={overview.dailyTrend} />
              </div>

              {/* Conversion Funnel + Engagement Metrics */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-6 bg-white border border-[#E8EBEF] p-5 md:p-6 space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-[#263B59]">
                      Property Discovery Conversion Funnel
                    </h3>
                    <p className="text-[11px] text-[#78818C]">
                      Website Visit → Property View → Shortlist → Enquiry → Site Visit Request
                    </p>
                  </div>
                  <div className="space-y-3">
                    {overview.funnel.map((stage, idx) => {
                      const base = Math.max(1, overview.funnel[0]?.count || 1);
                      const widthPct = stage.count > 0 ? Math.max(6, Math.round((stage.count / base) * 100)) : 0;
                      return (
                        <div key={stage.stage} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-[#252B33]">
                              {idx + 1}. {stage.stage}
                            </span>
                            <span className="font-mono text-[11px] text-[#263B59] tabular-nums">
                              {formatNumber(stage.count)}
                              {stage.conversionFromPrevious !== null && (
                                <span className="text-[#78818C] ml-2">
                                  ({stage.conversionFromPrevious.toFixed(1)}% of prev)
                                </span>
                              )}
                            </span>
                          </div>
                          <div className="h-3 bg-[#F7F8FA] border border-[#E8EBEF]">
                            <div
                              className="h-full transition-all"
                              style={{
                                width: `${widthPct}%`,
                                backgroundColor: idx >= 3 ? '#26845B' : idx === 2 ? '#C8A96B' : '#263B59',
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="lg:col-span-6 bg-white border border-[#E8EBEF] p-5 md:p-6 space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-[#263B59]">
                      Visitor Engagement Breakdown
                    </h3>
                    <p className="text-[11px] text-[#78818C]">
                      Measured interactions across search, gallery, shortlist, and enquiry actions.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {[
                      { label: 'Avg Time on Site', val: formatDuration(overview.engagement.avgTimeOnWebsiteSeconds) },
                      { label: 'Avg Property Detail Time', val: formatDuration(overview.engagement.avgTimeOnPropertyDetailsSeconds) },
                      { label: 'Gallery Interactions', val: formatNumber(overview.engagement.galleryInteractions) },
                      { label: 'Search Usage', val: formatNumber(overview.engagement.searchUsage) },
                      { label: 'Filter Usage', val: formatNumber(overview.engagement.filterUsage) },
                      { label: 'Favourite Actions', val: formatNumber(overview.engagement.favouriteActions) },
                      { label: 'Enquiry Clicks', val: formatNumber(overview.engagement.enquiryButtonClicks) },
                      { label: 'Phone / WhatsApp Clicks', val: formatNumber(overview.engagement.phoneNumberClicks + overview.engagement.whatsappButtonClicks) },
                      { label: 'Site Visit Requests', val: formatNumber(overview.engagement.siteVisitRequests) },
                    ].map((item) => (
                      <div key={item.label} className="border border-[#E8EBEF] bg-[#F7F8FA]/60 p-3">
                        <p className="text-[10px] text-[#78818C] leading-snug">{item.label}</p>
                        <p className="text-base font-semibold text-[#263B59] tabular-nums mt-1">{item.val}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Most Viewed Property Images */}
              <div className="bg-white border border-[#E8EBEF] p-5 md:p-6">
                <h3 className="text-sm font-semibold text-[#263B59] mb-1">
                  Most Viewed Property Images
                </h3>
                <p className="text-[11px] text-[#78818C] mb-4">
                  Images interacted with most frequently across property galleries.
                </p>
                {overview.engagement.mostViewedImages.length === 0 ? (
                  <p className="text-xs text-[#78818C] py-6 text-center border border-dashed border-[#E8EBEF]">
                    No property image views recorded for this period yet.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    {overview.engagement.mostViewedImages.map((img, i) => (
                      <div key={`${img.imageUrl}-${i}`} className="border border-[#E8EBEF] bg-[#F7F8FA]">
                        <div className="aspect-[4/3] overflow-hidden">
                          <ResilientImage
                            src={img.imageUrl}
                            alt={img.listingTitle || 'Viewed property image'}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="p-2">
                          <p className="text-[11px] font-medium text-[#263B59] truncate">
                            {img.listingTitle || 'Property Image'}
                          </p>
                          <p className="text-[10px] font-mono text-[#78818C] tabular-nums">
                            {formatNumber(img.views)} views
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* 2. LIVE VISITORS                                                */}
          {/* ================================================================ */}
          {subTab === 'live' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E8EBEF] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-[#252B33]">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#26845B] animate-pulse" />
                  <span>
                    Active window: last <strong>{live?.windowMinutes || 5} minutes</strong>
                    {live?.updatedAt ? ` · Updated ${formatRelativeTime(live.updatedAt)}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-2 text-xs text-[#252B33] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoRefreshLive}
                      onChange={(e) => setAutoRefreshLive(e.target.checked)}
                      className="accent-[#263B59]"
                    />
                    Auto-refresh (10s)
                  </label>
                  <button
                    type="button"
                    onClick={() => void loadLive()}
                    className="px-3 py-1.5 border border-[#E8EBEF] text-xs font-medium text-[#263B59] hover:border-[#263B59]"
                  >
                    Refresh Now
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: 'Currently Active Visitors', val: live?.activeVisitorsCount ?? 0 },
                  { label: 'Active Sessions', val: live?.activeSessionsCount ?? 0 },
                  { label: 'Currently Viewed Pages', val: live?.currentlyViewedPages.length ?? 0 },
                  { label: 'Property Pages Active', val: live?.activePropertyPages.length ?? 0 },
                ].map((c) => (
                  <div key={c.label} className="bg-white border border-[#E8EBEF] p-4">
                    <p className="text-[11px] font-medium text-[#78818C]">{c.label}</p>
                    <p className="text-2xl font-semibold text-[#263B59] tabular-nums mt-2">
                      {formatNumber(c.val)}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-[#E8EBEF] p-5">
                  <h3 className="text-sm font-semibold text-[#263B59] mb-3">Currently Viewed Pages</h3>
                  {!live || live.currentlyViewedPages.length === 0 ? (
                    <p className="text-xs text-[#78818C] py-6 text-center">No active pages right now.</p>
                  ) : (
                    <div className="divide-y divide-[#E8EBEF]">
                      {live.currentlyViewedPages.map((p) => (
                        <div key={p.pageUrl} className="py-2.5 flex items-center justify-between text-xs gap-3">
                          <span className="font-mono text-[#252B33] truncate">{p.pageUrl}</span>
                          <span className="font-mono font-semibold text-[#263B59] tabular-nums shrink-0">
                            {p.activeCount} active
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white border border-[#E8EBEF] p-5">
                  <h3 className="text-sm font-semibold text-[#263B59] mb-3">Property Pages Being Viewed</h3>
                  {!live || live.activePropertyPages.length === 0 ? (
                    <p className="text-xs text-[#78818C] py-6 text-center">
                      No property detail pages currently being viewed.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#E8EBEF]">
                      {live.activePropertyPages.map((p) => (
                        <div key={p.listingId} className="py-2.5 flex items-center justify-between text-xs gap-3">
                          <div className="min-w-0">
                            <p className="font-medium text-[#263B59] truncate">{p.title}</p>
                            <p className="text-[11px] text-[#78818C]">{p.cityName}</p>
                          </div>
                          <span className="font-mono font-semibold text-[#26845B] tabular-nums shrink-0">
                            {p.activeCount} viewing
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-white border border-[#E8EBEF] p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold text-[#263B59]">
                    Live Anonymized Sessions
                  </h3>
                  <span className="text-[11px] text-[#78818C]">
                    Zero PII: no personal names, mobile numbers, emails, or IP addresses shown.
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F7F8FA] border-b border-[#E8EBEF] text-[#78818C]">
                        <th className="py-2.5 px-3 font-medium">Session</th>
                        <th className="py-2.5 px-3 font-medium">Current Page / Property</th>
                        <th className="py-2.5 px-3 font-medium">Approx. City</th>
                        <th className="py-2.5 px-3 font-medium">Device</th>
                        <th className="py-2.5 px-3 font-medium">Traffic Source</th>
                        <th className="py-2.5 px-3 font-medium text-right">Page Views</th>
                        <th className="py-2.5 px-3 font-medium text-right">Last Active</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8EBEF]">
                      {!live || live.activeSessions.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-[#78818C]">
                            No active visitor sessions in the current {live?.windowMinutes || 5}-minute window.
                          </td>
                        </tr>
                      ) : (
                        live.activeSessions.map((s) => (
                          <tr key={s.sessionId} className="hover:bg-[#F7F8FA]/60">
                            <td className="py-2.5 px-3 font-mono text-[#78818C]">
                              {s.sessionId.slice(0, 12)}…
                            </td>
                            <td className="py-2.5 px-3">
                              <p className="font-medium text-[#263B59]">{s.listingTitle || s.currentPage}</p>
                              {s.listingTitle && (
                                <p className="text-[10px] font-mono text-[#78818C]">{s.currentPage}</p>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-[#252B33]">
                              {s.approximateCity}
                              {s.approximateState && s.approximateState !== 'Unspecified' ? `, ${s.approximateState}` : ''}
                            </td>
                            <td className="py-2.5 px-3 text-[#252B33]">{s.deviceCategory}</td>
                            <td className="py-2.5 px-3 text-[#252B33]">{s.trafficSource}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">{s.pageViewsInSession}</td>
                            <td className="py-2.5 px-3 text-right text-[#78818C]">
                              {formatRelativeTime(s.lastActiveAt)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* 3. TRAFFIC SOURCES                                              */}
          {/* ================================================================ */}
          {subTab === 'traffic' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E8EBEF] p-5 md:p-6">
                <h3 className="text-sm font-semibold text-[#263B59] mb-1">
                  Acquisition Channels & Conversion Performance
                </h3>
                <p className="text-[11px] text-[#78818C] mb-4">
                  Visits, engagement, enquiries, and conversion rates grouped by real landing referrer and UTM tags.
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F7F8FA] border-b border-[#E8EBEF] text-[#78818C]">
                        <th className="py-2.5 px-3 font-medium">Traffic Source</th>
                        <th className="py-2.5 px-3 font-medium text-right">Visits</th>
                        <th className="py-2.5 px-3 font-medium text-right">Unique Visitors</th>
                        <th className="py-2.5 px-3 font-medium text-right">Page Views</th>
                        <th className="py-2.5 px-3 font-medium text-right">Engagement Rate</th>
                        <th className="py-2.5 px-3 font-medium text-right">Enquiries</th>
                        <th className="py-2.5 px-3 font-medium text-right">Conversion Rate</th>
                        <th className="py-2.5 px-3 font-medium w-40">Share</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8EBEF]">
                      {overview.trafficSources.map((src) => (
                        <tr key={src.source} className="hover:bg-[#F7F8FA]/60">
                          <td className="py-3 px-3 font-medium text-[#263B59]">{src.source}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">{formatNumber(src.visits)}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">{formatNumber(src.uniqueVisitors)}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">{formatNumber(src.pageViews)}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">{formatPercent(src.engagementRate)}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-[#26845B] font-medium">
                            {formatNumber(src.enquiries)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">{formatPercent(src.conversionRate)}</td>
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-2 bg-[#F7F8FA] border border-[#E8EBEF]">
                                <div
                                  className="h-full bg-[#C8A96B]"
                                  style={{ width: `${Math.min(100, src.sharePercent)}%` }}
                                />
                              </div>
                              <span className="text-[11px] font-mono text-[#78818C] w-10 text-right tabular-nums">
                                {src.sharePercent.toFixed(0)}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-white border border-[#E8EBEF] p-5 md:p-6">
                <h3 className="text-sm font-semibold text-[#263B59] mb-1">
                  UTM Campaign Attribution
                </h3>
                <p className="text-[11px] text-[#78818C] mb-4">
                  Tracks utm_source, utm_medium, utm_campaign, utm_content, and utm_term parameters on landing URLs.
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F7F8FA] border-b border-[#E8EBEF] text-[#78818C]">
                        <th className="py-2.5 px-3 font-medium">Source</th>
                        <th className="py-2.5 px-3 font-medium">Medium</th>
                        <th className="py-2.5 px-3 font-medium">Campaign</th>
                        <th className="py-2.5 px-3 font-medium">Content</th>
                        <th className="py-2.5 px-3 font-medium">Term</th>
                        <th className="py-2.5 px-3 font-medium text-right">Visits</th>
                        <th className="py-2.5 px-3 font-medium text-right">Unique</th>
                        <th className="py-2.5 px-3 font-medium text-right">Enquiries</th>
                        <th className="py-2.5 px-3 font-medium text-right">Conv. %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8EBEF]">
                      {overview.utmCampaigns.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-8 text-center text-[#78818C]">
                            No UTM-tagged campaign visits recorded in this date range yet.
                          </td>
                        </tr>
                      ) : (
                        overview.utmCampaigns.map((c, idx) => (
                          <tr key={`${c.utm_source}-${c.utm_campaign}-${idx}`} className="hover:bg-[#F7F8FA]/60">
                            <td className="py-2.5 px-3 font-medium text-[#263B59]">{c.utm_source}</td>
                            <td className="py-2.5 px-3 text-[#252B33]">{c.utm_medium}</td>
                            <td className="py-2.5 px-3 text-[#252B33]">{c.utm_campaign}</td>
                            <td className="py-2.5 px-3 text-[#78818C]">{c.utm_content}</td>
                            <td className="py-2.5 px-3 text-[#78818C]">{c.utm_term}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(c.visits)}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(c.uniqueVisitors)}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#26845B]">{formatNumber(c.enquiries)}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatPercent(c.conversionRate)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* 4. GEOGRAPHIC ANALYTICS                                         */}
          {/* ================================================================ */}
          {subTab === 'geographic' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Interactive India Visitor Map */}
                <div className="lg:col-span-7 bg-white border border-[#E8EBEF] p-5 md:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-[#263B59]">
                        Interactive India Visitor Distribution Map
                      </h3>
                      <p className="text-[11px] text-[#78818C]">
                        Approximate state-level visitor density. Click any state tile to inspect counts. Raw IP addresses are never stored or displayed.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 text-[10px] text-[#78818C]">
                      <span className="inline-block w-3 h-3 bg-[#F7F8FA] border border-[#E8EBEF]" /> 0
                      <span className="inline-block w-3 h-3 bg-[#C8A96B]/45" /> Moderate
                      <span className="inline-block w-3 h-3 bg-[#263B59]" /> High
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <svg viewBox="0 0 540 410" className="w-full max-w-[540px] mx-auto select-none">
                      {INDIA_STATE_TILES.map((tile) => {
                        const stats = stateMetricMap.get(tile.name.toLowerCase());
                        const visitors = stats?.visitors || 0;
                        const intensity = visitors > 0 ? visitors / maxStateVisitors : 0;
                        const fill =
                          visitors === 0
                            ? '#F7F8FA'
                            : intensity >= 0.65
                              ? '#263B59'
                              : intensity >= 0.25
                                ? '#496387'
                                : '#C8A96B';
                        const textColor = visitors > 0 ? '#FFFFFF' : '#78818C';
                        const isSelected = selectedStateName === tile.name;
                        const x = 14 + tile.col * 58;
                        const y = 14 + tile.row * 56;
                        return (
                          <g
                            key={tile.code}
                            className="cursor-pointer"
                            onClick={() => setSelectedStateName(tile.name)}
                          >
                            <rect
                              x={x}
                              y={y}
                              width={52}
                              height={50}
                              fill={fill}
                              stroke={isSelected ? '#C8A96B' : '#E8EBEF'}
                              strokeWidth={isSelected ? 2.5 : 1}
                            />
                            <text
                              x={x + 26}
                              y={y + 23}
                              textAnchor="middle"
                              fontSize="12"
                              fontWeight="600"
                              fill={textColor}
                            >
                              {tile.code}
                            </text>
                            <text
                              x={x + 26}
                              y={y + 39}
                              textAnchor="middle"
                              fontSize="10"
                              fill={textColor}
                              opacity={visitors > 0 ? 0.95 : 0.7}
                            >
                              {visitors}
                            </text>
                            <title>
                              {tile.name}: {visitors} unique visitor(s)
                            </title>
                          </g>
                        );
                      })}
                    </svg>
                  </div>

                  {selectedStateName && (
                    <div className="border border-[#C8A96B]/40 bg-[#F7F8FA] p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <MapPin className="w-4 h-4 text-[#C8A96B]" />
                        <span className="font-semibold text-[#263B59]">{selectedStateName}</span>
                      </div>
                      {(() => {
                        const s = stateMetricMap.get(selectedStateName.toLowerCase());
                        return s ? (
                          <span className="font-mono text-[#252B33] tabular-nums">
                            {formatNumber(s.visitors)} visitors · {formatNumber(s.sessions)} sessions · {formatNumber(s.enquiries)} enquiries ({s.sharePercent.toFixed(1)}%)
                          </span>
                        ) : (
                          <span className="text-[#78818C]">No recorded visitors in this date range.</span>
                        );
                      })()}
                    </div>
                  )}
                </div>

                {/* Country & State Tables */}
                <div className="lg:col-span-5 space-y-6">
                  <div className="bg-white border border-[#E8EBEF] p-5">
                    <h3 className="text-sm font-semibold text-[#263B59] mb-3">Country-wise Visitors</h3>
                    <HorizontalBarList
                      rows={overview.geographic.countries.map((c) => ({
                        label: c.name,
                        count: c.visitors,
                        sharePercent: c.sharePercent,
                      }))}
                      emptyMessage="No geographic session data recorded yet."
                    />
                  </div>

                  <div className="bg-white border border-[#E8EBEF] p-5">
                    <h3 className="text-sm font-semibold text-[#263B59] mb-3">State-wise Visitors</h3>
                    <HorizontalBarList
                      rows={overview.geographic.states.slice(0, 10).map((s) => ({
                        label: s.name,
                        count: s.visitors,
                        sharePercent: s.sharePercent,
                      }))}
                      emptyMessage="No state-level visitor data recorded yet."
                    />
                  </div>
                </div>
              </div>

              {/* Top 20 Visitor Cities */}
              <div className="bg-white border border-[#E8EBEF] p-5 md:p-6">
                <h3 className="text-sm font-semibold text-[#263B59] mb-1">
                  Top 20 Visitor Cities
                </h3>
                <p className="text-[11px] text-[#78818C] mb-4">
                  Approximate city-level distribution from proxy geolocation headers or voluntary city filters.
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F7F8FA] border-b border-[#E8EBEF] text-[#78818C]">
                        <th className="py-2.5 px-3 font-medium">#</th>
                        <th className="py-2.5 px-3 font-medium">City</th>
                        <th className="py-2.5 px-3 font-medium">State</th>
                        <th className="py-2.5 px-3 font-medium text-right">Unique Visitors</th>
                        <th className="py-2.5 px-3 font-medium text-right">Sessions</th>
                        <th className="py-2.5 px-3 font-medium text-right">Page Views</th>
                        <th className="py-2.5 px-3 font-medium text-right">Enquiries</th>
                        <th className="py-2.5 px-3 font-medium text-right">Share %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8EBEF]">
                      {overview.geographic.top20Cities.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-8 text-center text-[#78818C]">
                            No city-level visits recorded in this date range yet.
                          </td>
                        </tr>
                      ) : (
                        overview.geographic.top20Cities.map((c, idx) => (
                          <tr key={`${c.name}-${c.state}-${idx}`} className="hover:bg-[#F7F8FA]/60">
                            <td className="py-2.5 px-3 font-mono text-[#8295A9]">{idx + 1}</td>
                            <td className="py-2.5 px-3 font-medium text-[#263B59]">{c.name}</td>
                            <td className="py-2.5 px-3 text-[#78818C]">{c.state || '—'}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(c.visitors)}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(c.sessions)}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(c.pageViews)}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#26845B]">{formatNumber(c.enquiries)}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatPercent(c.sharePercent)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* 5. PROJECT PERFORMANCE ANALYTICS                                */}
          {/* ================================================================ */}
          {subTab === 'projects' && (
            <div className="space-y-6">
              {/* 5 Ranking Tabs */}
              <div className="bg-white border border-[#E8EBEF] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[#263B59]">
                      Project Performance Rankings
                    </h3>
                    <p className="text-[11px] text-[#78818C]">
                      Switch ranking criteria to highlight top performing listings across BrokersAdda.in.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { key: 'mostViewed', label: 'Most Viewed' },
                        { key: 'mostEngaging', label: 'Most Engaging' },
                        { key: 'mostShortlisted', label: 'Most Shortlisted' },
                        { key: 'mostEnquired', label: 'Most Enquired' },
                        { key: 'highestConversion', label: 'Highest Conversion' },
                      ] as const
                    ).map((r) => (
                      <button
                        key={r.key}
                        type="button"
                        onClick={() => setRankingView(r.key)}
                        className={`px-3 py-1.5 text-[11px] font-medium border transition-colors ${
                          rankingView === r.key
                            ? 'bg-[#263B59] text-white border-[#263B59]'
                            : 'bg-[#F7F8FA] text-[#252B33] border-[#E8EBEF] hover:border-[#263B59]'
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
                  {overview.projectPerformance.rankings[rankingView].length === 0 ? (
                    <div className="col-span-full py-6 text-center text-xs text-[#78818C] border border-dashed border-[#E8EBEF]">
                      No projects with recorded activity for this ranking in the selected date range yet.
                    </div>
                  ) : (
                    overview.projectPerformance.rankings[rankingView].slice(0, 5).map((p, idx) => (
                      <button
                        key={p.listingId}
                        type="button"
                        onClick={() => void openProjectDetail(p.listingId)}
                        className="text-left border border-[#E8EBEF] bg-[#F7F8FA]/50 hover:border-[#263B59] p-3.5 transition-colors flex flex-col justify-between"
                      >
                        <div>
                          <div className="flex items-center justify-between text-[10px] font-mono text-[#C8A96B] mb-1">
                            <span>RANK #{idx + 1}</span>
                            <span>{p.cityName}</span>
                          </div>
                          <p className="text-xs font-semibold text-[#263B59] line-clamp-2">{p.title}</p>
                          <p className="text-[11px] text-[#78818C] truncate mt-0.5">{p.localityName}</p>
                        </div>
                        <div className="mt-3 pt-2 border-t border-[#E8EBEF] flex items-center justify-between text-[11px] font-mono tabular-nums text-[#252B33]">
                          <span>{formatNumber(p.totalViews)} views</span>
                          <span className="text-[#26845B]">{formatNumber(p.enquiriesCount)} enq</span>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>

              {/* Sortable Full Project Table */}
              <div className="bg-white border border-[#E8EBEF] p-5 md:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[#263B59]">
                      All Projects & Listings Analytics ({sortedProjects.length})
                    </h3>
                    <p className="text-[11px] text-[#78818C]">
                      Click any project row to open its full project-level analytics dossier.
                    </p>
                  </div>
                  <input
                    type="search"
                    value={projectSearch}
                    onChange={(e) => setProjectSearch(e.target.value)}
                    placeholder="Filter by project, city, or locality..."
                    className="h-9 px-3 text-xs border border-[#E8EBEF] bg-white w-full sm:w-64 focus:outline-none focus:border-[#263B59]"
                  />
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F7F8FA] border-b border-[#E8EBEF] text-[#78818C]">
                        <th className="py-2.5 px-3 font-medium">Project Title</th>
                        <th className="py-2.5 px-3 font-medium">City</th>
                        <th className="py-2.5 px-3 font-medium">Locality</th>
                        {(
                          [
                            { key: 'totalViews', label: 'Total Views' },
                            { key: 'uniqueVisitors', label: 'Unique Visitors' },
                            { key: 'avgTimeSpentSeconds', label: 'Avg Time' },
                            { key: 'shortlistCount', label: 'Shortlists' },
                            { key: 'enquiriesCount', label: 'Enquiries' },
                            { key: 'conversionRate', label: 'Conv. %' },
                          ] as const
                        ).map((col) => (
                          <th key={col.key} className="py-2.5 px-3 font-medium text-right">
                            <button
                              type="button"
                              onClick={() => toggleProjectSort(col.key)}
                              className="inline-flex items-center gap-1 hover:text-[#263B59]"
                            >
                              <span>{col.label}</span>
                              <ArrowUpDown className="w-3 h-3" />
                            </button>
                          </th>
                        ))}
                        <th className="py-2.5 px-3 font-medium text-right">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8EBEF]">
                      {sortedProjects.map((p) => (
                        <tr
                          key={p.listingId}
                          onClick={() => void openProjectDetail(p.listingId)}
                          className="hover:bg-[#F7F8FA]/80 cursor-pointer"
                        >
                          <td className="py-3 px-3 font-medium text-[#263B59] max-w-[240px]">
                            <p className="truncate">{p.title}</p>
                            <p className="text-[10px] text-[#8295A9]">{p.status}</p>
                          </td>
                          <td className="py-3 px-3 text-[#252B33]">{p.cityName}</td>
                          <td className="py-3 px-3 text-[#78818C]">{p.localityName}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">{formatNumber(p.totalViews)}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">{formatNumber(p.uniqueVisitors)}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">{formatDuration(p.avgTimeSpentSeconds)}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">{formatNumber(p.shortlistCount)}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-[#26845B] font-medium">
                            {formatNumber(p.enquiriesCount)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">{formatPercent(p.conversionRate)}</td>
                          <td className="py-3 px-3 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void openProjectDetail(p.listingId);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E8EBEF] text-[11px] font-medium text-[#263B59] hover:border-[#263B59] bg-white"
                            >
                              <Eye className="w-3 h-3" /> Inspect
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* 6. DEVICE ANALYTICS                                             */}
          {/* ================================================================ */}
          {subTab === 'devices' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E8EBEF] p-5 md:p-6">
                <h3 className="text-sm font-semibold text-[#263B59] mb-4">
                  Device Category Share (Mobile · Desktop · Tablet)
                </h3>
                <DeviceDonutChart categories={overview.devices.categories} />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="bg-white border border-[#E8EBEF] p-5">
                  <h3 className="text-sm font-semibold text-[#263B59] mb-4">Browser Breakdown</h3>
                  <HorizontalBarList
                    rows={overview.devices.browsers}
                    emptyMessage="No browser data recorded yet."
                  />
                </div>
                <div className="bg-white border border-[#E8EBEF] p-5">
                  <h3 className="text-sm font-semibold text-[#263B59] mb-4">Operating System</h3>
                  <HorizontalBarList
                    rows={overview.devices.operatingSystems}
                    emptyMessage="No operating system data recorded yet."
                  />
                </div>
                <div className="bg-white border border-[#E8EBEF] p-5">
                  <h3 className="text-sm font-semibold text-[#263B59] mb-4">Screen Resolutions</h3>
                  <HorizontalBarList
                    rows={overview.devices.screenResolutions}
                    emptyMessage="No screen resolution data recorded yet."
                  />
                </div>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* 7. VISITOR DEMOGRAPHICS (VOLUNTARY + K-ANONYMITY)               */}
          {/* ================================================================ */}
          {subTab === 'demographics' && (
            <div className="space-y-6">
              <div className="border border-[#263B59]/20 bg-[#F7F8FA] p-4 flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-[#C8A96B] shrink-0 mt-0.5" />
                <div className="text-xs text-[#252B33] space-y-1">
                  <p className="font-semibold text-[#263B59]">
                    Strictly Voluntary & Aggregated Demographic Reporting
                  </p>
                  <p className="text-[#78818C] leading-relaxed">
                    Gender and age groups are collected ONLY when voluntarily provided by visitors with explicit consent. BrokersAdda.in never guesses or infers demographics. Any bucket with fewer than{' '}
                    <strong>{overview.demographics.minGroupThreshold}</strong> consented visitors is automatically suppressed to prevent individual re-identification.
                  </p>
                  <p className="font-mono text-[11px] text-[#263B59] pt-1">
                    Total Consented Anonymous Profiles: {formatNumber(overview.demographics.totalConsentedProfiles)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-[#E8EBEF] p-5 md:p-6">
                  <h3 className="text-sm font-semibold text-[#263B59] mb-4">Gender Distribution</h3>
                  <div className="divide-y divide-[#E8EBEF]">
                    {overview.demographics.gender.map((row) => (
                      <div key={row.category} className="py-3 flex items-center justify-between text-xs gap-3">
                        <span className="font-medium text-[#252B33]">{row.category}</span>
                        {row.suppressed ? (
                          <span className="text-[11px] text-[#8295A9] italic">
                            &lt; {overview.demographics.minGroupThreshold} (Suppressed for privacy)
                          </span>
                        ) : (
                          <span className="font-mono text-[#263B59] tabular-nums">
                            {formatNumber(row.count || 0)} ({(row.sharePercent || 0).toFixed(1)}%)
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white border border-[#E8EBEF] p-5 md:p-6">
                  <h3 className="text-sm font-semibold text-[#263B59] mb-4">Age Group Distribution</h3>
                  <div className="divide-y divide-[#E8EBEF]">
                    {overview.demographics.ageGroups.map((row) => (
                      <div key={row.category} className="py-3 flex items-center justify-between text-xs gap-3">
                        <span className="font-medium text-[#252B33]">{row.category}</span>
                        {row.suppressed ? (
                          <span className="text-[11px] text-[#8295A9] italic">
                            &lt; {overview.demographics.minGroupThreshold} (Suppressed for privacy)
                          </span>
                        ) : (
                          <span className="font-mono text-[#263B59] tabular-nums">
                            {formatNumber(row.count || 0)} ({(row.sharePercent || 0).toFixed(1)}%)
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* 8. ENQUIRY ANALYTICS                                            */}
          {/* ================================================================ */}
          {subTab === 'enquiries' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: 'Total Property Enquiries', val: formatNumber(overview.enquiryAnalytics.totalEnquiries) },
                  { label: 'Site Visit Requests', val: formatNumber(overview.enquiryAnalytics.siteVisitsCount) },
                  { label: 'Direct Enquiries', val: formatNumber(overview.enquiryAnalytics.directEnquiriesCount) },
                  { label: 'Enquiry Conversion Rate', val: formatPercent(overview.kpis.enquiryConversionRate.value) },
                ].map((c) => (
                  <div key={c.label} className="bg-white border border-[#E8EBEF] p-4">
                    <p className="text-[11px] font-medium text-[#78818C]">{c.label}</p>
                    <p className="text-2xl font-semibold text-[#263B59] tabular-nums mt-2">{c.val}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="bg-white border border-[#E8EBEF] p-5">
                  <h3 className="text-sm font-semibold text-[#263B59] mb-4">Enquiries by Status</h3>
                  <HorizontalBarList
                    rows={overview.enquiryAnalytics.byStatus}
                    emptyMessage="No enquiries recorded in this period."
                  />
                </div>
                <div className="bg-white border border-[#E8EBEF] p-5">
                  <h3 className="text-sm font-semibold text-[#263B59] mb-4">Enquiries by City</h3>
                  <HorizontalBarList
                    rows={overview.enquiryAnalytics.byCity}
                    emptyMessage="No city-attributed enquiries in this period."
                  />
                </div>
                <div className="bg-white border border-[#E8EBEF] p-5">
                  <h3 className="text-sm font-semibold text-[#263B59] mb-4">Enquiries by Traffic Source</h3>
                  <HorizontalBarList
                    rows={overview.enquiryAnalytics.bySource}
                    emptyMessage="No source-attributed enquiries yet."
                  />
                </div>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* 9. REPORTS, GA4 INTEGRATION & PRIVACY CONTROLS                  */}
          {/* ================================================================ */}
          {subTab === 'reports' && (
            <div className="space-y-6">
              {/* CSV Exports */}
              <div className="bg-white border border-[#E8EBEF] p-5 md:p-6 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-[#263B59]">
                    Export Aggregated Analytics Reports (CSV)
                  </h3>
                  <p className="text-[11px] text-[#78818C]">
                    Exports reflect the currently selected date range ({overview.range.startDate} to {overview.range.endDate}) with zero personal contact data.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {(
                    [
                      { key: 'date_wise', title: 'Date-wise Analytics', desc: 'Daily visits, unique visitors, views & enquiries' },
                      { key: 'projects', title: 'Project Performance', desc: 'Views, time spent, shortlists & conversions per listing' },
                      { key: 'traffic_sources', title: 'Traffic Sources', desc: 'Channel-wise visits, engagement & conversions' },
                      { key: 'geographic', title: 'Geographic Report', desc: 'City, state & country visitor distribution' },
                    ] as const
                  ).map((rep) => (
                    <button
                      key={rep.key}
                      type="button"
                      onClick={() => void handleExportCsv(rep.key)}
                      className="text-left border border-[#E8EBEF] bg-[#F7F8FA]/60 hover:border-[#263B59] p-4 transition-colors flex flex-col justify-between gap-3"
                    >
                      <div>
                        <p className="text-xs font-semibold text-[#263B59]">{rep.title}</p>
                        <p className="text-[11px] text-[#78818C] mt-1">{rep.desc}</p>
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#263B59]">
                        <Download className="w-3.5 h-3.5 text-[#C8A96B]" /> Download CSV
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Monthly Comparison */}
              <div className="bg-white border border-[#E8EBEF] p-5 md:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#263B59]">Monthly Performance Comparison (Last 6 Months)</h3>
                    <p className="text-[11px] text-[#78818C]">Month-by-month trend across real collected events and database enquiries.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleGenerateMonthlySummary()}
                    className="px-3.5 py-2 bg-[#263B59] text-white text-xs font-medium hover:bg-[#1c2d45]"
                  >
                    Generate Monthly Summary Now
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F7F8FA] border-b border-[#E8EBEF] text-[#78818C]">
                        <th className="py-2.5 px-3 font-medium">Month</th>
                        <th className="py-2.5 px-3 font-medium text-right">Visits</th>
                        <th className="py-2.5 px-3 font-medium text-right">Unique Visitors</th>
                        <th className="py-2.5 px-3 font-medium text-right">Page Views</th>
                        <th className="py-2.5 px-3 font-medium text-right">Enquiries</th>
                        <th className="py-2.5 px-3 font-medium text-right">Conversion Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8EBEF]">
                      {overview.monthlyComparison.map((m) => (
                        <tr key={m.month} className="hover:bg-[#F7F8FA]/60">
                          <td className="py-2.5 px-3 font-medium text-[#263B59]">{m.label}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(m.visits)}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(m.uniqueVisitors)}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(m.pageViews)}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#26845B]">{formatNumber(m.enquiries)}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatPercent(m.conversionRate)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {overview.privacyAndSystem.config.monthlySummaryHistory.length > 0 && (
                  <div className="border-t border-[#E8EBEF] pt-4 space-y-2">
                    <p className="text-xs font-semibold text-[#263B59]">Generated Monthly Summary Log</p>
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {overview.privacyAndSystem.config.monthlySummaryHistory.slice(0, 6).map((log) => (
                        <div key={log.id} className="border border-[#E8EBEF] bg-[#F7F8FA] p-3 text-xs">
                          <div className="flex items-center justify-between text-[11px] text-[#78818C]">
                            <span className="font-mono text-[#263B59]">{log.month} · {log.recipientEmail}</span>
                            <span>{new Date(log.generatedAt).toLocaleString()}</span>
                          </div>
                          <p className="text-[#252B33] mt-1">{log.summaryText}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* GA4 Setup + Privacy, Retention & Summary Config */}
              <form onSubmit={handleSaveConfig} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* GA4 Integration */}
                <div className="bg-white border border-[#E8EBEF] p-5 md:p-6 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-[#263B59]">
                        Google Analytics 4 (GA4) Integration
                      </h3>
                      <p className="text-[11px] text-[#78818C] mt-0.5">
                        Optional companion tag loaded only after visitor analytics consent, with single-init SPA deduplication.
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 text-[10px] font-semibold border ${
                        overview.ga4Status.clientTagEnabled
                          ? 'border-[#26845B]/30 bg-[#26845B]/10 text-[#26845B]'
                          : 'border-[#E8EBEF] bg-[#F7F8FA] text-[#78818C]'
                      }`}
                    >
                      {overview.ga4Status.clientTagEnabled ? 'Tag Active' : 'Not Configured'}
                    </span>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-[#252B33] mb-1">
                        GA4 Measurement ID (e.g. G-XXXXXXXXXX)
                      </label>
                      <input
                        type="text"
                        value={ga4Input}
                        onChange={(e) => setGa4Input(e.target.value.toUpperCase())}
                        placeholder="G-XXXXXXXXXX"
                        className="w-full h-10 px-3 text-xs font-mono border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                      />
                    </div>
                    <label className="flex items-center gap-2 text-xs text-[#252B33] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ga4EnabledInput}
                        onChange={(e) => setGa4EnabledInput(e.target.checked)}
                        className="accent-[#263B59]"
                      />
                      Enable consent-aware GA4 client tagging
                    </label>
                  </div>

                  <div className="border-t border-[#E8EBEF] pt-3 space-y-1.5 text-[11px] text-[#78818C]">
                    <p className="font-medium text-[#263B59]">Server-Side GA4 Data API Credentials (Env Only)</p>
                    <p>
                      GA4_PROPERTY_ID:{' '}
                      <strong className={overview.ga4Status.propertyIdConfigured ? 'text-[#26845B]' : 'text-[#78818C]'}>
                        {overview.ga4Status.propertyIdConfigured ? 'Configured in Server Env' : 'Not Configured'}
                      </strong>
                    </p>
                    <p>
                      GA4_SERVICE_ACCOUNT_JSON:{' '}
                      <strong className={overview.ga4Status.serviceAccountConfigured ? 'text-[#26845B]' : 'text-[#78818C]'}>
                        {overview.ga4Status.serviceAccountConfigured ? 'Configured in Server Env' : 'Not Configured'}
                      </strong>
                    </p>
                    <p className="text-[10px]">
                      Service account credentials are never stored in browser code or exposed in frontend responses.
                    </p>
                  </div>
                </div>

                {/* Privacy, Retention & Automated Monthly Summary */}
                <div className="bg-white border border-[#E8EBEF] p-5 md:p-6 space-y-4">
                  <h3 className="text-sm font-semibold text-[#263B59]">
                    Privacy, Data Retention & Automated Summary
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-[#252B33] mb-1">
                        Retention (Days)
                      </label>
                      <input
                        type="number"
                        min={7}
                        max={730}
                        value={retentionInput}
                        onChange={(e) => setRetentionInput(Number(e.target.value))}
                        className="w-full h-9 px-2.5 text-xs border border-[#E8EBEF] tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#252B33] mb-1">
                        Live Window (Min)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={activeWindowInput}
                        onChange={(e) => setActiveWindowInput(Number(e.target.value))}
                        className="w-full h-9 px-2.5 text-xs border border-[#E8EBEF] tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#252B33] mb-1">
                        Min Demo Group (k)
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={50}
                        value={minDemoGroupInput}
                        onChange={(e) => setMinDemoGroupInput(Number(e.target.value))}
                        className="w-full h-9 px-2.5 text-xs border border-[#E8EBEF] tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="space-y-2 pt-1">
                    <label className="flex items-center gap-2 text-xs text-[#252B33] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={monthlyEnabledInput}
                        onChange={(e) => setMonthlyEnabledInput(e.target.checked)}
                        className="accent-[#263B59]"
                      />
                      Enable Automated Monthly Summary Report
                    </label>
                    <input
                      type="email"
                      value={monthlyEmailInput}
                      onChange={(e) => setMonthlyEmailInput(e.target.value)}
                      placeholder="Admin recipient email"
                      className="w-full h-9 px-3 text-xs border border-[#E8EBEF]"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E8EBEF]">
                    <div className="text-[11px] font-mono text-[#78818C] space-x-3 tabular-nums">
                      <span>Stored: {formatNumber(overview.privacyAndSystem.totalStoredEvents)}</span>
                      <span>Bots Filtered: {formatNumber(overview.privacyAndSystem.botsFilteredCount)}</span>
                      <span>Deduped: {formatNumber(overview.privacyAndSystem.deduplicatedEventsCount)}</span>
                    </div>
                    <button
                      type="submit"
                      disabled={savingSettings}
                      className="px-4 py-2 bg-[#263B59] text-white text-xs font-medium hover:bg-[#1c2d45] disabled:opacity-50"
                    >
                      {savingSettings ? 'Saving...' : 'Save Configuration'}
                    </button>
                  </div>
                </div>
              </form>

              {/* Data Retention / Deletion Action Bar */}
              <div className="bg-white border border-[#E8EBEF] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h4 className="text-xs font-semibold text-[#263B59]">
                    Data Retention & Manual Purge Controls
                  </h4>
                  <p className="text-[11px] text-[#78818C]">
                    Apply configured retention window ({retentionInput} days) or delete analytics events older than a specific date.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="date"
                    value={purgeBeforeDate}
                    onChange={(e) => setPurgeBeforeDate(e.target.value)}
                    aria-label="Purge events before date"
                    className="h-9 px-2.5 text-xs border border-[#E8EBEF]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleRetentionPurge(purgeBeforeDate || undefined)}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 border border-red-200 bg-red-50 text-red-700 text-xs font-medium hover:bg-red-100"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {purgeBeforeDate ? 'Purge Before Date' : 'Apply Retention Policy'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ==================================================================== */}
      {/* PROJECT DETAIL ANALYTICS MODAL                                       */}
      {/* ==================================================================== */}
      {(projectDetail || loadingProjectDetail) && (
        <div
          className="fixed inset-0 z-50 bg-[#252B33]/70 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setProjectDetail(null)}
        >
          <div
            className="bg-white border border-[#E8EBEF] max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-6"
            onClick={(e) => e.stopPropagation()}
          >
            {loadingProjectDetail || !projectDetail ? (
              <div className="py-12 text-center text-xs text-[#78818C]">
                Loading project-level analytics...
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-4 border-b border-[#E8EBEF] pb-4">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-widest text-[#C8A96B]">
                      Project Performance Dossier · {projectDetail.range.startDate} to {projectDetail.range.endDate}
                    </p>
                    <h3 className="text-xl font-semibold text-[#263B59] mt-0.5">
                      {projectDetail.listing.title}
                    </h3>
                    <p className="text-xs text-[#78818C] mt-0.5">
                      {projectDetail.listing.localityName}, {projectDetail.listing.cityName} · {projectDetail.listing.categoryName} · {projectDetail.listing.status}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setProjectDetail(null);
                        onNavigate({ page: 'property', id: projectDetail.listing.id });
                      }}
                      className="px-3 py-1.5 border border-[#E8EBEF] text-xs font-medium text-[#263B59] hover:border-[#263B59]"
                    >
                      Open Listing
                    </button>
                    <button
                      type="button"
                      onClick={() => setProjectDetail(null)}
                      className="p-1.5 text-[#78818C] hover:text-[#263B59]"
                      aria-label="Close project analytics"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  {[
                    { label: 'Total Views', val: formatNumber(projectDetail.metrics.totalViews) },
                    { label: 'Unique Visitors', val: formatNumber(projectDetail.metrics.uniqueVisitors) },
                    { label: 'Avg Time Spent', val: formatDuration(projectDetail.metrics.avgTimeSpentSeconds) },
                    { label: 'Shortlists', val: formatNumber(projectDetail.metrics.shortlistCount) },
                    { label: 'Enquiries', val: formatNumber(projectDetail.metrics.enquiriesCount) },
                    { label: 'Conversion %', val: formatPercent(projectDetail.metrics.conversionRate) },
                  ].map((m) => (
                    <div key={m.label} className="border border-[#E8EBEF] bg-[#F7F8FA] p-3">
                      <p className="text-[10px] text-[#78818C]">{m.label}</p>
                      <p className="text-lg font-semibold text-[#263B59] tabular-nums mt-1">{m.val}</p>
                    </div>
                  ))}
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-[#263B59] mb-2">Daily Views & Enquiries</h4>
                  <DailyTrendChart
                    data={projectDetail.dailyTrend.map((d) => ({
                      date: d.date,
                      visits: d.uniqueVisitors,
                      pageViews: d.views,
                      enquiries: d.enquiries,
                    }))}
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  <div className="border border-[#E8EBEF] p-4">
                    <h4 className="text-xs font-semibold text-[#263B59] mb-3">Traffic Sources</h4>
                    <HorizontalBarList rows={projectDetail.trafficSources} emptyMessage="No source data yet." />
                  </div>
                  <div className="border border-[#E8EBEF] p-4">
                    <h4 className="text-xs font-semibold text-[#263B59] mb-3">Top Visitor Cities</h4>
                    <HorizontalBarList rows={projectDetail.topCities} emptyMessage="No city data yet." />
                  </div>
                  <div className="border border-[#E8EBEF] p-4">
                    <h4 className="text-xs font-semibold text-[#263B59] mb-3">Devices</h4>
                    <HorizontalBarList rows={projectDetail.devices} emptyMessage="No device data yet." />
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
