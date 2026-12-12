-- #331: the receiver of a Static PromptPay QR, decoded from the QR at upload, replaces the typed PromptPay ID
-- as the Slip Check receiver. Additive only: nullable columns and constraints that existing rows satisfy
-- (both columns are null), so the live frontend, which writes only promptpay_id, keeps working.

alter table public.listings
  add column if not exists promptpay_target_type text,
  add column if not exists promptpay_target text;

alter table public.studios
  add column if not exists default_promptpay_target_type text,
  add column if not exists default_promptpay_target text;

alter table public.listings
  drop constraint if exists listings_promptpay_target_valid;
alter table public.listings
  add constraint listings_promptpay_target_valid
  check (
    (promptpay_target_type is null and promptpay_target is null)
    or (
      promptpay_target_type is not null
      and promptpay_target is not null
      and (
        (promptpay_target_type = 'phone' and promptpay_target ~ '^0[0-9]{9}$')
        or (promptpay_target_type = 'national_id' and promptpay_target ~ '^[0-9]{13}$')
        or (promptpay_target_type = 'ewallet' and promptpay_target ~ '^[0-9]{15}$')
        or (
          promptpay_target_type = 'biller'
          and length(promptpay_target) between 1 and 20
        )
      )
    )
  );

alter table public.studios
  drop constraint if exists studios_default_promptpay_target_valid;
alter table public.studios
  add constraint studios_default_promptpay_target_valid
  check (
    (default_promptpay_target_type is null and default_promptpay_target is null)
    or (
      default_promptpay_target_type is not null
      and default_promptpay_target is not null
      and (
        (default_promptpay_target_type = 'phone' and default_promptpay_target ~ '^0[0-9]{9}$')
        or (default_promptpay_target_type = 'national_id' and default_promptpay_target ~ '^[0-9]{13}$')
        or (default_promptpay_target_type = 'ewallet' and default_promptpay_target ~ '^[0-9]{15}$')
        or (
          default_promptpay_target_type = 'biller'
          and length(default_promptpay_target) between 1 and 20
        )
      )
    )
  );

grant select (default_promptpay_target_type, default_promptpay_target)
  on public.studios to anon, authenticated;
