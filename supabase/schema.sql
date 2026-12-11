-- ============================================================================
-- VendorChain — Supabase PostgreSQL Schema, Views, Storage, and RLS Policies
-- ============================================================================
-- Tables and view match the live VendorChain Supabase definitions:
--   profiles, vendors, products, submissions, purchases, pipeline_runs,
--   and view submission_summary.
--
-- Note: RLS policies and the auth.users -> public.profiles trigger below
-- represent the application access model expected by portal/ and backend/
-- (backend/server.js uses SUPABASE_SERVICE_ROLE_KEY to bypass RLS for admin
-- and customer cross-table lookups). Review before applying to production.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ── 1. TABLES ───────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.profiles (
  id         uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role       text NOT NULL DEFAULT 'customer' CHECK (role IN ('admin', 'vendor', 'customer')),
  full_name  text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.vendors (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id         uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  company_name       text NOT NULL,
  company_email      text NOT NULL,
  certificate_status text NOT NULL DEFAULT 'pending' CHECK (certificate_status IN ('pending', 'approved', 'rejected')),
  blockchain_tx_id   text,
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.products (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id        uuid REFERENCES public.vendors(id) ON DELETE CASCADE,
  name             text NOT NULL,
  description      text,
  version          text NOT NULL,
  price            numeric NOT NULL DEFAULT 0,
  status           text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'compliant', 'non_compliant')),
  sbom_url         text,
  blockchain_tx_id text,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.submissions (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id         uuid REFERENCES public.products(id) ON DELETE CASCADE,
  vendor_id          uuid REFERENCES public.vendors(id) ON DELETE CASCADE,
  sbom_url           text,
  bundle_url         text,
  sbom_hash          text,
  opa_result         text,
  blockchain_tx_id   text,
  opa_denial_reasons text[],
  risk_level         text DEFAULT 'unknown',
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.purchases (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id      uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  product_id       uuid REFERENCES public.products(id) ON DELETE RESTRICT,
  amount           numeric NOT NULL,
  blockchain_tx_id text,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.pipeline_runs (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  commit_sha       text NOT NULL,
  branch           text,
  sbom_hash        text,
  opa_result       text,
  risk_level       text,
  status           text,
  blockchain_tx_id text,
  created_at       timestamptz NOT NULL DEFAULT now()
);

-- ── 2. VIEWS ────────────────────────────────────────────────────────────────

CREATE OR REPLACE VIEW public.submission_summary AS
SELECT
  s.id,
  s.created_at,
  s.sbom_hash,
  s.opa_result,
  s.risk_level,
  s.opa_denial_reasons,
  s.blockchain_tx_id,
  p.name    AS product_name,
  p.version AS product_version,
  v.company_name AS vendor_company
FROM public.submissions s
LEFT JOIN public.products p ON p.id = s.product_id
LEFT JOIN public.vendors  v ON v.id = s.vendor_id;

-- ── 3. AUTH TRIGGER (Auto-create profile on signup) ─────────────────────────

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, role, full_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'role', 'customer'),
    NEW.raw_user_meta_data ->> 'full_name'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- ── 4. STORAGE BUCKET ───────────────────────────────────────────────────────

INSERT INTO storage.buckets (id, name, public)
VALUES ('product-files', 'product-files', false)
ON CONFLICT (id) DO NOTHING;

-- ── 5. ROW LEVEL SECURITY (RLS) ─────────────────────────────────────────────

ALTER TABLE public.profiles      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendors       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchases     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pipeline_runs ENABLE ROW LEVEL SECURITY;

-- Profiles: users can read, insert, and update their own profile row
DROP POLICY IF EXISTS "profiles_self_select" ON public.profiles;
CREATE POLICY "profiles_self_select"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_self_insert" ON public.profiles;
CREATE POLICY "profiles_self_insert"
  ON public.profiles FOR INSERT
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_self_update" ON public.profiles;
CREATE POLICY "profiles_self_update"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Vendors: owners can manage their vendor row; admins can view all
DROP POLICY IF EXISTS "vendors_owner_or_admin_select" ON public.vendors;
CREATE POLICY "vendors_owner_or_admin_select"
  ON public.vendors FOR SELECT
  USING (
    profile_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "vendors_owner_insert" ON public.vendors;
CREATE POLICY "vendors_owner_insert"
  ON public.vendors FOR INSERT
  WITH CHECK (profile_id = auth.uid());

-- Products: vendors manage own products; approved/compliant products are readable
DROP POLICY IF EXISTS "products_select_verified_or_owner" ON public.products;
CREATE POLICY "products_select_verified_or_owner"
  ON public.products FOR SELECT
  USING (
    status IN ('approved', 'compliant')
    OR vendor_id IN (SELECT id FROM public.vendors WHERE profile_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "products_vendor_insert" ON public.products;
CREATE POLICY "products_vendor_insert"
  ON public.products FOR INSERT
  WITH CHECK (
    vendor_id IN (SELECT id FROM public.vendors WHERE profile_id = auth.uid())
  );

DROP POLICY IF EXISTS "products_vendor_update" ON public.products;
CREATE POLICY "products_vendor_update"
  ON public.products FOR UPDATE
  USING (
    vendor_id IN (SELECT id FROM public.vendors WHERE profile_id = auth.uid())
  );

-- Submissions: vendors see and insert their own submissions
DROP POLICY IF EXISTS "submissions_vendor_select" ON public.submissions;
CREATE POLICY "submissions_vendor_select"
  ON public.submissions FOR SELECT
  USING (
    vendor_id IN (SELECT id FROM public.vendors WHERE profile_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "submissions_vendor_insert" ON public.submissions;
CREATE POLICY "submissions_vendor_insert"
  ON public.submissions FOR INSERT
  WITH CHECK (
    vendor_id IN (SELECT id FROM public.vendors WHERE profile_id = auth.uid())
  );

-- Purchases: customers read and insert their own purchases
DROP POLICY IF EXISTS "purchases_customer_select" ON public.purchases;
CREATE POLICY "purchases_customer_select"
  ON public.purchases FOR SELECT
  USING (customer_id = auth.uid());

DROP POLICY IF EXISTS "purchases_customer_insert" ON public.purchases;
CREATE POLICY "purchases_customer_insert"
  ON public.purchases FOR INSERT
  WITH CHECK (customer_id = auth.uid());

-- Pipeline runs: authenticated read (writes performed by CI service-role key)
DROP POLICY IF EXISTS "pipeline_runs_auth_select" ON public.pipeline_runs;
CREATE POLICY "pipeline_runs_auth_select"
  ON public.pipeline_runs FOR SELECT
  USING (auth.role() = 'authenticated');

-- Storage (product-files): authenticated users manage files under their own <uid>/ folder
DROP POLICY IF EXISTS "product_files_owner_insert" ON storage.objects;
CREATE POLICY "product_files_owner_insert"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'product-files'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "product_files_owner_select" ON storage.objects;
CREATE POLICY "product_files_owner_select"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'product-files'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid() AND p.role = 'admin'
      )
    )
  );
