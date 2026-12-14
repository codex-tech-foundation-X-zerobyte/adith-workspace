# Database tests (real Postgres, no Supabase account needed)

Checks that every migration applies and that the access rules behave. Needs Postgres 16 on the machine (`apt-get install postgresql`).

1. `run-migrations.sh` builds a test database with `supabase-stand-in.sql` (stand-ins for Supabase's auth and storage parts) and applies every migration in order.
2. `psql -d adith_test -f oauth-test.sql`, then `monitor-presentation-test.sql`, then `finance-test.sql`: each line says what is expected; lines marked "(expect error)" must fail.
3. `oauth-e2e.js`: with `rest-stand-in.js` (run as the postgres user, port 54321) and the website started with `NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321`, walks the whole AI sign-in flow through the real routes.

Last run (2 Dec 2026): all 24 migrations apply; OAuth, monitor, live presentation and finance rules all behaved as expected. Not covered: migrations against a real Supabase project, and the browser consent page with a real sign-in.
