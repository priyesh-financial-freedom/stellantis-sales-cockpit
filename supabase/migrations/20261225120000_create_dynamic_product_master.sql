create table if not exists public.sales_cockpit_product_models (
  id uuid primary key default gen_random_uuid(),
  brand text not null check (brand in ('Jeep', 'Citroën')),
  model_name text not null,
  segment text,
  planned_launch_date date,
  actual_launch_date date,
  status text not null default 'Active' check (status in ('Upcoming', 'Active', 'Discontinued')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists sales_cockpit_product_models_brand_name_uidx on public.sales_cockpit_product_models (brand, lower(model_name));
create table if not exists public.sales_cockpit_product_variants (
  id uuid primary key default gen_random_uuid(),
  model_id uuid not null references public.sales_cockpit_product_models(id) on delete restrict,
  variant_name text not null,
  fuel_type text,
  transmission text,
  powertrain text,
  seating_capacity integer check (seating_capacity is null or seating_capacity > 0),
  planned_launch_date date,
  actual_launch_date date,
  status text not null default 'Active' check (status in ('Upcoming', 'Active', 'Discontinued')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists sales_cockpit_product_variants_model_name_uidx on public.sales_cockpit_product_variants (model_id, lower(variant_name));
create index if not exists sales_cockpit_product_variants_model_idx on public.sales_cockpit_product_variants (model_id, status);
alter table public.sales_cockpit_model_monthly add column if not exists model_id uuid references public.sales_cockpit_product_models(id) on delete restrict;
alter table public.sales_cockpit_variant_monthly add column if not exists model_id uuid references public.sales_cockpit_product_models(id) on delete restrict, add column if not exists variant_id uuid references public.sales_cockpit_product_variants(id) on delete restrict;
insert into public.sales_cockpit_product_models (brand, model_name, status)
select distinct brand, model_name, 'Active' from public.sales_cockpit_model_monthly
where brand in ('Jeep', 'Citroën') and nullif(trim(model_name), '') is not null
on conflict (brand, lower(model_name)) do nothing;
insert into public.sales_cockpit_product_models (brand, model_name, status)
select brand, model_name, 'Active' from (values
('Jeep','Compass'),('Jeep','Meridian'),('Jeep','GC'),('Jeep','Wrangler'),
('Citroën','C5'),('Citroën','C3'),('Citroën','eC3'),('Citroën','Aircross'),('Citroën','Basalt')
) as seed(brand, model_name)
on conflict (brand, lower(model_name)) do nothing;
update public.sales_cockpit_model_monthly d set model_id = m.id
from public.sales_cockpit_product_models m
where d.model_id is null and d.brand = m.brand and lower(d.model_name) = lower(m.model_name);
insert into public.sales_cockpit_product_variants (model_id, variant_name, status)
select distinct m.id, v.variant_name, 'Active'
from public.sales_cockpit_variant_monthly v
join public.sales_cockpit_product_models m on m.brand = v.brand and lower(m.model_name) = lower(v.model_name)
where nullif(trim(v.variant_name), '') is not null
on conflict (model_id, lower(variant_name)) do nothing;
update public.sales_cockpit_variant_monthly v set model_id = m.id, variant_id = p.id
from public.sales_cockpit_product_models m
join public.sales_cockpit_product_variants p on p.model_id = m.id
where v.model_id is null and v.brand = m.brand and lower(v.model_name) = lower(m.model_name) and lower(v.variant_name) = lower(p.variant_name);
create table if not exists public.sales_cockpit_variant_price_history (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.sales_cockpit_product_variants(id) on delete restrict,
  effective_from date not null,
  price_components jsonb not null default '{}'::jsonb,
  price_list_key text,
  source text not null default 'Manual entry',
  note text,
  created_at timestamptz not null default now(),
  created_by text
);
create index if not exists sales_cockpit_variant_price_history_variant_date_idx on public.sales_cockpit_variant_price_history (variant_id, effective_from desc);
alter table public.sales_cockpit_product_models enable row level security;
alter table public.sales_cockpit_product_variants enable row level security;
alter table public.sales_cockpit_variant_price_history enable row level security;
drop policy if exists "Product models are readable" on public.sales_cockpit_product_models;
drop policy if exists "Product models can be managed" on public.sales_cockpit_product_models;
create policy "Product models are readable" on public.sales_cockpit_product_models for select to anon, authenticated using (true);
create policy "Product models can be managed" on public.sales_cockpit_product_models for all to anon, authenticated using (true) with check (true);
drop policy if exists "Product variants are readable" on public.sales_cockpit_product_variants;
drop policy if exists "Product variants can be managed" on public.sales_cockpit_product_variants;
create policy "Product variants are readable" on public.sales_cockpit_product_variants for select to anon, authenticated using (true);
create policy "Product variants can be managed" on public.sales_cockpit_product_variants for all to anon, authenticated using (true) with check (true);
drop policy if exists "Variant price history is readable" on public.sales_cockpit_variant_price_history;
drop policy if exists "Variant price history is appendable" on public.sales_cockpit_variant_price_history;
create policy "Variant price history is readable" on public.sales_cockpit_variant_price_history for select to anon, authenticated using (true);
create policy "Variant price history is appendable" on public.sales_cockpit_variant_price_history for insert to anon, authenticated with check (true);
grant select, insert, update, delete on public.sales_cockpit_product_models to anon, authenticated, service_role;
grant select, insert, update, delete on public.sales_cockpit_product_variants to anon, authenticated, service_role;
grant select, insert on public.sales_cockpit_variant_price_history to anon, authenticated, service_role;
