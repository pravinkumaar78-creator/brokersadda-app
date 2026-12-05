import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  Calendar,
  Clock,
  Download,
  History,
  Inbox,
  Mail,
  MessageSquare,
  Phone,
  Plus,
  RefreshCw,
  Search,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type {
  CityItem,
  EmailNotificationLog,
  LeadCommunicationEntry,
  LeadRecord,
  LeadSource,
  LeadStatus,
  ListingFullDetail,
  RealtorProfile,
} from '../types/domain.ts';
import { apiRequest, downloadCsvWithAuth } from '../lib/api.ts';

const PIPELINE_STATUSES: LeadStatus[] = [
  'New',
  'Contacted',
  'Follow-up',
  'Interested',
  'Site Visit Scheduled',
  'Negotiation',
  'Converted',
  'Lost',
];

const LEAD_SOURCES: LeadSource[] = [
  'Website Enquiry',
  'Property Details Enquiry',
  'WhatsApp',
  'Phone Call',
  'Google Ads',
  'Facebook',
  'Instagram',
  'Realtor',
  'Other',
];

const COMM_CHANNELS: LeadCommunicationEntry['channel'][] = [
  'Phone Call',
  'WhatsApp',
  'Email',
  'Site Visit',
  'Website Enquiry',
  'Internal Note',
];

type CrmSubTab = 'pipeline' | 'followups' | 'realtors' | 'reports' | 'emails';

interface LeadCrmPayload {
  dashboard: {
    totalLeads: number;
    newLeads: number;
    assignedLeads: number;
    followUpsDue: number;
    overdueFollowUps: number;
    siteVisits: number;
    convertedLeads: number;
    lostLeads: number;
    leadToSiteVisitRatio: number;
    leadToConversionRatio: number;
  };
  leads: LeadRecord[];
  followUpQueue: Array<{
    leadId: string;
    clientName: string;
    verifiedMobile: string;
    listingTitle: string;
    assignedRealtorName: string;
    status: LeadStatus;
    nextFollowUpAt: string;
    isOverdue: boolean;
    isToday: boolean;
  }>;
  reports: {
    dailyLeads: Array<{ date: string; leads: number; siteVisits: number; converted: number }>;
    monthlyLeads: Array<{ month: string; label: string; leads: number; siteVisits: number; converted: number }>;
    projectWise: Array<{
      listingId: string;
      listingTitle: string;
      cityName: string;
      leads: number;
      siteVisits: number;
      converted: number;
      conversionRate: number;
    }>;
    cityWise: Array<{
      cityName: string;
      leads: number;
      siteVisits: number;
      converted: number;
      conversionRate: number;
    }>;
    sourceWise: Array<{
      source: LeadSource;
      leads: number;
      siteVisits: number;
      converted: number;
      sharePercent: number;
      conversionRate: number;
    }>;
    realtorPerformance: Array<{
      realtorId: string;
      realtorName: string;
      cityNames: string;
      assignedLeads: number;
      activeLeads: number;
      siteVisits: number;
      convertedLeads: number;
      lostLeads: number;
      conversionRate: number;
      visitRate: number;
    }>;
  };
}

function formatDateTimeShort(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getStatusClasses(status: LeadStatus): string {
  switch (status) {
    case 'New':
      return 'border-[#263B59]/30 bg-[#263B59]/5 text-[#263B59]';
    case 'Contacted':
    case 'Follow-up':
      return 'border-[#C8A96B]/50 bg-[#C8A96B]/10 text-[#263B59]';
    case 'Interested':
    case 'Site Visit Scheduled':
    case 'Visit Scheduled':
    case 'Negotiation':
      return 'border-[#26845B]/30 bg-[#26845B]/10 text-[#26845B]';
    case 'Converted':
      return 'border-[#26845B] bg-[#26845B] text-white';
    case 'Lost':
    case 'Not Interested':
    case 'Closed':
      return 'border-red-200 bg-red-50 text-red-700';
    default:
      return 'border-[#E8EBEF] bg-[#F7F8FA] text-[#78818C]';
  }
}

function DailyLeadBars({
  data,
}: {
  data: Array<{ date: string; leads: number; siteVisits: number; converted: number }>;
}) {
  const maxVal = Math.max(1, ...data.map((d) => d.leads));
  const width = 760;
  const height = 190;
  const padL = 34;
  const padR = 14;
  const padT = 16;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const step = plotW / Math.max(1, data.length);
  const barW = Math.max(6, Math.min(18, step - 4));

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[520px] h-48 select-none">
        {[0, 0.5, 1].map((t) => {
          const y = padT + plotH * (1 - t);
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#E8EBEF" strokeDasharray="3 3" />
              <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="10" fill="#8295A9">
                {Math.round(maxVal * t)}
              </text>
            </g>
          );
        })}
        {data.map((d, i) => {
          const x = padL + i * step + (step - barW) / 2;
          const h = (d.leads / maxVal) * plotH;
          const convH = (d.converted / maxVal) * plotH;
          return (
            <g key={d.date}>
              <rect
                x={x}
                y={padT + plotH - h}
                width={barW}
                height={Math.max(d.leads > 0 ? 3 : 0, h)}
                fill="#263B59"
              >
                <title>
                  {d.date}: {d.leads} leads, {d.siteVisits} visits, {d.converted} converted
                </title>
              </rect>
              {d.converted > 0 && (
                <rect
                  x={x}
                  y={padT + plotH - convH}
                  width={barW}
                  height={Math.max(3, convH)}
                  fill="#26845B"
                />
              )}
              {(i % 5 === 0 || i === data.length - 1) && (
                <text x={x + barW / 2} y={height - 10} textAnchor="middle" fontSize="9.5" fill="#78818C">
                  {d.date.slice(5)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function AdminLeadCrmView({
  realtors,
  listings,
  cities,
  emailLogs,
  onSyncParent,
}: {
  realtors: RealtorProfile[];
  listings: ListingFullDetail[];
  cities: CityItem[];
  emailLogs: EmailNotificationLog[];
  onSyncParent: (msg?: string) => Promise<void>;
}) {
  const [subTab, setSubTab] = useState<CrmSubTab>('pipeline');
  const [crm, setCrm] = useState<LeadCrmPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [cityFilter, setCityFilter] = useState('all');
  const [realtorFilter, setRealtorFilter] = useState('all');
  const [followUpFilter, setFollowUpFilter] = useState<'all' | 'due' | 'overdue' | 'today' | 'scheduled'>('all');

  // Selected Lead Detail Modal
  const [selectedLead, setSelectedLead] = useState<LeadRecord | null>(null);
  const [detailHistoryTab, setDetailHistoryTab] = useState<'comms' | 'status' | 'assignments' | 'notes'>('comms');
  const [editBudget, setEditBudget] = useState('');
  const [editConfig, setEditConfig] = useState('');
  const [editLocality, setEditLocality] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editSource, setEditSource] = useState<LeadSource>('Website Enquiry');
  const [editFollowUp, setEditFollowUp] = useState('');
  const [editVisitDate, setEditVisitDate] = useState('');
  const [editAdminNotes, setEditAdminNotes] = useState('');
  const [reassignId, setReassignId] = useState('');
  const [reassignReason, setReassignReason] = useState('');
  const [attachListingId, setAttachListingId] = useState('');

  // Log Communication Form
  const [commChannel, setCommChannel] = useState<LeadCommunicationEntry['channel']>('Phone Call');
  const [commSummary, setCommSummary] = useState('');
  const [commOutcome, setCommOutcome] = useState('');
  const [commNextFollowUp, setCommNextFollowUp] = useState('');
  const [commNextStatus, setCommNextStatus] = useState<string>('');
  const [savingDetail, setSavingDetail] = useState(false);

  // Add Lead Modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newMobile, setNewMobile] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newListingId, setNewListingId] = useState('');
  const [newCityName, setNewCityName] = useState('');
  const [newLocality, setNewLocality] = useState('');
  const [newBudget, setNewBudget] = useState('');
  const [newConfig, setNewConfig] = useState('');
  const [newSource, setNewSource] = useState<LeadSource>('Website Enquiry');
  const [newRealtorId, setNewRealtorId] = useState('');
  const [newStatus, setNewStatus] = useState<LeadStatus>('New');
  const [newVisitDate, setNewVisitDate] = useState('');
  const [newFollowUpAt, setNewFollowUpAt] = useState('');
  const [newAdminNotes, setNewAdminNotes] = useState('');
  const [creatingLead, setCreatingLead] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const buildFilterQuery = useCallback(() => {
    const sp = new URLSearchParams();
    if (search.trim()) sp.set('q', search.trim());
    if (statusFilter !== 'all') sp.set('status', statusFilter);
    if (sourceFilter !== 'all') sp.set('source', sourceFilter);
    if (cityFilter !== 'all') sp.set('city', cityFilter);
    if (realtorFilter !== 'all') sp.set('realtorId', realtorFilter);
    if (followUpFilter !== 'all') sp.set('followUp', followUpFilter);
    return sp.toString();
  }, [search, statusFilter, sourceFilter, cityFilter, realtorFilter, followUpFilter]);

  const loadCrm = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = buildFilterQuery();
      const res = await apiRequest<LeadCrmPayload>(`/api/admin/leads/crm${qs ? `?${qs}` : ''}`);
      setCrm(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Lead Management CRM.');
    } finally {
      setLoading(false);
    }
  }, [buildFilterQuery]);

  useEffect(() => {
    void loadCrm();
  }, [loadCrm]);

  const hydrateDetailEditor = (lead: LeadRecord) => {
    setSelectedLead(lead);
    setEditBudget(lead.budget || '');
    setEditConfig(lead.configuration || '');
    setEditLocality(lead.locality || lead.subLocationName || '');
    setEditEmail(lead.email || '');
    setEditSource(lead.source || 'Website Enquiry');
    setEditFollowUp(lead.nextFollowUpAt ? lead.nextFollowUpAt.slice(0, 16) : '');
    setEditVisitDate(lead.preferredVisitDate || '');
    setEditAdminNotes(lead.adminNotes || '');
    setReassignId(lead.assignedRealtorId || '');
    setReassignReason('');
    setAttachListingId('');
    setCommSummary('');
    setCommOutcome('');
    setCommNextFollowUp('');
    setCommNextStatus('');
  };

  const openLeadProfile = async (leadId: string) => {
    try {
      const res = await apiRequest<{ lead: LeadRecord }>(`/api/admin/leads/${encodeURIComponent(leadId)}`);
      hydrateDetailEditor(res.lead);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Unable to open lead profile.');
    }
  };

  const handleQuickPatch = async (leadId: string, body: Record<string, unknown>, successMsg: string) => {
    try {
      const res = await apiRequest<{ lead: LeadRecord }>(`/api/admin/leads/${encodeURIComponent(leadId)}`, {
        method: 'PATCH',
        body,
      });
      if (selectedLead && selectedLead.id === leadId) {
        hydrateDetailEditor(res.lead);
      }
      await loadCrm();
      await onSyncParent();
      flash(successMsg);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Failed to update lead.');
    }
  };

  const handleSaveProfileDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLead) return;
    setSavingDetail(true);
    try {
      const res = await apiRequest<{ lead: LeadRecord }>(
        `/api/admin/leads/${encodeURIComponent(selectedLead.id)}`,
        {
          method: 'PATCH',
          body: {
            email: editEmail.trim(),
            locality: editLocality.trim(),
            budget: editBudget.trim(),
            configuration: editConfig.trim(),
            source: editSource,
            preferredVisitDate: editVisitDate,
            nextFollowUpAt: editFollowUp,
            adminNotes: editAdminNotes,
            ...(reassignId !== selectedLead.assignedRealtorId
              ? { assignedRealtorId: reassignId, assignmentReason: reassignReason.trim() || 'Admin reassignment' }
              : {}),
          },
        }
      );
      hydrateDetailEditor(res.lead);
      await loadCrm();
      await onSyncParent();
      flash('Lead profile saved.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Failed to save lead profile.');
    } finally {
      setSavingDetail(false);
    }
  };

  const handleLogCommunication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLead || !commSummary.trim()) return;
    setSavingDetail(true);
    try {
      const res = await apiRequest<{ lead: LeadRecord }>(
        `/api/admin/leads/${encodeURIComponent(selectedLead.id)}/communications`,
        {
          method: 'POST',
          body: {
            channel: commChannel,
            summary: commSummary.trim(),
            outcome: commOutcome.trim() || undefined,
            nextFollowUpAt: commNextFollowUp || undefined,
            status: commNextStatus || undefined,
          },
        }
      );
      hydrateDetailEditor(res.lead);
      await loadCrm();
      await onSyncParent();
      flash('Interaction logged & follow-up updated.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Unable to log communication.');
    } finally {
      setSavingDetail(false);
    }
  };

  const handleAttachProperty = async () => {
    if (!selectedLead || !attachListingId) return;
    setSavingDetail(true);
    try {
      const res = await apiRequest<{ lead: LeadRecord }>(
        `/api/admin/leads/${encodeURIComponent(selectedLead.id)}/properties`,
        {
          method: 'POST',
          body: { listingId: attachListingId },
        }
      );
      hydrateDetailEditor(res.lead);
      await loadCrm();
      flash('Additional property interest attached to client profile.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Unable to attach property.');
    } finally {
      setSavingDetail(false);
    }
  };

  const handleCreateLead = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingLead(true);
    setCreateError(null);
    try {
      const res = await apiRequest<{
        ok: boolean;
        lead: LeadRecord;
        deduplicated: boolean;
        multiPropertyMerged: boolean;
      }>('/api/admin/leads', {
        method: 'POST',
        body: {
          clientName: newName.trim(),
          mobile: newMobile.trim(),
          email: newEmail.trim(),
          listingId: newListingId || undefined,
          cityName: newCityName.trim() || undefined,
          locality: newLocality.trim() || undefined,
          budget: newBudget.trim() || undefined,
          configuration: newConfig.trim() || undefined,
          source: newSource,
          assignedRealtorId: newRealtorId || undefined,
          status: newStatus,
          preferredVisitDate: newVisitDate || undefined,
          nextFollowUpAt: newFollowUpAt || undefined,
          adminNotes: newAdminNotes.trim() || undefined,
        },
      });
      setAddModalOpen(false);
      setNewName('');
      setNewMobile('');
      setNewEmail('');
      setNewListingId('');
      setNewCityName('');
      setNewLocality('');
      setNewBudget('');
      setNewConfig('');
      setNewRealtorId('');
      setNewStatus('New');
      setNewVisitDate('');
      setNewFollowUpAt('');
      setNewAdminNotes('');
      await loadCrm();
      await onSyncParent();
      flash(
        res.deduplicated
          ? 'Duplicate enquiry prevented — merged into existing client lead profile.'
          : res.multiPropertyMerged
            ? 'Existing client found — additional property interest added to their profile.'
            : 'New CRM lead created successfully.'
      );
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to create lead.');
    } finally {
      setCreatingLead(false);
    }
  };

  const handleExportLeadsCsv = async () => {
    try {
      const qs = buildFilterQuery();
      await downloadCsvWithAuth(
        `/api/admin/leads/export${qs ? `?${qs}` : ''}`,
        `brokersadda-leads-crm-${new Date().toISOString().slice(0, 10)}.csv`
      );
      flash('CRM Leads CSV exported.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Failed to export leads CSV.');
    }
  };

  const availableCities = useMemo(() => {
    const set = new Set<string>(cities.map((c) => c.name));
    if (crm) {
      for (const l of crm.leads) {
        if (l.cityName) set.add(l.cityName);
      }
    }
    return Array.from(set).sort();
  }, [cities, crm]);

  const approvedRealtors = useMemo(
    () => realtors.filter((r) => r.status === 'Approved' || r.status === 'Pending'),
    [realtors]
  );

  return (
    <div className="space-y-6">
      {/* Header & Sub-tabs */}
      <div className="bg-white border border-[#E8EBEF] p-5 md:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-widest text-[#C8A96B]">
              CRM Pipeline · Deduplication Enabled
            </p>
            <h1 className="text-2xl font-semibold text-[#263B59] mt-0.5">Lead Management CRM</h1>
            <p className="text-xs text-[#78818C] mt-1">
              Manage website & client portal enquiries, realtor assignments, follow-up reminders, multi-property profiles, and conversion reports.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCreateError(null);
                setAddModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#263B59] text-white text-xs font-medium hover:bg-[#1c2d45]"
            >
              <Plus className="w-3.5 h-3.5" /> Add Lead
            </button>
            <button
              type="button"
              onClick={() => void handleExportLeadsCsv()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#E8EBEF] text-xs font-medium text-[#263B59] hover:border-[#263B59]"
            >
              <Download className="w-3.5 h-3.5 text-[#C8A96B]" /> Export CSV
            </button>
            <button
              type="button"
              onClick={() => void loadCrm()}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#E8EBEF] text-xs font-medium text-[#78818C] hover:text-[#263B59]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 border-t border-[#E8EBEF] pt-4">
          {(
            [
              { key: 'pipeline', label: 'Lead Pipeline', icon: <Inbox className="w-3.5 h-3.5" /> },
              {
                key: 'followups',
                label: `Follow-up Desk${crm?.dashboard.followUpsDue ? ` (${crm.dashboard.followUpsDue})` : ''}`,
                icon: <Clock className="w-3.5 h-3.5" />,
              },
              { key: 'realtors', label: 'Realtor Performance', icon: <UserCheck className="w-3.5 h-3.5" /> },
              { key: 'reports', label: 'CRM Reports', icon: <BarChart3 className="w-3.5 h-3.5" /> },
              { key: 'emails', label: `Email Dispatch (${emailLogs.length})`, icon: <Mail className="w-3.5 h-3.5" /> },
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setSubTab(t.key)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border transition-colors ${
                subTab === t.key
                  ? 'bg-[#263B59] text-white border-[#263B59]'
                  : 'bg-white text-[#252B33] border-[#E8EBEF] hover:border-[#263B59]'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="border border-[#26845B]/30 bg-[#26845B]/5 px-4 py-3 text-xs font-medium text-[#26845B]">
          {notice}
        </div>
      )}
      {error && (
        <div className="border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">{error}</div>
      )}

      {/* 7-Card Lead Dashboard Strip */}
      {crm && (
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
          {[
            { label: 'Total Leads', val: crm.dashboard.totalLeads, accent: 'text-[#263B59]' },
            { label: 'New Leads', val: crm.dashboard.newLeads, accent: 'text-[#263B59]' },
            { label: 'Assigned Leads', val: crm.dashboard.assignedLeads, accent: 'text-[#263B59]' },
            {
              label: 'Follow-ups Due',
              val: crm.dashboard.followUpsDue,
              accent: crm.dashboard.overdueFollowUps > 0 ? 'text-red-700' : 'text-[#B45309]',
              sub: crm.dashboard.overdueFollowUps > 0 ? `${crm.dashboard.overdueFollowUps} overdue` : undefined,
            },
            { label: 'Site Visits', val: crm.dashboard.siteVisits, accent: 'text-[#263B59]' },
            { label: 'Converted Leads', val: crm.dashboard.convertedLeads, accent: 'text-[#26845B]' },
            { label: 'Lost Leads', val: crm.dashboard.lostLeads, accent: 'text-[#78818C]' },
          ].map((k) => (
            <div key={k.label} className="bg-white border border-[#E8EBEF] p-3.5">
              <p className="text-[11px] font-medium text-[#78818C]">{k.label}</p>
              <p className={`text-2xl font-semibold tabular-nums mt-1.5 ${k.accent}`}>{k.val}</p>
              {k.sub && <p className="text-[10px] font-medium text-red-700 mt-0.5">{k.sub}</p>}
            </div>
          ))}
        </div>
      )}

      {/* Overdue Follow-up Alert Bar */}
      {crm && crm.dashboard.overdueFollowUps > 0 && subTab !== 'followups' && (
        <div className="border border-amber-300 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              <strong>{crm.dashboard.overdueFollowUps}</strong> overdue follow-up reminder(s) require immediate attention.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSubTab('followups')}
            className="px-3 py-1 bg-[#263B59] text-white text-[11px] font-medium hover:bg-[#1c2d45]"
          >
            Open Follow-up Desk
          </button>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 1: LEAD PIPELINE & DIRECTORY                                     */}
      {/* ==================================================================== */}
      {subTab === 'pipeline' && crm && (
        <div className="space-y-4">
          {/* Fast Search & Filter Bar */}
          <div className="bg-white border border-[#E8EBEF] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="relative lg:col-span-2">
              <Search className="w-3.5 h-3.5 text-[#8295A9] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search client, mobile, project, locality..."
                className="w-full h-9 pl-8 pr-3 text-xs border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by Status"
              className="h-9 px-2.5 text-xs border border-[#E8EBEF] bg-white focus:outline-none focus:border-[#263B59]"
            >
              <option value="all">All Statuses</option>
              {PIPELINE_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>

            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              aria-label="Filter by Lead Source"
              className="h-9 px-2.5 text-xs border border-[#E8EBEF] bg-white focus:outline-none focus:border-[#263B59]"
            >
              <option value="all">All Sources</option>
              {LEAD_SOURCES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>

            <select
              value={realtorFilter}
              onChange={(e) => setRealtorFilter(e.target.value)}
              aria-label="Filter by Realtor"
              className="h-9 px-2.5 text-xs border border-[#E8EBEF] bg-white focus:outline-none focus:border-[#263B59]"
            >
              <option value="all">All Realtors</option>
              <option value="unassigned">Unassigned</option>
              {realtors.map((r) => (
                <option key={r.id} value={r.id}>{r.fullName}</option>
              ))}
            </select>

            <div className="flex gap-2">
              <select
                value={cityFilter}
                onChange={(e) => setCityFilter(e.target.value)}
                aria-label="Filter by City"
                className="flex-1 h-9 px-2.5 text-xs border border-[#E8EBEF] bg-white focus:outline-none focus:border-[#263B59]"
              >
                <option value="all">All Cities</option>
                {availableCities.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <select
                value={followUpFilter}
                onChange={(e) =>
                  setFollowUpFilter(e.target.value as 'all' | 'due' | 'overdue' | 'today' | 'scheduled')
                }
                aria-label="Filter by Follow-up"
                className="flex-1 h-9 px-2 text-xs border border-[#E8EBEF] bg-white focus:outline-none focus:border-[#263B59]"
              >
                <option value="all">Follow-up: Any</option>
                <option value="overdue">Overdue</option>
                <option value="today">Due Today</option>
                <option value="due">Due & Overdue</option>
                <option value="scheduled">Scheduled</option>
              </select>
            </div>
          </div>

          {/* CRM Table */}
          <div className="bg-white border border-[#E8EBEF] overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F7F8FA] border-b border-[#E8EBEF] text-[#78818C]">
                  <th className="py-3 px-3.5 font-medium">Client & Contact</th>
                  <th className="py-3 px-3.5 font-medium">Property / Requirement</th>
                  <th className="py-3 px-3.5 font-medium">Source & Date</th>
                  <th className="py-3 px-3.5 font-medium">Assigned Realtor</th>
                  <th className="py-3 px-3.5 font-medium">Status</th>
                  <th className="py-3 px-3.5 font-medium">Next Follow-up</th>
                  <th className="py-3 px-3.5 font-medium text-right">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EBEF]">
                {crm.leads.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-[#78818C]">
                      No leads match the current search or filter criteria.
                    </td>
                  </tr>
                ) : (
                  crm.leads.map((lead) => {
                    const propCount = lead.interestedProperties?.length || 1;
                    const isOverdue =
                      Boolean(lead.nextFollowUpAt) &&
                      lead.status !== 'Converted' &&
                      lead.status !== 'Lost' &&
                      Date.parse(lead.nextFollowUpAt!) < Date.now();
                    return (
                      <tr
                        key={lead.id}
                        onClick={() => void openLeadProfile(lead.id)}
                        className="hover:bg-[#F7F8FA]/80 cursor-pointer"
                      >
                        <td className="py-3 px-3.5">
                          <div className="font-semibold text-[#263B59]">{lead.clientName}</div>
                          <div className="font-mono text-[11px] text-[#78818C] tabular-nums">
                            +91 {lead.verifiedMobile}
                          </div>
                          {lead.email && (
                            <div className="text-[11px] text-[#8295A9] truncate max-w-[180px]">{lead.email}</div>
                          )}
                        </td>
                        <td className="py-3 px-3.5 max-w-[240px]">
                          <div className="font-medium text-[#252B33] truncate">{lead.listingTitle}</div>
                          <div className="text-[11px] text-[#78818C]">
                            {lead.cityName}
                            {lead.locality || lead.subLocationName ? ` · ${lead.locality || lead.subLocationName}` : ''}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px]">
                            {lead.configuration && (
                              <span className="px-1.5 py-0.5 bg-[#F7F8FA] border border-[#E8EBEF] text-[#263B59]">
                                {lead.configuration}
                              </span>
                            )}
                            {lead.budget && (
                              <span className="px-1.5 py-0.5 bg-[#F7F8FA] border border-[#E8EBEF] text-[#263B59]">
                                {lead.budget}
                              </span>
                            )}
                            {propCount > 1 && (
                              <span className="px-1.5 py-0.5 bg-[#C8A96B]/15 border border-[#C8A96B]/40 text-[#263B59] font-medium">
                                +{propCount - 1} more {propCount - 1 === 1 ? 'project' : 'projects'}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3.5">
                          <div className="text-[#252B33] font-medium">{lead.source || 'Website Enquiry'}</div>
                          <div className="font-mono text-[11px] text-[#8295A9] tabular-nums">
                            {lead.enquiryDate || lead.createdAt.slice(0, 10)}
                          </div>
                        </td>
                        <td className="py-3 px-3.5" onClick={(e) => e.stopPropagation()}>
                          <select
                            value={lead.assignedRealtorId || ''}
                            onChange={(e) =>
                              void handleQuickPatch(
                                lead.id,
                                { assignedRealtorId: e.target.value, assignmentReason: 'Quick reassignment in CRM table' },
                                'Lead realtor assignment updated.'
                              )
                            }
                            className="px-2 py-1.5 text-xs border border-[#E8EBEF] bg-white max-w-[160px]"
                          >
                            <option value="">Unassigned</option>
                            {realtors.map((r) => (
                              <option key={r.id} value={r.id}>{r.fullName}</option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 px-3.5" onClick={(e) => e.stopPropagation()}>
                          <select
                            value={
                              PIPELINE_STATUSES.includes(lead.status)
                                ? lead.status
                                : lead.status === 'Visit Scheduled'
                                  ? 'Site Visit Scheduled'
                                  : 'Lost'
                            }
                            onChange={(e) =>
                              void handleQuickPatch(
                                lead.id,
                                { status: e.target.value as LeadStatus },
                                `Status updated to ${e.target.value}.`
                              )
                            }
                            className={`px-2 py-1.5 text-xs font-medium border ${getStatusClasses(lead.status)}`}
                          >
                            {PIPELINE_STATUSES.map((st) => (
                              <option key={st} value={st} className="bg-white text-[#252B33]">
                                {st}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 px-3.5">
                          {lead.nextFollowUpAt ? (
                            <div className={isOverdue ? 'text-red-700 font-medium' : 'text-[#252B33]'}>
                              <div className="font-mono text-[11px] tabular-nums">
                                {formatDateTimeShort(lead.nextFollowUpAt)}
                              </div>
                              {isOverdue && (
                                <span className="text-[10px] uppercase tracking-wider font-semibold">Overdue</span>
                              )}
                            </div>
                          ) : lead.preferredVisitDate ? (
                            <div className="text-[#78818C] text-[11px] font-mono tabular-nums">
                              Visit: {lead.preferredVisitDate}
                            </div>
                          ) : (
                            <span className="text-[#8295A9]">Not scheduled</span>
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void openLeadProfile(lead.id);
                            }}
                            className="px-2.5 py-1.5 border border-[#E8EBEF] bg-white text-[11px] font-medium text-[#263B59] hover:border-[#263B59]"
                          >
                            Open CRM
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: FOLLOW-UP DESK                                                */}
      {/* ==================================================================== */}
      {subTab === 'followups' && crm && (
        <div className="bg-white border border-[#E8EBEF] p-5 md:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#263B59]">
                Follow-up Reminders & Overdue Queue ({crm.followUpQueue.length})
              </h2>
              <p className="text-[11px] text-[#78818C]">
                Sorted chronologically so overdue and same-day calls stay at the top. Click any row to log call notes or reschedule.
              </p>
            </div>
          </div>

          {crm.followUpQueue.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#78818C] border border-dashed border-[#E8EBEF]">
              No active follow-ups scheduled yet. Open any lead profile to schedule a follow-up date and time.
            </div>
          ) : (
            <div className="divide-y divide-[#E8EBEF] border border-[#E8EBEF]">
              {crm.followUpQueue.map((item) => (
                <div
                  key={item.leadId}
                  onClick={() => void openLeadProfile(item.leadId)}
                  className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer hover:bg-[#F7F8FA] ${
                    item.isOverdue ? 'bg-red-50/40' : ''
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#263B59]">{item.clientName}</span>
                      <span className="font-mono text-xs text-[#78818C]">+91 {item.verifiedMobile}</span>
                      {item.isOverdue ? (
                        <span className="px-2 py-0.5 text-[10px] font-semibold bg-red-100 text-red-800 border border-red-200">
                          OVERDUE
                        </span>
                      ) : item.isToday ? (
                        <span className="px-2 py-0.5 text-[10px] font-semibold bg-amber-100 text-amber-900 border border-amber-200">
                          DUE TODAY
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 text-[10px] font-semibold bg-[#F7F8FA] text-[#263B59] border border-[#E8EBEF]">
                          UPCOMING
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#252B33]">{item.listingTitle}</p>
                    <p className="text-[11px] text-[#78818C]">
                      Assigned Realtor: <strong>{item.assignedRealtorName}</strong> · Stage: {item.status}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <p className="text-[10px] uppercase tracking-wider text-[#8295A9]">Follow-up At</p>
                      <p className={`text-xs font-mono tabular-nums font-medium ${item.isOverdue ? 'text-red-700' : 'text-[#263B59]'}`}>
                        {formatDateTimeShort(item.nextFollowUpAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="px-3 py-1.5 bg-[#263B59] text-white text-xs font-medium hover:bg-[#1c2d45]"
                    >
                      Log Call / Update
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 3: REALTOR-WISE LEAD PERFORMANCE                                 */}
      {/* ==================================================================== */}
      {subTab === 'realtors' && crm && (
        <div className="bg-white border border-[#E8EBEF] p-5 md:p-6 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-[#263B59]">Realtor-Wise Lead Performance & Conversion</h2>
            <p className="text-[11px] text-[#78818C]">
              Track lead volume, site visits, conversions, and loss ratios per assigned realtor.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F7F8FA] border-b border-[#E8EBEF] text-[#78818C]">
                  <th className="py-2.5 px-3 font-medium">Realtor</th>
                  <th className="py-2.5 px-3 font-medium">Operating Cities</th>
                  <th className="py-2.5 px-3 font-medium text-right">Assigned</th>
                  <th className="py-2.5 px-3 font-medium text-right">Active</th>
                  <th className="py-2.5 px-3 font-medium text-right">Site Visits</th>
                  <th className="py-2.5 px-3 font-medium text-right">Converted</th>
                  <th className="py-2.5 px-3 font-medium text-right">Lost</th>
                  <th className="py-2.5 px-3 font-medium text-right">Conversion %</th>
                  <th className="py-2.5 px-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EBEF]">
                {crm.reports.realtorPerformance.map((r) => (
                  <tr key={r.realtorId} className="hover:bg-[#F7F8FA]/60">
                    <td className="py-3 px-3 font-semibold text-[#263B59]">{r.realtorName}</td>
                    <td className="py-3 px-3 text-[#78818C]">{r.cityNames || '—'}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{r.assignedLeads}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{r.activeLeads}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{r.siteVisits}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#26845B] font-semibold">
                      {r.convertedLeads}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#78818C]">{r.lostLeads}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-[#263B59]">
                      {r.conversionRate.toFixed(1)}%
                    </td>
                    <td className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setRealtorFilter(r.realtorId);
                          setSubTab('pipeline');
                        }}
                        className="px-2.5 py-1 border border-[#E8EBEF] text-[11px] font-medium text-[#263B59] hover:border-[#263B59]"
                      >
                        View Leads
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 4: CRM REPORTS                                                   */}
      {/* ==================================================================== */}
      {subTab === 'reports' && crm && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#E8EBEF] p-4">
              <p className="text-[11px] font-medium text-[#78818C]">Lead-to-Site-Visit Ratio</p>
              <p className="text-2xl font-semibold text-[#263B59] tabular-nums mt-1.5">
                {crm.dashboard.leadToSiteVisitRatio.toFixed(1)}%
              </p>
              <p className="text-[11px] text-[#8295A9] mt-1">
                {crm.dashboard.siteVisits} site visits out of {crm.dashboard.totalLeads} leads
              </p>
            </div>
            <div className="bg-white border border-[#E8EBEF] p-4">
              <p className="text-[11px] font-medium text-[#78818C]">Lead-to-Conversion Ratio</p>
              <p className="text-2xl font-semibold text-[#26845B] tabular-nums mt-1.5">
                {crm.dashboard.leadToConversionRatio.toFixed(1)}%
              </p>
              <p className="text-[11px] text-[#8295A9] mt-1">
                {crm.dashboard.convertedLeads} converted out of {crm.dashboard.totalLeads} leads
              </p>
            </div>
            <div className="bg-white border border-[#E8EBEF] p-4">
              <p className="text-[11px] font-medium text-[#78818C]">Active Cities Generating Leads</p>
              <p className="text-2xl font-semibold text-[#263B59] tabular-nums mt-1.5">
                {crm.reports.cityWise.length}
              </p>
            </div>
            <div className="bg-white border border-[#E8EBEF] p-4">
              <p className="text-[11px] font-medium text-[#78818C]">Projects With Active Enquiries</p>
              <p className="text-2xl font-semibold text-[#263B59] tabular-nums mt-1.5">
                {crm.reports.projectWise.length}
              </p>
            </div>
          </div>

          {/* Daily & Monthly Lead Trend */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white border border-[#E8EBEF] p-5">
              <h3 className="text-sm font-semibold text-[#263B59] mb-1">Daily Leads (Last 30 Days)</h3>
              <p className="text-[11px] text-[#78818C] mb-3">Navy: Total Leads · Green overlay: Converted</p>
              <DailyLeadBars data={crm.reports.dailyLeads} />
            </div>

            <div className="lg:col-span-5 bg-white border border-[#E8EBEF] p-5">
              <h3 className="text-sm font-semibold text-[#263B59] mb-3">Monthly Leads (Last 6 Months)</h3>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F8FA] border-b border-[#E8EBEF] text-[#78818C]">
                    <th className="py-2 px-2.5 font-medium">Month</th>
                    <th className="py-2 px-2.5 font-medium text-right">Leads</th>
                    <th className="py-2 px-2.5 font-medium text-right">Visits</th>
                    <th className="py-2 px-2.5 font-medium text-right">Converted</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EBEF]">
                  {crm.reports.monthlyLeads.map((m) => (
                    <tr key={m.month}>
                      <td className="py-2 px-2.5 font-medium text-[#263B59]">{m.label}</td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums">{m.leads}</td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums">{m.siteVisits}</td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums text-[#26845B]">{m.converted}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Source-wise & City-wise */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-[#E8EBEF] p-5">
              <h3 className="text-sm font-semibold text-[#263B59] mb-3">Source-Wise Leads & Conversion</h3>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F8FA] border-b border-[#E8EBEF] text-[#78818C]">
                    <th className="py-2 px-2.5 font-medium">Lead Source</th>
                    <th className="py-2 px-2.5 font-medium text-right">Leads</th>
                    <th className="py-2 px-2.5 font-medium text-right">Visits</th>
                    <th className="py-2 px-2.5 font-medium text-right">Converted</th>
                    <th className="py-2 px-2.5 font-medium text-right">Conv. %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EBEF]">
                  {crm.reports.sourceWise.map((s) => (
                    <tr key={s.source}>
                      <td className="py-2 px-2.5 font-medium text-[#263B59]">{s.source}</td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums">{s.leads}</td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums">{s.siteVisits}</td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums text-[#26845B]">{s.converted}</td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums">{s.conversionRate.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-white border border-[#E8EBEF] p-5">
              <h3 className="text-sm font-semibold text-[#263B59] mb-3">City-Wise Leads</h3>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F8FA] border-b border-[#E8EBEF] text-[#78818C]">
                    <th className="py-2 px-2.5 font-medium">City</th>
                    <th className="py-2 px-2.5 font-medium text-right">Leads</th>
                    <th className="py-2 px-2.5 font-medium text-right">Visits</th>
                    <th className="py-2 px-2.5 font-medium text-right">Converted</th>
                    <th className="py-2 px-2.5 font-medium text-right">Conv. %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EBEF]">
                  {crm.reports.cityWise.map((c) => (
                    <tr key={c.cityName}>
                      <td className="py-2 px-2.5 font-medium text-[#263B59]">{c.cityName}</td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums">{c.leads}</td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums">{c.siteVisits}</td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums text-[#26845B]">{c.converted}</td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums">{c.conversionRate.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Project-Wise Leads */}
          <div className="bg-white border border-[#E8EBEF] p-5">
            <h3 className="text-sm font-semibold text-[#263B59] mb-3">Project-Wise Leads</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F8FA] border-b border-[#E8EBEF] text-[#78818C]">
                    <th className="py-2.5 px-3 font-medium">Project / Property</th>
                    <th className="py-2.5 px-3 font-medium">City</th>
                    <th className="py-2.5 px-3 font-medium text-right">Leads</th>
                    <th className="py-2.5 px-3 font-medium text-right">Site Visits</th>
                    <th className="py-2.5 px-3 font-medium text-right">Converted</th>
                    <th className="py-2.5 px-3 font-medium text-right">Conversion %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EBEF]">
                  {crm.reports.projectWise.map((p) => (
                    <tr key={`${p.listingId}-${p.listingTitle}`}>
                      <td className="py-2.5 px-3 font-medium text-[#263B59]">{p.listingTitle}</td>
                      <td className="py-2.5 px-3 text-[#78818C]">{p.cityName}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{p.leads}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{p.siteVisits}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#26845B]">{p.converted}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{p.conversionRate.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 5: EMAIL DISPATCH LOG                                            */}
      {/* ==================================================================== */}
      {subTab === 'emails' && (
        <div className="bg-white border border-[#E8EBEF] p-5">
          <h2 className="text-sm font-semibold text-[#263B59] mb-3">
            Email Notification History (Admin & Realtor Dispatch)
          </h2>
          <div className="divide-y divide-[#E8EBEF] text-xs">
            {emailLogs.length === 0 ? (
              <p className="py-8 text-center text-[#78818C]">No email notifications logged yet.</p>
            ) : (
              emailLogs.map((log) => (
                <div key={log.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-[#263B59]">
                      [{log.recipientRole}] {log.recipientEmail}
                    </span>
                    <p className="text-[11px] text-[#78818C]">
                      {log.subject} — {log.payloadSummary}
                    </p>
                  </div>
                  <span className="text-[11px] font-mono text-[#8295A9] shrink-0">{log.deliveryMode}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* FULL LEAD PROFILE MODAL                                              */}
      {/* ==================================================================== */}
      {selectedLead && (
        <div
          className="fixed inset-0 z-50 bg-[#252B33]/70 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedLead(null)}
        >
          <div
            className="bg-white border border-[#E8EBEF] max-w-5xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-6"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[#E8EBEF] pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="font-mono text-[#C8A96B] font-semibold uppercase">{selectedLead.id}</span>
                  <span className={`px-2 py-0.5 border font-medium ${getStatusClasses(selectedLead.status)}`}>
                    {selectedLead.status}
                  </span>
                  <span className="text-[#78818C]">Source: {selectedLead.source || 'Website Enquiry'}</span>
                  {selectedLead.duplicateEnquiryCount ? (
                    <span className="text-[#263B59] bg-[#F7F8FA] border border-[#E8EBEF] px-2 py-0.5">
                      {selectedLead.duplicateEnquiryCount} duplicate enquiry merged
                    </span>
                  ) : null}
                </div>
                <h2 className="text-xl font-semibold text-[#263B59] mt-1">{selectedLead.clientName}</h2>
                <p className="text-xs font-mono text-[#78818C] mt-0.5">
                  +91 {selectedLead.verifiedMobile}
                  {selectedLead.email ? ` · ${selectedLead.email}` : ''} · Enquired {selectedLead.enquiryDate || selectedLead.createdAt.slice(0, 10)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLead(null)}
                className="p-1.5 text-[#78818C] hover:text-[#263B59]"
                aria-label="Close lead profile"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Lead Status Pipeline Stepper */}
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#78818C]">
                Lead Pipeline Stage (Click to Transition)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {PIPELINE_STATUSES.map((st) => {
                  const active = selectedLead.status === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() =>
                        void handleQuickPatch(
                          selectedLead.id,
                          { status: st },
                          `Lead moved to ${st}.`
                        )
                      }
                      className={`px-3 py-1.5 text-xs font-medium border transition-colors ${
                        active
                          ? st === 'Converted'
                            ? 'bg-[#26845B] text-white border-[#26845B]'
                            : st === 'Lost'
                              ? 'bg-red-700 text-white border-red-700'
                              : 'bg-[#263B59] text-white border-[#263B59]'
                          : 'bg-[#F7F8FA] text-[#252B33] border-[#E8EBEF] hover:border-[#263B59]'
                      }`}
                    >
                      {st}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* LEFT 6 COLS: Client Info, Interested Properties, Assignment & Admin Notes */}
              <div className="lg:col-span-6 space-y-5">
                {/* Editable Client Profile & Assignment */}
                <form onSubmit={handleSaveProfileDetails} className="border border-[#E8EBEF] p-4 space-y-3.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#263B59]">
                    Client Information & Assignment
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block text-[11px] text-[#78818C] mb-1">Email</label>
                      <input
                        type="email"
                        value={editEmail}
                        onChange={(e) => setEditEmail(e.target.value)}
                        className="w-full h-9 px-2.5 border border-[#E8EBEF]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#78818C] mb-1">Lead Source</label>
                      <select
                        value={editSource}
                        onChange={(e) => setEditSource(e.target.value as LeadSource)}
                        className="w-full h-9 px-2.5 border border-[#E8EBEF] bg-white"
                      >
                        {LEAD_SOURCES.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#78818C] mb-1">Locality</label>
                      <input
                        type="text"
                        value={editLocality}
                        onChange={(e) => setEditLocality(e.target.value)}
                        placeholder="e.g. Palava, Manpada"
                        className="w-full h-9 px-2.5 border border-[#E8EBEF]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#78818C] mb-1">Budget</label>
                      <input
                        type="text"
                        value={editBudget}
                        onChange={(e) => setEditBudget(e.target.value)}
                        placeholder="e.g. ₹85L – ₹1.2 Cr"
                        className="w-full h-9 px-2.5 border border-[#E8EBEF]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#78818C] mb-1">Configuration</label>
                      <input
                        type="text"
                        value={editConfig}
                        onChange={(e) => setEditConfig(e.target.value)}
                        placeholder="e.g. 2 BHK / 3 BHK"
                        className="w-full h-9 px-2.5 border border-[#E8EBEF]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#78818C] mb-1">Preferred Site Visit Date</label>
                      <input
                        type="date"
                        value={editVisitDate}
                        onChange={(e) => setEditVisitDate(e.target.value)}
                        className="w-full h-9 px-2.5 border border-[#E8EBEF]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] text-[#78818C] mb-1">Next Follow-up Date & Time</label>
                      <input
                        type="datetime-local"
                        value={editFollowUp}
                        onChange={(e) => setEditFollowUp(e.target.value)}
                        className="w-full h-9 px-2.5 border border-[#E8EBEF]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#78818C] mb-1">Assigned Realtor</label>
                      <select
                        value={reassignId}
                        onChange={(e) => setReassignId(e.target.value)}
                        className="w-full h-9 px-2.5 border border-[#E8EBEF] bg-white"
                      >
                        <option value="">Unassigned</option>
                        {realtors.map((r) => (
                          <option key={r.id} value={r.id}>{r.fullName}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#78818C] mb-1">Reassignment Note (Optional)</label>
                      <input
                        type="text"
                        value={reassignReason}
                        onChange={(e) => setReassignReason(e.target.value)}
                        placeholder="Reason if reassigning..."
                        className="w-full h-9 px-2.5 border border-[#E8EBEF]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] text-[#78818C] mb-1">Internal Admin Notes</label>
                      <textarea
                        rows={3}
                        value={editAdminNotes}
                        onChange={(e) => setEditAdminNotes(e.target.value)}
                        placeholder="Private CRM notes (never shared with client)..."
                        className="w-full p-2.5 border border-[#E8EBEF]"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingDetail}
                      className="px-4 py-2 bg-[#263B59] text-white text-xs font-medium hover:bg-[#1c2d45] disabled:opacity-50"
                    >
                      {savingDetail ? 'Saving...' : 'Save Lead Profile'}
                    </button>
                  </div>
                </form>

                {/* Interested Properties (Multi-Property Client Preservation) */}
                <div className="border border-[#E8EBEF] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#263B59] flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-[#C8A96B]" />
                      Interested Properties ({selectedLead.interestedProperties?.length || 1})
                    </h3>
                  </div>

                  <div className="divide-y divide-[#E8EBEF] border border-[#E8EBEF]">
                    {(selectedLead.interestedProperties || []).map((prop, i) => (
                      <div key={`${prop.listingId}-${i}`} className="p-3 text-xs bg-[#F7F8FA]/50">
                        <p className="font-semibold text-[#263B59]">{prop.listingTitle}</p>
                        <p className="text-[11px] text-[#78818C] mt-0.5">
                          {prop.cityName}
                          {prop.locality ? ` · ${prop.locality}` : ''}
                          {prop.configuration ? ` · ${prop.configuration}` : ''}
                          {prop.budget ? ` · ${prop.budget}` : ''}
                        </p>
                        <p className="text-[10px] font-mono text-[#8295A9] mt-1">
                          Enquired: {formatDateTimeShort(prop.enquiredAt)}
                          {prop.preferredVisitDate ? ` · Visit Date: ${prop.preferredVisitDate}` : ''}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="flex gap-2 pt-1">
                    <select
                      value={attachListingId}
                      onChange={(e) => setAttachListingId(e.target.value)}
                      className="flex-1 h-9 px-2.5 text-xs border border-[#E8EBEF] bg-white"
                    >
                      <option value="">Attach another property to this client...</option>
                      {listings.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.title} ({l.cityName})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!attachListingId || savingDetail}
                      onClick={() => void handleAttachProperty()}
                      className="px-3.5 h-9 bg-[#263B59] text-white text-xs font-medium disabled:opacity-40"
                    >
                      Attach
                    </button>
                  </div>
                </div>
              </div>

              {/* RIGHT 6 COLS: Log Call/Follow-up + Full Timelines */}
              <div className="lg:col-span-6 space-y-5">
                {/* Log Call / Interaction & Schedule Next Follow-up */}
                <form onSubmit={handleLogCommunication} className="border border-[#E8EBEF] bg-[#F7F8FA]/60 p-4 space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#263B59] flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-[#C8A96B]" />
                    Log Call Note & Schedule Follow-up
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block text-[11px] text-[#78818C] mb-1">Channel</label>
                      <select
                        value={commChannel}
                        onChange={(e) => setCommChannel(e.target.value as LeadCommunicationEntry['channel'])}
                        className="w-full h-9 px-2.5 border border-[#E8EBEF] bg-white"
                      >
                        {COMM_CHANNELS.map((ch) => (
                          <option key={ch} value={ch}>{ch}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#78818C] mb-1">Update Stage (Optional)</label>
                      <select
                        value={commNextStatus}
                        onChange={(e) => setCommNextStatus(e.target.value)}
                        className="w-full h-9 px-2.5 border border-[#E8EBEF] bg-white"
                      >
                        <option value="">Keep current ({selectedLead.status})</option>
                        {PIPELINE_STATUSES.map((st) => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] text-[#78818C] mb-1">Call / Interaction Notes *</label>
                      <textarea
                        rows={2}
                        required
                        value={commSummary}
                        onChange={(e) => setCommSummary(e.target.value)}
                        placeholder="Summarize client conversation, budget discussion, visit confirmation..."
                        className="w-full p-2.5 border border-[#E8EBEF] bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#78818C] mb-1">Outcome</label>
                      <input
                        type="text"
                        value={commOutcome}
                        onChange={(e) => setCommOutcome(e.target.value)}
                        placeholder="e.g. Requested floor plan / Visit confirmed"
                        className="w-full h-9 px-2.5 border border-[#E8EBEF] bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#78818C] mb-1">Next Follow-up Date & Time</label>
                      <input
                        type="datetime-local"
                        value={commNextFollowUp}
                        onChange={(e) => setCommNextFollowUp(e.target.value)}
                        className="w-full h-9 px-2.5 border border-[#E8EBEF] bg-white"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingDetail}
                      className="px-4 py-2 bg-[#263B59] text-white text-xs font-medium hover:bg-[#1c2d45] disabled:opacity-50"
                    >
                      Log Interaction
                    </button>
                  </div>
                </form>

                {/* History Timeline Tabs */}
                <div className="border border-[#E8EBEF] p-4 space-y-3">
                  <div className="flex flex-wrap gap-1.5 border-b border-[#E8EBEF] pb-3">
                    {(
                      [
                        { key: 'comms', label: `Communications (${selectedLead.communications?.length || 0})` },
                        { key: 'status', label: `Status History (${selectedLead.statusHistory?.length || 0})` },
                        { key: 'assignments', label: `Assignments (${selectedLead.assignmentHistory?.length || 0})` },
                      ] as const
                    ).map((ht) => (
                      <button
                        key={ht.key}
                        type="button"
                        onClick={() => setDetailHistoryTab(ht.key)}
                        className={`px-2.5 py-1.5 text-[11px] font-medium border ${
                          detailHistoryTab === ht.key
                            ? 'bg-[#263B59] text-white border-[#263B59]'
                            : 'bg-[#F7F8FA] text-[#252B33] border-[#E8EBEF]'
                        }`}
                      >
                        {ht.label}
                      </button>
                    ))}
                  </div>

                  <div className="max-h-72 overflow-y-auto divide-y divide-[#E8EBEF] text-xs">
                    {detailHistoryTab === 'comms' &&
                      ((selectedLead.communications || []).length === 0 ? (
                        <p className="py-6 text-center text-[#78818C]">No communication notes logged yet.</p>
                      ) : (
                        (selectedLead.communications || []).map((c) => (
                          <div key={c.id} className="py-2.5 space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-semibold text-[#263B59]">
                                {c.channel} · {c.loggedBy}
                              </span>
                              <span className="font-mono text-[#8295A9]">{formatDateTimeShort(c.timestamp)}</span>
                            </div>
                            <p className="text-[#252B33] leading-relaxed">{c.summary}</p>
                            {c.outcome && (
                              <p className="text-[11px] text-[#26845B]">Outcome: {c.outcome}</p>
                            )}
                            {c.nextFollowUpAt && (
                              <p className="text-[11px] text-[#B45309] font-mono">
                                Follow-up scheduled: {formatDateTimeShort(c.nextFollowUpAt)}
                              </p>
                            )}
                          </div>
                        ))
                      ))}

                    {detailHistoryTab === 'status' &&
                      (selectedLead.statusHistory || []).map((sh) => (
                        <div key={sh.id} className="py-2.5 flex items-start justify-between gap-2">
                          <div>
                            <p className="font-medium text-[#263B59]">
                              {sh.fromStatus ? `${sh.fromStatus} → ` : ''}
                              <strong>{sh.toStatus}</strong>
                            </p>
                            <p className="text-[11px] text-[#78818C]">
                              By {sh.changedBy}
                              {sh.note ? ` · ${sh.note}` : ''}
                            </p>
                          </div>
                          <span className="font-mono text-[10px] text-[#8295A9] shrink-0">
                            {formatDateTimeShort(sh.timestamp)}
                          </span>
                        </div>
                      ))}

                    {detailHistoryTab === 'assignments' &&
                      ((selectedLead.assignmentHistory || []).length === 0 ? (
                        <p className="py-6 text-center text-[#78818C]">No realtor assignment history yet.</p>
                      ) : (
                        (selectedLead.assignmentHistory || []).map((ah) => (
                          <div key={ah.id} className="py-2.5 flex items-start justify-between gap-2">
                            <div>
                              <p className="font-medium text-[#263B59]">
                                {ah.fromRealtorName ? `${ah.fromRealtorName} → ` : ''}
                                <strong>{ah.toRealtorName}</strong>
                              </p>
                              <p className="text-[11px] text-[#78818C]">
                                By {ah.assignedBy}
                                {ah.reason ? ` · ${ah.reason}` : ''}
                              </p>
                            </div>
                            <span className="font-mono text-[10px] text-[#8295A9] shrink-0">
                              {formatDateTimeShort(ah.timestamp)}
                            </span>
                          </div>
                        ))
                      ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* ADD NEW LEAD MODAL                                                   */}
      {/* ==================================================================== */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#252B33]/70 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setAddModalOpen(false)}
        >
          <div
            className="bg-white border border-[#E8EBEF] max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-[#E8EBEF] pb-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-widest text-[#C8A96B]">
                  Duplicate Prevention Active
                </p>
                <h2 className="text-lg font-semibold text-[#263B59]">Add New Lead to CRM</h2>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="p-1 text-[#78818C] hover:text-[#263B59]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createError && (
              <div className="border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateLead} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#252B33] mb-1">Client Name *</label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Full name"
                    className="w-full h-9 px-3 border border-[#E8EBEF]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#252B33] mb-1">Mobile Number (+91) *</label>
                  <input
                    type="tel"
                    required
                    maxLength={10}
                    value={newMobile}
                    onChange={(e) => setNewMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="10-digit Indian mobile"
                    className="w-full h-9 px-3 border border-[#E8EBEF] font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#252B33] mb-1">Email</label>
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="client@example.com"
                    className="w-full h-9 px-3 border border-[#E8EBEF]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#252B33] mb-1">Lead Source</label>
                  <select
                    value={newSource}
                    onChange={(e) => setNewSource(e.target.value as LeadSource)}
                    className="w-full h-9 px-2.5 border border-[#E8EBEF] bg-white"
                  >
                    {LEAD_SOURCES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-[#252B33] mb-1">Interested Property / Project</label>
                  <select
                    value={newListingId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setNewListingId(id);
                      const lst = listings.find((l) => l.id === id);
                      if (lst) {
                        setNewCityName(lst.cityName);
                        setNewLocality(lst.subLocationName || lst.area || '');
                        if (lst.privateAdminData?.assignedRealtorId && !newRealtorId) {
                          setNewRealtorId(lst.privateAdminData.assignedRealtorId);
                        }
                      }
                    }}
                    className="w-full h-9 px-2.5 border border-[#E8EBEF] bg-white"
                  >
                    <option value="">General Requirement (No specific listing)</option>
                    {listings.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.title} — {l.cityName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#252B33] mb-1">City</label>
                  <input
                    type="text"
                    value={newCityName}
                    onChange={(e) => setNewCityName(e.target.value)}
                    placeholder="e.g. Dombivli, Thane, Pune"
                    className="w-full h-9 px-3 border border-[#E8EBEF]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#252B33] mb-1">Locality</label>
                  <input
                    type="text"
                    value={newLocality}
                    onChange={(e) => setNewLocality(e.target.value)}
                    placeholder="e.g. Palava, Manpada"
                    className="w-full h-9 px-3 border border-[#E8EBEF]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#252B33] mb-1">Budget</label>
                  <input
                    type="text"
                    value={newBudget}
                    onChange={(e) => setNewBudget(e.target.value)}
                    placeholder="e.g. ₹75L – ₹1.1 Cr"
                    className="w-full h-9 px-3 border border-[#E8EBEF]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#252B33] mb-1">Configuration</label>
                  <input
                    type="text"
                    value={newConfig}
                    onChange={(e) => setNewConfig(e.target.value)}
                    placeholder="e.g. 2 BHK / 3 BHK"
                    className="w-full h-9 px-3 border border-[#E8EBEF]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#252B33] mb-1">Assign Realtor</label>
                  <select
                    value={newRealtorId}
                    onChange={(e) => setNewRealtorId(e.target.value)}
                    className="w-full h-9 px-2.5 border border-[#E8EBEF] bg-white"
                  >
                    <option value="">Unassigned</option>
                    {approvedRealtors.map((r) => (
                      <option key={r.id} value={r.id}>{r.fullName}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#252B33] mb-1">Lead Status</label>
                  <select
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value as LeadStatus)}
                    className="w-full h-9 px-2.5 border border-[#E8EBEF] bg-white"
                  >
                    {PIPELINE_STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#252B33] mb-1">Preferred Visit Date</label>
                  <input
                    type="date"
                    value={newVisitDate}
                    onChange={(e) => setNewVisitDate(e.target.value)}
                    className="w-full h-9 px-3 border border-[#E8EBEF]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#252B33] mb-1">Next Follow-up Date & Time</label>
                  <input
                    type="datetime-local"
                    value={newFollowUpAt}
                    onChange={(e) => setNewFollowUpAt(e.target.value)}
                    className="w-full h-9 px-3 border border-[#E8EBEF]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-[#252B33] mb-1">Admin Notes</label>
                  <textarea
                    rows={2}
                    value={newAdminNotes}
                    onChange={(e) => setNewAdminNotes(e.target.value)}
                    placeholder="Initial requirement or call notes..."
                    className="w-full p-2.5 border border-[#E8EBEF]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E8EBEF]">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-4 py-2 border border-[#E8EBEF] text-[#78818C] hover:text-[#263B59]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingLead}
                  className="px-5 py-2 bg-[#263B59] text-white font-medium hover:bg-[#1c2d45] disabled:opacity-50"
                >
                  {creatingLead ? 'Saving...' : 'Save Lead'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
