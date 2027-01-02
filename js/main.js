// Start aplikacji: rejestruje ekrany i pilnuje zegara.
// Nowy ekran: utwórz plik w ekrany/, zaimportuj go tutaj, zarejestruj i dodaj link w index.html.
import { getClock, pendingWrites } from "./baza.js";
import { draw, register } from "./nawigacja.js";
import { $, $$, app, guard, reset, showError } from "./ui.js";
import home from "./ekrany/home.js";
import training from "./ekrany/trening.js";
import plan from "./ekrany/plan.js";
import tests from "./ekrany/testy.js";
import history from "./ekrany/historia.js";
import instruction from "./ekrany/instrukcja.js";
import settings from "./ekrany/ustawienia.js";
import sleep from "./ekrany/sen.js";
import reading from "./ekrany/czytanie.js";
import trips from "./ekrany/delegacje.js";

register("home", home);
register("trening", training);
register("plan", plan);
register("testy", tests);
register("historia", history);
register("instrukcja", instruction);
register("ustawienia", settings);
register("sen", sleep);
register("czytanie", reading);
register("delegacje", trips);

addEventListener("hashchange", draw);
addEventListener("unhandledrejection", (event) => showError(event.reason));

// Przyciski resetu działają tak samo na każdym ekranie.
app.addEventListener("click", guard(async (event) => {
  const button = event.target.closest("[data-reset]");
  if (!button) return;
  await pendingWrites();
  await reset(button.dataset);
}));

// Enter przechodzi do następnego pola.
app.addEventListener("keydown", (event) => {
  const fields = ".set input, .testform input";
  if (event.key !== "Enter" || !event.target.matches(fields)) return;
  event.preventDefault();
  const inputs = $$(fields);
  inputs[inputs.indexOf(event.target) + 1]?.focus();
});

// Menu pod trzema kropkami.
function toggleMenu(open) {
  $("#menu").hidden = !open;
  $("#more").setAttribute("aria-expanded", open);
}
$("#more").onclick = (event) => {
  event.stopPropagation();
  toggleMenu($("#menu").hidden);
};
document.addEventListener("click", () => toggleMenu(false));

// Panel boczny z modułami. Nowy moduł to nowy link w index.html, w <nav id="drawer">.
function toggleDrawer(open) {
  $("#drawer").inert = !open;
  $("#drawer").classList.toggle("open", open);
  $("#shade").hidden = !open;
  $("#open-drawer").setAttribute("aria-expanded", open);
  if (open) $("#drawer a").focus({ preventScroll: true });
}
$("#open-drawer").onclick = () => toggleDrawer($("#drawer").inert);
$("#shade").onclick = () => toggleDrawer(false);
$("#drawer").addEventListener("click", (event) => {
  if (event.target.closest("a")) toggleDrawer(false);
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  toggleMenu(false);
  toggleDrawer(false);
});

// Dymek z wartością nad słupkiem lub punktem wykresu.
app.addEventListener("pointermove", (event) => {
  const text = event.target.dataset?.tip;
  const tip = $("#tip");
  tip.hidden = !text;
  if (!text) return;
  tip.textContent = text;
  tip.style.left = Math.min(event.clientX + 12, innerWidth - 170) + "px";
  tip.style.top = event.clientY - 40 + "px";
});
app.addEventListener("pointerleave", () => ($("#tip").hidden = true));

// Gdy aplikacja jest otwarta przez północ, przechodzi na nowy dzień.
let currentDay;
async function checkDay() {
  try {
    const { today } = await getClock();
    const typing = document.activeElement.matches("input, textarea");
    if (currentDay && today !== currentDay) {
      if (typing) return; // spróbuje znowu za minutę
      await draw();
    }
    currentDay = today;
  } catch {
    // brak odpowiedzi pokaże się przy najbliższym kliknięciu
  }
}
setInterval(checkDay, 60_000);
document.addEventListener("visibilitychange", () => {
  // Przy przełączeniu na inną aplikację wychodzimy z pola, żeby wpisana liczba zdążyła się zapisać.
  if (document.hidden) document.activeElement.blur();
  else checkDay();
});

await draw();
checkDay();
