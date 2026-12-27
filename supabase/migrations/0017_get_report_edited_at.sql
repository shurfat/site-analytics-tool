-- The public page needs to know whether the owner has edited the report.
drop function if exists public.get_report(text);
create function public.get_report(p_token text)
returns table(html text, doc jsonb, created_at timestamptz, edited_at timestamptz, site_name text)
language sql security definer set search_path to 'public' as $$
  select r.html, r.doc, r.created_at, r.edited_at, s.name
  from public.reports r
  join public.sites s on s.id = r.site_id
  where r.token = p_token
    and r.revoked_at is null;
$$;
grant execute on function public.get_report(text) to anon, authenticated;
notify pgrst, 'reload schema';
