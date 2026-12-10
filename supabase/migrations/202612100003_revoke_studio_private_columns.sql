-- #178: RLS filters rows, not columns, so column grants keep the private Host Verification fields
-- (verification_link, verification_note, verification_documents, rejection_note) away from anon and non-owners.
-- Owners and admins read them through get_studio_private_fields(). A new public column must be added to this grant.
revoke select on public.studios from anon, authenticated;

grant select (
  id,
  owner_id,
  name,
  bio,
  primary_neighborhood,
  teaching_categories,
  custom_categories,
  verification_status,
  verified_at,
  created_at,
  updated_at
) on public.studios to anon, authenticated;
