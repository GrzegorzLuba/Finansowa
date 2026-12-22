# Notowania

Strona z cenami i wykresami wybranych walorów. GitHub Actions pobiera dane
co 5 minut w dni robocze i zapisuje je na gałęzi `dane`.
Strona czyta je stamtąd i sama się odświeża.

## Zmiana listy walorów

Edytuj `walory.json`. Po zapisaniu na gałęzi `main` strona odświeży się sama.

- **Akcje, ETF, surowce, waluty:** `symbol` z finance.yahoo.com. Spółki z GPW
  mają końcówkę `.WA`, np. `SNT.WA`. Kurs euro to `EURPLN=X`.
- **Obligacje EDO:** `zakup` to dzień zakupu, a `oprocentowanie` to lista stawek
  w procentach dla kolejnych lat. Co roku, w rocznicę zakupu, dopisz nową stawkę
  (inflacja + marża). Bez niej strona oznaczy obligację jako nieaktualną.

## Zysk z inwestycji

Średnią cenę zakupu, ilość i kurs waluty wpisuje się na stronie, przy wybranym
walorze. Te dane zostają w przeglądarce i nie trafiają do repozytorium.
Do przeliczenia waluty na złote potrzebna jest jej para na liście walorów, np. `USDPLN=X`.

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
