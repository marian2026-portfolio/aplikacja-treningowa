// Dodawanie książki (z Open Library albo ręcznie) i edycja rozdziałów.
import { getClock, queryOne, transaction } from "../baza.js";
import { escape, inputValue } from "../format.js";
import { coverUrl, downloadCover, findEditions, searchBooks } from "../openlibrary.js";
import { $, $$, app, guard, readNumber, showError, toast } from "../ui.js";

const back = '<a class="btn lite" href="#czytanie">‹ Wróć</a>';

const thumbnail = (coverId) => (coverId
  ? `<img class="cover small" src="${coverUrl(coverId, "S")}" alt="" loading="lazy">`
  : '<div class="cover small none"></div>');

/** Liczba całkowita z pola albo błąd po polsku. */
function readWhole(input, min, max, message) {
  const value = readNumber(input);
  if (!Number.isInteger(value) || value < min || value > max) {
    input.classList.add("err");
    throw Error(message);
  }
  return value;
}

// ---------- Szukanie ----------

export async function drawAddBook() {
  const current = await queryOne("SELECT title FROM v_book WHERE status='reading'");
  app.innerHTML = `<div style="margin-bottom:14px">${back}</div><section>
      <h2>Dodaj książkę</h2>
      ${current ? `<p class="mute">„${escape(current.title)}” trafi na listę Do dokończenia.</p>` : ""}
      <form id="search" class="line"><input type="search" name="text" placeholder="Tytuł, autor albo ISBN" aria-label="Szukaj książki" style="flex:1 1 200px" required>
        <button class="btn main">Szukaj</button></form>
      <button class="btn" id="manual" style="margin-top:12px">Dodaj ręcznie</button>
    </section><div id="results" aria-live="polite"></div>`;

  $("#manual").onclick = () => showForm({});
  $("#search").onsubmit = async (event) => {
    event.preventDefault();
    const text = event.target.elements.text.value.trim();
    if (!text) return;
    document.activeElement.blur();
    await showList("Szukam…", () => searchBooks(text), "Nic nie znalazłem. Spróbuj samego tytułu, oryginalnego tytułu albo dodaj ręcznie.",
      (book) => [book.title, [book.author, book.year, book.pages && `ok. ${book.pages} s.`]], showEditions);
  };
}

function showEditions(book) {
  return showList("Szukam wydań…", async () => {
    const editions = await findEditions(book.key);
    return editions.map((edition) => ({ ...edition, title: edition.title || book.title, author: book.author, coverId: edition.coverId ?? book.coverId }));
  }, "Katalog nie ma wydań tej książki. Dodaj ją ręcznie.",
  (edition) => [edition.title, [edition.isPolish && "po polsku", edition.publisher, edition.year, edition.pages ? `${edition.pages} s.` : "brak liczby stron", edition.chapters.length && "ma spis treści"]],
  showForm, "Wybierz swoje wydanie");
}

/** Wspólna lista wyników: pobiera, pokazuje i po kliknięciu idzie dalej. */
async function showList(waiting, load, empty, describe, onPick, heading = "Wyniki") {
  const box = $("#results");
  box.innerHTML = `<section><p class="mute">${waiting}</p></section>`;
  let items;
  try {
    items = await load();
  } catch (error) {
    box.innerHTML = "";
    return showError(error);
  }
  if (!box.isConnected) return; // w międzyczasie otwarto inny ekran
  if (!items.length) {
    box.innerHTML = `<section><p>${empty}</p></section>`;
    return;
  }
  box.innerHTML = `<section><h2>${heading}</h2>${items.map((item, i) => {
    const [title, details] = describe(item);
    return `<button class="result" data-pick="${i}">${thumbnail(item.coverId)}<span><b>${escape(title)}</b><span class="mute sm">${details.filter(Boolean).map(escape).join(", ")}</span></span></button>`;
  }).join("")}</section>`;
  $$("[data-pick]", box).forEach((button) => (button.onclick = () => onPick(items[Number(button.dataset.pick)])));
  box.scrollIntoView({ behavior: "smooth", block: "start" });
}

// ---------- Formularz książki ----------

function showForm(book) {
  const box = $("#results");
  const found = book.chapters?.length ?? 0;
  box.innerHTML = `<section><h2>Sprawdź dane</h2><form id="book" class="stack">
      <label>Tytuł<input name="title" value="${escape(book.title)}" required></label>
      <label>Autor<input name="author" value="${escape(book.author)}"></label>
      <label>Liczba stron w Twoim wydaniu<input name="pages" inputmode="numeric" value="${inputValue(book.pages)}" required></label>
      <label>Ostatnia przeczytana strona, jeśli już zacząłeś<input name="start" inputmode="numeric" placeholder="0"></label>
      <p class="mute sm">${found ? `Spis treści: ${found} pozycji, sprawdzisz go w następnym kroku.` : "W następnym kroku dodasz rozdziały."}</p>
      <button class="btn main wide" id="save-book">Zapisz i przejdź do rozdziałów</button></form></section>`;
  box.scrollIntoView({ behavior: "smooth", block: "start" });

  $("#book").onsubmit = guard(async (event) => {
    event.preventDefault();
    const inputs = event.target.elements;
    const title = inputs.title.value.trim();
    if (!title) throw Error("Wpisz tytuł.");
    const pages = readWhole(inputs.pages, 1, 10000, "Wpisz liczbę stron, np. 320.");
    const start = inputs.start.value.trim() ? readWhole(inputs.start, 0, pages - 1, `Wpisz stronę od 0 do ${pages - 1}.`) : 0;
    const button = $("#save-book");
    button.disabled = true;
    button.textContent = "Zapisuję…";
    try {
      const cover = book.coverId ? await downloadCover(book.coverId) : null;
      const { today } = await getClock();
      const newBook = "(SELECT max(id) FROM book)";
      await transaction([
        ["UPDATE book SET status='paused' WHERE status='reading' AND deleted_at IS NULL", []],
        ["INSERT INTO book(title, author, pages, start_page, cover, source, added_on) VALUES(?,?,?,?,?,?,?)",
          [title, inputs.author.value.trim(), pages, start, cover, book.key ?? null, today]],
        ...(book.chapters ?? []).map((chapter, i) => [`INSERT INTO chapter(book_id, title, first_page, position) VALUES(${newBook},?,?,?)`,
          [chapter.title, chapter.first_page <= pages ? chapter.first_page : null, i]]),
      ]);
      const { id } = await queryOne("SELECT id FROM v_book WHERE status='reading'");
      location.hash = `#czytanie/rozdzialy-${id}`;
    } finally {
      button.disabled = false;
      button.textContent = "Zapisz i przejdź do rozdziałów";
    }
  });
}

// ---------- Rozdziały ----------

export async function drawChapters(bookId) {
  const [[book], chapters] = await transaction([
    ["SELECT * FROM v_book WHERE id=?", [bookId]],
    ["SELECT * FROM v_chapter WHERE book_id=? ORDER BY first_page IS NULL, first_page, position", [bookId]],
  ]);
  if (!book) throw Error("Nie ma takiej książki.");

  const row = (chapter = {}) => `<div class="chrow" data-id="${chapter.id ?? ""}">
    <input name="title" value="${escape(chapter.title)}" aria-label="Nazwa rozdziału">
    <input name="page" inputmode="numeric" data-max="${book.pages}" value="${inputValue(chapter.first_page)}" placeholder="strona" aria-label="Strona początkowa">
    <button type="button" class="btn bad" aria-label="Usuń rozdział">×</button></div>`;
  const list = chapters.length ? chapters.map(row).join("") : [1, 2, 3].map((n) => row({ title: `Rozdział ${n}` })).join("");

  app.innerHTML = `<div style="margin-bottom:14px">${back}</div><section>
    <h2>Rozdziały</h2><p class="mute">${escape(book.title)}, ${book.pages} s. Przepisz ze spisu treści strony, na których zaczynają się rozdziały. Nazwy mogą zostać domyślne. Resztę możesz uzupełnić później.</p>
    <form id="chapters"><div id="rows">${list}</div>
      <button type="button" class="btn" id="more-rows">Dodaj rozdział</button>
      <button class="btn main wide" style="margin-top:18px">Zapisz rozdziały</button></form></section>`;

  const rows = $("#rows");
  rows.onclick = (event) => event.target.closest("button")?.closest(".chrow").remove();
  $("#more-rows").onclick = () => {
    rows.insertAdjacentHTML("beforeend", row({ title: `Rozdział ${rows.children.length + 1}` }));
    $('[name="page"]', rows.lastElementChild).focus();
  };
  $("#chapters").onsubmit = guard(async (event) => {
    event.preventDefault();
    await saveChapters(book, chapters, $$(".chrow", rows));
    location.hash = "#czytanie";
    toast("Zapisano rozdziały.");
  });
}

async function saveChapters(book, before, rows) {
  const chapters = rows.map((row) => {
    const page = $('[name="page"]', row);
    return {
      id: Number(row.dataset.id) || null,
      title: $('[name="title"]', row).value.trim(),
      first_page: page.value.trim() ? readWhole(page, 1, book.pages, `Strona rozdziału musi być od 1 do ${book.pages}.`) : null,
    };
  }).filter((chapter) => chapter.id || chapter.first_page); // puste nowe wiersze pomijamy

  const pages = chapters.map((chapter) => chapter.first_page).filter(Boolean);
  const repeated = pages.find((page, i) => pages.indexOf(page) !== i);
  if (repeated) throw Error(`Dwa rozdziały zaczynają się na stronie ${repeated}.`);

  const kept = new Set(chapters.map((chapter) => chapter.id));
  const removed = before.filter((chapter) => !kept.has(chapter.id));
  const withNote = removed.find((chapter) => chapter.note);
  if (withNote) throw Error(`„${withNote.title}” ma przemyślenia. Usuń najpierw ich tekst, jeśli na pewno chcesz usunąć rozdział.`);

  await transaction([
    ...removed.map((chapter) => ["UPDATE chapter SET deleted_at='usunięte' WHERE id=?", [chapter.id]]),
    ...chapters.map((chapter, i) => {
      const title = chapter.title || `Rozdział ${i + 1}`;
      return chapter.id
        ? ["UPDATE chapter SET title=?, first_page=?, position=? WHERE id=?", [title, chapter.first_page, i, chapter.id]]
        : ["INSERT INTO chapter(book_id, title, first_page, position) VALUES(?,?,?,?)", [book.id, title, chapter.first_page, i]];
    }),
  ]);
}
