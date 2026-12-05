import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Bell,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FileText,
  Filter,
  Globe,
  MapPin,
  Pencil,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  UserCheck,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import type {
  ListingFullDetail,
  ListingStatus,
  PlatformNotificationItem,
  RealtorInventorySummary,
} from '../types/domain.ts';
import { apiRequest } from '../lib/api.ts';

type ApprovalTabKey = 'all' | 'pending' | 'approved' | 'live' | 'rejected' | 'archived';

interface SubmittingRealtorSummary {
  id: string;
  fullName: string;
  businessName: string;
  email: string;
  mobile: string;
  whatsappNumber: string;
  reraNumber: string;
  reraCertificateName?: string;
  status: string;
  cityNames: string[];
  yearsOfExperience: number;
  officeAddress: string;
  createdAt: string;
  inventorySummary: RealtorInventorySummary;
}

interface ApprovalItem {
  listing: ListingFullDetail;
  realtor: SubmittingRealtorSummary | null;
}

interface ApprovalsResponse {
  stats: {
    totalResaleSubmissions: number;
    totalRentalSubmissions: number;
    pendingResaleApprovals: number;
    pendingRentalApprovals: number;
    approvedListings: number;
    liveResaleListings: number;
    liveRentalListings: number;
    rejectedListings: number;
    awaitingCorrections: number;
  };
  tabCounts: {
    all: number;
    pending: number;
    approved: number;
    live: number;
    rejected: number;
    archived: number;
  };
  typeCounts: {
    resale: number;
    rental: number;
  };
  items: ApprovalItem[];
  notifications: PlatformNotificationItem[];
  unreadNotificationsCount: number;
  filters: {
    realtors: Array<{ id: string; fullName: string; businessName: string; status: string }>;
    cities: Array<{ id: string; name: string }>;
    localities: string[];
  };
}

function formatInr(amount?: number): string {
  if (!amount || !Number.isFinite(amount) || amount <= 0) return '—';
  if (amount >= 10_000_000) {
    return `₹${(amount / 10_000_000).toFixed(2)} Cr`;
  }
  if (amount >= 100_000) {
    return `₹${(amount / 100_000).toFixed(2)} Lakh`;
  }
  return `₹${amount.toLocaleString('en-IN')}`;
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusStyle(status: ListingStatus): string {
  switch (status) {
    case 'Published':
      return 'border-[#26845B]/40 bg-[#26845B]/10 text-[#1F6E4B]';
    case 'Approved':
      return 'border-[#263B59]/30 bg-[#263B59]/10 text-[#263B59]';
    case 'Pending Review':
    case 'Submitted':
    case 'Under Review':
      return 'border-[#C8A96B]/50 bg-[#C8A96B]/15 text-[#7A5E26]';
    case 'Changes Requested':
      return 'border-amber-300 bg-amber-50 text-amber-800';
    case 'Rejected':
      return 'border-red-300 bg-red-50 text-red-700';
    case 'Archived':
      return 'border-[#D5DBE2] bg-[#F3F5F8] text-[#55606E]';
    default:
      return 'border-[#E8EBEF] bg-[#F7F8FA] text-[#55606E]';
  }
}

export function ResaleRentalApprovalsTab({
  onRefreshOverview,
  onEditListing,
}: {
  onRefreshOverview: (message?: string) => Promise<void>;
  onEditListing?: (listing: ListingFullDetail) => void;
}) {
  const [payload, setPayload] = useState<ApprovalsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ApprovalTabKey>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'Resale' | 'Rental'>('all');
  const [realtorFilter, setRealtorFilter] = useState<string>('all');
  const [cityFilter, setCityFilter] = useState<string>('all');
  const [localityFilter, setLocalityFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [selectedListingId, setSelectedListingId] = useState<string | null>(null);
  const [decisionRemarks, setDecisionRemarks] = useState<string>('');
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [decisionBusy, setDecisionBusy] = useState<boolean>(false);

  const loadApprovals = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<ApprovalsResponse>('/api/admin/resale-rental-approvals');
      setPayload(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Resale & Rental approvals.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadApprovals();
  }, [loadApprovals]);

  const selectedItem = useMemo(() => {
    if (!payload || !selectedListingId) return null;
    return payload.items.find((item) => item.listing.id === selectedListingId) || null;
  }, [payload, selectedListingId]);

  const filteredItems = useMemo(() => {
    if (!payload) return [];
    return payload.items.filter((item) => {
      const l = item.listing;
      // Tab filter
      if (activeTab === 'pending') {
        if (l.status !== 'Pending Review' && l.status !== 'Submitted' && l.status !== 'Under Review') return false;
      } else if (activeTab === 'approved') {
        if (l.status !== 'Approved') return false;
      } else if (activeTab === 'live') {
        if (l.status !== 'Published') return false;
      } else if (activeTab === 'rejected') {
        if (l.status !== 'Rejected' && l.status !== 'Changes Requested') return false;
      } else if (activeTab === 'archived') {
        if (l.status !== 'Archived') return false;
      }

      if (typeFilter !== 'all' && l.listingType !== typeFilter) return false;
      if (realtorFilter !== 'all' && l.privateAdminData?.assignedRealtorId !== realtorFilter) return false;
      if (cityFilter !== 'all' && l.cityId !== cityFilter) return false;
      if (localityFilter !== 'all') {
        const loc = (l.subLocationName || l.area || l.privateAdminData?.locality || '').trim();
        if (loc !== localityFilter) return false;
      }
      if (statusFilter !== 'all' && l.status !== statusFilter) return false;

      const subDate = (l.submittedAt || l.statusUpdatedAt || '').slice(0, 10);
      if (dateFrom && subDate && subDate < dateFrom) return false;
      if (dateTo && subDate && subDate > dateTo) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hay = [
          l.id,
          l.title,
          l.cityName,
          l.subLocationName || '',
          l.area,
          l.propertyType,
          item.realtor?.fullName || '',
          item.realtor?.businessName || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [
    payload,
    activeTab,
    typeFilter,
    realtorFilter,
    cityFilter,
    localityFilter,
    statusFilter,
    dateFrom,
    dateTo,
    searchQuery,
  ]);

  const handleDecision = async (
    action: 'approve' | 'publish' | 'reject' | 'request_changes' | 'return_to_realtor' | 'archive'
  ) => {
    if (!selectedItem) return;
    setDecisionError(null);
    const trimmed = decisionRemarks.trim();
    if (action === 'reject' && trimmed.length < 5) {
      setDecisionError('Rejection reason is mandatory (minimum 5 characters).');
      return;
    }
    if ((action === 'request_changes' || action === 'return_to_realtor') && trimmed.length < 5) {
      setDecisionError('Please specify the required corrections or missing documents (minimum 5 characters).');
      return;
    }

    setDecisionBusy(true);
    try {
      await apiRequest(`/api/admin/resale-rental-approvals/${selectedItem.listing.id}/decision`, {
        method: 'POST',
        body: { action, remarks: trimmed },
      });
      setDecisionRemarks('');
      const labels: Record<typeof action, string> = {
        approve: 'Listing approved and queued for Live publishing.',
        publish: 'Listing published Live on BrokersAdda.in.',
        reject: 'Listing rejected and Realtor notified with reason.',
        request_changes: 'Correction / document request sent to Realtor.',
        return_to_realtor: 'Listing returned to Realtor for editing.',
        archive: 'Listing moved to Archived.',
      };
      setFeedback(labels[action]);
      await loadApprovals();
      await onRefreshOverview(labels[action]);
    } catch (err) {
      setDecisionError(err instanceof Error ? err.message : 'Unable to save approval decision.');
    } finally {
      setDecisionBusy(false);
    }
  };

  const handleMarkNotificationRead = async (id: string, openListingId?: string) => {
    try {
      await apiRequest(`/api/notifications/${id}/read`, { method: 'POST' });
      await loadApprovals();
      if (openListingId) {
        setSelectedListingId(openListingId);
        setDecisionRemarks('');
        setDecisionError(null);
      }
    } catch {
      // ignore non-critical notification read error
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await apiRequest('/api/notifications/read-all', { method: 'POST' });
      await loadApprovals();
      await onRefreshOverview();
    } catch {
      // ignore
    }
  };

  const resetFilters = () => {
    setTypeFilter('all');
    setRealtorFilter('all');
    setCityFilter('all');
    setLocalityFilter('all');
    setStatusFilter('all');
    setDateFrom('');
    setDateTo('');
    setSearchQuery('');
  };

  if (loading && !payload) {
    return (
      <div className="border border-[#E8EBEF] bg-white p-8 text-sm text-[#78818C]">
        Loading Resale &amp; Rental Approvals workspace...
      </div>
    );
  }

  if (error || !payload) {
    return (
      <div className="border border-red-200 bg-red-50 p-6 text-sm text-red-700 space-y-3">
        <p>{error || 'Unable to load Resale & Rental approvals.'}</p>
        <button
          type="button"
          onClick={loadApprovals}
          className="px-4 py-2 bg-[#263B59] text-white text-xs font-medium"
        >
          Retry
        </button>
      </div>
    );
  }

  const unreadNotifications = payload.notifications.filter((n) => !n.read);

  const tabs: Array<{ key: ApprovalTabKey; label: string; count: number }> = [
    { key: 'all', label: 'All Submissions', count: payload.tabCounts.all },
    { key: 'pending', label: 'Pending Review', count: payload.tabCounts.pending },
    { key: 'approved', label: 'Approved', count: payload.tabCounts.approved },
    { key: 'live', label: 'Live', count: payload.tabCounts.live },
    { key: 'rejected', label: 'Rejected', count: payload.tabCounts.rejected },
    { key: 'archived', label: 'Archived', count: payload.tabCounts.archived },
  ];

  const statCards: Array<{ label: string; value: number; accent?: string }> = [
    { label: 'Total Resale Submissions', value: payload.stats.totalResaleSubmissions },
    { label: 'Total Rental Submissions', value: payload.stats.totalRentalSubmissions },
    { label: 'Pending Resale Approvals', value: payload.stats.pendingResaleApprovals, accent: 'text-[#9A742E]' },
    { label: 'Pending Rental Approvals', value: payload.stats.pendingRentalApprovals, accent: 'text-[#9A742E]' },
    { label: 'Approved Listings', value: payload.stats.approvedListings, accent: 'text-[#263B59]' },
    { label: 'Live Resale Listings', value: payload.stats.liveResaleListings, accent: 'text-[#1F6E4B]' },
    { label: 'Live Rental Listings', value: payload.stats.liveRentalListings, accent: 'text-[#1F6E4B]' },
    { label: 'Rejected Listings', value: payload.stats.rejectedListings, accent: 'text-red-700' },
    { label: 'Awaiting Corrections', value: payload.stats.awaitingCorrections, accent: 'text-amber-700' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-medium tracking-wider uppercase text-[#C8A96B]">
            Admin Governance &amp; Publishing Control
          </p>
          <h1 className="text-2xl font-semibold text-[#263B59]">Resale &amp; Rental Approvals</h1>
          <p className="text-xs text-[#78818C] mt-1">
            Review Realtor-submitted Resale and Rental inventory, verify KYC &amp; documents, and control Live publishing.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center border border-[#E8EBEF] bg-white divide-x divide-[#E8EBEF] text-xs">
            <div className="px-3.5 py-2">
              <span className="text-[#78818C]">Resale Properties: </span>
              <span className="font-semibold text-[#263B59] tabular-nums">{payload.typeCounts.resale}</span>
            </div>
            <div className="px-3.5 py-2">
              <span className="text-[#78818C]">Rental Properties: </span>
              <span className="font-semibold text-[#263B59] tabular-nums">{payload.typeCounts.rental}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={loadApprovals}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#E8EBEF] bg-white text-xs font-medium text-[#263B59] hover:bg-[#F7F8FA]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {feedback && (
        <div className="flex items-center justify-between border border-[#26845B]/40 bg-[#26845B]/10 px-4 py-2.5 text-xs font-medium text-[#1F6E4B]">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-[#1F6E4B] hover:opacity-75">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Unread Admin Notifications Banner */}
      {unreadNotifications.length > 0 && (
        <div className="border border-[#C8A96B]/50 bg-[#FDFBF6] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#263B59]">
              <Bell className="w-4 h-4 text-[#C8A96B]" />
              <span>
                {unreadNotifications.length} Unread Resale &amp; Rental Submission Alert
                {unreadNotifications.length > 1 ? 's' : ''}
              </span>
            </div>
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="text-[11px] font-medium text-[#263B59] underline hover:opacity-80"
            >
              Mark all read
            </button>
          </div>
          <div className="divide-y divide-[#EFE7D6]">
            {unreadNotifications.slice(0, 4).map((note) => (
              <div key={note.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-semibold text-[#263B59]">{note.title}: </span>
                  <span className="text-[#55606E]">{note.message}</span>
                  <span className="ml-2 text-[11px] text-[#78818C]">{formatDateTime(note.createdAt)}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {note.listingId && (
                    <button
                      type="button"
                      onClick={() => handleMarkNotificationRead(note.id, note.listingId)}
                      className="px-2.5 py-1 bg-[#263B59] text-white text-[11px] font-medium hover:bg-[#1E314A]"
                    >
                      Review Now
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleMarkNotificationRead(note.id)}
                    className="px-2 py-1 border border-[#E8EBEF] bg-white text-[11px] text-[#55606E] hover:bg-[#F7F8FA]"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 9 Summary KPI Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9 gap-3">
        {statCards.map((card) => (
          <div key={card.label} className="border border-[#E8EBEF] bg-white p-3.5 flex flex-col justify-between">
            <p className="text-[11px] text-[#78818C] leading-snug">{card.label}</p>
            <p className={`text-xl font-semibold tabular-nums mt-2 ${card.accent || 'text-[#263B59]'}`}>
              {card.value}
            </p>
          </div>
        ))}
      </div>

      {/* 6 Status Tabs */}
      <div className="border-b border-[#E8EBEF] flex flex-wrap items-center gap-1">
        {tabs.map((t) => {
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key)}
              className={`px-4 py-2.5 text-xs font-medium border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
                active
                  ? 'border-[#263B59] text-[#263B59] bg-white'
                  : 'border-transparent text-[#55606E] hover:text-[#263B59]'
              }`}
            >
              <span>{t.label}</span>
              <span
                className={`px-1.5 py-0.5 text-[10px] font-mono tabular-nums ${
                  active ? 'bg-[#263B59] text-white' : 'bg-[#F1F3F6] text-[#55606E]'
                }`}
              >
                {t.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Filter Bar */}
      <div className="border border-[#E8EBEF] bg-white p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#263B59]">
            <Filter className="w-3.5 h-3.5 text-[#C8A96B]" />
            <span>Filter Submissions</span>
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="text-[11px] font-medium text-[#55606E] hover:text-[#263B59] underline"
          >
            Reset Filters
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2.5">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search title, ID, realtor..."
            className="px-3 py-2 border border-[#E8EBEF] text-xs text-[#252B33] focus:outline-none focus:border-[#263B59]"
          />
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | 'Resale' | 'Rental')}
            className="px-2.5 py-2 border border-[#E8EBEF] text-xs text-[#252B33] bg-white"
          >
            <option value="all">All Listing Types</option>
            <option value="Resale">Resale Only ({payload.typeCounts.resale})</option>
            <option value="Rental">Rental Only ({payload.typeCounts.rental})</option>
          </select>
          <select
            value={realtorFilter}
            onChange={(e) => setRealtorFilter(e.target.value)}
            className="px-2.5 py-2 border border-[#E8EBEF] text-xs text-[#252B33] bg-white"
          >
            <option value="all">All Realtors</option>
            {payload.filters.realtors.map((r) => (
              <option key={r.id} value={r.id}>
                {r.fullName} ({r.status})
              </option>
            ))}
          </select>
          <select
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
            className="px-2.5 py-2 border border-[#E8EBEF] text-xs text-[#252B33] bg-white"
          >
            <option value="all">All Cities</option>
            {payload.filters.cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={localityFilter}
            onChange={(e) => setLocalityFilter(e.target.value)}
            className="px-2.5 py-2 border border-[#E8EBEF] text-xs text-[#252B33] bg-white"
          >
            <option value="all">All Localities</option>
            {payload.filters.localities.map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-2 border border-[#E8EBEF] text-xs text-[#252B33] bg-white"
          >
            <option value="all">All Approval Statuses</option>
            <option value="Pending Review">Pending Review</option>
            <option value="Approved">Approved (Awaiting Publish)</option>
            <option value="Published">Live (Published)</option>
            <option value="Changes Requested">Awaiting Corrections</option>
            <option value="Rejected">Rejected</option>
            <option value="Archived">Archived</option>
            <option value="Draft">Draft</option>
          </select>
          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              title="Submission Date From"
              className="px-2 py-2 border border-[#E8EBEF] text-[11px] text-[#252B33]"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              title="Submission Date To"
              className="px-2 py-2 border border-[#E8EBEF] text-[11px] text-[#252B33]"
            />
          </div>
        </div>
      </div>

      {/* Submissions Table */}
      <div className="border border-[#E8EBEF] bg-white overflow-x-auto">
        {filteredItems.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Building2 className="w-8 h-8 text-[#B5BEC9] mx-auto" />
            <p className="text-sm font-medium text-[#263B59]">No Resale or Rental submissions match these filters</p>
            <p className="text-xs text-[#78818C]">
              When Realtors submit Resale or Rental properties, they appear here in Pending Review before any public display.
            </p>
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F7F8FA] border-b border-[#E8EBEF] text-[11px] uppercase tracking-wider text-[#55606E]">
                <th className="py-3 px-4 font-semibold">Property</th>
                <th className="py-3 px-3 font-semibold">Type</th>
                <th className="py-3 px-3 font-semibold">Location</th>
                <th className="py-3 px-3 font-semibold">Pricing / Rent</th>
                <th className="py-3 px-3 font-semibold">Submitting Realtor &amp; Quota</th>
                <th className="py-3 px-3 font-semibold">Submitted</th>
                <th className="py-3 px-3 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8EBEF]">
              {filteredItems.map((item) => {
                const l = item.listing;
                const pricing = l.resaleRentalPricing;
                const primaryConfig = l.configurations?.[0];
                return (
                  <tr key={l.id} className="hover:bg-[#FAFBFD]">
                    <td className="py-3.5 px-4 max-w-[260px]">
                      <div className="flex items-start gap-3">
                        <img
                          src={l.mainImage}
                          alt={l.title}
                          className="w-12 h-10 object-cover border border-[#E8EBEF] shrink-0 bg-[#F7F8FA]"
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-[#263B59] truncate">{l.title}</p>
                          <p className="text-[11px] text-[#78818C] font-mono">
                            {l.id}
                            {primaryConfig ? ` · ${primaryConfig.configuration}` : ''}
                            {primaryConfig?.carpetArea ? ` (${primaryConfig.carpetArea})` : ''}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 text-[11px] font-medium border ${
                          l.listingType === 'Rental'
                            ? 'border-[#263B59]/25 bg-[#F2F5F9] text-[#263B59]'
                            : 'border-[#C8A96B]/40 bg-[#FDFBF6] text-[#7A5E26]'
                        }`}
                      >
                        {l.listingType}
                      </span>
                    </td>
                    <td className="py-3.5 px-3">
                      <p className="font-medium text-[#252B33]">{l.cityName}</p>
                      <p className="text-[11px] text-[#78818C] truncate max-w-[160px]">
                        {l.subLocationName || l.area || '—'}
                      </p>
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap tabular-nums">
                      {l.listingType === 'Rental' ? (
                        <div>
                          <p className="font-semibold text-[#263B59]">
                            {formatInr(pricing?.monthlyRentInr)}/mo
                          </p>
                          <p className="text-[11px] text-[#78818C]">
                            Dep: {formatInr(pricing?.securityDepositInr)}
                            {pricing?.maintenanceChargesInr ? ` · Maint: ${formatInr(pricing.maintenanceChargesInr)}` : ''}
                          </p>
                        </div>
                      ) : (
                        <div>
                          <p className="font-semibold text-[#263B59]">
                            {pricing?.sellingPriceInr
                              ? formatInr(pricing.sellingPriceInr)
                              : primaryConfig?.startingPrice
                              ? `₹${primaryConfig.startingPrice} Lakh`
                              : '—'}
                          </p>
                          <p className="text-[11px] text-[#78818C]">
                            {pricing?.ownershipType || l.propertyType}
                          </p>
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-3">
                      {item.realtor ? (
                        <div>
                          <p className="font-medium text-[#252B33]">{item.realtor.fullName}</p>
                          <p className="text-[11px] text-[#78818C] tabular-nums">
                            KYC: {item.realtor.status} · Quota {item.realtor.inventorySummary.used}/
                            {item.realtor.inventorySummary.limit}
                          </p>
                        </div>
                      ) : (
                        <span className="text-[#78818C]">Unassigned</span>
                      )}
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap text-[11px] text-[#55606E] tabular-nums">
                      {formatDateTime(l.submittedAt || l.statusUpdatedAt)}
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <span className={`inline-block px-2 py-0.5 text-[11px] font-medium border ${statusStyle(l.status)}`}>
                        {l.status === 'Published' ? 'Live' : l.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedListingId(l.id);
                          setDecisionRemarks('');
                          setDecisionError(null);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#263B59] text-white text-[11px] font-medium hover:bg-[#1E314A]"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Review
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Full Admin Review Modal */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 bg-[#142032]/65 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E8EBEF] w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-[#E8EBEF] bg-[#F7F8FA] flex items-start justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="px-2 py-0.5 text-[11px] font-semibold bg-[#263B59] text-white">
                    {selectedItem.listing.listingType}
                  </span>
                  <span
                    className={`px-2 py-0.5 text-[11px] font-medium border ${statusStyle(
                      selectedItem.listing.status
                    )}`}
                  >
                    {selectedItem.listing.status === 'Published' ? 'Live' : selectedItem.listing.status}
                  </span>
                  <span className="text-[11px] font-mono text-[#78818C]">{selectedItem.listing.id}</span>
                </div>
                <h2 className="text-lg font-semibold text-[#263B59] truncate">{selectedItem.listing.title}</h2>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {onEditListing && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedItem.listing;
                      setSelectedListingId(null);
                      onEditListing(target);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#E8EBEF] bg-white text-xs font-medium text-[#263B59] hover:bg-[#F7F8FA]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit Listing
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedListingId(null)}
                  className="p-1.5 text-[#55606E] hover:text-[#263B59] border border-[#E8EBEF] bg-white"
                  aria-label="Close review modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-6 flex-1 text-xs">
              {/* Alert banners for prior rejection / corrections */}
              {selectedItem.listing.lastRejectionReason && (
                <div className="border border-red-200 bg-red-50 p-3.5 text-red-800">
                  <p className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Last Rejection Reason (Preserved in Audit Trail)
                  </p>
                  <p className="mt-1">{selectedItem.listing.lastRejectionReason}</p>
                </div>
              )}
              {selectedItem.listing.lastCorrectionNote && (
                <div className="border border-amber-200 bg-amber-50 p-3.5 text-amber-900">
                  <p className="font-semibold flex items-center gap-1.5">
                    <RotateCcw className="w-3.5 h-3.5" />
                    Last Correction / Return Request
                  </p>
                  <p className="mt-1">{selectedItem.listing.lastCorrectionNote}</p>
                </div>
              )}

              {/* Row 1: Pricing & Financial Terms + Realtor Profile & KYC */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Financial Details */}
                <div className="border border-[#E8EBEF] p-4 space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#263B59] border-b border-[#E8EBEF] pb-2">
                    {selectedItem.listing.listingType === 'Rental'
                      ? 'Rental Pricing, Deposit & Maintenance'
                      : 'Resale Pricing & Ownership Terms'}
                  </h3>
                  {selectedItem.listing.listingType === 'Rental' ? (
                    <div className="grid grid-cols-2 gap-3 tabular-nums">
                      <div>
                        <p className="text-[#78818C]">Monthly Rent</p>
                        <p className="text-base font-semibold text-[#263B59]">
                          {formatInr(selectedItem.listing.resaleRentalPricing?.monthlyRentInr)} / month
                        </p>
                      </div>
                      <div>
                        <p className="text-[#78818C]">Security Deposit</p>
                        <p className="text-base font-semibold text-[#263B59]">
                          {formatInr(selectedItem.listing.resaleRentalPricing?.securityDepositInr)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#78818C]">Maintenance Charges</p>
                        <p className="font-medium text-[#252B33]">
                          {formatInr(selectedItem.listing.resaleRentalPricing?.maintenanceChargesInr)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#78818C]">Furnishing / Available From</p>
                        <p className="font-medium text-[#252B33]">
                          {selectedItem.listing.resaleRentalPricing?.furnishingStatus || 'Not specified'}
                          {selectedItem.listing.resaleRentalPricing?.availableFrom
                            ? ` · ${selectedItem.listing.resaleRentalPricing.availableFrom}`
                            : ''}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 tabular-nums">
                      <div>
                        <p className="text-[#78818C]">Selling Price</p>
                        <p className="text-base font-semibold text-[#263B59]">
                          {selectedItem.listing.resaleRentalPricing?.sellingPriceInr
                            ? formatInr(selectedItem.listing.resaleRentalPricing.sellingPriceInr)
                            : selectedItem.listing.configurations?.[0]?.startingPrice
                            ? `₹${selectedItem.listing.configurations[0].startingPrice} Lakh`
                            : 'Not specified'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#78818C]">Ownership Type</p>
                        <p className="font-medium text-[#252B33]">
                          {selectedItem.listing.resaleRentalPricing?.ownershipType || 'Not specified'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#78818C]">Maintenance Charges</p>
                        <p className="font-medium text-[#252B33]">
                          {formatInr(selectedItem.listing.resaleRentalPricing?.maintenanceChargesInr)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#78818C]">Furnishing Status</p>
                        <p className="font-medium text-[#252B33]">
                          {selectedItem.listing.resaleRentalPricing?.furnishingStatus || 'Not specified'}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Submitting Realtor Profile & KYC */}
                <div className="border border-[#E8EBEF] p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-[#E8EBEF] pb-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#263B59] flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5 text-[#C8A96B]" />
                      Submitting Realtor Profile &amp; KYC
                    </h3>
                    {selectedItem.realtor && (
                      <span
                        className={`px-2 py-0.5 text-[10px] font-semibold border ${
                          selectedItem.realtor.status === 'Approved'
                            ? 'border-[#26845B]/40 bg-[#26845B]/10 text-[#1F6E4B]'
                            : 'border-amber-300 bg-amber-50 text-amber-800'
                        }`}
                      >
                        KYC: {selectedItem.realtor.status}
                      </span>
                    )}
                  </div>
                  {selectedItem.realtor ? (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <p className="text-[#78818C]">Realtor / Firm</p>
                        <p className="font-semibold text-[#263B59]">{selectedItem.realtor.fullName}</p>
                        <p className="text-[#55606E]">{selectedItem.realtor.businessName}</p>
                      </div>
                      <div>
                        <p className="text-[#78818C]">Contact (Mobile / WhatsApp)</p>
                        <p className="font-mono text-[#252B33]">+91 {selectedItem.realtor.mobile}</p>
                        <p className="text-[#55606E] truncate">{selectedItem.realtor.email}</p>
                      </div>
                      <div>
                        <p className="text-[#78818C]">RERA Registration &amp; KYC Doc</p>
                        <p className="font-mono font-medium text-[#252B33]">
                          {selectedItem.realtor.reraNumber || 'Not provided'}
                        </p>
                        <p className="text-[11px] text-[#78818C]">
                          {selectedItem.realtor.reraCertificateName || 'No certificate file name'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#78818C]">Combined Resale/Rental Quota</p>
                        <p className="font-semibold text-[#263B59] tabular-nums">
                          {selectedItem.realtor.inventorySummary.used} / {selectedItem.realtor.inventorySummary.limit} Used
                        </p>
                        <p className="text-[11px] text-[#78818C] tabular-nums">
                          Resale: {selectedItem.realtor.inventorySummary.resaleCount} · Rental:{' '}
                          {selectedItem.realtor.inventorySummary.rentalCount}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-[#78818C]">No submitting realtor record linked to this property.</p>
                  )}
                </div>
              </div>

              {/* Row 2: Property Details, Carpet Area & Configs + Location & Google Places */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="border border-[#E8EBEF] p-4 space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#263B59] border-b border-[#E8EBEF] pb-2">
                    Configuration, Carpet Area &amp; Highlights
                  </h3>
                  {selectedItem.listing.configurations.length > 0 ? (
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr className="border-b border-[#E8EBEF] text-[#78818C]">
                          <th className="py-1.5">Config</th>
                          <th className="py-1.5">Carpet Area</th>
                          <th className="py-1.5">Price (Lakhs)</th>
                          <th className="py-1.5">Availability</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0F2F5]">
                        {selectedItem.listing.configurations.map((cfg) => (
                          <tr key={cfg.id}>
                            <td className="py-1.5 font-medium text-[#263B59]">{cfg.configuration}</td>
                            <td className="py-1.5">{cfg.carpetArea || '—'}</td>
                            <td className="py-1.5 tabular-nums">
                              {cfg.startingPrice > 0 ? `₹${cfg.startingPrice}L` : 'See Pricing'}
                            </td>
                            <td className="py-1.5">{cfg.unitAvailability || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="text-[#78818C]">No separate configuration rows added.</p>
                  )}
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#F0F2F5]">
                    <p>
                      <span className="text-[#78818C]">Category:</span> {selectedItem.listing.categoryName} (
                      {selectedItem.listing.propertyType})
                    </p>
                    <p>
                      <span className="text-[#78818C]">Status:</span>{' '}
                      {selectedItem.listing.highlights?.constructionStatus || '—'}
                    </p>
                    <p>
                      <span className="text-[#78818C]">Bedrooms / Baths:</span>{' '}
                      {selectedItem.listing.highlights?.bedrooms || '—'} /{' '}
                      {selectedItem.listing.highlights?.bathrooms || '—'}
                    </p>
                    <p>
                      <span className="text-[#78818C]">Floor / Parking:</span>{' '}
                      {selectedItem.listing.highlights?.floorInformation || '—'} ·{' '}
                      {selectedItem.listing.highlights?.parkingAvailability || '—'}
                    </p>
                  </div>
                  <div className="pt-2 border-t border-[#F0F2F5]">
                    <p className="text-[#78818C] mb-1">Property Description</p>
                    <p className="text-[#252B33] leading-relaxed whitespace-pre-line">
                      {selectedItem.listing.description || 'No description provided.'}
                    </p>
                  </div>
                </div>

                {/* Location & Google Places + RERA + Ownership Docs */}
                <div className="space-y-4">
                  <div className="border border-[#E8EBEF] p-4 space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#263B59] border-b border-[#E8EBEF] pb-2 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#C8A96B]" />
                      Location &amp; Google Places Verification
                    </h3>
                    <div className="grid grid-cols-2 gap-2">
                      <p>
                        <span className="text-[#78818C]">City / State:</span> {selectedItem.listing.cityName},{' '}
                        {selectedItem.listing.stateName}
                      </p>
                      <p>
                        <span className="text-[#78818C]">Locality / PIN:</span>{' '}
                        {selectedItem.listing.subLocationName || selectedItem.listing.area || '—'}{' '}
                        {selectedItem.listing.postalCode ? `(${selectedItem.listing.postalCode})` : ''}
                      </p>
                      <p className="col-span-2">
                        <span className="text-[#78818C]">Private Full Address:</span>{' '}
                        {selectedItem.listing.privateAdminData?.propertyAddress || 'Not provided'}
                      </p>
                      <p>
                        <span className="text-[#78818C]">Coordinates:</span>{' '}
                        <span className="font-mono">
                          {selectedItem.listing.privateAdminData?.mapCoordinates || 'Not mapped'}
                        </span>
                      </p>
                      <p>
                        <span className="text-[#78818C]">Google Place ID:</span>{' '}
                        <span className="font-mono text-[11px] break-all">
                          {selectedItem.listing.privateAdminData?.placeId || 'Not linked'}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="border border-[#E8EBEF] p-4 space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#263B59] border-b border-[#E8EBEF] pb-2 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#C8A96B]" />
                      RERA &amp; Ownership / Authorization Documents
                    </h3>
                    <div className="space-y-1.5">
                      <p>
                        <span className="text-[#78818C]">RERA Numbers:</span>{' '}
                        <span className="font-mono">
                          {selectedItem.listing.privateAdminData?.reraNumbers?.length
                            ? selectedItem.listing.privateAdminData.reraNumbers.join(', ')
                            : 'Not applicable / Not provided'}
                        </span>
                      </p>
                      {selectedItem.listing.privateAdminData?.reraVerificationStatus && (
                        <p>
                          <span className="text-[#78818C]">RERA Verification Note:</span>{' '}
                          {selectedItem.listing.privateAdminData.reraVerificationStatus}
                        </p>
                      )}
                    </div>
                    {selectedItem.listing.propertyDocuments && selectedItem.listing.propertyDocuments.length > 0 ? (
                      <div className="space-y-1.5 pt-2 border-t border-[#F0F2F5]">
                        {selectedItem.listing.propertyDocuments.map((doc) => (
                          <div
                            key={doc.id}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#F7F8FA] border border-[#E8EBEF]"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <FileText className="w-3.5 h-3.5 text-[#263B59] shrink-0" />
                              <span className="font-medium text-[#252B33] truncate">{doc.title}</span>
                              <span className="text-[10px] text-[#78818C]">({doc.docType})</span>
                            </div>
                            <a
                              href={doc.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#263B59] hover:underline shrink-0"
                            >
                              Open <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[#78818C] pt-1">No ownership or authorization documents uploaded yet.</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Row 3: Photographs & Video Preview */}
              <div className="border border-[#E8EBEF] p-4 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#263B59] border-b border-[#E8EBEF] pb-2">
                  Uploaded Photographs ({selectedItem.listing.galleryImages?.length || 0}) &amp; Video Walkthrough
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
                  {(selectedItem.listing.galleryImages?.length
                    ? selectedItem.listing.galleryImages
                    : [selectedItem.listing.mainImage]
                  ).map((imgUrl, idx) => (
                    <a
                      key={`${imgUrl}-${idx}`}
                      href={imgUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block border border-[#E8EBEF] bg-[#F7F8FA] overflow-hidden group"
                    >
                      <img
                        src={imgUrl}
                        alt={`Property photo ${idx + 1}`}
                        className="w-full h-24 object-cover group-hover:scale-105 transition-transform"
                      />
                    </a>
                  ))}
                </div>
                {selectedItem.listing.videoUrl && (
                  <div className="flex items-center justify-between gap-3 px-3 py-2 bg-[#F7F8FA] border border-[#E8EBEF]">
                    <div className="flex items-center gap-2 min-w-0">
                      <Video className="w-4 h-4 text-[#263B59] shrink-0" />
                      <span className="font-medium text-[#263B59]">
                        {selectedItem.listing.videoPlatform || 'Video'} Walkthrough:
                      </span>
                      <span className="text-[#55606E] truncate">{selectedItem.listing.videoUrl}</span>
                    </div>
                    <a
                      href={selectedItem.listing.videoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#263B59] text-white text-[11px] font-medium shrink-0"
                    >
                      Preview Video <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}
              </div>

              {/* Row 4: Immutable Approval History */}
              <div className="border border-[#E8EBEF] p-4 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#263B59] border-b border-[#E8EBEF] pb-2 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#C8A96B]" />
                  Immutable Approval History &amp; Audit Trail ({selectedItem.listing.approvalHistory?.length || 0})
                </h3>
                {selectedItem.listing.approvalHistory && selectedItem.listing.approvalHistory.length > 0 ? (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {selectedItem.listing.approvalHistory.map((h) => (
                      <div key={h.id} className="border border-[#E8EBEF] bg-[#FAFBFD] px-3 py-2 flex flex-wrap justify-between gap-2">
                        <div className="space-y-0.5">
                          <p className="font-semibold text-[#263B59]">
                            {h.action}
                            <span className="font-normal text-[#78818C]">
                              {' '}
                              ({h.fromStatus ? `${h.fromStatus} → ` : ''}
                              {h.toStatus})
                            </span>
                          </p>
                          {h.remarks && <p className="text-[#252B33]">{h.remarks}</p>}
                        </div>
                        <div className="text-right text-[11px] text-[#78818C] shrink-0">
                          <p className="font-medium text-[#55606E]">
                            {h.actorName} ({h.actorId})
                          </p>
                          <p className="tabular-nums">{formatDateTime(h.createdAt)}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[#78818C]">No approval history events recorded yet.</p>
                )}
              </div>

              {/* Row 5: Admin Decision Controls */}
              <div className="border border-[#263B59]/25 bg-[#F7F8FA] p-4 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#263B59]">
                  Admin Approval Decision &amp; Remarks
                </h3>
                <textarea
                  value={decisionRemarks}
                  onChange={(e) => {
                    setDecisionRemarks(e.target.value);
                    if (decisionError) setDecisionError(null);
                  }}
                  rows={2}
                  placeholder="Enter approval notes, mandatory rejection reason, or specific corrections/documents required from Realtor..."
                  className="w-full px-3 py-2 border border-[#D5DBE2] bg-white text-xs text-[#252B33] focus:outline-none focus:border-[#263B59]"
                />
                {decisionError && (
                  <p className="text-xs font-medium text-red-700">{decisionError}</p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={decisionBusy}
                    onClick={() => handleDecision('approve')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#263B59] text-white text-xs font-medium hover:bg-[#1E314A] disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Approve Listing
                  </button>
                  <button
                    type="button"
                    disabled={decisionBusy}
                    onClick={() => handleDecision('publish')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1F6E4B] text-white text-xs font-medium hover:bg-[#17573B] disabled:opacity-50"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    Publish Live
                  </button>
                  <button
                    type="button"
                    disabled={decisionBusy}
                    onClick={() => handleDecision('request_changes')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-amber-400 bg-amber-50 text-amber-900 text-xs font-medium hover:bg-amber-100 disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Request Corrections / Docs
                  </button>
                  <button
                    type="button"
                    disabled={decisionBusy}
                    onClick={() => handleDecision('return_to_realtor')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#263B59]/30 bg-white text-[#263B59] text-xs font-medium hover:bg-[#F2F5F9] disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Return to Realtor
                  </button>
                  <button
                    type="button"
                    disabled={decisionBusy}
                    onClick={() => handleDecision('reject')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-red-700 text-white text-xs font-medium hover:bg-red-800 disabled:opacity-50"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Reject Listing
                  </button>
                  <button
                    type="button"
                    disabled={decisionBusy}
                    onClick={() => handleDecision('archive')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#D5DBE2] bg-white text-[#55606E] text-xs font-medium hover:bg-[#F0F2F5] disabled:opacity-50 ml-auto"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    Archive
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
