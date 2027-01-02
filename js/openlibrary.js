// Wyszukiwanie książek w Open Library (openlibrary.org, darmowe, bez konta).
// To jedyne miejsce w aplikacji, które korzysta z internetu. Wynik od razu kopiujemy do własnej bazy.

const SITE = "https://openlibrary.org";
const COVERS = "https://covers.openlibrary.org/b/id";
const TIMEOUT_MS = 20_000;

async function getJson(path) {
  let response;
  try {
    response = await fetch(SITE + path, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw Error("Nie mogę połączyć się z Open Library. Sprawdź internet albo dodaj książkę ręcznie.");
  }
  if (!response.ok) throw Error("Open Library chwilowo nie działa. Spróbuj za chwilę albo dodaj książkę ręcznie.");
  return response.json();
}

export const coverUrl = (coverId, size = "M") => (coverId > 0 ? `${COVERS}/${coverId}-${size}.jpg` : null);

/** Książki pasujące do tytułu, autora albo numeru ISBN. */
export async function searchBooks(text) {
  const fields = "key,title,author_name,first_publish_year,number_of_pages_median,cover_i,edition_count";
  const result = await getJson(`/search.json?q=${encodeURIComponent(text)}&fields=${fields}&lang=pl&limit=15`);
  return (result.docs ?? []).map((book) => ({
    key: book.key,
    title: book.title ?? "Bez tytułu",
    author: (book.author_name ?? []).slice(0, 2).join(", "),
    year: book.first_publish_year ?? null,
    pages: book.number_of_pages_median ?? null,
    coverId: book.cover_i ?? null,
  }));
}

/** Wydania jednej książki, polskie i z liczbą stron na początku. */
export async function findEditions(workKey) {
  const result = await getJson(`${workKey}/editions.json?limit=100`);
  const editions = (result.entries ?? []).map((edition) => ({
    key: edition.key,
    title: edition.title ?? "",
    publisher: (edition.publishers ?? [])[0] ?? "",
    year: edition.publish_date ?? "",
    isPolish: (edition.languages ?? []).some((language) => language.key === "/languages/pol"),
    pages: Number.isInteger(edition.number_of_pages) && edition.number_of_pages > 0 ? edition.number_of_pages : null,
    coverId: (edition.covers ?? []).find((id) => id > 0) ?? null,
    chapters: readContents(edition.table_of_contents),
  }));
  const score = (edition) => (edition.isPolish ? 2 : 0) + (edition.pages ? 1 : 0);
  return editions.sort((a, b) => score(b) - score(a));
}

/** Spis treści bywa listą tekstów albo obiektów, a strona bywa pusta lub rzymska. */
function readContents(contents) {
  if (!Array.isArray(contents)) return [];
  return contents.map((item) => {
    const title = typeof item === "string" ? item : [item.label, item.title].filter(Boolean).join(" ");
    const page = /^\d+$/.test(String(item.pagenum ?? "").trim()) ? Number(item.pagenum) : null;
    return { title: title.trim(), first_page: page || null };
  }).filter((chapter) => chapter.title);
}

/** Okładka jako tekst do zapisania w bazie, żeby była widoczna bez internetu. */
export async function downloadCover(coverId) {
  const url = coverUrl(coverId);
  if (!url) return null;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const blob = await response.blob();
    if (!response.ok || !blob.type.startsWith("image/")) return url;
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  } catch {
    return url; // obrazek pokaże się wtedy tylko przy włączonym internecie
  }
}
