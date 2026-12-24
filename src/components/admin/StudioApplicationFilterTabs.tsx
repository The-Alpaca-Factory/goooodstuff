import { useAdminTranslation } from '../../i18n/useAdminTranslation';
import type { StudioVerificationStatus } from '../../lib/supabase';

interface FilterTab {
  id: StudioVerificationStatus;
  label: string;
  count: number | null;
}

interface StudioApplicationFilterTabsProps {
  tabs: FilterTab[];
  filter: StudioVerificationStatus;
  onChange: (filter: StudioVerificationStatus) => void;
}

export function StudioApplicationFilterTabs({
  tabs,
  filter,
  onChange,
}: StudioApplicationFilterTabsProps) {
  const { t } = useAdminTranslation();

  return (
    <div className="shrink-0 px-5 pb-3 pt-1">
      <div
        className="grid grid-cols-3 rounded-full border border-border bg-white p-1"
        role="tablist"
        aria-label={t('filterLabel')}
      >
        {tabs.map(({ id, label, count }) => {
          const active = filter === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(id)}
              className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-full border py-2 text-[13px] font-bold transition [&:lang(th)]:flex-col [&:lang(th)]:gap-0.5 [&:lang(th)]:text-[11.5px] ${
                active
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <span>{label}</span>
              <span
                className={`inline-flex min-w-[1.25rem] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none ${
                  active
                    ? 'bg-brand text-brand-foreground'
                    : 'bg-secondary text-foreground'
                }`}
              >
                {count ?? '–'}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
