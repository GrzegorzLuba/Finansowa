"use strict";

// Przycisk „Odśwież dane”: uruchamia pobieranie w GitHub Actions i czeka na nowy plik w repozytorium.
const API = "https://api.github.com/repos/GrzegorzLuba/Finansowa";
const KLUCZ_GITHUB = "notowania-klucz-github";
const CO_ILE_MS = 5000;
const LIMIT_MS = 180000;

const klucz = {
  wez() { try { return localStorage.getItem(KLUCZ_GITHUB); } catch { return null; } },
  zapisz(k) { localStorage.setItem(KLUCZ_GITHUB, k); },
  usun() { try { localStorage.removeItem(KLUCZ_GITHUB); } catch { /* nic nie było zapisane */ } },
};
class BladKlucza extends Error {}

function github(sciezka, opcje = {}, naglowki = {}) {
  const k = klucz.wez();
  return fetch(API + sciezka, {
    cache: "no-store", ...opcje,
    headers: { Accept: "application/vnd.github+json", ...(k && { Authorization: `Bearer ${k}` }), ...naglowki },
  });
}
// Dane z repozytorium są dostępne od razu, a publikacja strony trwa jeszcze około minuty.
const plikZRepozytorium = (adres) => github(`/contents/${adres}?ref=main`, {}, { Accept: "application/vnd.github.raw+json" });

function stan(tekst) {
  $("odswiez-stan").textContent = tekst;
  $("odswiez-stan").hidden = !tekst;
}

/** Wczytuje spis z repozytorium i pokazuje go, jeśli jest nowszy niż ten na ekranie. */
async function wczytajNowsze() {
  const odp = await plikZRepozytorium("data/spis.json");
  if (odp.status === 401) throw new BladKlucza("Klucz z GitHuba wygasł albo jest błędny. Wklej nowy.");
  if (!odp.ok) throw new Error(`GitHub: ${odp.status}`);
  const dane = await odp.json();
  if (Date.parse(dane.pobrano) <= Date.parse(pobrano)) return false;
  pobierzPlik = plikZRepozytorium;
  await pokazDane(dane);
  return true;
}

async function uruchomPobieranie() {
  const odp = await github("/actions/workflows/strona.yml/dispatches", { method: "POST", body: JSON.stringify({ ref: "main" }) });
  if (odp.ok) return;
  if (odp.status === 401) throw new BladKlucza("Klucz z GitHuba wygasł albo jest błędny. Wklej nowy.");
  if (odp.status === 403 || odp.status === 404) {
    throw new BladKlucza("Ten klucz nie może uruchomić pobierania. Potrzebuje dostępu do Finansowa i uprawnienia „Actions: Read and write”.");
  }
  throw new Error(`GitHub: ${odp.status}`);
}

async function odswiez() {
  $("odswiez").disabled = true;
  try {
    if (!klucz.wez()) {
      const nowsze = await wczytajNowsze();
      stan(nowsze ? "Wczytano najnowsze zapisane dane." : "Na stronie są już najnowsze zapisane dane.");
      $("klucz").hidden = false;
      return;
    }
    stan("Pobieram nowe kursy. To trwa około pół minuty.");
    await uruchomPobieranie();
    const koniec = Date.now() + LIMIT_MS;
    while (Date.now() < koniec) {
      await new Promise((r) => setTimeout(r, CO_ILE_MS));
      if (await wczytajNowsze()) return stan("Pobrano nowe dane. Poza godzinami sesji kursy mogą być takie same.");
    }
    stan("GitHub jeszcze nie skończył pobierania. Kliknij ponownie za kilka minut.");
  } catch (e) {
    if (e instanceof BladKlucza) {
      klucz.usun();
      $("klucz").hidden = false;
      stan(e.message);
    } else {
      stan("Nie udało się odświeżyć danych. Sprawdź internet i spróbuj ponownie.");
    }
  } finally {
    $("odswiez").disabled = false;
  }
}

$("odswiez").addEventListener("click", odswiez);
$("klucz-zamknij").addEventListener("click", () => { $("klucz").hidden = true; });
$("klucz").addEventListener("submit", (e) => {
  e.preventDefault();
  const k = $("klucz-pole").value.trim();
  if (!k) return $("klucz-pole").focus();
  try { klucz.zapisz(k); } catch { return stan("Przeglądarka nie pozwala zapisać klucza."); }
  $("klucz-pole").value = "";
  $("klucz").hidden = true;
  odswiez();
});
