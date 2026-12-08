-- Ctrl Grow proposals app: service library and pricing rules (step 1)
--
-- Warehouse Rulebook fit (checked 4 Dec 2026):
--   A3  This project is the single source for services, wording and prices once Ignition retires.
--   P4  Pricing rules are data in price_rules, not code.
--   P5  Each service keeps its Ignition slug as a mapped ID during migration.
--   P6  Wording and prices are versioned. Rows are never updated or deleted, a new version is added.
-- No client data lives in this schema.

create schema if not exists library;

create table library.categories (
  id          text primary key,              -- e.g. 'bookkeeping'
  name        text not null,
  sort_order  int  not null default 0
);

create table library.services (
  id             uuid primary key default gen_random_uuid(),
  slug           text not null unique,        -- e.g. 'monthly-payroll'
  name           text not null,
  category_id    text references library.categories(id),
  billing        text not null check (billing in ('one_off', 'monthly', 'on_completion', 'included')),
  vat_rate       numeric(4,3) not null default 0.200,
  active         boolean not null default true,
  sort_order     int not null default 0,
  ignition_slug  text unique,                 -- P5 mapping while Ignition is still live
  created_at     timestamptz not null default now()
);

-- Client-facing wording, in Sam's house structure:
--   opening   the bold first sentence, from the client's side
--   intro     one or two paragraphs of why it matters (HTML)
--   sections  ordered [{ "heading": "How we work", "html": "..." }, ...]
--   closing   what's excluded or sold separately
-- audience lets one service carry first-time and experienced owner variants.
create table library.service_texts (
  id          uuid primary key default gen_random_uuid(),
  service_id  uuid not null references library.services(id),
  audience    text not null default 'standard' check (audience in ('standard', 'first_time', 'experienced')),
  version     int  not null,
  opening     text not null,
  intro       text not null default '',
  sections    jsonb not null default '[]'::jsonb,
  closing     text not null default '',
  terms       text not null default '',       -- service-specific terms (HTML)
  note        text,                           -- why this version was made
  created_at  timestamptz not null default now(),
  unique (service_id, audience, version)
);

-- How a price is worked out. kind decides which keys params needs:
--   fixed              { amount }
--   per_unit           { rate, unit }
--   base_plus_per_unit { base, included_units, rate, unit, runs_per_year? }
--   minimum            { from }
--   range              { min, max }
--   drivers            { base, adders: [{ key, label, amount, per? }] }
--   included           {}
--   on_application     {}
-- All money is in pence.
create table library.price_rules (
  id              uuid primary key default gen_random_uuid(),
  service_id      uuid not null references library.services(id),
  version         int  not null,
  kind            text not null check (kind in ('fixed', 'per_unit', 'base_plus_per_unit', 'minimum', 'range', 'drivers', 'included', 'on_application')),
  params          jsonb not null default '{}'::jsonb,
  effective_from  date not null default current_date,
  note            text,
  created_at      timestamptz not null default now(),
  unique (service_id, version)
);

-- P6: history is kept. Corrections are a new version, never an edit.
create function library.forbid_change() returns trigger language plpgsql as $$
begin
  raise exception '% rows are never changed or deleted. Add a new version instead.', tg_table_name;
end $$;

create trigger service_texts_append_only before update or delete on library.service_texts
  for each row execute function library.forbid_change();
create trigger price_rules_append_only before update or delete on library.price_rules
  for each row execute function library.forbid_change();

-- The latest version of each, which is what proposals use.
create view library.current_service_texts as
  select distinct on (service_id, audience) *
  from library.service_texts
  order by service_id, audience, version desc;

create view library.current_price_rules as
  select distinct on (service_id) *
  from library.price_rules
  where effective_from <= current_date
  order by service_id, version desc;

-- Nothing is public. The proposal pages read through a server function, not the browser.
alter table library.categories    enable row level security;
alter table library.services      enable row level security;
alter table library.service_texts enable row level security;
alter table library.price_rules   enable row level security;
