// Dzięki temu plikowi aplikacja otwiera się bez internetu.
// Przy zmianie wersji pobiera komplet nowych plików. Wyników nie dotyka, są w osobnej bazie.
const VERSION = "hybrid-516a73663fc6";
const FILES = [
  "./",
  "baza.json",
  "icon-180.png",
  "icon-192.png",
  "icon-512.png",
  "icon.svg",
  "index.html",
  "js/baza.js",
  "js/ekrany/czytanie-dodawanie.js",
  "js/ekrany/czytanie-statystyki.js",
  "js/ekrany/czytanie.js",
  "js/ekrany/delegacje.js",
  "js/ekrany/historia.js",
  "js/ekrany/home-wykresy.js",
  "js/ekrany/home.js",
  "js/ekrany/instrukcja.js",
  "js/ekrany/plan.js",
  "js/ekrany/sen-propozycja.js",
  "js/ekrany/sen.js",
  "js/ekrany/testy.js",
  "js/ekrany/trening.js",
  "js/ekrany/ustawienia.js",
  "js/format.js",
  "js/kolko.js",
  "js/main.js",
  "js/nawigacja.js",
  "js/openlibrary.js",
  "js/przerwa.js",
  "js/ui.js",
  "js/wykres.js",
  "lib/LICENSE-sql.js.txt",
  "lib/sql-wasm.js",
  "lib/sql-wasm.wasm",
  "manifest.webmanifest",
  "start.js",
  "style.css"
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(FILES.map((file) => new Request(file, { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith("hybrid-") && name !== VERSION) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  // Cudze strony, np. Open Library, idą prosto do internetu.
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    return (await cache.match(event.request, { ignoreSearch: true })) ?? fetch(event.request);
  })());
});
