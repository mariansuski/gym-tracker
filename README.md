# SIŁA — gym progress tracker

Aplikacja do logowania treningów siłowych i śledzenia postępów w czasie.

## Funkcje

- Zakładka **Ćwiczenie**: szybkie dodawanie osoby/ćwiczenia i serii (+/− powtórzenia/ciężar) — mobile-first
- Zakładka **Dzień**: spis wszystkich dni treningowych z filtrem po osobie i wprowadzonych datach; edycja z listy
- Ćwiczenie = nazwa + serie (powtórzenia + opcjonalny ciężar kg); kolejne serie kopiują poprzednią (domyślnie 8 powt.)
- **Jeden dzień treningowy** na osobę i datę — kolejne zapisy dopisują ćwiczenia/serie (ta sama nazwa → kolejne numery serii)
- Zakładka **Podsumowanie**: wybór osoby → wykresy postępu ciężaru/powtórzeń w czasie
- Wspólna baza Postgres na Cursor Apps (lokalnie: PGlite w pamięci)

## Lokalnie

```bash
npm install
env -u DATABASE_URL npm run dev
```

Otwórz [http://127.0.0.1:3000](http://127.0.0.1:3000).

## Stack

Next.js (App Router), Tailwind CSS, `pg` + `@electric-sql/pglite`, Recharts.
