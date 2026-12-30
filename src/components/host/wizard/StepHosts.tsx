import { useState } from 'react';
import { Check, Plus, User } from 'lucide-react';
import type { StudioHostMember } from '../../../../shared/types';
import { useHostListingTranslation } from '../../../i18n/useHostListingTranslation';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from '../useListingForm';
import { AddHostSheet } from './AddHostSheet';

export interface StepHostsProps {
  form: ListingFormApi;
  hosts: StudioHostMember[];
  userId: string;
  onAddHost: (
    member: Omit<StudioHostMember, 'id' | 'isOwner'>,
  ) => Promise<{ error: string | null }>;
  isAddingHost?: boolean;
}

export function StepHosts({
  form,
  hosts,
  userId,
  onAddHost,
  isAddingHost = false,
}: StepHostsProps) {
  const { t } = useHostListingTranslation();
  const [sheetOpen, setSheetOpen] = useState(false);

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-col gap-1 rounded-[8px] bg-slate-50 p-3">
        <h2 className="gs-title text-[24px] leading-none text-foreground">
          {t('wizard.hosts.title')}
        </h2>
        <p className="text-[12px] leading-snug text-muted-foreground">
          {t('wizard.hosts.subtitle')}
        </p>
      </div>

      <div className="flex flex-col gap-4">
        <p className="text-[14px] font-medium leading-[18px] text-foreground">
          {t('wizard.hosts.sectionLabel')}
        </p>

        <form.Field name="hostIds">
          {(field) => {
            const selectedIds = field.state.value;
            const error = fieldError(field.state.meta.errors);

            const toggleHost = (hostId: string) => {
              const next = selectedIds.includes(hostId)
                ? selectedIds.filter((id) => id !== hostId)
                : [...selectedIds, hostId];
              field.setValue(next, { dontValidate: true });
              if (next.length > 0) clearListingErrors(form, 'hostIds');
            };

            return (
              <div className="flex flex-col gap-2">
                {hosts.length === 0 ? (
                  <p className="text-[13px] leading-relaxed text-muted-foreground">
                    {t('wizard.hosts.emptyHint')}
                  </p>
                ) : (
                  <div
                    role="group"
                    aria-label={t('wizard.hosts.sectionLabel')}
                    className="flex flex-col gap-2"
                  >
                    {hosts.map((host) => {
                      const checked = selectedIds.includes(host.id);
                      return (
                        <label
                          key={host.id}
                          className="flex min-h-[44px] cursor-pointer items-center gap-4"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleHost(host.id)}
                            className="peer sr-only"
                          />
                          <span
                            aria-hidden="true"
                            className={`flex size-[20px] shrink-0 items-center justify-center rounded-[6px] transition peer-focus-visible:ring-2 peer-focus-visible:ring-ink peer-focus-visible:ring-offset-2 ${
                              checked
                                ? 'border-2 border-success-foreground bg-emerald-50'
                                : 'border-[1.5px] border-muted-foreground bg-card'
                            }`}
                          >
                            {checked && (
                              <Check
                                size={14}
                                strokeWidth={3}
                                className="text-success-foreground"
                              />
                            )}
                          </span>

                          <div className="flex min-w-0 flex-1 items-center gap-2">
                            <div className="flex size-[44px] shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary">
                              {host.photoUrl?.trim() ? (
                                <img
                                  src={host.photoUrl}
                                  alt=""
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <User
                                  size={20}
                                  className="text-muted-foreground"
                                  aria-hidden="true"
                                />
                              )}
                            </div>
                            <span className="truncate text-[14px] font-semibold leading-5 text-foreground">
                              {host.name}
                              {host.isOwner
                                ? ` ${t('wizard.hosts.ownerSuffix')}`
                                : ''}
                            </span>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}

                {error && (
                  <p
                    role="alert"
                    data-field-error
                    className="text-[12px] font-medium text-destructive"
                  >
                    {error}
                  </p>
                )}
              </div>
            );
          }}
        </form.Field>

        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          disabled={isAddingHost}
          className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 self-start rounded-[24px] py-1 text-[14px] font-bold uppercase tracking-[0.08em] text-success-foreground transition hover:opacity-80 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45"
        >
          <Plus size={20} strokeWidth={2.5} aria-hidden="true" />
          <span>{t('wizard.hosts.addHost')}</span>
        </button>
      </div>

      <AddHostSheet
        open={sheetOpen}
        userId={userId}
        isSubmitting={isAddingHost}
        onClose={() => setSheetOpen(false)}
        onSubmit={onAddHost}
      />
    </section>
  );
}
