// Prosty wykres SVG: słupki albo linia. Nie wie nic o treningu, więc nada się do każdych danych.
import { escape, number } from "./format.js";

const WIDTH = 460;
const HEIGHT = 190;
const LEFT = 52; // miejsce na liczby osi
const TOP = 12;
const BOTTOM = 24; // miejsce na podpisy

/** Zaokrągla zakres osi do ładnych kroków: 1, 2, 2,5, 5, 10... */
function niceAxis(values, isLine, wholeNumbers) {
  let low = isLine ? Math.min(...values) : 0; // słupki zawsze od zera
  let high = Math.max(...values);
  if (isLine) {
    const margin = Math.max((high - low) * 0.2, 1);
    low -= margin;
    high += margin;
  }
  if (high <= low) high = low + 1;
  const rough = (high - low) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const nice = [1, 2, 2.5, 5, 10].map((n) => n * power).find((n) => n >= rough);
  const step = wholeNumbers ? Math.max(1, Math.ceil(nice)) : nice;
  return { low: Math.floor(low / step) * step, high: Math.ceil(high / step - 1e-9) * step, step };
}

function axisLabel(value, { high, step }) {
  if (high >= 20000) return number(value / 1000) + " tys.";
  return number(value, step < 1 ? 2 : 1);
}

function bar(x, bottom, width, height) {
  const r = Math.min(4, width / 2, height);
  return `<path class="b" pointer-events="none" d="M${x - width / 2},${bottom}v${-(height - r)}q0,${-r} ${r},${-r}h${width - 2 * r}q${r},0 ${r},${r}v${height - r}z"/>`;
}

/** labels i values mają tę samą długość. null w values to brak danych. target rysuje poziomą linię celu,
 * wholeNumbers pilnuje, żeby na osi nie było ułamków (np. przy liczbie książek). */
export function chart({ title, unit, tipUnit = unit, labels, values, type = "bar", target = null, wholeNumbers = false }) {
  const known = values.filter((value) => value != null);
  if (!known.length) {
    return `<figure><h3>${escape(title)}</h3><div class="empty">Brak danych w tym okresie</div></figure>`;
  }
  const isLine = type === "line";
  const axis = niceAxis(target ? [...known, target] : known, isLine, wholeNumbers);
  const plotHeight = HEIGHT - TOP - BOTTOM;
  const slot = (WIDTH - LEFT - 6) / labels.length;
  const x = (index) => LEFT + slot * (index + 0.5);
  const y = (value) => TOP + plotHeight * (1 - (value - axis.low) / (axis.high - axis.low));
  const parts = [];

  for (let value = axis.low; value <= axis.high + axis.step / 2; value += axis.step) {
    parts.push(`<line class="grid" x1="${LEFT}" x2="${WIDTH}" y1="${y(value)}" y2="${y(value)}"/>`);
    parts.push(`<text x="${LEFT - 7}" y="${y(value) + 4}" text-anchor="end">${axisLabel(value, axis)}</text>`);
  }

  const labelEvery = Math.ceil(labels.length / 12);
  labels.forEach((label, i) => {
    if (i % labelEvery === 0) parts.push(`<text x="${x(i)}" y="${HEIGHT - 6}" text-anchor="middle">${escape(label)}</text>`);
  });

  if (isLine) {
    const points = values.map((value, i) => (value == null ? null : `${x(i)},${y(value)}`)).filter(Boolean);
    parts.push(`<polyline class="ln" points="${points.join(" ")}"/>`);
  }

  const barWidth = Math.min(26, Math.max(3, slot - 2));
  values.forEach((value, i) => {
    if (value == null) return;
    const tip = `${labels[i]}: ${number(value)} ${tipUnit}`.trim();
    parts.push(`<rect class="hit" x="${x(i) - slot / 2}" y="${TOP}" width="${slot}" height="${plotHeight}" data-tip="${escape(tip)}"/>`);
    parts.push(isLine
      ? `<circle class="pt" cx="${x(i)}" cy="${y(value)}" r="5" pointer-events="none"/>`
      : bar(x(i), y(axis.low), barWidth, y(axis.low) - y(value)));
  });

  if (target) parts.push(`<line class="target" x1="${LEFT}" x2="${WIDTH}" y1="${y(target)}" y2="${y(target)}"/>`);

  const description = values.map((value, i) => (value == null ? null : `${labels[i]} ${number(value)}`)).filter(Boolean).join(", ");
  return `<figure>
    <h3>${escape(title)} <span class="mute sm">${escape(unit)}</span></h3>
    <svg viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${escape(`${title}: ${description}`)}">${parts.join("")}</svg>
  </figure>`;
}
