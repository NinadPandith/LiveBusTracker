-- Assertion helpers used by the other test files.
create schema tests;
grant usage on schema tests to anon, authenticated, service_role;

create function tests.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is not true then
    raise exception 'FAILED: %', msg;
  end if;
  raise notice 'ok - %', msg;
end $$;

-- Passes when the SQL raises an error (optionally matching a pattern).
create function tests.throws(sql text, msg text, pattern text default null) returns void
language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    if pattern is not null and sqlerrm !~* pattern then
      raise exception 'FAILED: % (wrong error: %)', msg, sqlerrm;
    end if;
    raise notice 'ok - %', msg;
    return;
  end;
  raise exception 'FAILED: % (no error raised)', msg;
end $$;

-- Point at a fraction of a route, for generating GPS points.
create function tests.pt(p_route uuid, p_frac float8, out lat float8, out lng float8)
language sql stable as $$
  select ST_Y(g), ST_X(g)
  from (select ST_LineInterpolatePoint(path::geometry, p_frac) as g from public.routes where id = p_route) x;
$$;

-- Act as a signed-in user (or anon when p_user is null) for the rest of the session.
create function tests.claims(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), false);
$$;

grant execute on all functions in schema tests to anon, authenticated, service_role;
