import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Building2,
  MapPin,
  Layers,
  Inbox,
  Megaphone,
  FileText,
  ExternalLink,
  Globe,
  Smartphone,
  KeyRound,
  Shield,
  Download,
  Trash2,
  Check,
  X,
  AlertTriangle,
  Pencil,
  Eye,
  PenTool,
  Plus,
  BarChart3,
  Mail,
  RotateCcw,
  Archive,
  ClipboardCheck,
} from 'lucide-react';
import {
  AdPosition,
  AdvertisementItem,
  AmenityItem,
  AuditLogEntry,
  BlogArticle,
  CategoryItem,
  CityItem,
  ContactEnquiryRecord,
  CredentialVaultEntry,
  EmailNotificationLog,
  LeadRecord,
  LeadStatus,
  ListingFullDetail,
  ListingStatus,
  OtpSettings,
  RealtorProfile,
  RealtorStatus,
  ServiceLinkItem,
  SiteSettings,
  StateItem,
  SubLocationItem,
} from '../types/domain.ts';
import { apiRequest, downloadCsvWithAuth } from '../lib/api.ts';
import { AppRoute } from './Header.tsx';
import { ListingSubmissionWizard } from './ListingSubmissionWizard.tsx';
import { SketchConversionModal } from './SketchConversionModal.tsx';
import { AdminAnalyticsView } from './AdminAnalyticsView.tsx';
import { AdminLeadCrmView } from './AdminLeadCrmView.tsx';
import { ResaleRentalApprovalsTab } from './ResaleRentalApprovalsTab.tsx';

type AdminTab =
  | 'overview'
  | 'analytics'
  | 'leads'
  | 'contact-enquiries'
  | 'realtors'
  | 'listings'
  | 'resale-rental'
  | 'cities'
  | 'taxonomy'
  | 'ads'
  | 'blog'
  | 'services'
  | 'site-seo'
  | 'otp'
  | 'vault'
  | 'security';

interface AdminOverviewData {
  metrics: {
    totalRealtors: number;
    pendingRealtorApprovals: number;
    approvedRealtors: number;
    totalListings: number;
    pendingListingApprovals: number;
    pendingResaleRentalApprovals?: number;
    unreadAdminNotifications?: number;
    publishedListings: number;
    rejectedListings: number;
    archivedListings?: number;
    deletedListings?: number;
    demoListings?: number;
    totalClientLeads: number;
    siteVisitRequests: number;
    activeCities: number;
    totalStates?: number;
    totalCities?: number;
    totalSubLocations?: number;
    contactEnquiriesNew?: number;
    totalAdImpressions: number;
    totalAdClicks: number;
  };
  realtors: RealtorProfile[];
  listings: ListingFullDetail[];
  leads: LeadRecord[];
  contactEnquiries?: ContactEnquiryRecord[];
  emailLogs: EmailNotificationLog[];
  states: StateItem[];
  cities: CityItem[];
  subLocations: SubLocationItem[];
  categories: CategoryItem[];
  amenities: AmenityItem[];
  advertisements: AdvertisementItem[];
  articles: BlogArticle[];
  serviceLinks: ServiceLinkItem[];
  siteSettings: SiteSettings;
  otpSettings: OtpSettings;
  credentials: CredentialVaultEntry[];
  clients: { id: string; name: string; mobile: string; email?: string; createdAt: string }[];
  auditLogs: AuditLogEntry[];
  privacyRequests: { id: string; type: string; name: string; mobileOrEmail: string; status: string; createdAt: string }[];
  geminiSketchConfigured?: boolean;
}

export function AdminDashboardView({
  onRefreshPublic,
  onNavigate,
}: {
  onRefreshPublic: () => void;
  onNavigate: (next: AppRoute) => void;
}) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [realtorSearch, setRealtorSearch] = useState('');
  const [listingFilter, setListingFilter] = useState<
    'active' | 'pending' | 'published' | 'draft' | 'archived' | 'rejected' | 'deleted'
  >('active');
  const [listingSearch, setListingSearch] = useState('');
  const [confirmPurgeId, setConfirmPurgeId] = useState<string | null>(null);
  const [citySearch, setCitySearch] = useState('');
  const [cityFilterStateId, setCityFilterStateId] = useState('all');
  const [contactStatusFilter, setContactStatusFilter] = useState<'all' | 'New' | 'In Progress' | 'Resolved'>('all');
  const [contactNoteDrafts, setContactNoteDrafts] = useState<Record<string, string>>({});

  // Form states
  const [newStateName, setNewStateName] = useState('');
  const [newStateCode, setNewStateCode] = useState('');
  const [newCityName, setNewCityName] = useState('');
  const [newCityStateId, setNewCityStateId] = useState('st-mh');
  const [newCityOpenReg, setNewCityOpenReg] = useState(true);

  const [newCatName, setNewCatName] = useState('');
  const [newAmenityName, setNewAmenityName] = useState('');

  const [adTitle, setAdTitle] = useState('');
  const [adUrl, setAdUrl] = useState('https://example.com/partner');
  const [adImage, setAdImage] = useState('/src/assets/images/editorial_interior_guide_1796357470937.jpg');
  const [adPosition, setAdPosition] = useState<AdPosition>('Homepage Leaderboard');

  const [artTitle, setArtTitle] = useState('');
  const [artCategory, setArtCategory] = useState<BlogArticle['category']>('Buying Guides');
  const [artSummary, setArtSummary] = useState('');
  const [artBody, setArtBody] = useState('');

  const [srvTitle, setSrvTitle] = useState('');
  const [srvDesc, setSrvDesc] = useState('');
  const [srvUrl, setSrvUrl] = useState('https://example.com/service');

  const [siteForm, setSiteForm] = useState<SiteSettings | null>(null);
  const [otpForm, setOtpForm] = useState<OtpSettings | null>(null);
  const [otpApiKeyInput, setOtpApiKeyInput] = useState('');

  const [credService, setCredService] = useState('');
  const [credProvider, setCredProvider] = useState('');
  const [credUser, setCredUser] = useState('');
  const [credSecret, setCredSecret] = useState('');
  const [credNotes, setCredNotes] = useState('');

  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [passwordRealtorId, setPasswordRealtorId] = useState<string | null>(null);
  const [realtorNewPassword, setRealtorNewPassword] = useState('');
  const [realtorPasswordSaving, setRealtorPasswordSaving] = useState(false);

  // Unified Add / Edit Property Full Wizard Modal State & 2D Sketch Modal State
  const [wizardMode, setWizardMode] = useState<'closed' | 'add' | 'edit'>('closed');
  const [editingListing, setEditingListing] = useState<ListingFullDetail | null>(null);
  const [sketchListing, setSketchListing] = useState<{ id: string; title: string } | null>(null);

  // Sub-location / Locality Management State (3rd Level Hierarchy)
  const [subSearch, setSubSearch] = useState('');
  const [subFilterStateId, setSubFilterStateId] = useState('all');
  const [subFilterCityId, setSubFilterCityId] = useState('all');
  const [editingSubId, setEditingSubId] = useState<string | null>(null);
  const [subName, setSubName] = useState('');
  const [subStateId, setSubStateId] = useState('st-mh');
  const [subCityId, setSubCityId] = useState('city-dombivli');
  const [subPinCode, setSubPinCode] = useState('');
  const [subSeoTitle, setSubSeoTitle] = useState('');
  const [subSeoDesc, setSubSeoDesc] = useState('');
  const [subOpenListing, setSubOpenListing] = useState(true);
  const [subActive, setSubActive] = useState(true);
  const [subError, setSubError] = useState<string | null>(null);
  const [subSaving, setSubSaving] = useState(false);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const loadOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<AdminOverviewData>('/api/admin/overview');
      setData(res);
      setSiteForm(res.siteSettings);
      setOtpForm(res.otpSettings);
      if (res.states[0] && !newCityStateId) {
        setNewCityStateId(res.states[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Admin Panel.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview();
  }, []);

  const refreshAll = async (msg?: string) => {
    await loadOverview();
    onRefreshPublic();
    if (msg) notify(msg);
  };

  const newContactCount = (data?.contactEnquiries || []).filter((e) => e.status === 'New').length;
  const pendingResaleRentalCount = data?.metrics?.pendingResaleRentalApprovals || 0;
  const navItems: { key: AdminTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { key: 'overview', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { key: 'analytics', label: 'Analytics & Visitor Insights', icon: <BarChart3 className="w-4 h-4" /> },
    { key: 'leads', label: 'Lead Management', icon: <Inbox className="w-4 h-4" /> },
    {
      key: 'contact-enquiries',
      label: 'Contact Enquiries',
      icon: <Mail className="w-4 h-4" />,
      badge: newContactCount > 0 ? newContactCount : undefined,
    },
    { key: 'realtors', label: 'Realtor Approvals', icon: <Users className="w-4 h-4" /> },
    { key: 'listings', label: 'Listing Approvals', icon: <Building2 className="w-4 h-4" /> },
    {
      key: 'resale-rental',
      label: 'Resale & Rental Approvals',
      icon: <ClipboardCheck className="w-4 h-4" />,
      badge: pendingResaleRentalCount > 0 ? pendingResaleRentalCount : undefined,
    },
    { key: 'cities', label: 'Cities & States', icon: <MapPin className="w-4 h-4" /> },
    { key: 'taxonomy', label: 'Categories & Amenities', icon: <Layers className="w-4 h-4" /> },
    { key: 'ads', label: 'Advertisements', icon: <Megaphone className="w-4 h-4" /> },
    { key: 'blog', label: 'Property Insights', icon: <FileText className="w-4 h-4" /> },
    { key: 'services', label: 'Service Links', icon: <ExternalLink className="w-4 h-4" /> },
    { key: 'site-seo', label: 'Site & SEO', icon: <Globe className="w-4 h-4" /> },
    { key: 'otp', label: 'OTP Gateway', icon: <Smartphone className="w-4 h-4" /> },
    { key: 'vault', label: 'Credential Vault', icon: <KeyRound className="w-4 h-4" /> },
    { key: 'security', label: 'Security & Audit', icon: <Shield className="w-4 h-4" /> },
  ];

  if (loading && !data) {
    return (
      <div className="max-w-[1400px] mx-auto px-5 md:px-8 py-12 text-sm text-[#78818C]">
        Loading Super Admin Console...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-[800px] mx-auto px-5 py-16 text-center space-y-4">
        <p className="text-sm text-red-700">{error || 'Administrator access required.'}</p>
        <button type="button" onClick={() => onNavigate({ page: 'home' })} className="px-5 py-2.5 bg-[#263B59] text-white text-xs">
          Return Home
        </button>
      </div>
    );
  }

  const updateRealtorStatus = async (id: string, status: RealtorStatus) => {
    await apiRequest(`/api/admin/realtors/${id}`, { method: 'PATCH', body: { status } });
    await refreshAll(`Realtor status updated to ${status}.`);
  };

  const saveRealtorPassword = async (id: string) => {
    if (realtorNewPassword.length < 8) {
      notify('Realtor password must be at least 8 characters long.');
      return;
    }
    setRealtorPasswordSaving(true);
    try {
      const res = await apiRequest<{ ok: boolean; message?: string }>(`/api/admin/realtors/${id}/set-password`, {
        method: 'POST',
        body: { password: realtorNewPassword },
      });
      setPasswordRealtorId(null);
      setRealtorNewPassword('');
      await refreshAll(res.message || 'Realtor password updated.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update realtor password.');
    } finally {
      setRealtorPasswordSaving(false);
    }
  };

  const updateListingStatus = async (id: string, status: ListingStatus, extra?: Record<string, unknown>) => {
    try {
      await apiRequest(`/api/admin/listings/${id}`, { method: 'PATCH', body: { status, ...extra } });
      await refreshAll(`Listing updated to ${status}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update listing status.');
    }
  };

  const deleteListing = async (id: string) => {
    try {
      await apiRequest(`/api/admin/listings/${id}`, { method: 'DELETE' });
      await refreshAll('Property moved to Recently Deleted (recoverable for 30 days).');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to move listing to Recently Deleted.');
    }
  };

  const restoreListing = async (id: string) => {
    try {
      const res = await apiRequest<{ restoredStatus?: string; message?: string }>(`/api/admin/listings/${id}/restore`, {
        method: 'POST',
      });
      await refreshAll(res.message || `Property restored to ${res.restoredStatus || 'Pending Review'}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to restore listing.');
    }
  };

  const permanentDeleteListing = async (id: string) => {
    try {
      await apiRequest(`/api/admin/listings/${id}/permanent`, { method: 'DELETE' });
      setConfirmPurgeId(null);
      await refreshAll('Listing permanently purged.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to permanently purge listing.');
    }
  };

  const updateContactEnquiry = async (
    id: string,
    payload: { status?: ContactEnquiryRecord['status']; adminNotes?: string }
  ) => {
    try {
      await apiRequest(`/api/admin/contact-enquiries/${id}`, {
        method: 'PATCH',
        body: payload,
      });
      await refreshAll('Contact enquiry updated.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update contact enquiry.');
    }
  };

  const openEditListing = (lst: ListingFullDetail) => {
    setEditingListing(lst);
    setWizardMode('edit');
  };

  const openAddListing = () => {
    setEditingListing(null);
    setWizardMode('add');
  };

  const resetSubLocationForm = () => {
    setEditingSubId(null);
    setSubName('');
    setSubPinCode('');
    setSubSeoTitle('');
    setSubSeoDesc('');
    setSubOpenListing(true);
    setSubActive(true);
    setSubError(null);
  };

  const startEditSubLocation = (sub: SubLocationItem) => {
    setEditingSubId(sub.id);
    setSubName(sub.name);
    setSubStateId(sub.stateId);
    setSubCityId(sub.cityId);
    setSubPinCode(sub.pinCode || '');
    setSubSeoTitle(sub.seoTitle || '');
    setSubSeoDesc(sub.seoDescription || '');
    setSubOpenListing(sub.openForListingSubmission);
    setSubActive(sub.active);
    setSubError(null);
  };

  const handleSaveSubLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubError(null);
    if (!subName.trim() || !subCityId) {
      setSubError('Sub-location name and city are required.');
      return;
    }
    setSubSaving(true);
    try {
      if (editingSubId) {
        await apiRequest(`/api/admin/sub-locations/${editingSubId}`, {
          method: 'PATCH',
          body: {
            name: subName.trim(),
            stateId: subStateId,
            cityId: subCityId,
            pinCode: subPinCode.trim(),
            seoTitle: subSeoTitle.trim(),
            seoDescription: subSeoDesc.trim(),
            openForListingSubmission: subOpenListing,
            active: subActive,
          },
        });
        resetSubLocationForm();
        await refreshAll('Sub-location updated.');
      } else {
        await apiRequest('/api/admin/sub-locations', {
          method: 'POST',
          body: {
            name: subName.trim(),
            stateId: subStateId,
            cityId: subCityId,
            pinCode: subPinCode.trim(),
            seoTitle: subSeoTitle.trim(),
            seoDescription: subSeoDesc.trim(),
            openForListingSubmission: subOpenListing,
            active: subActive,
          },
        });
        resetSubLocationForm();
        await refreshAll('Sub-location added to hierarchy.');
      }
    } catch (err) {
      setSubError(err instanceof Error ? err.message : 'Unable to save sub-location.');
    } finally {
      setSubSaving(false);
    }
  };

  const toggleSubLocationFlag = async (
    sub: SubLocationItem,
    field: 'active' | 'openForListingSubmission'
  ) => {
    await apiRequest(`/api/admin/sub-locations/${sub.id}`, {
      method: 'PATCH',
      body: { [field]: !sub[field] },
    });
    await refreshAll(`Updated ${sub.name} (${sub.cityName}).`);
  };

  const deleteSubLocation = async (sub: SubLocationItem) => {
    await apiRequest(`/api/admin/sub-locations/${sub.id}`, { method: 'DELETE' });
    if (editingSubId === sub.id) resetSubLocationForm();
    await refreshAll(`Deleted sub-location ${sub.name}.`);
  };

  const toggleCityFlag = async (city: CityItem, field: 'openForRealtorRegistration' | 'openForListingSubmission') => {
    await apiRequest(`/api/admin/cities/${city.id}`, {
      method: 'PATCH',
      body: { [field]: !city[field] },
    });
    await refreshAll(`Updated ${city.name} availability.`);
  };

  return (
    <div className="max-w-[1440px] mx-auto px-5 md:px-8 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Admin Sidebar */}
      <aside className="lg:col-span-3 xl:col-span-2 border border-[#E8EBEF] bg-white">
        <div className="p-4 border-b border-[#E8EBEF] bg-[#F7F8FA]">
          <p className="text-[11px] font-medium tracking-wider uppercase text-[#C8A96B]">BrokersAdda.in</p>
          <h2 className="text-sm font-semibold text-[#263B59]">Platform Control</h2>
        </div>
        <nav className="p-1.5 space-y-0.5">
          {navItems.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-left transition-colors ${
                tab === item.key ? 'bg-[#263B59] text-white' : 'text-[#252B33] hover:bg-[#F7F8FA]'
              }`}
            >
              {item.icon}
              <span className="truncate flex-1">{item.label}</span>
              {item.badge !== undefined && (
                <span
                  className={`px-1.5 py-0.5 text-[10px] font-mono tabular-nums ${
                    tab === item.key ? 'bg-white text-[#263B59]' : 'bg-[#C8A96B] text-white'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          ))}
        </nav>
      </aside>

      {/* Admin Main Panel */}
      <main className="lg:col-span-9 xl:col-span-10 space-y-6 min-w-0">
        {toast && (
          <div className="border border-[#26845B]/40 bg-[#26845B]/10 px-4 py-2.5 text-xs font-medium text-[#26845B]">
            {toast}
          </div>
        )}

        {/* 1B. ANALYTICS & VISITOR INSIGHTS */}
        {tab === 'analytics' && <AdminAnalyticsView onNavigate={onNavigate} />}

        {/* 1C. RESALE & RENTAL APPROVALS */}
        {tab === 'resale-rental' && (
          <ResaleRentalApprovalsTab
            onRefreshOverview={refreshAll}
            onEditListing={(lst) => {
              setTab('listings');
              openEditListing(lst);
            }}
          />
        )}

        {/* 1. OVERVIEW */}
        {tab === 'overview' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-semibold text-[#263B59]">Platform Overview</h1>
              <p className="text-xs text-[#78818C]">Pan-India governance across realtors, brand-neutral inventory, cities, and verified leads.</p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4">
              {[
                { label: 'Total Realtors', val: data.metrics.totalRealtors },
                { label: 'Pending Realtor Approvals', val: data.metrics.pendingRealtorApprovals },
                { label: 'Approved Realtors', val: data.metrics.approvedRealtors },
                { label: 'Genuine Listings', val: data.metrics.totalListings },
                { label: 'Pending Listing Approvals', val: data.metrics.pendingListingApprovals },
                { label: 'Published (Live)', val: data.metrics.publishedListings },
                { label: 'Recently Deleted (30d)', val: data.metrics.deletedListings ?? 0 },
                { label: 'Archived / Demo', val: (data.metrics.archivedListings ?? 0) + (data.metrics.demoListings ?? 0) },
                { label: 'Verified Site Visit Leads', val: data.metrics.siteVisitRequests },
                { label: 'New Contact Enquiries', val: data.metrics.contactEnquiriesNew ?? newContactCount },
                { label: 'India States & UTs', val: data.metrics.totalStates ?? data.states.length },
                { label: 'Managed Cities', val: data.metrics.totalCities ?? data.cities.length },
              ].map((m) => (
                <div key={m.label} className="border border-[#E8EBEF] bg-white p-4">
                  <p className="text-xs text-[#78818C]">{m.label}</p>
                  <p className="text-2xl font-semibold text-[#263B59] font-mono tabular-nums mt-1">{m.val}</p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="border border-[#E8EBEF] bg-white p-5">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-semibold text-[#263B59]">Pending Realtor Approvals</h2>
                  <button type="button" onClick={() => setTab('realtors')} className="text-xs text-[#263B59] underline">Manage All</button>
                </div>
                {data.realtors.filter((r) => r.status === 'Pending').length === 0 ? (
                  <p className="text-xs text-[#78818C]">All realtor registrations are reviewed.</p>
                ) : (
                  <div className="divide-y divide-[#E8EBEF]">
                    {data.realtors.filter((r) => r.status === 'Pending').map((rel) => (
                      <div key={rel.id} className="py-3 flex items-center justify-between gap-3">
                        <div>
                          <p className="text-xs font-semibold text-[#263B59]">{rel.fullName}</p>
                          <p className="text-[11px] text-[#78818C]">{rel.cityNames.join(', ')} · RERA: {rel.reraNumber || 'N/A'}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void updateRealtorStatus(rel.id, 'Approved')}
                          className="px-3 py-1.5 bg-[#26845B] text-white text-xs font-medium"
                        >
                          Approve
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="border border-[#E8EBEF] bg-white p-5">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-semibold text-[#263B59]">Pending Listing Reviews</h2>
                  <button type="button" onClick={() => setTab('listings')} className="text-xs text-[#263B59] underline">Review Queue</button>
                </div>
                {data.listings.filter((l) => !l.isDemo && (l.status === 'Pending Review' || l.status === 'Submitted' || l.status === 'Under Review')).length === 0 ? (
                  <p className="text-xs text-[#78818C]">No pending genuine listings awaiting review.</p>
                ) : (
                  <div className="divide-y divide-[#E8EBEF]">
                    {data.listings
                      .filter((l) => !l.isDemo && (l.status === 'Pending Review' || l.status === 'Submitted' || l.status === 'Under Review'))
                      .map((lst) => (
                        <div key={lst.id} className="py-3 flex items-center justify-between gap-3">
                          <div>
                            <p className="text-xs font-semibold text-[#263B59]">{lst.title}</p>
                            <p className="text-[11px] text-[#78818C]">
                              {lst.cityName} · {lst.categoryName} · {lst.status}
                              {lst.privateAdminData?.originalProjectName ? ` · Ref: ${lst.privateAdminData.originalProjectName}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditListing(lst)}
                              className="px-2.5 py-1.5 border border-[#263B59] text-[#263B59] text-xs font-medium whitespace-nowrap"
                            >
                              Review / Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void updateListingStatus(lst.id, 'Published', { clearBrandAlert: true })}
                              className="px-3 py-1.5 bg-[#263B59] text-white text-xs font-medium whitespace-nowrap"
                            >
                              Approve & Publish
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 2. REALTOR MANAGEMENT */}
        {tab === 'realtors' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-2xl font-semibold text-[#263B59]">Realtor Approvals & Profiles</h1>
              <input
                type="text"
                value={realtorSearch}
                onChange={(e) => setRealtorSearch(e.target.value)}
                placeholder="Search name, city, RERA..."
                className="px-3.5 py-2 text-xs border border-[#E8EBEF] bg-white w-64"
              />
            </div>

            <div className="border border-[#E8EBEF] bg-white overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F8FA] border-b border-[#E8EBEF] text-[#78818C]">
                    <th className="py-3 px-4">Realtor & Private Firm</th>
                    <th className="py-3 px-4">Private Contacts</th>
                    <th className="py-3 px-4">Cities & RERA</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EBEF]">
                  {data.realtors
                    .filter((r) =>
                      !realtorSearch.trim() ||
                      r.fullName.toLowerCase().includes(realtorSearch.toLowerCase()) ||
                      r.cityNames.join(' ').toLowerCase().includes(realtorSearch.toLowerCase()) ||
                      r.reraNumber.toLowerCase().includes(realtorSearch.toLowerCase())
                    )
                    .map((rel) => (
                      <tr key={rel.id}>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-[#263B59]">{rel.fullName}</div>
                          <div className="text-[11px] text-[#78818C]">{rel.businessName}</div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-[11px] tabular-nums">
                          <div>{rel.email}</div>
                          <div>Mob: {rel.mobile} · WA: {rel.whatsappNumber}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-[#252B33]">{rel.cityNames.join(', ')}</div>
                          <div className="text-[11px] text-[#78818C]">RERA: {rel.reraNumber || 'Not provided'}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-[#252B33]">{rel.status}</div>
                          <div className={`text-[11px] mt-0.5 ${rel.hasPassword ? 'text-[#26845B]' : 'text-[#D99A37]'}`}>
                            {rel.hasPassword ? 'Password configured' : 'Needs password setup'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right space-y-2 whitespace-nowrap">
                          <div className="space-x-1.5">
                            {rel.status !== 'Approved' && (
                              <button
                                type="button"
                                onClick={() => void updateRealtorStatus(rel.id, 'Approved')}
                                className="px-2.5 py-1 bg-[#26845B] text-white text-[11px]"
                              >
                                Approve
                              </button>
                            )}
                            {rel.status !== 'Rejected' && (
                              <button
                                type="button"
                                onClick={() => void updateRealtorStatus(rel.id, 'Rejected')}
                                className="px-2.5 py-1 border border-[#E8EBEF] text-[#78818C] text-[11px]"
                              >
                                Reject
                              </button>
                            )}
                            {rel.status !== 'Suspended' && (
                              <button
                                type="button"
                                onClick={() => void updateRealtorStatus(rel.id, 'Suspended')}
                                className="px-2.5 py-1 border border-red-200 text-red-700 text-[11px]"
                              >
                                Suspend
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                if (passwordRealtorId === rel.id) {
                                  setPasswordRealtorId(null);
                                  setRealtorNewPassword('');
                                } else {
                                  setPasswordRealtorId(rel.id);
                                  setRealtorNewPassword('');
                                }
                              }}
                              className="px-2.5 py-1 border border-[#263B59]/40 text-[#263B59] text-[11px] hover:bg-[#263B59] hover:text-white transition-colors"
                            >
                              {rel.hasPassword ? 'Reset Password' : 'Set Password'}
                            </button>
                          </div>
                          {passwordRealtorId === rel.id && (
                            <div className="flex items-center justify-end gap-1.5 pt-1">
                              <input
                                type="password"
                                minLength={8}
                                value={realtorNewPassword}
                                onChange={(e) => setRealtorNewPassword(e.target.value)}
                                placeholder="Min 8 chars password"
                                className="px-2.5 py-1 text-[11px] border border-[#E8EBEF] w-44 focus:outline-none focus:border-[#263B59]"
                              />
                              <button
                                type="button"
                                disabled={realtorPasswordSaving}
                                onClick={() => void saveRealtorPassword(rel.id)}
                                className="px-2.5 py-1 bg-[#263B59] text-white text-[11px] disabled:opacity-50"
                              >
                                {realtorPasswordSaving ? 'Saving...' : 'Save'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setPasswordRealtorId(null);
                                  setRealtorNewPassword('');
                                }}
                                className="px-2 py-1 border border-[#E8EBEF] text-[#78818C] text-[11px]"
                              >
                                Cancel
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 3. LISTING MANAGEMENT & 30-DAY RECOVERY */}
        {tab === 'listings' && (() => {
          const isPending = (st: ListingStatus) =>
            st === 'Pending Review' || st === 'Submitted' || st === 'Under Review';
          const isDeleted = (l: ListingFullDetail) => l.status === 'Deleted' || Boolean(l.deletedAt);
          const isArchivedOrDemo = (l: ListingFullDetail) => !isDeleted(l) && (l.status === 'Archived' || Boolean(l.isDemo));
          const activeListings = data.listings.filter((l) => !isDeleted(l) && !isArchivedOrDemo(l));
          const pendingTotal = activeListings.filter((l) => isPending(l.status)).length;
          const publishedTotal = activeListings.filter((l) => l.status === 'Published').length;
          const draftTotal = activeListings.filter((l) => l.status === 'Draft' || l.status === 'Changes Requested').length;
          const rejectedTotal = activeListings.filter((l) => l.status === 'Rejected' || l.status === 'Suspended').length;
          const archivedTotal = data.listings.filter((l) => isArchivedOrDemo(l)).length;
          const deletedTotal = data.listings.filter((l) => isDeleted(l)).length;

          const q = listingSearch.trim().toLowerCase();
          const visibleListings = [...data.listings]
            .sort((a, b) => {
              if (listingFilter === 'deleted') {
                return (Date.parse(b.deletedAt || '') || 0) - (Date.parse(a.deletedAt || '') || 0);
              }
              const ap = isPending(a.status) ? 0 : 1;
              const bp = isPending(b.status) ? 0 : 1;
              return ap - bp;
            })
            .filter((lst) => {
              if (listingFilter === 'active' && (isDeleted(lst) || isArchivedOrDemo(lst))) return false;
              if (listingFilter === 'pending' && (isDeleted(lst) || isArchivedOrDemo(lst) || !isPending(lst.status))) return false;
              if (listingFilter === 'published' && (isDeleted(lst) || lst.isDemo || lst.status !== 'Published')) return false;
              if (listingFilter === 'draft' && (isDeleted(lst) || isArchivedOrDemo(lst) || (lst.status !== 'Draft' && lst.status !== 'Changes Requested'))) return false;
              if (listingFilter === 'rejected' && (isDeleted(lst) || isArchivedOrDemo(lst) || (lst.status !== 'Rejected' && lst.status !== 'Suspended'))) return false;
              if (listingFilter === 'archived' && !isArchivedOrDemo(lst)) return false;
              if (listingFilter === 'deleted' && !isDeleted(lst)) return false;
              if (!q) return true;
              return (
                lst.title.toLowerCase().includes(q) ||
                lst.cityName.toLowerCase().includes(q) ||
                lst.area.toLowerCase().includes(q) ||
                (lst.privateAdminData?.originalProjectName || '').toLowerCase().includes(q) ||
                (lst.privateAdminData?.originalDeveloperName || '').toLowerCase().includes(q) ||
                (lst.privateAdminData?.reraNumbers || []).join(' ').toLowerCase().includes(q)
              );
            });

          const getRemainingRecoveryDays = (lst: ListingFullDetail) => {
            const purgeMs = lst.purgeAt
              ? Date.parse(lst.purgeAt)
              : lst.deletedAt
              ? Date.parse(lst.deletedAt) + 30 * 24 * 60 * 60 * 1000
              : 0;
            if (!purgeMs || !Number.isFinite(purgeMs)) return 30;
            return Math.max(0, Math.ceil((purgeMs - Date.now()) / (24 * 60 * 60 * 1000)));
          };

          return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-semibold text-[#263B59]">Listing Approvals &amp; 30-Day Recovery</h1>
                <p className="text-xs text-[#78818C]">
                  Only genuine admin-approved Published listings appear publicly. Demo records are permanently isolated in Archived / Demo, and deleted listings stay recoverable for 30 days.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={listingSearch}
                  onChange={(e) => setListingSearch(e.target.value)}
                  placeholder="Search project, city, locality, developer, RERA..."
                  className="px-3.5 py-2 text-xs border border-[#E8EBEF] bg-white w-72"
                />
                <button
                  type="button"
                  onClick={openAddListing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#263B59] hover:bg-[#1c2d45] text-white text-xs font-medium"
                >
                  <Plus className="w-3.5 h-3.5" /> Add New Property
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {[
                { key: 'active' as const, label: `Genuine Active (${activeListings.length})` },
                { key: 'pending' as const, label: `Pending Review (${pendingTotal})` },
                { key: 'published' as const, label: `Published Live (${publishedTotal})` },
                { key: 'draft' as const, label: `Draft / Changes (${draftTotal})` },
                { key: 'rejected' as const, label: `Rejected / Suspended (${rejectedTotal})` },
                { key: 'archived' as const, label: `Archived / Demo (${archivedTotal})` },
                { key: 'deleted' as const, label: `Recently Deleted (${deletedTotal})` },
              ].map((btn) => (
                <button
                  key={btn.key}
                  type="button"
                  onClick={() => {
                    setListingFilter(btn.key);
                    setConfirmPurgeId(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium border transition-colors ${
                    listingFilter === btn.key
                      ? btn.key === 'deleted'
                        ? 'bg-red-700 text-white border-red-700'
                        : 'bg-[#263B59] text-white border-[#263B59]'
                      : 'bg-white text-[#252B33] border-[#E8EBEF] hover:bg-[#F7F8FA]'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>

            {listingFilter === 'deleted' && (
              <div className="border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                <strong>30-Day Soft-Delete Retention:</strong> Deleted properties remain hidden from all public pages and search results for 30 days before automatic permanent purge. Restoring a previously Published property returns it safely to <strong>Pending Review</strong> (never automatically Live).
              </div>
            )}

            <div className="border border-[#E8EBEF] bg-white overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F8FA] border-b border-[#E8EBEF] text-[#78818C]">
                    <th className="py-3 px-4">Brand-Neutral Title</th>
                    <th className="py-3 px-4">Private Developer / Project &amp; RERA</th>
                    <th className="py-3 px-4">{listingFilter === 'deleted' ? 'Deletion & Retention' : 'Assigned Realtor'}</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Moderation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EBEF]">
                  {visibleListings.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 px-4 text-center text-[#78818C]">
                        No property listings in this category.
                      </td>
                    </tr>
                  ) : visibleListings.map((lst) => {
                    const rowDeleted = isDeleted(lst);
                    const daysLeft = rowDeleted ? getRemainingRecoveryDays(lst) : 0;
                    return (
                    <tr key={lst.id} className={isPending(lst.status) && !lst.isDemo ? 'bg-[#C8A96B]/[0.04]' : rowDeleted ? 'bg-red-50/30' : ''}>
                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="flex items-start gap-2.5">
                          <img
                            src={lst.mainImage}
                            alt=""
                            className="w-12 h-9 object-cover border border-[#E8EBEF] shrink-0 bg-[#F7F8FA]"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-[#263B59] flex items-center gap-1.5 flex-wrap">
                              <span>{lst.title}</span>
                              {lst.isDemo && (
                                <span className="px-1.5 py-0.5 text-[10px] font-mono uppercase bg-slate-100 border border-slate-300 text-slate-600">
                                  Demo Seed
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#78818C]">
                              {lst.cityName} · {lst.area}{lst.postalCode ? ` (${lst.postalCode})` : ''} · {lst.categoryName}
                            </div>
                          </div>
                        </div>
                        {lst.privateAdminData?.brandAlertTriggered && !rowDeleted && (
                          <div className="inline-flex items-center gap-1 text-[11px] text-[#D99A37] mt-1 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5" /> Brand Alert: {lst.privateAdminData.brandAlertMatches?.join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-[11px] text-[#252B33] space-y-0.5 max-w-[260px]">
                        <div><strong>Dev:</strong> {lst.privateAdminData?.originalDeveloperName}</div>
                        <div><strong>Proj:</strong> {lst.privateAdminData?.originalProjectName}</div>
                        {lst.privateAdminData?.reraNumbers && lst.privateAdminData.reraNumbers.length > 0 && (
                          <div className="font-mono text-[10px] text-[#263B59]">
                            <strong>RERA:</strong> {lst.privateAdminData.reraNumbers.slice(0, 2).join(', ')}
                            {lst.privateAdminData.reraNumbers.length > 2 ? ` (+${lst.privateAdminData.reraNumbers.length - 2})` : ''}
                          </div>
                        )}
                        {lst.privateAdminData?.sourceUrl && (
                          <div className="truncate">
                            <a
                              href={lst.privateAdminData.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#263B59] underline"
                              title={lst.privateAdminData.sourceUrl}
                            >
                              {lst.privateAdminData.sourceType || 'Source URL'}
                            </a>
                            {lst.floorPlanImages && lst.floorPlanImages.length > 0 ? ` · ${lst.floorPlanImages.length} Plans` : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        {rowDeleted ? (
                          <div className="text-[11px] space-y-0.5">
                            <div className="font-mono text-[#252B33]">
                              Deleted: {lst.deletedAt ? lst.deletedAt.slice(0, 10) : '—'}
                            </div>
                            <div className="font-semibold text-red-700 font-mono tabular-nums">
                              {daysLeft} {daysLeft === 1 ? 'day' : 'days'} remaining
                            </div>
                            {lst.previousStatus && (
                              <div className="text-[#78818C]">Previous: {lst.previousStatus}</div>
                            )}
                          </div>
                        ) : (
                          <select
                            value={lst.privateAdminData?.assignedRealtorId || ''}
                            onChange={async (e) => {
                              await apiRequest(`/api/admin/listings/${lst.id}`, {
                                method: 'PATCH',
                                body: { assignedRealtorId: e.target.value },
                              });
                              await refreshAll('Reassigned listing realtor.');
                            }}
                            className="px-2 py-1 text-xs border border-[#E8EBEF] bg-white"
                          >
                            {data.realtors.map((r) => (
                              <option key={r.id} value={r.id}>{r.fullName}</option>
                            ))}
                          </select>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-medium">
                        <span
                          className={
                            rowDeleted
                              ? 'text-red-700 font-semibold'
                              : isPending(lst.status)
                              ? 'text-[#B45309] font-semibold'
                              : lst.status === 'Published'
                              ? 'text-[#26845B] font-semibold'
                              : 'text-[#78818C]'
                          }
                        >
                          {lst.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                        {rowDeleted ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void restoreListing(lst.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#26845B] text-white text-[11px] font-medium hover:bg-[#1e6a49]"
                            >
                              <RotateCcw className="w-3 h-3" /> Restore
                            </button>
                            {confirmPurgeId === lst.id ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void permanentDeleteListing(lst.id)}
                                  className="px-2.5 py-1 bg-red-700 text-white text-[11px] font-medium"
                                >
                                  Confirm Permanent Purge
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmPurgeId(null)}
                                  className="px-2 py-1 border border-[#E8EBEF] text-[#78818C] text-[11px]"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmPurgeId(lst.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 border border-red-200 text-red-700 text-[11px] hover:bg-red-50"
                              >
                                <Trash2 className="w-3 h-3" /> Purge Permanently
                              </button>
                            )}
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => onNavigate({ page: 'property', id: lst.id })}
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E8EBEF] text-[#263B59] text-[11px] hover:bg-[#F7F8FA]"
                              title="Preview full property detail dossier"
                            >
                              <Eye className="w-3 h-3" /> Preview
                            </button>
                            {lst.status !== 'Published' ? (
                              <button
                                type="button"
                                disabled={Boolean(lst.isDemo)}
                                title={lst.isDemo ? 'Demo seed listings cannot be published live' : 'Approve and publish live'}
                                onClick={() => void updateListingStatus(lst.id, 'Published', { clearBrandAlert: true })}
                                className="px-2.5 py-1 bg-[#26845B] text-white text-[11px] disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                Publish
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void updateListingStatus(lst.id, 'Suspended')}
                                className="px-2.5 py-1 border border-[#E8EBEF] text-[#78818C] text-[11px]"
                              >
                                Unpublish
                              </button>
                            )}
                            {lst.status !== 'Archived' && (
                              <button
                                type="button"
                                onClick={() => void updateListingStatus(lst.id, 'Archived')}
                                title="Archive listing (hidden from public)"
                                className="inline-flex items-center gap-1 px-2 py-1 border border-[#E8EBEF] text-[#78818C] text-[11px] hover:bg-[#F7F8FA]"
                              >
                                <Archive className="w-3 h-3" /> Archive
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void updateListingStatus(lst.id, 'Rejected')}
                              className="px-2.5 py-1 border border-red-200 text-red-700 text-[11px]"
                            >
                              Reject
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditListing(lst)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#263B59] text-[#263B59] text-[11px] hover:bg-[#F7F8FA]"
                              title="Edit all property details, configurations, media, MahaRERA & location"
                            >
                              <Pencil className="w-3 h-3" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setSketchListing({ id: lst.id, title: lst.title })}
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#B45309] text-[#B45309] bg-amber-50/50 text-[11px] font-medium hover:bg-amber-50"
                              title="Convert original project photos into clean 2D architectural sketches"
                            >
                              <PenTool className="w-3 h-3" /> 2D Sketch
                              {lst.sketches && lst.sketches.length > 0 ? ` (${lst.sketches.length})` : ''}
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteListing(lst.id)}
                              title="Move to Recently Deleted (30-day recovery)"
                              aria-label="Move listing to Recently Deleted"
                              className="p-1 text-[#78818C] hover:text-red-600 align-middle"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          );
        })()}

        {/* 4. STATE, CITY & SUB-LOCATION MANAGEMENT (3-LEVEL HIERARCHY) */}
        {tab === 'cities' && (() => {
          const formCitiesForState = data.cities.filter((c) => c.stateId === subStateId);
          const filterCitiesForState =
            subFilterStateId === 'all'
              ? data.cities
              : data.cities.filter((c) => c.stateId === subFilterStateId);
          const subQ = subSearch.trim().toLowerCase();
          const filteredSubLocations = (data.subLocations || [])
            .filter((sl) => {
              if (subFilterStateId !== 'all' && sl.stateId !== subFilterStateId) return false;
              if (subFilterCityId !== 'all' && sl.cityId !== subFilterCityId) return false;
              if (!subQ) return true;
              return (
                sl.name.toLowerCase().includes(subQ) ||
                sl.cityName.toLowerCase().includes(subQ) ||
                sl.stateName.toLowerCase().includes(subQ) ||
                (sl.pinCode || '').includes(subQ)
              );
            })
            .sort((a, b) => a.cityName.localeCompare(b.cityName) || a.name.localeCompare(b.name));

          return (
          <div className="space-y-8">
            <div>
              <h1 className="text-2xl font-semibold text-[#263B59]">
                Pan-India State, City &amp; Sub-location Management
              </h1>
              <p className="text-xs text-[#78818C]">
                3-level relational hierarchy (State → City → Sub-location / Locality). Only cities explicitly opened for Realtor Registration appear on the public Realtor Registration form.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await apiRequest('/api/admin/states', { method: 'POST', body: { name: newStateName, code: newStateCode } });
                    setNewStateName('');
                    setNewStateCode('');
                    await refreshAll('State added.');
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Unable to add state.');
                  }
                }}
                className="border border-[#E8EBEF] bg-white p-5 flex flex-wrap gap-2 items-end"
              >
                <div className="flex-1 min-w-[140px]">
                  <label className="block text-[11px] text-[#78818C] mb-1">Add Indian State</label>
                  <input type="text" required value={newStateName} onChange={(e) => setNewStateName(e.target.value)} placeholder="e.g. Rajasthan" className="w-full px-3 py-2 text-xs border border-[#E8EBEF]" />
                </div>
                <div className="w-20">
                  <label className="block text-[11px] text-[#78818C] mb-1">Code</label>
                  <input type="text" value={newStateCode} onChange={(e) => setNewStateCode(e.target.value)} placeholder="RJ" className="w-full px-3 py-2 text-xs border border-[#E8EBEF]" />
                </div>
                <button type="submit" className="px-4 py-2 bg-[#263B59] text-white text-xs font-medium">Add State</button>
              </form>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await apiRequest('/api/admin/cities', {
                      method: 'POST',
                      body: { name: newCityName, stateId: newCityStateId, openForRealtorRegistration: newCityOpenReg },
                    });
                    setNewCityName('');
                    await refreshAll('City added to master.');
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Unable to add city.');
                  }
                }}
                className="border border-[#E8EBEF] bg-white p-5 flex flex-wrap gap-2 items-end"
              >
                <div className="flex-1 min-w-[120px]">
                  <label className="block text-[11px] text-[#78818C] mb-1">Add City</label>
                  <input type="text" required value={newCityName} onChange={(e) => setNewCityName(e.target.value)} placeholder="e.g. Jaipur" className="w-full px-3 py-2 text-xs border border-[#E8EBEF]" />
                </div>
                <div className="w-36">
                  <label className="block text-[11px] text-[#78818C] mb-1">State</label>
                  <select value={newCityStateId} onChange={(e) => setNewCityStateId(e.target.value)} className="w-full px-2.5 py-2 text-xs bg-white border border-[#E8EBEF]">
                    {data.states.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
                <label className="flex items-center gap-1.5 text-xs pb-2">
                  <input type="checkbox" checked={newCityOpenReg} onChange={(e) => setNewCityOpenReg(e.target.checked)} className="accent-[#263B59]" />
                  Open Reg.
                </label>
                <button type="submit" className="px-4 py-2 bg-[#263B59] text-white text-xs font-medium">Add City</button>
              </form>
            </div>

            <div className="border border-[#E8EBEF] bg-[#F7F8FA] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="text-[#252B33]">
                <strong className="text-[#263B59]">India Location Master:</strong>{' '}
                <span className="font-mono tabular-nums">{data.states.length}</span> States &amp; Union Territories ·{' '}
                <span className="font-mono tabular-nums">{data.cities.length}</span> Cities ·{' '}
                <span className="font-mono tabular-nums">{(data.subLocations || []).length}</span> Localities.
                <span className="text-[#78818C] ml-1.5">Public website automatically displays only locations with at least 1 live approved listing.</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={citySearch}
                  onChange={(e) => setCitySearch(e.target.value)}
                  placeholder="Search city or state..."
                  className="px-3 py-1.5 text-xs border border-[#E8EBEF] bg-white w-48"
                />
                <select
                  value={cityFilterStateId}
                  onChange={(e) => setCityFilterStateId(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-[#E8EBEF] bg-white"
                >
                  <option value="all">All States &amp; UTs ({data.states.length})</option>
                  {data.states.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="border border-[#E8EBEF] bg-white overflow-x-auto max-h-[460px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-[#F7F8FA] border-b border-[#E8EBEF] text-[#78818C]">
                    <th className="py-3 px-4">City / State</th>
                    <th className="py-3 px-4">Sub-locations</th>
                    <th className="py-3 px-4">Realtor Registration</th>
                    <th className="py-3 px-4">Listing Submission</th>
                    <th className="py-3 px-4">SEO Meta Title</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EBEF]">
                  {data.cities
                    .filter((c) => {
                      if (cityFilterStateId !== 'all' && c.stateId !== cityFilterStateId) return false;
                      const cq = citySearch.trim().toLowerCase();
                      if (!cq) return true;
                      return (
                        c.name.toLowerCase().includes(cq) ||
                        c.stateName.toLowerCase().includes(cq)
                      );
                    })
                    .map((c) => {
                    const subCount = (data.subLocations || []).filter((sl) => sl.cityId === c.id).length;
                    return (
                    <tr key={c.id}>
                      <td className="py-3.5 px-4">
                        <span className="font-semibold text-[#263B59]">{c.name}</span>
                        <span className="text-[#78818C] ml-1.5">· {c.stateName}</span>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[11px] text-[#263B59]">
                        {subCount} {subCount === 1 ? 'locality' : 'localities'}
                      </td>
                      <td className="py-3.5 px-4">
                        <button
                          type="button"
                          onClick={() => void toggleCityFlag(c, 'openForRealtorRegistration')}
                          className={`px-3 py-1 text-[11px] font-medium border ${
                            c.openForRealtorRegistration
                              ? 'border-[#26845B] text-[#26845B] bg-[#26845B]/5'
                              : 'border-[#E8EBEF] text-[#78818C] bg-[#F7F8FA]'
                          }`}
                        >
                          {c.openForRealtorRegistration ? 'Open (Click to Close)' : 'Closed (Click to Open)'}
                        </button>
                      </td>
                      <td className="py-3.5 px-4">
                        <button
                          type="button"
                          onClick={() => void toggleCityFlag(c, 'openForListingSubmission')}
                          className={`px-3 py-1 text-[11px] font-medium border ${
                            c.openForListingSubmission
                              ? 'border-[#263B59] text-[#263B59]'
                              : 'border-[#E8EBEF] text-[#78818C]'
                          }`}
                        >
                          {c.openForListingSubmission ? 'Open' : 'Closed'}
                        </button>
                      </td>
                      <td className="py-3.5 px-4 text-[#78818C] max-w-xs truncate">{c.seoTitle}</td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* THIRD MANAGEMENT SECTION: SUB-LOCATION / LOCALITY MANAGEMENT */}
            <div className="space-y-4 pt-2 border-t border-[#E8EBEF]">
              <div>
                <h2 className="text-xl font-semibold text-[#263B59]">
                  Sub-location / Locality Management ({(data.subLocations || []).length})
                </h2>
                <p className="text-xs text-[#78818C]">
                  Manage third-level localities under each city (e.g., Maharashtra → Dombivli → Palava, Manpada). Powers cascading search filters, property forms, realtor registration, and location SEO pages.
                </p>
              </div>

              <form onSubmit={handleSaveSubLocation} className="border border-[#E8EBEF] bg-white p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#263B59]">
                    {editingSubId ? 'Edit Sub-location / Locality' : 'Add New Sub-location / Locality'}
                  </h3>
                  {editingSubId && (
                    <button
                      type="button"
                      onClick={resetSubLocationForm}
                      className="text-xs text-[#78818C] hover:text-[#263B59] underline"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                {subError && (
                  <div className="border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{subError}</div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[#252B33] mb-1">Sub-location Name *</label>
                    <input
                      type="text"
                      required
                      value={subName}
                      onChange={(e) => setSubName(e.target.value)}
                      placeholder="e.g. Manpada, Palava, Khadakpada"
                      className="w-full px-3 py-2 text-xs border border-[#E8EBEF]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#252B33] mb-1">Select State *</label>
                    <select
                      value={subStateId}
                      onChange={(e) => {
                        const nextSt = e.target.value;
                        setSubStateId(nextSt);
                        const firstCity = data.cities.find((c) => c.stateId === nextSt);
                        setSubCityId(firstCity?.id || '');
                      }}
                      className="w-full px-3 py-2 text-xs bg-white border border-[#E8EBEF]"
                    >
                      {data.states.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#252B33] mb-1">Select City *</label>
                    <select
                      value={subCityId}
                      onChange={(e) => setSubCityId(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-[#E8EBEF]"
                    >
                      {formCitiesForState.length === 0 ? (
                        <option value="">No cities in selected state</option>
                      ) : (
                        formCitiesForState.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#252B33] mb-1">PIN Code (Optional)</label>
                    <input
                      type="text"
                      maxLength={6}
                      value={subPinCode}
                      onChange={(e) => setSubPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="e.g. 421204"
                      className="w-full px-3 py-2 text-xs border border-[#E8EBEF] font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[#252B33] mb-1">SEO Meta Title (Optional)</label>
                    <input
                      type="text"
                      value={subSeoTitle}
                      onChange={(e) => setSubSeoTitle(e.target.value)}
                      placeholder="Auto-generated if left blank"
                      className="w-full px-3 py-2 text-xs border border-[#E8EBEF]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#252B33] mb-1">SEO Meta Description (Optional)</label>
                    <input
                      type="text"
                      value={subSeoDesc}
                      onChange={(e) => setSubSeoDesc(e.target.value)}
                      placeholder="Auto-generated if left blank"
                      className="w-full px-3 py-2 text-xs border border-[#E8EBEF]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-5 text-xs text-[#252B33]">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={subOpenListing}
                        onChange={(e) => setSubOpenListing(e.target.checked)}
                        className="accent-[#263B59]"
                      />
                      Open for Listing Submission
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={subActive}
                        onChange={(e) => setSubActive(e.target.checked)}
                        className="accent-[#263B59]"
                      />
                      Active (Visible Publicly)
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={subSaving}
                    className="px-4 py-2 bg-[#263B59] hover:bg-[#1c2d45] text-white text-xs font-medium disabled:opacity-50"
                  >
                    {subSaving ? 'Saving...' : editingSubId ? 'Update Sub-location' : 'Add Sub-location'}
                  </button>
                </div>
              </form>

              {/* Search & Filter Controls */}
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  value={subSearch}
                  onChange={(e) => setSubSearch(e.target.value)}
                  placeholder="Search sub-location, city, or PIN..."
                  className="px-3.5 py-2 text-xs border border-[#E8EBEF] bg-white w-64"
                />
                <select
                  value={subFilterStateId}
                  onChange={(e) => {
                    setSubFilterStateId(e.target.value);
                    setSubFilterCityId('all');
                  }}
                  className="px-3 py-2 text-xs border border-[#E8EBEF] bg-white"
                >
                  <option value="all">All States</option>
                  {data.states.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <select
                  value={subFilterCityId}
                  onChange={(e) => setSubFilterCityId(e.target.value)}
                  className="px-3 py-2 text-xs border border-[#E8EBEF] bg-white"
                >
                  <option value="all">All Cities</option>
                  {filterCitiesForState.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.stateName})</option>
                  ))}
                </select>
                <span className="text-xs text-[#78818C] ml-auto">
                  Showing {filteredSubLocations.length} of {(data.subLocations || []).length} sub-locations
                </span>
              </div>

              {/* Sub-locations Table */}
              <div className="border border-[#E8EBEF] bg-white overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F7F8FA] border-b border-[#E8EBEF] text-[#78818C]">
                      <th className="py-3 px-4">Sub-location / PIN</th>
                      <th className="py-3 px-4">State → City</th>
                      <th className="py-3 px-4">Listing Submission</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">SEO Meta Title</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8EBEF]">
                    {filteredSubLocations.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-[#78818C]">
                          No sub-locations match the current search or filter.
                        </td>
                      </tr>
                    ) : (
                      filteredSubLocations.map((sl) => (
                        <tr key={sl.id} className={!sl.active ? 'bg-[#F7F8FA]/70 opacity-75' : ''}>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-[#263B59]">{sl.name}</div>
                            <div className="text-[10px] font-mono text-[#78818C]">
                              /{sl.slug}{sl.pinCode ? ` · PIN ${sl.pinCode}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-[#252B33]">
                            {sl.stateName} → <strong>{sl.cityName}</strong>
                          </td>
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => void toggleSubLocationFlag(sl, 'openForListingSubmission')}
                              className={`px-2.5 py-1 text-[11px] font-medium border ${
                                sl.openForListingSubmission
                                  ? 'border-[#263B59] text-[#263B59]'
                                  : 'border-[#E8EBEF] text-[#78818C]'
                              }`}
                            >
                              {sl.openForListingSubmission ? 'Open' : 'Closed'}
                            </button>
                          </td>
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => void toggleSubLocationFlag(sl, 'active')}
                              className={`px-2.5 py-1 text-[11px] font-medium border ${
                                sl.active
                                  ? 'border-[#26845B] text-[#26845B] bg-[#26845B]/5'
                                  : 'border-[#E8EBEF] text-[#78818C] bg-[#F7F8FA]'
                              }`}
                            >
                              {sl.active ? 'Active' : 'Inactive'}
                            </button>
                          </td>
                          <td className="py-3 px-4 text-[#78818C] max-w-xs truncate" title={sl.seoTitle}>
                            {sl.seoTitle}
                          </td>
                          <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => startEditSubLocation(sl)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#263B59] text-[#263B59] text-[11px] hover:bg-[#F7F8FA]"
                            >
                              <Pencil className="w-3 h-3" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteSubLocation(sl)}
                              className="p-1 text-[#78818C] hover:text-red-600 align-middle"
                              aria-label={`Delete ${sl.name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          );
        })()}

        {/* 5. CATEGORIES & AMENITIES */}
        {tab === 'taxonomy' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="border border-[#E8EBEF] bg-white p-5 space-y-4">
              <h2 className="text-base font-semibold text-[#263B59]">Property Categories ({data.categories.length})</h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiRequest('/api/admin/categories', { method: 'POST', body: { name: newCatName } });
                  setNewCatName('');
                  await refreshAll('Category added.');
                }}
                className="flex gap-2"
              >
                <input type="text" required value={newCatName} onChange={(e) => setNewCatName(e.target.value)} placeholder="New category name..." className="flex-1 px-3 py-2 text-xs border border-[#E8EBEF]" />
                <button type="submit" className="px-4 py-2 bg-[#263B59] text-white text-xs">Add</button>
              </form>
              <div className="divide-y divide-[#E8EBEF] max-h-[420px] overflow-y-auto">
                {data.categories.map((cat) => (
                  <div key={cat.id} className="py-2.5 flex items-center justify-between text-xs">
                    <span className={cat.enabled ? 'text-[#252B33] font-medium' : 'text-[#78818C] line-through'}>{cat.name}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/admin/categories/${cat.id}`, { method: 'PATCH', body: { enabled: !cat.enabled } });
                        await refreshAll();
                      }}
                      className="text-[11px] text-[#263B59] underline"
                    >
                      {cat.enabled ? 'Disable' : 'Enable'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="border border-[#E8EBEF] bg-white p-5 space-y-4">
              <h2 className="text-base font-semibold text-[#263B59]">Master Amenities ({data.amenities.length})</h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiRequest('/api/admin/amenities', { method: 'POST', body: { name: newAmenityName } });
                  setNewAmenityName('');
                  await refreshAll('Amenity added.');
                }}
                className="flex gap-2"
              >
                <input type="text" required value={newAmenityName} onChange={(e) => setNewAmenityName(e.target.value)} placeholder="New amenity name..." className="flex-1 px-3 py-2 text-xs border border-[#E8EBEF]" />
                <button type="submit" className="px-4 py-2 bg-[#263B59] text-white text-xs">Add</button>
              </form>
              <div className="divide-y divide-[#E8EBEF] max-h-[420px] overflow-y-auto">
                {data.amenities.map((am) => (
                  <div key={am.id} className="py-2.5 flex items-center justify-between text-xs">
                    <span className={am.enabled ? 'text-[#252B33] font-medium' : 'text-[#78818C] line-through'}>{am.name}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/admin/amenities/${am.id}`, { method: 'PATCH', body: { enabled: !am.enabled } });
                        await refreshAll();
                      }}
                      className="text-[11px] text-[#263B59] underline"
                    >
                      {am.enabled ? 'Disable' : 'Enable'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 6. COMPLETE LEAD MANAGEMENT CRM & EMAIL LOGS */}
        {tab === 'leads' && (
          <AdminLeadCrmView
            realtors={data.realtors}
            listings={data.listings}
            cities={data.cities}
            emailLogs={data.emailLogs}
            onSyncParent={refreshAll}
          />
        )}

        {/* 7. ADVERTISEMENTS */}
        {tab === 'ads' && (
          <div className="space-y-6">
            <h1 className="text-2xl font-semibold text-[#263B59]">Advertisement Slots & AdSense Management</h1>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiRequest('/api/admin/advertisements', {
                  method: 'POST',
                  body: { title: adTitle, landingUrl: adUrl, imageUrl: adImage, position: adPosition },
                });
                setAdTitle('');
                await refreshAll('Advertisement banner added.');
              }}
              className="border border-[#E8EBEF] bg-white p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
            >
              <div>
                <label className="block text-[11px] text-[#78818C] mb-1">Ad Title *</label>
                <input type="text" required value={adTitle} onChange={(e) => setAdTitle(e.target.value)} placeholder="Partner headline" className="w-full px-3 py-2 text-xs border border-[#E8EBEF]" />
              </div>
              <div>
                <label className="block text-[11px] text-[#78818C] mb-1">Landing Page URL *</label>
                <input type="url" required value={adUrl} onChange={(e) => setAdUrl(e.target.value)} className="w-full px-3 py-2 text-xs border border-[#E8EBEF]" />
              </div>
              <div>
                <label className="block text-[11px] text-[#78818C] mb-1">Slot Position</label>
                <select value={adPosition} onChange={(e) => setAdPosition(e.target.value as AdPosition)} className="w-full px-3 py-2 text-xs bg-white border border-[#E8EBEF]">
                  <option value="Homepage Leaderboard">Homepage Leaderboard (970×250)</option>
                  <option value="Listing Page Banner">Listing Page Banner (728×90)</option>
                  <option value="Sidebar Advertisement">Sidebar Advertisement (300×250)</option>
                  <option value="In-Article Advertisement">In-Article Advertisement (336×280)</option>
                  <option value="Footer Advertisement">Footer Advertisement (970×90)</option>
                </select>
              </div>
              <button type="submit" className="px-4 py-2 bg-[#263B59] text-white text-xs font-medium">Create Ad Banner</button>
            </form>

            <div className="border border-[#E8EBEF] bg-white overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F8FA] border-b border-[#E8EBEF] text-[#78818C]">
                    <th className="py-3 px-4">Title & URL</th>
                    <th className="py-3 px-4">Position</th>
                    <th className="py-3 px-4">Impressions / Clicks</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EBEF]">
                  {data.advertisements.map((ad) => (
                    <tr key={ad.id}>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#263B59]">{ad.title}</div>
                        <div className="text-[11px] text-[#78818C] truncate max-w-xs">{ad.landingUrl}</div>
                      </td>
                      <td className="py-3 px-4">{ad.position}</td>
                      <td className="py-3 px-4 font-mono tabular-nums">{ad.impressions} imp · {ad.clicks} clicks</td>
                      <td className="py-3 px-4 text-right space-x-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/admin/advertisements/${ad.id}`, { method: 'PATCH', body: { active: !ad.active } });
                            await refreshAll();
                          }}
                          className="text-[#263B59] underline"
                        >
                          {ad.active ? 'Pause' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/admin/advertisements/${ad.id}`, { method: 'DELETE' });
                            await refreshAll('Ad deleted.');
                          }}
                          className="text-red-700 underline"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 8. BLOG / INSIGHTS */}
        {tab === 'blog' && (
          <div className="space-y-6">
            <h1 className="text-2xl font-semibold text-[#263B59]">Editorial Blog & Property Insights</h1>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiRequest('/api/admin/articles', {
                  method: 'POST',
                  body: { title: artTitle, category: artCategory, shortSummary: artSummary, contentText: artBody, status: 'Published' },
                });
                setArtTitle('');
                setArtSummary('');
                setArtBody('');
                await refreshAll('Article published.');
              }}
              className="border border-[#E8EBEF] bg-white p-5 space-y-3"
            >
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input type="text" required value={artTitle} onChange={(e) => setArtTitle(e.target.value)} placeholder="Article headline..." className="md:col-span-2 px-3 py-2 text-xs border border-[#E8EBEF]" />
                <select value={artCategory} onChange={(e) => setArtCategory(e.target.value as BlogArticle['category'])} className="px-3 py-2 text-xs bg-white border border-[#E8EBEF]">
                  {['Real Estate News', 'City Guides', 'Buying Guides', 'Investment Insights', 'Home Buying Tips', 'Property Market Updates', 'Home Interior Ideas'].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <input type="text" required value={artSummary} onChange={(e) => setArtSummary(e.target.value)} placeholder="Short editorial summary..." className="w-full px-3 py-2 text-xs border border-[#E8EBEF]" />
              <textarea rows={4} required value={artBody} onChange={(e) => setArtBody(e.target.value)} placeholder="Article body paragraphs..." className="w-full px-3 py-2 text-xs border border-[#E8EBEF]" />
              <button type="submit" className="px-5 py-2 bg-[#263B59] text-white text-xs font-medium">Publish Article</button>
            </form>

            <div className="border border-[#E8EBEF] bg-white divide-y divide-[#E8EBEF]">
              {data.articles.map((art) => (
                <div key={art.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                  <div>
                    <p className="font-semibold text-[#263B59]">{art.title}</p>
                    <p className="text-[11px] text-[#78818C]">{art.category} · {art.publicationDate} · {art.status}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiRequest(`/api/admin/articles/${art.id}`, { method: 'DELETE' });
                      await refreshAll('Article removed.');
                    }}
                    className="text-red-700 underline"
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 9. SERVICE LINKS */}
        {tab === 'services' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-semibold text-[#263B59]">Post-Login Property Service Links</h1>
              <p className="text-xs text-[#78818C]">Displayed strictly to authenticated users (Interior Design, Modular Kitchen, Furniture Solutions, etc.).</p>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiRequest('/api/admin/service-links', {
                  method: 'POST',
                  body: { title: srvTitle, description: srvDesc, url: srvUrl },
                });
                setSrvTitle('');
                setSrvDesc('');
                await refreshAll('Service link added.');
              }}
              className="border border-[#E8EBEF] bg-white p-5 grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
            >
              <input type="text" required value={srvTitle} onChange={(e) => setSrvTitle(e.target.value)} placeholder="Service title" className="px-3 py-2 text-xs border border-[#E8EBEF]" />
              <input type="text" required value={srvDesc} onChange={(e) => setSrvDesc(e.target.value)} placeholder="Short description" className="px-3 py-2 text-xs border border-[#E8EBEF]" />
              <input type="url" required value={srvUrl} onChange={(e) => setSrvUrl(e.target.value)} placeholder="https://..." className="px-3 py-2 text-xs border border-[#E8EBEF]" />
              <button type="submit" className="px-4 py-2 bg-[#263B59] text-white text-xs font-medium">Add Service Link</button>
            </form>
            <div className="border border-[#E8EBEF] bg-white divide-y divide-[#E8EBEF]">
              {data.serviceLinks.map((srv) => (
                <div key={srv.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                  <div>
                    <p className="font-semibold text-[#263B59]">{srv.title}</p>
                    <p className="text-[11px] text-[#78818C]">{srv.url} · {srv.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiRequest(`/api/admin/service-links/${srv.id}`, { method: 'PATCH', body: { enabled: !srv.enabled } });
                      await refreshAll();
                    }}
                    className="text-[#263B59] underline"
                  >
                    {srv.enabled ? 'Disable' : 'Enable'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 10. SITE & SEO SETTINGS */}
        {tab === 'site-seo' && siteForm && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiRequest('/api/admin/site-settings', { method: 'PUT', body: siteForm });
              await refreshAll('Site & SEO settings saved.');
            }}
            className="border border-[#E8EBEF] bg-white p-6 space-y-5"
          >
            <div className="flex items-center justify-between">
              <h1 className="text-xl font-semibold text-[#263B59]">Site Settings & Global SEO Controls</h1>
              <div className="flex gap-3 text-xs">
                <a href="/robots.txt" target="_blank" rel="noopener noreferrer" className="text-[#263B59] underline">View robots.txt</a>
                <a href="/sitemap.xml" target="_blank" rel="noopener noreferrer" className="text-[#263B59] underline">View sitemap.xml</a>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-medium mb-1">Website Name</label>
                <input type="text" value={siteForm.websiteName} onChange={(e) => setSiteForm({ ...siteForm, websiteName: e.target.value })} className="w-full px-3 py-2 border border-[#E8EBEF]" />
              </div>
              <div>
                <label className="block font-medium mb-1">Admin Notification Email</label>
                <input type="email" value={siteForm.adminEmail} onChange={(e) => setSiteForm({ ...siteForm, adminEmail: e.target.value })} className="w-full px-3 py-2 border border-[#E8EBEF]" />
              </div>
              <div>
                <label className="block font-medium mb-1">Global Meta Title</label>
                <input type="text" value={siteForm.globalMetaTitle} onChange={(e) => setSiteForm({ ...siteForm, globalMetaTitle: e.target.value })} className="w-full px-3 py-2 border border-[#E8EBEF]" />
              </div>
              <div>
                <label className="block font-medium mb-1">Canonical Base URL</label>
                <input type="url" value={siteForm.canonicalBaseUrl} onChange={(e) => setSiteForm({ ...siteForm, canonicalBaseUrl: e.target.value })} className="w-full px-3 py-2 border border-[#E8EBEF]" />
              </div>
              <div className="md:col-span-2">
                <label className="block font-medium mb-1">Global Meta Description</label>
                <textarea rows={2} value={siteForm.globalMetaDescription} onChange={(e) => setSiteForm({ ...siteForm, globalMetaDescription: e.target.value })} className="w-full px-3 py-2 border border-[#E8EBEF]" />
              </div>
              <div className="md:col-span-2">
                <label className="block font-medium mb-1">Robots.txt Rules</label>
                <textarea rows={4} value={siteForm.robotsTxt} onChange={(e) => setSiteForm({ ...siteForm, robotsTxt: e.target.value })} className="w-full px-3 py-2 font-mono border border-[#E8EBEF]" />
              </div>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={siteForm.adsenseEnabled} onChange={(e) => setSiteForm({ ...siteForm, adsenseEnabled: e.target.checked })} className="accent-[#263B59]" />
                Enable Reserved Google AdSense Slots (Future Ready)
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={siteForm.maintenanceMode} onChange={(e) => setSiteForm({ ...siteForm, maintenanceMode: e.target.checked })} className="accent-[#263B59]" />
                Maintenance Mode
              </label>
            </div>

            <button type="submit" className="px-6 py-2.5 bg-[#263B59] text-white text-xs font-medium">
              Save Site & SEO Configuration
            </button>
          </form>
        )}

        {/* 11. OTP GATEWAY CONFIGURATION */}
        {tab === 'otp' && otpForm && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiRequest('/api/admin/otp-settings', {
                method: 'PUT',
                body: { ...otpForm, apiKey: otpApiKeyInput },
              });
              setOtpApiKeyInput('');
              await refreshAll('OTP gateway configuration updated.');
            }}
            className="border border-[#E8EBEF] bg-white p-6 space-y-5"
          >
            <div>
              <h1 className="text-xl font-semibold text-[#263B59]">Indian SMS & WhatsApp OTP Configuration</h1>
              <p className="text-xs text-[#78818C] mt-0.5">
                All OTPs are cryptographically hashed (SHA-256 + salt) before storage. Keep &ldquo;Demo OTP&rdquo; during development; switch to SMS/WhatsApp Gateway with API credentials for production.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block font-medium mb-1">OTP Provider Mode</label>
                <select
                  value={otpForm.provider}
                  onChange={(e) => setOtpForm({ ...otpForm, provider: e.target.value as OtpSettings['provider'] })}
                  className="w-full px-3 py-2 bg-white border border-[#E8EBEF]"
                >
                  <option value="Demo OTP (Development)">Demo OTP (Development)</option>
                  <option value="SMS OTP Gateway">SMS OTP Gateway (MSG91 / DLT)</option>
                  <option value="WhatsApp OTP Gateway">WhatsApp OTP Gateway</option>
                  <option value="Future Provider Integration">Future Provider Integration</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Sender ID (DLT)</label>
                <input type="text" value={otpForm.senderId} onChange={(e) => setOtpForm({ ...otpForm, senderId: e.target.value })} className="w-full px-3 py-2 border border-[#E8EBEF]" />
              </div>
              <div>
                <label className="block font-medium mb-1">Provider API Key (Current: {otpForm.maskedApiKey})</label>
                <input type="password" value={otpApiKeyInput} onChange={(e) => setOtpApiKeyInput(e.target.value)} placeholder="Enter new API secret to encrypt" className="w-full px-3 py-2 border border-[#E8EBEF]" />
              </div>
              <div>
                <label className="block font-medium mb-1">OTP Expiry (Minutes)</label>
                <input type="number" min={1} max={15} value={otpForm.otpExpiryMinutes} onChange={(e) => setOtpForm({ ...otpForm, otpExpiryMinutes: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#E8EBEF] tabular-nums" />
              </div>
              <div>
                <label className="block font-medium mb-1">Resend Cooldown (Seconds)</label>
                <input type="number" min={15} max={180} value={otpForm.resendTimerSeconds} onChange={(e) => setOtpForm({ ...otpForm, resendTimerSeconds: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#E8EBEF] tabular-nums" />
              </div>
              <div>
                <label className="block font-medium mb-1">Max Verification Attempts</label>
                <input type="number" min={2} max={10} value={otpForm.maxAttempts} onChange={(e) => setOtpForm({ ...otpForm, maxAttempts: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#E8EBEF] tabular-nums" />
              </div>
            </div>

            <button type="submit" className="px-6 py-2.5 bg-[#263B59] text-white text-xs font-medium">
              Save OTP Configuration
            </button>
          </form>
        )}

        {/* 12. ENCRYPTED CREDENTIAL VAULT */}
        {tab === 'vault' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-semibold text-[#263B59]">Secure Credential Vault</h1>
              <p className="text-xs text-[#78818C]">
                API credentials (SMTP Email, Google Places API, SMS/WhatsApp Gateway) are encrypted at rest with AES-256-GCM. Complete secrets are never displayed after saving.
              </p>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiRequest('/api/admin/credentials', {
                  method: 'POST',
                  body: {
                    serviceName: credService,
                    provider: credProvider,
                    username: credUser,
                    secret: credSecret,
                    notes: credNotes,
                  },
                });
                setCredService('');
                setCredProvider('');
                setCredUser('');
                setCredSecret('');
                setCredNotes('');
                await refreshAll('Credential encrypted and stored.');
              }}
              className="border border-[#E8EBEF] bg-white p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3"
            >
              <input type="text" required value={credService} onChange={(e) => setCredService(e.target.value)} placeholder="Service Name (e.g. Google Places API)" className="px-3 py-2 text-xs border border-[#E8EBEF]" />
              <input type="text" value={credProvider} onChange={(e) => setCredProvider(e.target.value)} placeholder="Provider (e.g. Google Cloud / Resend)" className="px-3 py-2 text-xs border border-[#E8EBEF]" />
              <input type="text" value={credUser} onChange={(e) => setCredUser(e.target.value)} placeholder="Username / Account ID" className="px-3 py-2 text-xs border border-[#E8EBEF]" />
              <input type="password" required value={credSecret} onChange={(e) => setCredSecret(e.target.value)} placeholder="API Key or Secret Credential *" className="px-3 py-2 text-xs border border-[#E8EBEF]" />
              <input type="text" value={credNotes} onChange={(e) => setCredNotes(e.target.value)} placeholder="Notes (environment / expiry)" className="px-3 py-2 text-xs border border-[#E8EBEF]" />
              <button type="submit" className="px-4 py-2 bg-[#263B59] text-white text-xs font-medium">Encrypt & Store</button>
            </form>

            <div className="border border-[#E8EBEF] bg-white divide-y divide-[#E8EBEF] text-xs">
              {data.credentials.length === 0 ? (
                <div className="p-6 text-[#78818C]">No external API credentials stored in vault yet.</div>
              ) : (
                data.credentials.map((c) => (
                  <div key={c.id} className="p-4 flex items-center justify-between gap-4">
                    <div>
                      <p className="font-semibold text-[#263B59]">{c.serviceName} <span className="font-normal text-[#78818C]">({c.provider})</span></p>
                      <p className="font-mono text-[11px] text-[#78818C]">Secret: {c.maskedSecret} {c.username ? `· User: ${c.username}` : ''}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/admin/credentials/${c.id}`, { method: 'DELETE' });
                        await refreshAll('Credential removed.');
                      }}
                      className="text-red-700 underline"
                    >
                      Revoke
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* 13. SECURITY, PASSWORD & AUDIT LOGS */}
        {tab === 'security' && (
          <div className="space-y-6">
            <h1 className="text-2xl font-semibold text-[#263B59]">Security, Password & Audit Logs</h1>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiRequest('/api/admin/security/password', {
                  method: 'POST',
                  body: { newPassword: newAdminPassword },
                });
                setNewAdminPassword('');
                await refreshAll('Super Admin password updated.');
              }}
              className="border border-[#E8EBEF] bg-white p-5 flex flex-wrap gap-3 items-end"
            >
              <div className="flex-1 min-w-[220px]">
                <label className="block text-xs font-medium mb-1">Update Super Admin Password (min 8 chars)</label>
                <input type="password" required minLength={8} value={newAdminPassword} onChange={(e) => setNewAdminPassword(e.target.value)} placeholder="New strong password" className="w-full px-3 py-2 text-xs border border-[#E8EBEF]" />
              </div>
              <button type="submit" className="px-5 py-2 bg-[#263B59] text-white text-xs font-medium">Update Password</button>
            </form>

            <div className="border border-[#E8EBEF] bg-white p-5">
              <h2 className="text-sm font-semibold text-[#263B59] mb-3">Administrative Audit Trail</h2>
              <div className="divide-y divide-[#E8EBEF] text-xs max-h-[380px] overflow-y-auto">
                {data.auditLogs.map((log) => (
                  <div key={log.id} className="py-2.5 flex items-center justify-between gap-4">
                    <div>
                      <span className="font-semibold text-[#263B59]">{log.actorName}</span>{' '}
                      <span className="text-[#252B33]">{log.action}</span>{' '}
                      <span className="text-[#78818C]">({log.targetType} #{log.targetId})</span>
                    </div>
                    <span className="font-mono text-[11px] text-[#8295A9] shrink-0">{log.timestamp.slice(0, 19).replace('T', ' ')}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 14. CONTACT US ENQUIRIES */}
        {tab === 'contact-enquiries' && (() => {
          const allEnquiries = data.contactEnquiries || [];
          const filtered = allEnquiries.filter((enq) =>
            contactStatusFilter === 'all' ? true : enq.status === contactStatusFilter
          );
          return (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-semibold text-[#263B59]">Contact Us Enquiries</h1>
                  <p className="text-xs text-[#78818C]">
                    Private website enquiries submitted via the Contact Us page (Full Name, Indian Mobile Number, Email Address, Subject &amp; Message). Never exposed publicly.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {(['all', 'New', 'In Progress', 'Resolved'] as const).map((st) => {
                    const cnt = st === 'all' ? allEnquiries.length : allEnquiries.filter((e) => e.status === st).length;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setContactStatusFilter(st)}
                        className={`px-3 py-1.5 text-xs font-medium border ${
                          contactStatusFilter === st
                            ? 'bg-[#263B59] text-white border-[#263B59]'
                            : 'bg-white text-[#252B33] border-[#E8EBEF] hover:bg-[#F7F8FA]'
                        }`}
                      >
                        {st === 'all' ? `All (${cnt})` : `${st} (${cnt})`}
                      </button>
                    );
                  })}
                </div>
              </div>

              {filtered.length === 0 ? (
                <div className="border border-[#E8EBEF] bg-white p-10 text-center text-xs text-[#78818C]">
                  No contact enquiries found for this filter.
                </div>
              ) : (
                <div className="space-y-4">
                  {filtered.map((enq) => {
                    const noteVal =
                      contactNoteDrafts[enq.id] !== undefined ? contactNoteDrafts[enq.id] : enq.adminNotes || '';
                    return (
                      <div key={enq.id} className="border border-[#E8EBEF] bg-white p-5 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm font-semibold text-[#263B59]">{enq.fullName}</h3>
                              <span className="text-[11px] font-medium text-[#C8A96B]">· {enq.subject}</span>
                              <span
                                className={`px-2 py-0.5 text-[10px] font-medium border ${
                                  enq.status === 'New'
                                    ? 'border-[#C8A96B] text-[#9A7B3B] bg-[#C8A96B]/10'
                                    : enq.status === 'In Progress'
                                    ? 'border-[#263B59]/40 text-[#263B59] bg-[#F7F8FA]'
                                    : 'border-[#26845B]/40 text-[#26845B] bg-[#26845B]/5'
                                }`}
                              >
                                {enq.status}
                              </span>
                            </div>
                            <p className="text-xs font-mono text-[#78818C] mt-1 tabular-nums">
                              Mobile: {enq.mobile} · Email: {enq.email} · {enq.createdAt.slice(0, 19).replace('T', ' ')}
                            </p>
                          </div>
                          <select
                            value={enq.status}
                            onChange={(e) =>
                              void updateContactEnquiry(enq.id, {
                                status: e.target.value as ContactEnquiryRecord['status'],
                              })
                            }
                            className="px-2.5 py-1.5 text-xs border border-[#E8EBEF] bg-white text-[#263B59] font-medium"
                          >
                            <option value="New">New</option>
                            <option value="In Progress">In Progress</option>
                            <option value="Resolved">Resolved</option>
                          </select>
                        </div>

                        <p className="text-xs text-[#252B33] leading-relaxed bg-[#F7F8FA] border border-[#E8EBEF] p-3.5 whitespace-pre-wrap">
                          {enq.message}
                        </p>

                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                          <input
                            type="text"
                            value={noteVal}
                            onChange={(e) =>
                              setContactNoteDrafts((prev) => ({ ...prev, [enq.id]: e.target.value }))
                            }
                            placeholder="Internal admin note (follow-up summary, callback outcome)..."
                            className="flex-1 px-3 py-1.5 text-xs border border-[#E8EBEF]"
                          />
                          <button
                            type="button"
                            onClick={() => void updateContactEnquiry(enq.id, { adminNotes: noteVal })}
                            className="px-3.5 py-1.5 bg-[#263B59] text-white text-xs font-medium whitespace-nowrap hover:bg-[#1c2d45]"
                          >
                            Save Note
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}
      </main>

      {/* Unified Full Add / Edit Property Form Modal (Exact Same 8-Step Form as Add Property) */}
      {wizardMode !== 'closed' && (
        <div
          className="fixed inset-0 z-50 bg-[#252B33]/60 backdrop-blur-[2px] flex items-start justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-property-wizard-title"
        >
          <div className="bg-[#FAF8F5] border border-[#E8EBEF] w-full max-w-5xl my-4 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E8EBEF] bg-white sticky top-0 z-10">
              <div>
                <h2 id="admin-property-wizard-title" className="text-base font-semibold text-[#263B59]">
                  {wizardMode === 'edit' ? 'Edit Property Listing — Complete Form' : 'Add New Property Listing'}
                </h2>
                <p className="text-[11px] text-[#78818C]">
                  {editingListing
                    ? `Editing ${editingListing.title} (${editingListing.id}) — all existing data, images, floor plans & MahaRERA pre-loaded.`
                    : 'Create a complete brand-neutral property listing with full media, configurations, MahaRERA & location hierarchy.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setWizardMode('closed');
                  setEditingListing(null);
                }}
                aria-label="Close property form"
                className="p-1.5 text-[#78818C] hover:text-[#252B33]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5">
              <ListingSubmissionWizard
                key={editingListing?.id || 'admin-new-listing'}
                mode="admin"
                states={data.states}
                openListingCities={data.cities}
                subLocations={data.subLocations || []}
                categories={data.categories}
                amenities={data.amenities}
                realtors={data.realtors}
                initialListing={wizardMode === 'edit' ? editingListing : null}
                onSubLocationCreated={() => {
                  void loadOverview();
                  onRefreshPublic();
                }}
                onCancel={() => {
                  setWizardMode('closed');
                  setEditingListing(null);
                }}
                onSubmitted={() => {
                  setWizardMode('closed');
                  setEditingListing(null);
                  void refreshAll(
                    wizardMode === 'edit'
                      ? 'Property listing updated with all changes saved.'
                      : 'New property listing created.'
                  );
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* One-Click 2D Architectural Sketch Conversion Modal */}
      {sketchListing && (
        <SketchConversionModal
          listingId={sketchListing.id}
          listingTitle={sketchListing.title}
          onClose={() => setSketchListing(null)}
          onUpdated={() => {
            void loadOverview();
            onRefreshPublic();
          }}
        />
      )}
    </div>
  );
}
