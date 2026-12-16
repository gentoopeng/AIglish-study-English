// ガチャのしくみ (10.288): what can come out, how a pull is drawn, and what a pull does to a player's
// collection. No screen and no cloud here (gacha-screen.js does those), so it can be tested on its own.
//
// Rarities C / UC / R / SR come out 60 / 30 / 9 / 1 %. A 10-pull has at least one UC or higher: if none of
// the 10 is, the 10th is drawn again among UC / R / SR by their own weights (30 : 9 : 1). Draws are plain
// random; the same item can come out again. Inside a rarity, a title half comes out 65 % of the time when
// the rarity also has backgrounds or effects (C has only title halves).
// A duplicate becomes a カケラ of its rarity; 10 カケラ make a ticket of that rarity, which draws one item
// the player does not own yet, of that rarity or higher (no points).
// Item ids: "t" + f/b (front/back half) + rarity letter + index for title halves ("tfc12"), "bg" or "fx"
// + rarity letter + index for backgrounds and effects ("bgu3"). Lists are append only.
(function (root) {
  "use strict";
  const RARITIES = ["C", "UC", "R", "SR"];
  const WEIGHT = { C: 60, UC: 30, R: 9, SR: 1 };
  const LETTER = { C: "c", UC: "u", R: "r", SR: "s" };
  const OF_LETTER = { c: "C", u: "UC", r: "R", s: "SR" };
  const COST = { 1: 100, 10: 1000 };
  const SHARDS_PER_TICKET = 10;
  // Pull records kept (10.290: 300, so a pull whose reply was lost is still found after many pulls on another
  // device; about 200 bytes each).
  const KEEP_PULLS = 300;
  // Study time while a title half is worn: Lv1 10 minutes … Lv5 10 hours.
  const LEVELS = [10, 60, 180, 300, 600].map((m) => m * 60000);
  const rank = (r) => RARITIES.indexOf(r);

  // The catalog: { C: [ids], UC: [...], ... } with each id's kind. `art` gives how many backgrounds and
  // effects each rarity has ({ bg: { UC: 120, ... }, fx: { R: 10, SR: 3 } }).
  function catalog(words, art) {
    const by = {};
    for (const r of RARITIES) {
      const [front, back] = words[r] || [[], []];
      const titles = [...front.map((_, i) => "tf" + LETTER[r] + i), ...back.map((_, i) => "tb" + LETTER[r] + i)];
      const other = [];
      for (let i = 0; i < (art?.bg?.[r] || 0); i++) other.push("bg" + LETTER[r] + i);
      for (let i = 0; i < (art?.fx?.[r] || 0); i++) other.push("fx" + LETTER[r] + i);
      by[r] = { titles, other, all: [...titles, ...other] };
    }
    return by;
  }
  // What an id is: { id, rarity, kind: "front" | "back" | "bg" | "fx", index } or null.
  function parse(id) {
    const m = /^(tf|tb|bg|fx)([curs])(\d{1,4})$/.exec(String(id || ""));
    if (!m) return null;
    return { id: m[0], rarity: OF_LETTER[m[2]], kind: m[1] === "tf" ? "front" : m[1] === "tb" ? "back" : m[1], index: Number(m[3]) };
  }
  const known = (cat, id) => {
    const p = parse(id);
    return !!p && cat[p.rarity].all.includes(p.id);
  };
  // rng(): a number in [0, 1).
  function rarityOf(rng, from = RARITIES) {
    const total = from.reduce((s, r) => s + WEIGHT[r], 0);
    let x = rng() * total;
    for (const r of from) {
      if (x < WEIGHT[r]) return r;
      x -= WEIGHT[r];
    }
    return from[from.length - 1];
  }
  const pick = (rng, list) => list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
  function itemOf(rng, cat, r) {
    const c = cat[r];
    if (c.other.length && c.titles.length) return pick(rng, rng() < 0.65 ? c.titles : c.other);
    return pick(rng, c.all);
  }
  // n = 1 or 10. Returns the ids drawn, in order.
  function roll(rng, cat, n) {
    const out = [];
    for (let i = 0; i < n; i++) out.push(itemOf(rng, cat, rarityOf(rng)));
    if (n === 10 && !out.some((id) => rank(parse(id).rarity) >= 1)) out[9] = itemOf(rng, cat, rarityOf(rng, ["UC", "R", "SR"]));
    return out;
  }
  // A ticket of rarity `t`: an unowned item of rarity t or higher (the rarity by the usual weights among
  // those with something left), or null when everything at that level is owned.
  function ticketDraw(rng, cat, owned, t) {
    const left = (r) => cat[r].all.filter((id) => !owned[id]);
    const open = RARITIES.filter((r) => rank(r) >= rank(t) && left(r).length);
    if (!open.length) return null;
    return pick(rng, left(rarityOf(rng, open)));
  }

  // A word's time. (10.309) Before 10.309 an increment() could be written as a map ({ _methodName, …: amount }): the
  // amount inside (the last time sent) is what is left of it, so it is taken rather than 0.
  function msOf(v) {
    if (typeof v === "number" || typeof v === "string") return Number(v) || 0;
    if (v && typeof v === "object") return Math.max(0, ...Object.values(v).map((x) => (typeof x === "number" && isFinite(x) ? x : 0)));
    return 0;
  }
  // The collection document (users/{uid}/collection/main), cleaned: unknown fields dropped.
  function clean(raw) {
    const d = raw && typeof raw === "object" ? raw : {};
    const items = {};
    for (const [id, v] of Object.entries(d.items && typeof d.items === "object" ? d.items : {})) {
      if (!parse(id)) continue;
      items[id] = { at: Number(v?.at) || 0, ms: Math.max(0, msOf(v?.ms)) };
    }
    const count = (o) => Object.fromEntries(RARITIES.map((r) => [r, Math.max(0, Math.floor(Number(o?.[r]) || 0))]));
    const pulls = {};
    for (const [key, v] of Object.entries(d.pulls && typeof d.pulls === "object" ? d.pulls : {}))
      if (Array.isArray(v?.ids)) pulls[key] = { at: Number(v.at) || 0, ids: v.ids.filter((x) => parse(x)).slice(0, 10), dup: Array.isArray(v.dup) ? v.dup.map(Boolean).slice(0, 10) : [], tickets: Array.isArray(v.tickets) ? v.tickets.slice(0, 10) : [] };
    const eq = d.equipped && typeof d.equipped === "object" ? d.equipped : {};
    const slot = (id, kind) => (parse(id)?.kind === kind && items[id] ? id : null);
    return {
      v: 1,
      items,
      shards: count(d.shards),
      tickets: count(d.tickets),
      equipped: { front: slot(eq.front, "front"), back: slot(eq.back, "back"), bg: slot(eq.bg, "bg"), fx: slot(eq.fx, "fx") },
      pulls,
      // (10.311) The sets ever worn: { "<rarity letter><index>": first time } (the 図鑑 shows them).
      sets: Object.fromEntries(Object.entries(d.sets && typeof d.sets === "object" ? d.sets : {}).filter(([k, v]) => /^[curs]\d{1,4}$/.test(k) && Number(v) > 0).map(([k, v]) => [k, Number(v)])),
      revision: Math.max(0, Math.floor(Number(d.revision) || 0)),
    };
  }
  // (10.311) The key a set is recorded under ("u4" for UC's pair 4), or null when the two words are not a set.
  function setKey(front, back) {
    const r = setOf(front, back);
    return r ? LETTER[r] + parse(front).index : null;
  }
  // Puts drawn ids into a collection: new ones are owned, duplicates become カケラ (10 → a ticket).
  // Returns { col, dup: [bool], tickets: [rarity | null] } (what each id did); `col` is a new object.
  function apply(col, ids, at) {
    const next = JSON.parse(JSON.stringify(col));
    const dup = [],
      tickets = [];
    for (const id of ids) {
      const p = parse(id);
      if (next.items[id]) {
        dup.push(true);
        next.shards[p.rarity] += 1;
        if (next.shards[p.rarity] >= SHARDS_PER_TICKET) {
          next.shards[p.rarity] -= SHARDS_PER_TICKET;
          next.tickets[p.rarity] += 1;
          tickets.push(p.rarity);
        } else tickets.push(null);
      } else {
        dup.push(false);
        tickets.push(null);
        next.items[id] = { at, ms: 0 };
      }
    }
    return { col: next, dup, tickets };
  }
  // Keeps the newest `keep` pull records (the map is replaced as a whole when written).
  // `must` (the pull being written) is always kept, whatever the clocks of other devices said.
  function trimPulls(pulls, keep = KEEP_PULLS, must = null) {
    const rest = Object.entries(pulls).filter(([k]) => k !== must).sort((a, b) => b[1].at - a[1].at);
    const kept = rest.slice(0, must && pulls[must] ? keep - 1 : keep);
    return Object.fromEntries(must && pulls[must] ? [[must, pulls[must]], ...kept] : kept);
  }
  // 0 (no level yet) to 5.
  function level(ms) {
    let lv = 0;
    for (const need of LEVELS) if ((Number(ms) || 0) >= need) lv++;
    return lv;
  }
  // The set a front and back half make together (the same rarity and index), as that rarity, or null.
  function setOf(front, back) {
    const f = parse(front),
      b = parse(back);
    return f && b && f.kind === "front" && b.kind === "back" && f.rarity === b.rarity && f.index === b.index ? f.rarity : null;
  }
  const odds = () => RARITIES.slice().reverse().map((r) => [r, WEIGHT[r]]);

  const api = { RARITIES, WEIGHT, COST, SHARDS_PER_TICKET, KEEP_PULLS, LEVELS, rank, catalog, parse, known, rarityOf, roll, ticketDraw, clean, apply, trimPulls, level, setOf, setKey, odds };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GachaModel = Object.freeze(api);
})(typeof window !== "undefined" ? window : globalThis);
