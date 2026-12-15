-- Mausam Vaani (Akash-Vaani) Supabase Schema
-- Run this SQL in your Supabase project's SQL Editor to enable
-- user/farm profile persistence and Copilot/Voice chat history sync.

create extension if not exists pgcrypto;

-- 1. User Profiles & Preferences
create table if not exists public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  preferred_language text not null default 'hi' check (preferred_language in ('hi', 'en')),
  network_mode text not null default 'normal' check (network_mode in ('normal', 'degraded')),
  speech_rate numeric(3, 2) not null default 1.00,
  location jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_profiles enable row level security;

drop policy if exists "Users can view own profile" on public.user_profiles;
create policy "Users can view own profile"
  on public.user_profiles for select
  using (auth.uid() = id);

drop policy if exists "Users can insert own profile" on public.user_profiles;
create policy "Users can insert own profile"
  on public.user_profiles for insert
  with check (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.user_profiles;
create policy "Users can update own profile"
  on public.user_profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- 2. Farm / Soil Profiles (Multi-plot support; at most 1 primary plot per user)
create table if not exists public.farm_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  farm_name text not null default 'Primary Farm',
  soil_config jsonb not null,
  location jsonb,
  is_primary boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Allow multiple non-primary plots per user while enforcing at most one primary plot
alter table public.farm_profiles
  drop constraint if exists farm_profiles_user_primary_unique;

create unique index if not exists idx_farm_profiles_one_primary
  on public.farm_profiles (user_id)
  where (is_primary = true);

alter table public.farm_profiles enable row level security;

drop policy if exists "Users can view own farm profiles" on public.farm_profiles;
create policy "Users can view own farm profiles"
  on public.farm_profiles for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own farm profiles" on public.farm_profiles;
create policy "Users can insert own farm profiles"
  on public.farm_profiles for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own farm profiles" on public.farm_profiles;
create policy "Users can update own farm profiles"
  on public.farm_profiles for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own farm profiles" on public.farm_profiles;
create policy "Users can delete own farm profiles"
  on public.farm_profiles for delete
  using (auth.uid() = user_id);

-- 3. Copilot & Voice Chat History
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id text not null,
  channel text not null check (channel in ('copilot', 'voice')),
  session_id text not null default 'default',
  sender text not null check (sender in ('user', 'assistant')),
  content text not null,
  content_hi text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint chat_messages_user_client_unique unique (user_id, channel, client_id)
);

create index if not exists idx_chat_messages_user_channel_created
  on public.chat_messages (user_id, channel, created_at asc);

alter table public.chat_messages enable row level security;

drop policy if exists "Users can view own chat messages" on public.chat_messages;
create policy "Users can view own chat messages"
  on public.chat_messages for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own chat messages" on public.chat_messages;
create policy "Users can insert own chat messages"
  on public.chat_messages for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own chat messages" on public.chat_messages;
create policy "Users can update own chat messages"
  on public.chat_messages for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own chat messages" on public.chat_messages;
create policy "Users can delete own chat messages"
  on public.chat_messages for delete
  using (auth.uid() = user_id);

-- 4. Updated-at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_user_profiles_updated_at on public.user_profiles;
create trigger trg_user_profiles_updated_at
  before update on public.user_profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_farm_profiles_updated_at on public.farm_profiles;
create trigger trg_farm_profiles_updated_at
  before update on public.farm_profiles
  for each row execute function public.set_updated_at();

-- 5. Farmer WhatsApp / SMS / IVR Alert Subscriptions
create table if not exists public.alert_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  phone_number text not null,
  channel text not null default 'whatsapp' check (channel in ('whatsapp', 'sms', 'ivr')),
  preferred_language text not null default 'hi' check (preferred_language in ('hi', 'en')),
  topics jsonb not null default '["rain-storm","spray-window","cap-emergency"]'::jsonb,
  daily_digest_time text not null default 'morning' check (daily_digest_time in ('morning', 'evening', 'instant-only')),
  active boolean not null default true,
  district text,
  state text,
  lat numeric(8, 4),
  lng numeric(8, 4),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint alert_subscriptions_user_phone_unique unique (user_id, phone_number)
);

create index if not exists idx_alert_subscriptions_active_district
  on public.alert_subscriptions (active, district);

alter table public.alert_subscriptions enable row level security;

drop policy if exists "Users can view own alert subscriptions" on public.alert_subscriptions;
create policy "Users can view own alert subscriptions"
  on public.alert_subscriptions for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own alert subscriptions" on public.alert_subscriptions;
create policy "Users can insert own alert subscriptions"
  on public.alert_subscriptions for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own alert subscriptions" on public.alert_subscriptions;
create policy "Users can update own alert subscriptions"
  on public.alert_subscriptions for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own alert subscriptions" on public.alert_subscriptions;
create policy "Users can delete own alert subscriptions"
  on public.alert_subscriptions for delete
  using (auth.uid() = user_id);

drop trigger if exists trg_alert_subscriptions_updated_at on public.alert_subscriptions;
create trigger trg_alert_subscriptions_updated_at
  before update on public.alert_subscriptions
  for each row execute function public.set_updated_at();
