-- =========================================================
-- GeoProperti: skema database Supabase
-- Cara pakai: buka proyek Supabase > SQL Editor > New query,
-- tempel seluruh isi file ini, lalu klik Run. Aman dijalankan ulang.
-- =========================================================

create table if not exists public.settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.listings (
  id            text primary key,
  nama          text not null,
  tipe          text not null check (tipe in ('rumah', 'ruko', 'kavling')),
  tahun         integer not null,
  zona          text,
  lat           double precision not null,
  lng           double precision not null,
  luas_tanah    double precision not null,
  luas_bangunan double precision default 0,
  harga_m2      double precision not null,
  harga_total   double precision not null,
  updated_at    timestamptz not null default now()
);

create table if not exists public.models (
  id         text primary key,
  nama       text not null,
  file       text not null,
  poster     text,
  lat        double precision not null,
  lng        double precision not null,
  tipe       text,
  deskripsi  text,
  akuisisi   jsonb not null default '{}'::jsonb,
  hotspots   jsonb not null default '[]'::jsonb,
  urutan     integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.rasters (
  id         text primary key,
  nama       text not null,
  jenis      text not null check (jenis in ('ortho', 'dem')),
  format     text not null check (format in ('image', 'tiles')),
  url        text not null,
  bounds     jsonb not null,
  tms        boolean not null default false,
  max_zoom   integer,
  legenda    jsonb,
  tanggal    text,
  updated_at timestamptz not null default now()
);

-- Fasilitas publik di sekitar Vazza Living (WebGIS /vazza/).
-- sumber: osm (OpenStreetMap), survei (lapangan), brosur (materi JRP).
-- disunting = fasilitas OSM yang sudah diubah admin, tidak ditimpa saat "Perbarui dari OSM".
create table if not exists public.fasilitas (
  id            text primary key,
  kategori      text not null,
  tipe          text not null,
  nama          text not null,
  lat           double precision not null,
  lng           double precision not null,
  sumber        text not null check (sumber in ('osm', 'survei', 'brosur')),
  osm_ref       text,
  catatan       text,
  tampil        boolean not null default true,
  terverifikasi boolean not null default false,
  disunting     boolean not null default false,
  updated_at    timestamptz not null default now()
);

-- Hak akses untuk server. Proyek Supabase baru tidak selalu memberi hak otomatis ke
-- peran service_role, tanpa ini muncul error "permission denied for table".
grant usage on schema public to service_role;
grant select, insert, update, delete on table public.settings, public.listings, public.models, public.rasters, public.fasilitas to service_role;

-- Pastikan kunci publik tidak punya hak apa pun atas tabel ini.
revoke all on table public.settings, public.listings, public.models, public.rasters, public.fasilitas from anon, authenticated;

-- Kunci semua tabel: RLS aktif tanpa policy, jadi kunci publik (anon) tidak bisa
-- membaca atau mengubah apa pun. Hanya server (kunci service role) yang bisa akses.
alter table public.settings enable row level security;
alter table public.listings enable row level security;
alter table public.models   enable row level security;
alter table public.rasters  enable row level security;
alter table public.fasilitas enable row level security;

-- Import CSV listing dalam satu transaksi: kalau ada yang gagal, data lama tetap utuh.
create or replace function public.import_listings(rows jsonb, replace_all boolean)
returns integer
language plpgsql
set search_path = public
as $$
declare
  n integer;
begin
  if replace_all then
    delete from public.listings where true;
  end if;
  insert into public.listings (id, nama, tipe, tahun, zona, lat, lng, luas_tanah, luas_bangunan, harga_m2, harga_total, updated_at)
  select x.id, x.nama, x.tipe, x.tahun, x.zona, x.lat, x.lng, x.luas_tanah, coalesce(x.luas_bangunan, 0), x.harga_m2, x.harga_total, now()
  from jsonb_to_recordset(rows) as x(
    id text, nama text, tipe text, tahun integer, zona text, lat double precision, lng double precision,
    luas_tanah double precision, luas_bangunan double precision, harga_m2 double precision, harga_total double precision)
  on conflict (id) do update set
    nama = excluded.nama, tipe = excluded.tipe, tahun = excluded.tahun, zona = excluded.zona,
    lat = excluded.lat, lng = excluded.lng, luas_tanah = excluded.luas_tanah, luas_bangunan = excluded.luas_bangunan,
    harga_m2 = excluded.harga_m2, harga_total = excluded.harga_total, updated_at = now();
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.import_listings(jsonb, boolean) from public, anon, authenticated;
grant execute on function public.import_listings(jsonb, boolean) to service_role;
