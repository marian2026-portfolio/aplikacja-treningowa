// Przewijane kółko z godziną, jak w budziku iPhone'a, z krokiem co 10 minut.
//   wheelHtml("asleep", "Zasnąłem")   wstawia kółko do HTML
//   connectWheel(element, "23:30", onChange)   ustawia je i zwraca { value } z aktualną godziną
import { $$ } from "./ui.js";

const ROW = 40; // wysokość wiersza w px, taka sama jak w style.css
const COLUMNS = {
  hour: { label: "godzina", values: Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0")), copies: 7 },
  minute: { label: "minuty", values: ["00", "10", "20", "30", "40", "50"], copies: 21 },
};

export function wheelHtml(name, label) {
  const column = (key) => {
    const { values, copies, label: part } = COLUMNS[key];
    const rows = Array.from({ length: copies }, () => values.map((value) => `<div>${value}</div>`).join("")).join("");
    return `<div class="reel" data-reel="${key}" tabindex="0" role="spinbutton" aria-label="${label}, ${part}" aria-valuemin="0" aria-valuemax="${Number(values.at(-1))}">${rows}</div>`;
  };
  return `<div class="wheelbox"><span class="mute sm">${label}</span><div class="wheel" data-wheel="${name}">${column("hour")}<b>:</b>${column("minute")}</div></div>`;
}

export function connectWheel(wheel, time, onChange = () => {}) {
  const [hour, minute] = time.split(":");
  const start = { hour, minute: minute[0] + "0" };
  const selected = {};

  for (const reel of $$(".reel", wheel)) {
    const { values, copies } = COLUMNS[reel.dataset.reel];
    const middle = Math.floor(copies / 2) * values.length;
    const currentRow = () => Math.round(reel.scrollTop / ROW);

    const select = () => {
      const row = currentRow();
      const value = values[row % values.length];
      if (selected[reel.dataset.reel] === value) return;
      selected[reel.dataset.reel] = value;
      reel.setAttribute("aria-valuenow", Number(value));
      reel.setAttribute("aria-valuetext", value);
      onChange();
    };
    const moveTo = (row, behavior = "smooth") => reel.scrollTo({ top: row * ROW, behavior });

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
    moveTo(middle + values.indexOf(start[reel.dataset.reel]), "instant");
    select();
  }

  return { get value() { return `${selected.hour}:${selected.minute}`; } };
}
