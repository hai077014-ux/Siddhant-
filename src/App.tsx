import { useCallback, useEffect, useState } from 'react';
import { FinancialCalculator } from './components/FinancialCalculator';
import { IntroSplashScreen } from './components/IntroSplashScreen';
import { OwnerDashboard } from './components/OwnerDashboard';
import { OwnerLogin } from './components/OwnerLogin';
import { ParentDashboard } from './components/ParentDashboard';
import { ParentLogin } from './components/ParentLogin';
import { WelcomePage } from './components/WelcomePage';
import { apiRequest } from './utils/api';
import type { Language } from './utils/i18n';

type AppView =
  | 'welcome'
  | 'calculator'
  | 'parent_login'
  | 'parent_dashboard'
  | 'owner_login'
  | 'owner_dashboard';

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

  const [view, setView] = useState<AppView>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('panel') === 'owner') return 'owner_login';
    if (params.get('tool') === 'calculator') return 'calculator';
    if (params.get('autostart') === '1') return 'parent_login';
    return 'welcome';
  });

  const [showIntro, setShowIntro] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    if (
      params.get('panel') === 'owner' ||
      params.get('tool') === 'calculator' ||
      params.get('autostart') === '1'
    ) {
      return false;
    }
    return true;
  });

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
      }>('/api/public/config');
      if (cfg.instituteName) setInstituteName(cfg.instituteName);
      setOwnerSetupRequired(cfg.ownerSetupRequired);
    } catch {
      // keep safe defaults while server initializes
    }
  }, []);

  useEffect(() => {
    loadPublicConfig();
  }, [loadPublicConfig]);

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

  if (view === 'parent_dashboard' && parentSession) {
    return (
      <ParentDashboard
        token={parentSession.token}
        mobile={parentSession.mobile}
        language={language}
        onSelectLanguage={setLanguage}
        darkMode={darkMode}
        onToggleDarkMode={toggleDarkMode}
        onLogout={() => {
          setParentSession(null);
          setView('welcome');
        }}
      />
    );
  }

  if (view === 'owner_dashboard' && ownerSession) {
    return (
      <OwnerDashboard
        token={ownerSession.token}
        ownerUsername={ownerSession.username}
        language={language}
        onSelectLanguage={setLanguage}
        darkMode={darkMode}
        onToggleDarkMode={toggleDarkMode}
        onSettingsUpdated={(name) => setInstituteName(name)}
        onCredentialsUpdated={(token, username) => setOwnerSession({ token, username })}
        onLogout={() => {
          setOwnerSession(null);
          setView('welcome');
        }}
      />
    );
  }

  if (view === 'parent_login') {
    return (
      <ParentLogin
        language={language}
        onSelectLanguage={setLanguage}
        instituteName={instituteName}
        onBack={() => setView('welcome')}
        onSwitchOwner={() => setView('owner_login')}
        onAuthenticated={(token, mobile) => {
          setParentSession({ token, mobile });
          setView('parent_dashboard');
        }}
      />
    );
  }

  if (view === 'owner_login') {
    return (
      <OwnerLogin
        language={language}
        ownerSetupRequired={ownerSetupRequired}
        instituteName={instituteName}
        onBack={() => setView('welcome')}
        onSetupComplete={() => setOwnerSetupRequired(false)}
        onAuthenticated={(token, username) => {
          setOwnerSession({ token, username });
          setView('owner_dashboard');
        }}
      />
    );
  }

  if (view === 'calculator') {
    return (
      <FinancialCalculator
        standalone
        language={language}
        onSelectLanguage={setLanguage}
        darkMode={darkMode}
        onToggleDarkMode={toggleDarkMode}
        instituteName={instituteName}
        onBack={() => setView('welcome')}
      />
    );
  }

  return (
    <>
      {showIntro && <IntroSplashScreen onComplete={handleIntroComplete} />}
      <WelcomePage
        language={language}
        onSelectLanguage={setLanguage}
        instituteName={instituteName}
        darkMode={darkMode}
        onToggleDarkMode={toggleDarkMode}
        onContinueParent={() => setView('parent_login')}
        onOpenOwnerLogin={() => setView('owner_login')}
        onOpenCalculator={() => setView('calculator')}
      />
    </>
  );
}
