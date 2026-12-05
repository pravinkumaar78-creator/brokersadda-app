import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  Shield,
  User,
  UserPlus,
  X,
} from 'lucide-react';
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

  // Buyer state
  const [buyerMode, setBuyerMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [buyerMobile, setBuyerMobile] = useState('');
  const [buyerPassword, setBuyerPassword] = useState('');
  const [buyerConfirmPassword, setBuyerConfirmPassword] = useState('');
  const [buyerName, setBuyerName] = useState('');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [showBuyerPassword, setShowBuyerPassword] = useState(false);

  // Buyer Forgot Password state
  const [resetVerificationValue, setResetVerificationValue] = useState('');
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');

  // Realtor state
  const [realtorIdentifier, setRealtorIdentifier] = useState('');
  const [realtorPassword, setRealtorPassword] = useState('');
  const [showRealtorPassword, setShowRealtorPassword] = useState(false);

  // Admin state
  const [adminEmail, setAdminEmail] = useState('rectangleproperties@gmail.com');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
    setBuyerMode('login');
    setResetToken(null);
    setError(null);
    setInfoMsg(null);
  }, [initialTab, open]);

  if (!open) return null;

  const isValidBuyerMobile = /^[6-9]\d{9}$/.test(buyerMobile);

  const switchTab = (nextTab: 'client' | 'realtor' | 'admin') => {
    setTab(nextTab);
    setError(null);
    setInfoMsg(null);
  };

  const switchBuyerMode = (nextMode: 'login' | 'register' | 'forgot') => {
    setBuyerMode(nextMode);
    setError(null);
    setInfoMsg(null);
    if (nextMode !== 'forgot') {
      setResetToken(null);
      setResetNewPassword('');
      setResetConfirmPassword('');
    }
  };

  const handleBuyerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);

    if (!isValidBuyerMobile) {
      setError('Please enter a valid 10-digit Indian (+91) mobile number starting with 6–9.');
      return;
    }
    if (!buyerPassword) {
      setError('Please enter your password to sign in.');
      return;
    }

    setLoading(true);
    try {
      const resp = await apiRequest<{
        ok: boolean;
        token: string;
        user: SessionUser;
        message?: string;
      }>('/api/auth/buyer/login', {
        method: 'POST',
        body: { mobile: `+91${buyerMobile}`, password: buyerPassword },
      });
      setAuthToken(resp.token);
      setBuyerPassword('');
      onAuthenticated(resp.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleBuyerRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);

    if (buyerName.trim().length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!isValidBuyerMobile) {
      setError('Please enter a valid 10-digit Indian (+91) mobile number starting with 6–9.');
      return;
    }
    if (buyerPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (buyerPassword !== buyerConfirmPassword) {
      setError('Passwords do not match. Please re-enter both fields.');
      return;
    }

    setLoading(true);
    try {
      const resp = await apiRequest<{
        ok: boolean;
        token: string;
        user: SessionUser;
        message?: string;
      }>('/api/auth/buyer/register', {
        method: 'POST',
        body: {
          fullName: buyerName.trim(),
          mobile: `+91${buyerMobile}`,
          email: buyerEmail.trim() || undefined,
          password: buyerPassword,
        },
      });
      setAuthToken(resp.token);
      setBuyerPassword('');
      setBuyerConfirmPassword('');
      onAuthenticated(resp.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete registration.');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);

    if (!isValidBuyerMobile) {
      setError('Please enter your registered 10-digit Indian (+91) mobile number.');
      return;
    }
    if (resetVerificationValue.trim().length < 2) {
      setError('Please enter your registered email address (or registered full name if no email was saved).');
      return;
    }

    setLoading(true);
    try {
      const resp = await apiRequest<{
        ok: boolean;
        resetToken: string;
        expiresInMinutes: number;
        message: string;
      }>('/api/auth/password-reset/request', {
        method: 'POST',
        body: {
          mobile: `+91${buyerMobile}`,
          verificationValue: resetVerificationValue.trim(),
        },
      });
      setResetToken(resp.resetToken);
      setInfoMsg(resp.message || 'Account verified. Choose a new password below.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify account details.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);

    if (!resetToken) {
      setError('Recovery session expired. Please verify your account details again.');
      return;
    }
    if (resetNewPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (resetNewPassword !== resetConfirmPassword) {
      setError('New passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const resp = await apiRequest<{ ok: boolean; message: string }>(
        '/api/auth/password-reset/confirm',
        {
          method: 'POST',
          body: {
            mobile: `+91${buyerMobile}`,
            resetToken,
            newPassword: resetNewPassword,
          },
        }
      );
      setResetToken(null);
      setResetNewPassword('');
      setResetConfirmPassword('');
      setResetVerificationValue('');
      setBuyerPassword('');
      setBuyerMode('login');
      setInfoMsg(resp.message || 'Password updated. Please sign in with your new password.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setLoading(false);
    }
  };

  const handleRealtorLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);

    if (!realtorIdentifier.trim()) {
      setError('Please enter your registered mobile number or email address.');
      return;
    }
    if (!realtorPassword) {
      setError('Please enter your realtor account password.');
      return;
    }

    setLoading(true);
    try {
      const resp = await apiRequest<{
        ok: boolean;
        token: string;
        user: SessionUser;
        message?: string;
      }>('/api/auth/realtor/login', {
        method: 'POST',
        body: {
          identifier: realtorIdentifier.trim(),
          password: realtorPassword,
        },
      });
      setAuthToken(resp.token);
      setRealtorPassword('');
      onAuthenticated(resp.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in to Realtor Portal.');
    } finally {
      setLoading(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);

    const trimmedEmail = adminEmail.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid administrator email address.');
      return;
    }
    if (!adminPassword || (adminSetupRequired && adminPassword.length < 8)) {
      setError(
        adminSetupRequired
          ? 'Please choose a Super Admin password with at least 8 characters.'
          : 'Please enter your administrator password.'
      );
      return;
    }

    setLoading(true);
    try {
      const endpoint = adminSetupRequired ? '/api/auth/admin/setup' : '/api/auth/admin/login';
      const resp = await apiRequest<{ ok: boolean; token: string; user: SessionUser }>(endpoint, {
        method: 'POST',
        body: { email: trimmedEmail, password: adminPassword },
      });
      if (!resp?.token || !resp?.user || (resp.user.role !== 'super_admin' && resp.user.role !== 'admin')) {
        setAuthToken(null);
        throw new Error('Unable to establish a Super Admin session. Please verify your credentials.');
      }
      setAuthToken(resp.token);
      setAdminPassword('');
      onAuthenticated(resp.user);
      onClose();
    } catch (err) {
      setAuthToken(null);
      setError(err instanceof Error ? err.message : 'Admin authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAdminSignIn = async () => {
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      await syncFirebaseUserProfile(
        result.user.uid,
        result.user.displayName || result.user.email || 'Super Admin'
      );
      const idToken = await result.user.getIdToken(true);
      const resp = await apiRequest<{
        ok: boolean;
        token: string;
        user: SessionUser;
      }>('/api/auth/google-session', {
        method: 'POST',
        body: { idToken, requireAdmin: true },
      });
      if (!resp?.token || !resp?.user || (resp.user.role !== 'super_admin' && resp.user.role !== 'admin')) {
        setAuthToken(null);
        throw new Error('This Google account does not have Super Admin privileges on BrokersAdda.in.');
      }
      setAuthToken(resp.token);
      onAuthenticated(resp.user);
      onClose();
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
      <div className="bg-white border border-[#E8EBEF] w-full max-w-lg shadow-xl overflow-hidden max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#E8EBEF]">
          <div>
            <h2 id="auth-modal-title" className="text-lg font-semibold text-[#263B59]">
              Access BrokersAdda.in
            </h2>
            <p className="text-xs text-[#78818C] mt-0.5">
              Sign in with your account credentials to unlock full property details and portal tools.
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
            onClick={() => switchTab('client')}
            className={`py-3 text-xs font-medium flex items-center justify-center gap-1.5 border-b-2 transition-colors whitespace-nowrap ${
              tab === 'client' ? 'border-[#263B59] text-[#263B59] bg-white' : 'border-transparent text-[#78818C]'
            }`}
          >
            <User className="w-3.5 h-3.5" /> Buyer
          </button>
          <button
            type="button"
            onClick={() => switchTab('realtor')}
            className={`py-3 text-xs font-medium flex items-center justify-center gap-1.5 border-b-2 transition-colors whitespace-nowrap ${
              tab === 'realtor' ? 'border-[#263B59] text-[#263B59] bg-white' : 'border-transparent text-[#78818C]'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5" /> Realtor
          </button>
          <button
            type="button"
            onClick={() => switchTab('admin')}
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

          {/* BUYER TAB */}
          {tab === 'client' && (
            <div className="space-y-4">
              {buyerMode !== 'forgot' && (
                <div className="grid grid-cols-2 border border-[#E8EBEF] bg-[#F7F8FA] p-1">
                  <button
                    type="button"
                    onClick={() => switchBuyerMode('login')}
                    className={`py-2 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                      buyerMode === 'login' ? 'bg-white text-[#263B59] shadow-xs' : 'text-[#78818C]'
                    }`}
                  >
                    <LogIn className="w-3.5 h-3.5" /> Buyer Login
                  </button>
                  <button
                    type="button"
                    onClick={() => switchBuyerMode('register')}
                    className={`py-2 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                      buyerMode === 'register' ? 'bg-white text-[#263B59] shadow-xs' : 'text-[#78818C]'
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5" /> New Buyer Registration
                  </button>
                </div>
              )}

              {/* Buyer Login Form */}
              {buyerMode === 'login' && (
                <form onSubmit={handleBuyerLogin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-[#252B33] mb-1.5">
                      Mobile Number (+91)
                    </label>
                    <div className="flex">
                      <span className="inline-flex items-center px-3 text-sm font-medium text-[#263B59] bg-[#F7F8FA] border border-r-0 border-[#E8EBEF] tabular-nums">
                        +91
                      </span>
                      <input
                        type="tel"
                        required
                        autoComplete="tel"
                        value={buyerMobile}
                        onChange={(e) => setBuyerMobile(sanitizeIndianMobileInput(e.target.value))}
                        placeholder="10-digit Indian mobile number"
                        className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59] tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-medium text-[#252B33]">Password</label>
                      <button
                        type="button"
                        onClick={() => switchBuyerMode('forgot')}
                        className="text-xs font-medium text-[#263B59] hover:text-[#C8A96B] transition-colors"
                      >
                        Forgot Password?
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type={showBuyerPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={buyerPassword}
                        onChange={(e) => setBuyerPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full px-3.5 py-2.5 pr-10 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowBuyerPassword((s) => !s)}
                        aria-label={showBuyerPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#78818C] hover:text-[#263B59]"
                      >
                        {showBuyerPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 bg-[#263B59] text-white text-sm font-medium hover:bg-[#1c2d45] disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
                  >
                    {loading ? 'Signing In...' : 'Sign In as Buyer'}
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <p className="text-[11px] text-[#78818C] text-center">
                    New to BrokersAdda.in?{' '}
                    <button
                      type="button"
                      onClick={() => switchBuyerMode('register')}
                      className="text-[#263B59] font-medium hover:text-[#C8A96B]"
                    >
                      Create a Buyer account
                    </button>
                  </p>
                </form>
              )}

              {/* New Buyer Registration Form */}
              {buyerMode === 'register' && (
                <form onSubmit={handleBuyerRegister} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[#252B33] mb-1">Full Name *</label>
                    <input
                      type="text"
                      required
                      autoComplete="name"
                      value={buyerName}
                      onChange={(e) => setBuyerName(e.target.value)}
                      placeholder="e.g. Aarav Deshpande"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#252B33] mb-1">Mobile Number (+91) *</label>
                    <div className="flex">
                      <span className="inline-flex items-center px-3 text-sm font-medium text-[#263B59] bg-[#F7F8FA] border border-r-0 border-[#E8EBEF] tabular-nums">
                        +91
                      </span>
                      <input
                        type="tel"
                        required
                        autoComplete="tel"
                        value={buyerMobile}
                        onChange={(e) => setBuyerMobile(sanitizeIndianMobileInput(e.target.value))}
                        placeholder="10-digit Indian mobile number"
                        className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59] tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#252B33] mb-1">
                      Email Address (Optional — used for password recovery)
                    </label>
                    <input
                      type="email"
                      autoComplete="email"
                      value={buyerEmail}
                      onChange={(e) => setBuyerEmail(e.target.value)}
                      placeholder="name@example.in"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#252B33] mb-1">
                        Password (min 8 chars) *
                      </label>
                      <input
                        type={showBuyerPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={buyerPassword}
                        onChange={(e) => setBuyerPassword(e.target.value)}
                        placeholder="Create password"
                        className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#252B33] mb-1">
                        Confirm Password *
                      </label>
                      <input
                        type={showBuyerPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={buyerConfirmPassword}
                        onChange={(e) => setBuyerConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs text-[#78818C] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showBuyerPassword}
                      onChange={(e) => setShowBuyerPassword(e.target.checked)}
                      className="accent-[#263B59]"
                    />
                    Show password
                  </label>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 bg-[#263B59] text-white text-sm font-medium hover:bg-[#1c2d45] disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
                  >
                    {loading ? 'Creating Account...' : 'Create Buyer Account'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              )}

              {/* Buyer Forgot Password / Initial Password Setup Flow */}
              {buyerMode === 'forgot' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between border-b border-[#E8EBEF] pb-3">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#263B59]">
                      <KeyRound className="w-4 h-4 text-[#C8A96B]" />
                      <span>Reset Buyer Password</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => switchBuyerMode('login')}
                      className="text-xs text-[#78818C] hover:text-[#263B59] inline-flex items-center gap-1"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" /> Back to Login
                    </button>
                  </div>

                  {!resetToken ? (
                    <form onSubmit={handleRequestPasswordReset} className="space-y-4">
                      <p className="text-xs text-[#78818C] leading-relaxed">
                        Verify your registered mobile number and registered email address (or registered full name if no email was added) to reset or set your password.
                      </p>

                      <div>
                        <label className="block text-xs font-medium text-[#252B33] mb-1">
                          Registered Mobile Number (+91) *
                        </label>
                        <div className="flex">
                          <span className="inline-flex items-center px-3 text-sm font-medium text-[#263B59] bg-[#F7F8FA] border border-r-0 border-[#E8EBEF] tabular-nums">
                            +91
                          </span>
                          <input
                            type="tel"
                            required
                            value={buyerMobile}
                            onChange={(e) => setBuyerMobile(sanitizeIndianMobileInput(e.target.value))}
                            placeholder="10-digit Indian mobile number"
                            className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59] tabular-nums"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-[#252B33] mb-1">
                          Registered Email Address (or Full Name) *
                        </label>
                        <input
                          type="text"
                          required
                          value={resetVerificationValue}
                          onChange={(e) => setResetVerificationValue(e.target.value)}
                          placeholder="Enter email on file (or exact registered full name)"
                          className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full py-2.5 bg-[#263B59] text-white text-sm font-medium hover:bg-[#1c2d45] disabled:opacity-50 transition-colors"
                      >
                        {loading ? 'Verifying Account...' : 'Verify Account Details'}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleConfirmPasswordReset} className="space-y-4">
                      <div>
                        <label className="block text-xs font-medium text-[#252B33] mb-1">
                          New Password (min 8 chars) *
                        </label>
                        <input
                          type="password"
                          required
                          minLength={8}
                          autoComplete="new-password"
                          value={resetNewPassword}
                          onChange={(e) => setResetNewPassword(e.target.value)}
                          placeholder="Enter new password"
                          className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-[#252B33] mb-1">
                          Confirm New Password *
                        </label>
                        <input
                          type="password"
                          required
                          minLength={8}
                          autoComplete="new-password"
                          value={resetConfirmPassword}
                          onChange={(e) => setResetConfirmPassword(e.target.value)}
                          placeholder="Re-enter new password"
                          className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full py-2.5 bg-[#263B59] text-white text-sm font-medium hover:bg-[#1c2d45] disabled:opacity-50 transition-colors"
                      >
                        {loading ? 'Updating Password...' : 'Save New Password'}
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}

          {/* REALTOR TAB */}
          {tab === 'realtor' && (
            <form onSubmit={handleRealtorLogin} className="space-y-4">
              <div className="bg-[#F7F8FA] border border-[#E8EBEF] p-3.5 text-xs text-[#78818C] leading-relaxed">
                Approved BrokersAdda.in realtors sign in using their registered mobile number or email address and password. New realtor applications require administrator approval.
              </div>

              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1.5">
                  Registered Mobile Number or Email *
                </label>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={realtorIdentifier}
                  onChange={(e) => setRealtorIdentifier(e.target.value)}
                  placeholder="10-digit mobile number or realtor@domain.in"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1.5">Password *</label>
                <div className="relative">
                  <input
                    type={showRealtorPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={realtorPassword}
                    onChange={(e) => setRealtorPassword(e.target.value)}
                    placeholder="Enter your realtor account password"
                    className="w-full px-3.5 py-2.5 pr-10 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRealtorPassword((s) => !s)}
                    aria-label={showRealtorPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#78818C] hover:text-[#263B59]"
                  >
                    {showRealtorPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 bg-[#263B59] text-white text-sm font-medium hover:bg-[#1c2d45] disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
              >
                {loading ? 'Signing In...' : 'Sign In to Realtor Portal'}
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="pt-2 border-t border-[#E8EBEF] flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#78818C]">Need a realtor account?</span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigateRegisterRealtor();
                  }}
                  className="font-medium text-[#263B59] hover:text-[#C8A96B]"
                >
                  Register as a Realtor &rarr;
                </button>
              </div>
            </form>
          )}

          {/* ADMIN TAB */}
          {tab === 'admin' && (
            <form onSubmit={handleAdminSubmit} className="space-y-4">
              <div className="bg-[#F7F8FA] border border-[#E8EBEF] p-3.5 text-xs text-[#78818C] leading-relaxed">
                {adminSetupRequired ? (
                  <span>
                    <strong className="text-[#263B59]">First-Run Super Admin Setup:</strong> Claim administrator access by setting a strong password (min 8 characters) or sign in with Google below.
                  </span>
                ) : (
                  <span>
                    Sign in with your verified Super Admin credentials to manage realtors, listings, locations, and platform security.
                  </span>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1.5">Administrator Email</label>
                <input
                  type="email"
                  required
                  autoComplete="username"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1.5">
                  {adminSetupRequired ? 'Create Super Admin Password (min 8 chars)' : 'Password'}
                </label>
                <div className="relative">
                  <input
                    type={showAdminPassword ? 'text' : 'password'}
                    required
                    minLength={adminSetupRequired ? 8 : 1}
                    autoComplete={adminSetupRequired ? 'new-password' : 'current-password'}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Enter secure password"
                    className="w-full px-3.5 py-2.5 pr-10 text-sm border border-[#E8EBEF] focus:outline-none focus:border-[#263B59]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminPassword((s) => !s)}
                    aria-label={showAdminPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#78818C] hover:text-[#263B59]"
                  >
                    {showAdminPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 bg-[#263B59] text-white text-sm font-medium hover:bg-[#1c2d45] disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
              >
                <Lock className="w-4 h-4" />
                {loading
                  ? 'Authenticating...'
                  : adminSetupRequired
                  ? 'Claim Super Admin Access'
                  : 'Sign In to Admin Panel'}
              </button>

              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-[#E8EBEF]" />
                </div>
                <div className="relative flex justify-center text-[11px] uppercase">
                  <span className="bg-white px-2 text-[#78818C]">Or continue with Google</span>
                </div>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleAdminSignIn}
                className="w-full py-2.5 border border-[#E8EBEF] bg-white hover:bg-[#F7F8FA] text-[#252B33] text-xs font-medium transition-colors flex items-center justify-center gap-2"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.29v3.1A12 12 0 0 0 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.29 14.29A7.22 7.22 0 0 1 4.91 12c0-.79.14-1.56.38-2.29v-3.1H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.39l4-3.1z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.61l4 3.1c.94-2.84 3.59-4.95 6.71-4.95z"
                  />
                </svg>
                Sign in with Google Admin Account
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
