// Przewijane kółko, jak w budziku iPhone'a: godzina (co 10 minut) albo liczba.
//   wheelHtml("asleep", "Zasnąłem")              kółko z godziną
//   connectWheel(element, "23:30", onChange)     ustawia je i zwraca { value }, np. "23:30"
//   numberWheelHtml("pages", "Strony", 150)      kółko z liczbą od 1 do 150
//   connectNumberWheel(element, 10, onChange)    ustawia je i zwraca { value }, np. 10
import { $$ } from "./ui.js";

const ROW = 40; // wysokość wiersza w px, taka sama jak w style.css
const COLUMNS = {
  hour: { label: "godzina", values: Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0")), copies: 7 },
  minute: { label: "minuty", values: ["00", "10", "20", "30", "40", "50"], copies: 21 },
};

function reelHtml(key, label, values, copies) {
  const rows = Array.from({ length: copies }, () => values.map((value) => `<div>${value}</div>`).join("")).join("");
  return `<div class="reel" data-reel="${key}" tabindex="0" role="spinbutton" aria-label="${label}" aria-valuemin="${Number(values[0])}" aria-valuemax="${Number(values.at(-1))}">${rows}</div>`;
}

const boxHtml = (name, label, content) =>
  `<div class="wheelbox"><span class="mute sm">${label}</span><div class="wheel" data-wheel="${name}">${content}</div></div>`;

/** Jedna kolumna kółka. copies > 1 oznacza kółko bez końca. */
function connectReel(reel, values, copies, start, onSelect) {
  const middle = Math.floor(copies / 2) * values.length;
  const lastRow = values.length * copies - 1;
  const currentRow = () => Math.min(lastRow, Math.max(0, Math.round(reel.scrollTop / ROW)));
  const moveTo = (row, behavior = "smooth") => reel.scrollTo({ top: row * ROW, behavior });

  let selected;
  const select = () => {
    const value = values[currentRow() % values.length];
    if (selected === value) return;
    selected = value;
    reel.setAttribute("aria-valuenow", Number(value));
    reel.setAttribute("aria-valuetext", value);
    onSelect(value);
  };

  let timer;
  reel.onscroll = () => {
    select();
    // Po zatrzymaniu wracamy niewidocznie na środek, dzięki temu kółko nie ma końca.
    clearTimeout(timer);
    timer = setTimeout(() => {
      const row = currentRow();
      const centered = middle + (row % values.length);
      if (row !== centered) moveTo(centered, "instant");
    }, 250);
  };
  reel.onclick = (event) => {
    const row = [...reel.children].indexOf(event.target);
    if (row >= 0) moveTo(row);
  };
  reel.onkeydown = (event) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    moveTo(currentRow() + step, "instant");
  };
  moveTo(middle + Math.max(0, values.indexOf(start)), "instant");
  select();
}

// ---------- Godzina ----------

export function wheelHtml(name, label) {
  const column = (key) => reelHtml(key, `${label}, ${COLUMNS[key].label}`, COLUMNS[key].values, COLUMNS[key].copies);
  return boxHtml(name, label, `${column("hour")}<b>:</b>${column("minute")}`);
}

export function connectWheel(wheel, time, onChange = () => {}) {
  const [hour, minute] = time.split(":");
  const start = { hour, minute: minute[0] + "0" };
  const selected = {};
  for (const reel of $$(".reel", wheel)) {
    const key = reel.dataset.reel;
    connectReel(reel, COLUMNS[key].values, COLUMNS[key].copies, start[key], (value) => {
      selected[key] = value;
      onChange();
    });
  }
  return { get value() { return `${selected.hour}:${selected.minute}`; } };
}

// ---------- Liczba ----------

const numbersTo = (max) => Array.from({ length: max }, (_, i) => String(i + 1));

export const numberWheelHtml = (name, label, max) => boxHtml(name, label, reelHtml("number", label, numbersTo(max), 1));

export function connectNumberWheel(wheel, start, onChange = () => {}) {
  const [reel] = $$(".reel", wheel);
  const max = reel.children.length;
  let selected;
  connectReel(reel, numbersTo(max), 1, String(Math.min(start, max)), (value) => {
    selected = Number(value);
    onChange(selected);
  });
  return { get value() { return selected; } };
}
