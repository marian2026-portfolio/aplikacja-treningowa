// Plan: lista ćwiczeń na każdy dzień i okno edycji.
import { query, transaction } from "../baza.js";
import { DAYS, escape } from "../format.js";
import { draw as redraw } from "../nawigacja.js";
import { $, $$, app, guard, readNumber, showError, toast } from "../ui.js";

const MUSCLES = ["Klatka", "Plecy", "Barki", "Czworogłowe", "Tył uda", "Pośladki", "Biceps", "Triceps", "Łydki", "Core", "Chwyt", "Moc", "Kondycja"];
const UNITS = ["powt.", "metry", "minuty", "sekundy", "kcal", "czas w s"];
const NEW_ITEM = { sets: 3, target: "8–10", rest: "90–120 s", rir: "1–3", muscle: "Klatka", unit: "powt." };

let openDays; // rozwinięte dni, pamiętane między odświeżeniami

async function draw() {
  const [[clock], sessions, items] = await transaction([
    ["SELECT * FROM v_clock", []],
    ["SELECT * FROM session WHERE weekday<7 ORDER BY weekday", []],
    [`SELECT i.*, e.name, e.muscle, e.unit, e.how_to, t.name travel
      FROM plan_item i JOIN exercise e ON e.id=i.exercise_id LEFT JOIN exercise t ON t.id=i.travel_exercise_id
      WHERE i.active=1 ORDER BY i.weekday, i.position`, []],
  ]);
  openDays ??= new Set([clock.weekday === 7 ? 1 : clock.weekday]);
  const itemsOf = (day) => items.filter((item) => item.weekday === day);

  app.innerHTML = sessions.map((session) => daySection(session, itemsOf(session.weekday))).join("");

  $$("details[data-d]").forEach((details) => {
    const day = Number(details.dataset.d);
    details.ontoggle = () => (details.open ? openDays.add(day) : openDays.delete(day));
    $("[data-new]", details).onclick = () => editItem({ ...NEW_ITEM, weekday: day });
    $$("[data-up]", details).forEach((button) => {
      button.onclick = guard(() => moveUp(itemsOf(day), Number(button.dataset.up)));
    });
  });
  $$("[data-ed]").forEach((button) => {
    button.onclick = () => editItem(items.find((item) => item.id === Number(button.dataset.ed)));
  });
}

function daySection(session, items) {
  return `<section><details data-d="${session.weekday}" ${openDays.has(session.weekday) ? "open" : ""}>
    <summary><div><h2>${DAYS[session.weekday]}: ${escape(session.name)}</h2><span class="mute sm">${escape(session.goal)}</span></div></summary>
    <div style="margin-top:12px">
      ${items.map(itemRow).join("")}
      <button class="btn" data-new style="margin-top:8px">Dodaj ćwiczenie</button>
    </div>
  </details></section>`;
}

function itemRow(item, index) {
  const details = [
    item.muscle,
    item.rest && "przerwa " + item.rest,
    item.rir && "RIR " + item.rir,
    "delegacja: " + (item.travel || "bez zmian"),
  ].filter(Boolean).join(", ");
  return `<div class="item">
    <div><b>${escape(item.name)}</b> <span class="n">${item.sets} × ${escape(item.target)}</span><div class="mute sm">${escape(details)}</div></div>
    <div class="line" style="flex-wrap:nowrap;gap:6px">
      <button class="btn lite" data-up="${index}" aria-label="${escape(item.name)} wyżej" ${index ? "" : "disabled"}>↑</button>
      <button class="btn" data-ed="${item.id}">Edytuj</button>
    </div>
  </div>`;
}

async function moveUp(items, index) {
  [items[index - 1], items[index]] = [items[index], items[index - 1]];
  await transaction(items.map((item, i) => ["UPDATE plan_item SET position=? WHERE id=?", [i + 1, item.id]]));
  await redraw();
}

// ---------- Okno edycji ----------

const field = (item, name, label, { size = "", attributes = "" } = {}) =>
  `<label class="${size}">${label}<input name="${name}" value="${escape(item[name])}" ${attributes}></label>`;

const choice = (item, name, label, options) => `<label class="h">${label}<select name="${name}">
  ${options.map((option) => `<option ${option === item[name] ? "selected" : ""}>${option}</option>`).join("")}</select></label>`;

const editItem = guard(async (item) => {
  const exercises = await query("SELECT * FROM exercise ORDER BY name");
  const findExercise = (name) => exercises.find((exercise) => exercise.name.toLowerCase() === name.toLowerCase());
  const dialog = $("#dlg");

  dialog.innerHTML = `<h2>${item.id ? "Edytuj ćwiczenie" : "Dodaj ćwiczenie"}</h2><form>
    <datalist id="exercises">${exercises.map((exercise) => `<option>${escape(exercise.name)}</option>`).join("")}</datalist>
    ${field(item, "name", "Nazwa. Inna nazwa to inne ćwiczenie, historia starego zostaje.", { attributes: 'list="exercises" required' })}
    ${field(item, "sets", "Serie", { size: "q", attributes: 'inputmode="numeric" data-max="20" required' })}
    ${field(item, "target", "Powtórzenia", { size: "q", attributes: "required" })}
    ${field(item, "rest", "Przerwa", { size: "q" })}
    ${field(item, "rir", "RIR", { size: "q" })}
    ${choice(item, "muscle", "Główna partia", MUSCLES)}
    ${choice(item, "unit", "Co wpisujesz", UNITS)}
    ${field(item, "travel", "Zamiennik w delegacji. Puste pole: to samo ćwiczenie.", { attributes: 'list="exercises"' })}
    <label>Jak wykonać<textarea name="how_to" rows="3">${escape(item.how_to)}</textarea></label>
    <div class="acts">
      ${item.id ? '<button type="button" class="btn bad" id="remove" style="margin-right:auto">Usuń z planu</button>' : ""}
      <button type="button" class="btn lite" id="cancel">Anuluj</button>
      <button class="btn main">Zapisz</button>
    </div></form>`;
  dialog.showModal();

  const form = $("form", dialog);
  const inputs = form.elements;
  $("#cancel").onclick = () => dialog.close();
  if (item.id) $("#remove").onclick = guard(() => removeItem(item, dialog));

  // Wybór istniejącego ćwiczenia podpowiada jego partię, jednostkę i opis.
  inputs.name.onchange = () => {
    const known = findExercise(inputs.name.value.trim());
    if (!known) return;
    for (const key of ["muscle", "unit", "how_to"]) inputs[key].value = known[key];
  };

  form.onsubmit = async (event) => {
    event.preventDefault();
    try {
      await saveItem(item, inputs, findExercise);
      dialog.close();
      await redraw();
      toast("Zapisano plan.");
    } catch (error) {
      dialog.close();
      showError(error);
    }
  };
});

async function removeItem(item, dialog) {
  await query("UPDATE plan_item SET active=0 WHERE id=?", item.id);
  dialog.close();
  await redraw();
  toast("Usunięto z planu. Historia ćwiczenia zostaje.", () => query("UPDATE plan_item SET active=1 WHERE id=?", item.id));
}

async function saveItem(item, inputs, findExercise) {
  const text = (name) => inputs[name].value.trim();
  const officialName = (name) => findExercise(name)?.name ?? name; // "back SQUAT" -> "Back squat"
  const sets = readNumber(inputs.sets);
  if (!Number.isInteger(sets) || sets < 1) throw Error("Liczba serii to liczba całkowita od 1 do 20.");
  if (!text("name")) throw Error("Wpisz nazwę ćwiczenia.");

  const name = officialName(text("name"));
  const travel = text("travel") ? officialName(text("travel")) : null;
  const usesRir = text("unit") === "powt." ? 1 : 0;
  const statements = [];
  for (const newName of new Set([name, travel])) {
    if (newName && !findExercise(newName)) {
      statements.push(["INSERT INTO exercise(name, muscle, unit, uses_rir) VALUES(?,?,?,?)", [newName, text("muscle"), text("unit"), usesRir]]);
    }
  }
  statements.push(["UPDATE exercise SET muscle=?, unit=?, how_to=? WHERE name=?", [text("muscle"), text("unit"), text("how_to"), name]]);

  const exerciseId = "(SELECT id FROM exercise WHERE name=?)";
  const values = [name, travel === name ? null : travel, sets, text("target"), text("rest"), text("rir")];
  statements.push(item.id
    ? [`UPDATE plan_item SET exercise_id=${exerciseId}, travel_exercise_id=${exerciseId}, sets=?, target=?, rest=?, rir=? WHERE id=?`, [...values, item.id]]
    : [`INSERT INTO plan_item(exercise_id, travel_exercise_id, sets, target, rest, rir, weekday, position)
        VALUES(${exerciseId}, ${exerciseId}, ?, ?, ?, ?, ?, (SELECT coalesce(max(position), 0) + 1 FROM plan_item WHERE weekday=?))`,
      [...values, item.weekday, item.weekday]]);
  await transaction(statements);
}

export default { title: "Plan", draw };
