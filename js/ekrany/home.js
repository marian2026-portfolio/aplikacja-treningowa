// Home: co dziś, postęp tygodnia, masa ciała, wskaźniki. Wykresy są w home-wykresy.js.
import { query, transaction } from "../baza.js";
import { addDays, DAYS, DAYS_SHORT, escape, inputValue, longDate, number, plural, shortDate, weekday } from "../format.js";
import { draw as redraw } from "../nawigacja.js";
import { $, app, connectFolds, foldSection, guard, readNumber, toast } from "../ui.js";
import { tonightCard } from "./sen-propozycja.js";
import { chartsSection, connectCharts } from "./home-wykresy.js";

const KEY_TESTS = ["Back squat", "Trap bar deadlift", "Podciąganie", "Dips", "Box jump", "Broad jump", "Rzut rotacyjny – prawa", "Sprint 10 m", "Rower 12 min"];

async function draw() {
  const [[clock], week, [total], [average], [todayWeight], muscles, tests, records, trained, sessions, [tonight], [todayNight]] = await transaction([
    ["SELECT * FROM v_clock", []],
    ["SELECT weekday FROM v_workout WHERE monday=(SELECT monday FROM v_clock)", []],
    ["SELECT count(*) n FROM v_workout", []],
    [`SELECT round(avg(kg), 1) kg FROM body_weight, v_clock WHERE deleted_at IS NULL AND date<=today
      AND date>date((SELECT max(date) FROM body_weight WHERE deleted_at IS NULL), '-7 days')`, []],
    ["SELECT kg FROM body_weight, v_clock WHERE date=today AND deleted_at IS NULL", []],
    ["SELECT * FROM v_muscle_week ORDER BY planned DESC, muscle", []],
    ["SELECT * FROM v_test_status ORDER BY position", []],
    ["SELECT * FROM v_exercise_record ORDER BY last_date DESC, name", []],
    ["SELECT DISTINCT exercise_id id, name FROM v_set ORDER BY name", []],
    ["SELECT * FROM session", []],
    ["SELECT * FROM v_sleep_tonight", []],
    ["SELECT date FROM v_night, v_clock WHERE date=today", []],
  ]);
  const doneDays = new Set(week.map((workout) => workout.weekday));

  app.innerHTML =
    todaySection(clock, sessions, tests, doneDays) + tonightCard(tonight, { askForNight: !todayNight }) +
    statsSection(tests, total.n, average.kg, todayWeight?.kg) +
    `<div class="two">${musclesSection(muscles)}${nextTestsSection(tests)}</div>` +
    keyTestsSection(tests) + chartsSection(trained) + recordsSection(records);

  $("#weigh").onsubmit = guard((event) => saveWeight(event, clock.today));
  connectFolds();
  connectCharts(clock.today);
}

async function saveWeight(event, today) {
  event.preventDefault();
  const kg = readNumber($("#kg"));
  if (kg == null) {
    await query("UPDATE body_weight SET deleted_at='puste' WHERE date=?", today);
  } else {
    await query("INSERT INTO body_weight(date, kg) VALUES(?,?) ON CONFLICT(date) DO UPDATE SET kg=excluded.kg, deleted_at=NULL", today, kg);
  }
  await redraw();
  toast(kg == null ? "Usunięto dzisiejszą masę ciała." : "Zapisano masę ciała.");
}

// ---------- Co dziś ----------

function todaySection(clock, sessions, tests, doneDays) {
  const hasTests = tests.some((test) => test.available);
  const isSunday = clock.weekday === 7;
  const isFreeSaturday = clock.weekday === 6 && clock.week_no % 2 === 0;
  let heading = sessions.find((session) => session.weekday === clock.weekday).name;
  let button = `<a class="btn main" href="#trening">${doneDays.has(clock.weekday) ? "Otwórz trening" : "Zacznij trening"}</a>`;
  if (isSunday) {
    heading = hasTests ? "Dzisiaj testy" : "Dzisiaj wolne";
    button = hasTests ? '<a class="btn main" href="#testy">Zacznij testy</a>' : "";
  } else if (isFreeSaturday) {
    heading = "Dzisiaj wolne, jutro testy";
    button = "";
  }
  const week = clock.week_no > 0 ? `tydzień ${clock.week_no}` : `program startuje ${longDate(clock.start)}`;
  return `<section class="hero">
    <div class="herotop"><div><span class="mute">${DAYS[clock.weekday]}, ${longDate(clock.today)}, ${week}</span><h2>${escape(heading)}</h2></div>${button}</div>
    ${barbell(clock, doneDays)}
  </section>`;
}

/** Sztanga tygodnia: każdy zrobiony trening to talerz. */
function barbell(clock, doneDays) {
  const isEvenWeek = clock.week_no % 2 === 0;
  const positions = [92, 140, 188, 412, 460, 508];
  const heights = [96, 96, 82, 82, 96, 96];
  const plates = positions.map((x, i) => {
    const day = i + 1;
    const date = addDays(clock.monday, i);
    const done = doneDays.has(day);
    const isToday = day === clock.weekday;
    const stroke = isToday ? "#f0b429" : done ? "#2fb3ab" : "#66748f";
    const dash = done || isToday ? "" : 'stroke-dasharray="5 5"';
    const plate = `<rect x="${x - 17}" y="${64 - heights[i] / 2}" width="34" height="${heights[i]}" rx="5"
      fill="${done ? "#2fb3ab" : "#14213d"}" stroke="${stroke}" stroke-width="${isToday ? 4 : 2}" ${dash}/>`;
    const link = date <= clock.today
      ? `<a href="#trening/${date}" aria-label="${DAYS[day]}${done ? ", zrobione" : ""}">${plate}</a>` : plate;
    return `${link}<text x="${x}" y="138">${DAYS_SHORT[day]}</text>`;
  }).join("");
  const steel = (x, y, width, height, r) => `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${r}" fill="#8996ad"/>`;
  return `<svg class="bar" viewBox="0 0 600 150" role="img" aria-label="Treningi w tym tygodniu: ${doneDays.size}">
    ${steel(30, 60, 540, 8, 4)}${steel(226, 54, 10, 20, 2)}${steel(364, 54, 10, 20, 2)}${plates}
    <text x="300" y="48" style="font-size:20px;fill:#fff">${doneDays.size} z ${isEvenWeek ? 5 : 6}</text><text x="300" y="96">w tym tygodniu</text></svg>`;
}

// ---------- Liczby i tabele ----------

function statsSection(tests, workouts, averageKg, todayKg) {
  const record = (name) => number(tests.find((test) => test.name === name)?.record);
  const kg = (text) => (text === "–" ? text : text + " kg");
  const stat = (value, label) => `<div><span class="n">${value}</span><span class="mute sm">${label}</span></div>`;
  return `<section class="stats">
    ${stat(kg(number(averageKg)), "masa ciała, średnia z 7 dni")}
    ${stat(kg(record("Back squat")), "przysiad, szacowany 1RM")}
    ${stat(record("Podciąganie"), "podciąganie, rekord")}
    ${stat(workouts, plural(workouts, "trening", "treningi", "treningów") + " łącznie")}
    <form class="line weigh" id="weigh"><label for="kg" class="sm mute">Masa ciała dzisiaj</label>
      <input id="kg" inputmode="decimal" data-max="300" value="${inputValue(todayKg)}" placeholder="${inputValue(averageKg) || "kg"}">
      <button class="btn">Zapisz</button></form>
  </section>`;
}

function musclesSection(muscles) {
  const rows = muscles.map(({ muscle, done, planned }) => `<tr><td>${escape(muscle)}</td><td class="n">${done}</td><td class="n mute">${planned}</td>
    <td><div class="meter"><i style="width:${Math.min(100, (done / planned) * 100)}%"></i></div></td></tr>`).join("");
  const sum = (key) => muscles.reduce((total, row) => total + row[key], 0);
  return foldSection("partie", "Serie na partię", `<p class="mute sm">W tym tygodniu, od poniedziałku.</p><table>
    <tr><th>Partia</th><th class="r">Zrobione</th><th class="r">Plan</th><th></th></tr>${rows}</table>`, `${sum("done")} z ${sum("planned")}`);
}

function nextTestsSection(tests) {
  const date = tests.map((test) => test.next_date).filter(Boolean).sort()[0];
  if (!date) return "";
  const rows = tests.filter((test) => test.next_date === date).map((test) => `<tr>
    <td>${escape(test.name)} ${test.overdue ? '<span class="tag">zaległy</span>' : ""}</td><td class="mute r">${escape(test.enter)}</td></tr>`).join("");
  return foldSection("testy", "Najbliższe testy", `<p><b>${DAYS[weekday(date)]}, ${longDate(date)}</b></p><table>${rows}</table>`, longDate(date));
}

function keyTestsSection(tests) {
  const rows = KEY_TESTS.map((name) => tests.find((test) => test.name === name)).filter(Boolean).map((test) => {
    const change = test.last_score - test.first_score;
    const changeText = test.last_score == null ? "–" : (change > 0 ? "+" : "") + number(change, 2);
    return `<tr><td>${escape(test.name)} <span class="mute sm">${escape(test.unit)}</span></td>
      <td class="n">${number(test.first_score, 2)}</td><td class="n">${number(test.last_score, 2)}</td><td class="n">${number(test.record, 2)}</td>
      <td class="n">${changeText}</td><td class="hide">${shortDate(test.next_date)}</td></tr>`;
  }).join("");
  return foldSection("wskazniki", "Kluczowe wskaźniki", `<div class="scroll"><table>
    <tr><th>Test</th><th class="r">Start</th><th class="r">Ostatni</th><th class="r">Rekord</th><th class="r">Zmiana</th><th class="hide">Następny</th></tr>
    ${rows}</table></div>`);
}

function recordsSection(records) {
  const rows = records.map((row) => `<tr><td>${escape(row.name)}</td><td class="n">${number(row.max_weight)}</td><td class="n">${number(row.max_e1rm)}</td>
    <td class="n">${number(row.best_reps, 2)} <span class="mute sm">${escape(row.unit)}</span></td><td class="n">${row.sets}</td><td class="r">${shortDate(row.last_date)}</td></tr>`).join("");
  const table = `<div class="scroll"><table><tr><th>Ćwiczenie</th><th class="r">Ciężar, kg</th><th class="r">Szac. 1RM</th>
    <th class="r">Najlepszy wynik</th><th class="r">Serie</th><th class="r">Ostatnio</th></tr>${rows}</table></div>`;
  return foldSection("rekordy", "Rekordy wszystkich ćwiczeń", records.length ? table : '<p class="mute">Pojawią się po pierwszym zapisanym treningu.</p>');
}

export default { title: "Hybrid Explosive", draw };
