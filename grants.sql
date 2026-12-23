-- Gives the dashboard's database user access to the tables its pages use, and nothing more.
-- Run it on the bot's database as the user that owns the tables (the one in the bot's DATABASE_URL).
-- It finds the dashboard's user by itself: whoever was already allowed to write to guild_prefixes.
-- Update and restart the bot first, because it creates its newer tables when it starts.
-- Safe to run more than once.
DO $$
DECLARE
  t record;
  r record;
  users int := 0;
BEGIN
  FOR r IN
    SELECT DISTINCT g.grantee FROM information_schema.role_table_grants g
    JOIN pg_tables p ON p.schemaname = g.table_schema AND p.tablename = g.table_name
    WHERE g.table_schema = 'public' AND g.table_name = 'guild_prefixes' AND g.privilege_type = 'INSERT'
      AND g.grantee NOT IN (p.tableowner, 'PUBLIC')
  LOOP
    users := users + 1;
    FOR t IN SELECT * FROM (VALUES
      ('filter_global_exempts', 'SELECT, INSERT, DELETE'),
      ('mod_warnings', 'SELECT, DELETE'),
      ('warn_punishments', 'SELECT, INSERT, UPDATE, DELETE'),
      ('giveaways', 'SELECT, UPDATE'),
      ('goodbye_messages', 'SELECT, INSERT, UPDATE, DELETE'),
      ('log_channels', 'SELECT, INSERT, DELETE'),
      ('log_ignores', 'SELECT, INSERT, DELETE'),
      ('autoreacts', 'SELECT, INSERT, DELETE'),
      ('autoreact_users', 'SELECT, INSERT, DELETE'),
      ('disabled_commands', 'SELECT, INSERT, DELETE'),
      ('counting_config', 'SELECT, INSERT, UPDATE, DELETE'),
      ('bump_reminders', 'SELECT, INSERT, UPDATE, DELETE'),
      ('invite_tracker_config', 'SELECT, INSERT, UPDATE'),
      ('invite_rewards', 'SELECT, INSERT, UPDATE, DELETE'),
      ('invite_joins', 'SELECT')
    ) AS x(name, rights)
    LOOP
      IF to_regclass('public.' || t.name) IS NULL THEN
        RAISE WARNING 'table % does not exist yet, skipped. Restart the bot, then run this again', t.name;
      ELSE
        EXECUTE format('GRANT %s ON public.%I TO %I', t.rights, t.name, r.grantee);
      END IF;
    END LOOP;
    RAISE NOTICE 'access given to %', r.grantee;
  END LOOP;
  IF users = 0 THEN
    RAISE EXCEPTION 'could not find the dashboard user, nothing was changed';
  END IF;
END $$;
