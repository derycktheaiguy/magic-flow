#!/bin/sh
# Creates the login role the app connects as. It is not the table owner and
# cannot bypass RLS, so tenant isolation is enforced by the database.
set -e
psql -v ON_ERROR_STOP=1 -v app_pw="$APP_DB_PASSWORD" --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
CREATE ROLE mf_app NOLOGIN;
SELECT format('CREATE ROLE magicflow_app LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD %L IN ROLE mf_app', :'app_pw') \gexec
SQL
