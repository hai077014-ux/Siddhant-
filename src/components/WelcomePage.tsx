import { useState } from 'react';
import { CuteLampAuthLayout } from './CuteLampAuthLayout';
import { OwnerAuthForm } from './OwnerAuthForm';
import { ParentAuthForm } from './ParentAuthForm';
import { t, type Language } from '../utils/i18n';

interface WelcomePageProps {
  language: Language;
  onSelectLanguage: (lang: Language) => void;
  onContinueParent: () => void;
  onOpenOwnerLogin: () => void;
  onOpenCalculator: () => void;
  onOwnerAuthenticated: (token: string, username: string) => void;
  onParentAuthenticated: (token: string, mobile: string) => void;
  ownerSetupRequired: boolean;
  onSetupComplete: () => void;
  instituteName: string;
  lampStateIndex: number;
  onToggleLamp: () => void;
}

export function WelcomePage({
  language,
  onSelectLanguage,
  onOpenCalculator,
  onOwnerAuthenticated,
  onParentAuthenticated,
  ownerSetupRequired,
  onSetupComplete,
  instituteName,
  lampStateIndex,
  onToggleLamp,
}: WelcomePageProps) {
  const [activePortal, setActivePortal] = useState<'owner' | 'parent'>('owner');

  return (
    <CuteLampAuthLayout
      instituteName={instituteName}
      language={language}
      onSelectLanguage={onSelectLanguage}
      lampStateIndex={lampStateIndex}
      onToggleLamp={onToggleLamp}
      onOpenCalculator={onOpenCalculator}
    >
      <div className="space-y-6">
        <div className="text-center space-y-1.5">
          <h1 className="font-display text-[1.95rem] sm:text-[2.05rem] font-semibold tracking-tight text-white leading-tight">
            Welcome Back
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            {instituteName || t(language, 'brandName')}
          </p>
        </div>

        {/* Clean segmented switcher between Owner Login & Parent/Student OTP Login */}
        <div
          role="tablist"
          aria-label="Select login portal"
          className="grid grid-cols-2 gap-2.5 p-1.5 rounded-2xl bg-[#11161d] border border-white/[0.08]"
        >
          <button
            type="button"
            role="tab"
            data-ref-btn="create"
            aria-selected={activePortal === 'owner'}
            onClick={() => setActivePortal('owner')}
            className={`min-h-[42px] px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg border transition-colors whitespace-nowrap truncate cursor-pointer ${
              activePortal === 'owner'
                ? 'lamp-tab-active'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            {language === 'en' ? 'Owner Login' : 'संचालक लॉगिन'}
          </button>
          <button
            type="button"
            role="tab"
            data-ref-btn="continue"
            aria-selected={activePortal === 'parent'}
            onClick={() => setActivePortal('parent')}
            className={`min-h-[42px] px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg border transition-colors whitespace-nowrap truncate cursor-pointer ${
              activePortal === 'parent'
                ? 'lamp-tab-active'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            {language === 'en' ? 'Parent / Student' : 'अभिभावक / छात्र'}
          </button>
        </div>

        {activePortal === 'owner' ? (
          <OwnerAuthForm
            language={language}
            ownerSetupRequired={ownerSetupRequired}
            instituteName={instituteName}
            onAuthenticated={onOwnerAuthenticated}
            onSetupComplete={onSetupComplete}
          />
        ) : (
          <ParentAuthForm language={language} onAuthenticated={onParentAuthenticated} />
        )}
      </div>
    </CuteLampAuthLayout>
  );
}
