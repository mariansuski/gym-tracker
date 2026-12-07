# SIŁA — gym progress tracker

Aplikacja do logowania treningów siłowych i śledzenia postępów w czasie.

## Funkcje

- Dodawanie treningu: data, osoba (tworzona z UI), do 40 ćwiczeń na dzień
- Ćwiczenie = nazwa + serie (powtórzenia + opcjonalny ciężar kg na serię)
- **Jeden dzień treningowy** na osobę i datę — kolejne zapisy tego samego dnia dopisują ćwiczenia
- **Edycja** całego dnia treningowego (lista → Edytuj dzień)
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
