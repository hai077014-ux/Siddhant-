import { CuteLampAuthLayout } from './CuteLampAuthLayout';
import { OwnerAuthForm } from './OwnerAuthForm';
import { t, type Language } from '../utils/i18n';

interface OwnerLoginProps {
  language: Language;
  onSelectLanguage: (lang: Language) => void;
  ownerSetupRequired: boolean;
  instituteName: string;
  lampStateIndex: number;
  onToggleLamp: () => void;
  onBack: () => void;
  onSwitchParent: () => void;
  onOpenCalculator: () => void;
  onAuthenticated: (token: string, username: string) => void;
  onSetupComplete: () => void;
}

export function OwnerLogin({
  language,
  onSelectLanguage,
  ownerSetupRequired,
  instituteName,
  lampStateIndex,
  onToggleLamp,
  onBack,
  onSwitchParent,
  onOpenCalculator,
  onAuthenticated,
  onSetupComplete,
}: OwnerLoginProps) {
  return (
    <CuteLampAuthLayout
      instituteName={instituteName}
      language={language}
      onSelectLanguage={onSelectLanguage}
      lampStateIndex={lampStateIndex}
      onToggleLamp={onToggleLamp}
      onBack={onBack}
      onOpenCalculator={onOpenCalculator}
      activeNavPortal="owner"
      onSelectOwnerPortal={() => {}}
      onSelectParentPortal={onSwitchParent}
    >
      <div className="space-y-6">
        <div className="text-center space-y-1.5">
          <h1 className="font-display text-[1.95rem] sm:text-[2.05rem] font-semibold tracking-tight text-white leading-tight">
            {ownerSetupRequired ? 'Owner Account Setup' : 'Welcome Back'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            {t(language, 'ownerLoginTitle')} · {instituteName || t(language, 'brandName')}
          </p>
        </div>

        <OwnerAuthForm
          language={language}
          ownerSetupRequired={ownerSetupRequired}
          instituteName={instituteName}
          onAuthenticated={onAuthenticated}
          onSetupComplete={onSetupComplete}
        />

        <div className="text-center">
          <button
            type="button"
            onClick={onSwitchParent}
            className="text-xs sm:text-sm text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            {t(language, 'parentPortalBtn')}
          </button>
        </div>
      </div>
    </CuteLampAuthLayout>
  );
}
