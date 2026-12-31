-- These two only refuse a change; fixing where they look for names keeps Supabase's own security check quiet
do $x$ declare f regprocedure; begin for f in select oid::regprocedure from pg_proc where pronamespace = 'app'::regnamespace and proname in ('frozen', 'log_kept') loop execute format('alter function %s set search_path = %L', f, ''); end loop; end $x$;
