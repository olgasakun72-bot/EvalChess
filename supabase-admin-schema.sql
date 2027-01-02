-- EvalChess global administrator access.
-- Apply with the Supabase SQL editor or a Supabase migration runner.
-- The table has no direct client policies: only the RPC functions below can
-- read or change it, and those functions check the caller's admin role.

CREATE TABLE IF NOT EXISTS public.evalchess_admin_users (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

ALTER TABLE public.evalchess_admin_users ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.evalchess_admin_users FROM PUBLIC, anon, authenticated;

-- Returns only a boolean; it never exposes the admin table or another user's data.
CREATE OR REPLACE FUNCTION public.evalchess_is_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.evalchess_admin_users AS admins
    WHERE admins.user_id = auth.uid()
  );
$function$;

-- Admin-only roster for the access-management screen.
CREATE OR REPLACE FUNCTION public.evalchess_list_admins()
RETURNS TABLE (
  user_id UUID,
  email TEXT,
  created_at TIMESTAMP WITH TIME ZONE
)
LANGUAGE PLPGSQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
  IF NOT public.evalchess_is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
    SELECT admins.user_id, users.email::text, admins.created_at
    FROM public.evalchess_admin_users AS admins
    JOIN auth.users AS users ON users.id = admins.user_id
    ORDER BY admins.created_at, admins.user_id;
END;
$function$;

-- Grant access to an existing Supabase Auth user by email.
CREATE OR REPLACE FUNCTION public.evalchess_grant_admin(admin_email TEXT)
RETURNS BOOLEAN
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  target_id UUID;
BEGIN
  IF NOT public.evalchess_is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  SELECT users.id INTO target_id
  FROM auth.users AS users
  WHERE lower(users.email) = lower(btrim(admin_email))
  LIMIT 1;

  IF target_id IS NULL THEN
    RAISE EXCEPTION 'No Supabase user has this email' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.evalchess_admin_users (user_id)
  VALUES (target_id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN TRUE;
END;
$function$;

-- Revoke access, but never leave the project without an administrator.
CREATE OR REPLACE FUNCTION public.evalchess_revoke_admin(admin_email TEXT)
RETURNS BOOLEAN
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  target_id UUID;
BEGIN
  IF NOT public.evalchess_is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  SELECT users.id INTO target_id
  FROM auth.users AS users
  WHERE lower(users.email) = lower(btrim(admin_email))
  LIMIT 1;

  IF target_id IS NULL THEN
    RAISE EXCEPTION 'No Supabase user has this email' USING ERRCODE = 'P0002';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.evalchess_admin_users
    WHERE user_id = target_id
  ) THEN
    RETURN FALSE;
  END IF;

  IF (SELECT COUNT(*) FROM public.evalchess_admin_users) <= 1 THEN
    RAISE EXCEPTION 'Cannot revoke the last administrator' USING ERRCODE = 'P0001';
  END IF;

  DELETE FROM public.evalchess_admin_users
  WHERE user_id = target_id;

  RETURN TRUE;
END;
$function$;

-- Functions are executable by clients, but direct table access is not.
REVOKE ALL ON FUNCTION public.evalchess_is_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.evalchess_list_admins() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.evalchess_grant_admin(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.evalchess_revoke_admin(TEXT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.evalchess_is_admin() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.evalchess_list_admins() TO authenticated;
GRANT EXECUTE ON FUNCTION public.evalchess_grant_admin(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.evalchess_revoke_admin(TEXT) TO authenticated;
