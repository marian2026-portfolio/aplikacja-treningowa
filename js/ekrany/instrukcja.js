// Instrukcja: teksty z tabeli instruction. Najprostszy ekran, dobry wzór dla nowego.
import { query } from "../baza.js";
import { escape } from "../format.js";
import { app } from "../ui.js";

async function draw() {
  const rows = await query("SELECT section, title, body FROM instruction ORDER BY id");
  const sections = [...new Set(rows.map((row) => row.section))];
  app.innerHTML = sections.map((section) => `<section>
    <h2>${escape(section)}</h2>
    <dl>${rows.filter((row) => row.section === section)
      .map((row) => `<dt>${escape(row.title)}</dt><dd>${escape(row.body)}</dd>`).join("")}</dl>
  </section>`).join("");
}

export default { title: "Instrukcja", draw };
