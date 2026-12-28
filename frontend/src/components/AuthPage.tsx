import React, { useState, useEffect, useCallback } from 'react';
import { useGoogleLogin } from '@react-oauth/google';
import {
  Sprout,
  ShieldCheck,
  Lock,
  Mail,
  User,
  MapPin,
  Building,
  Layers,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  ArrowLeft,
  RefreshCw,
  KeyRound,
  X,
} from 'lucide-react';
import { AppUser, NepalRegion } from '../types';
import { Language } from '../data/translations';
import { translateText } from '../data/language';
import { NEPAL_DISTRICT_PRESETS } from '../data/nepal_agronomy';

// ─── Types ───────────────────────────────────────────────────────────────────

type AuthMode = 'login' | 'register' | 'forgot' | 'otp' | 'reset';
interface AuthPageProps {
  lang: Language;
  onLoginSuccess: (user: AppUser) => void;
  onCancel?: () => void;
  defaultMode?: 'login' | 'register';
}

// ─── Google SVG Icon ──────────────────────────────────────────────────────────

const GoogleIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg className={className} viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M47.532 24.552c0-1.636-.146-3.2-.418-4.698H24.48v8.883h13.013c-.561 3.025-2.26 5.587-4.816 7.308v6.072h7.797c4.561-4.2 7.058-10.389 7.058-17.565z" fill="#4285F4"/>
    <path d="M24.48 48c6.534 0 12.015-2.165 16.02-5.883l-7.797-6.072c-2.165 1.452-4.934 2.312-8.223 2.312-6.316 0-11.671-4.265-13.588-9.998H2.816v6.264C6.802 42.7 15.077 48 24.48 48z" fill="#34A853"/>
    <path d="M10.892 28.359a14.47 14.47 0 01-.754-4.588c0-1.59.272-3.137.754-4.588v-6.264H2.816A23.956 23.956 0 000 23.771c0 3.868.927 7.527 2.816 10.852l8.076-6.264z" fill="#FBBC05"/>
    <path d="M24.48 9.527c3.556 0 6.748 1.221 9.265 3.627l6.943-6.943C36.478 2.374 30.996 0 24.48 0 15.077 0 6.802 5.3 2.816 12.919l8.076 6.264c1.917-5.733 7.272-9.656 13.588-9.656z" fill="#EA4335"/>
  </svg>
);

const rawGoogleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
const HAS_LIVE_GOOGLE_OAUTH = Boolean(
  rawGoogleClientId && !rawGoogleClientId.startsWith('YOUR_GOOGLE_CLIENT_ID'),
);

interface LiveGoogleButtonProps {
  label: string;
  disabled: boolean;
  onStart: () => void;
  onGoogleAccessToken: (accessToken: string) => Promise<void>;
  onError: (msg: string) => void;
}

const LiveGoogleButton: React.FC<LiveGoogleButtonProps> = ({
  label,
  disabled,
  onStart,
  onGoogleAccessToken,
  onError,
}) => {
  const googleLogin = useGoogleLogin({
    scope: 'openid email profile',
    prompt: 'select_account',
    onSuccess: async (tokenResponse) => {
      try {
        await onGoogleAccessToken(tokenResponse.access_token);
      } catch (err: unknown) {
        onError(err instanceof Error ? err.message : 'Google sign-in failed.');
      }
    },
    onError: (err) => {
      if (String(err.error) !== 'popup_closed_by_user') {
        onError(`Google sign-in error: ${err.error_description || err.error || 'Unknown'}`);
      } else {
        onError('');
      }
    },
  });

  return (
    <button
      type="button"
      onClick={() => {
        onStart();
        googleLogin();
      }}
      disabled={disabled}
      className="w-full flex items-center justify-center gap-3 py-2.5 rounded-xl border-2 border-stone-200 hover:border-stone-300 bg-white hover:bg-stone-50 text-stone-800 font-semibold text-xs transition-all shadow-sm cursor-pointer disabled:opacity-50"
    >
      <GoogleIcon className="w-4 h-4" />
      <span>{label}</span>
    </button>
  );
};

// ─── OTP Input Component ──────────────────────────────────────────────────────

const OtpInput: React.FC<{ value: string; onChange: (v: string) => void }> = ({ value, onChange }) => {
  const digits = Array.from({ length: 6 }, (_, i) => value[i] || '');

  const handleKey = (e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      const inputs = document.querySelectorAll<HTMLInputElement>('.otp-digit');
      inputs[index - 1]?.focus();
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>, index: number) => {
    const char = e.target.value.replace(/\D/g, '').slice(-1);
    const next = [...digits];
    next[index] = char;
    onChange(next.join(''));
    if (char) {
      const inputs = document.querySelectorAll<HTMLInputElement>('.otp-digit');
      inputs[index + 1]?.focus();
    }
  };

  return (
    <div className="flex gap-2 justify-center">
      {digits.map((d, i) => (
        <input
          key={i}
          type="text"
          inputMode="numeric"
          maxLength={1}
          value={d}
          onChange={(e) => handleChange(e, i)}
          onKeyDown={(e) => handleKey(e, i)}
          className="otp-digit w-11 h-12 text-center text-lg font-bold rounded-xl border-2 border-stone-300 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-200 outline-none transition-all bg-white text-stone-900"
        />
      ))}
    </div>
  );
};

// ─── Main Component ───────────────────────────────────────────────────────────

export const AuthPage: React.FC<AuthPageProps> = ({
  lang,
  onLoginSuccess,
  onCancel,
  defaultMode = 'login',
}) => {
  // ── Global state
  const [mode, setMode] = useState<AuthMode>(defaultMode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  // ── Login
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPwd, setShowLoginPwd] = useState(false);

  // ── Register
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regFarmName, setRegFarmName] = useState('');
  const [regDistrict, setRegDistrict] = useState('chitwan');
  const [regMunicipality, setRegMunicipality] = useState('Madi Municipality - Ward 3');
  const [regRegion, setRegRegion] = useState<NepalRegion>('Terai');
  const [regLandArea, setRegLandArea] = useState(5.0);
  const [regCrops, setRegCrops] = useState('Rice (धान), Maize (मकै)');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regLanguage, setRegLanguage] = useState<Language>(lang);
  const [regConsent, setRegConsent] = useState(false);
  const [showRegPwd, setShowRegPwd] = useState(false);

  // ── Forgot / OTP / Reset
  const [forgotContact, setForgotContact] = useState('');
  const [otpValue, setOtpValue] = useState('');
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [otpDeliveryMode, setOtpDeliveryMode] = useState<'live' | 'dev'>('dev');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPwd, setShowNewPwd] = useState(false);

  // OTP resend timer (60 s)
  const [resendTimer, setResendTimer] = useState(0);
  const startResendTimer = useCallback(() => setResendTimer(60), []);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const id = setInterval(() => setResendTimer((t) => t - 1), 1000);
    return () => clearInterval(id);
  }, [resendTimer]);

  // ── Helpers
  const t = (en: string, ne: string) => translateText(lang, en, ne);
  const clearMessages = () => { setError(null); setSuccessMessage(null); setInfoMessage(null); };
  const goTo = (m: AuthMode) => { clearMessages(); setMode(m); };

  const handleDistrictChange = (dKey: string) => {
    setRegDistrict(dKey);
    const preset = NEPAL_DISTRICT_PRESETS[dKey];
    if (preset) setRegRegion(preset.region);
  };

  // ── Password strength
  const passwordStrength = (pwd: string): { score: number; label: string; color: string } => {
    let score = 0;
    if (pwd.length >= 8) score++;
    if (/[A-Z]/.test(pwd)) score++;
    if (/[0-9]/.test(pwd)) score++;
    if (/[^A-Za-z0-9]/.test(pwd)) score++;
    const map: Record<number, { label: string; color: string }> = {
      0: { label: '', color: '' },
      1: { label: t('Weak', 'कमजोर'), color: 'bg-red-400' },
      2: { label: t('Fair', 'ठीकठाक'), color: 'bg-amber-400' },
      3: { label: t('Good', 'राम्रो'), color: 'bg-lime-500' },
      4: { label: t('Strong', 'बलियो'), color: 'bg-emerald-600' },
    };
    return { score, ...map[score] };
  };

  // ═══════════════════════════════════════════════════════════════
  // HANDLERS
  // ═══════════════════════════════════════════════════════════════

  const completeGoogleBackendAuth = async (accessToken: string) => {
    const backendRes = await fetch('/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken }),
    });
    const data = await backendRes.json() as { success: boolean; user?: AppUser; error?: string; isNewUser?: boolean };
    if (!backendRes.ok || !data.success || !data.user) {
      throw new Error(data.error || 'Google sign-in rejected by server.');
    }
    setLoading(false);
    if (data.isNewUser) {
      setSuccessMessage(t(
        `Welcome, ${data.user.name}! Your farmer account has been created via Google.`,
        `स्वागत छ, ${data.user.name}! Google मार्फत किसान खाता सिर्जना भयो।`
      ));
      setTimeout(() => onLoginSuccess(data.user!), 800);
    } else {
      onLoginSuccess(data.user);
    }
  };

  // Login submit
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    setLoading(true);
    try {
      const identifier = loginEmail.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier)) {
        throw new Error(t('Please enter a valid email address.', 'कृपया मान्य इमेल ठेगाना लेख्नुहोस्।'));
      }

      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: identifier, password: loginPassword }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || t('Invalid credentials', 'गलत विवरण'));
      setLoading(false);
      onLoginSuccess(data.user);
    } catch (err: unknown) {
      setLoading(false);
      setError(err instanceof Error ? err.message : t('Login failed.', 'प्रवेश असफल भयो।'));
    }
  };

  // Register submit
  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    if (!regName.trim()) { setError(t('Please enter your full name.', 'कृपया पूरा नाम लेख्नुहोस्।')); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(regEmail.trim())) { setError(t('Please enter a valid email address.', 'कृपया मान्य इमेल ठेगाना लेख्नुहोस्।')); return; }
    if (regPassword.length < 8) { setError(t('Password must be at least 8 characters.', 'पासवर्ड कम्तीमा ८ अक्षरको हुनुपर्छ।')); return; }
    if (regPassword !== regConfirmPassword) { setError(t('Passwords do not match.', 'पासवर्ड मिलेन।')); return; }
    if (!regConsent) { setError(t('Please confirm that the information is accurate.', 'कृपया जानकारी सही भएको पुष्टि गर्नुहोस्।')); return; }

    setLoading(true);
    try {
      const cropList = regCrops.split(',').map((c) => c.trim()).filter(Boolean);

      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: regName.trim(), email: regEmail.trim(),
          farmName: regFarmName.trim() || `${regName.trim()}'s Farm`,
          district: regDistrict, municipality: regMunicipality,
          region: regRegion, landAreaRopani: Number(regLandArea) || 5.0,
          primaryCrops: cropList.length > 0 ? cropList : ['Rice (धान)', 'Maize (मकै)'],
          preferredLanguage: regLanguage, password: regPassword,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || t('Registration failed', 'दर्ता असफल'));
      const id = data.user?.farmerId || 'AGR-2026-XXXXX';
      setSuccessMessage(t(`Account created! Your Farmer ID: ${id}. Signing you in…`, `खाता सिर्जना भयो! किसान ID: ${id}। प्रवेश गरिँदैछ…`));
      setTimeout(() => { setLoading(false); onLoginSuccess(data.user); }, 800);
    } catch (err: unknown) {
      setLoading(false);
      setError(err instanceof Error ? err.message : t('Registration failed. Please try again.', 'दर्ता असफल भयो।'));
    }
  };

  // Forgot Password — send OTP
  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(forgotContact.trim())) { setError(t('Please enter a valid registered email address.', 'कृपया मान्य दर्ता भएको इमेल ठेगाना लेख्नुहोस्।')); return; }
    setLoading(true);
    try {
      const response = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contact: forgotContact.trim(), method: 'email' }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || t('Could not send OTP', 'OTP पठाउन सकिएन'));
      setLoading(false);
      setDevOtp(typeof data.otp === 'string' ? data.otp : null);
      setOtpDeliveryMode(data.deliveryMode === 'live' ? 'live' : 'dev');
      setOtpValue('');
      startResendTimer();
      goTo('otp');
      if (data.deliveryMode === 'live') {
        setSuccessMessage(t(
          `Verification code sent to ${forgotContact.trim()}. Check your inbox and spam folder.`,
          `${forgotContact.trim()} मा प्रमाणीकरण कोड पठाइयो। इनबक्स र स्प्याम फोल्डर जाँच गर्नुहोस्।`
        ));
      } else {
        setInfoMessage(t(
          'Email was not sent. SMTP is not configured; use the development code below.',
          'इमेल पठाइएको छैन। SMTP सेटअप छैन; तलको विकास कोड प्रयोग गर्नुहोस्।'
        ));
      }
    } catch (err: unknown) {
      setLoading(false);
      setError(err instanceof Error ? err.message : t('Failed to send code.', 'कोड पठाउन असफल।'));
    }
  };

  // Resend OTP
  const handleResendOtp = async () => {
    if (resendTimer > 0) return;
    clearMessages();
    setLoading(true);
    try {
      const response = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contact: forgotContact.trim(), method: 'email' }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || '');
      setDevOtp(typeof data.otp === 'string' ? data.otp : null);
      setOtpDeliveryMode(data.deliveryMode === 'live' ? 'live' : 'dev');
      startResendTimer();
      if (data.deliveryMode === 'live') {
        setSuccessMessage(t('New verification email sent.', 'नयाँ प्रमाणीकरण इमेल पठाइयो।'));
      } else {
        setInfoMessage(t(
          'Email was not sent. SMTP is not configured; use the new development code below.',
          'इमेल पठाइएको छैन। SMTP सेटअप छैन; तलको नयाँ विकास कोड प्रयोग गर्नुहोस्।'
        ));
      }
    } catch {
      setError(t('Failed to resend code.', 'कोड पुनः पठाउन असफल।'));
    } finally {
      setLoading(false);
    }
  };

  // Verify OTP
  const handleOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    if (otpValue.length < 6) { setError(t('Please enter the full 6-digit code.', 'कृपया ६ अंकको कोड लेख्नुहोस्।')); return; }
    setLoading(true);
    try {
      const response = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contact: forgotContact.trim(), otp: otpValue }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || t('Invalid or expired code.', 'कोड गलत वा म्याद सकियो।'));
      setLoading(false);
      goTo('reset');
    } catch (err: unknown) {
      setLoading(false);
      setError(err instanceof Error ? err.message : t('Verification failed.', 'प्रमाणीकरण असफल।'));
    }
  };

  // Reset Password
  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    if (newPassword.length < 8) { setError(t('Password must be at least 8 characters.', 'पासवर्ड कम्तीमा ८ अक्षरको हुनुपर्छ।')); return; }
    if (newPassword !== confirmNewPassword) { setError(t('Passwords do not match.', 'पासवर्ड मिलेन।')); return; }
    setLoading(true);
    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contact: forgotContact.trim(), otp: otpValue, newPassword }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || t('Reset failed.', 'रिसेट असफल।'));
      setLoading(false);
      setSuccessMessage(t('Password reset successfully! Please log in.', 'पासवर्ड सफलतापूर्वक परिवर्तन भयो! लगइन गर्नुहोस्।'));
      setTimeout(() => goTo('login'), 1800);
    } catch (err: unknown) {
      setLoading(false);
      setError(err instanceof Error ? err.message : t('Reset failed.', 'रिसेट असफल।'));
    }
  };

  // ═══════════════════════════════════════════════════════════════
  // SHARED WIDGETS
  // ═══════════════════════════════════════════════════════════════

  const AlertBox = ({ msg, type }: { msg: string; type: 'error' | 'success' | 'info' }) => (
    <div className={`mb-5 p-3.5 rounded-2xl text-xs flex items-start gap-2.5 ${
      type === 'error'   ? 'bg-red-50 border border-red-200 text-red-800' :
      type === 'success' ? 'bg-emerald-50 border border-emerald-200 text-emerald-800' :
                           'bg-amber-50 border border-amber-200 text-amber-800'
    }`}>
      {type === 'error'   ? <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" /> :
       type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" /> :
                            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />}
      <span>{msg}</span>
    </div>
  );

  const GoogleButton = ({ label }: { label: string }) => (
    <LiveGoogleButton
      label={label}
      disabled={loading}
      onStart={() => {
        clearMessages();
        setLoading(true);
      }}
      onGoogleAccessToken={completeGoogleBackendAuth}
      onError={(msg) => {
        setLoading(false);
        if (msg) setError(msg);
      }}
    />
  );

  const Divider = ({ label }: { label: string }) => (
    <div className="flex items-center gap-3 my-4">
      <div className="flex-1 h-px bg-stone-200" />
      <span className="text-[11px] font-semibold text-stone-400 uppercase tracking-wider">{label}</span>
      <div className="flex-1 h-px bg-stone-200" />
    </div>
  );

  // ═══════════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════════

  return (
    <div className="max-w-2xl mx-auto py-6 px-4 sm:py-10 sm:px-6">
      {/* ── Card Shell ───────────────────────────────────────── */}
      <div className="relative bg-white rounded-3xl border border-stone-200/90 shadow-sm overflow-hidden">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            aria-label={t('Close', 'बन्द गर्नुहोस्')}
            className="absolute right-4 top-4 z-10 flex h-8 w-8 items-center justify-center rounded-full text-stone-400 hover:bg-stone-100 hover:text-stone-700 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        )}

        <div className="flex justify-center pt-5">
          <img src="/agrisense-logo.png" alt="AgriSense" className="h-24 w-24 object-contain" />
        </div>

        {/* Tab bar — only Login / Register tabs; Forgot/OTP/Reset hide the bar */}
        {(mode === 'login' || mode === 'register') && (
          <div className="flex border-b border-stone-200">
            {(['login', 'register'] as const).map((m) => (
              <button key={m} type="button" onClick={() => goTo(m)}
                className={`flex-1 py-4 text-center font-extrabold text-xs sm:text-sm transition-all cursor-pointer flex items-center justify-center gap-2 ${mode === m ? 'text-emerald-950 border-b-2 border-emerald-700 bg-emerald-50/40' : 'text-stone-500 hover:text-stone-900 hover:bg-stone-50'}`}
              >
                {m === 'login' ? <Lock className="w-4 h-4 text-emerald-700" /> : <Sprout className="w-4 h-4 text-emerald-700" />}
                <span>{m === 'login' ? t('Log In', 'खातामा प्रवेश') : t('Register', 'नयाँ खाता बनाउनुहोस्')}</span>
              </button>
            ))}
          </div>
        )}

        <div className="p-6 sm:p-8">
          {error && <AlertBox msg={error} type="error" />}
          {successMessage && <AlertBox msg={successMessage} type="success" />}
          {infoMessage && <AlertBox msg={infoMessage} type="info" />}

          {/* ══════════════════════════════════════════════════════
              LOGIN VIEW
          ══════════════════════════════════════════════════════ */}
          {mode === 'login' && (
            <div className="relative max-w-md mx-auto space-y-4">
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                {/* Email */}
                <div>
                  <label className="text-xs font-bold text-stone-700 block mb-1.5">{t('Email Address', 'इमेल ठेगाना')}</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-stone-400 absolute left-3.5 top-3" />
                    <input
                      type="email"
                      autoComplete="email"
                      required value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-emerald-700 bg-white"
                    />
                  </div>
                </div>

                {/* Password */}
                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="text-xs font-bold text-stone-700">{t('Password', 'पासवर्ड')}</label>
                    <button type="button" onClick={() => goTo('forgot')}
                      className="text-xs text-emerald-700 hover:text-emerald-900 font-semibold underline underline-offset-4 cursor-pointer"
                    >
                      {t('Forgot Password?', 'पासवर्ड बिर्सनुभयो?')}
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-stone-400 absolute left-3.5 top-3" />
                    <input type={showLoginPwd ? 'text' : 'password'} required
                      value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-emerald-700 bg-white"
                    />
                    <button type="button" onClick={() => setShowLoginPwd(!showLoginPwd)}
                      className="absolute right-3.5 top-3 text-stone-400 hover:text-stone-600 cursor-pointer">
                      {showLoginPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button type="submit" disabled={loading}
                  className="w-full py-3 rounded-2xl bg-linear-to-r from-[#1b4332] to-emerald-800 hover:from-emerald-900 hover:to-emerald-950 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  <span>{loading ? t('Signing in…', 'प्रवेश गरिँदैछ…') : t('LOGIN', 'लगइन')}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <div className="text-center pt-1 text-xs text-stone-500">
                  {t("Don't have an account?", 'खाता छैन?')}{' '}
                  <button
                    type="button"
                    onClick={() => goTo('register')}
                    className="font-bold text-emerald-700 hover:text-emerald-900 underline underline-offset-4 cursor-pointer"
                  >
                    {t('Sign up', 'खाता बनाउनुहोस्')}
                  </button>
                </div>
              </form>

              {HAS_LIVE_GOOGLE_OAUTH && (
                <div className="pt-1">
                  <Divider label={t('Or, login with', 'वा, यसले प्रवेश गर्नुहोस्')} />
                  <GoogleButton label={t('Google', 'Google')} />
                </div>
              )}

            </div>
          )}

          {/* ══════════════════════════════════════════════════════
              REGISTER VIEW
          ══════════════════════════════════════════════════════ */}
          {mode === 'register' && (
            <div className="max-w-2xl mx-auto">
              {HAS_LIVE_GOOGLE_OAUTH && (
                <>
                  <GoogleButton label={t('Sign up with Google', 'Google बाट साइन अप गर्नुहोस्')} />
                  <Divider label={t('or register with', 'वा यसरी दर्ता गर्नुहोस्')} />
                </>
              )}

              <form onSubmit={handleRegisterSubmit} className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Full Name */}
                  <div>
                    <label className="text-xs font-bold text-stone-700 block mb-1">{t('Full Name *', 'पूरा नाम *')}</label>
                    <div className="relative">
                      <User className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
                      <input type="text" required autoComplete="name" value={regName} onChange={(e) => setRegName(e.target.value)}
                        placeholder="e.g. Ramesh Bahadur Adhikari"
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-emerald-700 bg-white" />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-stone-700 block mb-1">{t('Email Address *', 'इमेल ठेगाना *')}</label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
                      <input type="email" required autoComplete="email" value={regEmail} onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-emerald-700 bg-white" />
                    </div>
                  </div>

                  {/* Farm Name */}
                  <div>
                    <label className="text-xs font-bold text-stone-700 block mb-1">{t('Farm / Business Name', 'खेत वा फार्मको नाम')}</label>
                    <div className="relative">
                      <Building className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
                      <input type="text" value={regFarmName} onChange={(e) => setRegFarmName(e.target.value)}
                        placeholder="e.g. Sunrise Agro Farm, Madi"
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-emerald-700 bg-white" />
                    </div>
                  </div>

                  {/* District */}
                  <div>
                    <label className="text-xs font-bold text-stone-700 block mb-1">{t('District *', 'जिल्ला *')}</label>
                    <div className="relative">
                      <MapPin className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
                      <select value={regDistrict} onChange={(e) => handleDistrictChange(e.target.value)}
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-emerald-700 bg-white cursor-pointer">
                        {Object.entries(NEPAL_DISTRICT_PRESETS).map(([key, item]) => (
                          <option key={key} value={key}>{item.name} ({item.region})</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Ecological Zone */}
                  <div>
                    <label className="text-xs font-bold text-stone-700 block mb-1">{t('Ecological Zone', 'भौगोलिक क्षेत्र')}</label>
                    <div className="relative">
                      <Layers className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
                      <select value={regRegion} onChange={(e) => setRegRegion(e.target.value as NepalRegion)}
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-emerald-700 bg-white cursor-pointer">
                        <option value="Terai">Terai (तराई – Plains)</option>
                        <option value="Hills">Hills (पहाड – Valleys & Terraces)</option>
                        <option value="Mountains">Mountains (हिमाल – Alpine)</option>
                      </select>
                    </div>
                  </div>

                  {/* Municipality */}
                  <div>
                    <label className="text-xs font-bold text-stone-700 block mb-1">{t('Municipality / Palika', 'गाउँपालिका / नगरपालिका')}</label>
                    <input type="text" value={regMunicipality} onChange={(e) => setRegMunicipality(e.target.value)}
                      placeholder="e.g. Bharatpur Metropolitan City"
                      className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-emerald-700 bg-white" />
                  </div>

                  {/* Land Area */}
                  <div>
                    <label className="text-xs font-bold text-stone-700 block mb-1">{t('Cultivated Land (Ropani) *', 'खेतीयोग्य जग्गा (रोपनी) *')}</label>
                    <input type="number" step="0.5" min="0.5" max="500" required
                      value={regLandArea} onChange={(e) => setRegLandArea(parseFloat(e.target.value) || 1)}
                      className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-emerald-700 bg-white" />
                    <span className="text-[10px] text-stone-500 mt-0.5 block">1 Ropani ≈ 508.7 m² (~0.05 ha)</span>
                  </div>

                  {/* Primary Crops */}
                  <div>
                    <label className="text-xs font-bold text-stone-700 block mb-1">{t('Primary Crops', 'मुख्य बालीहरू')}</label>
                    <input type="text" value={regCrops} onChange={(e) => setRegCrops(e.target.value)}
                      placeholder="e.g. Rice, Maize, Vegetables"
                      className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-emerald-700 bg-white" />
                  </div>

                  {/* Preferred Language */}
                  <div>
                    <label className="text-xs font-bold text-stone-700 block mb-1">{t('Preferred Language', 'मनपर्ने भाषा')}</label>
                    <select value={regLanguage} onChange={(e) => setRegLanguage(e.target.value as Language)}
                      className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-emerald-700 bg-white cursor-pointer">
                      <option value="ne">नेपाली (Nepali – Primary for Farmers)</option>
                      <option value="en">English (Bilingual Option)</option>
                    </select>
                  </div>

                  {/* Password */}
                  <div>
                    <label className="text-xs font-bold text-stone-700 block mb-1">{t('Set Password *', 'पासवर्ड राख्नुहोस् *')}</label>
                    <div className="relative">
                      <input type={showRegPwd ? 'text' : 'password'} required minLength={8} autoComplete="new-password"
                        value={regPassword} onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full pl-3 pr-10 py-2.5 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-emerald-700 bg-white" />
                      <button type="button" onClick={() => setShowRegPwd(!showRegPwd)}
                        className="absolute right-3.5 top-3 text-stone-400 hover:text-stone-600 cursor-pointer">
                        {showRegPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    {/* Strength bar */}
                    {regPassword.length > 0 && (() => {
                      const { score, label, color } = passwordStrength(regPassword);
                      return (
                        <div className="mt-1.5 space-y-1">
                          <div className="flex gap-1">
                            {[1, 2, 3, 4].map((i) => (
                              <div key={i} className={`h-1 flex-1 rounded-full transition-colors ${i <= score ? color : 'bg-stone-200'}`} />
                            ))}
                          </div>
                          <p className={`text-[10px] font-semibold ${score <= 1 ? 'text-red-500' : score === 2 ? 'text-amber-500' : 'text-emerald-600'}`}>{label}</p>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Confirm Password */}
                  <div>
                    <label className="text-xs font-bold text-stone-700 block mb-1">{t('Confirm Password *', 'पासवर्ड पुनः लेख्नुहोस् *')}</label>
                    <input type="password" required minLength={8} autoComplete="new-password"
                      value={regConfirmPassword} onChange={(e) => setRegConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-emerald-700 bg-white" />
                    {regConfirmPassword.length > 0 && regPassword !== regConfirmPassword && (
                      <p className="text-[10px] text-red-500 mt-1 font-semibold">{t('Passwords do not match', 'पासवर्ड मिलेन')}</p>
                    )}
                  </div>
                </div>

                <label className="flex items-start gap-3 rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={regConsent}
                    onChange={(e) => setRegConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-stone-300 text-emerald-700 accent-emerald-700"
                  />
                  <span className="text-[11px] leading-5 text-stone-600">
                    {t(
                      'I confirm that these details are accurate and I agree to use my account responsibly.',
                      'यी विवरणहरू सही छन् भनी पुष्टि गर्छु र मेरो खाताको जिम्मेवारीपूर्वक प्रयोग गर्न सहमत छु।'
                    )}
                  </span>
                </label>

                <button type="submit" disabled={loading || !regConsent}
                  className="w-full py-3.5 rounded-2xl bg-[#1b4332] hover:bg-emerald-900 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  <Sprout className="w-4 h-4 text-emerald-300" />
                  <span>{loading ? t('Creating Account…', 'खाता बनाइँदैछ…') : t('Complete Registration & Access Services', 'दर्ता सम्पन्न गरी सेवाहरू सुरु गर्नुहोस्')}</span>
                </button>
              </form>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════
              FORGOT PASSWORD VIEW
          ══════════════════════════════════════════════════════ */}
          {mode === 'forgot' && (
            <div className="max-w-md mx-auto">
              <button type="button" onClick={() => goTo('login')}
                className="mb-5 inline-flex items-center gap-1.5 text-xs font-bold text-stone-500 hover:text-emerald-800 transition-colors cursor-pointer">
                <ArrowLeft className="w-3.5 h-3.5" />{t('Back to Login', 'लगइनमा फर्कनुहोस्')}
              </button>
              <div className="text-center mb-6">
                <div className="w-14 h-14 bg-amber-50 rounded-2xl flex items-center justify-center mx-auto mb-3 border border-amber-200">
                  <KeyRound className="w-7 h-7 text-amber-500" />
                </div>
                <h2 className="text-lg font-bold text-stone-900">{t('Forgot Password?', 'पासवर्ड बिर्सनुभयो?')}</h2>
                <p className="text-xs text-stone-500 mt-1">{t('Enter your registered email address to receive a 6-digit verification code.', '६ अंकको प्रमाणीकरण कोड प्राप्त गर्न दर्ता भएको इमेल ठेगाना लेख्नुहोस्।')}</p>
              </div>

              <form onSubmit={handleForgotSubmit} className="space-y-4">
                <div>
                  <label className="text-xs font-bold text-stone-700 block mb-1.5">{t('Registered Email Address', 'दर्ता भएको इमेल ठेगाना')}</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-stone-400 absolute left-3.5 top-3" />
                    <input
                      type="email" autoComplete="email" required
                      value={forgotContact} onChange={(e) => setForgotContact(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-emerald-700 bg-white"
                    />
                  </div>
                </div>

                <button type="submit" disabled={loading}
                  className="w-full py-3 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50">
                  {loading
                    ? <><RefreshCw className="w-4 h-4 animate-spin" />{t('Sending Code…', 'कोड पठाइँदैछ…')}</>
                    : <>{t('Send Verification Code', 'प्रमाणीकरण कोड पठाउनुहोस्')}<ArrowRight className="w-4 h-4" /></>}
                </button>
              </form>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════
              OTP VERIFICATION VIEW
          ══════════════════════════════════════════════════════ */}
          {mode === 'otp' && (
            <div className="max-w-md mx-auto">
              <button type="button" onClick={() => goTo('forgot')}
                className="mb-5 inline-flex items-center gap-1.5 text-xs font-bold text-stone-500 hover:text-emerald-800 transition-colors cursor-pointer">
                <ArrowLeft className="w-3.5 h-3.5" />{t('Change Contact', 'सम्पर्क परिवर्तन गर्नुहोस्')}
              </button>
              <div className="text-center mb-7">
                <div className="w-14 h-14 bg-emerald-50 rounded-2xl flex items-center justify-center mx-auto mb-3 border border-emerald-200">
                  <ShieldCheck className="w-7 h-7 text-emerald-600" />
                </div>
                <h2 className="text-lg font-bold text-stone-900">{t('Enter Verification Code', 'प्रमाणीकरण कोड लेख्नुहोस्')}</h2>
                <p className="text-xs text-stone-500 mt-1">
                  {t(`We sent a 6-digit code to ${forgotContact}`, `${forgotContact} मा ६ अंकको कोड पठाइयो`)}
                </p>
              </div>

              <form onSubmit={handleOtpSubmit} className="space-y-6">
                <OtpInput value={otpValue} onChange={setOtpValue} />

                <button type="submit" disabled={loading || otpValue.length < 6}
                  className="w-full py-3 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50">
                  {loading
                    ? <><RefreshCw className="w-4 h-4 animate-spin" />{t('Verifying…', 'प्रमाणीकरण गरिँदैछ…')}</>
                    : <>{t('Verify Code', 'कोड प्रमाणित गर्नुहोस्')}<ArrowRight className="w-4 h-4" /></>}
                </button>

                {/* Resend */}
                <div className="text-center">
                  <p className="text-xs text-stone-500">
                    {t("Didn't receive the code?", 'कोड प्राप्त भएन?')}
                  </p>
                  {resendTimer > 0 ? (
                    <p className="text-xs text-stone-400 mt-1 font-semibold">{t(`Resend in ${resendTimer}s`, `${resendTimer} सेकेन्डपछि पुनः पठाउनुहोस्`)}</p>
                  ) : (
                    <button type="button" onClick={handleResendOtp} disabled={loading}
                      className="mt-1 text-xs text-emerald-700 hover:text-emerald-900 font-bold underline underline-offset-4 cursor-pointer disabled:opacity-50 flex items-center gap-1 mx-auto">
                      <RefreshCw className="w-3.5 h-3.5" />{t('Resend Code', 'कोड पुनः पठाउनुहोस्')}
                    </button>
                  )}
                </div>

                {/* Delivery mode status */}
                {otpDeliveryMode === 'live' ? (
                  <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-[11px] text-emerald-800 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      {t(
                        `Email sent to ${forgotContact}. Check your inbox and spam folder.`,
                        `${forgotContact} मा इमेल पठाइयो। इनबक्स र स्प्याम फोल्डर जाँच गर्नुहोस्।`
                      )}
                    </span>
                  </div>
                ) : (
                  <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-[11px] text-amber-800 flex items-center justify-between gap-2">
                    <div>
                      <strong>{t('Development code:', 'विकास कोड:')}</strong>{' '}
                      {devOtp
                        ? <>{t('Use', 'प्रयोग गर्नुहोस्')} <code className="font-bold px-1.5 py-0.5 bg-amber-100 rounded">{devOtp}</code>. {t('Set SMTP credentials in .env to deliver codes by email.', '.env मा SMTP विवरण राखेपछि इमेलमा कोड पठाइन्छ।')}</>
                        : 'Check server console logs for the 6-digit code.'}
                    </div>
                    {devOtp && (
                      <button
                        type="button"
                        onClick={() => setOtpValue(devOtp)}
                        className="shrink-0 px-2.5 py-1 rounded-lg bg-amber-200 hover:bg-amber-300 text-amber-950 font-bold cursor-pointer"
                      >
                        {t('Auto-fill', 'भर्नुहोस्')}
                      </button>
                    )}
                  </div>
                )}
              </form>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════
              RESET PASSWORD VIEW
          ══════════════════════════════════════════════════════ */}
          {mode === 'reset' && (
            <div className="max-w-md mx-auto">
              <div className="text-center mb-6">
                <div className="w-14 h-14 bg-emerald-50 rounded-2xl flex items-center justify-center mx-auto mb-3 border border-emerald-200">
                  <Lock className="w-7 h-7 text-emerald-600" />
                </div>
                <h2 className="text-lg font-bold text-stone-900">{t('Set New Password', 'नयाँ पासवर्ड राख्नुहोस्')}</h2>
                <p className="text-xs text-stone-500 mt-1">{t('Choose a strong new password for your account.', 'आफ्नो खाताका लागि बलियो नयाँ पासवर्ड रोज्नुहोस्।')}</p>
              </div>

              <form onSubmit={handleResetSubmit} className="space-y-5">
                <div>
                  <label className="text-xs font-bold text-stone-700 block mb-1.5">{t('New Password', 'नयाँ पासवर्ड')}</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-stone-400 absolute left-3.5 top-3" />
                    <input type={showNewPwd ? 'text' : 'password'} required minLength={8}
                      value={newPassword} onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-emerald-700 bg-white" />
                    <button type="button" onClick={() => setShowNewPwd(!showNewPwd)}
                      className="absolute right-3.5 top-3 text-stone-400 hover:text-stone-600 cursor-pointer">
                      {showNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {newPassword.length > 0 && (() => {
                    const { score, label, color } = passwordStrength(newPassword);
                    return (
                      <div className="mt-1.5 space-y-1">
                        <div className="flex gap-1">{[1, 2, 3, 4].map((i) => (<div key={i} className={`h-1 flex-1 rounded-full ${i <= score ? color : 'bg-stone-200'}`} />))}</div>
                        <p className={`text-[10px] font-semibold ${score <= 1 ? 'text-red-500' : score === 2 ? 'text-amber-500' : 'text-emerald-600'}`}>{label}</p>
                      </div>
                    );
                  })()}
                </div>

                <div>
                  <label className="text-xs font-bold text-stone-700 block mb-1.5">{t('Confirm New Password', 'नयाँ पासवर्ड पुनः लेख्नुहोस्')}</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-stone-400 absolute left-3.5 top-3" />
                    <input type="password" required minLength={8}
                      value={confirmNewPassword} onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-emerald-700 bg-white" />
                  </div>
                  {confirmNewPassword.length > 0 && newPassword !== confirmNewPassword && (
                    <p className="text-[10px] text-red-500 mt-1 font-semibold">{t('Passwords do not match', 'पासवर्ड मिलेन')}</p>
                  )}
                </div>

                <button type="submit" disabled={loading}
                  className="w-full py-3 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50">
                  {loading
                    ? <><RefreshCw className="w-4 h-4 animate-spin" />{t('Resetting…', 'रिसेट गरिँदैछ…')}</>
                    : <>{t('Reset Password & Sign In', 'पासवर्ड रिसेट गरी प्रवेश गर्नुहोस्')}<ArrowRight className="w-4 h-4" /></>}
                </button>
              </form>
            </div>
          )}

        </div>
      </div>

    </div>
  );
};
