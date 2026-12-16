export type Person = {
  id: number;
  name: string;
  created_at: string;
};

export type ExerciseSetInput = {
  reps: number;
  weightKg: number | null;
};

export type ExerciseInput = {
  name: string;
  category?: string;
  sets: ExerciseSetInput[];
};

export type WorkoutCreateInput = {
  personId?: number;
  personName?: string;
  workoutDate: string;
  notes?: string;
  exercises: ExerciseInput[];
};

export type WorkoutSaveResult = {
  id: number;
  merged: boolean;
};

/** Quick-add one exercise (or more sets of an existing one) onto a training day. */
export type AppendExerciseInput = {
  personId?: number;
  personName?: string;
  workoutDate: string;
  exerciseName: string;
  category?: string;
  sets: ExerciseSetInput[];
};

export type AppendExerciseResult = {
  id: number;
  merged: boolean;
  exerciseId: number;
  startingSetNumber: number;
  appendedSets: number;
};

export type ExerciseSet = {
  id: number;
  set_number: number;
  reps: number;
  weight_kg: string | number | null;
};

export type Exercise = {
  id: number;
  name: string;
  category: string | null;
  position: number;
  sets: ExerciseSet[];
};

export type Workout = {
  id: number;
  person_id: number;
  person_name: string;
  workout_date: string;
  notes: string | null;
  created_at: string;
  exercises: Exercise[];
};

export type WorkoutListItem = {
  id: number;
  person_id: number;
  person_name: string;
  workout_date: string;
  notes: string | null;
  exercise_count: number;
};

export type SummaryPoint = {
  workout_date: string;
  set_number: number;
  reps: number;
  weight_kg: number | null;
};

export type SummaryExercise = {
  name: string;
  points: SummaryPoint[];
};
