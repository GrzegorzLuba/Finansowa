# Notowania

Strona z cenami i wykresami wybranych walorów. GitHub Actions pobiera dane
pięć razy w dni robocze i publikuje stronę na GitHub Pages.

## Zmiana listy walorów

Edytuj `walory.json`. Po zapisaniu na gałęzi `main` strona odświeży się sama.

- **Akcje, ETF, surowce, waluty:** `symbol` z finance.yahoo.com. Spółki z GPW
  mają końcówkę `.WA`, np. `SNT.WA`. Kurs euro to `EURPLN=X`.
- **Obligacje EDO:** `zakup` to dzień zakupu, a `oprocentowanie` to lista stawek
  w procentach dla kolejnych lat. Co roku, w rocznicę zakupu, dopisz nową stawkę
  (inflacja + marża). Bez niej strona oznaczy obligację jako nieaktualną.

## Pierwsze uruchomienie

1. Settings → Pages → Source: **GitHub Actions**.
2. Actions → „Aktualizacja notowań” → **Run workflow**.

## Uruchomienie na komputerze

    pip install -r requirements.txt
    python pobierz.py
    python -m http.server

Strona będzie pod adresem http://localhost:8000.
