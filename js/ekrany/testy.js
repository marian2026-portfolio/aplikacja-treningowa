// Testy: pokazuje pola tylko dla testów, które baza wyznaczyła na dziś (v_test_status.available).
import { enqueue, query, queryOne, transaction } from "../baza.js";
import { DAYS, escape, inputValue, longDate, number, shortDate, weekday } from "../format.js";
import { app, guard, isEmpty, readFields, resetSection, showError, $, toast } from "../ui.js";

const LATE = '<span class="tag">zaległy</span>';
const isAuto = (test) => test.kind.startsWith("auto");

async function draw() {
  const [[clock], tests, results, [warmup]] = await transaction([
    ["SELECT * FROM v_clock", []],
    ["SELECT * FROM v_test_status ORDER BY position", []],
    ["SELECT * FROM test_result, v_clock WHERE date=today AND deleted_at IS NULL", []],
    ["SELECT body FROM instruction WHERE title LIKE 'Rozgrzewka ogólna%'", []],
  ]);
  const today = tests.filter((test) => test.available);
  app.innerHTML =
    (today.length ? todaySection(today, results, warmup?.body) : nextSection(tests)) +
    scheduleSection(tests.filter((test) => !isAuto(test))) +
    autoSection(tests.filter(isAuto)) +
    resetSection("tests", clock.today);
  app.onchange = (event) => saveTest(event, clock.today);
}

function todaySection(tests, results, warmup) {
  const lateNote = tests.some((test) => test.overdue)
    ? "<p><b>Masz zaległości.</b> Nie musisz robić wszystkiego naraz: zmieść się w 90 minutach, a puste testy wrócą następnym razem. Przysiadu i martwego ciągu nie testuj tego samego dnia.</p>"
    : "";
  const intro = `<section>
    <h2>Testy na dzisiaj</h2>
    <p>Rób je w tej kolejności. Najpierw rozgrzewka ogólna:</p>
    <p class="sm mute">${escape(warmup)}</p>${lateNote}
  </section>`;
  return intro + tests.map((test) => testForm(test, results.find((result) => result.test_id === test.id) ?? {})).join("");
}

function testForm(test, result) {
  const field = (key, label, max) =>
    `<label>${escape(label)}<input data-k="${key}" inputmode="decimal" data-max="${max}" value="${inputValue(result[key])}"></label>`;
  const fields = test.kind === "rm"
    ? field("weight", "Ciężar, kg", 1000) + field("value", "Powtórzenia", 10000)
    : field("value", `${test.enter}, ${test.unit}`, 10000);
  const record = test.record == null ? "pierwszy raz" : `rekord ${number(test.record, 2)} ${escape(test.unit)}`;
  return `<section class="ex" data-t="${test.id}" data-kind="${test.kind}">
    <div class="exh"><h3>${escape(test.name)} ${test.overdue ? LATE : ""}</h3><span class="mute sm">${record}</span></div>
    <p class="sm" style="margin-top:8px"><b>Rozgrzewka:</b> ${escape(test.warmup)}</p>
    <p class="sm"><b>Próba:</b> ${escape(test.protocol)}</p>
    <div class="testform">${fields}<label>Uwagi<input data-k="note" value="${escape(result.note)}"></label></div>
  </section>`;
}

function nextSection(tests) {
  const date = tests.map((test) => test.next_date).filter(Boolean).sort()[0];
  const rows = tests.filter((test) => date && test.next_date === date).map((test) => `<tr>
    <td>${escape(test.name)} ${test.overdue ? LATE : ""}</td><td class="r mute">${escape(test.enter)}</td></tr>`).join("");
  const next = date
    ? `<p>Następne: <b>${DAYS[weekday(date)].toLowerCase()}, ${longDate(date)}</b>. Pola do wpisania pojawią się tu tego dnia.</p><table>${rows}</table>`
    : "";
  return `<section><h2>Dzisiaj nie ma testów</h2>${next}</section>`;
}

function scheduleSection(tests) {
  const rows = tests.map((test) => `<tr>
    <td>${escape(test.name)} <span class="mute sm">${escape(test.unit)}</span></td>
    <td class="n">${number(test.record, 2)}</td><td class="n">${number(test.last_score, 2)}</td>
    <td class="hide">${shortDate(test.last_date)}</td><td class="hide">${test.interval_weeks} tyg.</td>
    <td>${shortDate(test.next_date)}</td></tr>`).join("");
  return `<section><h2>Harmonogram i rekordy</h2><div class="scroll"><table>
    <tr><th>Test</th><th class="r">Rekord</th><th class="r">Ostatni</th><th class="hide">Kiedy</th><th class="hide">Co ile</th><th>Następny</th></tr>
    ${rows}</table></div></section>`;
}

function autoSection(tests) {
  const rows = tests.map((test) => `<tr>
    <td>${escape(test.name)} <span class="mute sm">${escape(test.unit)}</span></td>
    <td class="n">${number(test.record)}</td><td class="n">${number(test.last_score)}</td></tr>`).join("");
  return `<section><h2>Liczone z treningów</h2>
    <p class="mute sm">Bez osobnego testu. Baza bierze najlepszy wynik każdego tygodnia.</p>
    <div class="scroll"><table><tr><th>Ćwiczenie</th><th class="r">Rekord</th><th class="r">Ostatni tydzień</th></tr>${rows}</table></div></section>`;
}

function saveTest(event, today) {
  const section = event.target.closest("[data-t]");
  if (!section) return;
  const id = Number(section.dataset.t);
  const isRm = section.dataset.kind === "rm";
  let fields;
  try {
    fields = readFields(section);
  } catch (error) {
    return showError(error);
  }
  if (isRm && fields.value > 10) return toast("Do szacowania 1RM wpisz najwyżej 10 powtórzeń, najlepiej 3–5.");

  enqueue(guard(async () => {
    if (isEmpty(fields)) {
      await query("UPDATE test_result SET deleted_at='puste' WHERE test_id=? AND date=?", id, today);
      return;
    }
    await query(`INSERT INTO test_result(test_id, date, weight, value, note) VALUES(?,?,?,?,?)
      ON CONFLICT(test_id, date) DO UPDATE SET
        weight=excluded.weight, value=excluded.value, note=excluded.note, deleted_at=NULL`,
      id, today, fields.weight ?? null, fields.value, fields.note);
    if (fields.value > 0 && (!isRm || fields.weight > 0)) {
      const test = await queryOne("SELECT * FROM v_test_status WHERE id=?", id);
      const record = test.last_score === test.record ? ", rekord" : "";
      $(".exh .mute", section).textContent = `zapisano ${number(test.last_score, 2)} ${test.unit}${record}`;
    }
  }));
}

export default { title: "Testy", draw };
