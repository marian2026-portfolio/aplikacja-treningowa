// Statystyki czytania: cel na rok i wykresy.
// Nowa statystyka: napisz funkcję, która zwraca <section>, i dopisz ją w drawStats().
import { getClock, query, transaction } from "../baza.js";
import { number, plural } from "../format.js";
import { connectNumberWheel, numberWheelHtml } from "../kolko.js";
import { draw as redraw } from "../nawigacja.js";
import { $, guard, toast } from "../ui.js";
import { chart } from "../wykres.js";

const MAX_GOAL = 100;
const DEFAULT_GOAL = 12;
const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2027, i, 15).toLocaleDateString("pl-PL", { month: "short" }));
const booksText = (n) => `${n} ${plural(n, "książka", "książki", "książek")}`;

/** Strzałki z rokiem, wspólne dla zakładek Rok i Statystyki. */
export function yearBar(view, year, thisYear) {
  const next = year < thisYear ? `<a class="btn lite" href="#czytanie/${view}-${year + 1}" aria-label="Następny rok">›</a>` : '<span style="width:44px"></span>';
  return `<div class="dnav"><a class="btn lite" href="#czytanie/${view}-${year - 1}" aria-label="Poprzedni rok">‹</a><b>Rok ${year}</b>${next}</div>`;
}

export function pickYear(selected, today) {
  const thisYear = Number(today.slice(0, 4));
  const year = /^\d{4}$/.test(selected ?? "") && Number(selected) <= thisYear ? Number(selected) : thisYear;
  return { year, thisYear };
}

export async function drawStats(selected) {
  const { today } = await getClock();
  const { year, thisYear } = pickYear(selected, today);
  const [[goal], finished] = await transaction([
    ["SELECT * FROM v_reading_goal WHERE year=?", [year]],
    [`SELECT CAST(strftime('%m', finished_on) AS INTEGER) month, count(*) books FROM v_book
      WHERE status='finished' AND strftime('%Y', finished_on)=? GROUP BY 1`, [String(year)]],
  ]);
  const lastMonth = year === thisYear ? Number(today.slice(5, 7)) : 12;

  $("#view").innerHTML = yearBar("statystyki", year, thisYear) +
    goalSection(goal, year, year === thisYear) + booksChart(finished, goal?.goal, lastMonth);
  if (year === thisYear) connectGoal(goal, year);
}

// ---------- Cel ----------

function goalSection(goal, year, isThisYear) {
  const form = `<div id="goal-form" ${goal ? "hidden" : ""}>
    <div class="wheels">${numberWheelHtml("goal", `Ile książek chcesz przeczytać w ${year}?`, MAX_GOAL)}</div>
    <button class="btn main wide" id="save-goal" style="margin-top:14px">${goal ? "Zmień cel" : "Ustaw cel"}</button></div>`;
  if (!goal) return `<section><h2>Cel na rok</h2>${isThisYear ? form : '<p class="mute">W tym roku nie było celu.</p>'}</section>`;

  return `<section><div class="exh"><h2>Cel na rok</h2>${isThisYear ? '<button class="btn lite" id="edit-goal">Zmień</button>' : ""}</div>
    <p><span class="n big">${goal.finished}</span> <span class="mute">z ${goal.goal} książek</span></p>
    <div class="meter"><i style="width:${Math.min(100, (goal.finished / goal.goal) * 100)}%"></i></div>
    <p class="sm" style="margin:10px 0 0">${goalMessage(goal, isThisYear)}</p>${isThisYear ? form : ""}</section>`;
}

function goalMessage({ goal, finished, expected, days_left: daysLeft }, isThisYear) {
  const left = goal - finished;
  if (left <= 0) return left < 0 ? `Cel osiągnięty, i to z zapasem: +${booksText(-left)}.` : "Cel osiągnięty.";
  if (!isThisYear) return `Do celu zabrakło: ${booksText(left)}.`;
  const days = Math.max(1, Math.floor(daysLeft / left));
  const rhythm = `Żeby zdążyć, kończ jedną książkę co ${number(days, 0)} ${plural(days, "dzień", "dni", "dni")}.`;
  const behind = expected - finished;
  return behind > 0 ? `Jesteś do tyłu o: ${booksText(behind)}. ${rhythm}` : `Idziesz zgodnie z planem. ${rhythm}`;
}

function connectGoal(goal, year) {
  let wheel;
  const showWheel = () => {
    $("#goal-form").hidden = false;
    wheel ??= connectNumberWheel($('[data-wheel="goal"]'), goal?.goal ?? DEFAULT_GOAL);
  };
  if (goal) $("#edit-goal").onclick = showWheel;
  else showWheel();
  $("#save-goal").onclick = guard(async () => {
    await query("INSERT INTO reading_goal(year, books) VALUES(?,?) ON CONFLICT(year) DO UPDATE SET books=excluded.books", year, wheel.value);
    await redraw();
    toast(`Cel na ${year}: ${booksText(wheel.value)}.`);
  });
}

// ---------- Wykresy ----------

function booksChart(finished, goal, lastMonth) {
  let sum = 0;
  const values = MONTHS.map((_, i) => {
    sum += finished.find((row) => row.month === i + 1)?.books ?? 0;
    return i < lastMonth ? sum : null; // przyszłe miesiące zostają puste
  });
  if (!sum && !goal) values.fill(null); // nie ma jeszcze czego rysować
  return `<section>${chart({ title: "Skończone książki od początku roku", unit: goal ? `cel ${goal}` : "", labels: MONTHS, values, target: goal, tipUnit: "", wholeNumbers: true })}</section>`;
}
