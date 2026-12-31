// Rozwijane wykresy na Home: rok, miesiąc, tydzień, dzień.
import { query, transaction } from "../baza.js";
import { addDays, DAYS_SHORT, escape, longDate, mondayOf, number, toDate, toIso } from "../format.js";
import { $, $$, guard } from "../ui.js";
import { chart } from "../wykres.js";

// Każdy okres mówi: od kiedy do kiedy, jak się nazywa, jak przejść dalej i jak podzielić dane na słupki.
const PERIODS = {
  rok: {
    label: "Rok",
    range(date) {
      const year = date.getFullYear();
      return {
        from: `${year}-01-01`, to: `${year}-12-31`, name: String(year),
        bucket: "CAST(strftime('%m', date) AS INTEGER)",
        labels: Array.from({ length: 12 }, (_, i) => new Date(year, i, 15).toLocaleDateString("pl-PL", { month: "short" })),
      };
    },
    move: (text, step) => addMonths(text, 12 * step),
  },
  miesiac: {
    label: "Miesiąc",
    range(date) {
      const [year, month] = [date.getFullYear(), date.getMonth()];
      const days = new Date(year, month + 1, 0).getDate();
      return {
        from: toIso(new Date(year, month, 1, 12)), to: toIso(new Date(year, month, days, 12)),
        name: date.toLocaleDateString("pl-PL", { month: "long", year: "numeric" }),
        bucket: "CAST(strftime('%d', date) AS INTEGER)",
        labels: Array.from({ length: days }, (_, i) => String(i + 1)),
      };
    },
    move: (text, step) => addMonths(text, step),
  },
  tydzien: {
    label: "Tydzień",
    range(date) {
      const from = mondayOf(toIso(date));
      const to = addDays(from, 6);
      return {
        from, to,
        name: `${longDate(from, { day: "numeric", month: "short" })} – ${longDate(to, { day: "numeric", month: "short", year: "numeric" })}`,
        bucket: "(strftime('%w', date) + 6) % 7 + 1",
        labels: DAYS_SHORT.slice(1),
      };
    },
    move: (text, step) => addDays(text, 7 * step),
  },
  dzien: {
    label: "Dzień",
    range(date) {
      const day = toIso(date);
      return { from: day, to: day, name: longDate(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) };
    },
    move: (text, step) => addDays(text, step),
  },
};

// Pamiętane między odświeżeniami ekranu.
const opened = new Set();
let exerciseId = "";
let anchor = null; // dzień, wokół którego pokazujemy wszystkie okresy
let today;

function addMonths(text, months) {
  const date = toDate(text);
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1, 12);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(date.getDate(), lastDay));
  return toIso(target);
}

export function chartsSection(exercises) {
  const options = exercises.map((item) =>
    `<option value="${item.id}" ${String(item.id) === exerciseId ? "selected" : ""}>${escape(item.name)}</option>`).join("");
  const periods = Object.entries(PERIODS).map(([key, period]) =>
    `<details class="period" data-p="${key}" ${opened.has(key) ? "open" : ""}><summary>${period.label}</summary><div class="pbody"></div></details>`).join("");
  return `<section><details id="charts" ${opened.has("charts") ? "open" : ""}>
    <summary><h2>Wykresy</h2></summary>
    <div class="line" style="margin:14px 0"><label for="cx">Ćwiczenie</label>
      <select id="cx" style="width:auto;max-width:100%"><option value="">Wszystkie razem</option>${options}</select></div>
    ${periods}</details></section>`;
}

export function connectCharts(currentDay) {
  if (!anchor || anchor === today) anchor = currentDay; // po północy przechodzi na nowy dzień
  today = currentDay;
  const redrawOpen = () => $$(".period[open]").forEach(drawPeriod);
  $("#cx").onchange = (event) => {
    exerciseId = event.target.value;
    redrawOpen();
  };
  $$("#charts, .period").forEach((details) => {
    const key = details.dataset.p ?? "charts";
    details.ontoggle = () => {
      if (details.open) opened.add(key);
      else opened.delete(key);
      if (details.open && details.dataset.p) drawPeriod(details);
    };
  });
  redrawOpen();
}

const drawPeriod = guard(async (details) => {
  const key = details.dataset.p;
  const period = PERIODS[key];
  const range = period.range(toDate(anchor));
  const content = key === "dzien" ? await dayContent(range.from) : await periodContent(key, range);

  $(".pbody", details).innerHTML = `<div class="pnav">
    <button class="btn lite" data-step="-1" aria-label="Wcześniej">‹</button><b>${range.name}</b>
    <button class="btn lite" data-step="1" aria-label="Później" ${range.to >= today ? "disabled" : ""}>›</button></div>${content}`;
  $$("[data-step]", details).forEach((button) => {
    button.onclick = () => {
      const moved = period.move(anchor, Number(button.dataset.step));
      anchor = moved > today ? today : moved;
      $$(".period[open]").forEach(drawPeriod);
    };
  });
});

async function periodContent(key, { from, to, bucket, labels }) {
  const id = exerciseId ? Number(exerciseId) : null;
  const [weights, rows] = await transaction([
    [`SELECT ${bucket} bucket, round(avg(kg), 1) kg FROM body_weight WHERE deleted_at IS NULL AND date BETWEEN ? AND ? GROUP BY 1`, [from, to]],
    // Metrów i minut nie dodajemy do powtórzeń, chyba że oglądasz jedno ćwiczenie.
    [`SELECT ${bucket} bucket, count(*) sets, sum(CASE WHEN unit='powt.' OR ? IS NOT NULL THEN reps END) reps,
        nullif(max(coalesce(weight, 0)), 0) weight, nullif(sum(volume), 0) volume, max(e1rm) e1rm, max(unit) unit
      FROM v_set WHERE date BETWEEN ? AND ? AND (? IS NULL OR exercise_id=?) GROUP BY 1`, [id, from, to, id, id]],
  ]);
  const series = (data, column) => labels.map((_, i) => data.find((row) => row.bucket === i + 1)?.[column] ?? null);
  const unit = id && rows.length ? rows[0].unit : "powt.";
  const charts = [
    { title: "Masa ciała", unit: "kg", values: series(weights, "kg"), type: "line" },
    id ? { title: "Największy ciężar", unit: "kg", values: series(rows, "weight") }
      : { title: "Objętość, ciężar × powtórzenia", unit: "kg", values: series(rows, "volume") },
    { title: unit === "powt." ? "Powtórzenia" : "Razem", unit, values: series(rows, "reps") },
    id ? { title: "Szacowany 1RM", unit: "kg", values: series(rows, "e1rm"), type: "line" }
      : { title: "Serie", unit: "serii", values: series(rows, "sets") },
  ];
  return `<div class="charts">${charts.map((item) => chart({ ...item, labels })).join("")}</div>` + numbersTable(key, labels, charts);
}

function numbersTable(key, labels, charts) {
  const rows = labels
    .map((label, i) => [label, charts.map((item) => item.values[i])])
    .filter(([, values]) => values.some((value) => value != null))
    .map(([label, values]) => `<tr><td>${label}</td>${values.map((value) => `<td class="n">${number(value)}</td>`).join("")}</tr>`);
  if (!rows.length) return "";
  return `<details style="margin-top:12px"><summary>Pokaż liczby</summary><div class="scroll"><table>
    <tr><th>${key === "rok" ? "Miesiąc" : "Dzień"}</th>${charts.map((item) => `<th class="r">${item.title}</th>`).join("")}</tr>
    ${rows.join("")}</table></div></details>`;
}

async function dayContent(date) {
  const [[weight], sets] = await transaction([
    ["SELECT kg FROM body_weight WHERE deleted_at IS NULL AND date=?", [date]],
    ["SELECT * FROM v_set WHERE date=? ORDER BY id", [date]],
  ]);
  const rows = exerciseId ? sets.filter((set) => set.exercise_id === Number(exerciseId)) : sets;
  const intro = weight
    ? `<p>Masa ciała: <b class="n">${number(weight.kg)} kg</b></p>`
    : '<p class="mute">Tego dnia nie wpisano masy ciała.</p>';
  if (!rows.length) return intro + '<div class="empty">Brak zapisanych serii tego dnia</div>';

  if (exerciseId) {
    const labels = rows.map((set) => "S" + set.set_no);
    const { unit } = rows[0];
    return `${intro}<div class="charts">
      ${chart({ title: "Ciężar", unit: "kg", labels, values: rows.map((set) => set.weight) })}
      ${chart({ title: unit === "powt." ? "Powtórzenia" : "Wynik", unit, labels, values: rows.map((set) => set.reps) })}</div>`;
  }

  const summary = await query(`SELECT name, unit, count(*) sets, sum(reps) reps, max(weight) weight
    FROM v_set WHERE date=? GROUP BY exercise_id ORDER BY min(id)`, date);
  return `${intro}<div class="scroll"><table>
    <tr><th>Ćwiczenie</th><th class="r">Serie</th><th class="r">Razem</th><th class="r">Najwięcej, kg</th></tr>
    ${summary.map((row) => `<tr><td>${escape(row.name)}</td><td class="n">${row.sets}</td>
      <td class="n">${number(row.reps)} <span class="mute sm">${escape(row.unit)}</span></td><td class="n">${number(row.weight)}</td></tr>`).join("")}</table></div>`;
}
