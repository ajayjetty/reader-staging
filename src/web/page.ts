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
#mapfields .f { display:flex; gap:8px; flex-wrap:wrap; align-items:end; padding:6px 0; border-bottom:1px solid var(--line) } #mapfields .f > b { min-width:130px } #mapfields input[type=text] { font:inherit; color:inherit; background:var(--card); border:1px solid var(--line); border-radius:8px; padding:6px 8px; width:120px }
#mappreview td.head { background:var(--warnbg) }
.note { background:var(--warnbg); color:var(--warn); border-radius:8px; padding:8px 12px; margin-top:12px }
.wrap { overflow-x:auto } table { border-collapse:collapse; width:100%; font-size:13.5px } th, td { text-align:left; padding:6px 10px; border-bottom:1px solid var(--line); white-space:nowrap; vertical-align:top }
th { color:var(--soft); font-weight:600 } td small { display:block; color:var(--soft) } td.none { color:var(--soft); font-style:italic } td.kept { color:var(--warn) }
ul { margin:6px 0; padding-left:20px } li { margin:3px 0 } .ok { color:var(--accent) } .bad { color:var(--bad) } textarea { width:100%; min-height:150px; font:13px/1.4 ui-monospace, monospace }
details summary { cursor:pointer; color:var(--accent) }
.tag { display:inline-block; font-size:11px; border:1px solid var(--line); border-radius:999px; padding:0 6px; margin-left:4px; color:var(--accent) } .fix { border-top:1px solid var(--line); margin-top:12px; padding-top:10px } .fix input[type=text] { font:inherit; color:inherit; background:var(--card); border:1px solid var(--line); border-radius:8px; padding:6px 8px; margin:2px 6px 6px 0 }
td button.v { all:unset; cursor:pointer; display:block; width:100%; border-radius:4px } td button.v:hover { text-decoration:underline } td button.v:focus-visible { outline:2px solid var(--accent); outline-offset:2px }
dialog { background:var(--card); color:var(--ink); border:1px solid var(--line); border-radius:12px; padding:0; width:min(680px, calc(100vw - 24px)); max-height:calc(100vh - 24px) } dialog::backdrop { background:rgba(0,0,0,.45) }
.dhead { display:flex; justify-content:space-between; gap:12px; align-items:start; padding:14px 16px; border-bottom:1px solid var(--line) } .dbody { padding:12px 16px 16px; overflow:auto }
dl { display:grid; grid-template-columns:max-content 1fr; gap:4px 14px; margin:0 0 10px } dt { color:var(--soft) } dd { margin:0; overflow-wrap:anywhere }
pre { background:var(--bg); border:1px solid var(--line); border-radius:8px; padding:10px; overflow:auto; max-height:260px; font:12.5px/1.45 ui-monospace, monospace; white-space:pre; margin:6px 0 }
mark { background:#ffd54a; color:#1d1c1a; border-radius:2px; padding:0 1px }
.pic { position:relative; margin:6px 0; border:1px solid var(--line); border-radius:8px; overflow:hidden; background:#fff } .pic img { display:block; width:100%; height:auto } .pic .hit { position:absolute; background:rgba(255,213,74,.5); outline:1.5px solid #b8860b; border-radius:2px }
svg.pg { width:100%; height:auto; background:#fff; border:1px solid var(--line); border-radius:8px; margin:6px 0 } svg.pg text { fill:#1d1c1a; font-family:Helvetica, Arial, sans-serif } svg.pg rect.hit { fill:#ffd54a; fill-opacity:.55; stroke:#b8860b; stroke-width:.8 }
</style></head><body><main>
<h1>Reader</h1>
<p class="soft">Messy files into typed rows. Each value keeps its unit, its basis, the words as printed, and the page and file it came from. A value the file does not state is stored as not stated, never guessed.</p>
<div id="standin" class="note" hidden>No key is set, so the stand-in model is reading. It only knows the example files in <code>examples/files</code>, with the schema <code>price_list</code>. To read your own sheets and CSVs with no key, tick the column map box below. To read PDFs, put your key in <code>.env</code> and start again.</div>
<div class="card">
  <div class="row">
    <div><label for="schema">Rows you want (schema)</label><select id="schema"></select></div>
    <div><label for="source">Kind of source (optional)</label><select id="source"></select></div>
    <div><button id="pick" class="main" type="button">Choose files</button><input id="files" type="file" multiple hidden accept=".pdf,.xlsx,.xlsm,.docx,.csv,.tsv,.txt,.md,.json"></div>
  </div>
  <p><label style="display:inline;color:inherit"><input type="checkbox" id="bymap"> Read sheets and CSVs by a column map (no model, no key)</label></p>
  <p id="about" class="soft"></p>
  <div id="drop" tabindex="0" role="button" aria-label="Drop files here, or press Enter to choose files">Drop PDFs and spreadsheets here</div>
  <details><summary>Use your own schema</summary>
    <p class="soft">Paste a schema as JSON (see the files in <code>schemas/</code> for the shape), then save it.</p>
    <textarea id="own" spellcheck="false" aria-label="Your schema, as JSON"></textarea>
    <p><button id="save" type="button">Save schema</button> <span id="saved" role="status"></span></p>
  </details>
</div>
<div id="mapper" class="card" hidden>
  <h2 id="maptitle" style="margin-top:0">Column map</h2>
  <p class="soft">No model is used. Say which heading is which field; code reads the file the same way every time. Leave a field as "not in this file" and it is stored as not stated.</p>
  <div class="row" id="mapsheet"></div>
  <div class="wrap"><table id="mappreview"><caption class="soft" style="text-align:left;padding:0 0 6px">The first lines of the file. Choose the line that holds the headings.</caption><tbody></tbody></table></div>
  <div id="mapfields"></div>
  <p><button id="mapread" class="main" type="button">Read with this map</button> <button id="mapcancel" type="button">Cancel</button> <span id="mapsaid" role="status"></span></p>
</div>
<div id="log" aria-live="polite"></div>
<h2 id="count">Rows</h2>
<p><button id="csv" type="button">Download CSV</button> <button id="json" type="button">Download JSON</button> <span class="soft">Click a value to see the words as printed and the page they are on.</span></p>
<div class="card wrap"><table id="rows"><caption class="soft" style="text-align:left;padding:0 0 6px">The rows now showing for this schema</caption><thead></thead><tbody></tbody></table></div>
<h2 id="reviewtitle">To check</h2>
<div class="card"><p class="soft">What Reader could not settle by itself and did not guess at. Click one to see where it came from, and to correct or confirm it.</p><ul id="review"></ul></div>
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
  if (got.standIn && !keep) $("bymap").checked = false;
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
      if (r[f.name + "__by"]) td.append(el("small", r[f.name + "__by"] === "corrected" ? "corrected by a person" : r[f.name + "__by"] === "settled" ? "chosen by a person" : "checked by a person"));
      tr.append(td);
    }
    tr.append(el("td", (r._file || "") + (r._page ? " p." + r._page : "")));
    return tr;
  }));
  const rev = await api("/api/review?schema=" + encodeURIComponent(s.name));
  const items = [];
  for (const k of rev.kept) { const li = el("li"); const b = el("button", k.row + ", " + k.field + ": the file prints \u201c" + k.raw + "\u201d, which is no " + k.field.replace(/_/g, " ") + " (" + k.file + (k.page ? " p." + k.page : "") + ")"); b.type = "button"; b.addEventListener("click", () => source(s, got.rows.find((x) => x._reading_id === k.reading), k.field)); li.append(b); items.push(li); }
  for (const f of rev.flagged) { const li = el("li", f.file + (f.status !== "saved" ? " (" + f.status + (f.said ? ": " + f.said : "") + ")" : "") + ": " + f.flags.length + " flag" + (f.flags.length === 1 ? "" : "s")); if (f.flags.length) { const d = el("details"); d.append(el("summary", "Show")); const ul = el("ul"); for (const x of f.flags) ul.append(el("li", x)); d.append(ul); li.append(d); } items.push(li); }
  $("reviewtitle").textContent = "To check (" + (rev.kept.length + rev.flagged.length) + ")";
  $("review").replaceChildren(...(items.length ? items : [el("li", "Nothing waiting.", "soft")]));
  const said = (x) => String(x.value) + (x.unit ? " " + x.unit : "") + ' ("' + x.raw + '", ' + (x.source ? x.source + ", " : "") + x.file + (x.page ? " p." + x.page : "") + ")";
  // Each disagreement, with a way to settle it: choose which file's value shows. One a person has settled says who.
  const PERSON = "a person's correction";
  const settle = async (c, side) => {
    let who = ""; try { who = localStorage.getItem("reader-name") || ""; } catch (e) {}
    try { await api("/api/settle", { method: "POST", headers: { "X-Reader": "1", "Content-Type": "application/json" }, body: JSON.stringify({ schema: s.name, key: c.rowKey, field: c.field, file: side.file, source: side.source, who: who }) }); await show(); }
    catch (e) { const card = el("div", null, "card"); card.append(el("p", e.message, "bad")); $("log").prepend(card); }
  };
  $("conflicts").replaceChildren(...(got.conflicts.length ? got.conflicts.map((c) => {
    const li = el("li", c.rowKey + ", " + c.field + ": " + said(c.shown) + " shows, against " + said(c.other) + ". " + c.why + ".");
    if (c.settled) { li.append(el("span", "settled by " + c.settled.who, "tag")); return li; }
    for (const side of [c.shown, c.other]) {
      if (side.file === PERSON) continue;
      const b = el("button", (side === c.shown ? "Keep " : "Use ") + String(side.value) + (side.source ? " (" + side.source + ")" : " (" + side.file + ")")); b.type = "button"; b.style.marginLeft = "6px";
      b.addEventListener("click", () => settle(c, side)); li.append(document.createTextNode(" "), b);
    }
    return li;
  }) : [el("li", "None on record.", "soft")]));
}
async function source(s, r, field) {
  const body = $("srcbody"); $("srctitle").textContent = field + " of " + (r[s.key[0]] ?? "this row"); body.replaceChildren(el("p", "Looking ...", "soft")); $("src").showModal();
  try {
    const g = await api("/api/source?schema=" + encodeURIComponent(s.name) + "&reading=" + encodeURIComponent(r._reading_id) + "&field=" + encodeURIComponent(field));
    const dl = el("dl"); const pair = (k, v) => { dl.append(el("dt", k), el("dd", v)); };
    pair("Stored value", g.value == null ? "none" : String(g.value) + (g.unit ? " " + g.unit : ""));
    if (g.basis) pair("Basis", g.basis);
    pair("Words as printed", g.raw === "Not stated" ? "Not stated in any file read" : g.raw);
    if (g.by) pair("A person", g.by === "corrected" ? "corrected this value" : g.by === "settled" ? "chose this file's value" : "checked this value");
    if (g.file) pair("File", g.file); if (g.sheet) pair("Sheet", g.sheet); if (g.cell) pair("Cell", (g.sheet ? g.sheet + "!" : "") + g.cell); if (g.page) pair(g.sheet ? "Sheet number" : "Page", String(g.page));
    body.replaceChildren(dl);
    // THE PAGE, DRAWN FROM ITS WORDS, WITH THE VALUE BOXED (a PDF only). Not a picture of the page: its text where it sits.
    if (g.layout) {
      const NS = "http://www.w3.org/2000/svg", mk = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
      const svg = mk("svg", { viewBox: "0 0 " + g.layout.width + " " + g.layout.height, class: "pg", role: "img" });
      svg.setAttribute("aria-label", "Page " + g.page + " of " + g.file + (g.placed ? ", with the value boxed" : ", the value could not be boxed"));
      if (g.placed) { const b = g.placed.box; svg.append(mk("rect", { class: "hit", x: b.x - 2, y: b.y - 2, width: b.w + 4, height: b.h + 4, rx: 2 })); }
      for (const r of g.layout.runs) { const t = mk("text", { x: r.x, y: r.y + r.h * 0.85, "font-size": r.h || 8 }); if (r.w) { t.setAttribute("textLength", r.w); t.setAttribute("lengthAdjust", "spacingAndGlyphs"); } t.textContent = r.text; svg.append(t); }
      // The page itself, as a picture made on this machine, with the box laid over it. If the picture cannot be made, the page drawn from its words stands in.
      const pic = el("div", null, "pic"), img = el("img");
      img.alt = "Page " + g.page + " of " + g.file + (g.placed ? ", with the value boxed" : "");
      const said = el("p", g.placed ? "Page " + g.page + ", with the value boxed:" : "Page " + g.page + ". The value could not be boxed: its printed words are not at one sure place on the page.", "soft");
      const drawn = el("details"); drawn.append(el("summary", "The page drawn from its words"), svg);
      img.addEventListener("error", () => { pic.remove(); drawn.open = true; });
      img.src = "/api/page.png?file=" + encodeURIComponent(g.file) + "&page=" + encodeURIComponent(g.page);
      pic.append(img);
      if (g.placed) { const b = g.placed.box, hit = el("div", null, "hit"), pct = (n, of) => (100 * n / of) + "%"; hit.style.left = pct(b.x - 2, g.layout.width); hit.style.top = pct(b.y - 2, g.layout.height); hit.style.width = pct(b.w + 4, g.layout.width); hit.style.height = pct(b.h + 4, g.layout.height); pic.append(hit); }
      body.append(said, pic, drawn);
    }
    if (g.pageText) {
      const holder = g.layout ? el("details") : body; if (g.layout) { holder.append(el("summary", "The page's text, as it was read")); body.append(holder); }
      holder.append(el("p", (g.sheet ? "Sheet " + g.sheet : "Page " + g.page) + " of " + g.file + ", as it was read:", "soft"));
      const pre = el("pre"); pre.tabIndex = 0; const at = g.raw && g.raw !== "Not stated" ? g.pageText.indexOf(g.raw) : -1;
      if (at < 0) { pre.textContent = g.pageText; if (g.raw !== "Not stated") holder.append(el("p", "These exact words are not on the page as one run of text; the value was read from this page.", "soft")); }
      else { const m = el("mark", g.raw); pre.append(g.pageText.slice(0, at), m, g.pageText.slice(at + g.raw.length)); setTimeout(() => m.scrollIntoView({ block: "center" }), 0); }
      holder.append(pre);
    }
    if (g.readings.length > 1) {
      body.append(el("p", "Every reading of this row, newest first:", "soft")); const ul = el("ul");
      for (const x of g.readings) ul.append(el("li", (x.value == null ? (x.raw === "Not stated" ? "not stated" : "none, printed \\"" + x.raw + "\\"") : String(x.value) + (x.unit ? " " + x.unit : "") + ", printed \\"" + x.raw + "\\"") + " (" + x.file + (x.page ? " p." + x.page : "") + (x.source ? ", " + x.source : "") + ", " + x.day + (x.twice ? ", second printing in that file" : "") + ")"));
      body.append(ul);
    }
    // YOUR OWN WORD ON IT: correct the value, or mark it as checked. Not for the field that says which row this is, nor for a row with no key.
    if (g.key && !g.isKey) {
      const fix = el("div", null, "fix"), status = el("span"); status.setAttribute("role", "status");
      const input = (id, label, hint, value) => { const w = el("label", label + " "); const i = el("input"); i.type = "text"; i.id = id; i.placeholder = hint; i.value = value || ""; w.append(i); return w; };
      let name = ""; try { name = localStorage.getItem("reader-name") || ""; } catch (e) {}
      const act = async (path, more) => {
        const who = $("fixwho").value.trim(); try { localStorage.setItem("reader-name", who); } catch (e) {}
        try { await api(path, { method: "POST", headers: { "X-Reader": "1", "Content-Type": "application/json" }, body: JSON.stringify(Object.assign({ schema: s.name, key: g.key, field: field, who: who, why: $("fixwhy").value.trim() }, more)) }); $("src").close(); await show(); }
        catch (e) { status.textContent = e.message; }
      };
      const save = el("button", "Save my correction", "main"); save.type = "button"; save.addEventListener("click", () => act("/api/correct", { value: $("fixvalue").value, unit: $("fixunit") ? $("fixunit").value.trim() : "" }));
      const ok = el("button", "I checked this value"); ok.type = "button"; ok.addEventListener("click", () => act("/api/confirm", {}));
      fix.append(el("p", "If you know better, say so. Your correction shows over every file from then on; every file's own reading is kept.", "soft"), input("fixvalue", "The right value", "none, for no value", ""));
      const f = s.fields.find((x) => x.name === field); if (f && (f.unit || f.units)) fix.append(input("fixunit", "in", "unit", g.unitShown || f.unit || (f.units || [])[0] || ""));
      fix.append(input("fixwhy", "Why, or a note", "optional", ""), input("fixwho", "Your name", "optional", name), el("br"), save, document.createTextNode(" "));
      if (g.value != null && g.by !== "confirmed") fix.append(ok, document.createTextNode(" "));
      const note = el("button", "Leave a note"); note.type = "button"; note.addEventListener("click", () => act("/api/comment", { value: $("fixwhy").value.trim() || $("fixvalue").value }));
      fix.append(note, document.createTextNode(" "), status); body.append(fix);
      if (g.comments && g.comments.length) { fix.append(el("p", "Notes left on this value:", "soft")); const ul = el("ul"); for (const c of g.comments) ul.append(el("li", c.who + ", " + c.at.slice(0, 10) + ": " + c.said)); fix.append(ul); }
    }
  } catch (e) { body.replaceChildren(el("p", e.message, "bad")); }
}
$("srcclose").addEventListener("click", () => $("src").close());
$("src").addEventListener("click", (e) => { if (e.target === $("src")) $("src").close(); });
// THE COLUMN MAP BUILDER. One file at a time: look at its first lines, tie headings to fields, read.
let pending = [], peeked = null, mapFile = null;
const FORMATS = ["YYYY-MM-DD", "MM/DD/YYYY", "DD/MM/YYYY", "D MMMM YYYY", "MMM D, YYYY"];
const option = (text, value) => { const o = el("option", text); o.value = value; return o; };
// The line offered as the headings: of the first twelve, the one with the most filled cells and no digit in any. The user can choose another.
function headingLine(lines) { let best = 0, most = 0; lines.slice(0, 12).forEach((l, i) => { const n = l.filter(Boolean).length; if (n > most && !l.some((c) => /[0-9]/.test(c))) { most = n; best = i; } }); return best; }
function drawMap(keep) {
  const s = current(), sheet = peeked.sheets[Number($("mapsheetpick") ? $("mapsheetpick").value : 0)] || peeked.sheets[0];
  const at = keep != null ? keep : headingLine(sheet.lines);
  $("mappreview").tBodies[0].replaceChildren(...sheet.lines.slice(0, 12).map((l, i) => {
    const tr = el("tr"); const pick = el("td"); const r = el("input"); r.type = "radio"; r.name = "headrow"; r.checked = i === at; r.setAttribute("aria-label", "Line " + (i + 1) + " holds the headings");
    r.addEventListener("change", () => drawMap(i)); pick.append(r); tr.append(pick);
    for (const c of l) tr.append(el("td", c, i === at ? "head" : "")); return tr;
  }));
  const heads = (sheet.lines[at] || []).filter(Boolean), saved = peeked.savedMap && peeked.savedMap.columns ? peeked.savedMap.columns : {};
  $("mapfields").replaceChildren(...s.fields.map((f) => {
    const was = saved[f.name] == null ? {} : typeof saved[f.name] === "string" ? { heading: saved[f.name] } : saved[f.name];
    const row = el("div", null, "f"); row.dataset.field = f.name; row.append(el("b", f.name + (s.key.includes(f.name) ? " (key)" : "")));
    const sel = el("select"); sel.setAttribute("aria-label", "Heading for " + f.name); sel.className = "h";
    sel.append(option("not in this file", ""), ...heads.map((h) => option(h, h)));
    const same = heads.find((h) => h.trim().toLowerCase() === String(was.heading || "").trim().toLowerCase()); if (same) sel.value = same;
    row.append(sel);
    const text = (cls, label, value, hint) => { const w = el("label", label + " "); const i = el("input"); i.type = "text"; i.className = cls; i.value = value || ""; if (hint) i.placeholder = hint; w.append(i); row.append(w); };
    if (f.type === "number" || f.type === "integer") { if (f.unit || f.units) text("u", "printed in", was.unit || f.unit || (f.units || [])[0], "unit"); text("w", "or unit words", was.unitWords ? Object.entries(was.unitWords).map((x) => x[0] + "=" + x[1]).join(", ") : "", "days=days, weeks=weeks"); text("b", "basis", was.basis, "optional"); }
    if (f.type === "boolean") { text("y", "yes is", (was.yes || ["Yes", "Y"]).join(", ")); text("n", "no is", (was.no || ["No", "N"]).join(", ")); }
    if (f.type === "date") { const w = el("label", "written as "); const d = el("select"); d.className = "d"; d.append(...FORMATS.map((x) => option(x, x))); if (was.dateFormat) d.value = was.dateFormat; w.append(d); row.append(w); }
    return row;
  }));
  $("mapsaid").textContent = peeked.savedMap ? "A map saved for this layout is filled in. Check it, then read." : "";
}
function builtMap() {
  const s = current(), idx = Number($("mapsheetpick") ? $("mapsheetpick").value : 0), sheet = peeked.sheets[idx] || peeked.sheets[0], columns = {};
  for (const row of $("mapfields").children) {
    const heading = row.querySelector(".h").value; if (!heading) continue;
    const c = { heading }, get = (cls) => { const i = row.querySelector("." + cls); return i ? i.value.trim() : ""; }, list = (x) => x.split(",").map((y) => y.trim()).filter(Boolean);
    if (get("u")) c.unit = get("u"); if (get("b")) c.basis = get("b");
    if (get("w")) { c.unitWords = Object.fromEntries(list(get("w")).map((x) => x.split("=").map((y) => y.trim())).filter((x) => x.length === 2 && x[0] && x[1])); delete c.unit; } if (row.querySelector(".y")) { c.yes = list(get("y")); c.no = list(get("n")); } if (row.querySelector(".d")) c.dateFormat = row.querySelector(".d").value;
    columns[row.dataset.field] = Object.keys(c).length === 1 ? heading : c;
  }
  const map = { schema: s.name, columns }; if (sheet.name) map.sheet = sheet.name; if (sheet.separator && sheet.separator !== ",") map.separator = sheet.separator;
  return map;
}
async function nextMap() {
  const s = current(); mapFile = pending.shift();
  if (!mapFile || !s) { $("mapper").hidden = true; return; }
  try {
    peeked = await api("/api/peek?schema=" + encodeURIComponent(s.name) + "&name=" + encodeURIComponent(mapFile.name), { method: "POST", headers: { "X-Reader": "1", "Content-Type": "application/octet-stream" }, body: mapFile });
    if (!peeked.mappable) { const card = el("div", null, "card"); card.append(el("p", mapFile.name + ": " + peeked.why, "bad")); $("log").prepend(card); return nextMap(); }
    $("maptitle").textContent = "Column map for " + mapFile.name;
    if (peeked.sheets.length > 1) { const w = el("label", "Sheet "); const p = el("select"); p.id = "mapsheetpick"; p.append(...peeked.sheets.map((x, i) => option(x.name, String(i)))); p.addEventListener("change", () => drawMap()); w.append(p); $("mapsheet").replaceChildren(w); } else $("mapsheet").replaceChildren();
    $("mapper").hidden = false; drawMap(); $("mapper").scrollIntoView({ block: "start" });
  } catch (e) { const card = el("div", null, "card"); card.append(el("p", mapFile.name + ": " + e.message, "bad")); $("log").prepend(card); return nextMap(); }
}
$("mapcancel").addEventListener("click", () => { pending = []; $("mapper").hidden = true; });
$("mapread").addEventListener("click", async () => {
  const s = current(), map = builtMap();
  if (!s.key.every((k) => map.columns[k])) { $("mapsaid").textContent = "Tie a heading to each key field first: " + s.key.join(", ") + "."; return; }
  $("mapper").hidden = true; await send([mapFile], map); await nextMap();
});
async function send(files, map) {
  const s = current(); if (!s) return;
  if (!map && $("bymap").checked) { pending = [...files]; return nextMap(); }
  for (const f of files) {
    const card = el("div", null, "card"); card.append(el("p", "Reading " + f.name + " ...")); $("log").prepend(card);
    try {
      const r = await api("/api/read?schema=" + encodeURIComponent(s.name) + "&name=" + encodeURIComponent(f.name) + "&source=" + encodeURIComponent($("source").value) + (map ? "&map=" + encodeURIComponent(JSON.stringify(map)) : ""), { method: "POST", headers: { "X-Reader": "1", "Content-Type": "application/octet-stream" }, body: f });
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
