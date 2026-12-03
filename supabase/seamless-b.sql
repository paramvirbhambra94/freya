-- SEAMLESS Stage B: Futures Bank cap (max three active per user), enforced in the database as well as the server.
create or replace function public.neuro_futures_cap() returns trigger language plpgsql set search_path = public as $$
begin
  if new.saved and coalesce(new.status,'tracking') = 'tracking' and (tg_op = 'INSERT' or not (old.saved and coalesce(old.status,'tracking') = 'tracking')) then
    if (select count(*) from public.neuro_futures f where f.user_id = new.user_id and f.saved and coalesce(f.status,'tracking') = 'tracking' and f.id <> new.id) >= 3 then
      raise exception 'futures_bank_full' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists neuro_futures_active_cap on public.neuro_futures;
create trigger neuro_futures_active_cap before insert or update on public.neuro_futures for each row execute function public.neuro_futures_cap();

