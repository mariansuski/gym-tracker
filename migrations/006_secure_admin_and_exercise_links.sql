-- Existing users must sign in again to confirm that their email is verified.
alter table app_users
  add column if not exists email_verified boolean not null default false;

create table if not exists app_legacy_claims (
  id integer primary key check (id = 1),
  user_id integer not null references app_users(id),
  claimed_at timestamptz not null default now()
);

-- Preserve a completed claim from the previous version.
insert into app_legacy_claims (id, user_id)
select 1, id
from app_users
where is_admin = true
  and not exists (select 1 from people where owner_user_id is null)
order by id
limit 1
on conflict (id) do nothing;

alter table exercises
  add column if not exists catalog_id integer references exercise_catalog(id) on delete set null;

create index if not exists exercises_catalog_idx on exercises (catalog_id);

-- Link historical entries only when exactly one visible catalog entry matches.
-- Ambiguous shared/private names keep their recorded history unchanged.
update exercises e
set catalog_id = matches.catalog_id
from (
  select e2.id as exercise_id, min(c.id) as catalog_id
  from exercises e2
  join workouts w on w.id = e2.workout_id
  join people p on p.id = w.person_id
  join exercise_catalog c
    on lower(c.name) = lower(btrim(e2.name))
   and (c.owner_user_id is null or c.owner_user_id = p.owner_user_id)
  where e2.catalog_id is null
  group by e2.id
  having count(*) = 1
) matches
where e.id = matches.exercise_id;

create or replace function link_workout_exercise_catalog()
returns trigger
language plpgsql
as $$
begin
  if new.catalog_id is null then
    select c.id into new.catalog_id
    from exercise_catalog c
    join workouts w on w.id = new.workout_id
    join people p on p.id = w.person_id
    where lower(c.name) = lower(btrim(new.name))
      and (c.owner_user_id is null or c.owner_user_id = p.owner_user_id)
    order by c.owner_user_id nulls first
    limit 1;
  end if;
  return new;
end;
$$;

drop trigger if exists exercises_link_catalog on exercises;
create trigger exercises_link_catalog
before insert on exercises
for each row execute procedure link_workout_exercise_catalog();
