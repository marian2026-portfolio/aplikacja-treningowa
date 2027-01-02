// Wersja na telefon: SQLite działa w przeglądarce, a plik bazy leży w pamięci telefonu (IndexedDB).
// Funkcje mają te same nazwy co w web/js/baza.js, dlatego ekrany nie wiedzą, gdzie działają.

const STORE = "pliki";
const CURRENT = "trening.db";
const PREVIOUS = "trening-poprzednia.db";
const BEFORE_UPDATE = "przed-aktualizacja.db";

// ---------- Pamięć telefonu ----------

function openStore() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("hybrid-explosive", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readFile(name) {
  const store = await openStore();
  return new Promise((resolve, reject) => {
    const request = store.transaction(STORE).objectStore(STORE).get(name);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.transaction.oncomplete = () => store.close();
  });
}

async function writeFiles(files) {
  const store = await openStore();
  return new Promise((resolve, reject) => {
    const change = store.transaction(STORE, "readwrite");
    for (const [name, bytes] of Object.entries(files)) change.objectStore(STORE).put(bytes, name);
    change.oncomplete = () => {
      store.close();
      resolve();
    };
    change.onerror = change.onabort = () => reject(Error("Telefon nie zapisał danych. Sprawdź wolne miejsce i spróbuj ponownie."));
  });
}

// ---------- Otwieranie i aktualizacja, tak samo jak update_db() w app.py ----------

let SQL;
let database;

function run(db, sql, params = []) {
  const statement = db.prepare(sql);
  try {
    statement.bind(params);
    const rows = [];
    while (statement.step()) rows.push(statement.getAsObject());
    return rows;
  } finally {
    statement.free();
  }
}

function updateDatabase(db, { migrations, views }) {
  let version = run(db, "PRAGMA user_version")[0].user_version;
  if (version === 0 && run(db, "SELECT 1 FROM sqlite_master WHERE name='set_log'").length) version = 2;
  const newest = Math.max(...migrations.map((migration) => migration.number));
  if (version > newest) throw Error("Ta baza pochodzi z nowszej wersji aplikacji. Najpierw zaktualizuj aplikację.");

  const drops = run(db, "SELECT type, name FROM sqlite_master WHERE type IN ('trigger', 'view') ORDER BY type")
    .map(({ type, name }) => `DROP ${type} "${name}";`);
  const waiting = migrations.filter((migration) => migration.number > version).map((migration) => migration.sql);
  db.exec(["BEGIN;", ...drops, ...waiting, `PRAGMA user_version=${newest};`, views, "COMMIT;"].join("\n"));
  run(db, "SELECT * FROM v_test_status LIMIT 1");
  db.exec("PRAGMA foreign_keys=ON");
}

let definition;

async function start() {
  SQL = await initSqlJs({ locateFile: (file) => "lib/" + file });
  definition = await (await fetch("baza.json")).json();
  const saved = await readFile(CURRENT);
  database = new SQL.Database(saved);
  const newest = Math.max(...definition.migrations.map((migration) => migration.number));
  if (saved && run(database, "PRAGMA user_version")[0].user_version < newest) await writeFiles({ [BEFORE_UPDATE]: saved });
  updateDatabase(database, definition);
  await save();
  navigator.storage?.persist?.(); // prosi system, żeby nie usuwał danych
}

/** Bajty całej bazy. export() zeruje ustawienia połączenia, więc klucze obce włączamy ponownie. */
function toBytes() {
  const bytes = database.export();
  database.exec("PRAGMA foreign_keys=ON");
  return bytes;
}

const save = () => writeFiles({ [CURRENT]: toBytes() });

const ready = start();
ready.catch(() => {}); // błąd pokaże pierwszy ekran

// ---------- To, z czego korzystają ekrany ----------

/** Wykonuje listę [sql, parametry] jako całość i zwraca listę wyników. */
export async function transaction(statements) {
  await ready;
  const changesBefore = run(database, "SELECT total_changes() n")[0].n;
  database.exec("BEGIN");
  let results;
  try {
    results = statements.map(([sql, params]) => run(database, sql, params));
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
  if (run(database, "SELECT total_changes() n")[0].n !== changesBefore) await save();
  return results;
}

export async function query(sql, ...params) {
  return (await transaction([[sql, params]]))[0];
}

export async function queryOne(sql, ...params) {
  return (await query(sql, ...params))[0];
}

export const getClock = () => queryOne("SELECT * FROM v_clock");

let pending = Promise.resolve();
export function enqueue(task) {
  pending = pending.then(task);
  return pending;
}
export const pendingWrites = () => pending;

// ---------- Przenoszenie bazy (ekran Ustawienia) ----------

export const phoneData = {
  async exportFile() {
    await ready;
    return new File([toBytes()], "trening.db", { type: "application/octet-stream" });
  },

  /** Zastępuje bazę plikiem. Poprzednia zostaje, żeby dało się cofnąć. */
  async importFile(file) {
    await ready;
    const bytes = new Uint8Array(await file.arrayBuffer());
    let candidate;
    try {
      candidate = new SQL.Database(bytes);
      if (!run(candidate, "SELECT 1 FROM sqlite_master WHERE name='set_log'").length) throw Error();
    } catch {
      candidate?.close();
      throw Error("To nie jest baza tej aplikacji. Wybierz plik trening.db.");
    }
    try {
      updateDatabase(candidate, definition);
      const imported = candidate.export();
      await writeFiles({ [PREVIOUS]: toBytes(), [CURRENT]: imported });
    } catch (error) {
      candidate.close();
      throw error;
    }
    database.close();
    database = candidate;
    database.exec("PRAGMA foreign_keys=ON");
  },

  async undoImport() {
    const bytes = await readFile(PREVIOUS);
    await writeFiles({ [CURRENT]: bytes });
    database.close();
    database = new SQL.Database(bytes);
    database.exec("PRAGMA foreign_keys=ON");
  },
};
