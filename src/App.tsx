import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { BioluminescentOverlay } from './components/BioluminescentOverlay';
import { IntroSplashScreen } from './components/IntroSplashScreen';
import { ReferenceButtonSystem } from './components/ReferenceButtonSystem';
import { WelcomePage } from './components/WelcomePage';
import { apiRequest } from './utils/api';
import type { Language } from './utils/i18n';
import { getNextLampStateIndex, isLampContentVisible } from './utils/lampTheme';

// Code-split heavy views so the initial Welcome / Login screen loads rapidly on Android 4G/3G
const loadOwnerDashboard = () =>
  import('./components/OwnerDashboard').then((m) => ({ default: m.OwnerDashboard }));
const loadParentDashboard = () =>
  import('./components/ParentDashboard').then((m) => ({ default: m.ParentDashboard }));
const loadFinancialCalculator = () =>
  import('./components/FinancialCalculator').then((m) => ({ default: m.FinancialCalculator }));
const loadOwnerLogin = () =>
  import('./components/OwnerLogin').then((m) => ({ default: m.OwnerLogin }));
const loadParentLogin = () =>
  import('./components/ParentLogin').then((m) => ({ default: m.ParentLogin }));

const OwnerDashboard = lazy(loadOwnerDashboard);
const ParentDashboard = lazy(loadParentDashboard);
const FinancialCalculator = lazy(loadFinancialCalculator);
const OwnerLogin = lazy(loadOwnerLogin);
const ParentLogin = lazy(loadParentLogin);

type AppView =
  | 'welcome'
  | 'calculator'
  | 'parent_login'
  | 'parent_dashboard'
  | 'owner_login'
  | 'owner_dashboard';

function ViewTransitionLoader({ darkMode }: { darkMode: boolean }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`min-h-screen w-full flex flex-col items-center justify-center gap-3 px-6 transition-opacity duration-200 ${
        darkMode ? 'bg-[#050811] text-slate-200' : 'bg-[#F6F7FB] text-slate-800'
      }`}
    >
      <div className="w-9 h-9 rounded-full border-2 border-sky-400/25 border-t-sky-400 animate-spin" />
      <p className="text-xs font-medium tracking-wide opacity-75">Loading…</p>
    </div>
  );
}

export default function App() {
  const [language, setLanguage] = useState<Language>(() => {
    const saved = window.localStorage.getItem('vidyasetu_lang');
    if (saved === 'hi' || saved === 'en' || saved === 'bho' || saved === 'mai') return saved;
    return 'hi';
  });

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = window.localStorage.getItem('vidyasetu_theme');
    return saved ? saved === 'dark' : true;
  });

  const [lampStateIndex, setLampStateIndex] = useState<number>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('panel') === 'owner' || params.get('tool') === 'calculator') {
      return 1;
    }
    return 0;
  });
  const handleToggleLamp = useCallback(() => {
    setLampStateIndex((prev) => getNextLampStateIndex(prev));
  }, []);

  const [view, setView] = useState<AppView>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('panel') === 'owner') return 'owner_login';
    if (params.get('tool') === 'calculator') return 'calculator';
    if (params.get('autostart') === '1') return 'welcome';
    return 'welcome';
  });

  const [showIntro, setShowIntro] = useState<boolean>(false);

  const handleIntroComplete = useCallback(() => {
    setShowIntro(false);
  }, []);

  const [instituteName, setInstituteName] = useState('विद्यासेतु कोचिंग संस्थान');
  const [ownerSetupRequired, setOwnerSetupRequired] = useState(false);

  // Tokens are strictly held in React memory (never localStorage/sessionStorage)
  const [parentSession, setParentSession] = useState<{ token: string; mobile: string } | null>(null);
  const [ownerSession, setOwnerSession] = useState<{ token: string; username: string } | null>(null);

  const loadPublicConfig = useCallback(async () => {
    try {
      const cfg = await apiRequest<{
        instituteName: string;
        ownerSetupRequired: boolean;
      }>('/api/public/config', { cacheTtlMs: 30_000 });
      if (cfg.instituteName) setInstituteName(cfg.instituteName);
      setOwnerSetupRequired(cfg.ownerSetupRequired);
    } catch {
      // keep safe defaults while server initializes
    }
  }, []);

  useEffect(() => {
    loadPublicConfig();
  }, [loadPublicConfig]);

  // Proactively warm up the next likely dashboard chunk during browser idle time
  // so Login -> Dashboard navigation feels instantaneous without stalling first paint.
  useEffect(() => {
    const scheduleIdle = (cb: () => void) => {
      const win = globalThis as typeof globalThis & {
        requestIdleCallback?: (fn: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      };
      if (typeof win.requestIdleCallback === 'function') {
        const id = win.requestIdleCallback(cb, { timeout: 2500 });
        return () => win.cancelIdleCallback?.(id);
      }
      const id = globalThis.setTimeout(cb, 1200);
      return () => globalThis.clearTimeout(id);
    };

    if (view === 'parent_login') {
      return scheduleIdle(() => {
        void loadParentDashboard();
      });
    }
    if (view === 'owner_login') {
      return scheduleIdle(() => {
        void loadOwnerDashboard();
      });
    }
    if (view === 'welcome' && !showIntro) {
      return scheduleIdle(() => {
        void loadParentDashboard();
        void loadOwnerDashboard();
      });
    }
    return undefined;
  }, [view, showIntro]);

  useEffect(() => {
    window.localStorage.setItem('vidyasetu_lang', language);
    document.documentElement.lang = language === 'en' ? 'en' : 'hi';
  }, [language]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      window.localStorage.setItem('vidyasetu_theme', 'dark');
    } else {
      root.classList.remove('dark');
      window.localStorage.setItem('vidyasetu_theme', 'light');
    }
  }, [darkMode]);

  const toggleDarkMode = useCallback(() => setDarkMode((prev) => !prev), []);

  const handleParentLogout = useCallback(() => {
    setParentSession(null);
    setView('welcome');
  }, []);

  const handleOwnerLogout = useCallback(() => {
    setOwnerSession(null);
    setView('welcome');
  }, []);

  const handleSettingsUpdated = useCallback((name: string) => {
    setInstituteName(name);
  }, []);

  const handleOwnerCredentialsUpdated = useCallback((token: string, username: string) => {
    setOwnerSession({ token, username });
  }, []);

  const handleSetupComplete = useCallback(() => {
    setOwnerSetupRequired(false);
  }, []);

  const handleOwnerAuthenticated = useCallback((token: string, username: string) => {
    setOwnerSession({ token, username });
    setView('owner_dashboard');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleParentAuthenticated = useCallback((token: string, mobile: string) => {
    setParentSession({ token, mobile });
    setView('parent_dashboard');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const openWelcome = useCallback(() => setView('welcome'), []);
  const openParentLogin = useCallback(() => setView('parent_login'), []);
  const openOwnerLogin = useCallback(() => setView('owner_login'), []);
  const openCalculator = useCallback(() => setView('calculator'), []);

  let activeView: ReactNode;
  if (view === 'parent_dashboard' && parentSession) {
    activeView = (
      <ParentDashboard
        token={parentSession.token}
        mobile={parentSession.mobile}
        language={language}
        onSelectLanguage={setLanguage}
        darkMode={darkMode}
        onToggleDarkMode={toggleDarkMode}
        onLogout={handleParentLogout}
      />
    );
  } else if (view === 'owner_dashboard' && ownerSession) {
    activeView = (
      <OwnerDashboard
        token={ownerSession.token}
        ownerUsername={ownerSession.username}
        language={language}
        onSelectLanguage={setLanguage}
        darkMode={darkMode}
        onToggleDarkMode={toggleDarkMode}
        onSettingsUpdated={handleSettingsUpdated}
        onCredentialsUpdated={handleOwnerCredentialsUpdated}
        onLogout={handleOwnerLogout}
      />
    );
  } else if (view === 'parent_login') {
    activeView = (
      <ParentLogin
        language={language}
        onSelectLanguage={setLanguage}
        instituteName={instituteName}
        lampStateIndex={lampStateIndex}
        onToggleLamp={handleToggleLamp}
        onBack={openWelcome}
        onSwitchOwner={openOwnerLogin}
        onOpenCalculator={openCalculator}
        onAuthenticated={handleParentAuthenticated}
      />
    );
  } else if (view === 'owner_login') {
    activeView = (
      <OwnerLogin
        language={language}
        onSelectLanguage={setLanguage}
        ownerSetupRequired={ownerSetupRequired}
        instituteName={instituteName}
        lampStateIndex={lampStateIndex}
        onToggleLamp={handleToggleLamp}
        onBack={openWelcome}
        onSwitchParent={openParentLogin}
        onOpenCalculator={openCalculator}
        onSetupComplete={handleSetupComplete}
        onAuthenticated={handleOwnerAuthenticated}
      />
    );
  } else if (view === 'calculator') {
    activeView = (
      <FinancialCalculator
        standalone
        language={language}
        onSelectLanguage={setLanguage}
        darkMode={darkMode}
        onToggleDarkMode={toggleDarkMode}
        instituteName={instituteName}
        onBack={openWelcome}
      />
    );
  } else {
    activeView = (
      <>
        {showIntro && <IntroSplashScreen onComplete={handleIntroComplete} />}
        <WelcomePage
          language={language}
          onSelectLanguage={setLanguage}
          instituteName={instituteName}
          ownerSetupRequired={ownerSetupRequired}
          lampStateIndex={lampStateIndex}
          onToggleLamp={handleToggleLamp}
          onSetupComplete={handleSetupComplete}
          onContinueParent={openParentLogin}
          onOpenOwnerLogin={openOwnerLogin}
          onOpenCalculator={openCalculator}
          onOwnerAuthenticated={handleOwnerAuthenticated}
          onParentAuthenticated={handleParentAuthenticated}
        />
      </>
    );
  }

  const isLampOn = isLampContentVisible(lampStateIndex);
  const isAuthLampView =
    view === 'welcome' || view === 'parent_login' || view === 'owner_login';

  return (
    <>
      <Suspense fallback={<ViewTransitionLoader darkMode={isAuthLampView ? true : darkMode} />}>
        <div key={view} className="view-transition-enter">
          {activeView}
        </div>
      </Suspense>
      {isLampOn && <BioluminescentOverlay darkMode={isAuthLampView ? true : darkMode} />}
      <ReferenceButtonSystem />
    </>
  );
}
