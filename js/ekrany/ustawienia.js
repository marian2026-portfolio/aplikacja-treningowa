// Ustawienia: data startu, eksport do Excela, informacja o danych.
import { getClock, phoneData, query } from "../baza.js";
import { weekday } from "../format.js";
import { draw as redraw } from "../nawigacja.js";
import { $, app, guard, toast } from "../ui.js";

const COMPUTER_DATA = `<section>
  <h2>Twoje dane</h2>
  <p>Wszystko jest w jednym pliku: <b>dane/trening.db</b> w folderze aplikacji. Kopia powstaje sama przy pierwszym uruchomieniu każdego dnia, w folderze <b>dane/kopie</b>. Zostaje 14 ostatnich.</p>
</section>`;

const PHONE_DATA = `<section>
  <h2>Twoje dane</h2>
  <p>Wyniki są tylko w tym telefonie. Usunięcie aplikacji usuwa też wyniki, dlatego raz w tygodniu zapisz kopię w Plikach lub na iCloud.</p>
  <div class="line">
    <button class="btn main" id="save-copy">Zapisz kopię</button>
    <label class="btn" for="load-copy">Wczytaj bazę z pliku</label>
    <input type="file" id="load-copy" hidden>
  </div>
  <p class="mute sm" style="margin-top:12px">Wczytanie zastępuje wszystkie wyniki w telefonie. Pasuje też plik dane/trening.db z komputera.</p>
</section>`;

async function draw() {
  const clock = await getClock();
  app.innerHTML = `
    <section>
      <h2>Start programu</h2>
      <p class="mute">Od tej daty liczą się numery tygodni i terminy testów. Musi to być poniedziałek. Zapisane wyniki się nie zmienią.</p>
      <form class="line" id="start">
        <input type="date" name="date" value="${clock.start}" style="width:auto" aria-label="Start programu">
        <button class="btn main">Zapisz</button>
      </form>
    </section>
    <section>
      <h2>Eksport do Excela</h2>
      <p class="mute">Plik CSV ze wszystkimi seriami. Otworzysz go w Excelu dwuklikiem.</p>
      <button class="btn" id="export">Pobierz historię</button>
    </section>
    ${phoneData ? PHONE_DATA : COMPUTER_DATA}`;

  $("#start").onsubmit = guard(async (event) => {
    event.preventDefault();
    const date = event.target.elements.date.value;
    if (!date || weekday(date) !== 1) throw Error("Wybierz poniedziałek.");
    await query("UPDATE settings SET value=? WHERE key='start_date'", date);
    await redraw();
    toast("Zapisano datę startu.");
  });
  $("#export").onclick = guard(() => exportCsv(clock.today));
  if (phoneData) connectPhoneData();
}

function connectPhoneData() {
  $("#save-copy").onclick = guard(async () => shareOrDownload(await phoneData.exportFile()));
  $("#load-copy").onchange = guard(async (event) => {
    const [file] = event.target.files;
    event.target.value = "";
    if (!file) return;
    await phoneData.importFile(file);
    await redraw();
    toast("Wczytano bazę.", phoneData.undoImport);
  });
}

/** Na iPhonie otwiera okno udostępniania, gdzie indziej zwykłe pobieranie. */
async function shareOrDownload(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      if (error.name === "AbortError") return; // zamknięte okno udostępniania
    }
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
}

// Excel traktuje tekst zaczynający się od = + - @ jak formułę, apostrof temu zapobiega.
const csvText = (text) => `"${String(text ?? "").replace(/"/g, '""').replace(/^[=+\-@]/, "'$&")}"`;
const csvNumber = (value) => (value == null ? "" : String(value).replace(".", ","));

async function exportCsv(today) {
  const rows = await query("SELECT * FROM v_set ORDER BY date, id");
  const lines = rows.map((row) => [
    row.date, csvText(row.name), row.set_no, csvNumber(row.weight), csvNumber(row.reps), csvText(row.unit),
    csvNumber(row.rir), csvNumber(row.e1rm), row.place === "gym" ? "siłownia" : "delegacja", csvText(row.note),
  ].join(";"));
  const header = "Data;Ćwiczenie;Seria;Ciężar (kg);Powtórzenia;Jednostka;RIR;Szac. 1RM;Miejsce;Uwagi";
  const content = "\ufeff" + [header, ...lines].join("\r\n");
  await shareOrDownload(new File([content], `trening-${today}.csv`, { type: "text/csv" }));
}

export default { title: "Ustawienia", draw };
