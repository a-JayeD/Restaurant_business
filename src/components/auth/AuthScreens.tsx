import {ArrowRight, Building2, CheckCircle2, Eye, EyeOff, Lock, Phone, QrCode, ShieldCheck} from 'lucide-react';
import React, {useState} from 'react';
import {apiFetch, setAuthToken} from '../../lib/api.ts';
import {bi} from '../../lib/i18n.ts';
import type {
  AuthSessionResponse,
  AuthStatusResponse,
  LanguageMode,
  UserProfile,
  WorkspaceMembership,
} from '../../types.ts';
import {PWAInstallButton} from '../common/PWAInstallButton.tsx';

interface UniversalLoginProps {
  authStatus: AuthStatusResponse;
  lang: LanguageMode;
  onChangeLang: (l: LanguageMode) => void;
  onAuthenticated: (session: AuthSessionResponse) => void;
  onRefreshAuthStatus: () => Promise<void>;
  onOpenPublicMenu: (slug: string) => void;
}

export const UniversalLoginScreen: React.FC<UniversalLoginProps> = ({
  authStatus,
  lang,
  onChangeLang,
  onAuthenticated,
  onRefreshAuthStatus,
  onOpenPublicMenu,
}) => {
  const [phone, setPhone] = useState('+8801700000000');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [adminName, setAdminName] = useState('Platform Admin');
  const [seedDemo, setSeedDemo] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const session = await apiFetch<AuthSessionResponse>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({phone, password}),
      });
      setAuthToken(session.token);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const session = await apiFetch<AuthSessionResponse>('/api/auth/bootstrap', {
        method: 'POST',
        body: JSON.stringify({
          phone,
          fullName: adminName,
          password,
          seedDemo,
        }),
      });
      setAuthToken(session.token);
      await onRefreshAuthStatus();
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Initial setup failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar */}
      <header className="px-6 py-4 flex items-center justify-between gap-4 border-b border-slate-200 bg-white/80 backdrop-blur-md">
        <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
          RasoiOS
        </span>
        <div className="flex items-center gap-2">
          <div className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200">
            {(
              [
                ['bn_en', 'বাংলা + EN'],
                ['bn', 'বাংলা'],
                ['en', 'English'],
              ] as const
            ).map(([code, label]) => (
              <button
                key={code}
                type="button"
                onClick={() => onChangeLang(code)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  lang === code ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <PWAInstallButton lang={lang} />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left Editorial Intro */}
          <div className="lg:col-span-6 flex flex-col justify-between rounded-3xl bg-slate-900 text-white p-7 sm:p-10">
            <div>
              <p className="text-xs font-semibold text-emerald-400 tracking-wide">
                {bi(lang, 'বাংলাদেশের রেস্তোরাঁ অপারেটিং সিস্টেম', 'Restaurant Operating System for Bangladesh')}
              </p>
              <h1 className="mt-3 text-2xl sm:text-4xl font-bold tracking-tight leading-tight text-balance">
                {bi(
                  lang,
                  'সহজ অর্ডার, দ্রুত কিচেন এবং নির্ভুল হিসাব — এক অ্যাপে',
                  'Effortless floor orders, instant kitchen tickets, and audited restaurant accounting.'
                )}
              </h1>
              <p className="mt-4 text-sm sm:text-base text-slate-300 leading-relaxed">
                {bi(
                  lang,
                  'অ্যাডমিন, মালিক, ওয়েটার এবং শেফ — সবার জন্য একটি মাত্র লগইন স্ক্রিন। আপনার মোবাইল নম্বর ও পাসওয়ার্ড দিলে সিস্টেম স্বয়ংক্রিয়ভাবে আপনার ড্যাশবোর্ডে নিয়ে যাবে।',
                  'One universal sign-in for Platform Admin, Owner, Waiter, and Chef. Enter your assigned mobile number and password to open your workspace automatically.'
                )}
              </p>
            </div>

            <div className="mt-8 pt-6 border-t border-slate-800 space-y-3 text-xs sm:text-sm text-slate-300">
              <div className="flex items-center justify-between">
                <span>{bi(lang, 'পাবলিক রেজিস্ট্রেশন বন্ধ', 'Closed Account Provisioning')}</span>
                <span className="text-emerald-400 font-medium">
                  {bi(lang, 'সুরক্ষিত', 'Verified')}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>{bi(lang, 'সময় অঞ্চল ও মুদ্রা', 'Timezone & Currency')}</span>
                <span className="font-num text-white">Asia/Dhaka · BDT (৳)</span>
              </div>
              {authStatus.demoMenuSlug && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => onOpenPublicMenu(authStatus.demoMenuSlug!)}
                    className="w-full min-h-[48px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs sm:text-sm font-semibold flex items-center justify-between transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <QrCode className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>
                        {bi(lang, 'কাস্টমার QR ডিজিটাল মেনু দেখুন', 'Preview Customer Public QR Menu')}
                      </span>
                    </span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right Form Card */}
          <div className="lg:col-span-6 glass-panel rounded-3xl p-6 sm:p-9 flex flex-col justify-center">
            {authStatus.needsBootstrap ? (
              <div>
                <div className="flex items-center gap-2.5 text-emerald-700">
                  <ShieldCheck className="w-6 h-6 shrink-0" />
                  <span className="text-sm font-bold">
                    {bi(lang, 'প্রথমবার প্ল্যাটফর্ম অ্যাডমিন সেটআপ', 'First-Run Platform Admin Setup')}
                  </span>
                </div>
                <h2 className="mt-2 text-xl sm:text-2xl font-bold text-slate-900">
                  {bi(lang, 'অ্যাডমিন পাসওয়ার্ড নির্ধারণ করুন', 'Claim Platform Admin Account')}
                </h2>
                <p className="mt-1.5 text-xs sm:text-sm text-slate-600">
                  {bi(
                    lang,
                    'নিরাপত্তার জন্য কোনো ডিফল্ট পাসওয়ার্ড কোডে রাখা হয়নি। আপনার পছন্দের পাসওয়ার্ড দিয়ে প্ল্যাটফর্ম চালু করুন।',
                    'No hardcoded passwords exist in this system. Choose your Platform Admin phone and password once to activate and lock initial setup.'
                  )}
                </p>

                <form onSubmit={handleBootstrap} className="mt-5 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {bi(lang, 'অ্যাডমিনের নাম', 'Admin Name')}
                    </label>
                    <input
                      type="text"
                      required
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      className="w-full min-h-[52px] px-4 rounded-xl border border-slate-300 bg-white text-base text-slate-900 focus:outline-none focus:border-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {bi(lang, 'অ্যাডমিন মোবাইল নম্বর (+880)', 'Admin Phone Number (+880)')}
                    </label>
                    <div className="relative">
                      <Phone className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="01700000000"
                        className="w-full min-h-[52px] pl-11 pr-4 rounded-xl border border-slate-300 bg-white font-num text-base text-slate-900 focus:outline-none focus:border-slate-900"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {bi(lang, 'পাসওয়ার্ড নির্ধারণ করুন (কমপক্ষে ৬ অক্ষর)', 'Choose Password (min 6 characters)')}
                    </label>
                    <div className="relative">
                      <Lock className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full min-h-[52px] pl-11 pr-12 rounded-xl border border-slate-300 bg-white text-base text-slate-900 focus:outline-none focus:border-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
                      >
                        {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                      </button>
                    </div>
                  </div>

                  <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={seedDemo}
                      onChange={(e) => setSeedDemo(e.target.checked)}
                      className="mt-1 w-5 h-5 accent-emerald-600 rounded shrink-0"
                    />
                    <span className="text-xs sm:text-sm text-slate-700 leading-snug">
                      <strong className="text-slate-900 block">
                        {bi(
                          lang,
                          'ডেমো রেস্তোরাঁ ("ঢাকা স্পাইস কিচেন") যুক্ত করুন',
                          'Also seed Demo Restaurant ("Dhaka Spice Kitchen")'
                        )}
                      </strong>
                      {bi(
                        lang,
                        'একই পাসওয়ার্ড দিয়ে ডেমো মালিক, ২ জন ওয়েটার ও শেফ অ্যাকাউন্ট তৈরি হবে যাতে সব মডিউল সাথে সাথে পরীক্ষা করা যায়।',
                        'Creates Demo Owner, 2 Waiters, Chef, 8 tables, and 13 Bangladeshi menu items using this same password for instant testing.'
                      )}
                    </span>
                  </label>

                  {error && (
                    <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm font-medium text-rose-800">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[56px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-base font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <span>
                      {loading
                        ? bi(lang, 'সেটআপ হচ্ছে...', 'Activating Platform...')
                        : bi(lang, 'সেটআপ সম্পন্ন ও লগইন করুন', 'Complete Setup & Sign In')}
                    </span>
                    <ArrowRight className="w-5 h-5" />
                  </button>
                </form>
              </div>
            ) : (
              <div>
                <h2 className="text-2xl font-bold text-slate-900">
                  {bi(lang, 'লগইন করুন', 'Sign In')}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {bi(
                    lang,
                    'আপনার মোবাইল নম্বর এবং পাসওয়ার্ড দিন',
                    'Enter your mobile phone number and password'
                  )}
                </p>

                <form onSubmit={handleLogin} className="mt-6 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {bi(lang, 'মোবাইল নম্বর / Phone Number', 'Phone Number')}
                    </label>
                    <div className="relative">
                      <Phone className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        required
                        autoComplete="username"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="017XXXXXXXX"
                        className="w-full min-h-[56px] pl-11 pr-4 rounded-2xl border border-slate-300 bg-white font-num text-base text-slate-900 focus:outline-none focus:border-slate-900"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {bi(lang, 'পাসওয়ার্ড / Password', 'Password')}
                    </label>
                    <div className="relative">
                      <Lock className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full min-h-[56px] pl-11 pr-12 rounded-2xl border border-slate-300 bg-white text-base text-slate-900 focus:outline-none focus:border-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
                      >
                        {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                      </button>
                    </div>
                  </div>

                  {error && (
                    <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm font-medium text-rose-800">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[56px] rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-base font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <span>
                      {loading
                        ? bi(lang, 'যাচাই করা হচ্ছে...', 'Signing In...')
                        : bi(lang, 'প্রবেশ করুন / Sign In', 'Sign In')}
                    </span>
                    <ArrowRight className="w-5 h-5" />
                  </button>
                </form>

                {authStatus.demoAccounts.length > 0 && (
                  <div className="mt-7 pt-5 border-t border-slate-200">
                    <p className="text-xs font-semibold text-slate-500 mb-2.5">
                      {bi(
                        lang,
                        'ডেমো পরিবেশের মোবাইল নম্বরসমূহ (ট্যাপ করে নম্বর বসান):',
                        'Demo Environment Phone Directory (tap to fill phone):'
                      )}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {authStatus.demoAccounts.map((acc) => (
                        <button
                          key={acc.phone}
                          type="button"
                          onClick={() => setPhone(acc.phone)}
                          className={`min-h-[48px] px-3 py-2 rounded-xl border text-left transition-colors ${
                            phone === acc.phone
                              ? 'border-emerald-500 bg-emerald-50/70 text-slate-900'
                              : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <div className="text-xs font-bold truncate">
                            {bi(lang, acc.labelBn, acc.labelEn)}
                          </div>
                          <div className="text-xs font-num text-slate-500">{acc.phone}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};

interface WorkspaceSelectorProps {
  user: UserProfile;
  memberships: WorkspaceMembership[];
  lang: LanguageMode;
  onSelect: (membership: WorkspaceMembership) => void;
  onOpenAdmin?: () => void;
  onLogout: () => void;
}

export const WorkspaceSelectorScreen: React.FC<WorkspaceSelectorProps> = ({
  user,
  memberships,
  lang,
  onSelect,
  onOpenAdmin,
  onLogout,
}) => {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-xl glass-panel rounded-3xl p-6 sm:p-8">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              {bi(lang, 'রেস্তোরাঁ নির্বাচন করুন', 'Select Restaurant Workspace')}
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              {user.fullName} · <span className="font-num">{user.phone}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            {bi(lang, 'লগআউট', 'Logout')}
          </button>
        </div>

        <div className="mt-6 space-y-3">
          {user.isPlatformAdmin && onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="w-full min-h-[64px] p-4 rounded-2xl border border-slate-900 bg-slate-900 text-white flex items-center justify-between hover:bg-slate-800 transition-colors"
            >
              <div className="flex items-center gap-3.5">
                <ShieldCheck className="w-6 h-6 text-emerald-400 shrink-0" />
                <div className="text-left">
                  <div className="text-base font-bold">
                    {bi(lang, 'প্ল্যাটফর্ম অ্যাডমিন প্যানেল', 'Platform Admin Console')}
                  </div>
                  <div className="text-xs text-slate-300">
                    {bi(lang, 'সব রেস্তোরাঁ ও সাবস্ক্রিপশন পরিচালনা', 'Manage all restaurants & subscriptions')}
                  </div>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 shrink-0" />
            </button>
          )}

          {memberships.map((m) => (
            <button
              key={m.membershipId}
              type="button"
              onClick={() => onSelect(m)}
              className="w-full min-h-[68px] p-4 rounded-2xl border border-slate-200 bg-white hover:border-emerald-500 flex items-center justify-between transition-colors"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
                <div className="text-left min-w-0">
                  <div className="text-base font-bold text-slate-900 truncate">{m.restaurantName}</div>
                  <div className="text-xs text-slate-500 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>
                      {m.role === 'owner'
                        ? bi(lang, 'মালিক / Owner', 'Owner')
                        : m.role === 'waiter'
                          ? bi(lang, 'ওয়েটার / Waiter', 'Waiter')
                          : bi(lang, 'শেফ / Chef', 'Chef')}
                    </span>
                  </div>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 text-slate-400 shrink-0" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
