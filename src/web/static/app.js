// The web screen's own script. Every value that came from a file is written as text (textContent), never as markup.
"use strict";
const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => {
  const e = document.createElement(tag);
  if (text != null) e.textContent = String(text);
  if (cls) e.className = cls;
  return e;
};
let schemas = [];
// The name a person last gave for their corrections, kept in this browser so they need not type it each time. A browser
// may refuse storage (a private window): then no name is remembered and the person types it, which is all that is lost.
const rememberedName = () => {
  try {
    return localStorage.getItem("reader-name") || "";
  } catch {
    return "";
  }
};
const rememberName = (name) => {
  try {
    localStorage.setItem("reader-name", name);
  } catch {
    return;
  }
};
const current = () => schemas.find((s) => s.name === $("schema").value);
const api = async (path, opts) => {
  const r = await fetch(path, opts);
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || "It did not work.");
  return j;
};

async function load(keep) {
  const got = await api("/api/schemas");
  schemas = got.schemas;
  $("standin").hidden = !got.standIn;
  $("schema").replaceChildren(
    ...schemas.map((s) => {
      const o = el("option", s.name);
      o.value = s.name;
      return o;
    }),
  );
  if (keep && schemas.some((s) => s.name === keep)) $("schema").value = keep;
  else if (got.standIn && schemas.some((s) => s.name === "price_list")) $("schema").value = "price_list";
  if (got.standIn && !keep) $("bymap").checked = false;
  await show();
}
async function show() {
  const s = current();
  if (!s) return;
  $("about").textContent =
    "One row is " +
    s.row +
    ". Key: " +
    s.key.join(" + ") +
    ". Fields: " +
    s.fields.map((f) => f.name + (f.unit ? " (" + f.unit + ")" : "")).join(", ") +
    ".";
  const none = el("option", "not given");
  none.value = "";
  $("source").replaceChildren(
    none,
    ...(s.sources || []).map((k) => {
      const o = el("option", k);
      o.value = k;
      return o;
    }),
  );
  const got = await api("/api/rows?schema=" + encodeURIComponent(s.name));
  $("count").textContent = "Rows (" + got.rows.length + ")";
  const head = el("tr");
  for (const f of s.fields) {
    const th = el("th", f.name);
    th.scope = "col";
    head.append(th);
  }
  const from = el("th", "from");
  from.scope = "col";
  head.append(from);
  $("rows").tHead.replaceChildren(head);
  $("rows").tBodies[0].replaceChildren(
    ...got.rows.map((r) => {
      const tr = el("tr");
      for (const f of s.fields) {
        const v = r[f.name],
          raw = r[f.name + "__raw"],
          unit = r[f.name + "__unit"],
          basis = r[f.name + "__basis"];
        const td = el("td", null, v == null ? (raw && raw !== "Not stated" ? "kept" : "none") : "");
        const b = el(
          "button",
          v == null ? (raw && raw !== "Not stated" ? raw : "not stated") : String(v) + (unit ? " " + unit : ""),
          "v",
        );
        b.type = "button";
        b.setAttribute(
          "aria-label",
          f.name + " of " + (r[s.key[0]] ?? "this row") + ": " + b.textContent + ". Show where it came from.",
        );
        b.addEventListener("click", () => source(s, r, f.name));
        td.append(b);
        if (v == null && raw && raw !== "Not stated") td.append(el("small", "printed; no typed value"));
        if (basis) td.append(el("small", basis));
        if (r[f.name + "__by"])
          td.append(
            el(
              "small",
              r[f.name + "__by"] === "corrected"
                ? "corrected by a person"
                : r[f.name + "__by"] === "settled"
                  ? "chosen by a person"
                  : "checked by a person",
            ),
          );
        tr.append(td);
      }
      tr.append(el("td", (r._file || "") + (r._page ? " p." + r._page : "")));
      return tr;
    }),
  );
  const rev = await api("/api/review?schema=" + encodeURIComponent(s.name));
  const items = [];
  for (const k of rev.kept) {
    const li = el("li");
    const b = el(
      "button",
      k.row +
        ", " +
        k.field +
        ": the file prints “" +
        k.raw +
        "”, which is no " +
        k.field.replace(/_/g, " ") +
        " (" +
        k.file +
        (k.page ? " p." + k.page : "") +
        ")",
    );
    b.type = "button";
    b.addEventListener("click", () =>
      source(
        s,
        got.rows.find((x) => x._reading_id === k.reading),
        k.field,
      ),
    );
    li.append(b);
    items.push(li);
  }
  for (const f of rev.flagged) {
    const li = el(
      "li",
      f.file +
        (f.status !== "saved" ? " (" + f.status + (f.said ? ": " + f.said : "") + ")" : "") +
        ": " +
        f.flags.length +
        " flag" +
        (f.flags.length === 1 ? "" : "s"),
    );
    if (f.flags.length) {
      const d = el("details");
      d.append(el("summary", "Show"));
      const ul = el("ul");
      for (const x of f.flags) ul.append(el("li", x));
      d.append(ul);
      li.append(d);
    }
    items.push(li);
  }
  $("reviewtitle").textContent = "To check (" + (rev.kept.length + rev.flagged.length) + ")";
  $("review").replaceChildren(...(items.length ? items : [el("li", "Nothing waiting.", "soft")]));
  const said = (x) =>
    String(x.value) +
    (x.unit ? " " + x.unit : "") +
    ' ("' +
    x.raw +
    '", ' +
    (x.source ? x.source + ", " : "") +
    x.file +
    (x.page ? " p." + x.page : "") +
    ")";
  // Each disagreement, with a way to settle it: choose which file's value shows. One a person has settled says who.
  const PERSON = "a person's correction";
  const settle = async (c, side) => {
    const who = rememberedName();
    try {
      await api("/api/settle", {
        method: "POST",
        headers: { "X-Reader": "1", "Content-Type": "application/json" },
        body: JSON.stringify({
          schema: s.name,
          key: c.rowKey,
          field: c.field,
          file: side.file,
          source: side.source,
          who: who,
        }),
      });
      await show();
    } catch (e) {
      const card = el("div", null, "card");
      card.append(el("p", e.message, "bad"));
      $("log").prepend(card);
    }
  };
  $("conflicts").replaceChildren(
    ...(got.conflicts.length
      ? got.conflicts.map((c) => {
          const li = el(
            "li",
            c.rowKey + ", " + c.field + ": " + said(c.shown) + " shows, against " + said(c.other) + ". " + c.why + ".",
          );
          if (c.settled) {
            li.append(el("span", "settled by " + c.settled.who, "tag"));
            return li;
          }
          for (const side of [c.shown, c.other]) {
            if (side.file === PERSON) continue;
            const b = el(
              "button",
              (side === c.shown ? "Keep " : "Use ") +
                String(side.value) +
                (side.source ? " (" + side.source + ")" : " (" + side.file + ")"),
            );
            b.type = "button";
            b.className = "gap";
            b.addEventListener("click", () => settle(c, side));
            li.append(document.createTextNode(" "), b);
          }
          return li;
        })
      : [el("li", "None on record.", "soft")]),
  );
  await showChanges();
}
async function source(s, r, field) {
  const body = $("srcbody");
  $("srctitle").textContent = field + " of " + (r[s.key[0]] ?? "this row");
  body.replaceChildren(el("p", "Looking ...", "soft"));
  $("src").showModal();
  try {
    const g = await api(
      "/api/source?schema=" +
        encodeURIComponent(s.name) +
        "&reading=" +
        encodeURIComponent(r._reading_id) +
        "&field=" +
        encodeURIComponent(field),
    );
    const dl = el("dl");
    const pair = (k, v) => {
      dl.append(el("dt", k), el("dd", v));
    };
    pair("Stored value", g.value == null ? "none" : String(g.value) + (g.unit ? " " + g.unit : ""));
    if (g.basis) pair("Basis", g.basis);
    pair("Words as printed", g.raw === "Not stated" ? "Not stated in any file read" : g.raw);
    if (g.by)
      pair(
        "A person",
        g.by === "corrected"
          ? "corrected this value"
          : g.by === "settled"
            ? "chose this file's value"
            : "checked this value",
      );
    if (g.file) pair("File", g.file);
    if (g.sheet) pair("Sheet", g.sheet);
    if (g.cell) pair("Cell", (g.sheet ? g.sheet + "!" : "") + g.cell);
    if (g.page) pair(g.sheet ? "Sheet number" : "Page", String(g.page));
    body.replaceChildren(dl);
    // THE PAGE, DRAWN FROM ITS WORDS, WITH THE VALUE BOXED (a PDF only). Not a picture of the page: its text where it sits.
    if (g.layout) {
      const NS = "http://www.w3.org/2000/svg",
        mk = (tag, attrs) => {
          const e = document.createElementNS(NS, tag);
          for (const k in attrs) e.setAttribute(k, attrs[k]);
          return e;
        };
      const svg = mk("svg", { viewBox: "0 0 " + g.layout.width + " " + g.layout.height, class: "pg", role: "img" });
      svg.setAttribute(
        "aria-label",
        "Page " + g.page + " of " + g.file + (g.placed ? ", with the value boxed" : ", the value could not be boxed"),
      );
      if (g.placed) {
        const b = g.placed.box;
        svg.append(mk("rect", { class: "hit", x: b.x - 2, y: b.y - 2, width: b.w + 4, height: b.h + 4, rx: 2 }));
      }
      for (const r of g.layout.runs) {
        const t = mk("text", { x: r.x, y: r.y + r.h * 0.85, "font-size": r.h || 8 });
        if (r.w) {
          t.setAttribute("textLength", r.w);
          t.setAttribute("lengthAdjust", "spacingAndGlyphs");
        }
        t.textContent = r.text;
        svg.append(t);
      }
      // The page itself, as a picture made on this machine, with the box laid over it. If the picture cannot be made, the page drawn from its words stands in.
      const pic = el("div", null, "pic"),
        img = el("img");
      img.alt = "Page " + g.page + " of " + g.file + (g.placed ? ", with the value boxed" : "");
      const said = el(
        "p",
        g.placed
          ? "Page " + g.page + ", with the value boxed:"
          : "Page " +
              g.page +
              ". The value could not be boxed: its printed words are not at one sure place on the page.",
        "soft",
      );
      const drawn = el("details");
      drawn.append(el("summary", "The page drawn from its words"), svg);
      img.addEventListener("error", () => {
        pic.remove();
        drawn.open = true;
      });
      img.src = "/api/page.png?file=" + encodeURIComponent(g.file) + "&page=" + encodeURIComponent(g.page);
      pic.append(img);
      if (g.placed) {
        const b = g.placed.box,
          hit = el("div", null, "hit"),
          pct = (n, of) => (100 * n) / of + "%";
        hit.style.left = pct(b.x - 2, g.layout.width);
        hit.style.top = pct(b.y - 2, g.layout.height);
        hit.style.width = pct(b.w + 4, g.layout.width);
        hit.style.height = pct(b.h + 4, g.layout.height);
        pic.append(hit);
      }
      body.append(said, pic, drawn);
    }
    if (g.pageText) {
      const holder = g.layout ? el("details") : body;
      if (g.layout) {
        holder.append(el("summary", "The page's text, as it was read"));
        body.append(holder);
      }
      holder.append(
        el("p", (g.sheet ? "Sheet " + g.sheet : "Page " + g.page) + " of " + g.file + ", as it was read:", "soft"),
      );
      const pre = el("pre");
      pre.tabIndex = 0;
      const at = g.raw && g.raw !== "Not stated" ? g.pageText.indexOf(g.raw) : -1;
      if (at < 0) {
        pre.textContent = g.pageText;
        if (g.raw !== "Not stated")
          holder.append(
            el(
              "p",
              "These exact words are not on the page as one run of text; the value was read from this page.",
              "soft",
            ),
          );
      } else {
        const m = el("mark", g.raw);
        pre.append(g.pageText.slice(0, at), m, g.pageText.slice(at + g.raw.length));
        setTimeout(() => m.scrollIntoView({ block: "center" }), 0);
      }
      holder.append(pre);
    }
    if (g.readings.length > 1) {
      body.append(el("p", "Every reading of this row, newest first:", "soft"));
      const ul = el("ul");
      for (const x of g.readings)
        ul.append(
          el(
            "li",
            (x.value == null
              ? x.raw === "Not stated"
                ? "not stated"
                : 'none, printed "' + x.raw + '"'
              : String(x.value) + (x.unit ? " " + x.unit : "") + ', printed "' + x.raw + '"') +
              " (" +
              x.file +
              (x.page ? " p." + x.page : "") +
              (x.source ? ", " + x.source : "") +
              ", " +
              x.day +
              (x.twice ? ", second printing in that file" : "") +
              ")",
          ),
        );
      body.append(ul);
    }
    // YOUR OWN WORD ON IT: correct the value, or mark it as checked. Not for the field that says which row this is, nor for a row with no key.
    if (g.key && !g.isKey) {
      const fix = el("div", null, "fix"),
        status = el("span");
      status.setAttribute("role", "status");
      const input = (id, label, hint, value) => {
        const w = el("label", label + " ");
        const i = el("input");
        i.type = "text";
        i.id = id;
        i.placeholder = hint;
        i.value = value || "";
        w.append(i);
        return w;
      };
      const name = rememberedName();
      const act = async (path, more) => {
        const who = $("fixwho").value.trim();
        rememberName(who);
        try {
          await api(path, {
            method: "POST",
            headers: { "X-Reader": "1", "Content-Type": "application/json" },
            body: JSON.stringify(
              Object.assign(
                { schema: s.name, key: g.key, field: field, who: who, why: $("fixwhy").value.trim() },
                more,
              ),
            ),
          });
          $("src").close();
          await show();
        } catch (e) {
          status.textContent = e.message;
        }
      };
      const save = el("button", "Save my correction", "main");
      save.type = "button";
      save.addEventListener("click", () =>
        act("/api/correct", { value: $("fixvalue").value, unit: $("fixunit") ? $("fixunit").value.trim() : "" }),
      );
      const ok = el("button", "I checked this value");
      ok.type = "button";
      ok.addEventListener("click", () => act("/api/confirm", {}));
      fix.append(
        el(
          "p",
          "If you know better, say so. Your correction shows over every file from then on; every file's own reading is kept.",
          "soft",
        ),
        input("fixvalue", "The right value", "none, for no value", ""),
      );
      const f = s.fields.find((x) => x.name === field);
      if (f && (f.unit || f.units))
        fix.append(input("fixunit", "in", "unit", g.unitShown || f.unit || (f.units || [])[0] || ""));
      fix.append(
        input("fixwhy", "Why, or a note", "optional", ""),
        input("fixwho", "Your name", "optional", name),
        el("br"),
        save,
        document.createTextNode(" "),
      );
      if (g.value != null && g.by !== "confirmed") fix.append(ok, document.createTextNode(" "));
      const note = el("button", "Leave a note");
      note.type = "button";
      note.addEventListener("click", () =>
        act("/api/comment", { value: $("fixwhy").value.trim() || $("fixvalue").value }),
      );
      fix.append(note, document.createTextNode(" "), status);
      body.append(fix);
      if (g.comments && g.comments.length) {
        fix.append(el("p", "Notes left on this value:", "soft"));
        const ul = el("ul");
        for (const c of g.comments) ul.append(el("li", c.who + ", " + c.at.slice(0, 10) + ": " + c.said));
        fix.append(ul);
      }
    }
  } catch (e) {
    body.replaceChildren(el("p", e.message, "bad"));
  }
}
$("srcclose").addEventListener("click", () => $("src").close());
$("src").addEventListener("click", (e) => {
  if (e.target === $("src")) $("src").close();
});
// THE COLUMN MAP BUILDER. One file at a time: look at its first lines, tie headings to fields, read.
let pending = [],
  peeked = null,
  mapFile = null;
const FORMATS = ["YYYY-MM-DD", "MM/DD/YYYY", "DD/MM/YYYY", "D MMMM YYYY", "MMM D, YYYY"];
const option = (text, value) => {
  const o = el("option", text);
  o.value = value;
  return o;
};
// The line offered as the headings: of the first twelve, the one with the most filled cells and no digit in any. The user can choose another.
function headingLine(lines) {
  let best = 0,
    most = 0;
  lines.slice(0, 12).forEach((l, i) => {
    const n = l.filter(Boolean).length;
    if (n > most && !l.some((c) => /[0-9]/.test(c))) {
      most = n;
      best = i;
    }
  });
  return best;
}
function drawMap(keep) {
  const s = current(),
    sheet = peeked.sheets[Number($("mapsheetpick") ? $("mapsheetpick").value : 0)] || peeked.sheets[0];
  const at = keep != null ? keep : headingLine(sheet.lines);
  $("mappreview").tBodies[0].replaceChildren(
    ...sheet.lines.slice(0, 12).map((l, i) => {
      const tr = el("tr");
      const pick = el("td");
      const r = el("input");
      r.type = "radio";
      r.name = "headrow";
      r.checked = i === at;
      r.setAttribute("aria-label", "Line " + (i + 1) + " holds the headings");
      r.addEventListener("change", () => drawMap(i));
      pick.append(r);
      tr.append(pick);
      for (const c of l) tr.append(el("td", c, i === at ? "head" : ""));
      return tr;
    }),
  );
  const heads = (sheet.lines[at] || []).filter(Boolean),
    saved = peeked.savedMap && peeked.savedMap.columns ? peeked.savedMap.columns : {};
  $("mapfields").replaceChildren(
    ...s.fields.map((f) => {
      const was =
        saved[f.name] == null ? {} : typeof saved[f.name] === "string" ? { heading: saved[f.name] } : saved[f.name];
      const row = el("div", null, "f");
      row.dataset.field = f.name;
      row.append(el("b", f.name + (s.key.includes(f.name) ? " (key)" : "")));
      const sel = el("select");
      sel.setAttribute("aria-label", "Heading for " + f.name);
      sel.className = "h";
      sel.append(option("not in this file", ""), ...heads.map((h) => option(h, h)));
      const same = heads.find(
        (h) =>
          h.trim().toLowerCase() ===
          String(was.heading || "")
            .trim()
            .toLowerCase(),
      );
      if (same) sel.value = same;
      row.append(sel);
      const text = (cls, label, value, hint) => {
        const w = el("label", label + " ");
        const i = el("input");
        i.type = "text";
        i.className = cls;
        i.value = value || "";
        if (hint) i.placeholder = hint;
        w.append(i);
        row.append(w);
      };
      if (f.type === "number" || f.type === "integer") {
        if (f.unit || f.units) text("u", "printed in", was.unit || f.unit || (f.units || [])[0], "unit");
        text(
          "w",
          "or unit words",
          was.unitWords
            ? Object.entries(was.unitWords)
                .map((x) => x[0] + "=" + x[1])
                .join(", ")
            : "",
          "days=days, weeks=weeks",
        );
        text("b", "basis", was.basis, "optional");
      }
      if (f.type === "boolean") {
        text("y", "yes is", (was.yes || ["Yes", "Y"]).join(", "));
        text("n", "no is", (was.no || ["No", "N"]).join(", "));
      }
      if (f.type === "date") {
        const w = el("label", "written as ");
        const d = el("select");
        d.className = "d";
        d.append(...FORMATS.map((x) => option(x, x)));
        if (was.dateFormat) d.value = was.dateFormat;
        w.append(d);
        row.append(w);
      }
      return row;
    }),
  );
  $("mapsaid").textContent = peeked.savedMap ? "A map saved for this layout is filled in. Check it, then read." : "";
}
function builtMap() {
  const s = current(),
    idx = Number($("mapsheetpick") ? $("mapsheetpick").value : 0),
    sheet = peeked.sheets[idx] || peeked.sheets[0],
    columns = {};
  for (const row of $("mapfields").children) {
    const heading = row.querySelector(".h").value;
    if (!heading) continue;
    const c = { heading },
      get = (cls) => {
        const i = row.querySelector("." + cls);
        return i ? i.value.trim() : "";
      },
      list = (x) =>
        x
          .split(",")
          .map((y) => y.trim())
          .filter(Boolean);
    if (get("u")) c.unit = get("u");
    if (get("b")) c.basis = get("b");
    if (get("w")) {
      c.unitWords = Object.fromEntries(
        list(get("w"))
          .map((x) => x.split("=").map((y) => y.trim()))
          .filter((x) => x.length === 2 && x[0] && x[1]),
      );
      delete c.unit;
    }
    if (row.querySelector(".y")) {
      c.yes = list(get("y"));
      c.no = list(get("n"));
    }
    if (row.querySelector(".d")) c.dateFormat = row.querySelector(".d").value;
    columns[row.dataset.field] = Object.keys(c).length === 1 ? heading : c;
  }
  const map = { schema: s.name, columns };
  if (sheet.name) map.sheet = sheet.name;
  if (sheet.separator && sheet.separator !== ",") map.separator = sheet.separator;
  return map;
}
async function nextMap() {
  const s = current();
  mapFile = pending.shift();
  if (!mapFile || !s) {
    $("mapper").hidden = true;
    return;
  }
  try {
    peeked = await api("/api/peek?schema=" + encodeURIComponent(s.name) + "&name=" + encodeURIComponent(mapFile.name), {
      method: "POST",
      headers: { "X-Reader": "1", "Content-Type": "application/octet-stream" },
      body: mapFile,
    });
    if (!peeked.mappable) {
      const card = el("div", null, "card");
      card.append(el("p", mapFile.name + ": " + peeked.why, "bad"));
      $("log").prepend(card);
      return nextMap();
    }
    $("maptitle").textContent = "Column map for " + mapFile.name;
    if (peeked.sheets.length > 1) {
      const w = el("label", "Sheet ");
      const p = el("select");
      p.id = "mapsheetpick";
      p.append(...peeked.sheets.map((x, i) => option(x.name, String(i))));
      p.addEventListener("change", () => drawMap());
      w.append(p);
      $("mapsheet").replaceChildren(w);
    } else $("mapsheet").replaceChildren();
    $("mapper").hidden = false;
    drawMap();
    $("mapper").scrollIntoView({ block: "start" });
  } catch (e) {
    const card = el("div", null, "card");
    card.append(el("p", mapFile.name + ": " + e.message, "bad"));
    $("log").prepend(card);
    return nextMap();
  }
}
$("mapcancel").addEventListener("click", () => {
  pending = [];
  $("mapper").hidden = true;
});
$("mapread").addEventListener("click", async () => {
  const s = current(),
    map = builtMap();
  if (!s.key.every((k) => map.columns[k])) {
    $("mapsaid").textContent = "Tie a heading to each key field first: " + s.key.join(", ") + ".";
    return;
  }
  $("mapper").hidden = true;
  await send([mapFile], map);
  await nextMap();
});
async function send(files, map) {
  const s = current();
  if (!s) return;
  if (!map && $("bymap").checked) {
    pending = [...files];
    return nextMap();
  }
  for (const f of files) {
    const card = el("div", null, "card");
    card.append(el("p", "Reading " + f.name + " ..."));
    $("log").prepend(card);
    try {
      const r = await api(
        "/api/read?schema=" +
          encodeURIComponent(s.name) +
          "&name=" +
          encodeURIComponent(f.name) +
          "&source=" +
          encodeURIComponent($("source").value) +
          (map ? "&map=" + encodeURIComponent(JSON.stringify(map)) : ""),
        { method: "POST", headers: { "X-Reader": "1", "Content-Type": "application/octet-stream" }, body: f },
      );
      card.replaceChildren(el("p", r.message, r.status === "saved" ? "ok" : "bad"));
      if (r.flags.length) {
        const d = el("details");
        d.append(el("summary", r.flags.length + " flag" + (r.flags.length === 1 ? "" : "s")));
        const ul = el("ul");
        for (const x of r.flags) ul.append(el("li", x));
        d.append(ul);
        card.append(d);
      }
    } catch (e) {
      card.replaceChildren(el("p", f.name + ": " + e.message, "bad"));
    }
    await show();
  }
}
$("schema").addEventListener("change", show);
$("pick").addEventListener("click", () => $("files").click());
$("files").addEventListener("change", (e) => {
  send([...e.target.files]);
  e.target.value = "";
});
const drop = $("drop");
drop.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    $("files").click();
  }
});
drop.addEventListener("click", () => $("files").click());
for (const t of ["dragenter", "dragover"])
  drop.addEventListener(t, (e) => {
    e.preventDefault();
    drop.classList.add("over");
  });
for (const t of ["dragleave", "drop"])
  drop.addEventListener(t, (e) => {
    e.preventDefault();
    drop.classList.remove("over");
  });
drop.addEventListener("drop", (e) => send([...e.dataTransfer.files]));
$("save").addEventListener("click", async () => {
  try {
    const r = await api("/api/schema", {
      method: "POST",
      headers: { "X-Reader": "1", "Content-Type": "application/json" },
      body: $("own").value,
    });
    $("saved").textContent = "Saved " + r.saved + ".";
    await load(r.saved);
  } catch (e) {
    $("saved").textContent = e.message;
  }
});
for (const f of ["csv", "json"])
  $(f).addEventListener("click", () => {
    const s = current();
    if (s) location.href = "/api/export?schema=" + encodeURIComponent(s.name) + "&format=" + f;
  });
// What changed between two dates: what appeared, what is no longer listed, which values moved.
async function changes(from, to) {
  const s = current();
  if (!s) return;
  const q = (k, v) => (v ? "&" + k + "=" + encodeURIComponent(v) : "");
  const { dates, diff } = await api("/api/diff?schema=" + encodeURIComponent(s.name) + q("from", from) + q("to", to));
  $("diffpick").hidden = !diff;
  $("diff").replaceChildren();
  if (!diff) {
    $("diffsaid").textContent =
      dates.length === 1 ? "Only " + dates[0] + " has been read; two dates are needed." : "Nothing has been read yet.";
    return;
  }
  for (const [id, v] of [
    ["difffrom", diff.from],
    ["diffto", diff.to],
  ]) {
    $(id).replaceChildren(...dates.map((d) => option(d, d)));
    $(id).value = v;
  }
  $("diffsaid").textContent =
    diff.appeared.length +
    " appeared, " +
    diff.gone.length +
    " no longer listed, " +
    diff.changed.length +
    " values differ, " +
    diff.unchanged +
    " the same.";
  const say = (v) => (v == null ? "not stated" : String(v));
  for (const k of diff.appeared) $("diff").append(el("li", k + ": appeared"));
  for (const k of diff.gone) $("diff").append(el("li", k + ": no longer listed"));
  for (const c of diff.changed)
    $("diff").append(
      el(
        "li",
        c.key +
          " " +
          c.field.replace(/_/g, " ") +
          ": " +
          say(c.from) +
          " to " +
          say(c.to) +
          (c.unit ? " " + c.unit : ""),
      ),
    );
}
const showChanges = (from, to) =>
  changes(from, to).catch((e) => {
    $("diffsaid").textContent = e.message;
  });
for (const id of ["difffrom", "diffto"])
  $(id).addEventListener("change", () => showChanges($("difffrom").value, $("diffto").value));
// The scorecards of the last evals, one line each. A count that is bad news is marked in words as well as colour.
async function scorecards() {
  const { cards } = await api("/api/scorecards");
  $("scoresnone").hidden = cards.length > 0;
  $("scores").hidden = !cards.length;
  const COLS = [
    ["documents", "cases"],
    ["right", "right"],
    ["kept as printed", "keptRaw"],
    ["wrong", "wrong"],
    ["missed", "missed"],
    ["invented", "invented"],
    ["failed", "failed"],
  ];
  const head = el("tr");
  for (const h of ["scorecard", "what read", ...COLS.map((c) => c[0]), "not read"]) {
    const th = el("th", h);
    th.scope = "col";
    head.append(th);
  }
  $("scores").querySelector("thead").replaceChildren(head);
  $("scores")
    .querySelector("tbody")
    .replaceChildren(
      ...cards.map((c) => {
        const tr = el("tr");
        tr.append(el("td", c.name), el("td", c.model));
        for (const [, k] of COLS) tr.append(el("td", String(c.totals[k])));
        tr.append(el("td", String(c.skipped.length)));
        return tr;
      }),
    );
}
scorecards().catch((e) => {
  $("log").append(el("p", "The scorecards could not be shown: " + e.message, "bad"));
});
load().catch((e) => {
  $("log").append(el("p", e.message, "bad"));
});
