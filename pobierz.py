"""Pobiera notowania walorów z walory.json (Yahoo Finance) i zapisuje je w data/.

Uruchomienie:  pip install -r requirements.txt && python pobierz.py
"""
import json
import re
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import yfinance as yf

KATALOG = Path(__file__).parent
DANE = KATALOG / "data"
OKRES = "5y"
PROBY = 3
CZAS = "%Y%m%d%H%M%S"
# Serwer z danymi pamięta pliki przez 5 minut, więc starsze wersje zostają jeszcze przez chwilę.
TRZYMAJ = timedelta(minutes=20)


def nazwa_pliku(symbol, teraz):
    """^GSPC -> _GSPC-20261222204500.json. Każde pobranie ma nową nazwę, więc nikt nie dostanie starej kopii."""
    return re.sub(r"[^A-Za-z0-9.]", "_", symbol) + f"-{teraz.strftime(CZAS)}.json"


def przeterminowany(plik, teraz):
    znacznik = re.search(r"-(\d{14})\.json$", plik.name)
    return not znacznik or datetime.strptime(znacznik[1], CZAS).replace(tzinfo=timezone.utc) < teraz - TRZYMAJ


def poprzednie_pliki():
    """{symbol: plik} z poprzedniego pobrania."""
    try:
        spis = json.loads((DANE / "spis.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return {w["symbol"]: DANE / w["plik"] for w in spis["walory"] if (DANE / w["plik"]).exists()}


def pobierz(symbol):
    """Zwraca (waluta, notowania, dywidendy).

    Notowania to [[data, kurs zamknięcia], ...] od najstarszej sesji,
    a dywidendy to [[dzień odcięcia, kwota], ...] w tej samej kolejności.
    """
    for proba in range(1, PROBY + 1):
        try:
            walor = yf.Ticker(symbol)
            historia = walor.history(period=OKRES, interval="1d", auto_adjust=False)
            kursy = historia["Close"].dropna()
            if len(kursy) < 2:
                raise ValueError("brak notowań, sprawdź symbol")
            notowania = [[d.strftime("%Y-%m-%d"), float(f"{k:.6g}") if k < 1000 else round(float(k), 2)]
                         for d, k in kursy.items()]
            dywidendy = [[d.strftime("%Y-%m-%d"), round(float(k), 4)]
                         for d, k in historia["Dividends"].items() if k > 0]
            return walor.history_metadata.get("currency", ""), notowania, dywidendy
        except Exception as blad:
            print(f"  {symbol}: próba {proba}/{PROBY} nieudana: {blad}", file=sys.stderr)
            if proba == PROBY:
                raise
            time.sleep(10 * proba)


def pobierz_dzien(symbol):
    """Kursy z ostatniej sesji co 5 minut: [[czas UTC, kurs], ...]."""
    historia = yf.Ticker(symbol).history(period="1d", interval="5m", auto_adjust=False)
    return [[d.tz_convert("UTC").strftime("%Y-%m-%dT%H:%MZ"), float(f"{k:.6g}")]
            for d, k in historia["Close"].dropna().items()]


def uzupelnij(notowania, stare):
    """Dokłada sesje z ostatnich 10 dni, które Yahoo chwilowo pomija (np. wczorajszą, rano przed otwarciem giełdy)."""
    od = (datetime.now(timezone.utc) - timedelta(days=10)).strftime("%Y-%m-%d")
    sa = {d for d, _ in notowania}
    return sorted(notowania + [[d, k] for d, k in stare if d >= od and d not in sa])


def zapisz(sciezka, pola, klucz, wiersze):
    """JSON z jednym wierszem na linię, żeby zmiany w gicie były małe."""
    glowa = json.dumps(pola, ensure_ascii=False)[:-1]
    tresc = ",\n".join(json.dumps(w, ensure_ascii=False) for w in wiersze)
    sciezka.write_text(f'{glowa}, "{klucz}": [\n{tresc}\n]}}\n', encoding="utf-8")


def main():
    walory = json.loads((KATALOG / "walory.json").read_text(encoding="utf-8"))
    DANE.mkdir(exist_ok=True)
    teraz = datetime.now(timezone.utc)
    poprzednie = poprzednie_pliki()
    spis, udane = [], 0

    for w in walory:
        plik = DANE / nazwa_pliku(w["symbol"], teraz)
        stary_plik = poprzednie.get(w["symbol"])
        aktualne = True
        stare = json.loads(stary_plik.read_text(encoding="utf-8")) if stary_plik else {}
        przebieg = []  # kursy z ostatniej sesji
        try:
            waluta, notowania, dywidendy = pobierz(w["symbol"])
            notowania = uzupelnij(notowania, stare.get("notowania", []))
            try:
                przebieg = pobierz_dzien(w["symbol"])
            except Exception as blad:
                print(f"{w['symbol']}: brak kursów z dnia: {blad}", file=sys.stderr)
                przebieg = stare.get("dzien", [])
            pola = {"symbol": w["symbol"], "waluta": waluta, "dzien": przebieg}
            if "wyplaty" in w:  # Yahoo podaje tylko dzień odcięcia, dni wypłaty są w walory.json
                pola["dywidendy"] = [
                    # Ostatnia sesja przed odcięciem to ostatni dzień zakupu z prawem do dywidendy.
                    {"odciecie": d, "kupno": max(s for s, _ in notowania if s < d), "kwota": k, "wyplata": w["wyplaty"].get(d)}
                    for d, k in dywidendy if notowania[0][0] < d]
            zapisz(plik, pola, "notowania", notowania)
            udane += 1
        except Exception:
            if not stare:
                print(f"POMINIĘTO {w['symbol']}: brak danych", file=sys.stderr)
                continue
            # Zostają poprzednie dane, a strona oznaczy je jako nieaktualne.
            plik, aktualne = stary_plik, False
            waluta, notowania = stare["waluta"], stare["notowania"]
        spis.append({**w, "plik": plik.name, "waluta": waluta, "aktualne": aktualne,
                     "data": notowania[-1][0], "kurs": notowania[-1][1],
                     "poprzedni": notowania[-2][1], "ostatnie": [k for _, k in notowania[-30:]]})
        print(f"{w['symbol']}: {notowania[-1][1]} {waluta} ({notowania[-1][0]})")

    if not udane:
        sys.exit("Nie udało się pobrać żadnego notowania. Strona zostaje bez zmian.")

    uzywane = {s["plik"] for s in spis} | {"spis.json"}
    for plik in DANE.glob("*.json"):
        if plik.name not in uzywane and przeterminowany(plik, teraz):
            plik.unlink()
    zapisz(DANE / "spis.json",
           {"pobrano": teraz.isoformat(timespec="seconds")}, "walory", spis)


if __name__ == "__main__":
    main()
