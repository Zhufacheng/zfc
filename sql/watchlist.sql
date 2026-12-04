-- sql/watchlist.sql —— 個人關注清單表（SPEC 15）
-- 分工定案（SPEC 10.7）：助手寫 SQL、使用者在 Supabase dashboard 的 SQL Editor 貼著跑。
-- 冪等：整段可以重複執行，不會報錯。
--
-- 欄位用英文的原因（SPEC 15.2）：中文欄名在 PostgREST 的 select= 要 URL 編碼（11 節量過），
-- 這幾欄沒有一欄要給使用者看。
--
-- RLS policy 全部 auth.uid() = user_id：anon 看不到任何列，本人只動得到自己的列。
-- update policy（15.17 拖曳排序）：前端只 PATCH {code, sort_order}，不加寫 added_at。

create table if not exists public.watchlist (
  user_id  uuid        not null references auth.users (id) on delete cascade,
  code     text        not null,
  added_at timestamptz not null default now(),
  sort_order integer,                     -- 15.17：使用者自訂顯示順序，越小越上；null＝15.17 前舊資料
  primary key (user_id, code)
);

-- 15.17：舊表（還沒這欄）跑這行補欄；新表建表已含，這行無害
alter table public.watchlist add column if not exists sort_order integer;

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

-- 15.17：拖曳排序 → 前端 PATCH sort_order（原「沒有 update policy」一句被這題取代）
drop policy if exists "watchlist_update_own" on public.watchlist;
create policy "watchlist_update_own" on public.watchlist
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 15.17 回填：只動 sort_order 為 null 的行，照目前顯示順序（added_at 新→舊）編號。
-- 顯示是 sort_order asc（越小越上）→ 全 null 表（第一次跑）：最新 0、愈舊愈大，顯示順序不變。
-- 已有編號時：null 行排在既有編號之後（max+1 起，added_at 新→舊）。
-- 已編號的行一律不碰：整檔重跑不會重置使用者已經自訂過的順序。
with pending as (
  select w.user_id, w.code,
         row_number() over (partition by w.user_id order by w.added_at desc, w.code) as k
  from public.watchlist w
  where w.sort_order is null
),
base as (
  select p.user_id, p.code, p.k,
         (select max(w2.sort_order) from public.watchlist w2 where w2.user_id = p.user_id) as max_n
  from pending p
)
update public.watchlist w
set sort_order = (coalesce(b.max_n, -1) + b.k)::integer
from base b
where w.user_id = b.user_id and w.code = b.code;
