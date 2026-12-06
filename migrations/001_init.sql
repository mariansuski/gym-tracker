create table if not exists people (
  id serial primary key,
  name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists workouts (
  id serial primary key,
  person_id integer not null references people(id) on delete cascade,
  workout_date date not null,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists workouts_person_date_idx
  on workouts (person_id, workout_date desc);

create table if not exists exercises (
  id serial primary key,
  workout_id integer not null references workouts(id) on delete cascade,
  name text not null,
  position integer not null default 0
);

create index if not exists exercises_workout_idx
  on exercises (workout_id, position);

create table if not exists exercise_sets (
  id serial primary key,
  exercise_id integer not null references exercises(id) on delete cascade,
  set_number integer not null,
  reps integer not null,
  weight_kg numeric(8, 2)
);

create index if not exists exercise_sets_exercise_idx
  on exercise_sets (exercise_id, set_number);
