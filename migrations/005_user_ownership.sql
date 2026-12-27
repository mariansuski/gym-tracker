-- Per-user workouts and a shared vs private exercise catalog.
-- Existing people stay in place; owner_user_id is filled when the first
-- admin signs in. Existing categories and catalog rows stay shared
-- (owner_user_id null) so every user can keep using them.

alter table app_users
  add column if not exists is_admin boolean not null default false;

alter table people
  add column if not exists owner_user_id integer references app_users(id);

alter table exercise_categories
  add column if not exists owner_user_id integer references app_users(id);

alter table exercise_catalog
  add column if not exists owner_user_id integer references app_users(id);

alter table people drop constraint if exists people_name_key;

drop index if exists exercise_categories_name_lower_idx;
drop index if exists exercise_catalog_name_lower_idx;

create unique index if not exists people_unowned_name_idx
  on people (lower(name))
  where owner_user_id is null;

create unique index if not exists people_owner_name_idx
  on people (owner_user_id, lower(name))
  where owner_user_id is not null;

create index if not exists people_owner_idx
  on people (owner_user_id);

create unique index if not exists exercise_categories_shared_name_idx
  on exercise_categories (lower(name))
  where owner_user_id is null;

create unique index if not exists exercise_categories_private_name_idx
  on exercise_categories (owner_user_id, lower(name))
  where owner_user_id is not null;

create unique index if not exists exercise_catalog_shared_name_idx
  on exercise_catalog (lower(name))
  where owner_user_id is null;

create unique index if not exists exercise_catalog_private_name_idx
  on exercise_catalog (owner_user_id, lower(name))
  where owner_user_id is not null;

create index if not exists exercise_catalog_owner_idx
  on exercise_catalog (owner_user_id);
