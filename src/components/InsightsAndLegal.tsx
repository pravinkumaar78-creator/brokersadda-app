import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, ShieldCheck } from 'lucide-react';
import { AdvertisementItem, BlogArticle, ServiceLinkItem, SessionUser } from '../types/domain.ts';
import { AdSlot, BrandWordmark, ResilientImage } from './BrandChrome.tsx';
import { AppRoute } from './Header.tsx';
import { apiRequest } from '../lib/api.ts';

export function InsightsView({
  articles,
  selectedSlug,
  advertisements,
  adsenseEnabled,
  onNavigate,
}: {
  articles: BlogArticle[];
  selectedSlug?: string;
  advertisements: AdvertisementItem[];
  adsenseEnabled: boolean;
  onNavigate: (next: AppRoute) => void;
}) {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const activeArticle = selectedSlug ? articles.find((a) => a.slug === selectedSlug) : null;

  const blogCategories = [
    'All',
    'Real Estate News',
    'City Guides',
    'Buying Guides',
    'Investment Insights',
    'Home Buying Tips',
    'Property Market Updates',
    'Home Interior Ideas',
  ];

  if (activeArticle) {
    return (
      <article className="max-w-[900px] mx-auto px-5 md:px-8 py-12 md:py-16">
        <button
          type="button"
          onClick={() => onNavigate({ page: 'insights' })}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#78818C] hover:text-[#263B59] mb-8"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Property Insights
        </button>

        <header className="mb-8 border-b border-[#E8EBEF] pb-8">
          <div className="flex items-center gap-2 text-xs text-[#78818C] mb-3">
            <span className="text-[#C8A96B] font-medium">{activeArticle.category}</span>
            <span aria-hidden="true">·</span>
            <span>{activeArticle.publicationDate}</span>
            <span aria-hidden="true">·</span>
            <span>{activeArticle.author}</span>
          </div>
          <h1 className="text-3xl md:text-4xl font-semibold text-[#263B59] leading-tight mb-4">
            {activeArticle.title}
          </h1>
          <p className="text-base text-[#78818C] leading-relaxed">{activeArticle.shortSummary}</p>
        </header>

        <div className="aspect-[16/9] overflow-hidden border border-[#E8EBEF] mb-10">
          <ResilientImage
            src={activeArticle.featuredImage}
            alt={activeArticle.title}
            className="w-full h-full object-cover"
          />
        </div>

        <div className="max-w-2xl mx-auto space-y-6 text-[16px] text-[#252B33] leading-[1.85]">
          {activeArticle.content.map((para, idx) => (
            <React.Fragment key={idx}>
              <p className={idx === 0 ? 'editorial-dropcap' : ''}>{para}</p>
              {idx === 0 && (
                <div className="py-4">
                  <AdSlot position="In-Article Advertisement" advertisements={advertisements} adsenseEnabled={adsenseEnabled} />
                </div>
              )}
            </React.Fragment>
          ))}
        </div>
      </article>
    );
  }

  const filtered =
    selectedCategory === 'All'
      ? articles
      : articles.filter((a) => a.category === selectedCategory);

  return (
    <section className="max-w-[1280px] mx-auto px-5 md:px-8 py-14 md:py-16">
      <div className="max-w-2xl mb-10">
        <p className="text-xs font-medium tracking-widest uppercase text-[#C8A96B] mb-2">
          Editorial Magazine
        </p>
        <h1 className="text-3xl md:text-4xl font-semibold text-[#263B59] mb-3">
          Property Insights & City Guides
        </h1>
        <p className="text-sm md:text-base text-[#78818C] leading-relaxed">
          Independent buying guides, Indian market perspectives, and architectural interior notes authored for thoughtful property decisions.
        </p>
      </div>

      {/* Category Filter Buttons */}
      <div className="flex flex-wrap gap-1.5 mb-10 border-b border-[#E8EBEF] pb-4">
        {blogCategories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className={`px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              selectedCategory === cat
                ? 'bg-[#263B59] text-white'
                : 'bg-[#F7F8FA] text-[#78818C] hover:text-[#263B59]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="border border-[#E8EBEF] bg-[#F7F8FA] p-12 text-center text-sm text-[#78818C]">
          No published articles in {selectedCategory} yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {filtered.map((art) => (
            <article
              key={art.id}
              onClick={() => onNavigate({ page: 'insights', articleSlug: art.slug })}
              className="group cursor-pointer border border-[#E8EBEF] bg-white hover:border-[#263B59]/40 transition-colors flex flex-col justify-between"
            >
              <div>
                <div className="aspect-[4/3] overflow-hidden bg-[#F7F8FA]">
                  <ResilientImage src={art.featuredImage} alt={art.title} className="w-full h-full object-cover" />
                </div>
                <div className="p-6">
                  <div className="flex items-center gap-2 text-xs text-[#78818C] mb-2">
                    <span className="text-[#C8A96B] font-medium">{art.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{art.publicationDate}</span>
                  </div>
                  <h2 className="text-lg font-semibold text-[#263B59] mb-2 leading-snug">{art.title}</h2>
                  <p className="text-xs text-[#78818C] leading-relaxed">{art.shortSummary}</p>
                </div>
              </div>
              <div className="px-6 py-3.5 border-t border-[#E8EBEF] text-xs font-medium text-[#263B59]">
                Read Editorial &rarr;
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export function AboutAndLegalView({
  page,
  legalDoc,
  onNavigate,
}: {
  page: 'about' | 'legal';
  legalDoc?: 'privacy' | 'terms' | 'disclaimer' | 'cookies' | 'grievance' | 'faqs' | 'guidelines' | 'contact';
  onNavigate: (next: AppRoute) => void;
}) {
  const [reqType, setReqType] = useState<'Access' | 'Deletion'>('Access');
  const [reqName, setReqName] = useState('');
  const [reqContact, setReqContact] = useState('');
  const [reqDetails, setReqDetails] = useState('');
  const [reqDone, setReqDone] = useState<string | null>(null);
  const [reqErr, setReqErr] = useState<string | null>(null);

  const submitPrivacyRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setReqErr(null);
    try {
      const res = await apiRequest<{ message: string }>('/api/privacy/request', {
        method: 'POST',
        body: { type: reqType, name: reqName, mobileOrEmail: reqContact, details: reqDetails },
      });
      setReqDone(res.message);
      setReqName('');
      setReqContact('');
      setReqDetails('');
    } catch (err) {
      setReqErr(err instanceof Error ? err.message : 'Unable to log request.');
    }
  };

  if (page === 'about') {
    return (
      <section className="max-w-[960px] mx-auto px-5 md:px-8 py-14 md:py-20 space-y-12">
        <header className="border-b border-[#E8EBEF] pb-8">
          <p className="text-xs font-medium tracking-widest uppercase text-[#C8A96B] mb-2">About BrokersAdda.in</p>
          <h1 className="text-3xl md:text-4xl font-semibold text-[#263B59] mb-4">
            A Realtor-First Editorial Platform Built for Trust Across India
          </h1>
          <p className="text-base text-[#78818C] leading-relaxed">
            BrokersAdda.in reimagines real estate discovery across India by removing portal clutter, developer brand noise, and lead reselling—so discerning buyers discover curated properties and connect directly with verified realtors.
          </p>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="border border-[#E8EBEF] p-6 bg-[#F7F8FA]">
            <h2 className="text-base font-semibold text-[#263B59] mb-2">Brand-Neutral Listings</h2>
            <p className="text-xs text-[#78818C] leading-relaxed">
              Every public property listing hides developer branding and project brand titles, safeguarding realtor marketing investment and buyer impartiality.
            </p>
          </div>
          <div className="border border-[#E8EBEF] p-6 bg-[#F7F8FA]">
            <h2 className="text-base font-semibold text-[#263B59] mb-2">Authenticated Discovery</h2>
            <p className="text-xs text-[#78818C] leading-relaxed">
              Full property dossiers—configurations, carpet areas, top five amenities, and videos—are unlocked server-side only for signed-in BrokersAdda.in members.
            </p>
          </div>
          <div className="border border-[#E8EBEF] p-6 bg-[#F7F8FA]">
            <h2 className="text-base font-semibold text-[#263B59] mb-2">City-Governed Network</h2>
            <p className="text-xs text-[#78818C] leading-relaxed">
              Realtor onboarding is reviewed manually by our admin team across explicitly opened Indian cities, maintaining strict RERA and ethical accountability.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onNavigate({ page: 'explore' })}
            className="px-6 py-3 bg-[#263B59] text-white text-sm font-medium"
          >
            Explore Properties
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'realtor-register' })}
            className="px-6 py-3 border border-[#E8EBEF] text-[#263B59] text-sm font-medium"
          >
            Apply as a Realtor
          </button>
        </div>
      </section>
    );
  }

  const titles: Record<string, string> = {
    privacy: 'Privacy Policy & Data Rights (India DPDP Compliance)',
    terms: 'Terms and Conditions',
    disclaimer: 'Real Estate & RERA Disclaimer',
    cookies: 'Cookie & Session Policy',
    grievance: 'Grievance Redressal & Data Requests',
    faqs: 'Frequently Asked Questions',
    guidelines: 'Realtor Brand-Neutral Listing Guidelines',
    contact: 'Contact Platform Desk',
  };

  const [contactName, setContactName] = useState('');
  const [contactMobile, setContactMobile] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactSubject, setContactSubject] = useState('Property Enquiry');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSubmitting, setContactSubmitting] = useState(false);
  const [contactDone, setContactDone] = useState<string | null>(null);
  const [contactErr, setContactErr] = useState<string | null>(null);

  const submitContactForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactErr(null);
    const cleanedMobile = contactMobile.replace(/\D/g, '');
    const tenDigit = cleanedMobile.length === 12 && cleanedMobile.startsWith('91')
      ? cleanedMobile.slice(2)
      : cleanedMobile;
    if (contactName.trim().length < 2) {
      setContactErr('Please enter your full name.');
      return;
    }
    if (!/^[6-9]\d{9}$/.test(tenDigit)) {
      setContactErr('Please enter a valid 10-digit Indian mobile number starting with 6-9.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim())) {
      setContactErr('Please enter a valid email address.');
      return;
    }
    if (contactMessage.trim().length < 10) {
      setContactErr('Please enter a brief message (at least 10 characters).');
      return;
    }

    setContactSubmitting(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: string; referenceId: string }>('/api/contact', {
        method: 'POST',
        body: {
          fullName: contactName.trim(),
          mobile: tenDigit,
          email: contactEmail.trim(),
          subject: contactSubject,
          message: contactMessage.trim(),
        },
      });
      setContactDone(res.message);
      setContactName('');
      setContactMobile('');
      setContactEmail('');
      setContactSubject('Property Enquiry');
      setContactMessage('');
    } catch (err) {
      setContactErr(err instanceof Error ? err.message : 'Unable to submit your enquiry. Please try again.');
    } finally {
      setContactSubmitting(false);
    }
  };

  const docKey = legalDoc || 'privacy';

  return (
    <section className="max-w-[880px] mx-auto px-5 md:px-8 py-14 md:py-16 space-y-8">
      <header className="border-b border-[#E8EBEF] pb-6">
        <p className="text-xs font-medium tracking-widest uppercase text-[#C8A96B] mb-2">
          {docKey === 'contact' ? 'BrokersAdda.in Desk' : 'Compliance & Governance'}
        </p>
        <h1 className="text-3xl font-semibold text-[#263B59]">{titles[docKey]}</h1>
      </header>

      <div className="space-y-5 text-sm text-[#252B33] leading-[1.8] max-w-2xl">
        {docKey === 'privacy' && (
          <>
            <p>
              BrokersAdda.in collects only minimal personal details required to authenticate your account securely and connect you with the allotted realtor when you explicitly submit a site visit request.
            </p>
            <p>
              We never display client or realtor mobile numbers publicly on any page. Account passwords are stored strictly as salted cryptographic hashes (scrypt), and login endpoints enforce server-side rate limits. Your data is never resold to competing brokers.
            </p>
            <p>
              Under applicable Indian digital personal data protection regulations, you may request access to or deletion of your personal records using the verified workflow below.
            </p>
          </>
        )}
        {docKey === 'terms' && (
          <>
            <p>
              By accessing BrokersAdda.in, visitors agree to respect the brand-neutral listing model and refrain from automated scraping, unauthorized redistribution, or misuse of verified property dossiers.
            </p>
            <p>
              Realtors must hold valid local authorization (including applicable State RERA registration where mandated by law) and submit truthful, non-misleading carpet areas, pricing ranges, and possession timelines.
            </p>
          </>
        )}
        {docKey === 'disclaimer' && (
          <>
            <p>
              BrokersAdda.in is an independent property discovery and realtor networking platform. We do not claim RERA approval for any property unless independently verified during an in-person realtor consultation and official State RERA portal verification.
            </p>
            <p>
              All indicative prices, carpet areas, loan eligibility percentages, and possession dates are provided by approved realtors for preliminary evaluation and must be verified against sanctioned documents prior to any transaction.
            </p>
          </>
        )}
        {docKey === 'cookies' && (
          <p>
            BrokersAdda.in uses strictly essential session controls to keep your verified account authenticated in memory and preserve your display preferences. No third-party tracking beacons are enabled without consent.
          </p>
        )}
        {docKey === 'guidelines' && (
          <>
            <p>
              1. Never mention original developer names, corporate group names, or branded project titles in public listing titles, descriptions, amenities, or video metadata.
            </p>
            <p>
              2. Store confidential developer and project references exclusively in private internal admin fields for verification.
            </p>
            <p>
              3. Star-mark exactly five standout amenities and ensure all nearby location advantages remain generic without third-party business names or map links.
            </p>
          </>
        )}
        {docKey === 'faqs' && (
          <div className="space-y-4">
            <div>
              <h2 className="font-semibold text-[#263B59]">Why are prices and descriptions hidden before login?</h2>
              <p className="text-[#78818C]">To maintain high-intent verified discovery and protect approved realtors from anonymous scraping.</p>
            </div>
            <div>
              <h2 className="font-semibold text-[#263B59]">Why are developer names not listed publicly?</h2>
              <p className="text-[#78818C]">BrokersAdda.in operates a brand-neutral editorial catalog so buyers evaluate layout merit and connect through their dedicated local realtor.</p>
            </div>
            <div>
              <h2 className="font-semibold text-[#263B59]">How do realtors join?</h2>
              <p className="text-[#78818C]">Realtors operating in admin-opened Indian cities can submit a registration profile for manual approval.</p>
            </div>
          </div>
        )}
        {docKey === 'grievance' && (
          <p>
            To protect privacy across the platform, BrokersAdda.in does not publish public mobile numbers. Use the structured Grievance & Data Protection form below—every submission is logged directly for our Compliance & Admin Team.
          </p>
        )}
        {docKey === 'contact' && (
          <p>
            Reach out to the BrokersAdda.in Platform Desk for property discovery assistance, realtor partnerships, or listing support. Your contact details remain strictly private and are reviewed only by our authorized Admin Team.
          </p>
        )}
      </div>

      {docKey === 'contact' ? (
        <div className="border border-[#E8EBEF] bg-[#F7F8FA] p-6 md:p-8 max-w-2xl">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#263B59] mb-2">
            <ShieldCheck className="w-4 h-4 text-[#C8A96B]" />
            Contact Us — BrokersAdda.in Desk
          </div>
          <p className="text-xs text-[#78818C] mb-5">
            All fields marked with * are required. Our team responds to verified enquiries on priority.
          </p>

          {contactDone ? (
            <div className="border border-[#26845B]/30 bg-white p-4 text-xs text-[#26845B] space-y-3">
              <div className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" /> {contactDone}
              </div>
              <button
                type="button"
                onClick={() => setContactDone(null)}
                className="text-[#263B59] underline text-xs font-medium"
              >
                Send another enquiry
              </button>
            </div>
          ) : (
            <form onSubmit={submitContactForm} className="space-y-4">
              {contactErr && (
                <div className="border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  {contactErr}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="contact-fullname" className="block text-xs font-medium text-[#252B33] mb-1">
                    Full Name *
                  </label>
                  <input
                    id="contact-fullname"
                    type="text"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="e.g. Rajesh Sharma"
                    className="w-full px-3 py-2.5 text-sm bg-white border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                  />
                </div>
                <div>
                  <label htmlFor="contact-mobile" className="block text-xs font-medium text-[#252B33] mb-1">
                    Mobile Number (+91) *
                  </label>
                  <div className="flex">
                    <span className="inline-flex items-center px-3 text-xs font-medium bg-[#EFECE6] border border-r-0 border-[#E8EBEF] text-[#263B59]">
                      +91
                    </span>
                    <input
                      id="contact-mobile"
                      type="tel"
                      required
                      inputMode="numeric"
                      maxLength={10}
                      value={contactMobile}
                      onChange={(e) => setContactMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="10-digit mobile number"
                      className="w-full px-3 py-2.5 text-sm bg-white border border-[#E8EBEF] font-mono tabular-nums focus:outline-none focus:border-[#263B59]"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="contact-email" className="block text-xs font-medium text-[#252B33] mb-1">
                    Email Address *
                  </label>
                  <input
                    id="contact-email"
                    type="email"
                    required
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full px-3 py-2.5 text-sm bg-white border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                  />
                </div>
                <div>
                  <label htmlFor="contact-subject" className="block text-xs font-medium text-[#252B33] mb-1">
                    Subject / Enquiry Type *
                  </label>
                  <select
                    id="contact-subject"
                    required
                    value={contactSubject}
                    onChange={(e) => setContactSubject(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm bg-white border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                  >
                    <option value="Property Enquiry">Property Enquiry</option>
                    <option value="Site Visit & Realtor Assistance">Site Visit &amp; Realtor Assistance</option>
                    <option value="Realtor Partnership / Onboarding">Realtor Partnership / Onboarding</option>
                    <option value="Listing Support / Verification">Listing Support / Verification</option>
                    <option value="Feedback / Grievance">Feedback / Grievance</option>
                    <option value="General Enquiry">General Enquiry</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="contact-message" className="block text-xs font-medium text-[#252B33] mb-1">
                  Message *
                </label>
                <textarea
                  id="contact-message"
                  rows={4}
                  required
                  value={contactMessage}
                  onChange={(e) => setContactMessage(e.target.value)}
                  placeholder="Share your preferred city, locality, budget, or query details..."
                  className="w-full px-3 py-2.5 text-sm bg-white border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                />
              </div>

              <button
                type="submit"
                disabled={contactSubmitting}
                className="px-6 py-2.5 bg-[#263B59] text-white text-xs font-medium hover:bg-[#1c2d45] disabled:opacity-50"
              >
                {contactSubmitting ? 'Submitting...' : 'Submit Enquiry'}
              </button>
            </form>
          )}
        </div>
      ) : (
        /* Data Access / Deletion / Grievance Request Workflow */
        <div className="border border-[#E8EBEF] bg-[#F7F8FA] p-6 md:p-8 max-w-2xl">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#263B59] mb-2">
            <ShieldCheck className="w-4 h-4 text-[#C8A96B]" />
            Personal Data Access, Deletion &amp; Grievance Desk
          </div>
          <p className="text-xs text-[#78818C] mb-5">
            Submit a verified request to access your stored records, erase your account data, or raise a platform compliance query.
          </p>

          {reqDone ? (
            <div className="border border-[#26845B]/30 bg-white p-4 text-xs text-[#26845B] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" /> {reqDone}
            </div>
          ) : (
            <form onSubmit={submitPrivacyRequest} className="space-y-3.5">
              {reqErr && <p className="text-xs text-red-700">{reqErr}</p>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#252B33] mb-1">Request Type</label>
                  <select
                    value={reqType}
                    onChange={(e) => setReqType(e.target.value as 'Access' | 'Deletion')}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E8EBEF]"
                  >
                    <option value="Access">Data Access / General Inquiry</option>
                    <option value="Deletion">Personal Data Deletion Request</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#252B33] mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={reqName}
                    onChange={(e) => setReqName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E8EBEF]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">Registered Email or Mobile *</label>
                <input
                  type="text"
                  required
                  value={reqContact}
                  onChange={(e) => setReqContact(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E8EBEF]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">Details</label>
                <textarea
                  rows={3}
                  value={reqDetails}
                  onChange={(e) => setReqDetails(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E8EBEF]"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 bg-[#263B59] text-white text-xs font-medium hover:bg-[#1c2d45]"
              >
                Submit Request
              </button>
            </form>
          )}
        </div>
      )}
    </section>
  );
}

export function Footer({
  serviceLinks,
  advertisements,
  adsenseEnabled,
  user,
  onNavigate,
  onOpenAuth,
}: {
  serviceLinks: ServiceLinkItem[];
  advertisements: AdvertisementItem[];
  adsenseEnabled: boolean;
  user: SessionUser | null;
  onNavigate: (next: AppRoute) => void;
  onOpenAuth: (tab?: 'client' | 'realtor' | 'admin') => void;
}) {
  const go = (next: AppRoute) => {
    onNavigate(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer className="bg-[#F7F8FA] border-t border-[#E8EBEF] mt-16">
      {/* Optional Footer Ad Slot */}
      <div className="max-w-[1280px] mx-auto px-5 md:px-8 pt-10">
        <AdSlot position="Footer Advertisement" advertisements={advertisements} adsenseEnabled={adsenseEnabled} />
      </div>

      <div className="max-w-[1280px] mx-auto px-5 md:px-8 py-14 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-10">
        <div className="lg:col-span-1 space-y-3">
          <BrandWordmark />
          <p className="text-xs text-[#78818C] leading-relaxed">
            Discover Properties. Connect with Realtors. Pan-India brand-neutral editorial property discovery.
          </p>
        </div>

        {/* Column 1: Explore */}
        <div>
          <h3 className="text-xs font-semibold tracking-wider uppercase text-[#263B59] mb-4">Explore</h3>
          <ul className="space-y-2.5 text-xs text-[#78818C]">
            <li><button type="button" onClick={() => go({ page: 'explore' })} className="hover:text-[#263B59]">All Properties</button></li>
            <li><button type="button" onClick={() => go({ page: 'explore', categoryId: 'cat-plots' })} className="hover:text-[#263B59]">Plots</button></li>
            <li><button type="button" onClick={() => go({ page: 'explore', categoryId: 'cat-apartments' })} className="hover:text-[#263B59]">Apartments</button></li>
            <li><button type="button" onClick={() => go({ page: 'explore', categoryId: 'cat-villas' })} className="hover:text-[#263B59]">Villas</button></li>
            <li><button type="button" onClick={() => go({ page: 'explore', categoryId: 'cat-commercial' })} className="hover:text-[#263B59]">Commercial Properties</button></li>
            <li><button type="button" onClick={() => go({ page: 'cities' })} className="hover:text-[#263B59]">Browse Cities</button></li>
          </ul>
        </div>

        {/* Column 2: For Realtors */}
        <div>
          <h3 className="text-xs font-semibold tracking-wider uppercase text-[#263B59] mb-4">For Realtors</h3>
          <ul className="space-y-2.5 text-xs text-[#78818C]">
            <li><button type="button" onClick={() => go({ page: 'realtor-register' })} className="hover:text-[#263B59]">Register as Realtor</button></li>
            <li><button type="button" onClick={() => onOpenAuth('realtor')} className="hover:text-[#263B59]">Realtor Login</button></li>
            <li>
              <button
                type="button"
                onClick={() => (user?.role === 'realtor' ? go({ page: 'realtor-dashboard' }) : onOpenAuth('realtor'))}
                className="hover:text-[#263B59]"
              >
                Submit a Listing
              </button>
            </li>
            <li><button type="button" onClick={() => go({ page: 'legal', doc: 'guidelines' })} className="hover:text-[#263B59]">Realtor Guidelines</button></li>
          </ul>
        </div>

        {/* Column 3: Services */}
        <div>
          <h3 className="text-xs font-semibold tracking-wider uppercase text-[#263B59] mb-4">Services</h3>
          <ul className="space-y-2.5 text-xs text-[#78818C]">
            {user && serviceLinks.length > 0 ? (
              serviceLinks.map((srv) => (
                <li key={srv.id}>
                  <a href={srv.url} target="_blank" rel="noopener noreferrer" className="hover:text-[#263B59]">
                    {srv.title}
                  </a>
                </li>
              ))
            ) : (
              <>
                <li><button type="button" onClick={() => onOpenAuth('client')} className="hover:text-[#263B59]">Interior Design (Login)</button></li>
                <li><button type="button" onClick={() => onOpenAuth('client')} className="hover:text-[#263B59]">Modular Kitchen (Login)</button></li>
                <li><button type="button" onClick={() => onOpenAuth('client')} className="hover:text-[#263B59]">Furniture Solutions (Login)</button></li>
              </>
            )}
          </ul>
        </div>

        {/* Column 4: Information */}
        <div>
          <h3 className="text-xs font-semibold tracking-wider uppercase text-[#263B59] mb-4">Information</h3>
          <ul className="space-y-2.5 text-xs text-[#78818C]">
            <li><button type="button" onClick={() => go({ page: 'about' })} className="hover:text-[#263B59]">About BrokersAdda.in</button></li>
            <li><button type="button" onClick={() => go({ page: 'legal', doc: 'contact' })} className="hover:text-[#263B59]">Contact Us</button></li>
            <li><button type="button" onClick={() => go({ page: 'insights' })} className="hover:text-[#263B59]">Property Insights</button></li>
            <li><button type="button" onClick={() => go({ page: 'legal', doc: 'faqs' })} className="hover:text-[#263B59]">FAQs</button></li>
            <li><button type="button" onClick={() => go({ page: 'legal', doc: 'privacy' })} className="hover:text-[#263B59]">Privacy Policy</button></li>
            <li><button type="button" onClick={() => go({ page: 'legal', doc: 'terms' })} className="hover:text-[#263B59]">Terms and Conditions</button></li>
            <li><button type="button" onClick={() => go({ page: 'legal', doc: 'disclaimer' })} className="hover:text-[#263B59]">Disclaimer</button></li>
            <li><button type="button" onClick={() => go({ page: 'legal', doc: 'cookies' })} className="hover:text-[#263B59]">Cookie Policy</button></li>
            <li><button type="button" onClick={() => go({ page: 'legal', doc: 'grievance' })} className="hover:text-[#263B59]">Grievance Policy</button></li>
          </ul>
        </div>
      </div>

      <div className="border-t border-[#E8EBEF] bg-white">
        <div className="max-w-[1280px] mx-auto px-5 md:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#78818C]">
          <span>&copy; {new Date().getFullYear()} BrokersAdda.in. All Rights Reserved.</span>
          <div className="flex items-center gap-5">
            <button type="button" onClick={() => go({ page: 'legal', doc: 'privacy' })} className="hover:text-[#263B59]">
              Privacy Policy
            </button>
            <button type="button" onClick={() => go({ page: 'legal', doc: 'terms' })} className="hover:text-[#263B59]">
              Terms & Conditions
            </button>
            <button type="button" onClick={() => onOpenAuth('admin')} className="hover:text-[#263B59]">
              Admin Access
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
