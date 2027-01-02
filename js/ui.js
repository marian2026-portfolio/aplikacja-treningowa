// Wspólne klocki ekranów: komunikaty, odczyt pól, reset.
import { query, queryOne } from "./baza.js";
import { addDays, longDate, mondayOf } from "./format.js";
import { draw } from "./nawigacja.js";

export const $ = (selector, parent = document) => parent.querySelector(selector);
export const $$ = (selector, parent = document) => [...parent.querySelectorAll(selector)];
export const app = $("#app");

// ---------- Komunikaty ----------

let toastTimer;

/** Komunikat na dole ekranu. Z funkcją undo pokazuje też przycisk Cofnij. */
export function toast(message, undo) {
  const box = $("#toast");
  const text = document.createElement("span");
  text.textContent = message;
  box.replaceChildren(text);
  if (undo) {
    const button = document.createElement("button");
    button.textContent = "Cofnij";
    button.onclick = guard(async () => {
      box.hidden = true;
      await undo();
      await draw();
    });
    box.append(button);
  }
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (box.hidden = true), undo ? 12000 : 4500);
}

const FRIENDLY_ERRORS = [
  [/plan_item.weekday/, "To ćwiczenie jest już w tym dniu."],
  [/CHECK constraint/, "Ta liczba jest poza możliwym zakresem."],
];

export function showError(error) {
  const known = FRIENDLY_ERRORS.find(([pattern]) => pattern.test(error.message));
  toast(known ? known[1] : error.message);
}

/** Owija funkcję tak, że jej błąd pojawia się jako komunikat. */
export const guard = (action) => async (...args) => {
  try {
    return await action(...args);
  } catch (error) {
    showError(error);
  }
};

// ---------- Pola ----------

/** Liczba z pola (przecinek albo kropka). Puste pole to null, zła wartość to błąd. */
export function readNumber(input) {
  const max = Number(input.dataset.max || 10000);
  const text = input.value.trim().replace(",", ".");
  input.classList.remove("err");
  if (!text) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value < 0 || value > max) {
    input.classList.add("err");
    throw Error(`Wpisz liczbę od 0 do ${max}, np. 82,5.`);
  }
  return value;
}

/** Wszystkie pola z atrybutem data-k jako obiekt: { weight: 80, reps: 5, note: "ok" } */
export function readFields(parent) {
  const entries = $$("input[data-k]", parent).map((input) => {
    const key = input.dataset.k;
    return [key, key === "note" ? input.value.trim() : readNumber(input)];
  });
  return Object.fromEntries(entries);
}

export const isEmpty = (fields) => Object.values(fields).every((value) => value == null || value === "");

/** Pole tekstowe, które zawsze ma wysokość swojego tekstu (ale nie mniej niż rows). */
export function autoGrow(field) {
  const fit = () => {
    const scroll = scrollY;
    field.style.height = "auto";
    field.style.height = field.scrollHeight + field.offsetHeight - field.clientHeight + "px";
    if (scrollY !== scroll) scrollTo(0, scroll);
  };
  field.addEventListener("input", fit);
  // Szerokość zmienia się przy obrocie telefonu i przy rozwinięciu ukrytej części.
  let width = 0;
  new ResizeObserver(() => {
    if (field.offsetWidth === width) return;
    width = field.offsetWidth;
    if (width) fit();
  }).observe(field);
}

// ---------- Sekcje rozwijane ----------
// To, co rozwinięte, zapamiętuje urządzenie. To wygoda, nie dane, więc nie trafia do bazy.

const FOLDS_KEY = "rozwiniete";

function openFolds() {
  try {
    return new Set(JSON.parse(localStorage.getItem(FOLDS_KEY)) ?? []);
  } catch {
    return new Set();
  }
}

/** Sekcja z nagłówkiem do klikania. hint to krótka informacja widoczna też po zwinięciu. */
export const foldSection = (name, title, content, hint = "") => `<section>
  <details data-fold="${name}" ${openFolds().has(name) ? "open" : ""}><summary><h2>${title}</h2><span class="mute sm hint">${hint}</span></summary>
  <div class="foldbody">${content}</div></details></section>`;

export function connectFolds() {
  $$("[data-fold]").forEach((details) => {
    details.ontoggle = () => {
      const folds = openFolds();
      if (details.open) folds.add(details.dataset.fold);
      else folds.delete(details.dataset.fold);
      try {
        localStorage.setItem(FOLDS_KEY, JSON.stringify([...folds]));
      } catch {
        // bez pamięci przeglądarki sekcje po prostu startują zwinięte
      }
    };
  });
}

// ---------- Reset ----------
// Reset tylko ukrywa wiersze (deleted_at), dlatego da się go cofnąć.

const RESETS = {
  sets: { table: "set_log", where: "workout_id IN (SELECT id FROM workout WHERE date BETWEEN ? AND ?)", done: "Zresetowano trening" },
  tests: { table: "test_result", where: "date BETWEEN ? AND ?", done: "Zresetowano testy" },
};

export function resetSection(kind, day) {
  const monday = mondayOf(day);
  return `<section>
    <h2>Reset</h2>
    <p class="mute sm">Usuwa wpisane wyniki. Zaraz potem możesz to cofnąć.</p>
    <div class="line">
      <button class="btn bad" data-reset="${kind}" data-from="${day}" data-to="${day}">Resetuj dzień</button>
      <button class="btn bad" data-reset="${kind}" data-from="${monday}" data-to="${addDays(monday, 6)}">Resetuj tydzień</button>
    </div>
  </section>`;
}

export async function reset({ reset: kind, from, to }) {
  const { table, where, done } = RESETS[kind];
  const { n } = await queryOne(`SELECT count(*) n FROM ${table} WHERE deleted_at IS NULL AND ${where}`, from, to);
  if (!n) return toast("Tu nie ma żadnych wpisów do usunięcia.");

  const stamp = new Date().toISOString();
  await query(`UPDATE ${table} SET deleted_at=? WHERE deleted_at IS NULL AND ${where}`, stamp, from, to);
  await draw();
  const scope = from === to ? longDate(from) : `tydzień od ${longDate(from)}`;
  toast(`${done}: ${scope}.`, () => query(`UPDATE ${table} SET deleted_at=NULL WHERE deleted_at=?`, stamp));
}
