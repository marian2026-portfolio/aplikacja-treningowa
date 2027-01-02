// Odliczanie przerwy między seriami. Liczy się z zegara, więc działa dalej po zmianie ekranu i powrocie do aplikacji.
import { escape } from "./format.js";

const STORE_KEY = "przerwa";
const FORGET_AFTER_MS = 10 * 60 * 1000; // tyle po końcu przerwy pasek wraca do stanu początkowego

let rest = load(); // { key, label, startedAt, seconds } albo null
let box = null;
let ticking = null;
let wakeLock = null;

/** "90–120 s" -> { short: 90, long: 120 }, "75 s lekko" -> { short: 75, long: 75 }, brak czasu -> null */
export function parseRest(text) {
  const match = /(\d+(?:[.,]\d+)?)\s*(?:[–—-]\s*(\d+(?:[.,]\d+)?)\s*)?(min|m|s)/i.exec(text ?? "");
  if (!match) return null;
  const unit = match[3].toLowerCase() === "s" ? 1 : 60;
  const seconds = (value) => Math.round(Number(value.replace(",", ".")) * unit);
  const short = seconds(match[1]);
  return { short, long: match[2] ? seconds(match[2]) : short };
}

/** 95 -> "1:35" */
export const minutesSeconds = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

export function startRest({ key, label, seconds }) {
  rest = { key, label, seconds, startedAt: Date.now() };
  update();
}

/** Zmiana krótka/długa w trakcie: czas, który już minął, dalej się liczy. */
export function changeRest(key, seconds) {
  if (rest?.key !== key) return;
  rest.seconds = seconds;
  update();
}

export function stopRest(key = rest?.key) {
  if (rest?.key !== key) return;
  rest = null;
  update();
}

/** Podłącza pasek na ekranie treningu. */
export function showRest(element) {
  box = element;
  box.hidden = !rest; // od razu właściwy stan, bez przewijania przy otwarciu ekranu
  box.onclick = (event) => {
    const action = event.target.closest("button")?.dataset.rest;
    if (action === "more") addTime(30);
    if (action === "skip") stopRest();
  };
  update();
}

// ---------- Wnętrze ----------

/** Po końcu przerwy liczy dodatkowy czas od teraz, a nie od planowanego końca. */
function addTime(seconds) {
  const passed = Math.floor((Date.now() - rest.startedAt) / 1000);
  changeRest(rest.key, Math.max(rest.seconds, passed) + seconds);
}

function load() {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY));
  } catch {
    return null;
  }
}

function update() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(rest));
  } catch {
    // bez pamięci przeglądarki odliczanie działa do zamknięcia aplikacji
  }
  clearInterval(ticking);
  if (rest) ticking = setInterval(render, 250);
  keepScreenOn(Boolean(rest));
  drawBox();
  render();
}

function drawBox() {
  if (!box?.isConnected) return;
  setVisible(Boolean(rest));
  if (!rest) return;
  box.classList.remove("over");
  box.innerHTML = `<span class="n" id="rest-time"></span><span class="mute sm" id="rest-label">${escape(rest.label)}</span>
      <button class="btn lite" data-rest="more">+30 s</button><button class="btn lite" data-rest="skip">Pomiń</button><i id="rest-fill"></i>`;
}

/** Pokazuje lub chowa pasek i przewija o tyle samo, żeby pola pod palcem nie przeskoczyły. */
function setVisible(visible) {
  if (box.hidden === !visible) return;
  const content = box.parentElement.nextElementSibling;
  const before = content?.getBoundingClientRect().top;
  box.hidden = !visible;
  if (content) scrollBy(0, content.getBoundingClientRect().top - before);
}

function render() {
  if (!rest) return;
  const passed = Date.now() - rest.startedAt;
  const left = rest.seconds * 1000 - passed;
  if (left < -FORGET_AFTER_MS) return stopRest();
  if (!box?.isConnected) return;
  const isOver = left <= 0;
  const time = minutesSeconds(isOver ? Math.floor(-left / 1000) : Math.ceil(left / 1000));
  box.classList.toggle("over", isOver);
  box.querySelector("#rest-time").textContent = (isOver ? "+" : "") + time;
  box.querySelector("#rest-label").textContent = isOver ? "Następna seria" : rest.label;
  box.querySelector("#rest-fill").style.width = Math.min(100, (passed / (rest.seconds * 1000)) * 100) + "%";
}

/** W czasie przerwy ekran nie gaśnie sam, jeśli telefon na to pozwala. */
async function keepScreenOn(on) {
  try {
    if (on && !wakeLock) {
      wakeLock = await navigator.wakeLock?.request("screen") ?? null;
      wakeLock?.addEventListener("release", () => (wakeLock = null));
      if (!rest) wakeLock?.release();
    } else if (!on) {
      await wakeLock?.release();
    }
  } catch {
    wakeLock = null; // np. tryb oszczędzania baterii
  }
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && rest) keepScreenOn(true);
});
