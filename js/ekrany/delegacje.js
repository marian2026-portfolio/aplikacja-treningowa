// Delegacje: wyjazdy od–do. Korzystają z nich Sen (osobny rytm) i Trening (zamienniki).
import { transaction, query } from "../baza.js";
import { shortDate } from "../format.js";
import { draw as redraw } from "../nawigacja.js";
import { $, $$, app, guard, toast } from "../ui.js";

async function draw() {
  const [[clock], trips] = await transaction([
    ["SELECT * FROM v_clock", []],
    ["SELECT * FROM trip WHERE deleted_at IS NULL ORDER BY from_date DESC", []],
  ]);
  const status = (trip) => {
    if (trip.to_date < clock.today) return "";
    return trip.from_date > clock.today ? '<span class="mute sm">planowana</span>' : '<span class="tag">trwa</span>';
  };
  const rows = trips.map((trip) => `<tr><td>${shortDate(trip.from_date)} – ${shortDate(trip.to_date)} ${status(trip)}</td>
    <td class="r"><button class="btn bad" data-remove="${trip.id}">Usuń</button></td></tr>`).join("");

  app.innerHTML = `<section>
      <h2>Dodaj delegację</h2>
      <p class="mute">Od pierwszego do ostatniego dnia wyjazdu. W te dni Trening pokaże zamienniki, a Sen policzy się według rytmu z delegacji.</p>
      <form class="line" id="trip">
        <label>Od <input type="date" name="from" value="${clock.today}" required></label>
        <label>Do <input type="date" name="to" value="${clock.today}" required></label>
        <button class="btn main">Dodaj</button>
      </form>
    </section>
    <section><h2>Twoje delegacje</h2>${trips.length ? `<table>${rows}</table>` : '<p class="mute">Nie masz jeszcze żadnej.</p>'}</section>`;

  const form = $("#trip");
  form.elements.from.onchange = () => {
    if (form.elements.to.value < form.elements.from.value) form.elements.to.value = form.elements.from.value;
  };
  form.onsubmit = guard(async (event) => {
    event.preventDefault();
    const [from, to] = [form.elements.from.value, form.elements.to.value];
    if (!from || !to) throw Error("Wybierz obie daty.");
    if (to < from) throw Error("Koniec delegacji nie może być przed początkiem.");
    const overlap = trips.find((trip) => trip.from_date <= to && trip.to_date >= from);
    if (overlap) throw Error(`Te dni zachodzą na delegację ${shortDate(overlap.from_date)} – ${shortDate(overlap.to_date)}.`);
    await query("INSERT INTO trip(from_date, to_date) VALUES(?,?)", from, to);
    await redraw();
    toast("Dodano delegację.");
  });
  $$("[data-remove]").forEach((button) => {
    button.onclick = guard(async () => {
      const id = Number(button.dataset.remove);
      await query("UPDATE trip SET deleted_at='usunięte' WHERE id=?", id);
      await redraw();
      toast("Usunięto delegację.", () => query("UPDATE trip SET deleted_at=NULL WHERE id=?", id));
    });
  });
}

export default { title: "Delegacje", draw };
