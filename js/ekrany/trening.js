// Trening: jeden dzień na raz. Każda zmiana pola od razu zapisuje serię.
import { enqueue, getClock, query, transaction } from "../baza.js";
import { addDays, DAYS, escape, inputValue, longDate, number, weekday, weekNumber } from "../format.js";
import { draw as redraw } from "../nawigacja.js";
import { $, $$, app, guard, isEmpty, readFields, resetSection, showError } from "../ui.js";

// Wybory zrobione, zanim powstał jakikolwiek zapis z tego dnia.
const chosenSession = {};
const chosenPlace = {};

async function draw(argument) {
  const view = await load(argument);
  app.innerHTML =
    dateBar(view) + sessionSection(view) +
    (view.session ? '<div class="prog"><div class="line"><b id="count"></b><div class="meter" style="flex:1"><i id="fill"></i></div></div></div>' : restSection(view)) +
    view.items.map((item) => exerciseSection(view, item)).join("") +
    (view.session ? resetSection("sets", view.date) : "");
  showProgress(view);
  connect(view);
}

/** Zbiera wszystko, co potrzebne do pokazania jednego dnia. */
async function load(argument) {
  const clock = await getClock();
  const valid = /^\d{4}-\d\d-\d\d$/.test(argument ?? "") && argument <= clock.today;
  const date = valid ? argument : clock.today;
  const [[workout], sessions, logs, trips] = await transaction([
    ["SELECT * FROM workout WHERE date=?", [date]],
    ["SELECT * FROM session ORDER BY weekday", []],
    [`SELECT s.*, e.name, e.unit, e.uses_weight, e.uses_rir, e.how_to
      FROM set_log s JOIN exercise e ON e.id=s.exercise_id JOIN workout w ON w.id=s.workout_id
      WHERE w.date=? AND s.deleted_at IS NULL ORDER BY s.id`, [date]],
    ["SELECT id FROM trip WHERE deleted_at IS NULL AND ? BETWEEN from_date AND to_date", [date]],
  ]);

  const day = weekday(date);
  const week = weekNumber(date, clock.start);
  const isRestDay = day === 7 || (day === 6 && week % 2 === 0);
  const planned = workout && (logs.length || !isRestDay) ? workout.weekday : isRestDay ? 0 : day;
  const sessionDay = chosenSession[date] ?? planned;
  const place = chosenPlace[date] ?? (logs.length ? workout.place : trips.length ? "travel" : "gym");
  const session = sessions.find((item) => item.weekday === sessionDay);

  const items = await loadItems(session, place, logs);
  const ids = items.map((item) => item.id).join(",");
  const previous = ids ? await query(`SELECT * FROM v_set v WHERE exercise_id IN (${ids})
    AND date=(SELECT max(date) FROM v_set x WHERE x.exercise_id=v.exercise_id AND x.date<?)`, date) : [];
  return { clock, date, day, week, workout, sessions, session, sessionDay, place, items, logs, previous };
}

async function loadItems(session, place, logs) {
  const exercise = place === "travel" ? "coalesce(i.travel_exercise_id, i.exercise_id)" : "i.exercise_id";
  const planned = session ? await query(`SELECT i.sets, i.target, i.rest, i.rir, e.*
    FROM plan_item i JOIN exercise e ON e.id=${exercise}
    WHERE i.weekday=? AND i.active=1 ORDER BY i.position`, session.weekday) : [];
  const items = new Map();
  for (const item of planned) if (!items.has(item.id)) items.set(item.id, item);
  // Zapisane serie ćwiczeń, których nie ma już w planie, też muszą być widoczne.
  for (const log of logs) {
    if (!items.has(log.exercise_id)) items.set(log.exercise_id, { ...log, id: log.exercise_id, rir: "", rest: "", sets: 0, isExtra: true });
  }
  return [...items.values()];
}

// ---------- Wygląd ----------

function dateBar({ clock, date, day }) {
  const next = date < clock.today
    ? `<a class="btn lite" href="#trening/${addDays(date, 1)}" aria-label="Następny dzień">›</a>`
    : '<span style="width:44px"></span>';
  return `<div class="dnav">
    <a class="btn lite" href="#trening/${addDays(date, -1)}" aria-label="Poprzedni dzień">‹</a>
    <b>${date === clock.today ? "Dzisiaj, " : ""}${DAYS[day].toLowerCase()} ${longDate(date)}</b>${next}</div>`;
}

function sessionSection({ week, sessions, session, sessionDay, place }) {
  const options = sessions.filter((item) => item.weekday < 7).map((item) =>
    `<option value="${item.weekday}" ${item.weekday === sessionDay ? "selected" : ""}>${DAYS[item.weekday]}: ${escape(item.name)}</option>`).join("");
  const placeButton = (value, label) => `<button data-place="${value}" aria-pressed="${place === value}">${label}</button>`;
  return `<section>
    <div class="line" style="justify-content:space-between">
      <div style="flex:1 1 260px"><label class="sm mute" for="ses">Sesja, tydzień ${week}</label>
        <select id="ses"><option value="0">Wolne</option>${options}</select></div>
      ${session ? `<div class="seg" role="group" aria-label="Miejsce">${placeButton("gym", "Siłownia")}${placeButton("travel", "Delegacja")}</div>` : ""}
    </div>
    ${session ? `<p class="mute sm" style="margin:10px 0 0">${escape(session.goal)}. Zacznij od 10 min rozgrzewki.</p>` : ""}
  </section>`;
}

function restSection({ day, week }) {
  if (day === 7) {
    return `<section><h2>Niedziela</h2>
      <p>${week % 2 === 0 ? "W tym tygodniu są testy." : "Dzień wolny. Spacer albo lekka mobilność wystarczą."}</p>
      <a class="btn" href="#testy">Otwórz testy</a></section>`;
  }
  return `<section><h2>Dzień wolny</h2>
    <p>${day === 6 ? "Jutro testy, więc dziś odpoczywasz." : "Nie wybrano sesji."} Jeśli jednak trenujesz, wybierz sesję z listy powyżej.</p></section>`;
}

function exerciseSection(view, item) {
  const lastSet = Math.max(item.sets, ...view.logs.filter((log) => log.exercise_id === item.id).map((log) => log.set_no));
  const rows = Array.from({ length: lastSet }, (_, i) => setRow(view, item, i + 1)).join("");
  const hints = [item.rest && "przerwa " + item.rest, item.rir && "RIR " + item.rir].filter(Boolean).join(", ") || "Jak wykonać";
  return `<section class="ex">
    <div class="exh"><h3>${escape(item.name)}</h3><span class="n">${item.isExtra ? "spoza tej wersji planu" : `${item.sets} × ${escape(item.target)}`}</span></div>
    <details><summary class="mute sm">${escape(hints)}</summary><p class="sm">${escape(item.how_to)}</p></details>
    <div class="set head"><span></span><span>kg</span><span>${escape(item.unit)}</span><span>RIR</span><span>uwagi</span></div>
    ${rows}
    <button class="btn lite sm" data-add="${item.id}">Dodaj serię</button>
  </section>`;
}

function setRow({ logs, previous }, item, setNo) {
  const log = logs.find((row) => row.exercise_id === item.id && row.set_no === setNo) ?? {};
  const last = previous.find((row) => row.exercise_id === item.id && row.set_no === setNo) ?? {};
  const label = (name) => `aria-label="${escape(`${item.name}, seria ${setNo}, ${name}`)}"`;
  const field = (key, max, name) => `<input data-k="${key}" data-max="${max}" inputmode="decimal" autocomplete="off"
    ${label(name)} value="${inputValue(log[key])}" placeholder="${inputValue(last[key])}">`;
  const unused = '<span class="na">–</span>';
  return `<div class="set ${log.reps > 0 ? "done" : ""}" data-e="${item.id}" data-n="${setNo}">
    <span class="no">${setNo}</span>
    ${item.uses_weight ? field("weight", 1000, "ciężar") : unused}
    ${field("reps", 10000, item.unit)}
    ${item.uses_rir ? field("rir", 10, "RIR") : unused}
    <input class="note" data-k="note" ${label("uwagi")} placeholder="Uwagi" value="${escape(log.note)}">
  </div>`;
}

function showProgress({ session, items }) {
  if (!session) return;
  const planned = items.reduce((sum, item) => sum + item.sets, 0);
  const done = $$(".set.done").length;
  $("#count").textContent = `${done} z ${planned} serii`;
  $("#fill").style.width = Math.min(100, (done / planned) * 100) + "%";
}

// ---------- Działanie ----------

function connect(view) {
  const { date, workout, items } = view;
  $("#ses").onchange = guard(async (event) => {
    const day = Number(event.target.value);
    chosenSession[date] = day;
    if (day) await query("UPDATE workout SET weekday=? WHERE date=?", day, date);
    await redraw();
  });
  $$("[data-place]").forEach((button) => {
    button.onclick = guard(async () => {
      chosenPlace[date] = button.dataset.place;
      if (workout) await query("UPDATE workout SET place=? WHERE date=?", button.dataset.place, date);
      await redraw();
    });
  });
  $$("[data-add]").forEach((button) => {
    button.onclick = () => {
      const item = items.find((entry) => entry.id === Number(button.dataset.add));
      const setNo = $$(`.set[data-e="${item.id}"]`).length + 1;
      button.insertAdjacentHTML("beforebegin", setRow(view, item, setNo));
      $("input", button.previousElementSibling).focus();
    };
  });
  app.onchange = (event) => saveSet(view, event);
}

function saveSet(view, event) {
  const row = event.target.closest(".set[data-e]");
  if (!row) return;
  let fields;
  try {
    fields = readFields(row);
  } catch (error) {
    return showError(error);
  }
  const { date, sessionDay, place } = view;
  const key = [date, Number(row.dataset.e), Number(row.dataset.n)];
  const workoutId = "(SELECT id FROM workout WHERE date=?)";

  enqueue(guard(async () => {
    if (isEmpty(fields)) {
      await query(`UPDATE set_log SET deleted_at='puste' WHERE workout_id=${workoutId} AND exercise_id=? AND set_no=?`, ...key);
    } else {
      await transaction([
        [`INSERT INTO workout(date, weekday, place) VALUES(?,?,?)
          ON CONFLICT(date) DO UPDATE SET weekday=excluded.weekday, place=excluded.place`, [date, sessionDay, place]],
        [`INSERT INTO set_log(workout_id, exercise_id, set_no, weight, reps, rir, note) VALUES(${workoutId},?,?,?,?,?,?)
          ON CONFLICT(workout_id, exercise_id, set_no) DO UPDATE SET
            weight=excluded.weight, reps=excluded.reps, rir=excluded.rir, note=excluded.note, deleted_at=NULL`,
          [...key, fields.weight ?? null, fields.reps, fields.rir ?? null, fields.note]],
      ]);
    }
    row.classList.toggle("done", fields.reps > 0);
    showProgress(view);
  }));
}

export default { title: "Trening", draw };
