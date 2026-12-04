import React, { useEffect, useState } from 'react';
import { CheckCircle2, MapPin, ShieldAlert, ShieldCheck, Smartphone, Upload } from 'lucide-react';
import { CityItem, StateItem, SubLocationItem } from '../types/domain.ts';
import { apiRequest } from '../lib/api.ts';
import { AppRoute } from './Header.tsx';

interface RealtorRegistrationViewProps {
  states: StateItem[];
  openRegistrationCities: CityItem[];
  subLocations: SubLocationItem[];
  onNavigate: (next: AppRoute) => void;
  onOpenAuth: (tab?: 'client' | 'realtor' | 'admin') => void;
}

function sanitizeIndianMobileInput(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    return digits.slice(2, 12);
  }
  if (digits.length > 10 && digits.startsWith('0')) {
    return digits.slice(1, 11);
  }
  return digits.slice(0, 10);
}

export function RealtorRegistrationView({
  states,
  openRegistrationCities,
  subLocations,
  onNavigate,
  onOpenAuth,
}: RealtorRegistrationViewProps) {
  const defaultStateId =
    openRegistrationCities[0]?.stateId || states[0]?.id || '';
  const [fullName, setFullName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [stateId, setStateId] = useState(defaultStateId);
  const [selectedCityIds, setSelectedCityIds] = useState<string[]>(
    openRegistrationCities[0] ? [openRegistrationCities[0].id] : []
  );
  const [selectedSubLocationIds, setSelectedSubLocationIds] = useState<string[]>([]);
  const [operatingAreas, setOperatingAreas] = useState('');
  const [reraNumber, setReraNumber] = useState('');
  const [reraCertificateName, setReraCertificateName] = useState('');
  const [officeAddress, setOfficeAddress] = useState('');
  const [yearsOfExperience, setYearsOfExperience] = useState('5');
  const [shortIntroduction, setShortIntroduction] = useState('');
  const [consent, setConsent] = useState(true);

  // Mobile OTP verification state (required BEFORE completing realtor registration)
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpResendTimer, setOtpResendTimer] = useState(0);
  const [otpDemoHint, setOtpDemoHint] = useState<string | null>(null);
  const [otpInfo, setOtpInfo] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpVerificationToken, setOtpVerificationToken] = useState<string | null>(null);
  const [verifiedMobile, setVerifiedMobile] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (otpResendTimer <= 0) return;
    const t = window.setInterval(() => setOtpResendTimer((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(t);
  }, [otpResendTimer]);

  const isMobileValid = /^[6-9]\d{9}$/.test(mobile);
  const isMobileVerified = Boolean(otpVerificationToken && verifiedMobile === mobile);

  const handleMobileChange = (val: string) => {
    const cleaned = sanitizeIndianMobileInput(val);
    setMobile(cleaned);
    if (verifiedMobile && cleaned !== verifiedMobile) {
      setOtpVerificationToken(null);
      setVerifiedMobile(null);
      setOtpSent(false);
      setOtpCode('');
      setOtpInfo(null);
    }
  };

  const handleSendRegistrationOtp = async () => {
    setOtpError(null);
    setOtpInfo(null);
    if (!isMobileValid) {
      setOtpError('Please enter a valid 10-digit Indian (+91) mobile number starting with 6–9.');
      return;
    }
    setOtpLoading(true);
    try {
      const resp = await apiRequest<{
        ok: boolean;
        phone: string;
        resendAfterSeconds: number;
        expiryMinutes: number;
        demoMode: boolean;
        demoOtpHint?: string;
        message?: string;
      }>('/api/auth/otp/send', {
        method: 'POST',
        body: { mobile: `+91${mobile}`, purpose: 'realtor_register' },
      });
      setOtpSent(true);
      setOtpCode('');
      setOtpResendTimer(resp.resendAfterSeconds || 30);
      setOtpDemoHint(resp.demoMode && resp.demoOtpHint ? resp.demoOtpHint : null);
      setOtpInfo(
        resp.message || `Verification OTP sent to +91${mobile} (valid ${resp.expiryMinutes} mins).`
      );
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'Unable to send OTP.');
    } finally {
      setOtpLoading(false);
    }
  };

  const handleVerifyRegistrationOtp = async () => {
    setOtpError(null);
    setOtpInfo(null);
    if (otpCode.length < 4) {
      setOtpError('Please enter the verification OTP sent to your mobile.');
      return;
    }
    setOtpLoading(true);
    try {
      const resp = await apiRequest<{
        ok: boolean;
        verified: boolean;
        verificationToken: string;
        message?: string;
      }>('/api/auth/otp/verify', {
        method: 'POST',
        body: {
          mobile: `+91${mobile}`,
          otp: otpCode,
          purpose: 'realtor_register',
        },
      });
      setOtpVerificationToken(resp.verificationToken);
      setVerifiedMobile(mobile);
      setOtpSent(false);
      setOtpDemoHint(null);
      setOtpInfo(resp.message || `Mobile +91${mobile} verified successfully.`);
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'OTP verification failed.');
    } finally {
      setOtpLoading(false);
    }
  };

  const statesWithOpenCities = states.filter((st) =>
    openRegistrationCities.some((c) => c.stateId === st.id)
  );
  const visibleOpenCities = stateId
    ? openRegistrationCities.filter((c) => c.stateId === stateId)
    : openRegistrationCities;
  const availableSubLocations = subLocations.filter(
    (sl) => sl.active && selectedCityIds.includes(sl.cityId)
  );

  const handleStateChange = (nextStateId: string) => {
    setStateId(nextStateId);
    const nextStateCities = openRegistrationCities.filter((c) => c.stateId === nextStateId);
    const nextCityIds = selectedCityIds.filter((cid) =>
      nextStateCities.some((c) => c.id === cid)
    );
    const resolvedCityIds =
      nextCityIds.length > 0
        ? nextCityIds
        : nextStateCities[0]
        ? [nextStateCities[0].id]
        : [];
    setSelectedCityIds(resolvedCityIds);
    setSelectedSubLocationIds((prev) =>
      prev.filter((sid) => {
        const sub = subLocations.find((s) => s.id === sid);
        return sub ? resolvedCityIds.includes(sub.cityId) : false;
      })
    );
  };

  const toggleCity = (cid: string) => {
    setSelectedCityIds((prev) => {
      const next = prev.includes(cid) ? prev.filter((id) => id !== cid) : [...prev, cid];
      setSelectedSubLocationIds((currSubs) =>
        currSubs.filter((sid) => {
          const sub = subLocations.find((s) => s.id === sid);
          return sub ? next.includes(sub.cityId) : false;
        })
      );
      return next;
    });
  };

  const toggleSubLocation = (sid: string) => {
    setSelectedSubLocationIds((prev) =>
      prev.includes(sid) ? prev.filter((id) => id !== sid) : [...prev, sid]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isMobileVerified || !otpVerificationToken) {
      setError('Please verify your +91 mobile number via OTP in Section 01 before completing registration.');
      return;
    }
    if (selectedCityIds.length === 0) {
      setError('Please select at least one open operating city.');
      return;
    }
    if (!operatingAreas.trim() && selectedSubLocationIds.length === 0) {
      setError('Please select at least one operating sub-location / locality or enter operating micro-markets.');
      return;
    }
    if (!consent) {
      setError('Please agree to BrokersAdda.in realtor guidelines and data processing consent.');
      return;
    }

    const derivedOperatingAreas =
      operatingAreas.trim() ||
      availableSubLocations
        .filter((s) => selectedSubLocationIds.includes(s.id))
        .map((s) => s.name)
        .join(', ');

    setSubmitting(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>('/api/realtors/register', {
        method: 'POST',
        body: {
          fullName,
          businessName,
          email,
          mobile: `+91${mobile}`,
          whatsappNumber: whatsappNumber || mobile,
          otpVerificationToken,
          stateId,
          cityIds: selectedCityIds,
          subLocationIds: selectedSubLocationIds,
          operatingAreas: derivedOperatingAreas,
          reraNumber,
          reraCertificateName,
          officeAddress,
          yearsOfExperience: Number(yearsOfExperience) || 0,
          shortIntroduction,
        },
      });
      setSuccessMsg(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit registration.');
    } finally {
      setSubmitting(false);
    }
  };

  if (successMsg) {
    return (
      <section className="max-w-[720px] mx-auto px-5 md:px-8 py-16 md:py-24">
        <div className="border border-[#26845B]/30 bg-[#F7F8FA] p-8 md:p-10 text-center space-y-5">
          <CheckCircle2 className="w-10 h-10 text-[#26845B] mx-auto stroke-[1.5]" />
          <h1 className="text-2xl font-semibold text-[#263B59]">
            Registration Submitted — Pending Approval
          </h1>
          <p className="text-sm text-[#78818C] leading-relaxed">{successMsg}</p>
          <p className="text-xs text-[#78818C]">
            Once approved by a BrokersAdda.in administrator, sign in via Realtor Mobile OTP using{' '}
            <span className="font-mono text-[#263B59]">+91 {mobile}</span> to access your dashboard and submit listings.
          </p>
          <div className="pt-3 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => onOpenAuth('realtor')}
              className="px-6 py-2.5 bg-[#263B59] text-white text-sm font-medium"
            >
              Go to Realtor Login
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ page: 'home' })}
              className="px-6 py-2.5 bg-white border border-[#E8EBEF] text-[#263B59] text-sm font-medium"
            >
              Return Home
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-[920px] mx-auto px-5 md:px-8 py-14 md:py-16">
      <header className="mb-10 border-b border-[#E8EBEF] pb-8">
        <p className="text-xs font-medium tracking-widest uppercase text-[#C8A96B] mb-2">
          Pan-India Accredited Network
        </p>
        <h1 className="text-3xl md:text-4xl font-semibold text-[#263B59] mb-3">
          Register as a Realtor
        </h1>
        <p className="text-sm text-[#78818C] leading-relaxed max-w-2xl">
          Open to verified real estate agents and brokers across admin-opened cities in India. Your business name, mobile number, and WhatsApp contact remain strictly private—never displayed publicly on listings.
        </p>
      </header>

      {openRegistrationCities.length === 0 ? (
        <div className="border border-[#D99A37]/40 bg-[#D99A37]/5 p-8 text-center space-y-2">
          <ShieldAlert className="w-8 h-8 text-[#D99A37] mx-auto" />
          <h2 className="text-base font-semibold text-[#263B59]">No Cities Currently Open for Registration</h2>
          <p className="text-xs text-[#78818C]">
            An administrator must open at least one city in City Management before new realtor registrations can be accepted.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-8">
          {error && (
            <div className="border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700" role="alert">
              {error}
            </div>
          )}

          {/* Personal & Private Contact */}
          <div className="border border-[#E8EBEF] bg-white p-6 md:p-8 space-y-5">
            <h2 className="text-base font-semibold text-[#263B59] border-b border-[#E8EBEF] pb-3">
              01. Realtor Identity & Mobile OTP Verification
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Rajeshwari Kulkarni"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">
                  Business / Firm Name (Private Field) *
                </label>
                <input
                  type="text"
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="Stored privately for admin verification"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">Email Address (Lead Alerts) *</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="realtor@domain.in"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">Years of Experience *</label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  required
                  value={yearsOfExperience}
                  onChange={(e) => setYearsOfExperience(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">
                  Mobile Number (+91, OTP Required) *
                </label>
                <div className="flex">
                  <span className="inline-flex items-center px-3 text-sm font-medium text-[#263B59] bg-[#F7F8FA] border border-r-0 border-[#E8EBEF] tabular-nums">
                    +91
                  </span>
                  <input
                    type="tel"
                    required
                    value={mobile}
                    onChange={(e) => handleMobileChange(e.target.value)}
                    placeholder="10-digit Indian mobile"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59] tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">
                  Private WhatsApp Number (+91, Site Visit Routing) *
                </label>
                <div className="flex">
                  <span className="inline-flex items-center px-3 text-sm text-[#78818C] bg-[#F7F8FA] border border-r-0 border-[#E8EBEF] tabular-nums">
                    +91
                  </span>
                  <input
                    type="tel"
                    required
                    value={whatsappNumber}
                    onChange={(e) => setWhatsappNumber(sanitizeIndianMobileInput(e.target.value))}
                    placeholder="Used privately after verified enquiry"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59] tabular-nums"
                  />
                </div>
              </div>
            </div>

            {/* Inline Mobile OTP Verification Bar */}
            <div className="border border-[#E8EBEF] bg-[#F7F8FA] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#263B59]">
                  <Smartphone className="w-4 h-4 text-[#C8A96B]" />
                  <span>Step 1B: Verify +91 Mobile Number Before Registration</span>
                </div>
                {isMobileVerified ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#26845B]">
                    <ShieldCheck className="w-4 h-4" /> +91 {verifiedMobile} Verified
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={otpLoading || !isMobileValid || otpResendTimer > 0}
                    onClick={() => void handleSendRegistrationOtp()}
                    className="px-3.5 py-1.5 bg-[#263B59] text-white text-xs font-medium hover:bg-[#1c2d45] disabled:opacity-50"
                  >
                    {otpLoading && !otpSent
                      ? 'Sending OTP...'
                      : otpResendTimer > 0
                      ? `Resend in ${otpResendTimer}s`
                      : otpSent
                      ? 'Resend OTP'
                      : 'Send Mobile OTP'}
                  </button>
                )}
              </div>

              {otpError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2" role="alert">
                  {otpError}
                </p>
              )}

              {otpInfo && (
                <p className="text-xs text-[#26845B] bg-[#26845B]/5 border border-[#26845B]/30 px-3 py-2">
                  {otpInfo}
                </p>
              )}

              {otpDemoHint && !isMobileVerified && (
                <div className="border border-[#C8A96B]/60 bg-[#C8A96B]/10 px-3 py-2 flex items-center justify-between text-xs">
                  <span className="text-[#263B59]">Development fallback OTP (click to fill):</span>
                  <button
                    type="button"
                    onClick={() => setOtpCode(otpDemoHint)}
                    className="font-mono font-semibold tracking-widest bg-white px-2.5 py-0.5 border border-[#C8A96B] text-[#263B59]"
                  >
                    {otpDemoHint}
                  </button>
                </div>
              )}

              {otpSent && !isMobileVerified && (
                <div className="flex flex-wrap items-center gap-2.5">
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={8}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
                    placeholder="Enter 6-digit SMS OTP"
                    className="flex-1 min-w-[180px] px-3.5 py-2 text-sm bg-white border border-[#E8EBEF] font-mono tracking-[0.2em] focus:outline-none focus:border-[#263B59]"
                  />
                  <button
                    type="button"
                    disabled={otpLoading || otpCode.length < 4}
                    onClick={() => void handleVerifyRegistrationOtp()}
                    className="px-4 py-2 bg-[#26845B] text-white text-xs font-medium hover:bg-[#1f6f4c] disabled:opacity-50"
                  >
                    {otpLoading ? 'Verifying...' : 'Verify OTP'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Open Operating Cities (Strictly Admin-Controlled) */}
          <div className="border border-[#E8EBEF] bg-white p-6 md:p-8 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E8EBEF] pb-3">
              <h2 className="text-base font-semibold text-[#263B59]">
                02. Operating Cities & Territories
              </h2>
              <span className="text-xs text-[#26845B] font-medium">
                Showing {openRegistrationCities.length} Admin-Opened {openRegistrationCities.length === 1 ? 'City' : 'Cities'} Only
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">1. Select State *</label>
                <select
                  value={stateId}
                  onChange={(e) => handleStateChange(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                >
                  {(statesWithOpenCities.length > 0 ? statesWithOpenCities : states).map((st) => (
                    <option key={st.id} value={st.id}>{st.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">
                  Additional Micro-Markets / Notes {selectedSubLocationIds.length === 0 ? '*' : '(Optional)'}
                </label>
                <input
                  type="text"
                  required={selectedSubLocationIds.length === 0}
                  value={operatingAreas}
                  onChange={(e) => setOperatingAreas(e.target.value)}
                  placeholder="e.g. Manpada, Palava, Phadke Road"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#252B33] mb-2">
                2. Select Open Operating Cities (Multiple Allowed) *
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                {visibleOpenCities.map((city) => {
                  const selected = selectedCityIds.includes(city.id);
                  return (
                    <button
                      key={city.id}
                      type="button"
                      onClick={() => toggleCity(city.id)}
                      className={`p-3 border text-left transition-colors ${
                        selected
                          ? 'border-[#263B59] bg-[#263B59] text-white'
                          : 'border-[#E8EBEF] bg-[#F7F8FA] text-[#252B33] hover:border-[#263B59]'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-medium">
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span>{city.name}</span>
                      </div>
                      <p className={`text-[11px] mt-0.5 ${selected ? 'text-white/75' : 'text-[#78818C]'}`}>
                        {city.stateName}
                      </p>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-[#78818C] mt-2">
                Closed cities are automatically hidden from registration and enforced on the server.
              </p>
            </div>

            {selectedCityIds.length > 0 && availableSubLocations.length > 0 && (
              <div className="pt-3 border-t border-[#E8EBEF]">
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-medium text-[#252B33]">
                    3. Select Operating Sub-locations / Localities ({selectedSubLocationIds.length} selected)
                  </label>
                  {selectedSubLocationIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedSubLocationIds([])}
                      className="text-[11px] text-[#78818C] hover:text-[#263B59] underline"
                    >
                      Clear Localities
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                  {availableSubLocations.map((sub) => {
                    const selected = selectedSubLocationIds.includes(sub.id);
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => toggleSubLocation(sub.id)}
                        className={`px-3 py-2 border text-left transition-colors text-xs ${
                          selected
                            ? 'border-[#263B59] bg-[#263B59] text-white font-medium'
                            : 'border-[#E8EBEF] bg-white text-[#252B33] hover:border-[#263B59]'
                        }`}
                      >
                        <div className="truncate">{sub.name}</div>
                        <div className={`text-[10px] truncate ${selected ? 'text-white/75' : 'text-[#78818C]'}`}>
                          {sub.cityName}{sub.pinCode ? ` · ${sub.pinCode}` : ''}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* RERA & Professional Profile */}
          <div className="border border-[#E8EBEF] bg-white p-6 md:p-8 space-y-5">
            <h2 className="text-base font-semibold text-[#263B59] border-b border-[#E8EBEF] pb-3">
              03. RERA Credentials & Practice Overview
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">
                  RERA Registration Number (Where Applicable)
                </label>
                <input
                  type="text"
                  value={reraNumber}
                  onChange={(e) => setReraNumber(e.target.value)}
                  placeholder="e.g. A521000XXXXX"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">
                  RERA Certificate Upload (Optional)
                </label>
                <label className="flex items-center justify-between px-3.5 py-2.5 text-xs border border-dashed border-[#8295A9] bg-[#F7F8FA] cursor-pointer hover:border-[#263B59]">
                  <span className="truncate text-[#78818C]">
                    {reraCertificateName || 'Choose PDF / Image certificate'}
                  </span>
                  <Upload className="w-4 h-4 text-[#263B59] shrink-0 ml-2" />
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp"
                    className="hidden"
                    onChange={(e) => setReraCertificateName(e.target.files?.[0]?.name || '')}
                  />
                </label>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#252B33] mb-1">Office Address *</label>
              <input
                type="text"
                required
                value={officeAddress}
                onChange={(e) => setOfficeAddress(e.target.value)}
                placeholder="Complete office address for admin verification"
                className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#252B33] mb-1">Short Professional Introduction</label>
              <textarea
                rows={3}
                value={shortIntroduction}
                onChange={(e) => setShortIntroduction(e.target.value)}
                placeholder="Summarize your specialization (residential, villas, plotted estates, commercial)..."
                className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#78818C] cursor-pointer">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-0.5 accent-[#263B59]"
              />
              <span>
                I confirm all details are truthful, agree to publish strictly brand-neutral property listings without developer or branded project titles, and consent to admin verification.
              </span>
            </label>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
              <button
                type="submit"
                disabled={submitting || !isMobileVerified}
                className="px-7 py-3 bg-[#263B59] text-white text-sm font-medium hover:bg-[#1c2d45] disabled:opacity-50 transition-colors"
              >
                {submitting
                  ? 'Submitting Application...'
                  : !isMobileVerified
                  ? 'Verify Mobile OTP Above to Submit'
                  : 'Submit Realtor Registration'}
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('realtor')}
                className="text-xs font-medium text-[#263B59] hover:text-[#C8A96B]"
              >
                Already registered? Login with Mobile OTP &rarr;
              </button>
            </div>
          </div>
        </form>
      )}
    </section>
  );
}
