// Czytanie: obecna książka, rok czytania i lista do dokończenia.
// Adresy: #czytanie, #czytanie/rok, #czytanie/rok-2026, #czytanie/lista, #czytanie/dodaj, #czytanie/rozdzialy-5
import { getClock, query, transaction } from "../baza.js";
import { addDays, escape, number, plural, shortDate } from "../format.js";
import { connectNumberWheel, numberWheelHtml } from "../kolko.js";
import { draw as redraw } from "../nawigacja.js";
import { $, $$, app, autoGrow, guard, toast } from "../ui.js";
import { drawAddBook, drawChapters } from "./czytanie-dodawanie.js";

const MAX_PAGES_AT_ONCE = 150;
const DEFAULT_PAGES = 10;
const pagesText = (n) => `${number(n, 0)} ${plural(n, "strona", "strony", "stron")}`;

async function draw(argument = "") {
  const [view, value] = argument.split("-");
  if (view === "dodaj") return drawAddBook();
  if (view === "rozdzialy") return drawChapters(Number(value));

  const tab = (key, label) => `<a href="#czytanie${key ? "/" + key : ""}" ${view === key ? 'aria-current="page"' : ""}>${label}</a>`;
  app.innerHTML = `<div class="seg tabs">${tab("", "Teraz")}${tab("rok", "Rok")}${tab("lista", "Do dokończenia")}</div><div id="view"></div>`;
  if (view === "rok") return drawYear(value);
  if (view === "lista") return drawPaused();
  return drawCurrent();
}

const cover = (book) => (book.cover
  ? `<img class="cover" src="${escape(book.cover)}" alt="">`
  : `<div class="cover none" aria-hidden="true">${escape(book.title.slice(0, 1))}</div>`);

// ---------- Teraz ----------

async function drawCurrent() {
  const [[book], chapters, [last], [unfinished]] = await transaction([
    ["SELECT * FROM v_book WHERE status='reading'", []],
    ["SELECT c.* FROM v_chapter c WHERE c.status='reading' ORDER BY c.first_page IS NULL, c.first_page, c.position", []],
    ["SELECT r.pages FROM reading r JOIN book b ON b.id=r.book_id WHERE b.status='reading' AND b.deleted_at IS NULL AND r.deleted_at IS NULL ORDER BY r.id DESC LIMIT 1", []],
    ["SELECT * FROM v_book WHERE status='finished' AND note='' AND note_postponed=0 ORDER BY finished_on DESC, id DESC LIMIT 1", []],
  ]);
  const finalForm = unfinished ? finalNoteForm(unfinished) : "";

  if (!book) {
    $("#view").innerHTML = `${finalForm}<section><h2>${unfinished ? "Następna książka" : "Nic teraz nie czytasz"}</h2>
      <p class="mute">Wyszukaj książkę, a jej dane skopiują się do Twojej bazy.</p><a class="btn main" href="#czytanie/dodaj">Dodaj książkę</a></section>`;
  } else {
    const pending = chapters.filter((chapter) => chapter.needs_note && !chapter.postponed);
    $("#view").innerHTML = finalForm + pending.map(chapterNoteForm).join("") + bookSection(book, chapters) + chaptersSection(book, chapters);
    connectBook(book, last?.pages ?? DEFAULT_PAGES);
  }
  connectNotes();
}

function bookSection(book, chapters) {
  const current = chapters.find((chapter) => chapter.is_current);
  const left = book.pages - book.page;
  const days = book.pace > 0 ? Math.ceil(left / book.pace) : null;
  const pace = days ? `Czytasz średnio ${pagesText(book.pace)} dziennie. W tym tempie skończysz po ${days} ${plural(days, "dniu", "dniach", "dniach")} czytania.` : "";
  return `<section>
    <div class="bookhead">${cover(book)}<div>
      <h2>${escape(book.title)}</h2><p class="mute">${escape(book.author)}</p>
      <p><span class="n big">${book.page}</span> <span class="mute">z ${book.pages} stron</span></p>
      <div class="meter"><i style="width:${(book.page / book.pages) * 100}%"></i></div>
      ${current ? `<p class="sm" style="margin-top:10px">${escape(current.title)}, zostało ${pagesText(current.last_page - book.page)}</p>` : ""}
    </div></div>
    <div class="wheels">${numberWheelHtml("pages", "Ile stron przeczytałeś?", Math.min(left, MAX_PAGES_AT_ONCE))}</div>
    <p class="sum"><b id="after"></b></p>
    <div class="grade"><div class="seg" role="group" aria-label="Kiedy"><button data-day="0" aria-pressed="true">Dzisiaj</button><button data-day="-1" aria-pressed="false">Wczoraj</button></div></div>
    <button class="btn main wide" id="add-pages">Dodaj strony</button>
    ${pace ? `<p class="mute sm" style="margin:16px 0 0;text-align:center">${pace}</p>` : ""}
  </section>`;
}

function chaptersSection(book, chapters) {
  const row = (chapter) => {
    const state = chapter.first_page == null ? "brak strony" : chapter.done ? "skończony" : chapter.is_current ? "teraz" : "";
    const pages = chapter.first_page == null ? "" : `s. ${chapter.first_page}–${chapter.last_page}`;
    return `<details class="chapter"><summary><span style="flex:1"><b>${escape(chapter.title)}</b> <span class="mute sm">${pages}</span></span>
        ${chapter.needs_note ? '<span class="tag">dopisz</span>' : `<span class="mute sm">${state}</span>`}</summary>
      ${noteField(chapter)}</details>`;
  };
  return `<section><h2>Rozdziały</h2>
      ${chapters.length ? chapters.map(row).join("") : '<p class="mute">Bez rozdziałów nie zapytam o przemyślenia po drodze. Wystarczą strony początkowe ze spisu treści.</p>'}
      <a class="btn" href="#czytanie/rozdzialy-${book.id}" style="margin-top:12px">${chapters.length ? "Edytuj rozdziały" : "Dodaj rozdziały"}</a></section>
    <section><h2>Ta książka</h2><div class="line">
      <button class="btn" id="finish">Skończyłem wcześniej</button>
      <button class="btn" id="pause">Odłóż na później</button>
      <a class="btn" href="#czytanie/dodaj">Zacznij inną</a>
      <button class="btn bad" id="undo-pages" ${book.reading_days ? "" : "disabled"}>Cofnij ostatnie strony</button></div>
      <p class="mute sm" style="margin:12px 0 0">„Skończyłem wcześniej” przydaje się, gdy na końcu są tylko przypisy lub indeks.</p></section>`;
}

function connectBook(book, startPages) {
  const showAfter = (pages) => {
    const page = book.page + pages;
    $("#after").textContent = page >= book.pages ? "To już koniec książki" : `Będziesz na stronie ${page}`;
  };
  const wheel = connectNumberWheel($('[data-wheel="pages"]'), startPages, showAfter);

  let dayOffset = 0;
  $$("[data-day]").forEach((button) => {
    button.onclick = () => {
      dayOffset = Number(button.dataset.day);
      $$("[data-day]").forEach((other) => other.setAttribute("aria-pressed", other === button));
    };
  });

  $("#add-pages").onclick = guard(async () => {
    const pages = wheel.value;
    const { today } = await getClock();
    const date = addDays(today, dayOffset);
    const statements = [["INSERT INTO reading(book_id, date, pages) VALUES(?,?,?)", [book.id, date, pages]]];
    const isFinished = book.page + pages >= book.pages;
    if (isFinished) statements.push(finishStatement(book.id, date));
    await transaction(statements);
    await redraw();
    scrollTo(0, 0);
    toast(isFinished ? "Książka skończona. Trafiła do Twojego roku." : `Dodano: ${pagesText(pages)}.`, () => undoLastPages(book.id));
  });
  $("#finish").onclick = guard(async () => {
    await transaction([finishStatement(book.id, (await getClock()).today)]);
    await redraw();
    scrollTo(0, 0);
    toast("Książka skończona. Trafiła do Twojego roku.", () => query("UPDATE book SET status='reading', finished_on=NULL WHERE id=?", book.id));
  });
  $("#pause").onclick = guard(async () => {
    await query("UPDATE book SET status='paused' WHERE id=?", book.id);
    await redraw();
    toast("Książka czeka na liście Do dokończenia.", () => query("UPDATE book SET status='reading' WHERE id=?", book.id));
  });
  $("#undo-pages").onclick = guard(async () => {
    await undoLastPages(book.id);
    await redraw();
    toast("Cofnięto ostatnie dodanie stron.");
  });
}

const finishStatement = (bookId, date) => ["UPDATE book SET status='finished', finished_on=? WHERE id=?", [date, bookId]];

const undoLastPages = (bookId) => transaction([
  ["UPDATE reading SET deleted_at='cofnięte' WHERE id=(SELECT max(id) FROM reading WHERE book_id=? AND deleted_at IS NULL)", [bookId]],
  ["UPDATE book SET status='reading', finished_on=NULL WHERE id=? AND status='finished'", [bookId]],
]);

// ---------- Przemyślenia ----------
// Tekst zapisuje się też sam po wyjściu z pola, więc nie zginie przy przełączeniu aplikacji.

const noteField = (chapter) => `<textarea rows="4" data-note="chapter" data-id="${chapter.id}" aria-label="Przemyślenia: ${escape(chapter.title)}"
  placeholder="Co z tego rozdziału chcesz zapamiętać?">${escape(chapter.note)}</textarea>`;

const finalNoteField = (book) => `<textarea rows="8" data-note="book" data-id="${book.id}" aria-label="Przemyślenia o książce ${escape(book.title)}"
  placeholder="O czym była? Co zmieniasz po tej książce?">${escape(book.note)}</textarea>`;

const noteButtons = (kind, id) => `<div class="line" style="margin-top:10px"><button class="btn main" data-done>Zapisz</button>
  <button class="btn lite" data-later="${kind}" data-id="${id}">Później</button></div>`;

const chapterNoteForm = (chapter) => `<section class="ask"><h2>Koniec rozdziału</h2><p>${escape(chapter.title)}</p>
  ${noteField(chapter)}${noteButtons("chapter", chapter.id)}</section>`;

const finalNoteForm = (book) => `<section class="ask"><div class="bookhead">${cover(book)}<div><h2>Książka skończona</h2><p>${escape(book.title)}</p></div></div>
  ${finalNoteField(book)}${noteButtons("book", book.id)}</section>`;

const NOTE_TABLES = { chapter: "chapter", book: "book" };
const saveNote = (kind, id, text) => query(`UPDATE ${NOTE_TABLES[kind]} SET note=? WHERE id=?`, text, Number(id));

function connectNotes() {
  const save = (field) => saveNote(field.dataset.note, field.dataset.id, field.value.trim());
  $$("[data-note]").forEach((field) => {
    autoGrow(field);
    field.onchange = guard(() => save(field));
  });
  $$("[data-done]").forEach((button) => {
    button.onclick = guard(async () => {
      const field = $("textarea", button.closest("section"));
      if (!field.value.trim()) throw Error("Napisz choć jedno zdanie albo wybierz Później.");
      await save(field);
      await redraw();
      toast("Zapisano przemyślenia.");
    });
  });
  $$("[data-later]").forEach((button) => {
    button.onclick = guard(async () => {
      const column = button.dataset.later === "book" ? "note_postponed" : "postponed";
      await query(`UPDATE ${NOTE_TABLES[button.dataset.later]} SET ${column}=1 WHERE id=?`, Number(button.dataset.id));
      await redraw();
      toast(button.dataset.later === "book" ? "Dopiszesz je w zakładce Rok." : "Dopiszesz je na liście rozdziałów.");
    });
  });
}

// ---------- Rok czytania ----------
// Przemyślenia są tu zwykłym tekstem. Dopiero ołówek zamienia je na pole do pisania.

const PENCIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4L16.5 4.5l3 3L8 19zM14 7l3 3"/></svg>';

const readableNote = (kind, { id, note, title }) => `<div class="note" data-kind="${kind}" data-id="${id}" data-title="${escape(title)}">
  <p ${note ? "" : 'class="mute"'}>${note ? escape(note) : "Bez przemyśleń"}</p>
  <button class="pencil" aria-label="Zmień przemyślenia: ${escape(title)}">${PENCIL}</button></div>`;

function connectReadableNotes() {
  $$(".note").forEach((box) => ($(".pencil", box).onclick = () => editNote(box)));
}

function editNote(box) {
  const { kind, id, title } = box.dataset;
  const text = $("p", box);
  const before = text.classList.contains("mute") ? "" : text.textContent;
  box.innerHTML = `<textarea rows="1" data-note aria-label="Przemyślenia: ${escape(title)}">${escape(before)}</textarea>
    <div class="line"><button class="btn main">Zapisz</button><button class="btn lite">Anuluj</button></div>`;
  const field = $("textarea", box);
  const [saveButton, cancelButton] = $$("button", box);

  const close = guard(async (note) => {
    await saveNote(kind, id, note);
    box.outerHTML = readableNote(kind, { id, note, title });
    connectReadableNotes();
    $$(".finished").forEach(showNoteCount);
  });
  autoGrow(field);
  field.onchange = guard(() => saveNote(kind, id, field.value.trim())); // nie zginie przy przełączeniu aplikacji
  saveButton.onclick = () => close(field.value.trim());
  cancelButton.onclick = () => close(before);
  field.focus();
  field.setSelectionRange(field.value.length, field.value.length);
}

function showNoteCount(section) {
  const notes = $$('.note[data-kind="chapter"] p', section);
  const count = $(".count", section);
  if (count) count.textContent = `(${notes.filter((note) => !note.classList.contains("mute")).length} z ${notes.length})`;
}

async function drawYear(selected) {
  const { today } = await getClock();
  const thisYear = today.slice(0, 4);
  const year = /^\d{4}$/.test(selected ?? "") && selected <= thisYear ? selected : thisYear;
  const [books, chapters, [total]] = await transaction([
    ["SELECT * FROM v_book WHERE status='finished' AND strftime('%Y', finished_on)=? ORDER BY finished_on DESC, id DESC", [year]],
    ["SELECT * FROM v_chapter WHERE status='finished' ORDER BY first_page IS NULL, first_page, position", []],
    ["SELECT coalesce(sum(r.pages), 0) pages, count(DISTINCT r.date) days FROM reading r JOIN v_book b ON b.id=r.book_id WHERE r.deleted_at IS NULL AND strftime('%Y', r.date)=?", [year]],
  ]);
  const next = year < thisYear ? `<a class="btn lite" href="#czytanie/rok-${Number(year) + 1}" aria-label="Następny rok">›</a>` : '<span style="width:44px"></span>';
  const stat = (value, label) => `<div><span class="n">${number(value, 0)}</span><span class="mute sm">${label}</span></div>`;

  $("#view").innerHTML = `<div class="dnav"><a class="btn lite" href="#czytanie/rok-${Number(year) - 1}" aria-label="Poprzedni rok">‹</a><b>Rok ${year}</b>${next}</div>
    <section class="stats">${stat(books.length, plural(books.length, "książka", "książki", "książek"))}${stat(total.pages, plural(total.pages, "strona", "strony", "stron"))}${stat(total.days, plural(total.days, "dzień", "dni", "dni") + " z książką")}</section>
    ${books.map((book) => finishedBook(book, chapters.filter((chapter) => chapter.book_id === book.id))).join("") || `<section><p class="mute">${year === thisYear ? "Pierwsza skończona książka pojawi się tutaj." : "W tym roku nie ma skończonych książek."}</p></section>`}`;
  connectReadableNotes();
  $$(".finished").forEach(showNoteCount);
  connectRemove();
}

function finishedBook(book, chapters) {
  const details = chapters.map((chapter) => `<div class="thought"><b>${escape(chapter.title)}</b>${readableNote("chapter", chapter)}</div>`).join("");
  return `<section class="finished">
    <div class="bookhead">${cover(book)}<div><h2>${escape(book.title)}</h2><p class="mute">${escape(book.author)}</p>
      <p class="mute sm">${pagesText(book.pages)}, skończona ${shortDate(book.finished_on)}</p></div></div>
    ${readableNote("book", book)}
    <details><summary>${chapters.length ? '<span>Rozdziały i przemyślenia <span class="count"></span></span>' : "Więcej"}</summary>
      ${details || '<p class="mute" style="margin-top:12px">Ta książka nie miała wpisanych rozdziałów.</p>'}
      <button class="btn bad" data-remove="${book.id}" style="margin-top:14px">Usuń książkę</button></details>
  </section>`;
}

function connectRemove() {
  $$("[data-remove]").forEach((button) => {
    button.onclick = guard(async () => {
      const id = Number(button.dataset.remove);
      await query("UPDATE book SET deleted_at='usunięte' WHERE id=?", id);
      await redraw();
      toast("Usunięto książkę.", () => query("UPDATE book SET deleted_at=NULL WHERE id=?", id));
    });
  });
}

// ---------- Do dokończenia ----------

async function drawPaused() {
  const books = await query("SELECT * FROM v_book WHERE status='paused' ORDER BY coalesce(last_date, added_on) DESC");
  $("#view").innerHTML = books.map((book) => `<section><div class="bookhead">${cover(book)}<div>
      <h2>${escape(book.title)}</h2><p class="mute">${escape(book.author)}</p>
      <p>${book.page} z ${book.pages} stron</p><div class="meter"><i style="width:${(book.page / book.pages) * 100}%"></i></div>
      <div class="line" style="margin-top:14px"><button class="btn main" data-resume="${book.id}">Czytaj dalej</button><button class="btn bad" data-remove="${book.id}">Usuń</button></div>
    </div></div></section>`).join("") || '<section><p class="mute">Nie masz odłożonych książek.</p></section>';
  $$("[data-resume]").forEach((button) => {
    button.onclick = guard(async () => {
      const current = await query("SELECT title FROM v_book WHERE status='reading'");
      await transaction([
        ["UPDATE book SET status='paused' WHERE status='reading' AND deleted_at IS NULL", []],
        ["UPDATE book SET status='reading' WHERE id=?", [Number(button.dataset.resume)]],
      ]);
      location.hash = "#czytanie";
      if (current.length) toast(`„${current[0].title}” czeka na liście Do dokończenia.`);
    });
  });
  connectRemove();
}

export default { title: "Czytanie", draw };
