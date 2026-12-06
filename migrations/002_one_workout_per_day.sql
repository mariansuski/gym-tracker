-- Merge duplicate workouts for the same person + calendar day into one training day,
-- then enforce uniqueness going forward.

do $$
declare
  grp record;
  keep_id integer;
  from_id integer;
  max_pos integer;
  keep_notes text;
  from_notes text;
begin
  for grp in
    select person_id, workout_date
    from workouts
    group by person_id, workout_date
    having count(*) > 1
  loop
    select min(id) into keep_id
    from workouts
    where person_id = grp.person_id and workout_date = grp.workout_date;

    for from_id in
      select id
      from workouts
      where person_id = grp.person_id
        and workout_date = grp.workout_date
        and id <> keep_id
      order by id
    loop
      select coalesce(max(position), -1) into max_pos
      from exercises
      where workout_id = keep_id;

      update exercises
      set position = position + max_pos + 1,
          workout_id = keep_id
      where workout_id = from_id;

      select notes into keep_notes from workouts where id = keep_id;
      select notes into from_notes from workouts where id = from_id;

      if from_notes is not null and btrim(from_notes) <> '' then
        if keep_notes is null or btrim(keep_notes) = '' then
          update workouts set notes = from_notes where id = keep_id;
        elsif position(from_notes in keep_notes) = 0 then
          update workouts
          set notes = left(keep_notes || E'\n' || from_notes, 500)
          where id = keep_id;
        end if;
      end if;

      delete from workouts where id = from_id;
    end loop;
  end loop;
end $$;

create unique index if not exists workouts_person_date_unique
  on workouts (person_id, workout_date);
