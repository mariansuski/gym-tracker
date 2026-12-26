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

Bez sekretów Google i Apple aplikacja pokazuje ekran logowania i zwraca czytelny błąd konfiguracji. Nie ma logowania zastępczego.

## Logowanie Google i Apple

Konta są w tabelach `app_users` i `app_sessions`. Treningi, osoby, ćwiczenia i kategorie zostają we wspólnej bazie — każdy zalogowany użytkownik widzi te same dane.

Wymagane zmienne środowiskowe (wartości ustawia właściciel; aplikacja ich nie wymyśla):

- `AUTH_PUBLIC_ORIGIN` — publiczny adres aplikacji, np. `https://silka.apps.grok.bot`
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` — klient OAuth typu Web
- `GOOGLE_IOS_CLIENT_ID` — klient OAuth typu iOS
- `APPLE_SERVICES_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` — Sign in with Apple w przeglądarce
- `APPLE_BUNDLE_ID` — Bundle ID aplikacji iOS, np. `bot.sila.app`

Redirect URI:

- Google: `{AUTH_PUBLIC_ORIGIN}/api/auth/google/callback`
- Apple: `{AUTH_PUBLIC_ORIGIN}/api/auth/apple/callback`

## Aplikacja iOS

Projekt Xcode: `ios/App/App.xcworkspace` (albo `ios/App/App.xcodeproj`).

```bash
npm install
npx cap sync ios
```

Na Macu otwórz projekt w Xcode, ustaw Team, włącz Sign in with Apple i wpisz `GIDClientID` oraz odwrócony identyfikator klienta Google w `Info.plist`. Domyślnie aplikacja ładuje `https://silka.apps.grok.bot`. Lokalnie:

```bash
SILA_NATIVE_URL=http://127.0.0.1:3000 npx cap sync ios
```

## Stack

Next.js (App Router), Tailwind CSS, `pg` + `@electric-sql/pglite`, Recharts, Capacitor.
