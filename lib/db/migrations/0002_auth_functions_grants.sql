-- Auth runs before a tenant is known, so it goes through narrow security
-- definer functions. The app role has no direct access to auth_users or sessions.
-- RLS is enabled (not forced): the app role is never the table owner, and the
-- definer functions below run as the owner so they can resolve a login.


GRANT USAGE ON SCHEMA app TO mf_app;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO mf_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON organizations, profiles, app_settings, custom_field_defs TO mf_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON audit_log TO mf_app;
--> statement-breakpoint
REVOKE ALL ON auth_users, sessions FROM mf_app;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO mf_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.current_org(), app.current_profile(), app.current_user_role() TO mf_app;
--> statement-breakpoint

CREATE FUNCTION app.install_is_empty() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
  AS $$ SELECT NOT EXISTS (SELECT 1 FROM organizations) $$;
--> statement-breakpoint

-- First-run setup: creates the first organization and its owner. Refuses once
-- any organization exists.
CREATE FUNCTION app.bootstrap_install(
  p_org_name text, p_slug text, p_email text, p_full_name text, p_password_hash text
) RETURNS TABLE (organization_id uuid, profile_id uuid)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
  AS $$
DECLARE v_org uuid; v_user uuid;
BEGIN
  LOCK TABLE organizations IN EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM organizations) THEN
    RAISE EXCEPTION 'install already set up' USING ERRCODE = '42501';
  END IF;
  INSERT INTO organizations (name, slug) VALUES (p_org_name, p_slug) RETURNING id INTO v_org;
  INSERT INTO auth_users (email, password_hash) VALUES (lower(p_email), p_password_hash) RETURNING id INTO v_user;
  INSERT INTO profiles (id, organization_id, email, full_name, role)
    VALUES (v_user, v_org, lower(p_email), p_full_name, 'owner');
  INSERT INTO app_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  INSERT INTO audit_log (organization_id, actor_id, action, entity_type, entity_id)
    VALUES (v_org, v_user, 'install.bootstrap', 'organization', v_org::text);
  RETURN QUERY SELECT v_org, v_user;
END $$;
--> statement-breakpoint

CREATE FUNCTION app.login_lookup(p_email text)
  RETURNS TABLE (profile_id uuid, organization_id uuid, password_hash text, is_active boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
  AS $$
    SELECT p.id, p.organization_id, u.password_hash, p.is_active
    FROM auth_users u JOIN profiles p ON p.id = u.id
    WHERE u.email = lower(p_email)
  $$;
--> statement-breakpoint

CREATE FUNCTION app.create_session(p_token_hash text, p_profile_id uuid, p_expires_at timestamptz)
  RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public
  AS $$
    INSERT INTO sessions (token_hash, profile_id, organization_id, expires_at)
    SELECT p_token_hash, p.id, p.organization_id, p_expires_at
    FROM profiles p WHERE p.id = p_profile_id AND p.is_active;
    UPDATE profiles SET last_seen_at = now() WHERE id = p_profile_id;
  $$;
--> statement-breakpoint

CREATE FUNCTION app.resolve_session(p_token_hash text)
  RETURNS TABLE (profile_id uuid, organization_id uuid, role text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
  AS $$
    SELECT p.id, p.organization_id, p.role::text
    FROM sessions s JOIN profiles p ON p.id = s.profile_id
    WHERE s.token_hash = p_token_hash AND s.expires_at > now() AND p.is_active
  $$;
--> statement-breakpoint

CREATE FUNCTION app.delete_session(p_token_hash text) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public
  AS $$ DELETE FROM sessions WHERE token_hash = p_token_hash $$;
--> statement-breakpoint

-- Adds a user to the caller's organization. Only owners and admins may call it,
-- and only an owner may create another owner.
CREATE FUNCTION app.create_user(p_email text, p_full_name text, p_role user_role, p_password_hash text)
  RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
  AS $$
DECLARE v_user uuid; v_org uuid := app.current_org(); v_caller text := app.current_user_role();
BEGIN
  IF v_org IS NULL OR v_caller NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_role = 'owner' AND v_caller <> 'owner' THEN
    RAISE EXCEPTION 'only an owner can add an owner' USING ERRCODE = '42501';
  END IF;
  INSERT INTO auth_users (email, password_hash) VALUES (lower(p_email), p_password_hash) RETURNING id INTO v_user;
  INSERT INTO profiles (id, organization_id, email, full_name, role)
    VALUES (v_user, v_org, lower(p_email), p_full_name, p_role);
  RETURN v_user;
END $$;
--> statement-breakpoint

REVOKE EXECUTE ON FUNCTION app.install_is_empty(), app.bootstrap_install(text, text, text, text, text),
  app.login_lookup(text), app.create_session(text, uuid, timestamptz), app.resolve_session(text),
  app.delete_session(text), app.create_user(text, text, user_role, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.install_is_empty(), app.bootstrap_install(text, text, text, text, text),
  app.login_lookup(text), app.create_session(text, uuid, timestamptz), app.resolve_session(text),
  app.delete_session(text), app.create_user(text, text, user_role, text) TO mf_app;
