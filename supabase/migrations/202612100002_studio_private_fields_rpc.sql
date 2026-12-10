-- #178: owners and admins read private Host Verification fields through this RPC,
-- so a later migration can revoke those columns from table-wide SELECT without breaking the live frontend.
create or replace function public.get_studio_private_fields(p_studio_ids uuid[])
returns table (
  studio_id uuid,
  verification_link text,
  verification_note text,
  verification_documents jsonb,
  rejection_note text
)
language sql
security definer
stable
set search_path = public
as $$
  select
    s.id,
    s.verification_link,
    s.verification_note,
    s.verification_documents,
    s.rejection_note
  from public.studios s
  where s.id = any(p_studio_ids)
    and (s.owner_id = auth.uid() or public.is_admin());
$$;

-- Supabase grants EXECUTE to anon directly, so revoking from public alone leaves it callable.
revoke all on function public.get_studio_private_fields(uuid[]) from public, anon;
grant execute on function public.get_studio_private_fields(uuid[]) to authenticated;
