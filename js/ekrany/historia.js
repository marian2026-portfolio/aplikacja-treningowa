// Historia: treningi, wyniki testów i masa ciała, z poprawianiem i usuwaniem.
import { getClock, query } from "../baza.js";
import { DAYS, escape, inputValue, number, plural, shortDate, weekday, weekNumber } from "../format.js";
import { draw as redraw } from "../nawigacja.js";
import { $, $$, app, guard, readNumber, toast } from "../ui.js";

const PAGE = 20;
const TABS = { workouts: "Treningi", tests: "Testy", weight: "Masa ciała" };
let tab = "workouts";
let exerciseId = "";
let limit = PAGE;

const moreButton = (visible) => (visible ? '<button class="btn" id="older">Pokaż starsze</button>' : "");

async function draw() {
  app.innerHTML = `<div class="seg" role="group" style="margin-bottom:16px">
    ${Object.entries(TABS).map(([key, label]) => `<button data-tab="${key}" aria-pressed="${tab === key}">${label}</button>`).join("")}
  </div><div id="list"></div>`;
  $$("[data-tab]").forEach((button) => {
    button.onclick = () => {
      tab = button.dataset.tab;
      limit = PAGE;
      redraw();
    };
  });
  if (tab === "workouts") await drawWorkouts();
  else await drawResults(tab === "tests" ? TEST_RESULTS : BODY_WEIGHT);

  const older = $("#older");
  if (older) older.onclick = () => {
    limit += PAGE;
    redraw();
  };
}

// ---------- Treningi ----------

async function drawWorkouts() {
  const exercises = await query("SELECT DISTINCT exercise_id id, name FROM v_set ORDER BY name");
  const only = exerciseId ? `WHERE id IN (SELECT workout_id FROM v_set WHERE exercise_id=${Number(exerciseId)})` : "";
  const found = await query(`SELECT * FROM v_workout ${only} ORDER BY date DESC LIMIT ?`, limit + 1);
  const workouts = found.slice(0, limit);
  const ids = workouts.map((workout) => workout.id).join(",");
  const sets = ids ? await query(`SELECT * FROM v_set WHERE workout_id IN (${ids})
    ${exerciseId ? "AND exercise_id=" + Number(exerciseId) : ""} ORDER BY id`) : [];
  const { start } = await getClock();

  let lastWeek;
  const list = workouts.map((workout) => {
    const week = weekNumber(workout.date, start);
    const heading = week === lastWeek ? "" : `<h2 style="margin-top:20px">Tydzień ${week}</h2>`;
    lastWeek = week;
    return heading + workoutCard(workout, sets.filter((set) => set.workout_id === workout.id));
  }).join("");
  const empty = '<section><p>Nie ma jeszcze zapisanych treningów.</p><a class="btn main" href="#trening">Zacznij trening</a></section>';

  $("#list").innerHTML = `<div class="line" style="margin-bottom:12px">
    <select id="filter" aria-label="Ćwiczenie" style="width:auto;max-width:100%"><option value="">Wszystkie ćwiczenia</option>
      ${exercises.map((item) => `<option value="${item.id}" ${String(item.id) === exerciseId ? "selected" : ""}>${escape(item.name)}</option>`).join("")}
    </select></div>${list || empty}${moreButton(found.length > limit)}`;
  $("#filter").onchange = (event) => {
    exerciseId = event.target.value;
    redraw();
  };
}

function workoutCard(workout, sets) {
  const names = [...new Set(sets.map((set) => set.name))];
  const rows = names.map((name) => `<tr><td>${escape(name)}</td><td>${sets.filter((set) => set.name === name).map(setText).join("")}</td></tr>`).join("");
  const summary = [
    escape(workout.session),
    workout.place === "travel" && "delegacja",
    `${workout.sets} ${plural(workout.sets, "seria", "serie", "serii")}`,
    workout.volume > 0 && `${number(workout.volume, 0)} kg objętości`,
  ].filter(Boolean).join(", ");
  return `<section style="margin-bottom:10px"><details ${exerciseId ? "open" : ""}>
    <summary><div style="flex:1"><b>${DAYS[weekday(workout.date)]}, ${shortDate(workout.date)}</b><div class="mute sm">${summary}</div></div></summary>
    <div class="scroll" style="margin:10px 0"><table><tr><th>Ćwiczenie</th><th>Serie</th></tr>${rows}</table></div>
    <a class="btn" href="#trening/${workout.date}">Edytuj</a>
  </details></section>`;
}

function setText(set) {
  const weight = set.weight == null ? "" : `${number(set.weight, 2)} kg × `;
  const unit = set.unit === "powt." ? "" : " " + escape(set.unit);
  const rir = set.rir == null ? "" : `RIR ${number(set.rir)}`;
  return `<div><span class="n">${weight}${number(set.reps, 2)}${unit}</span> <span class="mute sm">${rir} ${escape(set.note)}</span></div>`;
}

// ---------- Testy i masa ciała: ta sama lista, inna tabela ----------

const TEST_RESULTS = {
  table: "test_result", key: "id", valueColumn: "value", max: 10000, header: "Wynik",
  sql: `SELECT r.*, t.name, t.unit, t.kind FROM test_result r JOIN test t ON t.id=r.test_id
        WHERE deleted_at IS NULL ORDER BY date DESC, t.position LIMIT ?`,
};
const BODY_WEIGHT = {
  table: "body_weight", key: "date", valueColumn: "kg", max: 300, header: "Masa ciała, kg",
  sql: "SELECT * FROM body_weight WHERE deleted_at IS NULL ORDER BY date DESC LIMIT ?",
};

async function drawResults(source) {
  const isTests = source === TEST_RESULTS;
  const rows = await query(source.sql, limit * 5);
  const field = (column, value, max, label) =>
    `<input style="max-width:90px" inputmode="decimal" data-max="${max}" data-column="${column}" aria-label="${label}" value="${inputValue(value)}">`;
  const body = rows.map((row, i) => `<tr data-i="${i}"><td>${shortDate(row.date)}</td>
    ${isTests ? `<td>${escape(row.name)} <span class="mute sm hide">${escape(row.unit)}</span></td>
      <td>${row.kind === "rm" ? field("weight", row.weight, 1000, "Ciężar") : "–"}</td>` : ""}
    <td>${field(source.valueColumn, row[source.valueColumn], source.max, "Wynik")}</td>
    <td class="r"><button class="btn bad">Usuń</button></td></tr>`).join("");

  $("#list").innerHTML = `<section>${rows.length ? `<table>
    <tr><th>Data</th>${isTests ? "<th>Test</th><th>Ciężar, kg</th>" : ""}<th>${source.header}</th><th></th></tr>${body}</table>
    ${moreButton(rows.length === limit * 5)}` : "<p>Nic tu jeszcze nie ma.</p>"}</section>`;

  $$("tr[data-i]").forEach((line) => {
    const id = rows[Number(line.dataset.i)][source.key];
    const update = (change, ...values) => query(`UPDATE ${source.table} SET ${change} WHERE ${source.key}=?`, ...values, id);
    line.onchange = guard(async (event) => {
      const value = readNumber(event.target);
      if (value == null) throw Error("Wpisz liczbę albo użyj przycisku Usuń.");
      await update(`${event.target.dataset.column}=?`, value);
      toast("Poprawiono.");
    });
    $("button", line).onclick = guard(async () => {
      await update("deleted_at='usunięte'");
      await redraw();
      toast("Usunięto wpis.", () => update("deleted_at=NULL"));
    });
  });
}

export default { title: "Historia", draw };
