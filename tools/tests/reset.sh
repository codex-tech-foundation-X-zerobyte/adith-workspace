su postgres -c "psql -q -c 'drop database if exists t' -c 'create database t'"
su postgres -c "psql -q -d t -f /tmp/stub.sql"
for f in /home/claude/adith/supabase/migrations/*.sql /home/claude/adith/supabase/seed.sql; do su postgres -c "psql -q -v ON_ERROR_STOP=1 -d t -f $f" 2>&1 | head -3; done
