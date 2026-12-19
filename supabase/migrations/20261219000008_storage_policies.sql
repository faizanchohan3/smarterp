-- SECURITY FIX for file storage (product images, logos, customer/supplier photos…).
-- Found: anyone without login could LIST every file in the buckets (e.g. all
-- customer photos). This replaces every storage policy with:
--   * listing / reading through the API: logged-in users only.
--     (Images still show everywhere: public buckets serve files by their
--      /object/public/ URL without these policies.)
--   * uploading: logged-in users only, images only, max 5 MB.
--     Exception: shop-logos also accepts uploads before login, because the
--     signup form uploads the shop logo before the account exists.
--   * replacing / deleting a file: only whoever uploaded it, or the super admin.
-- Needs 20261219000007_lock_down_rls.sql (_is_super_admin) first.

-- Drop every existing policy on storage objects (they were all app-made).
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN SELECT policyname FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects', r.policyname);
  END LOOP;
END;
$$;

CREATE POLICY "App files: logged-in can list/read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id IN ('product-images', 'shop-logos', 'customer-photos', 'supplier-photos',
                       'job-card-photos', 'design-reference', 'uploads'));

CREATE POLICY "App files: logged-in can upload" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id IN ('product-images', 'shop-logos', 'customer-photos', 'supplier-photos',
                            'job-card-photos', 'design-reference', 'uploads'));

-- Signup form uploads the logo before the account exists.
CREATE POLICY "Shop logo upload at signup" ON storage.objects
  FOR INSERT TO anon
  WITH CHECK (bucket_id = 'shop-logos');

CREATE POLICY "App files: uploader or super admin can replace" ON storage.objects
  FOR UPDATE TO authenticated
  USING (owner = auth.uid() OR public._is_super_admin())
  WITH CHECK (owner = auth.uid() OR public._is_super_admin());

CREATE POLICY "App files: uploader or super admin can delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (owner = auth.uid() OR public._is_super_admin());

-- Images only, 5 MB max, so the open logo upload can't be used to store junk.
UPDATE storage.buckets
   SET file_size_limit = 5 * 1024 * 1024,
       allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif']
 WHERE id IN ('product-images', 'shop-logos', 'customer-photos', 'supplier-photos',
              'job-card-photos', 'design-reference', 'uploads');

-- Show what is now in place (bucket settings + policies).
SELECT id AS bucket, public, file_size_limit, allowed_mime_types FROM storage.buckets ORDER BY id;
