-- sql/watchlist.sql —— 個人關注清單表（SPEC 15）
-- 分工定案（SPEC 10.7）：助手寫 SQL、使用者在 Supabase dashboard 的 SQL Editor 貼著跑。
-- 冪等：整段可以重複執行，不會報錯。
--
-- 欄位用英文的原因（SPEC 15.2）：中文欄名在 PostgREST 的 select= 要 URL 編碼（11 節量過），
-- 這三欄沒有一欄要給使用者看。
--
-- RLS 三條 policy 全部 auth.uid() = user_id：anon 看不到任何列，本人只動得到自己的列。
-- 沒有 update policy：added_at 不改寫，前端也不打 UPDATE。

create table if not exists public.watchlist (
  user_id  uuid        not null references auth.users (id) on delete cascade,
  code     text        not null,
  added_at timestamptz not null default now(),
  primary key (user_id, code)
);

alter table public.watchlist enable row level security;

drop policy if exists "watchlist_select_own" on public.watchlist;
create policy "watchlist_select_own" on public.watchlist
  for select using (auth.uid() = user_id);

drop policy if exists "watchlist_insert_own" on public.watchlist;
create policy "watchlist_insert_own" on public.watchlist
  for insert with check (auth.uid() = user_id);

drop policy if exists "watchlist_delete_own" on public.watchlist;
create policy "watchlist_delete_own" on public.watchlist
  for delete using (auth.uid() = user_id);
