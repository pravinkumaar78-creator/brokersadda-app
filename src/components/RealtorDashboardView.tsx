import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  User,
  Building,
  PlusCircle,
  Clock,
  CheckCircle2,
  XCircle,
  Inbox,
  Calendar,
  History,
  ExternalLink,
  Settings,
  ShieldAlert,
  Bell,
} from 'lucide-react';
import {
  AmenityItem,
  CategoryItem,
  CityItem,
  LeadRecord,
  LeadStatus,
  ListingFullDetail,
  PlatformNotificationItem,
  RealtorInventorySummary,
  RealtorProfile,
  ServiceLinkItem,
  StateItem,
  SubLocationItem,
} from '../types/domain.ts';
import { apiRequest } from '../lib/api.ts';
import { ListingSubmissionWizard } from './ListingSubmissionWizard.tsx';
import { AppRoute } from './Header.tsx';

type RealtorMenuKey =
  | 'overview'
  | 'profile'
  | 'my-listings'
  | 'add-listing'
  | 'pending'
  | 'published'
  | 'rejected'
  | 'enquiries'
  | 'site-visits'
  | 'lead-history'
  | 'services'
  | 'settings';

const LEAD_STATUSES: LeadStatus[] = [
  'New',
  'Contacted',
  'Visit Scheduled',
  'Visit Completed',
  'Interested',
  'Converted',
  'Not Interested',
  'Closed',
];

interface RealtorDashboardViewProps {
  states: StateItem[];
  openListingCities: CityItem[];
  openListingSubLocations: SubLocationItem[];
  categories: CategoryItem[];
  amenities: AmenityItem[];
  onNavigate: (next: AppRoute) => void;
}

export function RealtorDashboardView({
  states,
  openListingCities,
  openListingSubLocations,
  categories,
  amenities,
  onNavigate,
}: RealtorDashboardViewProps) {
  const [menu, setMenu] = useState<RealtorMenuKey>('overview');
  const [editingListing, setEditingListing] = useState<ListingFullDetail | null>(null);
  const [profile, setProfile] = useState<RealtorProfile | null>(null);
  const [listings, setListings] = useState<ListingFullDetail[]>([]);
  const [leads, setLeads] = useState<LeadRecord[]>([]);
  const [serviceLinks, setServiceLinks] = useState<ServiceLinkItem[]>([]);
  const [inventorySummary, setInventorySummary] = useState<RealtorInventorySummary>({
    used: 0,
    limit: 50,
    remaining: 50,
    resaleCount: 0,
    rentalCount: 0,
  });
  const [notifications, setNotifications] = useState<PlatformNotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  // Editable Profile fields
  const [editBusiness, setEditBusiness] = useState('');
  const [editWhatsapp, setEditWhatsapp] = useState('');
  const [editAreas, setEditAreas] = useState('');
  const [editIntro, setEditIntro] = useState('');

  const loadDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{
        profile: RealtorProfile;
        listings: ListingFullDetail[];
        leads: LeadRecord[];
        serviceLinks: ServiceLinkItem[];
        inventorySummary?: RealtorInventorySummary;
        notifications?: PlatformNotificationItem[];
      }>('/api/realtor/dashboard');
      setProfile(data.profile);
      setListings(data.listings);
      setLeads(data.leads);
      setServiceLinks(data.serviceLinks);
      if (data.inventorySummary) setInventorySummary(data.inventorySummary);
      setNotifications(data.notifications || []);
      setEditBusiness(data.profile.businessName);
      setEditWhatsapp(data.profile.whatsappNumber);
      setEditAreas(data.profile.operatingAreas);
      setEditIntro(data.profile.shortIntroduction);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load realtor dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

  const handleMarkNotificationRead = async (note: PlatformNotificationItem, openEdit = false) => {
    try {
      await apiRequest(`/api/notifications/${note.id}/read`, { method: 'POST' });
      setNotifications((prev) => prev.map((n) => (n.id === note.id ? { ...n, read: true } : n)));
      if (openEdit && note.listingId) {
        const target = listings.find((l) => l.id === note.listingId);
        if (target) {
          setEditingListing(target);
          setMenu('add-listing');
        }
      }
    } catch {
      // ignore non-critical error
    }
  };

  const handleLeadStatusChange = async (leadId: string, status: LeadStatus) => {
    try {
      await apiRequest(`/api/realtor/leads/${leadId}`, {
        method: 'PATCH',
        body: { status },
      });
      setLeads((prev) => prev.map((l) => (l.id === leadId ? { ...l, status } : l)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update lead status.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveFeedback(null);
    try {
      await apiRequest('/api/realtor/profile', {
        method: 'PUT',
        body: {
          businessName: editBusiness,
          whatsappNumber: editWhatsapp,
          operatingAreas: editAreas,
          shortIntroduction: editIntro,
        },
      });
      setSaveFeedback('Profile saved successfully.');
      void loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update profile.');
    }
  };

  const menuItems: { key: RealtorMenuKey; label: string; icon: React.ReactNode }[] = [
    { key: 'overview', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { key: 'profile', label: 'My Profile', icon: <User className="w-4 h-4" /> },
    { key: 'my-listings', label: 'My Listings', icon: <Building className="w-4 h-4" /> },
    { key: 'add-listing', label: 'Add New Listing', icon: <PlusCircle className="w-4 h-4" /> },
    { key: 'pending', label: 'Pending Approvals', icon: <Clock className="w-4 h-4" /> },
    { key: 'published', label: 'Published Listings', icon: <CheckCircle2 className="w-4 h-4" /> },
    { key: 'rejected', label: 'Rejected Listings', icon: <XCircle className="w-4 h-4" /> },
    { key: 'enquiries', label: 'Client Enquiries', icon: <Inbox className="w-4 h-4" /> },
    { key: 'site-visits', label: 'Site Visit Requests', icon: <Calendar className="w-4 h-4" /> },
    { key: 'lead-history', label: 'Lead History', icon: <History className="w-4 h-4" /> },
    { key: 'services', label: 'Service Links', icon: <ExternalLink className="w-4 h-4" /> },
    { key: 'settings', label: 'Account Settings', icon: <Settings className="w-4 h-4" /> },
  ];

  const filteredListings = listings.filter((l) => {
    if (menu === 'pending') {
      return (
        l.status === 'Pending Review' ||
        l.status === 'Submitted' ||
        l.status === 'Under Review' ||
        l.status === 'Changes Requested'
      );
    }
    if (menu === 'published') return l.status === 'Published' || l.status === 'Approved';
    if (menu === 'rejected') return l.status === 'Rejected' || l.status === 'Suspended';
    return true;
  });

  if (loading) {
    return (
      <div className="max-w-[1360px] mx-auto px-5 md:px-8 py-12 text-sm text-[#78818C]">
        Loading Realtor Workspace...
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="max-w-[900px] mx-auto px-5 md:px-8 py-16 text-center space-y-4">
        <p className="text-sm text-red-700">{error || 'Unable to access realtor workspace.'}</p>
        <button
          type="button"
          onClick={() => onNavigate({ page: 'home' })}
          className="px-5 py-2.5 bg-[#263B59] text-white text-xs font-medium"
        >
          Return Home
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-[1400px] mx-auto px-5 md:px-8 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Sidebar */}
      <aside className="lg:col-span-3 border border-[#E8EBEF] bg-white">
        <div className="p-5 border-b border-[#E8EBEF] bg-[#F7F8FA]">
          <p className="text-xs text-[#78818C]">Realtor Workspace</p>
          <h2 className="text-base font-semibold text-[#263B59] mt-0.5">{profile.fullName}</h2>
          <p className={`text-xs font-medium mt-1 ${profile.status === 'Approved' ? 'text-[#26845B]' : 'text-[#D99A37]'}`}>
            Account Status: {profile.status}
          </p>
        </div>
        <nav className="p-2 space-y-0.5">
          {menuItems.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setEditingListing(null);
                setMenu(item.key);
              }}
              className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium text-left transition-colors ${
                menu === item.key
                  ? 'bg-[#263B59] text-white'
                  : 'text-[#252B33] hover:bg-[#F7F8FA]'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
      </aside>

      {/* Main Content */}
      <main className="lg:col-span-9 space-y-6">
        {profile.status !== 'Approved' && (
          <div className="border border-[#D99A37]/40 bg-[#D99A37]/10 p-4 flex items-start gap-3 text-xs text-[#252B33]">
            <ShieldAlert className="w-4 h-4 text-[#D99A37] shrink-0 mt-0.5" />
            <span>
              Your account is currently <strong>{profile.status}</strong>. Only admin-approved realtors can submit new listings.
            </span>
          </div>
        )}

        {/* OVERVIEW */}
        {menu === 'overview' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-semibold text-[#263B59]">Realtor Overview</h1>
                <p className="text-xs text-[#78818C]">Operating Cities: {profile.cityNames.join(', ')}</p>
              </div>
              {profile.status === 'Approved' && (
                <button
                  type="button"
                  onClick={() => setMenu('add-listing')}
                  className="px-4 py-2.5 bg-[#263B59] text-white text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <PlusCircle className="w-4 h-4" /> Add New Listing
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { label: 'Total My Listings', val: listings.length },
                { label: 'Published Live', val: listings.filter((l) => l.status === 'Published').length },
                {
                  label: 'Pending Review',
                  val: listings.filter(
                    (l) =>
                      l.status === 'Pending Review' ||
                      l.status === 'Submitted' ||
                      l.status === 'Under Review' ||
                      l.status === 'Changes Requested'
                  ).length,
                },
                { label: 'Assigned Site Visits', val: leads.length },
              ].map((stat) => (
                <div key={stat.label} className="border border-[#E8EBEF] bg-white p-5">
                  <p className="text-xs text-[#78818C]">{stat.label}</p>
                  <p className="text-2xl font-semibold text-[#263B59] font-mono tabular-nums mt-1">{stat.val}</p>
                </div>
              ))}
            </div>

            {/* Combined 50-Listing Resale & Rental Inventory Limit Tracker */}
            <div className="border border-[#E8EBEF] bg-white p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-[#263B59]">
                    Resale &amp; Rental Combined Inventory Quota
                  </p>
                  <p className="text-[11px] text-[#78818C]">
                    Pending Review, Approved, Live, and Corrections-Required Resale/Rental listings count toward your 50-listing limit. Archived and Deleted properties do not count.
                  </p>
                </div>
                <div className="text-right tabular-nums">
                  <p className="text-lg font-semibold text-[#263B59] font-mono">
                    {inventorySummary.used} / {inventorySummary.limit}
                  </p>
                  <p className="text-[11px] text-[#78818C]">
                    Resale: {inventorySummary.resaleCount} · Rental: {inventorySummary.rentalCount} · Remaining:{' '}
                    {inventorySummary.remaining}
                  </p>
                </div>
              </div>
              <progress
                value={inventorySummary.used}
                max={Math.max(1, inventorySummary.limit)}
                className="w-full h-2 accent-[#263B59]"
              />
            </div>

            {/* Admin Approval Notifications */}
            {notifications.length > 0 && (
              <div className="border border-[#E8EBEF] bg-white p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#263B59] flex items-center gap-2">
                    <Bell className="w-4 h-4 text-[#C8A96B]" />
                    Admin Approval Updates ({notifications.filter((n) => !n.read).length} Unread)
                  </h2>
                </div>
                <div className="divide-y divide-[#E8EBEF]">
                  {notifications.slice(0, 6).map((note) => (
                    <div
                      key={note.id}
                      className={`py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                        note.read ? 'opacity-70' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#263B59]">{note.title}</p>
                        <p className="text-[#55606E]">{note.message}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {note.listingId && (
                          <button
                            type="button"
                            onClick={() => void handleMarkNotificationRead(note, true)}
                            className="px-2.5 py-1 bg-[#263B59] text-white text-[11px] font-medium"
                          >
                            Edit &amp; Resubmit
                          </button>
                        )}
                        {!note.read && (
                          <button
                            type="button"
                            onClick={() => void handleMarkNotificationRead(note, false)}
                            className="px-2 py-1 border border-[#E8EBEF] text-[11px] text-[#55606E]"
                          >
                            Mark Read
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="border border-[#E8EBEF] bg-white p-6">
              <h2 className="text-base font-semibold text-[#263B59] mb-4">Recent Assigned Site Visit Leads</h2>
              {leads.length === 0 ? (
                <p className="text-xs text-[#78818C]">No verified site visit enquiries assigned to your listings yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#E8EBEF] text-[#78818C]">
                        <th className="py-2.5 pr-4">Client</th>
                        <th className="py-2.5 pr-4">Verified Mobile</th>
                        <th className="py-2.5 pr-4">Property</th>
                        <th className="py-2.5 pr-4">Visit Date</th>
                        <th className="py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8EBEF]">
                      {leads.slice(0, 5).map((lead) => (
                        <tr key={lead.id}>
                          <td className="py-3 pr-4 font-medium text-[#263B59]">{lead.clientName}</td>
                          <td className="py-3 pr-4 font-mono tabular-nums">+91 {lead.verifiedMobile}</td>
                          <td className="py-3 pr-4 max-w-[220px] truncate">{lead.listingTitle}</td>
                          <td className="py-3 pr-4 font-mono tabular-nums">{lead.preferredVisitDate}</td>
                          <td className="py-3 font-medium text-[#26845B]">{lead.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* LISTINGS VIEWS */}
        {(menu === 'my-listings' || menu === 'pending' || menu === 'published' || menu === 'rejected') && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h1 className="text-2xl font-semibold text-[#263B59]">
                {menu === 'my-listings' && 'My Property Listings'}
                {menu === 'pending' && 'Pending Approval Listings'}
                {menu === 'published' && 'Published Listings'}
                {menu === 'rejected' && 'Rejected / Suspended Listings'}
              </h1>
              {profile.status === 'Approved' && (
                <button
                  type="button"
                  onClick={() => setMenu('add-listing')}
                  className="px-4 py-2 bg-[#263B59] text-white text-xs font-medium"
                >
                  + Submit New Listing
                </button>
              )}
            </div>

            {filteredListings.length === 0 ? (
              <div className="border border-[#E8EBEF] bg-[#F7F8FA] p-10 text-center text-xs text-[#78818C]">
                No listings in this category.
              </div>
            ) : (
              <div className="border border-[#E8EBEF] bg-white overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F7F8FA] border-b border-[#E8EBEF] text-[#78818C]">
                      <th className="py-3 px-4">Listing Title</th>
                      <th className="py-3 px-4">City / Category</th>
                      <th className="py-3 px-4">Top 5 Starred</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8EBEF]">
                    {filteredListings.map((lst) => (
                      <tr key={lst.id} className="hover:bg-[#F7F8FA]/60">
                        <td className="py-3.5 px-4 max-w-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-[#263B59]">{lst.title}</span>
                            {lst.listingType && lst.listingType !== 'Primary' && (
                              <span className="px-1.5 py-0.5 text-[10px] font-medium border border-[#C8A96B]/40 bg-[#FDFBF6] text-[#7A5E26]">
                                {lst.listingType}
                              </span>
                            )}
                          </div>
                          {lst.status === 'Rejected' && lst.lastRejectionReason && (
                            <p className="text-[11px] text-red-700 mt-1">
                              Rejection Reason: {lst.lastRejectionReason}
                            </p>
                          )}
                          {lst.status === 'Changes Requested' && lst.lastCorrectionNote && (
                            <p className="text-[11px] text-amber-800 mt-1">
                              Admin Note: {lst.lastCorrectionNote}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-[#78818C]">
                          {lst.subLocationName ? `${lst.subLocationName}, ` : ''}{lst.cityName} · {lst.categoryName}
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums">{lst.featuredAmenities.length}/5</td>
                        <td className="py-3.5 px-4 font-medium">{lst.status}</td>
                        <td className="py-3.5 px-4 text-right space-x-3 whitespace-nowrap">
                          {profile.status === 'Approved' && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingListing(lst);
                                setMenu('add-listing');
                              }}
                              className="text-[#263B59] font-medium hover:text-[#C8A96B]"
                            >
                              {lst.status === 'Rejected' || lst.status === 'Changes Requested'
                                ? 'Edit & Resubmit'
                                : 'Edit'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onNavigate({ page: 'property', id: lst.id })}
                            className="text-[#263B59] underline"
                          >
                            Preview Dossier
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ADD / EDIT LISTING */}
        {menu === 'add-listing' && (
          <div>
            <h1 className="text-2xl font-semibold text-[#263B59] mb-4">
              {editingListing ? 'Edit Property Listing' : 'Submit New Brand-Neutral Listing'}
            </h1>
            {profile.status !== 'Approved' ? (
              <div className="border border-[#D99A37]/40 bg-[#F7F8FA] p-8 text-xs text-[#252B33]">
                Your realtor account must be Approved by an administrator before submitting or editing property listings.
              </div>
            ) : (
              <ListingSubmissionWizard
                key={editingListing?.id || 'new-listing'}
                mode="realtor"
                states={states}
                openListingCities={openListingCities}
                subLocations={openListingSubLocations}
                categories={categories}
                amenities={amenities}
                initialListing={editingListing}
                onCancel={
                  editingListing
                    ? () => {
                        setEditingListing(null);
                        setMenu('my-listings');
                      }
                    : undefined
                }
                onSubmitted={() => {
                  setEditingListing(null);
                  void loadDashboard();
                  setMenu('my-listings');
                }}
              />
            )}
          </div>
        )}

        {/* LEADS / ENQUIRIES / SITE VISITS */}
        {(menu === 'enquiries' || menu === 'site-visits' || menu === 'lead-history') && (
          <div className="space-y-4">
            <div>
              <h1 className="text-2xl font-semibold text-[#263B59]">
                {menu === 'site-visits' ? 'Site Visit Requests' : menu === 'lead-history' ? 'Lead History' : 'Client Enquiries'}
              </h1>
              <p className="text-xs text-[#78818C]">
                Lead privacy enforced: Only verified leads assigned to your listings appear here.
              </p>
            </div>

            {leads.length === 0 ? (
              <div className="border border-[#E8EBEF] bg-[#F7F8FA] p-10 text-center text-xs text-[#78818C]">
                No assigned client leads yet.
              </div>
            ) : (
              <div className="border border-[#E8EBEF] bg-white overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F7F8FA] border-b border-[#E8EBEF] text-[#78818C]">
                      <th className="py-3 px-4">Lead Name</th>
                      <th className="py-3 px-4">Verified Mobile / Email</th>
                      <th className="py-3 px-4">Property</th>
                      <th className="py-3 px-4">Visit Date</th>
                      <th className="py-3 px-4">Remark</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8EBEF]">
                    {leads.map((lead) => (
                      <tr key={lead.id}>
                        <td className="py-3.5 px-4 font-medium text-[#263B59]">{lead.clientName}</td>
                        <td className="py-3.5 px-4">
                          <div className="font-mono tabular-nums">+91 {lead.verifiedMobile}</div>
                          {lead.email && <div className="text-[11px] text-[#78818C]">{lead.email}</div>}
                        </td>
                        <td className="py-3.5 px-4 max-w-[200px]">{lead.listingTitle}</td>
                        <td className="py-3.5 px-4 font-mono tabular-nums">{lead.preferredVisitDate}</td>
                        <td className="py-3.5 px-4 text-[#78818C] max-w-[180px]">{lead.remark || '—'}</td>
                        <td className="py-3.5 px-4">
                          <select
                            value={lead.status}
                            onChange={(e) => void handleLeadStatusChange(lead.id, e.target.value as LeadStatus)}
                            className="px-2 py-1 text-xs border border-[#E8EBEF] bg-white text-[#263B59]"
                          >
                            {LEAD_STATUSES.map((st) => (
                              <option key={st} value={st}>{st}</option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* PROFILE & SETTINGS */}
        {(menu === 'profile' || menu === 'settings') && (
          <form onSubmit={handleSaveProfile} className="border border-[#E8EBEF] bg-white p-6 md:p-8 space-y-5">
            <h1 className="text-xl font-semibold text-[#263B59]">
              {menu === 'profile' ? 'My Realtor Profile (Private Details)' : 'Account Settings'}
            </h1>
            {saveFeedback && (
              <div className="border border-[#26845B]/30 bg-[#26845B]/5 px-4 py-2.5 text-xs text-[#26845B]">
                {saveFeedback}
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">Business Name (Private)</label>
                <input
                  type="text"
                  value={editBusiness}
                  onChange={(e) => setEditBusiness(e.target.value)}
                  className="w-full px-3.5 py-2 border border-[#E8EBEF]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">Private WhatsApp Number (+91)</label>
                <input
                  type="tel"
                  maxLength={10}
                  value={editWhatsapp}
                  onChange={(e) => setEditWhatsapp(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  className="w-full px-3.5 py-2 border border-[#E8EBEF] font-mono tabular-nums"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#252B33] mb-1">Operating Areas</label>
                <input
                  type="text"
                  value={editAreas}
                  onChange={(e) => setEditAreas(e.target.value)}
                  className="w-full px-3.5 py-2 border border-[#E8EBEF]"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#252B33] mb-1">Professional Introduction</label>
                <textarea
                  rows={3}
                  value={editIntro}
                  onChange={(e) => setEditIntro(e.target.value)}
                  className="w-full px-3.5 py-2 border border-[#E8EBEF]"
                />
              </div>
            </div>
            <button type="submit" className="px-6 py-2.5 bg-[#263B59] text-white text-xs font-medium">
              Save Profile Changes
            </button>
          </form>
        )}

        {/* SERVICE LINKS */}
        {menu === 'services' && (
          <div className="space-y-4">
            <h1 className="text-2xl font-semibold text-[#263B59]">Partner Services for Your Clients</h1>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {serviceLinks.map((srv) => (
                <a
                  key={srv.id}
                  href={srv.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="border border-[#E8EBEF] bg-white p-6 hover:border-[#263B59] transition-colors block"
                >
                  <h3 className="text-base font-semibold text-[#263B59] mb-2">{srv.title}</h3>
                  <p className="text-xs text-[#78818C] mb-4">{srv.description}</p>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[#263B59]">
                    Open Service <ExternalLink className="w-3.5 h-3.5" />
                  </span>
                </a>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
