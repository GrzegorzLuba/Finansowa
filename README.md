# Notowania

Strona z cenami i wykresami wybranych walorów. GitHub Actions pobiera dane
w dni robocze według sześciu harmonogramów (razem ok. 6 razy na godzinę, nierówno: przerwy od kilku do ok. 30 minut) i zapisuje je na gałęzi `dane`.
Strona czyta je stamtąd i sama się odświeża.

## Zmiana listy walorów

Edytuj `walory.json`. Po zapisaniu na gałęzi `main` strona odświeży się sama.

- **Akcje, ETF, surowce, waluty:** `symbol` z finance.yahoo.com. Spółki z GPW
  mają końcówkę `.WA`, np. `SNT.WA`. Kurs euro to `EURPLN=X`.

## Cena metalu w złotych

Walor z polem `"cena_za": "uncja"` ma na stronie także cenę w PLN za uncję i za
gram, liczoną po kursie waluty z listy walorów.

## Dywidendy

Kwoty i dni odcięcia pobierają się same dla walorów, które mają w `walory.json`
pole `wyplaty`. Yahoo nie podaje dnia wypłaty, więc trzeba go dopisać:
`"dzień odcięcia": "dzień wypłaty"`. Bez tego dywidenda będzie
wśród planowanych, z dniem „jeszcze nieznany”. Pole `planowane` to orientacyjne
terminy wypłat w roku (miesiąc-dzień), a `planowane_opis` to tekst pod nimi.

## Publikacja

Settings → Pages → Source: **Deploy from a branch**, gałąź `main`, folder `/ (root)`.
Po każdym zapisie na `main` GitHub sam publikuje stronę:
https://grzegorzluba.github.io/Finansowa/

Notowania można odświeżyć od razu: Actions → „Aktualizacja notowań” → **Run workflow**.

## Uruchomienie na komputerze

    pip install -r requirements.txt
    python pobierz.py
    python -m http.server

Strona będzie pod adresem http://localhost:8000.
