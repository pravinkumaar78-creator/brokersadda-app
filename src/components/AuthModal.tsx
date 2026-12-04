import React, { useState, useEffect } from 'react';
import { X, Shield, Smartphone, Briefcase, Lock, ArrowRight, CheckCircle2, UserPlus, LogIn } from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider, syncFirebaseUserProfile } from '../lib/firebase.ts';
import { apiRequest, setAuthToken } from '../lib/api.ts';
import { SessionUser } from '../types/domain.ts';

interface AuthModalProps {
  open: boolean;
  initialTab?: 'client' | 'realtor' | 'admin';
  adminSetupRequired: boolean;
  onClose: () => void;
  onAuthenticated: (user: SessionUser) => void;
  onNavigateRegisterRealtor: () => void;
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

export function AuthModal({
  open,
  initialTab = 'client',
  adminSetupRequired,
  onClose,
  onAuthenticated,
  onNavigateRegisterRealtor,
}: AuthModalProps) {
  const [tab, setTab] = useState<'client' | 'realtor' | 'admin'>(initialTab);
  const [buyerMode, setBuyerMode] = useState<'login' | 'register'>('login');
  const [mobile, setMobile] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpMeta, setOtpMeta] = useState<{
    phone: string;
    expiryMinutes: number;
    maxAttempts: number;
    provider: string;
    accountExists?: boolean;
  } | null>(null);
  const [demoOtpHint, setDemoOtpHint] = useState<string | null>(null);
  const [resendTimer, setResendTimer] = useState(0);
  const [adminEmail, setAdminEmail] = useState('rectangleproperties@gmail.com');
  const [adminPassword, setAdminPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
    setError(null);
    setInfoMsg(null);
    setOtpSent(false);
    setOtp('');
    setOtpMeta(null);
    setDemoOtpHint(null);
  }, [initialTab, open]);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const t = window.setInterval(() => setResendTimer((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(t);
  }, [resendTimer]);

  if (!open) return null;

  const isValidMobile = /^[6-9]\d{9}$/.test(mobile);

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);

    if (!isValidMobile) {
      setError('Please enter a valid 10-digit Indian (+91) mobile number starting with 6–9.');
      return;
    }

    if (tab === 'client' && buyerMode === 'register' && clientName.trim().length < 2) {
      setError('Please enter your full name before requesting your registration OTP.');
      return;
    }

    setLoading(true);
    try {
      const purpose = tab === 'client' && buyerMode === 'register' ? 'register' : 'login';
      const resp = await apiRequest<{
        ok: boolean;
        phone: string;
        resendAfterSeconds: number;
        expiryMinutes: number;
        maxAttempts?: number;
        provider?: string;
        demoMode: boolean;
        demoOtpHint?: string;
        accountExists?: boolean;
        message?: string;
      }>('/api/auth/otp/send', {
        method: 'POST',
        body: { mobile: `+91${mobile}`, purpose },
      });
      setOtpSent(true);
      setOtp('');
      setResendTimer(resp.resendAfterSeconds || 30);
      setDemoOtpHint(resp.demoMode && resp.demoOtpHint ? resp.demoOtpHint : null);
      setOtpMeta({
        phone: resp.phone || `+91${mobile}`,
        expiryMinutes: resp.expiryMinutes || 5,
        maxAttempts: resp.maxAttempts || 5,
        provider: resp.provider || 'Twilio Verify SMS',
        accountExists: resp.accountExists,
      });
      setInfoMsg(
        resp.message ||
          (resp.demoMode
            ? `Verification OTP generated for +91${mobile} (valid ${resp.expiryMinutes} mins).`
            : `Verification OTP sent via SMS to +91${mobile} (valid ${resp.expiryMinutes} mins).`)
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const purpose = tab === 'client' && buyerMode === 'register' ? 'register' : 'login';
      const resp = await apiRequest<{
        ok: boolean;
        token: string;
        user: SessionUser;
        message?: string;
      }>('/api/auth/otp/verify', {
        method: 'POST',
        body: {
          mobile: `+91${mobile}`,
          otp,
          name: clientName.trim() || undefined,
          email: clientEmail.trim() || undefined,
          role: tab === 'realtor' ? 'realtor' : 'client',
          purpose,
        },
      });
      if (!resp?.token || !resp?.user || typeof resp.user.role !== 'string') {
        throw new Error('Authentication response was incomplete. Please try verifying your OTP again.');
      }
      setAuthToken(resp.token);
      setInfoMsg(resp.message || 'Mobile OTP verified successfully.');
      onAuthenticated(resp.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleAdminPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const endpoint = adminSetupRequired ? '/api/auth/admin/setup' : '/api/auth/admin/login';
      const resp = await apiRequest<{ token?: string; user?: SessionUser }>(endpoint, {
        method: 'POST',
        body: { email: adminEmail.trim(), password: adminPassword },
      });
      if (!resp?.token || !resp?.user || typeof resp.user.role !== 'string') {
        setAuthToken(null);
        throw new Error('Unable to verify administrator profile from server response. Please try again.');
      }
      if (resp.user.role !== 'super_admin' && resp.user.role !== 'admin') {
        setAuthToken(null);
        throw new Error('This account does not have Administrator privileges.');
      }
      setAuthToken(resp.token);
      onAuthenticated(resp.user);
      onClose();
    } catch (err) {
      setAuthToken(null);
      setError(err instanceof Error ? err.message : 'Administrator authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (!result?.user) {
        throw new Error('Google sign-in did not return an active user account.');
      }
      const idToken = await result.user.getIdToken();
      await syncFirebaseUserProfile(result.user.uid, result.user.displayName || 'BrokersAdda.in Member', 'client').catch(() => {});
      const resp = await apiRequest<{ token?: string; user?: SessionUser; requiresMobileOtp?: boolean }>(
        '/api/auth/google-session',
        { method: 'POST', body: { idToken, requireAdmin: tab === 'admin' } }
      );
      if (!resp?.token || !resp?.user || typeof resp.user.role !== 'string') {
        setAuthToken(null);
        throw new Error('Unable to load your authenticated account profile. Please try signing in again.');
      }
      if (tab === 'admin' && resp.user.role !== 'super_admin' && resp.user.role !== 'admin') {
        setAuthToken(null);
        throw new Error('This Google account does not have Super Admin privileges on BrokersAdda.in.');
      }
      setAuthToken(resp.token);
      if (resp.requiresMobileOtp) {
        setInfoMsg('Google account verified. Complete Mobile OTP verification below to unlock full property dossiers.');
        setTab('client');
      } else {
        onAuthenticated(resp.user);
        onClose();
      }
    } catch (err) {
      setAuthToken(null);
      setError(err instanceof Error ? err.message : 'Google Sign-In was cancelled or failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#252B33]/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="bg-white border border-[#E8EBEF] w-full max-w-lg shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#E8EBEF]">
          <div>
            <h2 id="auth-modal-title" className="text-lg font-semibold text-[#263B59]">
              Access BrokersAdda.in
            </h2>
            <p className="text-xs text-[#78818C] mt-0.5">
              Secure +91 mobile OTP verification protects brand-neutral listings and realtor privacy.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-[#78818C] hover:text-[#252B33]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Role Selector Tabs */}
        <div className="grid grid-cols-3 border-b border-[#E8EBEF] bg-[#F7F8FA]">
          <button
            type="button"
            onClick={() => {
              setTab('client');
              setOtpSent(false);
              setOtp('');
              setError(null);
              setInfoMsg(null);
            }}
            className={`py-3 text-xs font-medium flex items-center justify-center gap-1.5 border-b-2 transition-colors whitespace-nowrap ${
              tab === 'client' ? 'border-[#263B59] text-[#263B59] bg-white' : 'border-transparent text-[#78818C]'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" /> Buyer OTP
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('realtor');
              setOtpSent(false);
              setOtp('');
              setError(null);
              setInfoMsg(null);
            }}
            className={`py-3 text-xs font-medium flex items-center justify-center gap-1.5 border-b-2 transition-colors whitespace-nowrap ${
              tab === 'realtor' ? 'border-[#263B59] text-[#263B59] bg-white' : 'border-transparent text-[#78818C]'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5" /> Realtor Portal
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('admin');
              setError(null);
              setInfoMsg(null);
            }}
            className={`py-3 text-xs font-medium flex items-center justify-center gap-1.5 border-b-2 transition-colors whitespace-nowrap ${
              tab === 'admin' ? 'border-[#263B59] text-[#263B59] bg-white' : 'border-transparent text-[#78818C]'
            }`}
          >
            <Shield className="w-3.5 h-3.5" /> Admin
          </button>
        </div>

        <div className="p-6 space-y-5">
          {error && (
            <div className="border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700" role="alert">
              {error}
            </div>
          )}

          {infoMsg && (
            <div className="border border-[#26845B]/30 bg-[#26845B]/5 px-4 py-3 text-xs text-[#26845B] flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {(tab === 'client' || tab === 'realtor') && (
            <div className="space-y-4">
              {tab === 'client' && (
                <div className="grid grid-cols-2 border border-[#E8EBEF] bg-[#F7F8FA] p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setBuyerMode('login');
                      setOtpSent(false);
                      setOtp('');
                      setError(null);
                      setInfoMsg(null);
                    }}
                    className={`py-2 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                      buyerMode === 'login' ? 'bg-white text-[#263B59] shadow-xs' : 'text-[#78818C]'
                    }`}
                  >
                    <LogIn className="w-3.5 h-3.5" /> Existing User Login
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBuyerMode('register');
                      setOtpSent(false);
                      setOtp('');
                      setError(null);
                      setInfoMsg(null);
                    }}
                    className={`py-2 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                      buyerMode === 'register' ? 'bg-white text-[#263B59] shadow-xs' : 'text-[#78818C]'
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5" /> New Buyer Register
                  </button>
                </div>
              )}

              {tab === 'realtor' && (
                <div className="bg-[#F7F8FA] border border-[#E8EBEF] p-3.5 text-xs text-[#78818C] space-y-1.5">
                  <p className="font-medium text-[#263B59]">Realtor OTP Login</p>
                  <p>
                    Sign in using your registered Indian (+91) mobile number. Demo realtors:{' '}
                    <button
                      type="button"
                      onClick={() => setMobile('9820011223')}
                      className="font-mono text-[#263B59] underline"
                    >
                      9820011223
                    </button>{' '}
                    (Pune/Mumbai) or{' '}
                    <button
                      type="button"
                      onClick={() => setMobile('9845099887')}
                      className="font-mono text-[#263B59] underline"
                    >
                      9845099887
                    </button>{' '}
                    (Bengaluru/Hyderabad).
                  </p>
                </div>
              )}

              {!otpSent ? (
                <form onSubmit={handleSendOtp} className="space-y-4">
                  {tab === 'client' && buyerMode === 'register' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[#252B33] mb-1.5">
                          Full Name *
                        </label>
                        <input
                          type="text"
                          required
                          minLength={2}
                          value={clientName}
                          onChange={(e) => setClientName(e.target.value)}
                          placeholder="e.g. Aarav Sharma"
                          className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#252B33] mb-1.5">
                          Email (Optional)
                        </label>
                        <input
                          type="email"
                          value={clientEmail}
                          onChange={(e) => setClientEmail(e.target.value)}
                          placeholder="name@domain.in"
                          className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-[#252B33] mb-1.5">
                      Indian Mobile Number (+91) *
                    </label>
                    <div className="flex">
                      <span className="inline-flex items-center px-3 text-sm text-[#263B59] font-medium bg-[#F7F8FA] border border-r-0 border-[#E8EBEF] tabular-nums">
                        +91
                      </span>
                      <input
                        type="tel"
                        required
                        value={mobile}
                        onChange={(e) => setMobile(sanitizeIndianMobileInput(e.target.value))}
                        placeholder="10-digit mobile number"
                        className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59] tabular-nums"
                      />
                    </div>
                    <p className="text-[11px] text-[#78818C] mt-1">
                      {tab === 'client' && buyerMode === 'register'
                        ? 'We verify your +91 mobile number via OTP before creating your account.'
                        : 'Enter your registered 10-digit Indian mobile number to receive a one-time passcode.'}
                    </p>
                  </div>
                  <button
                    type="submit"
                    disabled={loading || !isValidMobile}
                    className="w-full py-2.5 px-4 bg-[#263B59] text-white text-sm font-medium hover:bg-[#1c2d45] disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
                  >
                    {loading
                      ? 'Sending OTP...'
                      : tab === 'client' && buyerMode === 'register'
                      ? 'Send Registration OTP'
                      : 'Send Verification OTP'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  {demoOtpHint && (
                    <div className="border border-[#C8A96B]/60 bg-[#C8A96B]/10 p-3.5 flex items-center justify-between">
                      <div>
                        <p className="text-[11px] font-medium text-[#263B59]">Development Fallback OTP</p>
                        <p className="text-xs text-[#78818C]">Click code to autofill:</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setOtp(demoOtpHint)}
                        className="font-mono text-base font-semibold tracking-widest text-[#263B59] bg-white px-3 py-1 border border-[#C8A96B]"
                        title="Click to autofill OTP"
                      >
                        {demoOtpHint}
                      </button>
                    </div>
                  )}

                  {tab === 'client' && buyerMode === 'register' && otpMeta?.accountExists && (
                    <p className="text-[11px] text-[#78818C] bg-[#F7F8FA] border border-[#E8EBEF] px-3 py-2">
                      An account already exists for <span className="font-mono">{otpMeta.phone}</span> — verifying will sign you in and update your profile.
                    </p>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-medium text-[#252B33]">
                        Enter Verification OTP ({otpMeta?.phone || `+91${mobile}`})
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setOtpSent(false);
                          setOtp('');
                          setError(null);
                          setInfoMsg(null);
                        }}
                        className="text-xs text-[#263B59] underline"
                      >
                        Change Number
                      </button>
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      required
                      maxLength={8}
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 8))}
                      placeholder="Enter 6-digit OTP"
                      className="w-full px-3.5 py-2.5 text-base tracking-[0.25em] font-mono border border-[#E8EBEF] focus:outline-none focus:border-[#263B59] tabular-nums"
                    />
                    {otpMeta && (
                      <p className="text-[11px] text-[#78818C] mt-1">
                        Expires in {otpMeta.expiryMinutes} minutes · Max {otpMeta.maxAttempts} attempts
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={loading || otp.length < 4}
                    className="w-full py-2.5 px-4 bg-[#263B59] text-white text-sm font-medium hover:bg-[#1c2d45] disabled:opacity-50 transition-colors"
                  >
                    {loading
                      ? 'Verifying...'
                      : tab === 'client' && buyerMode === 'register'
                      ? 'Verify OTP & Complete Registration'
                      : 'Verify OTP & Sign In'}
                  </button>

                  <div className="flex items-center justify-between text-xs text-[#78818C]">
                    <span>Didn&apos;t receive the SMS?</span>
                    <button
                      type="button"
                      disabled={resendTimer > 0 || loading}
                      onClick={(e) => void handleSendOtp(e)}
                      className="text-[#263B59] font-medium disabled:text-[#8295A9]"
                    >
                      {resendTimer > 0 ? `Resend in ${resendTimer}s` : 'Resend OTP'}
                    </button>
                  </div>
                </form>
              )}

              {tab === 'realtor' && (
                <div className="pt-4 border-t border-[#E8EBEF] flex items-center justify-between text-xs">
                  <span className="text-[#78818C]">New real estate broker or advisor?</span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateRegisterRealtor();
                    }}
                    className="font-medium text-[#263B59] hover:text-[#C8A96B] transition-colors"
                  >
                    Register as Realtor &rarr;
                  </button>
                </div>
              )}
            </div>
          )}

          {tab === 'admin' && (
            <div className="space-y-4">
              <div className="bg-[#F7F8FA] border border-[#E8EBEF] p-3.5 text-xs text-[#78818C]">
                <p className="font-medium text-[#263B59] mb-1">Super Admin Authentication</p>
                <p>
                  {adminSetupRequired
                    ? 'First-run setup: Claim your initial Super Admin password below (stored securely with scrypt hashing) or sign in with your verified Google admin account.'
                    : 'Sign in with your Super Admin credentials or verified Google administrator account.'}
                </p>
              </div>

              <form onSubmit={handleAdminPasswordSubmit} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-[#252B33] mb-1">Admin Email</label>
                  <input
                    type="email"
                    required
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#252B33] mb-1">
                    {adminSetupRequired ? 'Create Super Admin Password (min 8 chars)' : 'Admin Password'}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Enter secure password"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 bg-[#263B59] text-white text-sm font-medium hover:bg-[#1c2d45] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
                >
                  <Lock className="w-3.5 h-3.5" />
                  {loading
                    ? 'Authenticating...'
                    : adminSetupRequired
                    ? 'Claim & Enter Admin Panel'
                    : 'Sign In to Admin Panel'}
                </button>
              </form>

              <div className="relative flex py-1 items-center">
                <div className="flex-grow border-t border-[#E8EBEF]" />
                <span className="flex-shrink mx-3 text-[11px] text-[#78818C]">or continue with Google</span>
                <div className="flex-grow border-t border-[#E8EBEF]" />
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={() => void handleGoogleSignIn()}
                className="w-full py-2.5 px-4 border border-[#E8EBEF] bg-white hover:bg-[#F7F8FA] text-sm font-medium text-[#252B33] transition-colors"
              >
                Sign in with Google Admin Account
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
