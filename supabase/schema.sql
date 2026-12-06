-- =========================================================
-- WebGIS Vazza Living: skema database Supabase
-- Cara pakai: buka proyek Supabase > SQL Editor > New query,
-- tempel seluruh isi file ini, lalu klik Run. Aman dijalankan ulang.
-- =========================================================

create table if not exists public.settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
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
grant select, insert, update, delete on table public.settings, public.models, public.rasters, public.fasilitas to service_role;

-- Pastikan kunci publik tidak punya hak apa pun atas tabel ini.
revoke all on table public.settings, public.models, public.rasters, public.fasilitas from anon, authenticated;

-- Kunci semua tabel: RLS aktif tanpa policy, jadi kunci publik (anon) tidak bisa
-- membaca atau mengubah apa pun. Hanya server (kunci service role) yang bisa akses.
alter table public.settings enable row level security;
alter table public.models   enable row level security;
alter table public.rasters  enable row level security;
alter table public.fasilitas enable row level security;

-- Sisa web lama (peta harga GeoProperti): fungsi import listing tidak dipakai lagi.
drop function if exists public.import_listings(jsonb, boolean);
-- Tabel public.listings dari web lama juga tidak dipakai. Tabel tidak dihapus otomatis supaya
-- datanya tidak hilang tanpa sengaja. Bila yakin, hapus dengan perintah berikut:
--   drop table if exists public.listings;
