"use strict";

const $ = (id) => document.getElementById(id);
// Dane są na osobnej gałęzi, żeby ich zapis nie wymagał publikowania strony od nowa.
const DANE = location.hostname === "localhost"
  ? "data/" : "https://raw.githubusercontent.com/GrzegorzLuba/Finansowa/dane/data/";
const ZAKRESY = [
  ["1 dzień", null],   // przebieg ostatniej sesji, bez daty początkowej
  ["1 mies.", (d) => d.setUTCMonth(d.getUTCMonth() - 1)],
  ["3 mies.", (d) => d.setUTCMonth(d.getUTCMonth() - 3)],
  ["6 mies.", (d) => d.setUTCMonth(d.getUTCMonth() - 6)],
  ["Ten rok", (d) => d.setUTCFullYear(d.getUTCFullYear() - 1, 11, 31)],
  ["1 rok", (d) => d.setUTCFullYear(d.getUTCFullYear() - 1)],
  ["5 lat", (d) => d.setUTCFullYear(d.getUTCFullYear() - 5)],
];

let spis = [];
let walor = null;      // wybrany wpis ze spisu
let historia = [];     // cała historia wybranego waloru: [[data, kurs], ...]
let widok = [];        // część historii w wybranym zakresie
let przebieg = [];     // kursy z ostatniej sesji: [[czas, kurs], ...]; bywa pusty
let zakres = 1;            // przy wejściu na stronę: 1 miesiąc
const pamiec = new Map();

// ---------- formatowanie ----------
const miejsca = (k) => (Math.abs(k) < 10 ? 4 : 2);
const liczba = (k, m = miejsca(k)) =>
  k.toLocaleString("pl-PL", { minimumFractionDigits: m, maximumFractionDigits: m, useGrouping: "always" });
const kwota = (k, waluta) => `${liczba(k)} ${waluta}`.trim();
const dzien = (d, opcje = { day: "numeric", month: "long", year: "numeric" }) =>
  new Date(d).toLocaleDateString("pl-PL", { ...opcje, timeZone: "UTC" });

const godzina = (d) => new Date(d).toLocaleTimeString("pl-PL", { hour: "numeric", minute: "2-digit", timeZone: "Europe/Warsaw" });
/** Opis punktu wykresu: "2026-12-22" to dzień, a "2026-12-22T08:05Z" to godzina w Polsce. */
const chwila = (d) => (d.length > 10 ? godzina(d) : dzien(d));

function el(znacznik, atrybuty = {}, ...dzieci) {
  const e = document.createElement(znacznik);
  for (const [k, v] of Object.entries(atrybuty)) e.setAttribute(k, v);
  e.append(...dzieci);
  return e;
}
function svg(znacznik, atrybuty = {}, tekst) {
  const e = document.createElementNS("http://www.w3.org/2000/svg", znacznik);
  for (const [k, v] of Object.entries(atrybuty)) e.setAttribute(k, v);
  if (tekst !== undefined) e.textContent = tekst;
  return e;
}
function zmiana(od, doK, dopisek = "") {
  const p = (doK / od - 1) * 100;
  const zero = Math.abs(p) < 0.005;
  const e = el("span", { class: zero ? "" : p > 0 ? "wzrost" : "spadek" });
  if (!zero) e.append(el("span", { class: "strzalka", "aria-hidden": "true" }, p > 0 ? "▲ " : "▼ "));
  e.append(`${zero ? "" : p > 0 ? "+" : "−"}${liczba(Math.abs(p), 2)}%${dopisek}`);
  return e;
}

function zeZnakiem(k, jednostka, m = 2) {
  const zero = Math.abs(k) < 0.5 / 10 ** m;
  const e = el("span", { class: zero ? "" : k > 0 ? "wzrost" : "spadek" });
  if (!zero) e.append(el("span", { class: "strzalka", "aria-hidden": "true" }, k > 0 ? "▲ " : "▼ "));
  e.append(`${zero ? "" : k > 0 ? "+" : "−"}${liczba(Math.abs(k), m)}${jednostka}`);
  return e;
}

const GRAMY_W_UNCJI = 31.1034768;   // uncja trojańska
/** Metale (w walory.json: "cena_za": "uncja") mają też cenę w złotych za uncję i za gram. */
function pokazCeneWZlotych(w) {
  const waluta = spis.find((x) => x.symbol === `${w.waluta}PLN=X`);
  $("w-zlotych").hidden = w.cena_za !== "uncja" || !waluta;
  if ($("w-zlotych").hidden) return;
  const uncja = w.kurs * waluta.kurs;
  $("w-zlotych").replaceChildren(
    el("span", {}, `${liczba(uncja, 2)} PLN za uncję`), ", ", el("span", {}, `${liczba(uncja / GRAMY_W_UNCJI, 2)} PLN za gram`),
    el("small", {}, `Po kursie ${liczba(waluta.kurs)} PLN za 1 ${w.waluta}`));
}

/** Na przykład: ▲ +0,40 PLN (+0,12%) */
const zmianaKwotowa = (od, doKursu, waluta) =>
  zeZnakiem(doKursu - od, ` ${waluta} (${zmiana(od, doKursu).lastChild.textContent})`, miejsca(doKursu));

// ---------- lista ----------
function rysujListe() {
  $("lista").replaceChildren();
  const grupy = Map.groupBy ? Map.groupBy(spis, (w) => w.grupa) : spis.reduce(
    (m, w) => m.set(w.grupa, [...(m.get(w.grupa) || []), w]), new Map());
  for (const [grupa, walory] of grupy) {
    $("lista").append(el("h3", {}, grupa));
    for (const w of walory) {
      const p = el("button", { type: "button", "data-symbol": w.symbol },
        el("span", { class: "nazwa" }, w.nazwa, el("small", {}, w.aktualne ? (w.symbol === w.nazwa ? "" : w.symbol) : `nieaktualne, z ${dzien(w.data)}`)),
        el("span", { class: "liczby" }, liczba(w.kurs), el("span", { class: "waluta" }, ` ${w.waluta}`), el("small", {}, zmiana(w.poprzedni, w.kurs))));
      p.addEventListener("click", () => {
        location.hash = encodeURIComponent(w.symbol);
        if (matchMedia("(max-width: 860px)").matches) $("szczegoly").scrollIntoView();
      });
      $("lista").append(p);
    }
  }
}

// ---------- szczegóły ----------
async function wybierz() {
  const symbol = decodeURIComponent(location.hash.slice(1));
  const w = spis.find((x) => x.symbol === symbol) || spis[0];
  for (const p of $("lista").querySelectorAll("button")) {
    p.toggleAttribute("aria-current", p.dataset.symbol === w.symbol);
  }
  try {
    if (!pamiec.has(w.symbol)) pamiec.set(w.symbol, await json(DANE + w.plik));
  } catch (e) {
    return komunikat(`Nie udało się wczytać historii: ${w.nazwa}. Odśwież stronę.`);
  }
  walor = w;
  historia = pamiec.get(w.symbol).notowania;
  przebieg = pamiec.get(w.symbol).dzien || [];
  $("szczegoly").hidden = false;
  $("nazwa").textContent = w.nazwa;
  $("symbol").textContent = [w.symbol !== w.nazwa && w.symbol, w.opis].filter(Boolean).join(" · ");
  $("kurs").replaceChildren(liczba(w.kurs), " ", el("span", {}, w.waluta));
  pokazCeneWZlotych(w);
  $("zmiana").replaceChildren("Zmiana dzienna: ",
    zmianaKwotowa(w.poprzedni, w.kurs, w.waluta));
  pokazDywidendy(pamiec.get(w.symbol).dywidendy);
  pokazZakres();
}

const DZIEN_MS = 864e5;
/** Najbliższe cztery terminy z listy ["MM-DD", ...], bez tych, dla których dywidenda jest już ogłoszona lub wypłacona. */
function najblizszeTerminy(terminy, dywidendy, dzis) {
  const rok = Number(dzis.slice(0, 4));
  // Gdy nie znamy dnia wypłaty, przyjmujemy do porównania miesiąc po odcięciu prawa.
  const znane = dywidendy.map((d) => (d.wyplata ? Date.parse(d.wyplata) : Date.parse(d.odciecie) + 30 * DZIEN_MS));
  return [rok, rok + 1].flatMap((r) => terminy.map((t) => `${r}-${t}`))
    .filter((t) => t >= dzis && !znane.some((z) => Math.abs(z - Date.parse(t)) < 45 * DZIEN_MS))
    .slice(0, 4);
}

/** Nowa dywidenda przychodzi z Yahoo sama, a jej dzień wypłaty dopisuje się w walory.json. */
function pokazDywidendy(dywidendy = []) {
  const dzis = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" });
  const wiersz = (...pola) => el("tr", {}, ...pola.map((p) => el("td", {}, p)));
  const kwotaD = (d) => `${liczba(d.kwota, 2)} ${walor.waluta}`;
  const wyplacone = dywidendy.filter((d) => d.wyplata && d.wyplata <= dzis).reverse();
  const ogloszone = dywidendy.filter((d) => !d.wyplata || d.wyplata > dzis);
  const terminy = najblizszeTerminy(walor.planowane || [], dywidendy, dzis);

  // Procent liczymy od kursu zamknięcia z dnia „Kup najpóźniej”, więc później się nie zmienia.
  const kursZDnia = (data) => historia.findLast(([d]) => d <= data)?.[1];
  const procent = (d) => { const k = kursZDnia(d.kupno); return k ? d.kwota / k * 100 : 0; };
  $("wyplacone").querySelector("tbody").replaceChildren(...wyplacone.map((d) => {
    const kurs = kursZDnia(d.kupno);
    const w = wiersz(dzien(d.wyplata), kwotaD(d), dzien(d.kupno));
    if (kurs) w.children[1].append(el("small", {}, `${liczba(procent(d), 2)}% z ${liczba(kurs)}`));
    return w;
  }));
  // Tylko 12 miesięcy, żeby wynik był stopą roczną i nie rósł wraz z długością listy.
  const rokTemu = `${Number(dzis.slice(0, 4)) - 1}${dzis.slice(4)}`;
  const suma = (lista, pole) => lista.reduce((s, d) => s + pole(d), 0);
  $("wyplacone").querySelector("tfoot").replaceChildren(
    wiersz("Razem", kwotaD({ kwota: suma(wyplacone, (d) => d.kwota) }), ""),
    wiersz("Rocznie", `${liczba(suma(wyplacone.filter((d) => d.wyplata > rokTemu), procent), 2)}%`, ""));
  $("planowane").querySelector("tbody").replaceChildren(
    ...ogloszone.map((d) => wiersz(d.wyplata ? dzien(d.wyplata) : "jeszcze nieznany", kwotaD(d), dzien(d.kupno))),
    ...terminy.map((t) => wiersz(`ok. ${dzien(t)}`, "nieogłoszona", "nieogłoszony")));
  $("planowane-opis").textContent = walor.planowane_opis || "";
  $("wyplacone").hidden = !wyplacone.length;
  $("planowane").hidden = !ogloszone.length && !terminy.length;
  $("dywidendy").hidden = $("wyplacone").hidden && $("planowane").hidden;
}

function pokazZakres() {
  const jestDzien = przebieg.length > 1;
  // Gdy nie udało się pobrać kursów z dnia, pokazujemy najkrótszy z pozostałych zakresów.
  const wybrany = zakres === 0 && !jestDzien ? 1 : zakres;
  [...$("zakresy").children].forEach((p, i) => {
    p.setAttribute("aria-pressed", String(i === wybrany));
    p.hidden = i === 0 && !jestDzien;
  });
  widok = wybrany === 0 ? przebieg : wytnij(ZAKRESY[wybrany][1]);

  const kursy = widok.map(([, k]) => k);
  const min = widok[kursy.indexOf(Math.min(...kursy))], max = widok[kursy.indexOf(Math.max(...kursy))];
  const pozycja = (nazwa, ...wartosc) => el("div", {}, el("dt", {}, nazwa), el("dd", {}, ...wartosc));
  // W ciągu dnia liczy się zmiana od poprzedniego zamknięcia, tak jak w „Zmianie dziennej” nad wykresem.
  const [start, koniec, od] = wybrany === 0
    ? [walor.poprzedni, walor.kurs, "poprzedniego zamknięcia"] : [kursy[0], kursy.at(-1), dzien(widok[0][0])];
  $("podsumowanie").replaceChildren(
    pozycja(`Zmiana od ${od}`, zmianaKwotowa(start, koniec, walor.waluta)),
    pozycja(`Najniżej, ${chwila(min[0])}`, kwota(min[1], walor.waluta)),
    pozycja(`Najwyżej, ${chwila(max[0])}`, kwota(max[1], walor.waluta)));
  const dywidendy = pamiec.get(walor.symbol).dywidendy;
  if (dywidendy) {
    // Kto kupił po kursie z początku zakresu, dostaje dywidendy z odcięciem prawa po tym dniu.
    const odDnia = wybrany === 0 ? historia.at(-2)[0] : widok[0][0];
    const suma = dywidendy.filter((d) => d.odciecie > odDnia).reduce((s, d) => s + d.kwota, 0);
    const opis = suma ? `Całkowity zwrot, w tym dywidendy ${liczba(suma, 2)} ${walor.waluta}` : "Całkowity zwrot, bez dywidend w tym okresie";
    $("podsumowanie").children[0].after(pozycja(opis, zmianaKwotowa(start, koniec + suma, walor.waluta)));
  }
  if (wybrany === 0) $("podsumowanie").prepend(pozycja("Sesja", dzien(widok.at(-1)[0])));
  rysujWykres();
}

/** Część historii od daty, którą ustawia przesun(data). */
function wytnij(przesun) {
  const od = new Date(historia.at(-1)[0]);
  przesun(od);
  const granica = od.toISOString().slice(0, 10);
  // Punktem odniesienia jest ostatnie zamknięcie nie późniejsze niż początek zakresu.
  let start = historia.findIndex(([d]) => d > granica);
  start = Math.max(0, start - 1);
  return historia.length - start < 2 ? historia.slice(-2) : historia.slice(start);
}

// ---------- wykres ----------
function podzialkaY(min, max, ile) {
  const surowy = (max - min) / ile, rzad = 10 ** Math.floor(Math.log10(surowy));
  const krok = [1, 2, 2.5, 5, 10].map((m) => m * rzad).find((k) => k >= surowy);
  const wynik = [];
  for (let i = Math.ceil(min / krok); i * krok <= max; i++) wynik.push(i * krok);
  const m = Math.max(0, -Math.floor(Math.log10(krok) + 1e-9)) + (/^25/.test(String(krok / rzad * 10)) ? 1 : 0);
  return wynik.map((k) => [k, liczba(k, Math.min(m, 6))]);
}
function podzialkaX(szerokosc) {
  const t0 = Date.parse(widok[0][0]), dni = (Date.parse(widok.at(-1)[0]) - t0) / 864e5;
  const maks = Math.max(3, Math.floor(szerokosc / 65));
  const wynik = [];
  if (widok[0][0].length > 10) {
    const co = [1, 2, 3, 4, 6].find((h) => dni * 24 / h <= maks) || 8;
    for (let t = Math.ceil(t0 / 36e5) * 36e5; t < t0 + dni * 864e5; t += 36e5) {
      if (parseInt(godzina(t), 10) % co === 0) wynik.push([t, godzina(t)]);
    }
    return wynik;
  }
  if (dni <= 45) {
    const co = Math.ceil(dni / maks);
    for (let i = co; i < dni; i += co) wynik.push([t0 + i * 864e5, { day: "numeric", month: "short" }]);
    return wynik;
  }
  const co = [1, 2, 3, 4, 6, 12].find((m) => dni / 30.4 / m <= maks) || 24;
  const d = new Date(t0);
  d.setUTCDate(1);
  for (d.setUTCMonth(d.getUTCMonth() + 1); d <= Date.parse(widok.at(-1)[0]); d.setUTCMonth(d.getUTCMonth() + 1)) {
    if (d.getUTCMonth() % co) continue;
    wynik.push([+d, co === 12 || co === 24 || d.getUTCMonth() === 0 ? { year: "numeric" } : { month: "short" }]);
  }
  return wynik;
}

let wskaz = () => {};   // pokazuje celownik na punkcie o danym numerze
let wskazany = null;

function rysujWykres() {
  const W = $("wykres").clientWidth, H = $("wykres").clientHeight;
  if (!W || !widok.length) return;
  const kursy = widok.map(([, k]) => k), czasy = widok.map(([d]) => Date.parse(d));
  let min = Math.min(...kursy), max = Math.max(...kursy);
  const zapas = (max - min) * 0.06 || max * 0.01;
  min -= zapas; max += zapas;

  const osY = podzialkaY(min, max, H < 300 ? 4 : 5);
  const prawy = 12 + Math.max(...osY.map(([, t]) => t.length)) * 7;
  const dol = H - 24, gora = 8, szer = W - prawy;
  const x = (t) => ((t - czasy[0]) / (czasy.at(-1) - czasy[0])) * (szer - 8) + 2;
  const y = (k) => dol - ((k - min) / (max - min)) * (dol - gora);

  const s = svg("svg", { viewBox: `0 0 ${W} ${H}` });
  for (const [k, t] of osY) {
    s.append(svg("line", { x1: 0, x2: szer, y1: y(k), y2: y(k), class: "siatka" }),
      svg("text", { x: W, y: y(k) + 4, "text-anchor": "end" }, t));
  }
  let koniec = -Infinity;
  for (const [t, opcje] of podzialkaX(szer)) {
    if (x(t) < 20 || x(t) > szer - 16 || x(t) - koniec < 48) continue;
    koniec = x(t);
    s.append(svg("text", { x: x(t), y: H - 6, "text-anchor": "middle" }, typeof opcje === "string" ? opcje : dzien(t, opcje)));
  }
  const punkty = kursy.map((k, i) => `${x(czasy[i]).toFixed(1)},${y(k).toFixed(1)}`);
  s.append(
    svg("path", { class: "pole", d: `M${x(czasy[0])},${dol}L${punkty.join("L")}L${x(czasy.at(-1))},${dol}Z` }),
    svg("path", { class: "seria", d: `M${punkty.join("L")}` }));
  if (widok === przebieg && walor.poprzedni > min && walor.poprzedni < max) {
    s.append(svg("line", { x1: 0, x2: szer, y1: y(walor.poprzedni), y2: y(walor.poprzedni), class: "odniesienie" }),
      svg("text", { x: szer - 4, y: y(walor.poprzedni) + (y(walor.poprzedni) < 30 ? 16 : -6), "text-anchor": "end" }, "Poprzednie zamknięcie"));
  }
  const celownik = svg("line", { y1: gora, y2: dol, class: "celownik", visibility: "hidden" });
  const punkt = svg("circle", { r: 5, class: "punkt", cx: x(czasy.at(-1)), cy: y(kursy.at(-1)) });
  s.append(celownik, punkt);

  const dymek = el("div", { id: "dymek", hidden: "" });
  $("wykres").replaceChildren(s, dymek);
  $("wykres").setAttribute("aria-label",
    `Wykres kursu: ${walor.nazwa}, od ${chwila(widok[0][0])} do ${chwila(widok.at(-1)[0])}. Strzałki w lewo i prawo pokazują kolejne punkty.`);

  wskazany = null;
  wskaz = (i) => {
    wskazany = i;
    const n = i ?? kursy.length - 1, px = x(czasy[n]);
    punkt.setAttribute("cx", px);
    punkt.setAttribute("cy", y(kursy[n]));
    celownik.setAttribute("visibility", i === null ? "hidden" : "visible");
    dymek.hidden = i === null;
    if (i === null) return;
    celownik.setAttribute("x1", px);
    celownik.setAttribute("x2", px);
    dymek.replaceChildren(el("b", {}, kwota(kursy[n], walor.waluta)), chwila(widok[n][0]));
    const sz = dymek.offsetWidth;
    // Okienko w tej połowie wysokości, w której nie zasłania wskazanego punktu.
    dymek.style.top = `${y(kursy[n]) < H / 2 ? dol - dymek.offsetHeight : 0}px`;
    dymek.style.left = `${px + 12 + sz > szer ? Math.max(0, px - 12 - sz) : px + 12}px`;
  };
  wskaz.zPiksela = (px) => {
    let naj = 0;
    czasy.forEach((t, i) => { if (Math.abs(x(t) - px) < Math.abs(x(czasy[naj]) - px)) naj = i; });
    wskaz(naj);
  };
}

// ---------- start ----------
async function json(adres) {
  const odp = await fetch(adres, { cache: "no-cache" });
  if (!odp.ok) throw new Error(`${adres}: ${odp.status}`);
  return odp.json();
}
function komunikat(tekst) {
  $("komunikat").textContent = tekst;
  $("komunikat").hidden = false;
}

ZAKRESY.forEach(([nazwa], i) => {
  const p = el("button", { type: "button" }, nazwa);
  p.addEventListener("click", () => { zakres = i; pokazZakres(); });
  $("zakresy").append(p);
});
const naWykresie = (e) => wskaz.zPiksela(e.clientX - $("wykres").getBoundingClientRect().left);
$("wykres").addEventListener("pointermove", naWykresie);
$("wykres").addEventListener("pointerdown", naWykresie);
// Po dotknięciu okienko zostaje, aż ktoś dotknie poza wykresem.
$("wykres").addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") wskaz(null); });
document.addEventListener("pointerdown", (e) => { if (!$("wykres").contains(e.target)) wskaz(null); });
$("wykres").addEventListener("blur", () => wskaz(null));
$("wykres").addEventListener("keydown", (e) => {
  const krok = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (!krok) return;
  e.preventDefault();
  wskaz(Math.min(widok.length - 1, Math.max(0, (wskazany ?? widok.length - 1) + krok)));
});
new ResizeObserver(() => walor && rysujWykres()).observe($("wykres"));
addEventListener("hashchange", wybierz);

let pobrano = "";
let opisy = [];
function pokazDane(dane) {
  $("komunikat").hidden = true;
  // Kursy są z gałęzi dane, a nazwy i opisy z walory.json, więc zmiana opisu działa od razu z nową wersją strony.
  spis = opisy.flatMap((o) => dane.walory.filter((w) => w.symbol === o.symbol).map((w) => ({ ...w, ...o })));
  pobrano = dane.pobrano;
  $("pobrano").textContent = `Dane pobrano ${new Date(pobrano).toLocaleString("pl-PL", { dateStyle: "long", timeStyle: "short" })}`;
  pamiec.clear();
  rysujListe();
  return wybierz();
}

/** Otwarta strona sama sprawdza, czy są nowsze kursy. */
async function odswiezWTle() {
  if (document.hidden || !pobrano) return;
  try {
    const dane = await json(DANE + "spis.json");
    if (Date.parse(dane.pobrano) > Date.parse(pobrano)) await pokazDane(dane);
  } catch { /* brak sieci: zostają obecne dane, następna próba za chwilę */ }
}
setInterval(odswiezWTle, 60 * 1000);
document.addEventListener("visibilitychange", odswiezWTle);

/**
 * Przeglądarka może pokazać starą kopię strony. Porównujemy więc wczytane pliki
 * z tymi na serwerze i gdy jest nowsza wersja, wczytujemy stronę ponownie.
 */
const PLIKI_STRONY = [location.href.split("#")[0], "walory.json",
  ...[...document.querySelectorAll("script[src], link[rel=stylesheet]")].map((e) => e.src || e.href)];
const trescPlikow = (cache) => Promise.all(PLIKI_STRONY.map(async (p) => {
  const odp = await fetch(p, { cache });
  if (!odp.ok) throw new Error(`${p}: ${odp.status}`);
  return odp.text();
}));
const wczytanaWersja = trescPlikow("force-cache").catch(() => null);
let ostatnieSprawdzenie = 0;
async function sprawdzWersje() {
  if (document.hidden || Date.now() - ostatnieSprawdzenie < 60 * 1000) return;
  ostatnieSprawdzenie = Date.now();
  try {
    const stara = await wczytanaWersja, nowa = await trescPlikow("no-cache");
    if (stara && nowa.some((tresc, i) => tresc !== stara[i])) location.reload();
  } catch { /* brak sieci: sprawdzimy później */ }
}
setInterval(sprawdzWersje, 2 * 60 * 1000);
document.addEventListener("visibilitychange", sprawdzWersje);
addEventListener("load", sprawdzWersje);

(async () => {
  try {
    const [walory, dane] = await Promise.all([json("walory.json"), json(DANE + "spis.json")]);
    opisy = walory;
    pokazDane(dane);
  } catch (e) {
    return komunikat("Nie udało się wczytać notowań. Odśwież stronę za chwilę.");
  }
})();
