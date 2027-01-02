// Pokazuje ekran pasujący do adresu, np. #trening/2026-12-31 -> ekran "trening" z argumentem "2026-12-31".
import { pendingWrites } from "./baza.js";
import { escape } from "./format.js";

const app = document.querySelector("#app");
const screens = {};
let shownHash;

/** Ekran to obiekt { title, draw(argument) }. draw() wypełnia element #app. */
export function register(name, screen) {
  screens[name] = screen;
}

export async function draw() {
  await pendingWrites();
  const [name, argument] = location.hash.slice(1).split("/");
  const key = screens[name] ? name : "home";
  const screen = screens[key];

  app.onchange = null;
  document.querySelector("#title").textContent = screen.title;
  for (const link of document.querySelectorAll("#tabs a, #drawer a")) {
    const active = link.hash === "#" + key;
    link.classList.toggle("on", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }

  try {
    await screen.draw(argument);
  } catch (error) {
    app.innerHTML = `<section><h2>Coś poszło nie tak</h2><p>${escape(error.message)}</p></section>`;
  }
  if (shownHash !== location.hash) {
    shownHash = location.hash;
    scrollTo(0, 0);
  }
}
