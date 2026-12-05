import crypto from 'crypto';
import type { DatabaseState } from './seedData.ts';
import type {
  LeadAssignmentEvent,
  LeadCommunicationEntry,
  LeadPropertyInterest,
  LeadRecord,
  LeadSource,
  LeadStatus,
  LeadStatusEvent,
} from '../types/domain.ts';

export const CRM_LEAD_STATUSES: LeadStatus[] = [
  'New',
  'Contacted',
  'Follow-up',
  'Interested',
  'Site Visit Scheduled',
  'Negotiation',
  'Converted',
  'Lost',
];

export const CRM_LEAD_SOURCES: LeadSource[] = [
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

export const CRM_COMM_CHANNELS: LeadCommunicationEntry['channel'][] = [
  'Phone Call',
  'WhatsApp',
  'Email',
  'Site Visit',
  'Website Enquiry',
  'Internal Note',
];

function cleanStr(val: unknown, maxLen = 400): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function normalizeLeadStatus(raw: unknown): LeadStatus {
  const s = cleanStr(raw, 40);
  if (s === 'Visit Scheduled') return 'Site Visit Scheduled';
  if (s === 'Not Interested') return 'Lost';
  if (s === 'Closed') return 'Lost';
  if (CRM_LEAD_STATUSES.includes(s as LeadStatus)) return s as LeadStatus;
  if (s === 'Visit Completed') return 'Visit Completed';
  return 'New';
}

export function normalizeLeadSource(raw: unknown, fallback: LeadSource = 'Website Enquiry'): LeadSource {
  const s = cleanStr(raw, 50);
  if (CRM_LEAD_SOURCES.includes(s as LeadSource)) return s as LeadSource;
  return fallback;
}

export function isLostStatus(status: LeadStatus): boolean {
  return status === 'Lost' || status === 'Not Interested' || status === 'Closed';
}

export function isSiteVisitStatus(lead: LeadRecord): boolean {
  return (
    lead.status === 'Site Visit Scheduled' ||
    lead.status === 'Visit Scheduled' ||
    lead.status === 'Visit Completed' ||
    lead.enquiryType === 'Site Visit' ||
    Boolean(lead.preferredVisitDate)
  );
}

/**
 * Ensures all persisted leads have complete CRM structures (interestedProperties,
 * assignmentHistory, statusHistory, communications, source, locality, enquiryDate)
 * without mutating or losing legacy fields.
 */
export function hydrateLeadsForCrm(state: DatabaseState): boolean {
  let changed = false;
  for (const lead of state.leads) {
    const listing = state.listings.find((l) => l.id === lead.listingId);

    if (lead.status === 'Visit Scheduled') {
      lead.status = 'Site Visit Scheduled';
      changed = true;
    }

    if (!lead.source) {
      lead.source = lead.listingId ? 'Property Details Enquiry' : 'Website Enquiry';
      changed = true;
    }

    if (!lead.enquiryDate) {
      lead.enquiryDate = (lead.createdAt || new Date().toISOString()).slice(0, 10);
      changed = true;
    }

    if (!lead.locality) {
      lead.locality = lead.subLocationName || listing?.subLocationName || listing?.area || '';
      if (lead.locality) changed = true;
    }
    if (!lead.subLocationName && lead.locality) {
      lead.subLocationName = lead.locality;
      changed = true;
    }

    if (!Array.isArray(lead.interestedProperties) || lead.interestedProperties.length === 0) {
      lead.interestedProperties = [
        {
          listingId: lead.listingId || '',
          listingTitle: lead.listingTitle || 'General Property Requirement',
          cityName: lead.cityName || listing?.cityName || '',
          locality: lead.locality || lead.subLocationName || '',
          configuration: lead.configuration || '',
          budget: lead.budget || '',
          source: lead.source,
          enquiryType: lead.enquiryType || (lead.preferredVisitDate ? 'Site Visit' : 'Enquiry'),
          preferredVisitDate: lead.preferredVisitDate || '',
          remark: lead.remark || '',
          enquiredAt: lead.createdAt || new Date().toISOString(),
        },
      ];
      changed = true;
    }

    if (!Array.isArray(lead.assignmentHistory)) {
      lead.assignmentHistory = lead.assignedRealtorId
        ? [
            {
              id: `asgn-${crypto.randomBytes(3).toString('hex')}`,
              toRealtorId: lead.assignedRealtorId,
              toRealtorName: lead.assignedRealtorName || 'Assigned Realtor',
              assignedBy: 'System Auto-Assignment',
              reason: 'Initial property listing assignment',
              timestamp: lead.createdAt || new Date().toISOString(),
            },
          ]
        : [];
      changed = true;
    }

    if (!Array.isArray(lead.statusHistory) || lead.statusHistory.length === 0) {
      lead.statusHistory = [
        {
          id: `st-${crypto.randomBytes(3).toString('hex')}`,
          toStatus: lead.status,
          changedBy: 'System',
          note: 'Lead created',
          timestamp: lead.createdAt || new Date().toISOString(),
        },
      ];
      changed = true;
    }

    if (!Array.isArray(lead.communications)) {
      lead.communications = lead.remark
        ? [
            {
              id: `comm-${crypto.randomBytes(3).toString('hex')}`,
              channel: lead.source === 'WhatsApp' ? 'WhatsApp' : lead.source === 'Phone Call' ? 'Phone Call' : 'Website Enquiry',
              summary: lead.remark,
              loggedBy: lead.clientName || 'Client',
              timestamp: lead.createdAt || new Date().toISOString(),
            },
          ]
        : [];
      changed = true;
    }

    if (lead.duplicateEnquiryCount === undefined) {
      lead.duplicateEnquiryCount = 0;
      changed = true;
    }
  }
  return changed;
}

export interface UpsertLeadInput {
  clientId?: string;
  clientName: string;
  verifiedMobile: string;
  email?: string;
  listingId?: string;
  listingTitle?: string;
  cityName?: string;
  locality?: string;
  budget?: string;
  configuration?: string;
  source?: LeadSource;
  enquiryType?: 'Enquiry' | 'Site Visit';
  preferredVisitDate?: string;
  preferredVisitTime?: string;
  assignedRealtorId?: string;
  status?: LeadStatus;
  nextFollowUpAt?: string;
  remark?: string;
  adminNotes?: string;
  actorName?: string;
}

export function upsertLeadWithDeduplication(
  state: DatabaseState,
  input: UpsertLeadInput
): {
  lead: LeadRecord;
  deduplicated: boolean;
  multiPropertyMerged: boolean;
} {
  const nowIso = new Date().toISOString();
  const mobile = input.verifiedMobile.replace(/\D/g, '').slice(-10);
  const listing = input.listingId ? state.listings.find((l) => l.id === input.listingId) : undefined;
  const resolvedListingId = listing?.id || cleanStr(input.listingId, 80);
  const resolvedListingTitle =
    listing?.title || cleanStr(input.listingTitle, 200) || 'General Property Requirement';
  const resolvedCityName = listing?.cityName || cleanStr(input.cityName, 80) || 'Pan-India';
  const resolvedLocality =
    cleanStr(input.locality, 120) || listing?.subLocationName || listing?.area || '';
  const resolvedSource = normalizeLeadSource(
    input.source,
    resolvedListingId ? 'Property Details Enquiry' : 'Website Enquiry'
  );
  const resolvedRealtorId =
    cleanStr(input.assignedRealtorId, 80) || listing?.privateAdminData?.assignedRealtorId || '';
  const resolvedRealtor = state.realtors.find((r) => r.id === resolvedRealtorId);
  const resolvedRealtorName =
    resolvedRealtor?.fullName || listing?.privateAdminData?.assignedRealtorName || 'Unassigned';

  const propertyInterest: LeadPropertyInterest = {
    listingId: resolvedListingId,
    listingTitle: resolvedListingTitle,
    cityName: resolvedCityName,
    locality: resolvedLocality || undefined,
    configuration: cleanStr(input.configuration, 80) || undefined,
    budget: cleanStr(input.budget, 80) || undefined,
    source: resolvedSource,
    enquiryType: input.enquiryType || (input.preferredVisitDate ? 'Site Visit' : 'Enquiry'),
    preferredVisitDate: cleanStr(input.preferredVisitDate, 20) || undefined,
    remark: cleanStr(input.remark, 600) || undefined,
    enquiredAt: nowIso,
  };

  // Look up existing lead profile by normalized Indian mobile number
  const existing = state.leads.find((l) => l.verifiedMobile.replace(/\D/g, '').slice(-10) === mobile);

  if (existing) {
    if (!Array.isArray(existing.interestedProperties)) {
      existing.interestedProperties = [];
    }
    if (!Array.isArray(existing.communications)) {
      existing.communications = [];
    }

    // Update helpful client details without wiping existing non-empty values
    if (input.clientName && !existing.clientName) existing.clientName = input.clientName;
    if (input.email && !existing.email) existing.email = input.email;
    if (input.clientId && !existing.clientId) existing.clientId = input.clientId;
    if (input.budget) existing.budget = cleanStr(input.budget, 80);
    if (input.configuration) existing.configuration = cleanStr(input.configuration, 80);
    if (input.preferredVisitDate) existing.preferredVisitDate = cleanStr(input.preferredVisitDate, 20);
    if (input.preferredVisitTime) existing.preferredVisitTime = cleanStr(input.preferredVisitTime, 20);
    if (input.nextFollowUpAt) existing.nextFollowUpAt = cleanStr(input.nextFollowUpAt, 40);
    if (input.adminNotes) {
      existing.adminNotes = existing.adminNotes
        ? `${existing.adminNotes}\n${cleanStr(input.adminNotes, 500)}`
        : cleanStr(input.adminNotes, 500);
    }
    existing.updatedAt = nowIso;

    // Check if this exact property enquiry already exists under this client profile
    const sameProperty = existing.interestedProperties.find(
      (p) =>
        (resolvedListingId && p.listingId === resolvedListingId) ||
        (!resolvedListingId &&
          p.listingTitle.toLowerCase() === resolvedListingTitle.toLowerCase() &&
          p.cityName.toLowerCase() === resolvedCityName.toLowerCase())
    );

    if (sameProperty) {
      // Duplicate property enquiry prevented: enrich existing record & log repeat enquiry
      existing.duplicateEnquiryCount = (existing.duplicateEnquiryCount || 0) + 1;
      if (input.preferredVisitDate) sameProperty.preferredVisitDate = cleanStr(input.preferredVisitDate, 20);
      if (input.remark) {
        sameProperty.remark = cleanStr(input.remark, 600);
        existing.remark = cleanStr(input.remark, 600);
      }
      existing.communications.unshift({
        id: `comm-${crypto.randomBytes(4).toString('hex')}`,
        channel: resolvedSource === 'WhatsApp' ? 'WhatsApp' : resolvedSource === 'Phone Call' ? 'Phone Call' : 'Website Enquiry',
        summary: `Repeat enquiry for "${resolvedListingTitle}" (${resolvedSource})${input.remark ? ` — ${cleanStr(input.remark, 300)}` : ''}`,
        outcome: 'Duplicate merged into existing lead profile',
        loggedBy: input.actorName || input.clientName || 'Client',
        timestamp: nowIso,
      });
      return { lead: existing, deduplicated: true, multiPropertyMerged: false };
    }

    // Different property by same client: preserve multiple property interests under ONE profile
    existing.interestedProperties.unshift(propertyInterest);
    if (resolvedListingId && !existing.listingId) {
      existing.listingId = resolvedListingId;
      existing.listingTitle = resolvedListingTitle;
      existing.cityName = resolvedCityName;
      existing.locality = resolvedLocality;
      existing.subLocationName = resolvedLocality;
    }
    existing.communications.unshift({
      id: `comm-${crypto.randomBytes(4).toString('hex')}`,
      channel: resolvedSource === 'WhatsApp' ? 'WhatsApp' : resolvedSource === 'Phone Call' ? 'Phone Call' : 'Website Enquiry',
      summary: `Additional property interest added: "${resolvedListingTitle}" (${resolvedCityName}${resolvedLocality ? `, ${resolvedLocality}` : ''})${input.remark ? ` — ${cleanStr(input.remark, 300)}` : ''}`,
      outcome: 'Multi-property interest attached',
      loggedBy: input.actorName || input.clientName || 'Client',
      timestamp: nowIso,
    });
    return { lead: existing, deduplicated: false, multiPropertyMerged: true };
  }

  // Brand-new Lead Profile
  const initialStatus = normalizeLeadStatus(input.status || 'New');
  const leadId = `lead-${crypto.randomBytes(4).toString('hex')}`;
  const assignmentHistory: LeadAssignmentEvent[] = resolvedRealtorId
    ? [
        {
          id: `asgn-${crypto.randomBytes(3).toString('hex')}`,
          toRealtorId: resolvedRealtorId,
          toRealtorName: resolvedRealtorName,
          assignedBy: input.actorName || 'System',
          reason: 'Initial assignment',
          timestamp: nowIso,
        },
      ]
    : [];

  const statusHistory: LeadStatusEvent[] = [
    {
      id: `st-${crypto.randomBytes(3).toString('hex')}`,
      toStatus: initialStatus,
      changedBy: input.actorName || 'System',
      note: `Lead captured via ${resolvedSource}`,
      timestamp: nowIso,
    },
  ];

  const communications: LeadCommunicationEntry[] = [
    {
      id: `comm-${crypto.randomBytes(3).toString('hex')}`,
      channel:
        resolvedSource === 'WhatsApp'
          ? 'WhatsApp'
          : resolvedSource === 'Phone Call'
            ? 'Phone Call'
            : 'Website Enquiry',
      summary:
        cleanStr(input.remark, 500) ||
        `Enquiry received for "${resolvedListingTitle}" (${resolvedCityName}) via ${resolvedSource}.`,
      nextFollowUpAt: cleanStr(input.nextFollowUpAt, 40) || undefined,
      loggedBy: input.actorName || input.clientName || 'Client',
      timestamp: nowIso,
    },
  ];

  const newLead: LeadRecord = {
    id: leadId,
    clientId: input.clientId,
    listingId: resolvedListingId,
    listingTitle: resolvedListingTitle,
    cityName: resolvedCityName,
    subLocationName: resolvedLocality || undefined,
    locality: resolvedLocality || undefined,
    budget: cleanStr(input.budget, 80) || undefined,
    configuration: cleanStr(input.configuration, 80) || undefined,
    source: resolvedSource,
    enquiryDate: nowIso.slice(0, 10),
    assignedRealtorId: resolvedRealtorId,
    assignedRealtorName: resolvedRealtorName,
    clientName: cleanStr(input.clientName, 100),
    verifiedMobile: mobile,
    email: cleanStr(input.email, 120) || undefined,
    enquiryType: input.enquiryType || (input.preferredVisitDate ? 'Site Visit' : 'Enquiry'),
    preferredVisitDate: cleanStr(input.preferredVisitDate, 20) || '',
    preferredVisitTime: cleanStr(input.preferredVisitTime, 20) || undefined,
    nextFollowUpAt: cleanStr(input.nextFollowUpAt, 40) || undefined,
    remark: cleanStr(input.remark, 600),
    adminNotes: cleanStr(input.adminNotes, 1200) || undefined,
    status: initialStatus,
    interestedProperties: [propertyInterest],
    assignmentHistory,
    statusHistory,
    communications,
    duplicateEnquiryCount: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  state.leads.unshift(newLead);
  return { lead: newLead, deduplicated: false, multiPropertyMerged: false };
}

export interface LeadCrmFilters {
  q?: string;
  status?: string;
  source?: string;
  city?: string;
  realtorId?: string;
  followUp?: 'all' | 'due' | 'overdue' | 'today' | 'scheduled';
}

export function filterLeadsForCrm(leads: LeadRecord[], filters: LeadCrmFilters): LeadRecord[] {
  const q = cleanStr(filters.q, 120).toLowerCase();
  const nowMs = Date.now();
  const todayStr = new Date().toISOString().slice(0, 10);

  return leads.filter((lead) => {
    if (filters.status && filters.status !== 'all') {
      if (filters.status === 'Lost') {
        if (!isLostStatus(lead.status)) return false;
      } else if (filters.status === 'Site Visit Scheduled') {
        if (lead.status !== 'Site Visit Scheduled' && lead.status !== 'Visit Scheduled') return false;
      } else if (lead.status !== filters.status) {
        return false;
      }
    }
    if (filters.source && filters.source !== 'all' && (lead.source || 'Website Enquiry') !== filters.source) {
      return false;
    }
    if (filters.city && filters.city !== 'all' && lead.cityName.toLowerCase() !== filters.city.toLowerCase()) {
      return false;
    }
    if (filters.realtorId && filters.realtorId !== 'all') {
      if (filters.realtorId === 'unassigned') {
        if (lead.assignedRealtorId) return false;
      } else if (lead.assignedRealtorId !== filters.realtorId) {
        return false;
      }
    }
    if (filters.followUp && filters.followUp !== 'all') {
      const fu = lead.nextFollowUpAt;
      const activePipeline = lead.status !== 'Converted' && !isLostStatus(lead.status);
      if (filters.followUp === 'scheduled') {
        if (!fu) return false;
      } else if (filters.followUp === 'overdue') {
        if (!activePipeline || !fu || Date.parse(fu) >= nowMs) return false;
      } else if (filters.followUp === 'today') {
        if (!activePipeline || !fu || !fu.startsWith(todayStr)) return false;
      } else if (filters.followUp === 'due') {
        if (!activePipeline || !fu) return false;
        const fuMs = Date.parse(fu);
        const endOfTodayMs = Date.parse(`${todayStr}T23:59:59.999Z`);
        if (!Number.isFinite(fuMs) || fuMs > endOfTodayMs) return false;
      }
    }
    if (q) {
      const propsText = (lead.interestedProperties || [])
        .map((p) => `${p.listingTitle} ${p.cityName} ${p.locality || ''}`)
        .join(' ');
      const haystack = [
        lead.id,
        lead.clientName,
        lead.verifiedMobile,
        lead.email || '',
        lead.listingTitle,
        lead.cityName,
        lead.locality || lead.subLocationName || '',
        lead.assignedRealtorName,
        lead.source || '',
        lead.budget || '',
        lead.configuration || '',
        propsText,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function buildLeadCrmPayload(state: DatabaseState, filters: LeadCrmFilters = {}) {
  hydrateLeadsForCrm(state);
  const allLeads = state.leads;
  const filteredLeads = filterLeadsForCrm(allLeads, filters);

  const nowMs = Date.now();
  const todayStr = new Date().toISOString().slice(0, 10);
  const endOfTodayMs = Date.parse(`${todayStr}T23:59:59.999Z`);

  let newLeads = 0;
  let assignedLeads = 0;
  let followUpsDue = 0;
  let overdueFollowUps = 0;
  let siteVisits = 0;
  let convertedLeads = 0;
  let lostLeads = 0;

  const followUpQueue: Array<{
    leadId: string;
    clientName: string;
    verifiedMobile: string;
    listingTitle: string;
    assignedRealtorName: string;
    status: LeadStatus;
    nextFollowUpAt: string;
    isOverdue: boolean;
    isToday: boolean;
  }> = [];

  for (const lead of allLeads) {
    if (lead.status === 'New') newLeads += 1;
    if (lead.assignedRealtorId) assignedLeads += 1;
    if (isSiteVisitStatus(lead)) siteVisits += 1;
    if (lead.status === 'Converted') convertedLeads += 1;
    if (isLostStatus(lead.status)) lostLeads += 1;

    const isOpen = lead.status !== 'Converted' && !isLostStatus(lead.status);
    if (isOpen && lead.nextFollowUpAt) {
      const ts = Date.parse(lead.nextFollowUpAt);
      if (Number.isFinite(ts)) {
        const isOverdue = ts < nowMs;
        const isToday = lead.nextFollowUpAt.startsWith(todayStr);
        if (ts <= endOfTodayMs) followUpsDue += 1;
        if (isOverdue) overdueFollowUps += 1;
        followUpQueue.push({
          leadId: lead.id,
          clientName: lead.clientName,
          verifiedMobile: lead.verifiedMobile,
          listingTitle: lead.listingTitle,
          assignedRealtorName: lead.assignedRealtorName,
          status: lead.status,
          nextFollowUpAt: lead.nextFollowUpAt,
          isOverdue,
          isToday,
        });
      }
    }
  }

  followUpQueue.sort((a, b) => Date.parse(a.nextFollowUpAt) - Date.parse(b.nextFollowUpAt));

  const totalLeads = allLeads.length;
  const leadToSiteVisitRatio =
    totalLeads > 0 ? Math.round((siteVisits / totalLeads) * 1000) / 10 : 0;
  const leadToConversionRatio =
    totalLeads > 0 ? Math.round((convertedLeads / totalLeads) * 1000) / 10 : 0;

  // Daily leads (last 30 days)
  const dayMs = 24 * 3600 * 1000;
  const dailyMap = new Map<string, { date: string; leads: number; siteVisits: number; converted: number }>();
  const nowDate = new Date();
  const todayUtc = Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth(), nowDate.getUTCDate());
  for (let i = 29; i >= 0; i -= 1) {
    const key = new Date(todayUtc - i * dayMs).toISOString().slice(0, 10);
    dailyMap.set(key, { date: key, leads: 0, siteVisits: 0, converted: 0 });
  }
  for (const lead of allLeads) {
    const key = (lead.enquiryDate || lead.createdAt || '').slice(0, 10);
    const bucket = dailyMap.get(key);
    if (bucket) {
      bucket.leads += 1;
      if (isSiteVisitStatus(lead)) bucket.siteVisits += 1;
      if (lead.status === 'Converted') bucket.converted += 1;
    }
  }

  // Monthly leads (last 6 months)
  const monthlyMap = new Map<string, { month: string; label: string; leads: number; siteVisits: number; converted: number }>();
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth() - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
    monthlyMap.set(key, { month: key, label, leads: 0, siteVisits: 0, converted: 0 });
  }
  for (const lead of allLeads) {
    const key = (lead.enquiryDate || lead.createdAt || '').slice(0, 7);
    const bucket = monthlyMap.get(key);
    if (bucket) {
      bucket.leads += 1;
      if (isSiteVisitStatus(lead)) bucket.siteVisits += 1;
      if (lead.status === 'Converted') bucket.converted += 1;
    }
  }

  // Project-wise leads (counts all interestedProperties too!)
  const projectMap = new Map<
    string,
    { listingId: string; listingTitle: string; cityName: string; leads: number; siteVisits: number; converted: number }
  >();
  for (const lead of allLeads) {
    const props =
      lead.interestedProperties && lead.interestedProperties.length > 0
        ? lead.interestedProperties
        : [{ listingId: lead.listingId, listingTitle: lead.listingTitle, cityName: lead.cityName, enquiredAt: lead.createdAt }];
    for (const p of props) {
      const k = p.listingId || p.listingTitle;
      const cur = projectMap.get(k) || {
        listingId: p.listingId,
        listingTitle: p.listingTitle,
        cityName: p.cityName || lead.cityName,
        leads: 0,
        siteVisits: 0,
        converted: 0,
      };
      cur.leads += 1;
      if (isSiteVisitStatus(lead)) cur.siteVisits += 1;
      if (lead.status === 'Converted') cur.converted += 1;
      projectMap.set(k, cur);
    }
  }
  const projectWise = Array.from(projectMap.values())
    .map((p) => ({
      ...p,
      conversionRate: p.leads > 0 ? Math.round((p.converted / p.leads) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.leads - a.leads);

  // City-wise leads
  const cityMap = new Map<string, { cityName: string; leads: number; siteVisits: number; converted: number }>();
  for (const lead of allLeads) {
    const city = lead.cityName || 'Unspecified';
    const cur = cityMap.get(city) || { cityName: city, leads: 0, siteVisits: 0, converted: 0 };
    cur.leads += 1;
    if (isSiteVisitStatus(lead)) cur.siteVisits += 1;
    if (lead.status === 'Converted') cur.converted += 1;
    cityMap.set(city, cur);
  }
  const cityWise = Array.from(cityMap.values())
    .map((c) => ({
      ...c,
      conversionRate: c.leads > 0 ? Math.round((c.converted / c.leads) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.leads - a.leads);

  // Source-wise leads (all 9 defined sources)
  const sourceMap = new Map<LeadSource, { source: LeadSource; leads: number; siteVisits: number; converted: number }>();
  for (const s of CRM_LEAD_SOURCES) {
    sourceMap.set(s, { source: s, leads: 0, siteVisits: 0, converted: 0 });
  }
  for (const lead of allLeads) {
    const s = normalizeLeadSource(lead.source, 'Website Enquiry');
    const cur = sourceMap.get(s)!;
    cur.leads += 1;
    if (isSiteVisitStatus(lead)) cur.siteVisits += 1;
    if (lead.status === 'Converted') cur.converted += 1;
  }
  const sourceWise = Array.from(sourceMap.values())
    .map((s) => ({
      ...s,
      sharePercent: totalLeads > 0 ? Math.round((s.leads / totalLeads) * 1000) / 10 : 0,
      conversionRate: s.leads > 0 ? Math.round((s.converted / s.leads) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.leads - a.leads);

  // Realtor-wise conversion & performance
  const realtorMap = new Map<
    string,
    {
      realtorId: string;
      realtorName: string;
      cityNames: string;
      assignedLeads: number;
      activeLeads: number;
      siteVisits: number;
      convertedLeads: number;
      lostLeads: number;
    }
  >();
  for (const r of state.realtors) {
    realtorMap.set(r.id, {
      realtorId: r.id,
      realtorName: r.fullName,
      cityNames: r.cityNames.join(', '),
      assignedLeads: 0,
      activeLeads: 0,
      siteVisits: 0,
      convertedLeads: 0,
      lostLeads: 0,
    });
  }
  for (const lead of allLeads) {
    const rid = lead.assignedRealtorId || 'unassigned';
    const cur = realtorMap.get(rid) || {
      realtorId: rid,
      realtorName: lead.assignedRealtorName || 'Unassigned',
      cityNames: lead.cityName || '',
      assignedLeads: 0,
      activeLeads: 0,
      siteVisits: 0,
      convertedLeads: 0,
      lostLeads: 0,
    };
    cur.assignedLeads += 1;
    if (lead.status === 'Converted') cur.convertedLeads += 1;
    else if (isLostStatus(lead.status)) cur.lostLeads += 1;
    else cur.activeLeads += 1;
    if (isSiteVisitStatus(lead)) cur.siteVisits += 1;
    realtorMap.set(rid, cur);
  }
  const realtorPerformance = Array.from(realtorMap.values())
    .map((r) => ({
      ...r,
      conversionRate:
        r.assignedLeads > 0 ? Math.round((r.convertedLeads / r.assignedLeads) * 1000) / 10 : 0,
      visitRate:
        r.assignedLeads > 0 ? Math.round((r.siteVisits / r.assignedLeads) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.assignedLeads - a.assignedLeads);

  return {
    dashboard: {
      totalLeads,
      newLeads,
      assignedLeads,
      followUpsDue,
      overdueFollowUps,
      siteVisits,
      convertedLeads,
      lostLeads,
      leadToSiteVisitRatio,
      leadToConversionRatio,
    },
    leads: filteredLeads,
    followUpQueue,
    reports: {
      dailyLeads: Array.from(dailyMap.values()),
      monthlyLeads: Array.from(monthlyMap.values()),
      projectWise,
      cityWise,
      sourceWise,
      realtorPerformance,
    },
  };
}

// Formula-injection safe CSV builder
function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function buildLeadCrmCsv(leads: LeadRecord[]): string {
  const header = [
    'Lead ID',
    'Client Name',
    'Mobile Number',
    'Email',
    'Primary Property',
    'All Interested Properties',
    'City',
    'Locality',
    'Budget',
    'Configuration',
    'Lead Source',
    'Assigned Realtor',
    'Lead Status',
    'Preferred Visit Date',
    'Next Follow-up',
    'Enquiry Date',
    'Admin Notes',
    'Created At',
  ];

  const rows = leads.map((l) => {
    const allProps = (l.interestedProperties || [])
      .map((p) => `${p.listingTitle} (${p.cityName})`)
      .join(' | ');
    return [
      l.id,
      l.clientName,
      l.verifiedMobile,
      l.email || '',
      l.listingTitle,
      allProps || l.listingTitle,
      l.cityName,
      l.locality || l.subLocationName || '',
      l.budget || '',
      l.configuration || '',
      l.source || 'Website Enquiry',
      l.assignedRealtorName || 'Unassigned',
      l.status,
      l.preferredVisitDate || '',
      l.nextFollowUpAt || '',
      l.enquiryDate || l.createdAt.slice(0, 10),
      l.adminNotes || '',
      l.createdAt,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [header.map(escapeCsvCell).join(','), ...rows].join('\n');
}
