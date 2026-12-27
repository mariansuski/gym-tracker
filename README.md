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

Bez sekretów Google i Apple aplikacja pokazuje ekran logowania i zwraca czytelny błąd konfiguracji. Lokalnie, poza publikacją, można zalogować się kontem testowym na ekranie logowania. Na opublikowanej aplikacji tego logowania nie ma.

Konta użytkowników są w tej aplikacji (`app_users`). Google i Apple służą tylko do potwierdzenia tożsamości.

## Logowanie Google i Apple

Konta są w tabelach `app_users` i `app_sessions`. Google i Apple tylko potwierdzają logowanie. Każdy użytkownik widzi wyłącznie swoje osoby i treningi. Wspólne ćwiczenia i kategorie dodaje administrator; użytkownik może też dodać prywatne ćwiczenie.

Administrator: ustaw `ADMIN_EMAIL` na adres e-mail konta Google lub Apple właściciela. Jeśli `ADMIN_EMAIL` nie jest ustawione, administratorem zostaje pierwsze konto, które się zaloguje. Przy pierwszym logowaniu administratora istniejące osoby i treningi bez właściciela są przypisywane do tego konta. Istniejące ćwiczenia i kategorie zostają wspólne.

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
