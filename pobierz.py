"""Pobiera notowania walorów z walory.json (Yahoo Finance) i zapisuje je w data/.

Obligacje EDO nie mają notowań, więc ich wartość jest wyliczana z daty zakupu
i oprocentowania kolejnych lat.

Uruchomienie:  pip install -r requirements.txt && python pobierz.py
"""
import json
import re
import sys
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import yfinance as yf

KATALOG = Path(__file__).parent
DANE = KATALOG / "data"
OKRES = "5y"
PROBY = 3
LATA_EDO = 10


def nazwa_pliku(symbol):
    """^GSPC -> _GSPC.json; tylko znaki bezpieczne w adresie strony."""
    return re.sub(r"[^A-Za-z0-9.-]", "_", symbol) + ".json"


def pobierz(symbol):
    """Zwraca (waluta, [[data, kurs zamknięcia], ...]) od najstarszej sesji."""
    for proba in range(1, PROBY + 1):
        try:
            walor = yf.Ticker(symbol)
            historia = walor.history(period=OKRES, interval="1d", auto_adjust=False)
            kursy = historia["Close"].dropna()
            if len(kursy) < 2:
                raise ValueError("brak notowań, sprawdź symbol")
            notowania = [[d.strftime("%Y-%m-%d"), float(f"{k:.6g}") if k < 1000 else round(float(k), 2)]
                         for d, k in kursy.items()]
            return walor.history_metadata.get("currency", ""), notowania
        except Exception as blad:
            print(f"  {symbol}: próba {proba}/{PROBY} nieudana: {blad}", file=sys.stderr)
            if proba == PROBY:
                raise
            time.sleep(10 * proba)


def rocznica(zakup, lata):
    try:
        return zakup.replace(year=zakup.year + lata)
    except ValueError:  # 29 lutego
        return zakup.replace(year=zakup.year + lata, day=28)


def wycen_obligacje(zakup, oprocentowanie, dzis):
    """Wartość obligacji o nominale 100 zł dzień po dniu, przed podatkiem.

    Odsetki narastają dziennie, a po każdym roku są doliczane do kapitału.
    Zwraca (notowania, czy znane jest oprocentowanie na dziś).
    """
    notowania, kapital = [], 100.0
    for rok, stopa in enumerate(oprocentowanie[:LATA_EDO]):
        od, do = rocznica(zakup, rok), rocznica(zakup, rok + 1)
        dni = (do - od).days
        for i in range(dni):
            if od + timedelta(i) > dzis:
                return notowania, True
            wartosc = round(kapital * (1 + stopa / 100 * i / dni), 2)
            notowania.append([(od + timedelta(i)).isoformat(), wartosc])
        kapital = round(kapital * (1 + stopa / 100), 2)
    if do <= dzis:
        notowania.append([do.isoformat(), kapital])
    # Lista się skończyła: to w porządku tylko w dniu poprzedzającym rocznicę lub po wykupie.
    return notowania, dzis < do or len(oprocentowanie) >= LATA_EDO


def procent(liczba):
    return f"{liczba:.2f}".replace(".", ",") + "%"


def zapisz(sciezka, pola, klucz, wiersze):
    """JSON z jednym wierszem na linię, żeby zmiany w gicie były małe."""
    glowa = json.dumps(pola, ensure_ascii=False)[:-1]
    tresc = ",\n".join(json.dumps(w, ensure_ascii=False) for w in wiersze)
    sciezka.write_text(f'{glowa}, "{klucz}": [\n{tresc}\n]}}\n', encoding="utf-8")


def main():
    walory = json.loads((KATALOG / "walory.json").read_text(encoding="utf-8"))
    DANE.mkdir(exist_ok=True)
    spis, udane = [], 0

    for w in walory:
        plik = DANE / nazwa_pliku(w["symbol"])
        aktualne = True
        try:
            if "oprocentowanie" in w:
                stopy = w["oprocentowanie"]
                waluta = "PLN"
                notowania, aktualne = wycen_obligacje(date.fromisoformat(w["zakup"]), stopy, date.today())
                if len(notowania) < 2:
                    raise ValueError("obligacja kupiona dziś lub później")
                rok = sum(rocznica(date.fromisoformat(w["zakup"]), n).isoformat() <= notowania[-1][0]
                          for n in range(len(stopy)))
                w = {**w, "opis": f"Wartość jednej obligacji kupionej {w['zakup'][8:]}.{w['zakup'][5:7]}.{w['zakup'][:4]}, "
                                  f"przed podatkiem. Oprocentowanie w {rok}. roku: {procent(stopy[rok - 1])}"}
            else:
                waluta, notowania = pobierz(w["symbol"])
            zapisz(plik, {"symbol": w["symbol"], "waluta": waluta}, "notowania", notowania)
            udane += "oprocentowanie" not in w
        except Exception as blad:
            print(f"{w['symbol']}: {blad}", file=sys.stderr)
            if not plik.exists():
                print(f"POMINIĘTO {w['symbol']}: brak danych", file=sys.stderr)
                continue
            # Zostają poprzednie dane, a strona oznaczy je jako nieaktualne.
            stare = json.loads(plik.read_text(encoding="utf-8"))
            waluta, notowania, aktualne = stare["waluta"], stare["notowania"], False
        spis.append({**w, "plik": plik.name, "waluta": waluta, "aktualne": aktualne,
                     "data": notowania[-1][0], "kurs": notowania[-1][1],
                     "poprzedni": notowania[-2][1], "ostatnie": [k for _, k in notowania[-30:]]})
        print(f"{w['symbol']}: {notowania[-1][1]} {waluta} ({notowania[-1][0]})")

    if not udane and any("oprocentowanie" not in w for w in walory):
        sys.exit("Nie udało się pobrać żadnego notowania. Strona zostaje bez zmian.")

    uzywane = {s["plik"] for s in spis} | {"spis.json"}
    for plik in DANE.glob("*.json"):
        if plik.name not in uzywane:
            plik.unlink()
    zapisz(DANE / "spis.json",
           {"pobrano": datetime.now(timezone.utc).isoformat(timespec="seconds")}, "walory", spis)


if __name__ == "__main__":
    main()
