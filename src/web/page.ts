/** The one page of the web screen. Plain HTML, CSS and script; every value from a file is written as text, never as markup. */
export const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Reader</title>
<style>
:root { --bg:#fbfaf7; --ink:#1d1c1a; --soft:#6b6861; --line:#dedad2; --card:#fff; --accent:#1f5f8b; --warn:#8a5a00; --warnbg:#fff6df; --bad:#9b2c2c; }
@media (prefers-color-scheme: dark) { :root { --bg:#161614; --ink:#ecebe7; --soft:#a09d95; --line:#33312d; --card:#1f1e1b; --accent:#7db8e0; --warn:#e3b55a; --warnbg:#2c2513; --bad:#ef8a8a; } }
* { box-sizing:border-box } body { margin:0; background:var(--bg); color:var(--ink); font:15px/1.5 system-ui, sans-serif }
main { max-width:1100px; margin:0 auto; padding:24px 16px 64px }
h1 { font-size:22px; margin:0 0 2px } h2 { font-size:16px; margin:28px 0 8px } p { margin:6px 0 } .soft { color:var(--soft) }
.card { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:14px 16px; margin-top:12px }
.row { display:flex; gap:12px; flex-wrap:wrap; align-items:end } label { display:block; font-size:13px; color:var(--soft) }
select, button, textarea { font:inherit; color:inherit; background:var(--card); border:1px solid var(--line); border-radius:8px; padding:8px 10px }
button { cursor:pointer } button.main { background:var(--accent); color:var(--bg); border-color:var(--accent) }
:focus-visible { outline:2px solid var(--accent); outline-offset:2px }
#drop { border:2px dashed var(--line); border-radius:10px; padding:28px 16px; text-align:center; margin-top:12px } #drop.over { border-color:var(--accent) }
.note { background:var(--warnbg); color:var(--warn); border-radius:8px; padding:8px 12px; margin-top:12px }
.wrap { overflow-x:auto } table { border-collapse:collapse; width:100%; font-size:13.5px } th, td { text-align:left; padding:6px 10px; border-bottom:1px solid var(--line); white-space:nowrap; vertical-align:top }
th { color:var(--soft); font-weight:600 } td small { display:block; color:var(--soft) } td.none { color:var(--soft); font-style:italic } td.kept { color:var(--warn) }
ul { margin:6px 0; padding-left:20px } li { margin:3px 0 } .ok { color:var(--accent) } .bad { color:var(--bad) } textarea { width:100%; min-height:150px; font:13px/1.4 ui-monospace, monospace }
details summary { cursor:pointer; color:var(--accent) }
td button.v { all:unset; cursor:pointer; display:block; width:100%; border-radius:4px } td button.v:hover { text-decoration:underline } td button.v:focus-visible { outline:2px solid var(--accent); outline-offset:2px }
dialog { background:var(--card); color:var(--ink); border:1px solid var(--line); border-radius:12px; padding:0; width:min(680px, calc(100vw - 24px)); max-height:calc(100vh - 24px) } dialog::backdrop { background:rgba(0,0,0,.45) }
.dhead { display:flex; justify-content:space-between; gap:12px; align-items:start; padding:14px 16px; border-bottom:1px solid var(--line) } .dbody { padding:12px 16px 16px; overflow:auto }
dl { display:grid; grid-template-columns:max-content 1fr; gap:4px 14px; margin:0 0 10px } dt { color:var(--soft) } dd { margin:0; overflow-wrap:anywhere }
pre { background:var(--bg); border:1px solid var(--line); border-radius:8px; padding:10px; overflow:auto; max-height:260px; font:12.5px/1.45 ui-monospace, monospace; white-space:pre; margin:6px 0 }
mark { background:#ffd54a; color:#1d1c1a; border-radius:2px; padding:0 1px }
</style></head><body><main>
<h1>Reader</h1>
<p class="soft">Messy files into typed rows. Each value keeps its unit, its basis, the words as printed, and the page and file it came from. A value the file does not state is stored as not stated, never guessed.</p>
<div id="standin" class="note" hidden>No key is set, so the stand-in model is reading. It only knows the example files in <code>examples/files</code>, with the schema <code>price_list</code>. To read your own files, put your key in <code>.env</code> and start again.</div>
<div class="card">
  <div class="row">
    <div><label for="schema">Rows you want (schema)</label><select id="schema"></select></div>
    <div><label for="source">Kind of source (optional)</label><select id="source"></select></div>
    <div><button id="pick" class="main" type="button">Choose files</button><input id="files" type="file" multiple hidden accept=".pdf,.xlsx,.xlsm,.csv,.tsv,.txt,.md,.json"></div>
  </div>
  <p id="about" class="soft"></p>
  <div id="drop" tabindex="0" role="button" aria-label="Drop files here, or press Enter to choose files">Drop PDFs and spreadsheets here</div>
  <details><summary>Use your own schema</summary>
    <p class="soft">Paste a schema as JSON (see the files in <code>schemas/</code> for the shape), then save it.</p>
    <textarea id="own" spellcheck="false" aria-label="Your schema, as JSON"></textarea>
    <p><button id="save" type="button">Save schema</button> <span id="saved" role="status"></span></p>
  </details>
</div>
<div id="log" aria-live="polite"></div>
<h2 id="count">Rows</h2>
<p><button id="csv" type="button">Download CSV</button> <button id="json" type="button">Download JSON</button> <span class="soft">Click a value to see the words as printed and the page they are on.</span></p>
<div class="card wrap"><table id="rows"><caption class="soft" style="text-align:left;padding:0 0 6px">The rows now showing for this schema</caption><thead></thead><tbody></tbody></table></div>
<h2>Where readings disagree</h2>
<div class="card"><ul id="conflicts"></ul></div>
<dialog id="src" aria-labelledby="srctitle"><div class="dhead"><h2 id="srctitle" style="margin:0"></h2><button id="srcclose" type="button">Close</button></div><div class="dbody" id="srcbody"></div></dialog>
</main><script>
const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = String(text); if (cls) e.className = cls; return e; };
let schemas = [];
const current = () => schemas.find((s) => s.name === $("schema").value);
const api = async (path, opts) => { const r = await fetch(path, opts); const j = await r.json(); if (!r.ok) throw new Error(j.error || "It did not work."); return j; };

async function load(keep) {
  const got = await api("/api/schemas");
  schemas = got.schemas; $("standin").hidden = !got.standIn;
  $("schema").replaceChildren(...schemas.map((s) => { const o = el("option", s.name); o.value = s.name; return o; }));
  if (keep && schemas.some((s) => s.name === keep)) $("schema").value = keep;
  else if (got.standIn && schemas.some((s) => s.name === "price_list")) $("schema").value = "price_list";
  await show();
}
async function show() {
  const s = current(); if (!s) return;
  $("about").textContent = "One row is " + s.row + ". Key: " + s.key.join(" + ") + ". Fields: " + s.fields.map((f) => f.name + (f.unit ? " (" + f.unit + ")" : "")).join(", ") + ".";
  const none = el("option", "not given"); none.value = "";
  $("source").replaceChildren(none, ...(s.sources || []).map((k) => { const o = el("option", k); o.value = k; return o; }));
  const got = await api("/api/rows?schema=" + encodeURIComponent(s.name));
  $("count").textContent = "Rows (" + got.rows.length + ")";
  const head = el("tr"); for (const f of s.fields) { const th = el("th", f.name); th.scope = "col"; head.append(th); } const from = el("th", "from"); from.scope = "col"; head.append(from);
  $("rows").tHead.replaceChildren(head);
  $("rows").tBodies[0].replaceChildren(...got.rows.map((r) => {
    const tr = el("tr");
    for (const f of s.fields) {
      const v = r[f.name], raw = r[f.name + "__raw"], unit = r[f.name + "__unit"], basis = r[f.name + "__basis"];
      const td = el("td", null, v == null ? (raw && raw !== "Not stated" ? "kept" : "none") : "");
      const b = el("button", v == null ? (raw && raw !== "Not stated" ? raw : "not stated") : String(v) + (unit ? " " + unit : ""), "v"); b.type = "button";
      b.setAttribute("aria-label", f.name + " of " + (r[s.key[0]] ?? "this row") + ": " + b.textContent + ". Show where it came from.");
      b.addEventListener("click", () => source(s, r, f.name));
      td.append(b);
      if (v == null && raw && raw !== "Not stated") td.append(el("small", "printed; no typed value"));
      if (basis) td.append(el("small", basis));
      tr.append(td);
    }
    tr.append(el("td", (r._file || "") + (r._page ? " p." + r._page : "")));
    return tr;
  }));
  const said = (x) => String(x.value) + (x.unit ? " " + x.unit : "") + ' ("' + x.raw + '", ' + (x.source ? x.source + ", " : "") + x.file + (x.page ? " p." + x.page : "") + ")";
  $("conflicts").replaceChildren(...(got.conflicts.length ? got.conflicts.map((c) => el("li", c.rowKey + ", " + c.field + ": " + said(c.shown) + " shows, against " + said(c.other) + ". " + c.why + ".")) : [el("li", "None on record.", "soft")]));
}
async function source(s, r, field) {
  const body = $("srcbody"); $("srctitle").textContent = field + " of " + (r[s.key[0]] ?? "this row"); body.replaceChildren(el("p", "Looking ...", "soft")); $("src").showModal();
  try {
    const g = await api("/api/source?schema=" + encodeURIComponent(s.name) + "&reading=" + encodeURIComponent(r._reading_id) + "&field=" + encodeURIComponent(field));
    const dl = el("dl"); const pair = (k, v) => { dl.append(el("dt", k), el("dd", v)); };
    pair("Stored value", g.value == null ? "none" : String(g.value) + (g.unit ? " " + g.unit : ""));
    if (g.basis) pair("Basis", g.basis);
    pair("Words as printed", g.raw === "Not stated" ? "Not stated in any file read" : g.raw);
    if (g.file) pair("File", g.file); if (g.page) pair("Page", String(g.page));
    body.replaceChildren(dl);
    if (g.pageText) {
      body.append(el("p", "Page " + g.page + " of " + g.file + ", as it was read:", "soft"));
      const pre = el("pre"); pre.tabIndex = 0; const at = g.raw && g.raw !== "Not stated" ? g.pageText.indexOf(g.raw) : -1;
      if (at < 0) { pre.textContent = g.pageText; if (g.raw !== "Not stated") body.append(el("p", "These exact words are not on the page as one run of text; the value was read from this page.", "soft")); }
      else { const m = el("mark", g.raw); pre.append(g.pageText.slice(0, at), m, g.pageText.slice(at + g.raw.length)); setTimeout(() => m.scrollIntoView({ block: "center" }), 0); }
      body.append(pre);
    }
    if (g.readings.length > 1) {
      body.append(el("p", "Every reading of this row, newest first:", "soft")); const ul = el("ul");
      for (const x of g.readings) ul.append(el("li", (x.value == null ? (x.raw === "Not stated" ? "not stated" : "none, printed \\"" + x.raw + "\\"") : String(x.value) + (x.unit ? " " + x.unit : "") + ", printed \\"" + x.raw + "\\"") + " (" + x.file + (x.page ? " p." + x.page : "") + (x.source ? ", " + x.source : "") + ", " + x.day + (x.twice ? ", second printing in that file" : "") + ")"));
      body.append(ul);
    }
  } catch (e) { body.replaceChildren(el("p", e.message, "bad")); }
}
$("srcclose").addEventListener("click", () => $("src").close());
$("src").addEventListener("click", (e) => { if (e.target === $("src")) $("src").close(); });
async function send(files) {
  const s = current(); if (!s) return;
  for (const f of files) {
    const card = el("div", null, "card"); card.append(el("p", "Reading " + f.name + " ...")); $("log").prepend(card);
    try {
      const r = await api("/api/read?schema=" + encodeURIComponent(s.name) + "&name=" + encodeURIComponent(f.name) + "&source=" + encodeURIComponent($("source").value), { method: "POST", headers: { "X-Reader": "1", "Content-Type": "application/octet-stream" }, body: f });
      card.replaceChildren(el("p", r.message, r.status === "saved" ? "ok" : "bad"));
      if (r.flags.length) { const d = el("details"); d.append(el("summary", r.flags.length + " flag" + (r.flags.length === 1 ? "" : "s"))); const ul = el("ul"); for (const x of r.flags) ul.append(el("li", x)); d.append(ul); card.append(d); }
    } catch (e) { card.replaceChildren(el("p", f.name + ": " + e.message, "bad")); }
    await show();
  }
}
$("schema").addEventListener("change", show);
$("pick").addEventListener("click", () => $("files").click());
$("files").addEventListener("change", (e) => { send([...e.target.files]); e.target.value = ""; });
const drop = $("drop");
drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("files").click(); } });
drop.addEventListener("click", () => $("files").click());
for (const t of ["dragenter", "dragover"]) drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); });
for (const t of ["dragleave", "drop"]) drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); });
drop.addEventListener("drop", (e) => send([...e.dataTransfer.files]));
$("save").addEventListener("click", async () => {
  try { const r = await api("/api/schema", { method: "POST", headers: { "X-Reader": "1", "Content-Type": "application/json" }, body: $("own").value }); $("saved").textContent = "Saved " + r.saved + "."; await load(r.saved); }
  catch (e) { $("saved").textContent = e.message; }
});
for (const f of ["csv", "json"]) $(f).addEventListener("click", () => { const s = current(); if (s) location.href = "/api/export?schema=" + encodeURIComponent(s.name) + "&format=" + f; });
load().catch((e) => { $("log").append(el("p", e.message, "bad")); });
</script></body></html>`;
