// Karta z propozycją na najbliższą noc. Używają jej Home i Sen.
// Same godziny liczy baza, widok v_sleep_tonight.
import { asleepTime, clockTime, DAYS, plural, weekday } from "../format.js";

function explain(night) {
  if (night.kind === "trip") return "Według Twojej zwykłej pobudki w delegacji.";
  if (!night.nights_to_rhythm) return "Twoja zwykła pora.";
  const n = night.nights_to_rhythm;
  return `Wracasz do ${asleepTime(night.usual_asleep)}, jeszcze ${n} ${plural(n, "noc", "noce", "nocy")}.`;
}

export function tonightCard(night, { askForNight = false } = {}) {
  const button = askForNight ? '<a class="btn" href="#sen">Wpisz noc</a>' : "";
  if (night.asleep_pos == null) {
    const missing = night.needed - night.nights;
    const place = night.kind === "trip" ? "w delegacji" : "w domu";
    return `<section class="tonight"><div><h2>Sen</h2>
      <p class="mute">Poznaję Twój rytm. Do pierwszej propozycji ${plural(missing, "brakuje", "brakują", "brakuje")} ${missing} ${plural(missing, "noc", "noce", "nocy")} ${place}.</p></div>${button}</section>`;
  }
  return `<section class="tonight"><div>
      <span class="mute sm">Najbliższa noc, pobudka: ${DAYS[weekday(night.date)].toLowerCase()}</span>
      <div class="times"><div><span class="n">${asleepTime(night.asleep_pos)}</span><span class="mute sm">zaśnij</span></div>
        <div><span class="n">${clockTime(night.wake_pos)}</span><span class="mute sm">wstań</span></div></div>
      <span class="sm">${explain(night)}</span></div>${button}</section>`;
}
