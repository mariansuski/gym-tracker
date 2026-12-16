-- Additive catalog: categories and a global exercise list.
-- Existing workout rows are left untouched. Names already logged are copied
-- into the catalog under "Bez kategorii" so every known exercise has a category.

create table if not exists exercise_categories (
  id serial primary key,
  name text not null,
  created_at timestamptz not null default now()
);

create unique index if not exists exercise_categories_name_lower_idx
  on exercise_categories (lower(name));

create table if not exists exercise_catalog (
  id serial primary key,
  name text not null,
  category_id integer not null references exercise_categories(id),
  created_at timestamptz not null default now()
);

create unique index if not exists exercise_catalog_name_lower_idx
  on exercise_catalog (lower(name));

create index if not exists exercise_catalog_category_idx
  on exercise_catalog (category_id);

insert into exercise_categories (name)
select 'Bez kategorii'
where not exists (
  select 1 from exercise_categories where lower(name) = lower('Bez kategorii')
);

insert into exercise_catalog (name, category_id)
select distinct on (lower(btrim(e.name)))
  btrim(e.name),
  c.id
from exercises e
cross join exercise_categories c
where lower(c.name) = lower('Bez kategorii')
  and btrim(e.name) <> ''
  and not exists (
    select 1
    from exercise_catalog x
    where lower(x.name) = lower(btrim(e.name))
  )
order by lower(btrim(e.name)), e.id;
