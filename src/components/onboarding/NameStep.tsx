import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowRight } from 'lucide-react';
import type { ExistingAccountAction } from '../../hooks/useExistingAccount';
import { useAccountTranslation } from '../../i18n/useAccountTranslation';

export interface NameStepProps {
  name: string;
  onChangeName: (name: string) => void;
  onContinue: () => void;
  loginHref?: string;
  // Replaces the log-in link: a signed-in User who follows it comes straight back
  existingAccount?: ExistingAccountAction;
}

export function NameStep({
  name,
  onChangeName,
  onContinue,
  loginHref = '/login',
  existingAccount,
}: NameStepProps) {
  const { t } = useAccountTranslation();
  // The delete of this User may still be running, and it ends on the login page
  const canContinue = name.trim().length > 0 && !existingAccount?.pending;

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!canContinue) return;
    onContinue();
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex-1 overflow-y-auto px-6 pb-6 pt-4">
        <h1 className="gs-title text-[36px] leading-[1.05] text-foreground">
          {t('name.title')}
        </h1>
        <p className="mt-2 text-[14px] leading-[1.45] text-muted-foreground">
          {t('name.subtitle')}
        </p>

        <div className="mt-6">
          <label
            htmlFor="onboarding-name"
            className="mb-2 block text-[14px] font-bold text-foreground"
          >
            {t('name.label')}
          </label>
          <input
            id="onboarding-name"
            type="text"
            autoComplete="name"
            autoFocus
            value={name}
            onChange={(e) => onChangeName(e.target.value)}
            placeholder={t('name.placeholder')}
            className="h-14 w-full rounded-2xl border border-border bg-card px-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none"
          />
        </div>
      </div>

      <div className="shrink-0 border-t border-border/70 bg-background px-6 pb-10 pt-4">
        <button
          type="submit"
          disabled={!canContinue}
          className={`gs-btn w-full ${
            canContinue
              ? 'bg-[var(--brand)] text-[var(--brand-foreground)] shadow-[0_7px_14px_rgba(0,220,60,0.18)] hover:opacity-95'
              : 'bg-border text-muted-foreground opacity-100!'
          }`}
        >
          <span>{t('role.continue')}</span>
          <ArrowRight size={18} strokeWidth={2.3} aria-hidden="true" />
        </button>

        {existingAccount ? (
          <>
            <button
              type="button"
              disabled={existingAccount.pending}
              onClick={existingAccount.start}
              className="mt-3 min-h-11 w-full cursor-pointer text-[16px] font-bold text-foreground transition hover:opacity-75 disabled:cursor-wait disabled:opacity-60"
            >
              {t(
                existingAccount.pending
                  ? 'existingAccount.working'
                  : 'existingAccount.action',
              )}
            </button>
            {existingAccount.error && (
              <p
                role="alert"
                className="mt-2 flex items-start justify-center gap-2 text-[12.5px] font-medium leading-snug text-destructive"
              >
                <AlertCircle
                  size={15}
                  className="mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  {t(
                    existingAccount.error === 'user_not_empty'
                      ? 'existingAccount.notEmpty'
                      : 'existingAccount.failed',
                  )}
                </span>
              </p>
            )}
          </>
        ) : (
          <p className="mt-3 flex items-center justify-center gap-2 text-center text-[14px] text-muted-foreground">
            <span>{t('role.haveAccount')}</span>
            <Link
              to={loginHref}
              className="text-[16px] font-bold text-foreground transition hover:opacity-75"
            >
              {t('login.logIn')}
            </Link>
          </p>
        )}
      </div>
    </form>
  );
}
