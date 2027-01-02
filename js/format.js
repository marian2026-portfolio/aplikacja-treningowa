// Daty, liczby i teksty. Daty wszędzie mają postać "2026-12-31".

export const DAYS = ["", "Poniedziałek", "Wtorek", "Środa", "Czwartek", "Piątek", "Sobota", "Niedziela"];
export const DAYS_SHORT = ["", "Pn", "Wt", "Śr", "Cz", "Pt", "So", "Nd"];

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export const toDate = (text) => new Date(text + "T12:00");

export function toIso(date) {
  const two = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function addDays(text, days) {
  const date = toDate(text);
  date.setDate(date.getDate() + days);
  return toIso(date);
}

/** 1 = poniedziałek, 7 = niedziela */
export const weekday = (text) => ((toDate(text).getDay() + 6) % 7) + 1;
export const mondayOf = (text) => addDays(text, 1 - weekday(text));
export const weekNumber = (text, startDate) => Math.round((toDate(mondayOf(text)) - toDate(startDate)) / WEEK_MS) + 1;

export const longDate = (text, options = { day: "numeric", month: "long" }) => toDate(text).toLocaleDateString("pl-PL", options);
export const shortDate = (text) => (text ? longDate(text, { day: "2-digit", month: "2-digit", year: "numeric" }) : "–");

/** Liczba do pokazania: 82.5 -> "82,5", brak -> "–" */
export function number(value, decimals = 1) {
  if (value == null || value === "") return "–";
  return Number(value).toLocaleString("pl-PL", { maximumFractionDigits: decimals });
}

/** Liczba do wstawienia w pole: brak -> puste, bez spacji w tysiącach */
export const inputValue = (value) => (value == null ? "" : number(value, 2).replace(/\s/g, ""));

/** Minuty od północy -> "6:30" */
export const clockTime = (minutes) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
/** Godziny zaśnięcia baza liczy od południa (patrz v_night), tu wracamy do zwykłego zegara. */
export const asleepTime = (position) => clockTime((position + 720) % 1440);
/** 450 -> "7 h 30 min" */
export const duration = (minutes) => `${Math.floor(minutes / 60)} h` + (minutes % 60 ? ` ${Math.round(minutes % 60)} min` : "");

/** plural(3, "seria", "serie", "serii") -> "serie" */
export function plural(n, one, few, many) {
  if (n === 1) return one;
  const isFew = n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14);
  return isFew ? few : many;
}

/** Każdy tekst z bazy przechodzi przez escape(), zanim trafi do HTML. */
export const escape = (text) => String(text ?? "").replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
