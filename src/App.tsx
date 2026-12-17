import {AlertCircle, LogOut, RefreshCw} from 'lucide-react';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {registerSW} from 'virtual:pwa-register';
import {AdminDashboard} from './components/admin/AdminDashboard.tsx';
import {UniversalLoginScreen, WorkspaceSelectorScreen} from './components/auth/AuthScreens.tsx';
import {ChefDashboard} from './components/chef/ChefDashboard.tsx';
import {AppShellHeader} from './components/common/AppShellHeader.tsx';
import {PublicMenuPage} from './components/menu/PublicMenuView.tsx';
import {OwnerDashboard} from './components/owner/OwnerDashboard.tsx';
import {WaiterDashboard} from './components/waiter/WaiterDashboard.tsx';
import {apiFetch, setAuthToken} from './lib/api.ts';
import {bi} from './lib/i18n.ts';
import type {
  AuthSessionResponse,
  AuthStatusResponse,
  LanguageMode,
  WorkspaceMembership,
} from './types.ts';

function extractPublicMenuSlug(pathname: string, search: string): string | null {
  const pathMatch = pathname.match(/^\/menu\/([^/?#]+)\/?$/);
  if (pathMatch && pathMatch[1]) {
    try {
      return decodeURIComponent(pathMatch[1]);
    } catch {
      return pathMatch[1];
    }
  }
  const params = new URLSearchParams(search);
  const querySlug = params.get('menu');
  return querySlug ? querySlug.trim() : null;
}

const DEFAULT_AUTH_STATUS: AuthStatusResponse = {
  needsBootstrap: false,
  envAdminConfigured: false,
  demoAccounts: [],
  demoMenuSlug: null,
};

export default function App() {
  const [lang, setLang] = useState<LanguageMode>('bn_en');
  const [voiceEnabled, setVoiceEnabled] = useState(false);

  // Lightweight SPA URL state for /menu/:slug vs authenticated app shell
  const [route, setRoute] = useState(() => ({
    pathname: window.location.pathname,
    search: window.location.search,
  }));
  const [navigatedFromApp, setNavigatedFromApp] = useState(false);

  // Auth & workspace state
  const [booting, setBooting] = useState(true);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse>(DEFAULT_AUTH_STATUS);
  const [session, setSession] = useState<AuthSessionResponse | null>(null);
  const [viewMode, setViewMode] = useState<'admin' | 'restaurant' | 'selector' | 'no_workspace'>(
    'selector'
  );
  const [selectedMembership, setSelectedMembership] = useState<WorkspaceMembership | null>(null);
  const [wsConnected, setWsConnected] = useState<boolean | undefined>(undefined);

  // Service worker update notification
  const [swNeedRefresh, setSwNeedRefresh] = useState(false);
  const updateSwRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);

  useEffect(() => {
    const updateSW = registerSW({
      onNeedRefresh() {
        setSwNeedRefresh(true);
      },
    });
    updateSwRef.current = updateSW;
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute({
        pathname: window.location.pathname,
        search: window.location.search,
      });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTo = useCallback((nextPath: string, fromInternal = false) => {
    window.history.pushState({}, '', nextPath);
    const url = new URL(nextPath, window.location.origin);
    setNavigatedFromApp(fromInternal);
    setRoute({
      pathname: url.pathname,
      search: url.search,
    });
    window.scrollTo({top: 0, behavior: 'smooth'});
  }, []);

  const publicMenuSlug = useMemo(
    () => extractPublicMenuSlug(route.pathname, route.search),
    [route.pathname, route.search]
  );

  const applyAuthenticatedSession = useCallback((nextSession: AuthSessionResponse) => {
    setAuthToken(nextSession.token);
    setSession(nextSession);

    const validMemberships = nextSession.memberships.filter(
      (m) => m.status === 'active' && m.restaurantStatus === 'active'
    );

    if (nextSession.user.isPlatformAdmin) {
      setSelectedMembership(null);
      setViewMode('admin');
      return;
    }

    if (validMemberships.length === 1) {
      setSelectedMembership(validMemberships[0]);
      setViewMode('restaurant');
      return;
    }

    if (validMemberships.length > 1) {
      setSelectedMembership(null);
      setViewMode('selector');
      return;
    }

    setSelectedMembership(null);
    setViewMode('no_workspace');
  }, []);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const status = await apiFetch<AuthStatusResponse>('/api/auth/status');
      setAuthStatus(status);
    } catch {
      // Keep default fallback when offline
    }
  }, []);

  useEffect(() => {
    let active = true;
    const initializeAuth = async () => {
      await refreshAuthStatus();
      try {
        const restored = await apiFetch<AuthSessionResponse>('/api/auth/me');
        if (active && restored?.user) {
          applyAuthenticatedSession(restored);
        }
      } catch {
        // Not logged in yet; stay on login screen
      } finally {
        if (active) setBooting(false);
      }
    };
    initializeAuth();
    return () => {
      active = false;
    };
  }, [applyAuthenticatedSession, refreshAuthStatus]);

  const handleLogout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', {method: 'POST'});
    } catch {
      // Always clear local memory state even if network fails
    }
    setAuthToken(null);
    setSession(null);
    setSelectedMembership(null);
    setWsConnected(undefined);
    await refreshAuthStatus();
  }, [refreshAuthStatus]);

  const handleOpenPublicMenu = useCallback(
    (slug: string) => {
      navigateTo(`/menu/${encodeURIComponent(slug)}`, true);
    },
    [navigateTo]
  );

  // 1. Public Unauthenticated Customer QR Menu Route (/menu/:slug)
  if (publicMenuSlug) {
    return (
      <>
        <PublicMenuPage
          slug={publicMenuSlug}
          lang={lang}
          onChangeLang={setLang}
          onBackToStaffLogin={navigatedFromApp ? () => navigateTo('/', false) : undefined}
        />
        {swNeedRefresh && (
          <SwUpdateToast
            lang={lang}
            onReload={() => updateSwRef.current?.(true)}
            onDismiss={() => setSwNeedRefresh(false)}
          />
        )}
      </>
    );
  }

  // 2. Initial Session Boot Loader
  if (booting) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="text-xl font-bold tracking-tight text-slate-900">RasoiOS</div>
          <p className="text-xs font-medium text-slate-500">
            {bi(lang, 'সিস্টেম প্রস্তুত হচ্ছে...', 'Initializing workspace...')}
          </p>
        </div>
      </div>
    );
  }

  // 3. Unauthenticated Universal Login / First-Run Platform Admin Bootstrap
  if (!session) {
    return (
      <>
        <UniversalLoginScreen
          authStatus={authStatus}
          lang={lang}
          onChangeLang={setLang}
          onAuthenticated={applyAuthenticatedSession}
          onRefreshAuthStatus={refreshAuthStatus}
          onOpenPublicMenu={handleOpenPublicMenu}
        />
        {swNeedRefresh && (
          <SwUpdateToast
            lang={lang}
            onReload={() => updateSwRef.current?.(true)}
            onDismiss={() => setSwNeedRefresh(false)}
          />
        )}
      </>
    );
  }

  const activeMemberships = session.memberships.filter(
    (m) => m.status === 'active' && m.restaurantStatus === 'active'
  );
  const totalWorkspaces = (session.user.isPlatformAdmin ? 1 : 0) + activeMemberships.length;

  // 4. Multi-Restaurant Workspace Selector
  if (viewMode === 'selector') {
    return (
      <WorkspaceSelectorScreen
        user={session.user}
        memberships={activeMemberships}
        lang={lang}
        onSelect={(membership) => {
          setSelectedMembership(membership);
          setWsConnected(undefined);
          setViewMode('restaurant');
        }}
        onOpenAdmin={
          session.user.isPlatformAdmin
            ? () => {
                setSelectedMembership(null);
                setWsConnected(undefined);
                setViewMode('admin');
              }
            : undefined
        }
        onLogout={handleLogout}
      />
    );
  }

  // 5. No Active Workspace Fallback (e.g. restaurant suspended or staff deactivated)
  if (viewMode === 'no_workspace' || (viewMode === 'restaurant' && !selectedMembership)) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
        <div className="max-w-md w-full rounded-3xl bg-white border border-slate-200 p-7 shadow-sm space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">
            {bi(
              lang,
              'কোনো সক্রিয় রেস্তোরাঁ ওয়ার্কস্পেস পাওয়া যায়নি',
              'No Active Restaurant Workspace Found'
            )}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            {bi(
              lang,
              'আপনার রেস্তোরাঁ বর্তমানে সাময়িকভাবে নিষ্ক্রিয় অথবা আপনার স্টাফ অ্যাক্সেস বন্ধ করা হয়েছে। বিস্তারিত জানতে মালিক বা প্ল্যাটফর্ম অ্যাডমিনের সাথে যোগাযোগ করুন।',
              'Your restaurant is currently inactive or your staff membership has been disabled. Please contact the restaurant owner or platform administrator.'
            )}
          </p>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full min-h-[48px] rounded-2xl bg-slate-900 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-slate-800"
          >
            <LogOut className="w-4 h-4" />
            <span>{bi(lang, 'লগআউট করুন', 'Sign Out')}</span>
          </button>
        </div>
      </div>
    );
  }

  // 6. Authenticated Role Shell (Platform Admin, Owner, Waiter, Chef)
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col text-slate-900">
      <AppShellHeader
        user={session.user}
        activeWorkspace={viewMode === 'restaurant' ? selectedMembership : null}
        totalWorkspaces={totalWorkspaces}
        lang={lang}
        onChangeLang={setLang}
        voiceEnabled={voiceEnabled}
        onToggleVoice={() => setVoiceEnabled((v) => !v)}
        wsConnected={viewMode === 'restaurant' ? wsConnected : undefined}
        onSwitchWorkspace={totalWorkspaces > 1 ? () => setViewMode('selector') : undefined}
        onLogout={handleLogout}
      />

      <main className="flex-1">
        {viewMode === 'admin' && session.user.isPlatformAdmin && (
          <AdminDashboard lang={lang} onOpenPublicMenu={handleOpenPublicMenu} />
        )}

        {viewMode === 'restaurant' && selectedMembership?.role === 'owner' && (
          <OwnerDashboard
            key={selectedMembership.restaurantId}
            restaurantId={selectedMembership.restaurantId}
            lang={lang}
            onOpenPublicMenu={handleOpenPublicMenu}
            onWsStatusChange={setWsConnected}
          />
        )}

        {viewMode === 'restaurant' && selectedMembership?.role === 'waiter' && (
          <WaiterDashboard
            key={selectedMembership.restaurantId}
            restaurantId={selectedMembership.restaurantId}
            lang={lang}
            voiceEnabled={voiceEnabled}
            onWsStatusChange={setWsConnected}
          />
        )}

        {viewMode === 'restaurant' && selectedMembership?.role === 'chef' && (
          <ChefDashboard
            key={selectedMembership.restaurantId}
            restaurantId={selectedMembership.restaurantId}
            lang={lang}
            voiceEnabled={voiceEnabled}
            onWsStatusChange={setWsConnected}
          />
        )}
      </main>

      {swNeedRefresh && (
        <SwUpdateToast
          lang={lang}
          onReload={() => updateSwRef.current?.(true)}
          onDismiss={() => setSwNeedRefresh(false)}
        />
      )}
    </div>
  );
}

interface SwUpdateToastProps {
  lang: LanguageMode;
  onReload: () => void;
  onDismiss: () => void;
}

const SwUpdateToast: React.FC<SwUpdateToastProps> = ({lang, onReload, onDismiss}) => (
  <div className="fixed bottom-4 right-4 z-50 max-w-sm rounded-2xl bg-slate-900 text-white p-4 shadow-xl border border-slate-700 flex items-center gap-3 no-print">
    <RefreshCw className="w-5 h-5 text-emerald-400 shrink-0" />
    <div className="text-xs leading-snug flex-1">
      <div className="font-bold">
        {bi(lang, 'নতুন আপডেট প্রস্তুত', 'App Update Available')}
      </div>
      <div className="text-slate-300 mt-0.5">
        {bi(lang, 'সর্বশেষ সংস্করণ লোড করতে রিফ্রেশ করুন।', 'Reload to apply the latest version.')}
      </div>
    </div>
    <div className="flex items-center gap-1.5 shrink-0">
      <button
        type="button"
        onClick={onDismiss}
        className="min-h-[36px] px-2.5 rounded-xl text-xs font-medium text-slate-300 hover:text-white"
      >
        {bi(lang, 'পরে', 'Later')}
      </button>
      <button
        type="button"
        onClick={onReload}
        className="min-h-[36px] px-3 rounded-xl bg-emerald-500 text-slate-950 text-xs font-bold hover:bg-emerald-400"
      >
        {bi(lang, 'রিফ্রেশ', 'Reload')}
      </button>
    </div>
  </div>
);
