"use strict";

// Pozycje użytkownika. Są zapisane tylko w tej przeglądarce i nigdzie nie są wysyłane.
// { symbol: { cena, ilosc, kurs } }: cena w walucie waloru, kurs to złote za jednostkę waluty przy zakupie.
const KLUCZ = "notowania-pozycje";
const pozycje = (() => {
  try { return JSON.parse(localStorage.getItem(KLUCZ)) || {}; } catch { return {}; }
})();

/**
 * Cena jednostki waluty w złotych; undefined, gdy brak jej na liście walorów.
 * Pole "kurs" daje cenę aktualną, a "poprzedni" cenę z poprzedniego notowania.
 */
function kursPLN(waluta, walory, pole = "kurs") {
  if (waluta === "PLN") return 1;
  // Londyn podaje część cen w pensach (GBp).
  const [kod, dzielnik] = waluta === "GBp" ? ["GBP", 100] : [waluta, 1];
  const w = walory.find((x) => x.symbol === `${kod}PLN=X`);
  return w && w[pole] / dzielnik;
}

/**
 * Zysk z pozycji. Procenty nie wymagają ilości, a kwoty tak.
 * Zysk w złotych = z ceny (po kursie waluty z zakupu) + z waluty (od obecnej wartości).
 */
function policz(p, cenaTeraz, waluta, kursTeraz) {
  const wynik = { procentWaluta: (cenaTeraz / p.cena - 1) * 100 };
  if (p.ilosc) {
    wynik.zyskWaluta = p.ilosc * (cenaTeraz - p.cena);
    if (kursTeraz) wynik.wartosc = p.ilosc * cenaTeraz * kursTeraz;
  }
  const kursZakupu = waluta === "PLN" ? 1 : p.kurs;
  if (!kursZakupu || !kursTeraz) return wynik;
  wynik.procent = ((cenaTeraz * kursTeraz) / (p.cena * kursZakupu) - 1) * 100;
  if (p.ilosc) {
    wynik.koszt = p.ilosc * p.cena * kursZakupu;
    wynik.zysk = wynik.wartosc - wynik.koszt;
    wynik.zCeny = p.ilosc * (cenaTeraz - p.cena) * kursZakupu;
    wynik.zWaluty = p.ilosc * cenaTeraz * (kursTeraz - kursZakupu);
  }
  return wynik;
}

/** "1 234,56" -> 1234.56; puste pole -> null; błędny wpis -> NaN. */
function wczytajLiczbe(tekst) {
  const t = tekst.replace(/\s/g, "").replace(",", ".");
  if (!t) return null;
  return /^\d*\.?\d+$|^\d+\.$/.test(t) && Number(t) > 0 ? Number(t) : NaN;
}

/** Zmiana wartości pozycji w złotych od poprzedniego notowania, razem ze zmianą kursu waluty. */
function zmianaDzienna(p, w) {
  return p.ilosc * (w.kurs * kursPLN(w.waluta, spis) - w.poprzedni * kursPLN(w.waluta, spis, "poprzedni"));
}

const POLA = { cena: "cena", ilosc: "ilosc", kurs: "kurs-zakupu" };

function zeZnakiem(k, jednostka, m = 2) {
  const zero = Math.abs(k) < 0.5 / 10 ** m;
  const e = el("span", { class: zero ? "" : k > 0 ? "wzrost" : "spadek" });
  if (!zero) e.append(el("span", { class: "strzalka", "aria-hidden": "true" }, k > 0 ? "▲ " : "▼ "));
  e.append(`${zero ? "" : k > 0 ? "+" : "−"}${liczba(Math.abs(k), m)}${jednostka}`);
  return e;
}
const wpis = (nazwa, ...wartosc) => el("div", {}, el("dt", {}, nazwa), el("dd", {}, ...wartosc));
const obca = (w) => w.waluta !== "PLN";

/** Wypełnia formularz zapisaną pozycją wybranego waloru. */
function pokazPozycje() {
  const p = pozycje[walor.symbol] || {};
  $("cena-opis").textContent = `Średnia cena zakupu, ${walor.waluta}`;
  $("kurs-zakupu-opis").textContent = `Średni kurs przy zakupie, PLN za 1 ${walor.waluta}`;
  $("kurs-zakupu-pole").hidden = !obca(walor);
  for (const [pole, id] of Object.entries(POLA)) {
    $(id).value = p[pole] ? String(p[pole]).replace(".", ",") : "";
    $(id).removeAttribute("aria-invalid");
  }
  $("blad").hidden = true;
  pokazWynik();
}

function pokazWynik() {
  const p = pozycje[walor.symbol];
  const wiersze = [];
  let podpowiedz = "Wpisz średnią cenę zakupu, a strona policzy zysk. Dane zostają tylko w tej przeglądarce.";
  $("usun").hidden = !p;
  if (p?.cena) {
    const teraz = kursPLN(walor.waluta, spis);
    const w = policz(p, walor.kurs, walor.waluta, teraz);
    const braki = [];
    if (w.zysk !== undefined) wiersze.push(wpis("Zysk w złotych", zeZnakiem(w.zysk, " PLN")));
    if (w.procent !== undefined) wiersze.push(wpis("Zysk w złotych, %", zeZnakiem(w.procent, "%")));
    if (w.wartosc !== undefined) {
      wiersze.push(wpis("Zmiana dzienna", zeZnakiem(zmianaDzienna(p, walor), " PLN")),
        wpis("Wartość teraz", `${liczba(w.wartosc, 2)} PLN`));
    }
    if (obca(walor)) {
      if (w.zysk !== undefined) {
        wiersze.push(wpis("W tym ze zmiany ceny", zeZnakiem(w.zCeny, " PLN")),
          wpis("W tym ze zmiany kursu waluty", zeZnakiem(w.zWaluty, " PLN")));
      }
      if (w.zyskWaluta !== undefined) wiersze.push(wpis(`Zysk w ${walor.waluta}`, zeZnakiem(w.zyskWaluta, ` ${walor.waluta}`)));
      wiersze.push(wpis(`Zysk w ${walor.waluta}, %`, zeZnakiem(w.procentWaluta, "%")));
      if (!teraz) braki.push(`Brak kursu ${walor.waluta} do PLN na liście walorów, więc zysku w złotych nie da się policzyć.`);
      else if (!p.kurs) braki.push("Wpisz kurs waluty z dnia zakupu, żeby zobaczyć zysk w złotych.");
      else braki.push(`Kurs teraz: ${liczba(teraz, 4)} PLN za 1 ${walor.waluta}.`);
    }
    if (!p.ilosc) braki.push("Wpisz ilość, żeby zobaczyć kwoty.");
    podpowiedz = braki.join(" ");
  }
  $("wynik").replaceChildren(...wiersze);
  $("podpowiedz").textContent = podpowiedz;
}

function rysujPortfel() {
  const wiersze = [], pominiete = [];
  let wartosc = 0, koszt = 0, dzienna = 0;
  for (const w of spis) {
    const p = pozycje[w.symbol];
    if (!p) continue;
    const r = p.cena ? policz(p, w.kurs, w.waluta, kursPLN(w.waluta, spis)) : {};
    if (r.zysk === undefined) { pominiete.push(w.nazwa); continue; }
    wartosc += r.wartosc;
    koszt += r.koszt;
    const dzis = zmianaDzienna(p, w);
    dzienna += dzis;
    wiersze.push(el("tr", {}, el("td", {}, w.nazwa), el("td", {}, liczba(r.wartosc, 2)),
      el("td", {}, zeZnakiem(dzis, "")),
      el("td", {}, zeZnakiem(r.zysk, ""), el("small", {}, zeZnakiem(r.procent, "%")))));
  }
  $("portfel").hidden = !wiersze.length;
  $("portfel").querySelector("tbody").replaceChildren(...wiersze);
  if (wiersze.length) {
    $("portfel-suma").replaceChildren(
      wpis("Zysk", zeZnakiem(wartosc - koszt, " PLN")),
      wpis("Zysk, %", zeZnakiem((wartosc / koszt - 1) * 100, "%")),
      wpis("Zmiana dzienna", zeZnakiem(dzienna, " PLN")),
      wpis("Wartość", `${liczba(wartosc, 2)} PLN`),
      wpis("Koszt zakupu", `${liczba(koszt, 2)} PLN`));
  }
  $("portfel-uwaga").textContent = pominiete.length ? `Nie wliczono, bo brakuje danych: ${pominiete.join(", ")}.` : "";
}

function zapiszPozycje() {
  let zapisano = true;
  try { localStorage.setItem(KLUCZ, JSON.stringify(pozycje)); } catch { zapisano = false; }
  pokazWynik();
  rysujPortfel();
  rysujWykres();
  if (!zapisano) {
    $("blad").textContent = "Przeglądarka nie pozwala zapisać danych. Znikną po zamknięciu strony.";
    $("blad").hidden = false;
  }
}

$("pozycja").addEventListener("submit", (e) => e.preventDefault());
$("pozycja").addEventListener("input", () => {
  const p = {};
  let blad = false;
  for (const [pole, id] of Object.entries(POLA)) {
    const k = wczytajLiczbe($(id).value);
    $(id).setAttribute("aria-invalid", String(Number.isNaN(k)));
    if (Number.isNaN(k)) blad = true;
    else if (k !== null && (pole !== "kurs" || obca(walor))) p[pole] = k;
  }
  $("blad").textContent = "Wpisz liczbę większą od zera, np. 1234,56.";
  $("blad").hidden = !blad;
  if (blad) return;
  if (Object.keys(p).length) pozycje[walor.symbol] = p;
  else delete pozycje[walor.symbol];
  zapiszPozycje();
});
$("usun").addEventListener("click", () => {
  delete pozycje[walor.symbol];
  zapiszPozycje();
  pokazPozycje();
});
