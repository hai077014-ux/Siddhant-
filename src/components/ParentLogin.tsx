import { CuteLampAuthLayout } from './CuteLampAuthLayout';
import { ParentAuthForm } from './ParentAuthForm';
import { t, type Language } from '../utils/i18n';

interface ParentLoginProps {
  language: Language;
  onSelectLanguage: (lang: Language) => void;
  onBack: () => void;
  onSwitchOwner: () => void;
  onOpenCalculator: () => void;
  onAuthenticated: (token: string, mobile: string) => void;
  instituteName: string;
  lampStateIndex: number;
  onToggleLamp: () => void;
}

export function ParentLogin({
  language,
  onSelectLanguage,
  onBack,
  onSwitchOwner,
  onOpenCalculator,
  onAuthenticated,
  instituteName,
  lampStateIndex,
  onToggleLamp,
}: ParentLoginProps) {
  return (
    <CuteLampAuthLayout
      instituteName={instituteName}
      language={language}
      onSelectLanguage={onSelectLanguage}
      lampStateIndex={lampStateIndex}
      onToggleLamp={onToggleLamp}
      onBack={onBack}
      onOpenCalculator={onOpenCalculator}
      activeNavPortal="parent"
      onSelectOwnerPortal={onSwitchOwner}
      onSelectParentPortal={() => {}}
    >
      <div className="space-y-6">
        <div className="text-center space-y-1.5">
          <h1 className="font-display text-[1.95rem] sm:text-[2.05rem] font-semibold tracking-tight text-white leading-tight">
            {t(language, 'parentLoginTitle')}
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            {t(language, 'parentLoginSubtitle')}
          </p>
        </div>

        <ParentAuthForm language={language} onAuthenticated={onAuthenticated} />

        <div className="text-center">
          <button
            type="button"
            onClick={onSwitchOwner}
            className="text-xs sm:text-sm text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            {t(language, 'ownerPortalBtn')}
          </button>
        </div>
      </div>
    </CuteLampAuthLayout>
  );
}
