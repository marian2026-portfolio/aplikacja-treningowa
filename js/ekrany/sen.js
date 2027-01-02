// Sen: propozycja na najbliższą noc, wpisywanie nocy kółkiem, rytm i historia.
// Noc jest zapisana pod datą pobudki.
import { query, transaction } from "../baza.js";
import { addDays, asleepTime, clockTime, DAYS, duration, longDate, number, shortDate, weekday } from "../format.js";
import { connectWheel, wheelHtml } from "../kolko.js";
import { draw as redraw } from "../nawigacja.js";
import { $, $$, app, guard, toast } from "../ui.js";
import { chart } from "../wykres.js";
import { tonightCard } from "./sen-propozycja.js";

const KINDS = { home: "Dom", trip: "Delegacja" };
const CHART_DAYS = 14;
const MIN_SLEEP = 30;
const MAX_SLEEP = 16 * 60;

async function draw(argument) {
  const [[clock], [tonight], rhythms, nights] = await transaction([
    ["SELECT * FROM v_clock", []],
    ["SELECT * FROM v_sleep_tonight", []],
    ["SELECT * FROM v_rhythm ORDER BY kind", []],
    ["SELECT * FROM v_night ORDER BY date DESC LIMIT 30", []],
  ]);
  const valid = /^\d{4}-\d\d-\d\d$/.test(argument ?? "") && argument <= clock.today;
  const date = valid ? argument : clock.today;
  const [saved] = await query("SELECT * FROM v_night WHERE date=?", date);

  app.innerHTML = tonightCard(tonight) + formSection(date, clock.today, saved) +
    rhythmSection(rhythms) + chartsSection(nights, clock.today) + historySection(nights);
  connectForm(date, saved, rhythms);
  connectHistory();
}

// ---------- Wpisywanie ----------

function formSection(date, today, saved) {
  const next = date < today ? `<a class="btn lite" href="#sen/${addDays(date, 1)}" aria-label="Następna noc">›</a>` : '<span style="width:44px"></span>';
  const grades = [1, 2, 3, 4, 5].map((grade) =>
    `<button type="button" data-grade="${grade}" aria-pressed="${saved?.quality === grade}">${grade}</button>`).join("");
  return `<section>
    <div class="dnav"><a class="btn lite" href="#sen/${addDays(date, -1)}" aria-label="Poprzednia noc">‹</a>
      <b>${date === today ? "Dzisiejsza noc" : `Noc na ${DAYS[weekday(date)].toLowerCase()} ${longDate(date)}`}</b>${next}</div>
    <div class="wheels">${wheelHtml("asleep", "Zasnąłem")}${wheelHtml("wake", "Obudziłem się")}</div>
    <p class="sum"><b id="length"></b></p>
    <div class="grade"><span>Jak się spało?</span><div class="seg" role="group" aria-label="Ocena snu, 1 fatalnie, 5 świetnie">${grades}</div><span class="mute sm">1 fatalnie, 5 świetnie</span></div>
    <button class="btn main wide" id="save">${saved ? "Popraw noc" : "Zapisz noc"}</button>
  </section>`;
}

function connectForm(date, saved, rhythms) {
  // Kółka startują od zapisanej nocy, a bez niej od zwykłego rytmu.
  const usual = rhythms.find((rhythm) => rhythm.kind === "home") ?? rhythms[0];
  const pad = (time) => time.padStart(5, "0");
  const asleepStart = saved?.asleep ?? (usual ? pad(asleepTime(usual.asleep_pos)) : "00:00");
  const wakeStart = saved?.wake ?? (usual ? pad(clockTime(usual.wake_pos)) : "08:00");
  let grade = saved?.quality ?? null;
  let asleep, wake;

  const minutes = () => {
    const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
    return (toMinutes(wake.value) - toMinutes(asleep.value) + 1440) % 1440;
  };
  const showLength = () => {
    if (asleep && wake) $("#length").textContent = duration(minutes()) + " snu";
  };
  asleep = connectWheel($('[data-wheel="asleep"]'), asleepStart, showLength);
  wake = connectWheel($('[data-wheel="wake"]'), wakeStart, showLength);
  showLength();

  $$("[data-grade]").forEach((button) => {
    button.onclick = () => {
      grade = Number(button.dataset.grade);
      $$("[data-grade]").forEach((other) => other.setAttribute("aria-pressed", other === button));
    };
  });

  $("#save").onclick = guard(async () => {
    if (minutes() < MIN_SLEEP || minutes() > MAX_SLEEP) throw Error(`Wychodzi ${duration(minutes())} snu. Sprawdź obie godziny.`);
    if (!grade) throw Error("Wybierz ocenę snu od 1 do 5.");
    await query(`INSERT INTO sleep(date, asleep, wake, quality) VALUES(?,?,?,?)
      ON CONFLICT(date) DO UPDATE SET asleep=excluded.asleep, wake=excluded.wake, quality=excluded.quality, deleted_at=NULL`,
      date, asleep.value, wake.value, grade);
    await redraw();
    scrollTo(0, 0);
    toast("Zapisano noc.");
  });
}

// ---------- Rytm, wykresy, historia ----------

function rhythmSection(rhythms) {
  if (!rhythms.length) return "";
  const rows = rhythms.map((rhythm) => `<tr><td>${KINDS[rhythm.kind]}</td><td class="n">${asleepTime(rhythm.asleep_pos)}</td><td class="n">${clockTime(rhythm.wake_pos)}</td>
    <td class="n">${duration(rhythm.minutes)}</td><td class="n">${number(rhythm.quality)}</td></tr>`).join("");
  return `<section><h2>Twój rytm</h2><p class="mute sm">Najwyżej 21 ostatnich nocy. Godziny to mediana, więc pojedyncza zarwana noc ich nie psuje.</p>
    <div class="scroll"><table><tr><th></th><th class="r">Zasypiasz</th><th class="r">Wstajesz</th><th class="r">Średnio śpisz</th><th class="r">Ocena</th></tr>${rows}</table></div></section>`;
}

function chartsSection(nights, today) {
  if (!nights.length) return "";
  const dates = Array.from({ length: CHART_DAYS }, (_, i) => addDays(today, i - CHART_DAYS + 1));
  const labels = dates.map((date) => longDate(date, { day: "numeric", month: "numeric" }));
  const values = (read) => dates.map((date) => {
    const night = nights.find((item) => item.date === date);
    return night ? read(night) : null;
  });
  return `<section><h2>Ostatnie 2 tygodnie</h2><div class="charts">
    ${chart({ title: "Długość snu", unit: "h", labels, values: values((night) => night.minutes / 60) })}
    ${chart({ title: "Ocena", unit: "z 5", labels, values: values((night) => night.quality) })}</div></section>`;
}

function historySection(nights) {
  if (!nights.length) return "";
  const rows = nights.map((night) => `<tr><td><a href="#sen/${night.date}">${shortDate(night.date)}</a>${night.kind === "trip" ? ' <span class="mute sm">delegacja</span>' : ""}</td>
    <td class="n">${asleepTime(night.asleep_pos)}–${clockTime(night.wake_pos)}</td><td class="n hide">${duration(night.minutes)}</td><td class="n">${night.quality ?? "–"}</td>
    <td class="r"><button class="btn bad" data-remove="${night.date}">Usuń</button></td></tr>`).join("");
  return `<section><details><summary><h2>Ostatnie noce</h2></summary><div class="scroll" style="margin-top:12px"><table>
    <tr><th>Pobudka</th><th class="r">Sen</th><th class="r hide">Długość</th><th class="r">Ocena</th><th></th></tr>${rows}</table></div></details></section>`;
}

function connectHistory() {
  $$("[data-remove]").forEach((button) => {
    button.onclick = guard(async () => {
      const date = button.dataset.remove;
      await query("UPDATE sleep SET deleted_at='usunięte' WHERE date=?", date);
      await redraw();
      toast("Usunięto noc.", () => query("UPDATE sleep SET deleted_at=NULL WHERE date=?", date));
    });
  });
}

export default { title: "Sen", draw };
