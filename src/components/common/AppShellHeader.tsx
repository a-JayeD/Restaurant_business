import {Building2, KeyRound, LogOut, Volume2, VolumeX, WifiOff, X} from 'lucide-react';
import React, {useState} from 'react';
import {useOnlineStatus} from '../../hooks/useOnlineStatus.ts';
import {apiFetch, setAuthToken} from '../../lib/api.ts';
import {bi} from '../../lib/i18n.ts';
import type {LanguageMode, UserProfile, WorkspaceMembership} from '../../types.ts';
import {PWAInstallButton} from './PWAInstallButton.tsx';

interface AppShellHeaderProps {
  user: UserProfile;
  activeWorkspace: WorkspaceMembership | null;
  totalWorkspaces: number;
  lang: LanguageMode;
  onChangeLang: (l: LanguageMode) => void;
  voiceEnabled: boolean;
  onToggleVoice: () => void;
  wsConnected?: boolean;
  onSwitchWorkspace?: () => void;
  onLogout: () => void;
}

export const AppShellHeader: React.FC<AppShellHeaderProps> = ({
  user,
  activeWorkspace,
  totalWorkspaces,
  lang,
  onChangeLang,
  voiceEnabled,
  onToggleVoice,
  wsConnected,
  onSwitchWorkspace,
  onLogout,
}) => {
  const isOnline = useOnlineStatus();
  const [showPwdModal, setShowPwdModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwdMsg, setPwdMsg] = useState<{type: 'ok' | 'err'; text: string} | null>(null);
  const [savingPwd, setSavingPwd] = useState(false);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    setSavingPwd(true);
    try {
      const res = await apiFetch<{ok: boolean; token: string}>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({currentPassword, newPassword}),
      });
      if (res.token) setAuthToken(res.token);
      setPwdMsg({type: 'ok', text: bi(lang, 'পাসওয়ার্ড পরিবর্তন সফল হয়েছে', 'Password updated successfully')});
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      setPwdMsg({type: 'err', text: err instanceof Error ? err.message : 'Failed'});
    } finally {
      setSavingPwd(false);
    }
  };

  return (
    <>
      {!isOnline && (
        <div className="bg-rose-600 text-white px-4 py-2 text-xs font-semibold flex items-center justify-center gap-2 no-print">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>
            {bi(
              lang,
              'ইন্টারনেট সংযোগ বিচ্ছিন্ন! সংযোগ ফিরে না আসা পর্যন্ত নতুন অর্ডার বা পেমেন্ট নিশ্চিত করবেন না।',
              'Offline! Do not confirm orders or payments until connection returns.'
            )}
          </span>
        </div>
      )}

      <header className="sticky top-0 z-30 glass-bar border-b border-slate-200/90 px-4 sm:px-6 h-14 flex items-center justify-between gap-4 no-print">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            RasoiOS
          </span>
          {activeWorkspace && (
            <>
              <span className="text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="text-sm font-semibold text-slate-700 truncate max-w-[160px] sm:max-w-xs">
                {activeWorkspace.restaurantName}
              </span>
            </>
          )}
          {activeWorkspace && wsConnected === false && isOnline && (
            <span className="text-xs text-amber-700 whitespace-nowrap hidden sm:inline">
              · {bi(lang, 'লাইভ সংযোগ পুনঃস্থাপন হচ্ছে...', 'Reconnecting live feed...')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Segmented Language Control */}
          <div className="hidden md:flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200/70">
            {(
              [
                ['bn_en', 'বাং+EN'],
                ['bn', 'বাংলা'],
                ['en', 'EN'],
              ] as const
            ).map(([code, label]) => (
              <button
                key={code}
                type="button"
                onClick={() => onChangeLang(code)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  lang === code ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Mobile compact language cycle button */}
          <button
            type="button"
            onClick={() =>
              onChangeLang(lang === 'bn_en' ? 'bn' : lang === 'bn' ? 'en' : 'bn_en')
            }
            className="md:hidden min-h-[44px] px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 whitespace-nowrap"
            title="Switch Language"
          >
            {lang === 'bn_en' ? 'বাং+EN' : lang === 'bn' ? 'বাংলা' : 'EN'}
          </button>

          {/* Optional Bangla/English Voice Assistance Toggle */}
          <button
            type="button"
            onClick={onToggleVoice}
            className={`min-h-[44px] min-w-[44px] px-2.5 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              voiceEnabled
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
            }`}
            title={bi(lang, 'ভয়েস সহায়তা চালু/বন্ধ', 'Toggle Voice Assistance')}
          >
            {voiceEnabled ? <Volume2 className="w-4 h-4 shrink-0" /> : <VolumeX className="w-4 h-4 shrink-0" />}
            <span className="hidden lg:inline">{bi(lang, 'ভয়েস', 'Voice')}</span>
          </button>

          <PWAInstallButton lang={lang} />

          {totalWorkspaces > 1 && onSwitchWorkspace && (
            <button
              type="button"
              onClick={onSwitchWorkspace}
              className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Building2 className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">{bi(lang, 'রেস্তোরাঁ বদল', 'Switch')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setPwdMsg(null);
              setShowPwdModal(true);
            }}
            className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1.5 whitespace-nowrap"
            title={user.fullName}
          >
            <KeyRound className="w-4 h-4 shrink-0" />
            <span className="hidden xl:inline max-w-[110px] truncate">{user.fullName}</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="min-h-[44px] px-3 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">{bi(lang, 'লগআউট', 'Logout')}</span>
          </button>
        </div>
      </header>

      {showPwdModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 border border-slate-200 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {bi(lang, 'অ্যাকাউন্ট ও পাসওয়ার্ড পরিবর্তন', 'Account & Password Change')}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {user.fullName} · <span className="font-num">{user.phone}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPwdModal(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePasswordChange} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {bi(lang, 'বর্তমান পাসওয়ার্ড', 'Current Password')}
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {bi(lang, 'নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)', 'New Password (min 6 chars)')}
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-slate-900"
                />
              </div>

              {pwdMsg && (
                <div
                  className={`p-3 rounded-xl text-xs font-medium ${
                    pwdMsg.type === 'ok'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border border-rose-200'
                  }`}
                >
                  {pwdMsg.text}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPwdModal(false)}
                  className="min-h-[48px] px-4 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700"
                >
                  {bi(lang, 'বাতিল', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={savingPwd}
                  className="min-h-[48px] px-5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50"
                >
                  {savingPwd ? bi(lang, 'সংরক্ষণ হচ্ছে...', 'Saving...') : bi(lang, 'পাসওয়ার্ড আপডেট', 'Update Password')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
