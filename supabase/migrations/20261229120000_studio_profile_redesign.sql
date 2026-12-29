ALTER TABLE public.studios
  ADD COLUMN IF NOT EXISTS photo_url text,
  ADD COLUMN IF NOT EXISTS social_links text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS hosts jsonb NOT NULL DEFAULT '[]'::jsonb;

GRANT SELECT (photo_url, social_links, hosts) ON public.studios TO anon, authenticated;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'studio-photos',
  'studio-photos',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Studio photos are publicly readable" ON storage.objects;
CREATE POLICY "Studio photos are publicly readable"
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'studio-photos');

DROP POLICY IF EXISTS "Studio owners can upload studio photos" ON storage.objects;
CREATE POLICY "Studio owners can upload studio photos"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'studio-photos'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

DROP POLICY IF EXISTS "Studio owners can update studio photos" ON storage.objects;
CREATE POLICY "Studio owners can update studio photos"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'studio-photos'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  )
  WITH CHECK (
    bucket_id = 'studio-photos'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

DROP POLICY IF EXISTS "Studio owners can delete studio photos" ON storage.objects;
CREATE POLICY "Studio owners can delete studio photos"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'studio-photos'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );
