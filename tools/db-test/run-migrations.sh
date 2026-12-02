#!/bin/bash
(pg_ctlcluster 16 main start 2>&1 || service postgresql start) >/dev/null; sleep 3
su postgres -c "dropdb --if-exists adith_test; createdb adith_test; psql -q -d adith_test -v ON_ERROR_STOP=1 -f /tmp/stub.sql" 2>&1 | grep -E "ERROR" | head -3
cd /home/claude/adith/adith/supabase/migrations
for f in *.sql; do out=$(su postgres -c "psql -q -d adith_test -v ON_ERROR_STOP=1 -1 -f $PWD/$f" 2>&1); rc=$?; if [ $rc -ne 0 ]; then echo "FAIL $f"; echo "$out" | grep -E "ERROR|LINE|DETAIL|HINT" | head -6; exit 1; else echo "ok   $f"; fi; done
