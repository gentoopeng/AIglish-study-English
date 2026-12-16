// すごろくビンゴ: the screen for SugorokuModel inside the casino.
//
// One screen, no scrolling: the jackpots, the card, the die beside a strip of the track with
// the piece on it, and the bet and roll button. The wheels and the event games come up over it.
// It is a dark green felt with brass and ivory; the wheels carry the colour (gold for the big
// multiples, wine for nothing) and only BINGO and the jackpot wheels dim the room.
//
// A roll is worked out and saved before anything moves, and its chips are paid at once, so
// closing half way changes nothing. An event game is saved move by move in state.pending, and a
// jackpot waits in state.jpWait until it is paid.
// Signed in and online it stakes points (casino.js); a guest or a device off the cloud plays on
// practice chips and its own card, where a jackpot is shown but not paid.
// Speed: a tap on the board skips to the end of the roll (there is no 早送り button).
(function () {
  "use strict";
  const S = window.SugorokuModel,
    C = window.CasinoModel;
  const fmt = (n) => Number(n || 0).toLocaleString("ja-JP");
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const draw32 = () => crypto.getRandomValues(new Uint32Array(1))[0];
  const random = (n) => draw32() % n;
  // A roll is first worked out on the card as last seen, recording each raw draw; only a roll
  // that touches the card (a ball) goes to the cloud, where the same draws are played again on
  // the newest card (so the die and the wheels come out the same). `replay` restarts each time
  // the transaction runs its function.
  const recorder = (tape) => (n) => {
    const v = draw32();
    tape.push(v);
    return v % n;
  };
  const replay = (tape) => {
    let i = 0;
    return (n) => (i < tape.length ? tape[i++] : draw32()) % n;
  };
  // The same draws, and any new ones put on the tape too (10.262: a guarded roll draws the ガード's own result past the
  // end of the unguarded roll's tape; the cloud's re-run must see that same draw, or it could pay another result).
  const extend = (tape) => {
    let i = 0;
    return (n) => {
      if (i >= tape.length) tape.push(draw32());
      return tape[i++] % n;
    };
  };
  const node = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const SQUARE = { start: "START", normal: "", event: "★", accident: "!", super: "!!", blue: "+", red: "−", home: "↩" };
  const GAME_NAMES = { stop5: "ストップ 5連続チャレンジ", blackjack: "ブラックジャック", dice: "ダイスポーカー", chinchiro: "チンチロ", ball: "ボール確定" };
  const ITEM_INFO = {
    dice2: { n: "ダブルダイス", d: "サイコロ2個の合計だけ進む", img: "die", dice: 2 },
    dice3: { n: "トリプルダイス", d: "サイコロ3個の合計だけ進む", img: "die", dice: 3 },
    exact: { n: "ぴったり", d: "出目を選べる", img: "die-gold" },
    guard: { n: "ガード", d: "マイナスを1回だけ防ぐ", img: "shield" },
    x2: { n: "倍がけ", d: "この回の増減が何倍かに（ほかのアイテム・ガードとはいっしょに使えません）", img: "potion" },
  };
  // An item's picture: the dice are stacked (two or three of the same die, a little turned).
  function itemIcon(id) {
    const info = ITEM_INFO[id],
      icon = node("span", "sg-ico is-" + id);
    icon.setAttribute("aria-hidden", "true");
    if (!info.img) {
      icon.textContent = "●";
      return icon;
    }
    for (let i = 0; i < (info.dice || 1); i++) {
      const img = node("img");
      img.src = "assets/sugoroku/" + info.img + ".png";
      img.alt = "";
      img.decoding = "async";
      img.draggable = false;
      img.className = "n" + i;
      icon.append(img);
    }
    return icon;
  }
  const WHEEL_NAMES = { rush: "連打 RATE", lapballs: "START BALL", item: "ITEM ROULETTE", event: "EVENT", accident: "ACCIDENT", prize: "BINGO ROULETTE", bingo: "BINGO BONUS", sjp: "SUPER JACKPOT CHANCE", kakuhen: "BONUS", special: "SPECIAL BALL", super: "SUPER ACCIDENT" };
  const HOT = new Set(["prize", "bingo", "sjp", "kakuhen", "special"]);
  const MINI = { timer: "10秒ぴったり", tap: "連打", tapex: "連打EX", dice: "サイコロ", math: "暗算", stop: "ストップ", hilo: "ハイ＆ロー", rush: "連打" };
  // The normal squares' quick games (paid in multiples of the bet, in the wallet's unit).
  const QUICK_GAMES = new Set(["stop", "hilo", "rush"]);
  // 10.270: the items on the normal wheel, short names for its narrow slices.
  const ITEM_SHORT = { dice2: "ダブル", dice3: "トリプル", exact: "ぴったり", guard: "ガード", x2: "倍がけ" };
  const LOG_NAMES = { bingo: "BINGO", jp: "JACKPOT", sjp: "SUPER JACKPOT" };
  const RULES_TEXT = [
    "賭けは1回100。ログイン中はポイント、ゲストとオフラインは練習チップです。足りないポイントは借金になります。",
    "マスの並びは、STARTを通るたびに入れ替わります。",
    "ルーレットマス：ルーレットで賭けの0.5〜2倍。マイナスはありません。アイテムの枠（×1はアイテム1個と賭けの1倍、×2はアイテム2個と賭けの2倍）、DICE・チンチロはそのゲームを1回、●はボール、STOP・連打はミニゲーム。たまにBONUS。",
    "＋（青）マス：ポイントがもらえます。−（赤）マス：ポイントが引かれます。どちらも金額はルーレットで決まります。",
    "★：ラッキールーレット。ストップ5連続チャレンジ・ダイスポーカー・チンチロ・確定ボールのどれか。ダイスポーカーとチンチロはカジノと同じルールで、勝つと配当とボール、引き分けは賭けが戻ります。",
    "！：赤いルーレット。何倍かが引かれる、3マス戻る、STARTに戻るなど。！！：盤面に1つ。踏むと大事故かも。↩：盤面に1つ。STARTに戻ります（ガードは使えません）。",
    "STARTを通ると、ルーレットで決まった数（1〜5個）のボールが出ます。",
    "ビンゴカードは2枚で全員共通（左右にスワイプ）。ボールは1〜99の抽選で、1個出るたびに100もらえます。空いた番号なら自分のボールが入ります。★の数字はスペシャルルーレット。",
    "ボールゲージ：もう開いている番号が出ると1つたまります。10たまると、次のボールは必ず空いている番号に入ります。",
    "1列そろうと、ルーレットが2回まわります。1つ目は「ビンゴルーレット」で、ビンゴ賞金（700）の1〜10倍。ボール1個につき100×倍が、その列のボールの持ち主に、置いたときの賭け額に応じて配られます（2列同時や自分のボールだけの列のボーナスはここだけ）。ほかの人の分は次に遊んだときに届き、30日で消えます。2つ目は「ビンゴボーナス」で、ジャックポット、スーパージャックポットチャンス、×10〜×50。こちらはそろえた人だけのものです。",
    "STOP：止める回数（1回・2回連続・5回連続）は、始まるときに決まります。回数が多いほど、もらえる額も大きくなります。",
    "連打：10秒間の連打の数 × ルーレットの倍率（×1〜×5）。",
    "アイテム：ルーレットマスのアイテムの枠に止まるともらえます。ダブルダイス（サイコロ2個）・トリプルダイス（3個）・ぴったり（出目を選ぶ）は振る前に押します。",
    "倍がけ：振る前に押すと、この回の増減と、この回で始まるゲームの結果が何倍かになります（倍率は振ったときに決まります）。ボールとアイテムは2倍出ます。ほかのアイテムやガードとはいっしょに使えません。",
    "ガード：マイナスが出たときに使えます。ただし、必ず効くとは限りません。",
    "ジャックポットは、カジノの賭けから貯まります。",
    "盤面をタップするか「スキップ」で、演出を飛ばせます（結果は同じです）。",
  ];

  // ---- Saving ----------------------------------------------------------------------------
  let api = null;
  const saveName = () => "aiglish_sugoroku_" + api.uid() + (api.real() ? "" : "_practice");
  // Where the open screen's game is kept, fixed when it opens (10.148). Points play and practice have two saves, and
  // whether play is on points can change while the screen is open (the cloud limit pauses it for five minutes). Chosen
  // at each save, a real game was written into the practice save (and lost) or a practice game over the real one.
  let bound = null;
  // Whether points play and the account are still what the screen opened with. Once not (the cloud limit paused or
  // resumed points play, or another account), the screen is frozen: nothing more is saved or paid from it, so a game's
  // result never lands in one wallet while its save is the other's (a practice game paying points, or the reverse).
  // Opening the screen again starts afresh.
  const sameMode = () => !!bound && !bound.frozen && api.real() === bound.real && api.uid() === bound.id;
  function freeze() {
    if (!bound || bound.frozen) return;
    bound.frozen = true;
    try {
      say(bound.real ? "クラウドにつながらなくなりました。この画面はいったん止めます。少し待って開き直してください（ここまでの記録は残っています）" : "ポイントで遊べるようになりました。いったん閉じて開き直してください", "is-loss");
    } catch {}
  }
  addEventListener("cloud-quota-paused", () => bound?.real && freeze());
  const cloudRef = () => window.fbDoc(window.db, "users", api.uid(), "sync", "sugoroku");
  function readLocal() {
    try {
      const saved = JSON.parse(localStorage.getItem(saveName()) || "null");
      return S.valid(saved) ? saved : null;
    } catch {
      return null;
    }
  }
  // Every save goes to this device at once. The cloud copy (for carrying on from another device)
  // is written at once when a game, a mini game, a jackpot or an item comes or goes (so none can be
  // played twice from two devices), and otherwise at most every 30 seconds and when the page is
  // hidden, to keep cloud writes few.
  const cloud = { key: null, at: 0, timer: 0, state: null, id: null };
  // (ヘルモード, written at once too from 10.148, ended in 10.262.)
  const gate = (state) => JSON.stringify([state.pending || null, state.queue || [], state.bonus || [], state.jpWait || [], state.items || []]);
  function saveCloud() {
    clearTimeout(cloud.timer);
    cloud.timer = 0;
    const state = cloud.state,
      id = cloud.id;
    if (!state || !id || !window.db || !window.fbDoc || !window.fbSetDoc) return;
    cloud.state = null;
    cloud.key = gate(state);
    cloud.at = Date.now();
    Promise.resolve()
      .then(() => window.fbSetDoc(window.fbDoc(window.db, "users", id, "sync", "sugoroku"), { state: JSON.stringify(state), rolls: state.rolls, savedAt: Date.now() }))
      .catch((error) => console.warn("[sugoroku] save", error));
  }
  let lastSaved = null;
  function save(state) {
    if (bound && !sameMode()) return void freeze();
    const where = bound || { key: saveName(), real: api.real(), id: api.uid() };
    // Every change that matters across devices (a game, a mini game, a jackpot, an item) makes the save newer
    // (rev), so an older copy on another device is never taken for the newer one and played again.
    if (lastSaved && lastSaved.id === where.id && lastSaved.key === where.key && gate(lastSaved.state) !== gate(state) && S.revOf(state) <= S.revOf(lastSaved.state)) state.rev = S.revOf(lastSaved.state) + 1;
    lastSaved = { id: where.id, key: where.key, state };
    try {
      localStorage.setItem(where.key, JSON.stringify(state));
    } catch {}
    if (!where.real) return;
    // (Another account's game waiting to go up goes first.)
    if (cloud.state && cloud.id !== where.id) saveCloud();
    cloud.id = where.id;
    cloud.state = state;
    if (gate(state) !== cloud.key || Date.now() - cloud.at > 30e3) saveCloud();
    else if (!cloud.timer) cloud.timer = setTimeout(saveCloud, 30e3);
  }
  document.addEventListener("visibilitychange", () => document.hidden && saveCloud());
  addEventListener("pagehide", saveCloud);
  // The game as kept in the cloud (from another device), or null.
  async function loadCloud() {
    if (!api.real()) return null;
    try {
      const snap = await window.fbGetDoc(cloudRef());
      const remote = snap.exists() ? JSON.parse(snap.data().state || "null") : null;
      if (!S.valid(remote)) return null;
      cloud.key = gate(remote);
      return S.upgrade(remote);
    } catch (error) {
      console.warn("[sugoroku] load", error);
      return null;
    }
  }

  // ---- The shared card ---------------------------------------------------------------------
  // One card for everybody in shared/sugoroku_live (the preview's shared/sugoroku_card, with its
  // practice-chip parts, is left behind): { cells, owners, owed, owedAt, people, log }, people[id] the
  // name and a small icon for each id whose ball is on it. Every roll reads it and, if a ball
  // landed, writes it back in one transaction, so two players never take the same cell. A
  // guest, or a device off the cloud, plays on a card of its own.
  // While the game is closed it opens as a test version: practice chips, a card of its own, nothing shared or paid.
  let testMode = false;
  const shared = () => !testMode && api.uid() !== "GUEST-000" && !!(window.db && window.fbDoc && window.fbRunTransaction) && !window.FirestoreReadGuard?.paused?.();
  // The two-card game lives in its own document: a copy of the game from before (an open tab on the
  // old code) keeps writing its 49-cell card to `sugoroku_live` and never touches this one. The first
  // roll after the change makes this document from that one (see legacyCard).
  const CARD_DOC = "sugoroku_live2",
    LEGACY_DOC = "sugoroku_live";
  const cardRef = () => window.fbDoc(window.db, "shared", CARD_DOC);
  const legacyRef = () => window.fbDoc(window.db, "shared", LEGACY_DOC);
  // Once the screen is open it stays on the card it opened with (see view.online).
  const localCardName = () => "aiglish_sugoroku_card_" + ((view ? view.online : shared()) ? "live" : api.uid());
  // Everything on the shared card is read as untrusted: the card itself is checked by the model,
  // names are cut short, an icon must be a small inline image (it goes into a CSS url()), and the
  // log keeps only well-formed entries.
  const ICON = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]{1,16000}$/;
  const okId = (id) => typeof id === "string" && id.length > 0 && id.length <= 64;
  function cleanPeople(people) {
    const out = {};
    if (people && typeof people === "object" && !Array.isArray(people))
      for (const [id, p] of Object.entries(people).slice(0, 100))
        if (okId(id) && p && typeof p === "object") out[id] = { n: String(p.n ?? "").slice(0, 24), i: typeof p.i === "string" && ICON.test(p.i) ? p.i : "" };
    return out;
  }
  function cleanLog(log) {
    if (!Array.isArray(log)) return [];
    return log
      .filter((e) => e && LOG_NAMES[e.t] && okId(e.id) && Number.isFinite(e.at))
      .slice(-30)
      .map((e) => ({ t: e.t, id: e.id, n: String(e.n ?? "").slice(0, 24), c: Math.min(12, Math.max(1, Math.floor(Number(e.c) || 1))), at: e.at }));
  }
  function readCard(data) {
    if (!data) return null;
    const card = { v: data.v, cells: data.cells, owners: data.owners, special: data.special, ...(data.bets ? { bets: data.bets } : {}), ...(data.owed ? { owed: data.owed } : {}), ...(data.owedAt ? { owedAt: data.owedAt } : {}) };
    return S.validCard(card) ? { card, people: cleanPeople(data.people), log: cleanLog(data.log) } : null;
  }
  // The game from before the second card: new cards, but what was owed there (only the whole-point
  // parts that are sane), the people and the log come across.
  function legacyCard(data) {
    if (!data || typeof data !== "object") return null;
    const fresh = S.newCard(random);
    const owed = {},
      owedAt = {};
    if (data.owed && typeof data.owed === "object" && !Array.isArray(data.owed))
      for (const [id, n] of Object.entries(data.owed).slice(0, 200))
        if (okId(id) && Number.isInteger(n) && n > 0 && n <= 1e7) {
          owed[id] = n;
          owedAt[id] = Number.isFinite(data.owedAt?.[id]) ? data.owedAt[id] : Date.now();
        }
    return { card: { ...fresh, owed, owedAt }, people: cleanPeople(data.people), log: cleanLog(data.log) };
  }
  function keepCard(card, people, log) {
    try {
      localStorage.setItem(localCardName(), JSON.stringify({ ...card, people, log }));
    } catch {}
  }
  function cachedCard() {
    try {
      return readCard(JSON.parse(localStorage.getItem(localCardName()) || "null"));
    } catch {
      return null;
    }
  }
  async function loadCard() {
    if (shared())
      try {
        const snap = await window.fbGetDoc(cardRef());
        const found = snap.exists() ? readCard(snap.data()) : null;
        if (found) return found;
        // Not made yet: made now from the game before, so every device shows the same cards.
        if (!snap.exists() && typeof window.fbRunTransaction === "function") {
          const made = await window.fbRunTransaction(window.db, async (tx) => {
            const again = await tx.get(cardRef());
            if (again.exists()) return readCard(again.data());
            const old = await tx.get(legacyRef()),
              now = (old.exists() && legacyCard(old.data())) || { card: S.newCard(random), people: {}, log: [] };
            tx.set(cardRef(), { v: 2, cells: now.card.cells, owners: now.card.owners, special: now.card.special, bets: now.card.bets || Array(now.card.cells.length).fill(0), owed: now.card.owed || {}, owedAt: now.card.owedAt || {}, people: now.people, log: now.log, updatedAt: Date.now() });
            return now;
          });
          if (made) return made;
        }
      } catch (error) {
        console.warn("[sugoroku] card", error);
      }
    return cachedCard() || { card: S.newCard(random), people: {}, log: [] };
  }
  // This player's name and icon (shrunk to 40px) to show on their balls.
  let me = null;
  // The small icon is kept on this device for the picture it was made from, so opening the game
  // does not wait for an image to load and shrink again.
  const iconName = (id) => "aiglish_sugoroku_icon_" + id;
  const avatarOf = (id) => {
    try {
      return localStorage.getItem("core_v4_user_avatar_" + id) || "";
    } catch {
      return "";
    }
  };
  const avatarKey = (avatar) => avatar.length + ":" + avatar.slice(0, 48) + avatar.slice(-48);
  // At once: the name and the icon made before (if the picture has not changed).
  function personNow() {
    const id = api.uid(),
      name = (typeof myName === "string" && myName) || (id === "GUEST-000" ? "ゲスト" : id);
    let icon = "";
    try {
      const saved = JSON.parse(localStorage.getItem(iconName(id)) || "null");
      if (saved && saved.key === avatarKey(avatarOf(id))) icon = saved.i || "";
    } catch {}
    return { n: String(name).slice(0, 24), i: icon };
  }
  async function person() {
    if (me && me.id === api.uid()) return me.value;
    const id = api.uid(),
      value = personNow(),
      avatar = avatarOf(id);
    if (!value.i && (/^data:image\//.test(avatar) || /^https?:/.test(avatar))) {
      value.i = await shrink(avatar, 40);
      try {
        localStorage.setItem(iconName(id), JSON.stringify({ key: avatarKey(avatar), i: value.i }));
      } catch {}
    }
    me = { id, value };
    return value;
  }
  function shrink(src, size) {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = size;
          const side = Math.min(img.naturalWidth, img.naturalHeight);
          canvas.getContext("2d").drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
          resolve(canvas.toDataURL("image/jpeg", 0.7));
        } catch {
          resolve("");
        }
      };
      img.onerror = () => resolve("");
      // A picture that never answers does not hold anything up.
      setTimeout(() => resolve(""), 3000);
      img.src = src;
    });
  }
  // Runs `change(card)` (a model roll or settle) on the newest card and stores the card it
  // returns, with this player in people and only people who still have a ball on it. First this
  // player's part of other players' lines is taken off the card (collected). Lines and jackpots
  // go into the card's log for everybody.
  // On the shared card a failed write throws: nothing is paid or saved, and the player is asked
  // to try again (playing on a card of its own would leave the two apart).
  async function onCard(change) {
    const mine = await person(),
      id = api.uid();
    const keep = (card, people) => {
      const ids = new Set(card.owners);
      const next = Object.fromEntries(Object.entries(people).filter(([k]) => ids.has(k)));
      if (ids.has(id)) next[id] = mine;
      return next;
    };
    const apply = (now) => {
      const got = S.collect(now.card, id),
        out = change(got.card),
        at = Date.now(),
        entries = [];
      S.tidyOwed(out.card, now.card, at);
      for (const e of out.events) {
        if (e.t === "line") entries.push({ t: "bingo", id, n: mine.n, c: e.count, at });
        if (e.t === "jackpot") entries.push({ t: e.kind, id, n: mine.n, c: 1, at });
      }
      out.state.won += got.amount;
      out.state.shared = (out.state.shared || 0) + got.amount;
      return { out, collected: got.amount, people: keep(out.card, now.people), log: entries.length ? (now.log || []).concat(entries).slice(-30) : now.log || [] };
    };
    if (view.online) {
      const attempt = () =>
        window.fbRunTransaction(window.db, async (tx) => {
          const snap = await tx.get(cardRef());
          let now = snap.exists() ? readCard(snap.data()) : null;
          if (!now) {
            // The first roll of the two-card game: the cards are made from the game before.
            const old = snap.exists() ? null : await tx.get(legacyRef());
            now = (old?.exists() && legacyCard(old.data())) || { card: S.newCard(random), people: {}, log: [] };
          }
          const done = apply(now);
          if (!snap.exists() || done.collected || JSON.stringify(done.out.card) !== JSON.stringify(now.card) || done.log !== now.log)
            tx.set(cardRef(), { v: 2, cells: done.out.card.cells, owners: done.out.card.owners, special: done.out.card.special, bets: done.out.card.bets || Array(done.out.card.cells.length).fill(0), owed: done.out.card.owed || {}, owedAt: done.out.card.owedAt || {}, people: done.people, log: done.log, updatedAt: Date.now() });
          return { ...done, before: now };
        });
      // Many players at once can crowd the one card: one more try after a moment before giving up.
      let result;
      try {
        result = await attempt();
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 400 + random(400)));
        result = await attempt();
      }
      keepCard(result.out.card, result.people, result.log);
      // Whatever waited was just taken.
      peek = { id, at: Date.now(), amount: 0 };
      return result;
    }
    const now = cachedCard() || { card: view.card, people: view.people, log: view.log };
    const done = apply(now);
    keepCard(done.out.card, done.people, done.log);
    return { ...done, before: now };
  }
  // What waits for `id` on the shared card (their part of other players' lines), for the casino
  // tab; the cloud is read at most every five minutes.
  let peek = { id: null, at: 0, amount: 0 };
  async function waiting(id) {
    if (!id || id === "GUEST-000" || !window.db || !window.fbDoc || !window.fbGetDoc || window.FirestoreReadGuard?.paused?.()) return 0;
    if (peek.id !== id || Date.now() - peek.at > 300e3)
      try {
        const snap = await window.fbGetDoc(cardRef());
        // (Before the first roll of the two-card game, what is owed is still on the document before.)
        const found = snap.exists() ? readCard(snap.data()) : legacyCard((await window.fbGetDoc(legacyRef())).data?.());
        peek = { id, at: Date.now(), amount: found?.card.owed?.[id] || 0 };
      } catch (error) {
        console.warn("[sugoroku] waiting", error);
      }
    return peek.id === id ? peek.amount : 0;
  }
  // Other players' balls come in while the screen is open.
  function listen() {
    listenHere();
    markHere();
    view.stop?.();
    view.stop = null;
    if (!shared() || typeof window.fbOnSnapshot !== "function") return;
    const target = view;
    try {
      view.stop = window.fbOnSnapshot(cardRef(), (snap) => {
        if (target !== view || !view.body.isConnected) return target.stop?.();
        const found = snap.exists() && readCard(snap.data());
        if (!found) return;
        // While a roll or a game is shown, the card is not swapped under it. The change is not
        // dropped either: the card is read again as soon as the screen is free (see catchUp).
        if (view.busy) return void (view.stale = true);
        showCard(found);
      });
    } catch (error) {
      console.warn("[sugoroku] listen", error);
    }
  }
  // Who else is playing: shared/sugoroku_here holds { [id]: { n, at } }. A player is marked
  // when the screen opens and then with their rolls, at most every 45 seconds, and counts as
  // playing for two minutes after that. Entries older than a day are cleared by whoever writes.
  const HERE_DOC = "sugoroku_here",
    HERE_EVERY = 45e3,
    HERE_FOR = 120e3;
  const hereRef = () => window.fbDoc(window.db, "shared", HERE_DOC);
  function markHere() {
    if (!view || !view.online || !shared() || typeof window.fbSetDoc !== "function") return;
    const now = Date.now();
    if (now - (view.hereAt || 0) < HERE_EVERY) return;
    view.hereAt = now;
    const id = api.uid(),
      mine = { [id]: { n: (view.people[id]?.n || personNow().n || "").slice(0, 24), at: now } };
    if (typeof window.fbDeleteField === "function")
      for (const [other, p] of Object.entries(view.here || {})) if (other !== id && now - p.at > 864e5) mine[other] = window.fbDeleteField();
    Promise.resolve()
      .then(() => window.fbSetDoc(hereRef(), mine, { merge: true }))
      .catch((error) => console.warn("[sugoroku] here", error));
  }
  function cleanHere(data) {
    const out = {};
    if (data && typeof data === "object")
      for (const [id, p] of Object.entries(data).slice(0, 200))
        if (okId(id) && p && typeof p === "object" && Number.isFinite(p.at)) out[id] = { n: String(p.n ?? "").slice(0, 24), at: p.at };
    return out;
  }
  function listenHere() {
    view.stopHere?.();
    view.stopHere = null;
    if (!view.online || !shared() || typeof window.fbOnSnapshot !== "function") return;
    const target = view;
    try {
      view.stopHere = window.fbOnSnapshot(hereRef(), (snap) => {
        if (target !== view || !view.body.isConnected) return target.stopHere?.();
        view.here = cleanHere(snap.exists() ? snap.data() : null);
        paintHere();
      });
    } catch (error) {
      console.warn("[sugoroku] listen here", error);
    }
    // Someone who stops rolling drops off the list after a while, with no write needed.
    const tick = setInterval(() => (target === view && view.body.isConnected ? paintHere() : clearInterval(tick)), 20e3);
  }
  function paintHere() {
    if (!view?.hereEl) return;
    const now = Date.now(),
      me = api.uid(),
      others = Object.entries(view.here || {})
        .filter(([id, p]) => id !== me && now - p.at < HERE_FOR)
        .sort((a, b) => b[1].at - a[1].at);
    view.hereEl.hidden = !others.length;
    view.hereEl.replaceChildren();
    if (!others.length) return;
    view.hereEl.append(node("i", "sg-here-dot"), node("span", "", "いっしょにプレイ中　"));
    for (const [id, p] of others.slice(0, 5)) {
      const who = node("span", "sg-here-who"),
        icon = view.people[id]?.i;
      const face = node("i", "sg-here-face");
      face.style.setProperty("--hue", hue(id));
      if (icon) face.style.backgroundImage = 'url("' + icon + '")';
      else face.textContent = (p.n || "?").trim().slice(0, 1);
      who.append(face, node("span", "", (p.n || "だれか") + "さん"));
      view.hereEl.append(who);
    }
    if (others.length > 5) view.hereEl.append(node("span", "", "ほか" + (others.length - 5) + "人"));
  }
  // Other players' balls that came in while this screen was busy: the card is read once more
  // when it is free, so they show now instead of with somebody's next ball.
  function catchUp() {
    const target = view;
    if (!target || !target.stale || !target.online || !shared()) return;
    target.stale = false;
    window
      .fbGetDoc(cardRef())
      .then((snap) => {
        const found = snap.exists() && readCard(snap.data());
        if (!found || target !== view || !view.body.isConnected) return;
        if (view.busy) return void (view.stale = true);
        showCard(found);
      })
      .catch((error) => console.warn("[sugoroku] catch up", error));
  }
  function showCard(found) {
    const news = found.log.filter((e) => e.at > lastLog() && e.id !== api.uid());
    view.card = found.card;
    view.people = found.people;
    view.log = found.log;
    keepCard(found.card, found.people, found.log);
    paintCard();
    hud();
    // Somebody else's line or jackpot just now.
    const last = news[news.length - 1];
    if (last) say((last.n || "だれか") + "さんが " + logText(last), "is-hot");
    seeLog();
    notify();
    if (found.card.owed?.[api.uid()] > 0) setTimeout(collectNow, last ? 1500 : 0);
  }

  // The newest log entry this screen has shown.
  const lastLog = () => (view?.log || []).reduce((t, e) => Math.max(t, e.at), view?.seen || 0);
  const seeLog = () => view && (view.seen = lastLog());
  const logText = (e) => (e.t === "bingo" ? (e.c === 2 ? "DOUBLE BINGO" : e.c === 3 ? "TRIPLE BINGO" : e.c > 3 ? e.c + " BINGO" : "BINGO") : LOG_NAMES[e.t]);

  // ---- Notices ---------------------------------------------------------------------------
  // What happens on the shared card goes into the お知らせボックス, once each: another player's BINGO or
  // jackpot, and how many lines are one number from done (one notice that is replaced as it changes).
  // Only with points on the shared card; practice chips and a card of your own say nothing.
  function notify() {
    if (!view || view.busy || !view.online || !api.real() || !window.PersonalNotices) return;
    const me = api.uid();
    try {
      const last = (view.log || []).reduce((t, e) => Math.max(t, e.at), 0),
        key = "aiglish_sugoroku_noticed_" + me,
        seen = localStorage.getItem(key);
      // The first time: what is already in the log is old news.
      if (seen === null) localStorage.setItem(key, String(last));
      else {
        const news = (view.log || []).filter((e) => e.at > Number(seen) && e.id !== me).slice(-5);
        for (const e of news)
          window.PersonalNotices.add(me, { id: "sugoroku-log:" + e.id + ":" + e.at, title: (e.n || "だれか") + "さんが " + logText(e), body: "すごろくビンゴ", amount: 0 });
        if (last > Number(seen)) localStorage.setItem(key, String(last));
      }
      const reaches = S.reach(view.card),
        wanted = [...new Set(reaches.map((line) => view.card.cells[S.LINES[line].find((c) => !view.card.owners[c])]))].sort((a, b) => a - b),
        sign = reaches.length + ":" + wanted.join(","),
        signKey = "aiglish_sugoroku_reach_" + me;
      if (localStorage.getItem(signKey) !== sign) {
        const before = localStorage.getItem(signKey);
        localStorage.setItem(signKey, sign);
        if (!reaches.length) {
          // The old "N lines" notice must not stay: replace it (same id) once the reaches are gone.
          if (before && !before.startsWith("0:")) window.PersonalNotices.add(me, { id: "sugoroku:reach", title: "いまリーチ中のラインはありません", body: "すごろくビンゴ", amount: 0 });
        } else
          window.PersonalNotices.add(me, { id: "sugoroku:reach", title: "いま " + reaches.length + " 本リーチ中", body: "あと1つで揃う番号：" + wanted.slice(0, 8).join("・") + (wanted.length > 8 ? "…" : ""), amount: 0 });
      }
    } catch (error) {
      console.warn("[sugoroku] notice", error);
    }
  }

  // ---- Screen ----------------------------------------------------------------------------
  let view = null;
  // The operator opens and closes the game for points play (shared/sugoroku_status: { open }); it is closed
  // until opened, and on a device marked as a tester from the admin tools. Practice chips are never closed.
  async function gateOpen() {
    if (!api.real()) return true;
    try {
      if (localStorage.getItem("aiglish_sugoroku_tester") === "1") return true;
    } catch {}
    // (An "open" answer is kept for five minutes, so opening the game again does not wait for the network.)
    const cacheName = "aiglish_sugoroku_open";
    try {
      if (Date.now() - Number(localStorage.getItem(cacheName)) < 300e3) return true;
    } catch {}
    try {
      const snap = await window.fbGetDoc(window.fbDoc(window.db, "shared", "sugoroku_status")),
        open = snap.exists() && snap.data().open === true;
      try {
        if (open) localStorage.setItem(cacheName, String(Date.now()));
        else localStorage.removeItem(cacheName);
        localStorage.setItem(cacheName + "_known", open ? "1" : "0");
      } catch {}
      return open;
    } catch (error) {
      // The answer could not be read: the last one known holds (before 10.148 the game opened as the test version,
      // on practice chips, and the player's own game seemed gone).
      console.warn("[sugoroku] status", error);
      try {
        const known = localStorage.getItem(cacheName + "_known");
        // (A device that has not kept the answer yet: the time of the last "open" seen, however old, stands for it.)
        return known ? known === "1" : !!localStorage.getItem(cacheName);
      } catch {
        return false;
      }
    }
  }
  async function play(body, wallet) {
    api = wallet;
    // A screen opened before stops here (its listener and its card choice).
    view?.stop?.();
    view?.stopHere?.();
    view?.unsub?.();
    view = null;
    body.replaceChildren(node("p", "cs-hint", "読み込み中…"));
    // (The last visit's test version is forgotten first, so the account is judged as it is.)
    testMode = false;
    api.preview?.(false);
    if (!(await gateOpen())) {
      testMode = true;
      api.preview?.(true);
    }
    if (!body.isConnected) return;
    // The screen comes up at once from what this device kept (the game, the card as last seen,
    // the player's icon); the cloud copies come in behind it (the card through its listener).
    // Only what this device has never seen is waited for.
    bound = { key: saveName(), real: api.real(), id: api.uid() };
    lastSaved = null;
    const id = api.uid(),
      kept = readLocal(),
      cached = shared() ? cachedCard() : null,
      cloudGame = loadCloud();
    const [state, found] = await Promise.all([
      kept ? S.upgrade(kept) : cloudGame.then((remote) => remote || S.newState()),
      cached || loadCard(),
    ]);
    if (!body.isConnected) return;
    // This player's own balls always show their own name and icon.
    found.people = { ...found.people, [id]: me && me.id === id ? me.value : personNow() };
    view = { body, state, card: found.card, people: found.people, log: found.log || [], seen: 0, online: shared(), cost: S.RULES.costs[0], fast: false, hot: false, stale: false };
    // When the screen becomes free, a card change that came in meanwhile is caught up.
    let busy = false;
    Object.defineProperty(view, "busy", {
      get: () => busy,
      set: (value) => {
        busy = !!value;
        if (!busy) setTimeout(notify, 0);
        if (!busy && view?.stale) setTimeout(catchUp, 0);
      },
      enumerable: true,
    });
    const target = view;
    seeLog();
    draw();
    if (testMode) body.prepend(node("p", "sg-testbanner", "テスト版：練習チップで遊びます。ポイントは動きません。"));
    // Opened on practice chips only because the cloud limit has paused the cloud: the player's own game is kept as it was.
    else if (!bound.real && api.uid() !== "GUEST-000" && window.FirestoreReadGuard?.paused?.())
      body.prepend(node("p", "sg-testbanner", "クラウドの利用上限のため、いまは練習チップで表示しています。自分のすごろく（位置・アイテム）は消えていません。5分ほどたってから開き直してください。"));
    listen();
    setTimeout(notify, 0);
    // A game played further on another device takes over, if nothing is going on here.
    let synced = Promise.resolve();
    if (kept) {
      // Until the cloud copy has been compared, no roll starts (it could throw away a purchase made elsewhere).
      view.syncing = true;
      const done = () => {
        if (target !== view) return;
        view.syncing = false;
        hud();
      };
      cloudGame.then(done, done);
      synced = cloudGame.then((remote) => {
        // The copy from another device is newer (every roll, game, mini game, jackpot and item change raises rev): it is
        // taken even when this device's own older copy still holds a game or a mini game, which the other device has
        // already played (before 10.148 that game was kept here and could be played twice).
        if (!remote || target !== view || view.busy || S.revOf(remote) <= S.revOf(view.state)) return;
        view.state = remote;
        save(remote);
        hud();
        place(remote.pos, false);
      }, () => {});
    }
    // Without a listener, the card as last seen is brought up to date once.
    if (cached && view.online && typeof window.fbOnSnapshot !== "function")
      loadCard().then((fresh) => {
        if (target !== view || view.busy) return;
        view.card = fresh.card;
        view.people = { ...fresh.people, [id]: view.people[id] };
        view.log = fresh.log || view.log;
        keepCard(fresh.card, fresh.people, fresh.log);
        paintCard();
        hud();
      });
    // The icon, made once and kept.
    person().then((value) => {
      if (target !== view) return;
      view.people = { ...view.people, [id]: value };
      paintCard();
    });
    // A game, a mini game or a jackpot waiting in this device's copy starts only once the cloud copy has been compared
    // (at most a few seconds): if another device has played it already, that newer copy is what is shown.
    if (state.jpWait?.length || state.bonus?.length || state.pending || state.queue?.length) {
      await Promise.race([synced, new Promise((resolve) => setTimeout(resolve, 8000))]);
      if (target !== view) return;
    }
    if (view.state.jpWait?.length) {
      const left = { state: view.state };
      await payJackpots(left);
      if (view) view.state = left.state;
    }
    if (view?.state.bonus?.length) await bonus();
    // (a game left half way, or the games of a batch still queued, carry on)
    if (view?.state.pending) game();
    else if (view?.state.queue?.length) await playQueue();
    else await collectNow();
  }
  // The squares as laid out now (10.262: laid out again each time the piece passes START), redrawn when that changes.
  function paintKinds() {
    const key = S.layoutOf(view.state);
    if (view.layoutKey === key) return;
    view.layoutKey = key;
    view.squares.forEach((sq, i) => {
      const kind = S.kindAt(i, view.state);
      sq.className = sq.className.replace(/\bis-(start|normal|event|accident|super|blue|red|home)\b/, "is-" + kind);
      sq.lastChild.textContent = SQUARE[kind];
    });
  }
  // One screen, exactly: the card takes the height the other parts leave (they change: the gauge row,
  // the bag, the study hint, who else plays), so its width is measured and set again whenever the
  // layout changes. (The CSS width is only the first guess.)
  let fitFrame = 0;
  function fitCard(again = 0) {
    cancelAnimationFrame(fitFrame);
    const target = view;
    fitFrame = requestAnimationFrame(() => {
      if (!target || target !== view || !view.body?.isConnected) return;
      const dlg = view.body.closest("dialog"),
        wrap = view.cardWrap,
        card = wrap?.querySelector(".sg-card");
      if (!dlg || !wrap || !card || !card.offsetWidth) return;
      // Short screens (about 600px or less) tighten the gaps first.
      dlg.classList.toggle("is-tight", dlg.clientHeight < 620);
      // The card takes the room the rest of the screen leaves, as it is now (the rows that are showing).
      const last = [...view.body.children].filter((el) => !el.hidden && el.offsetParent !== null && el !== view.layer).pop();
      if (!last) return;
      const top = dlg.getBoundingClientRect().top - dlg.scrollTop,
        pad = parseFloat(getComputedStyle(dlg).paddingBottom) || 0,
        bottom = last.getBoundingClientRect().bottom - top + pad,
        room = dlg.clientHeight - bottom;
      const
        ratio = 1, // the card is square (7 × 7 round cells)
        max = view.body.clientWidth,
        next = Math.max(150, Math.min(max, wrap.offsetWidth + room / ratio));
      if (Math.abs(next - wrap.offsetWidth) >= 1) {
        wrap.style.minWidth = "0";
        wrap.style.width = Math.floor(next) + "px";
        // The new width can change other heights a little (line breaks, the tight mode): measure again.
        if (again < 3) fitCard(again + 1);
      }
    });
  }
  window.addEventListener("resize", () => view && fitCard());
  window.addEventListener("orientationchange", () => view && fitCard());
  function draw() {
    const { body, state } = view;
    body.classList.add("sg-body");
    body.closest("dialog")?.classList.add("is-fit");

    const pots = node("div", "sg-pots");
    const help = node("button", "sg-help", "?");
    help.type = "button";
    help.setAttribute("aria-label", "すごろくビンゴの遊び方");
    help.onclick = rules;
    const records = node("button", "sg-help sg-records", "記録");
    records.type = "button";
    records.setAttribute("aria-label", "すごろくビンゴの記録");
    records.onclick = book;
    pots.append(pot("jp", "JACKPOT"), pot("sjp", "SUPER JACKPOT"), records, help);
    view.unsub?.();
    view.unsub = window.CasinoJackpot?.onChange(() => view?.body.isConnected && hud());
    window.CasinoJackpot?.refresh();

    const cardWrap = node("div", "sg-card-wrap");
    // Two cards side by side: swipe (or press the tabs) to turn between them.
    const slider = node("div", "sg-cards-slider");
    view.slider = slider;
    view.cells = [];
    const per = S.CARD * S.CARD;
    for (let b = 0; b < S.CARDS; b++) {
      const card = node("div", "sg-card");
      card.setAttribute("aria-label", "ビンゴカード" + (b + 1));
      for (let i = 0; i < per; i++) {
        const cell = node("div", "sg-cell");
        cell.append(node("span", "", String(view.card.cells[b * per + i])));
        card.append(cell);
        view.cells[b * per + i] = cell;
      }
      slider.append(card);
    }
    const tabs = node("div", "sg-card-tabs");
    view.tabs = [];
    for (let b = 0; b < S.CARDS; b++) {
      const tab = node("button");
      tab.type = "button";
      tab.append(node("i", "sg-tab-reach", ""), node("span", "", "カード" + (b + 1)));
      tab.onclick = () => turnTo(b, true);
      tabs.append(tab);
      view.tabs.push(tab);
    }
    view.special = node("span", "sg-special");
    tabs.append(view.special);
    slider.addEventListener("scroll", () => {
      clearTimeout(view.scrollTimer);
      view.scrollTimer = setTimeout(syncTabs, 90);
    });
    view.say = node("p", "sg-say");
    view.layoutKey = "";
    view.say.setAttribute("role", "status");
    view.cardWrap = cardWrap;
    cardWrap.append(tabs, slider, view.say);

    const board = node("div", "sg-boardrow");
    view.die = cube();
    const track = node("div", "sg-track");
    const lane = node("div", "sg-lane");
    view.squares = Array.from({ length: S.SIZE }, (_, i) => {
      const kind = S.kindAt(i, view.state),
        sq = node("div", "sg-sq is-" + kind);
      sq.append(node("small", "", String(i)), node("b", "", SQUARE[kind]));
      sq.setAttribute("role", "button");
      sq.tabIndex = 0;
      sq.setAttribute("aria-label", i + "番のマス");
      sq.onclick = () => squareTip(i);
      sq.onkeydown = (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), squareTip(i));
      lane.append(sq);
      return sq;
    });
    view.piece = node("i", "sg-piece");
    lane.append(view.piece);
    track.append(lane);
    view.track = track;
    view.lane = lane;
    board.append(view.die.box, track);
    board.onclick = () => view.busy && skipNow();
    cardWrap.onclick = board.onclick;
    // スキップ (10.262): the same as a tap on the board, shown while a roll plays (the result is already decided).
    view.skip = node("button", "sg-skip", "スキップ ▶▶");
    view.skip.type = "button";
    view.skip.dataset.sgSkip = "";
    view.skip.hidden = true;
    view.skip.onclick = (e) => {
      e.stopPropagation();
      if (view.busy) skipNow();
      view.skip.hidden = true;
    };


    view.armed = { ids: [], face: 0 };
    view.itemBar = node("div", "sg-items");
    view.facePick = node("div", "sg-faces");
    view.facePick.hidden = true;
    view.info = node("p", "sg-status");
    // The status line and, while ガード lasts, its badge share one row (no extra height).
    view.statusRow = node("div", "sg-statusrow");
    // The player's balls on the card and the ball gauge (10.262).
    view.gaugeEl = node("p", "sg-gauge");
    view.statusRow.append(view.info, view.gaugeEl);
    view.hereEl = node("p", "sg-here");
    view.hereEl.hidden = true;
    view.hereEl.setAttribute("aria-label", "いっしょにプレイ中の人");

    const controls = node("div", "sg-controls");
    // One fixed bet for everybody.
    view.go = node("button", "sg-go", "サイコロを振る");
    view.go.type = "button";
    view.go.dataset.sgRoll = "";
    view.go.onclick = () => roll();
    view.batchBtn = node("button", "sg-batch", "まとめて");
    view.batchBtn.type = "button";
    view.batchBtn.dataset.sgBatch = "open";
    view.batchBtn.setAttribute("aria-label", "まとめて振る");
    view.batchBtn.onclick = () => batchPicker();
    controls.append(view.go, view.batchBtn);
    view.studyEl = node("p", "sg-study");
    view.studyEl.hidden = true;

    view.layer = node("div", "sg-layer");
    view.layer.hidden = true;
    body.replaceChildren(pots, view.hereEl, cardWrap, board, view.statusRow, view.itemBar, view.facePick, controls, view.studyEl, view.layer, view.skip);
    paintCard();
    paintHere();
    hud();
    place(state.pos, false);
  }
  function pot(kind, name) {
    const box = node("div", "sg-pot is-" + kind);
    box.dataset.pot = kind;
    box.append(node("small", "", name), node("b", ""));
    return box;
  }
  function rules() {
    if (view.busy) return;
    const layer = view.layer;
    layer.className = "sg-layer";
    layer.hidden = false;
    const box = node("div", "sg-sheet");
    box.append(node("p", "sg-sheet-title", "すごろくビンゴの遊び方"));
    const list = node("ul");
    for (const text of RULES_TEXT) list.append(node("li", "", text));
    const close = node("button", "sg-game-btn", "閉じる");
    close.type = "button";
    close.onclick = () => (layer.hidden = true);
    box.append(list, close);
    layer.replaceChildren(box);
  }
  // 記録: this player's own numbers, then the latest lines and jackpots of everybody.
  function book() {
    if (view.busy) return;
    const { state } = view,
      layer = view.layer;
    layer.className = "sg-layer";
    layer.hidden = false;
    const box = node("div", "sg-sheet sg-book");
    box.append(node("p", "sg-sheet-title", "記録"));
    const mine = node("dl", "sg-stats");
    const net = state.won - state.bet;
    for (const [k, v] of [
      ["振った回数", fmt(state.rolls) + "回"],
      ["賭けた合計", fmt(state.bet) + api.unit()],
      ["戻った合計", fmt(state.won) + api.unit()],
      ["収支", (net > 0 ? "+" : net < 0 ? "−" : "±") + fmt(Math.abs(net)) + api.unit()],
      ["ボール", fmt(state.balls) + "個"],
      ["ビンゴ", fmt(state.bingos) + "列"],
      ["1回の最高", fmt(state.best) + api.unit()],
      ["連打の最高", fmt(state.taps || 0) + "回"],
      ["ほかの人のビンゴの分け前", fmt(state.shared) + api.unit()],
      ["JACKPOT / SUPER", (state.jps || 0) + "回 / " + (state.sjps || 0) + "回"],
    ]) {
      const row = node("div", "");
      row.append(node("dt", "", k), node("dd", "", v));
      mine.append(row);
    }
    const recent = node("ol", "sg-log");
    recent.setAttribute("aria-label", "みんなの最近の記録");
    const when = (at) => new Date(at).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
    for (const e of view.log.slice().reverse()) {
      const li = node("li", "is-" + e.t);
      li.append(node("time", "", when(e.at)), node("span", "", (e.id === api.uid() ? "あなた" : (e.n || "だれか") + "さん") + "　" + logText(e)));
      recent.append(li);
    }
    if (!view.log.length) recent.append(node("li", "sg-log-empty", "まだありません"));
    const close = node("button", "sg-game-btn", "閉じる");
    close.type = "button";
    close.onclick = () => (layer.hidden = true);
    box.append(mine, node("p", "sg-book-title", "みんなの最近の記録"), recent, close);
    layer.replaceChildren(box);
  }
  // Which card is in view, and turning to one (by the tabs, a swipe, or the ball that just landed).
  const cardOf = (cell) => Math.floor(cell / (S.CARD * S.CARD));
  function currentCard() {
    const w = view.slider?.clientWidth || 1;
    return Math.max(0, Math.min(S.CARDS - 1, Math.round((view.slider?.scrollLeft || 0) / w)));
  }
  function syncTabs() {
    if (!view?.tabs) return;
    const now = currentCard();
    view.tabs.forEach((tab, b) => tab.setAttribute("aria-pressed", String(b === now)));
  }
  function turnTo(b, smooth) {
    if (!view?.slider || currentCard() === b) return syncTabs();
    const w = view.slider.clientWidth;
    view.slider.scrollTo({ left: b * w, behavior: smooth && !calm() ? "smooth" : "auto" });
    view.tabs?.forEach((tab, i) => tab.setAttribute("aria-pressed", String(i === b)));
  }
  // Each cell: its number, or the ball of whoever opened it — their icon, or their initial on a
  // colour of their own — with this player's balls ringed in gold.
  function paintCard() {
    const id = api.uid();
    view.cells.forEach((cell, i) => {
      const owner = view.card.owners[i],
        who = owner && view.people[owner];
      cell.classList.toggle("is-on", !!owner);
      cell.classList.toggle("is-mine", owner === id);
      cell.style.backgroundImage = who?.i ? 'url("' + who.i + '")' : "";
      cell.style.setProperty("--hue", hue(owner));
      cell.title = owner ? (who?.n || "だれか") + "のボール（" + view.card.cells[i] + "）" : "";
      cell.firstChild.textContent = String(view.card.cells[i]);
      cell.dataset.initial = owner && !who?.i ? (who?.n || "?").trim().slice(0, 1) : "";
      cell.classList.toggle("has-icon", !!who?.i);
    });
  }
  // The bag: each kind held with a count ×n (tap one to use it on the next roll).
  function paintItems() {
    if (!view.itemBar) return;
    const held = S.itemsOf(view.state),
      counts = {};
    for (const id of held) counts[id] = (counts[id] || 0) + 1;
    view.armed.ids = view.armed.ids.filter((id) => counts[id]);
    if (!view.armed.ids.includes("exact")) view.armed.face = 0;
    const locked = view.busy || gameWaits(view.state);
    view.itemBar.replaceChildren();
    const kinds = Object.keys(ITEM_INFO).filter((id) => counts[id]);
    // No items: no row at all (the card gets the room).
    view.itemBar.hidden = !kinds.length;
    for (const id of kinds) {
      const b = node("button", "sg-item");
      b.type = "button";
      b.append(itemIcon(id), node("span", "", "×" + counts[id]));
      b.setAttribute("aria-label", ITEM_INFO[id].n + " ×" + counts[id]);
      b.disabled = locked;
      b.dataset.item = id;
      b.title = ITEM_INFO[id].d;
      if (id === "guard") {
        // ガード is spent on a minus (asked when one comes), not chosen before the roll.
        b.classList.add("is-passive");
        b.onclick = () => say("ガードは、マイナスが出たときに使えます", "is-ball");
      } else {
        b.setAttribute("aria-pressed", String(view.armed.ids.includes(id)));
        b.onclick = () => arm(id);
      }
      view.itemBar.append(b);
    }
    view.facePick.hidden = !view.armed.ids.includes("exact");
    view.facePick.replaceChildren();
    if (!view.facePick.hidden)
      for (let f = 1; f <= 6; f++) {
        const b = node("button", "", String(f));
        b.type = "button";
        b.disabled = locked;
        b.setAttribute("aria-pressed", String(view.armed.face === f));
        b.setAttribute("aria-label", "出目 " + f);
        b.onclick = () => {
          view.armed.face = f;
          hud();
        };
        view.facePick.append(b);
      }
    fitCard();
  }
  function arm(id) {
    if (view.busy || gameWaits(view.state)) return;
    const ids = view.armed.ids;
    if (ids.includes(id)) view.armed.ids = ids.filter((x) => x !== id);
    else {
      // The three ways of moving (ダブル, トリプル, ぴったり) do not go together: choosing one drops the others.
      // 倍がけ goes alone (10.262): choosing it drops the others, choosing another drops it.
      const MOVES = ["dice2", "dice3", "exact"];
      view.armed.ids = id === "x2" ? ["x2"] : [...ids.filter((x) => x !== "x2" && !(MOVES.includes(id) && MOVES.includes(x))), id];
      if (id === "x2") say("倍がけ：ほかのアイテムとガードは使えません", "is-ball");
    }
    hud();
  }
  const useNow = () => ({ items: view.armed.ids.slice(), ...(view.armed.ids.includes("exact") ? { face: view.armed.face } : {}) });
  const hue = (id) => [...String(id || "")].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  function hud() {
    const { state } = view;
    const pots = window.CasinoJackpot?.amounts() || { jp: 0, sjp: 0 };
    for (const kind of ["jp", "sjp"]) view.body.querySelector('[data-pot="' + kind + '"] b').textContent = fmt(pots[kind]) + "pt";
    const reaches = S.reach(view.card),
      reach = new Set(reaches.flatMap((line) => S.LINES[line]));
    view.cells.forEach((cell, i) => cell.classList.toggle("is-reach", !view.card.owners[i] && reach.has(i)));
    // Reaches per card on the tabs (the card not in view may be the one waiting), and the special number.
    const perCard = Array(S.CARDS).fill(0);
    for (const line of reaches) perCard[cardOf(S.LINES[line][0])]++;
    view.tabs?.forEach((tab, b) => {
      tab.firstChild.textContent = perCard[b] ? "リーチ" + perCard[b] : "";
      tab.classList.toggle("has-reach", perCard[b] > 0);
    });
    syncTabs();
    if (view.special) view.special.textContent = "★ " + view.card.special;
    // The more lines wait on one number, the warmer the card.
    view.cardWrap.style.setProperty("--heat", String(Math.min(reaches.length, 6)));
    view.cardWrap.classList.toggle("is-warm", reaches.length > 0);
    const wanted = [...new Set(reaches.map((line) => view.card.cells[S.LINES[line].find((c) => !view.card.owners[c])]))].sort((a, b) => a - b);
    view.info.replaceChildren(
      node("span", "", "リーチ "),
      node("b", "", String(reaches.length)),
      ...(wanted.length ? [node("span", "sg-wanted", "（" + wanted.slice(0, 4).join("・") + (wanted.length > 4 ? "…" : "") + "）")] : []),
      node("span", "", "　ビンゴ "),
      node("b", "", (state.bingos || 0) + "回"),
      ...(view.online ? [] : [node("span", "sg-alone", "　自分だけのカード")]),
    );
    // Out of practice chips: the button fills them up again instead.
    const short = api.balance() < view.cost,
      refill = short && !api.real() && !!api.resetPractice,
      // On points, today's bets are limited by today's study (see Casino.allowance).
      study = !short && api.real() && !!api.allowance && api.allowance() < view.cost;
    if (view.gaugeEl) {
      const mine = view.card.owners.filter((o) => o && o === api.uid()).length,
        g = Math.max(0, Math.min(S.RULES.gaugeMax, Number(state.gauge) || 0)),
        bar = node("i", "sg-gauge-bar");
      bar.style.setProperty("--g", String(g / S.RULES.gaugeMax));
      view.gaugeEl.replaceChildren(node("span", "", "自分のボール "), node("b", "", mine + "個"), node("span", "", "　ゲージ"), bar, node("b", "", g + "/" + S.RULES.gaugeMax));
      view.gaugeEl.classList.toggle("is-full", g >= S.RULES.gaugeMax);
      view.gaugeEl.title = "もう開いている番号が出るとたまります。満タンになると、次のボールは必ず空いている番号に入ります";
    }
    if (view.skip && !view.busy) view.skip.hidden = true;
    paintItems();
    paintKinds();
    fitCard();
    const needFace = view.armed.ids.includes("exact") && !view.armed.face;
    view.go.disabled = view.busy || !!view.syncing || (short && !refill) || study || gameWaits(state) || needFace;
    view.go.textContent = refill
      ? "練習チップを" + fmt(api.practiceStart) + "枚に戻す"
      : short
        ? api.real()
          ? "ポイントが足りません"
          : "チップが足りません"
        : view.busy
          ? "…"
          : study
            ? "勉強すると振れます"
            : needFace
              ? "出目を選んでください"
              : "サイコロを振る";
    view.go.title = study ? api.studyHint(view.cost) : "";
    // まとめて: at least two rolls must be possible.
    view.batchBtn.disabled = view.go.disabled || short || study || !!state.bonus?.length || batchMax() < 2;
    if (view.studyEl) {
      view.studyEl.hidden = !api.real() || !api.allowance;
      if (!view.studyEl.hidden) view.studyEl.textContent = study ? api.studyHint(view.cost) : "今日あと " + fmt(api.allowance()) + "pt（" + Math.floor(api.allowance() / view.cost) + "回）振れます";
    }
  }
  // The piece sits on its square; the strip slides so the piece stays a little left of centre.
  // Tapping a square tells how many squares it is from the piece, and what kind it is (not during a roll:
  // a tap there skips to the end of it).
  const KIND_NAMES = { start: "START（通るとボールが出ます）", normal: "ルーレットマス", event: "★ラッキールーレット", accident: "！赤ルーレット", super: "！！マス", blue: "＋マス（ポイントがもらえる）", red: "−マス（ポイントが引かれる）", home: "↩マス（STARTに戻る）" };
  function squareTip(i) {
    if (!view || view.busy) return;
    const sq = view.squares[i],
      away = (i - view.state.pos + S.SIZE) % S.SIZE;
    view.tip?.remove();
    clearTimeout(view.tipTimer);
    const tip = node("div", "sg-tip");
    tip.append(node("b", "", away ? "あと" + away + "マス" : "いまここ"), node("small", "", KIND_NAMES[S.kindAt(i, view.state)]));
    tip.style.left = sq.offsetLeft + sq.offsetWidth / 2 + "px";
    view.lane.append(tip);
    view.tip = tip;
    view.tipTimer = setTimeout(() => tip.remove(), 2600);
  }
  function place(pos, smooth = true) {
    view.squares.forEach((sq, i) => sq.classList.toggle("is-here", i === pos));
    const sq = view.squares[pos];
    view.piece.style.transform = "translateX(" + (sq.offsetLeft + sq.offsetWidth / 2) + "px)";
    view.piece.classList.remove("is-hop");
    if (smooth && pace() === 1) {
      void view.piece.offsetWidth;
      view.piece.classList.add("is-hop");
    }
    const left = sq.offsetLeft - view.track.clientWidth * 0.35;
    view.track.scrollTo?.({ left, behavior: smooth && pace() === 1 ? "smooth" : "auto" });
  }

  // ---- The die: a cube that tumbles and lands on its number --------------------------------
  const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
  // Which way the cube turns to show each number at the front.
  const FACE = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 5: [-90, 0], 2: [90, 0] };
  function cube() {
    const box = node("div", "sg-dice3d"),
      body = node("div", "sg-cube");
    box.setAttribute("aria-hidden", "true");
    for (const [v, side] of [[1, "front"], [6, "back"], [3, "right"], [4, "left"], [5, "top"], [2, "bottom"]]) {
      const face = node("div", "sg-face is-" + side + (v === 1 ? " is-one" : ""));
      for (let i = 1; i <= 9; i++) face.append(node("i", PIPS[v].includes(i) ? "is-on" : ""));
      body.append(face);
    }
    box.append(body, node("span", "sg-shadow"));
    let turn = [0, 0];
    return {
      box,
      // Shaken in the hand from the press until the result is known.
      shake() {
        if (pace()) box.classList.add("is-shaking");
      },
      stop() {
        box.classList.remove("is-shaking");
      },
      async roll(value) {
        box.classList.remove("is-shaking");
        const [x, y] = FACE[value],
          quick = !pace();
        // Whole extra turns so it tumbles, then the face for the number.
        turn = [turn[0] - (turn[0] % 360) + 720 + x, turn[1] - (turn[1] % 360) + 720 + y];
        body.style.transition = quick ? "none" : "transform " + 1000 * pace() + "ms cubic-bezier(.2,.75,.25,1)";
        box.classList.remove("is-rolling");
        void box.offsetWidth;
        if (!quick) box.classList.add("is-rolling");
        body.style.transform = "rotateX(" + turn[0] + "deg) rotateY(" + turn[1] + "deg)";
        await wait(1050);
      },
    };
  }

  // ---- A roll ----------------------------------------------------------------------------
  // How long things take: skipped (reduced motion, or a tap to skip), or in full.
  const pace = () => (calm() || view?.fast ? 0 : 1);
  // Every wait can be cut short: a skip ends the ones running now too (10.263; before, only the later ones were quick).
  const waits = new Set();
  const wait = (ms) =>
    new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        waits.delete(done);
        resolve();
      };
      const timer = setTimeout(done, pace() ? ms * pace() : Math.min(ms, 20));
      waits.add(done);
    });
  // A skip (the スキップ button or a tap on the board): what plays now jumps to its end (the wheel or the reel shows where
  // it stops at once, as the class drops their transitions), and the rest of the roll goes quickly.
  function skipNow() {
    if (!view) return;
    view.fast = true;
    view.body.classList.add("is-skip");
    for (const done of [...waits]) done();
  }
  // A roll (or a game's end) moves the wallet once: what came back (with any part of other
  // players' lines collected) less the bet. An accident can take more than there is: with points
  // the rest is owed to the casino (a 請求 in ポイントの貸し借り); on practice chips it stops at 0.
  function pay(out, cost) {
    if (bound && !sameMode()) return void freeze();
    const net = (out.collected || 0) + out.gain - cost,
      have = api.balance();
    // A part of other players' lines, with points: a notice in the お知らせボックス.
    if (out.collected > 0 && api.real()) {
      try {
        window.PersonalNotices?.add(api.uid(), {
          id: "sugoroku:" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          title: "ほかの人のビンゴの分け前 +" + fmt(out.collected) + "pt",
          body: "すごろくビンゴで、ほかの人のラインの分け前が届きました。",
          amount: out.collected,
        });
      } catch (error) {
        console.warn("[sugoroku] notice", error);
      }
    }
    api.round("sugoroku").net(Math.max(net, -have), cost);
    if (-net > have && api.real())
      Promise.resolve(window.PointLoans?.owe?.(-net - have, "すごろくビンゴのアクシデント")).catch((error) => console.warn("[sugoroku] debt", error));
  }
  // Jackpots waiting in out.state: with points each is taken from the casino's pot and paid (and
  // stays waiting if the network fails); in the preview it is only shown. The amounts go onto
  // the jackpot events, in order, for the show.
  async function payJackpots(out) {
    const shows = (out.events || []).filter((e) => e.t === "jackpot");
    while (out.state.jpWait?.length) {
      const kind = out.state.jpWait[0];
      let amount = window.CasinoJackpot?.amounts()[kind] || 0;
      if (bound && !sameMode()) return void freeze();
      if (api.real()) {
        try {
          amount = await window.CasinoJackpot.win(kind, { id: api.uid(), n: (await person()).n });
        } catch (error) {
          console.warn("[sugoroku] jackpot", error);
          say("ジャックポットは通信できたときに受け取ります", "is-loss");
          return;
        }
        api.round("sugoroku-jackpot").pay(amount);
      }
      // 10.262: a jackpot paid counts in 戻った合計 and 収支 of 記録 (it did not before).
      out.state = { ...out.state, jpWait: out.state.jpWait.slice(1), ...(api.real() ? { won: (Number(out.state.won) || 0) + amount, best: Math.max(Number(out.state.best) || 0, amount) } : {}) };
      save(out.state);
      const show = shows.shift();
      if (show) show.amount = amount;
    }
  }
  // The question when a minus comes and a ガード is in the bag: use it (once) or not.
  function askGuard(minus) {
    if (view.skip) view.skip.hidden = true;
    return new Promise((resolve) => {
      const layer = view.layer;
      layer.className = "sg-layer is-game is-ask";
      layer.hidden = false;
      const what = minus.amount ? "−" + fmt(minus.amount) + api.unit() : minus.back ? minus.back + "マス戻る" : minus.start ? "STARTに戻る" : minus.balls ? "自分のボールが全部消える" : minus.items ? "アイテムが全部消える" : "マイナス";
      const box = node("div", "sg-game");
      box.append(node("p", "sg-wheel-title", "ガードを使う？"), node("p", "sg-ask-what", what), node("p", "sg-game-rule", "ガードは必ず効くとは限りません（使うと1個減ります）"));
      const row = node("div", "sg-game-actions"),
        yes = node("button", "sg-game-btn", "使う（残り" + S.itemsOf(view.state).filter((id) => id === "guard").length + "個）"),
        no = node("button", "sg-game-btn", "使わない");
      for (const [b, data, value] of [[yes, "guard-yes", true], [no, "guard-no", false]]) {
        b.type = "button";
        b.dataset.sgGame = data;
        b.onclick = () => {
          layer.hidden = true;
          resolve(value);
        };
        row.append(b);
      }
      box.append(row);
      layer.replaceChildren(box);
    });
  }
  // ---- まとめて振る -------------------------------------------------------------------------
  // Many rolls at once: items are not used, the ガード goes on a big minus by itself, everything that can be quick is
  // (a roll that makes a line or a jackpot is still shown in full), and the mini games and event games that come up
  // are kept and played one after another at the end. Every roll is paid and saved as a single one is.
  const BATCH_MAX = 20;
  // How many rolls can be asked for: what is in the wallet and, on points, what today's study allows.
  function batchMax() {
    const cost = view.cost,
      afford = Math.floor(api.balance() / cost),
      allow = api.real() && api.allowance ? Math.floor(api.allowance() / cost) : Infinity;
    return Math.max(0, Math.min(BATCH_MAX, afford, allow));
  }
  function batchPicker() {
    if (!view || view.busy || gameWaits(view.state) || view.state.bonus?.length) return;
    const max = batchMax();
    if (max < 2) return;
    const layer = view.layer;
    layer.className = "sg-layer is-game is-batch";
    layer.hidden = false;
    let count = Math.min(5, max);
    const box = node("div", "sg-game");
    box.append(
      node("p", "sg-wheel-title", "まとめて振る"),
      node("p", "sg-game-rule", "サイコロとルーレットを、まとめて進めます。ミニゲームとカードゲームは、振り終わったあとに続けて遊べます。アイテムは使いません。ガードは、大きいマイナス（賭けの4倍以上など）のときだけ自動で使います。"),
    );
    const num = node("output", "sg-batch-num", count + "回");
    const range = node("input");
    Object.assign(range, { type: "range", min: 1, max, step: 1, value: count });
    range.setAttribute("aria-label", "振る回数");
    const total = node("p", "sg-game-rule sg-batch-total", "");
    const set = (n) => {
      count = Math.max(1, Math.min(max, Math.round(n)));
      range.value = String(count);
      num.textContent = count + "回";
      total.textContent = "賭け 合計 " + fmt(count * view.cost) + api.unit() + "（最大 " + max + "回）";
    };
    const step = (text, label, d) => {
      const b = node("button", "sg-game-btn sg-batch-step", text);
      b.type = "button";
      b.setAttribute("aria-label", label);
      b.dataset.sgBatch = d > 0 ? "plus" : "minus";
      b.onclick = () => set(count + d);
      return b;
    };
    range.oninput = () => set(Number(range.value));
    const row = node("div", "sg-batch-row");
    row.append(step("−", "1回へらす", -1), num, step("＋", "1回ふやす", 1));
    const quick = node("div", "sg-game-actions");
    for (const n of [5, 10, max]) {
      if (n > max || (n === max && (max === 5 || max === 10))) continue;
      const b = node("button", "sg-game-btn", n === max ? "最大 " + n : String(n));
      b.type = "button";
      b.onclick = () => set(n);
      quick.append(b);
    }
    const go = node("button", "sg-game-btn sg-batch-go", "振る");
    go.type = "button";
    go.dataset.sgBatch = "go";
    go.onclick = () => {
      layer.hidden = true;
      rollMany(count);
    };
    const cancel = node("button", "sg-game-btn", "やめる");
    cancel.type = "button";
    cancel.dataset.sgBatch = "cancel";
    cancel.onclick = () => (layer.hidden = true);
    const actions = node("div", "sg-game-actions");
    actions.append(go, cancel);
    set(count);
    box.append(row, range, ...(quick.children.length ? [quick] : []), total, actions);
    layer.replaceChildren(box);
  }
  async function rollMany(count) {
    const target = view;
    if (!view || view.busy || gameWaits(view.state) || view.state.bonus?.length) return;
    const cost = view.cost,
      first = view.state,
      money0 = api.balance(),
      opts = { batch: true },
      info = { rolls: 0, stopped: "" };
    view.batching = true;
    try {
      for (let i = 0; i < count && view === target; i++) {
        // Every roll looks again at what is left: an accident can take more than the bet, and the games waiting may
        // still lose (a double, a ×3): a bet's worth twice over is kept back for each of them.
        const hold = 2 * cost * (view.state.queue?.length || 0);
        if (api.balance() < cost + hold) {
          info.stopped = (api.real() ? "ポイント" : "チップ") + "が足りなくなったので止めました";
          break;
        }
        if (api.real() && api.allowance && api.allowance() < cost) {
          info.stopped = "今日の勉強で賭けられる分を使い切ったので止めました";
          break;
        }
        if (!(await roll(opts))) {
          info.stopped = "通信できなかったので止めました";
          break;
        }
        info.rolls++;
        // A jackpot that could not be paid yet stays waiting: no more rolls until it is (it is tried again on opening).
        if (view?.state.jpWait?.length) {
          info.stopped = "ジャックポットの受け取りを待っているので止めました";
          break;
        }
      }
    } finally {
      if (view === target) {
        view.batching = false;
        view.fast = false;
        view.body.classList.remove("is-skip");
      }
    }
    if (view !== target) return;
    if (!info.rolls) {
      hud();
      return say(info.stopped || "振れませんでした", "is-loss");
    }
    info.guarded = opts.guarded || 0;
    await batchSummary(first, view.state, info, api.balance() - money0);
    if (view !== target) return;
    // Mini games first, then the event games (each as one waiting on its own: a game of this batch is never skipped).
    if (view.state.bonus?.length) await bonus();
    await playQueue();
  }
  function batchSummary(first, after, info, net) {
    return new Promise((resolve) => {
      const layer = view.layer;
      layer.className = "sg-layer is-game is-batch";
      layer.hidden = false;
      const box = node("div", "sg-game");
      box.append(node("p", "sg-wheel-title", info.rolls + "回 振りました"));
      const list = node("div", "sg-batch-list");
      const line = (label, value, cls) => {
        const r = node("p", "sg-batch-line" + (cls ? " " + cls : ""));
        r.append(node("span", "", label), node("b", "", value));
        list.append(r);
      };
      line("合計", (net >= 0 ? "+" : "−") + fmt(Math.abs(net)) + api.unit(), net >= 0 ? "is-gain" : "is-loss");
      const bingos = (after.bingos || 0) - (first.bingos || 0),
        jp = (after.jps || 0) - (first.jps || 0),
        sjp = (after.sjps || 0) - (first.sjps || 0);
      if (bingos > 0) line("ビンゴ", bingos + "列", "is-hot");
      if (jp > 0) line("JACKPOT", jp + "回", "is-hot");
      if (sjp > 0) line("SUPER JACKPOT", sjp + "回", "is-hot");
      if (info.guarded) line("ガードを使った", info.guarded + "回");
      const minis = after.bonus?.length || 0,
        games = after.queue?.length || 0;
      if (minis) line("ミニゲーム", minis + "回 待っています");
      if (games) line("カードゲーム", games + "回 待っています");
      box.append(list);
      if (info.stopped) box.append(node("p", "sg-game-rule", info.stopped));
      const next = node("button", "sg-game-btn", minis + games ? "続けて遊ぶ" : "閉じる");
      next.type = "button";
      next.dataset.sgBatch = "next";
      next.onclick = () => {
        layer.hidden = true;
        resolve();
      };
      const actions = node("div", "sg-game-actions");
      actions.append(next);
      box.append(actions);
      layer.replaceChildren(box);
      hud();
    });
  }
  // A game is waiting to be played: the one on the screen, or the event games of a batch still queued.
  const gameWaits = (state) => !!state.pending || !!state.queue?.length;
  // A roll, or one roll of a batch (opts.batch: no items, the ガード is spent by itself on a big minus, the shown
  // part is quick, and the games that would start are left in the queue). Resolves true when a roll was made.
  async function roll(opts = {}) {
    const batch = opts.batch === true;
    if (!view.busy && api.balance() < view.cost && !api.real() && api.resetPractice) {
      api.resetPractice();
      hud();
      return false;
    }
    // (in a batch the games it has queued so far do not stop the next roll)
    if (view.busy || (batch ? view.state.pending : gameWaits(view.state)) || api.balance() < view.cost) return false;
    if (api.real() && api.allowance && api.allowance() < view.cost) {
      hud();
      return false;
    }
    // Points play turned on or off while the screen was open (the cloud limit): this game belongs to the other one.
    if (bound && !sameMode()) {
      freeze();
      return false;
    }
    const cost = view.cost,
      state = view.state,
      me = api.uid();
    const use = batch ? { items: [], batch: true } : useNow();
    // Worked out at once on the card as last seen. Most rolls draw no ball and leave the card
    // alone, so they need no cloud round trip; a ball (or a part waiting for this player) does.
    // (A roll the rules refuse, e.g. two ways of moving, stops here and nothing is spent.)
    const tape = [];
    let local;
    try {
      local = S.roll(state, view.card, cost, recorder(tape), me, use);
    } catch (error) {
      console.warn("[sugoroku] roll refused", error);
      if (!batch) view.armed = { ids: [], face: 0 };
      hud();
      say("そのアイテムの組み合わせでは振れません。選び直してください", "is-loss");
      return false;
    }
    if (!batch) view.armed = { ids: [], face: 0 };
    view.busy = true;
    hud();
    markHere();
    view.die.shake();
    let preCount = 0,
      liveEarly = { ...state, stake: state.stake + cost };
    // A minus came and a ガード is held: the roll is shown up to the wheel's result, then the player chooses.
    // (Choosing "use" works the same roll out again with the same draws: everything before the minus is the same.)
    // (not with 倍がけ: it goes alone, ガード included)
    const minusAt = S.itemsOf(state).includes("guard") && !use.items.includes("x2") ? local.events.findIndex((e) => e.t === "minus") : -1;
    if (minusAt >= 0 && batch) {
      // In a batch nobody is asked: the ガード is spent on a big minus (4 times the bet or more, the player's own balls or
      // items lost) and kept for the small ones, the same draws worked out again with it.
      const m = local.events[minusAt];
      if ((m.amount || 0) >= 4 * cost || m.balls || m.items) {
        use.guard = true;
        local = S.roll(state, view.card, cost, extend(tape), me, use);
        opts.guarded = (opts.guarded || 0) + 1;
      }
    } else if (minusAt >= 0) {
      const ballFirst = local.events.slice(0, minusAt).some((e) => e.t === "ball");
      preCount = ballFirst ? 0 : minusAt;
      if (preCount) {
        view.fast = false;
        view.body.classList.remove("is-skip");
        view.hot = false;
        view.body.classList.add("is-spinning");
        view.state = liveEarly;
        await show(local.events.slice(0, preCount), liveEarly);
      }
      if (await askGuard(local.events[minusAt])) {
        use.guard = true;
        local = S.roll(state, view.card, cost, extend(tape), me, use);
      }
    }
    // A ball, or anything else that changes the card (ボール消 takes the player's own balls off), goes to the shared
    // card. Before 10.145 only a ball did: the balls cleared by the super accident stayed on everyone else's card.
    const touches = local.events.some((e) => e.t === "ball" || e.t === "reset") || S.cardTouched(view.card, local.card) || view.card.owed?.[me] > 0;
    let result,
      shownEarly = preCount,
      early = null;
    if (view.online && !touches) result = { out: local, collected: 0, people: view.people, log: view.log, before: { card: view.card, people: view.people, log: view.log } };
    else {
      // While the cloud answers, what does not depend on the card plays already: the same draws
      // give the same die, steps and wheels up to the first ball, so the die lands at once.
      const k = local.events.findIndex((e) => e.t === "ball");
      shownEarly = Math.max(preCount, k < 0 ? local.events.length : k);
      view.fast = batch;
      view.body.classList.remove("is-skip");
      view.hot = false;
      view.body.classList.add("is-spinning");
      view.state = liveEarly;
      early = show(local.events.slice(preCount, shownEarly), liveEarly);
      try {
        result = await onCard((card) => S.roll(state, card, cost, replay(tape), me, use));
      } catch (error) {
        console.warn("[sugoroku] roll", error);
        await early;
        view.die.stop();
        view.state = state;
        view.busy = false;
        view.body.classList.remove("is-spinning");
        place(state.pos, false);
        hud();
        say("通信できませんでした。もう一度振ってください", "is-loss");
        return false;
      }
      await early;
    }
    const { out, before, people, collected } = result;
    out.collected = collected;
    save(out.state);
    pay(out, cost);
    // A roll that makes a line or a jackpot is shown in full, the others of a batch go by quickly.
    if (batch) view.fast = !out.events.some((e) => e.t === "line" || e.t === "jackpot");
    await payJackpots(out);
    if (collected) out.events.push({ t: "share", amount: collected });
    await run(out, liveEarly, before, people, result.log, shownEarly);
    if (batch) return true;
    if (view?.state.bonus?.length) await bonus();
    if (view?.state.pending) game();
    return true;
  }
  // A part of other players' lines waiting for this player is taken as soon as it is seen (on
  // opening, or when the card changes), not only with the next ball.
  async function collectNow() {
    const me = api.uid();
    if (!view || view.busy || !view.online || !(view.card.owed?.[me] > 0) || view.state.pending || view.state.queue?.length || view.state.bonus?.length) return;
    view.busy = true;
    hud();
    let result;
    try {
      result = await onCard((card) => ({ state: { ...view.state }, card, events: [], gain: 0 }));
    } catch (error) {
      console.warn("[sugoroku] collect", error);
      view.busy = false;
      return hud();
    }
    const { out, collected } = result;
    out.collected = collected;
    view.state = out.state;
    view.card = out.card;
    view.people = result.people;
    view.log = result.log;
    view.busy = false;
    save(out.state);
    if (collected) {
      pay(out, 0);
      say("ほかの人のビンゴの分け前　+" + fmt(collected) + api.unit(), "is-gain");
      api.refresh();
    }
    paintCard();
    hud();
  }
  // Plays events over a copy of the state shown so far, then shows the real new state.
  // `before` is the card the change was made on (it may hold other players' new balls).
  // `skip`: how many of the events were already shown while the cloud answered (the tap to skip
  // and the heat carry on from them).
  // After a bingo: who got what, so the amounts on the wheel and the amount that came in do not look different.
  function splitSheet(events, balls, names) {
    const me = api.uid(),
      split = S.bingoSplit(events, me);
    // Nothing to explain when the whole thing is the player's own.
    if (!split || split.rows.every((r) => r.id === me)) return Promise.resolve();
    const layer = view.layer;
    layer.className = "sg-layer";
    layer.hidden = false;
    const box = node("div", "sg-sheet sg-split");
    box.append(node("p", "sg-sheet-title", "ビンゴの分け前"));
    box.append(node("p", "sg-game-rule", "ビンゴ賞金 " + fmt(split.prize) + api.unit() + (split.wheel ? "　ボーナス " + fmt(split.wheel) + api.unit() : "") + "（そろった列のボールの賭け額に応じて分けます）"));
    const head = node("div", "sg-split-row is-head");
    for (const t of ["", "ボール", "賞金", "ルーレット", "合計"]) head.append(node("span", "", t));
    box.append(head);
    for (const r of split.rows) {
      const row = node("div", "sg-split-row" + (r.id === me ? " is-me" : ""));
      row.append(node("span", "", r.id === me ? "あなた" : (names[r.id] || "だれか") + "さん"), node("span", "", (balls[r.id] || 0) + "個"), node("span", "", fmt(r.prize)), node("span", "", fmt(r.wheel)), node("b", "", fmt(r.total) + api.unit()));
      box.append(row);
    }
    const notes = [];
    if (split.rows.some((r) => r.id !== me)) notes.push("ほかの人の分は、その人が次に遊んだときに届きます。");
    if (split.games.length || split.jackpots.length) notes.push("ミニゲームとジャックポットは、そろえたあなただけのものです。");
    for (const t of notes) box.append(node("p", "sg-game-rule", t));
    return new Promise((resolve) => {
      const close = node("button", "sg-game-btn", "閉じる");
      close.type = "button";
      close.dataset.sgSplit = "close";
      close.onclick = () => {
        layer.hidden = true;
        resolve();
      };
      box.append(close);
      layer.replaceChildren(box);
    });
  }
  async function run(out, shown, before, people, log, skip = 0) {
    const target = view;
    view.busy = true;
    if (!skip) {
      if (!view.batching) view.fast = false;
      view.body.classList.remove("is-skip");
      view.hot = false;
    }
    view.body.classList.add("is-spinning");
    const live = { ...shown };
    view.state = live;
    view.card = { ...before.card, cells: [...before.card.cells], owners: [...before.card.owners], ...(before.card.bets ? { bets: [...before.card.bets] } : {}) };
    // This player's own name and icon stay known even if a finished line just took their balls.
    view.people = { ...before.people, ...people, ...(me && me.id === api.uid() ? { [me.id]: me.value } : {}) };
    paintCard();
    hud();
    view.lineBalls = null;
    view.lineNames = null;
    try {
      await show(out.events.slice(skip), live);
      // (in a batch the sheet would stop it: who got what is in the end of the batch, with the card)
      if (target === view && view.lineBalls && !view.batching) await splitSheet(out.events.slice(skip), view.lineBalls, view.lineNames || {});
    } finally {
      if (target === view) {
        view.state = out.state;
        view.card = out.card;
        view.log = log || view.log;
        view.hot = false;
        seeLog();
        view.people = { ...people, ...(me && me.id === api.uid() ? { [me.id]: me.value } : {}) };
        view.busy = false;
        view.body.classList.remove("is-spinning");
        paintCard();
        hud();
        if (out.gain && !out.state.pending) say(out.gain > 0 ? "+" + fmt(out.gain) + api.unit() : "−" + fmt(-out.gain) + api.unit(), out.gain > 0 ? "is-gain" : "is-loss");
        api.refresh();
      }
    }
  }
  function say(text, cls = "") {
    const el = view.say;
    el.className = "sg-say " + cls;
    el.textContent = text;
    if (!text) return;
    void el.offsetWidth;
    el.classList.add("is-on");
  }
  async function show(events, live) {
    if (view?.skip && events.length) view.skip.hidden = !!view.fast || calm();
    for (const e of events) {
      if (!view?.body.isConnected) return;
            if (e.t === "line" || e.t === "jackpot") view.hot = true;
      if (e.t === "share") {
        say("ほかの人のビンゴの分け前　+" + fmt(e.amount) + api.unit(), "is-gain");
        await wait(1100);
      } else if (e.t === "item") {
        say(ITEM_INFO[e.id].n + "！", "is-hot");
        await wait(800);
      } else if (e.t === "itemGet") {
        say(ITEM_INFO[e.id].n + (e.full ? "（持ちきれません）" : "") + (e.amount ? "　+" + fmt(e.amount) + api.unit() : ""), e.full ? "is-gain" : "is-hot");
        await wait(e.twice ? 900 : 1200);
      } else if (e.t === "mult") {
        say("倍がけ ×" + e.m + (e.m >= 5 ? "！！" : "！"), e.m > 2 ? "is-hot" : "is-gain");
        await wait(e.m > 2 ? 1500 : 1000);
      } else if (e.t === "x2") {
        const m = e.m || 2;
        say(e.later && !e.amount ? "倍がけ　ゲームの結果が" + m + "倍" : "倍がけ ×" + m + "　" + (e.amount >= 0 ? "+" : "−") + fmt(Math.abs(e.amount)) + api.unit(), e.amount >= 0 ? "is-gain" : "is-hot");
        await wait(1000);
      } else if (e.t === "guarded") {
        say(e.super ? "スーパーガード！　マイナス無効でラッキールーレット" : "ガードで、マイナスは無効", e.super ? "is-hot" : "is-gain");
        await wait(e.super ? 1500 : 1000);
      } else if (e.t === "guardFail") {
        say("ガード失敗…", "is-loss");
        await wait(1000);
      } else if (e.t === "itemMiss") {
        say("ハズレ", "is-loss");
        await wait(800);
      } else if (e.t === "reel") {
        await reel(e);
      } else if (e.t === "die") {
        say("");
        if (e.values) {
          // Two or three dice: one after the other, then their sum.
          for (let i = 0; i < e.values.length; i++) {
            await view.die.roll(e.values[i]);
            say(e.values.slice(0, i + 1).join(" + ") + (i === e.values.length - 1 ? " = " + e.value : ""), i === e.values.length - 1 ? "is-gain" : "is-ball");
          }
          await wait(500);
        } else await view.die.roll(e.value);
      } else if (e.t === "step") {
        live.pos = e.to;
        place(e.to);
        hud();
        await wait(190);
      } else if (e.t === "lap") {
        // The squares are laid out again.
        if (e.layout) {
          // (view.state is the copy shown during the roll: changed in place)
          live.layout = e.layout;
          view.state.layout = e.layout;
          paintKinds();
          view.track.classList.remove("is-shuffle");
          void view.track.offsetWidth;
          view.track.classList.add("is-shuffle");
        }
        say("START通過　マスが入れ替わった！", "is-ball");
        await wait(900);
      } else if (e.t === "land") {
        const sq = view.squares[e.square];
        sq.classList.add("is-flash");
        setTimeout(() => sq.classList.remove("is-flash"), 600);
        await wait(220);
      } else if (e.t === "wheel") {
        await wheel(e);
      } else if (e.t === "ball") {
        await drawBall(e, live);
      } else if (e.t === "line") {
        // Who had balls on it (counted before they leave), for the pop-up after the roll.
        const owners = {};
        for (const c of e.cells) owners[view.card.owners[c]] = (owners[view.card.owners[c]] || 0) + 1;
        view.lineBalls = owners;
        view.lineNames = { ...view.lineNames, ...Object.fromEntries(Object.keys(owners).map((id) => [id, view.people[id]?.n || ""])) };
        turnTo(cardOf(e.cells[0]), true);
        hud();
        e.cells.forEach((c, i) => {
          const cell = view.cells[c];
          cell.style.setProperty("--i", i);
          cell.classList.add("is-run");
          setTimeout(() => cell.classList.remove("is-run"), 1800);
        });
        say((e.count === 2 ? "DOUBLE BINGO" : e.count === 3 ? "TRIPLE BINGO" : e.count > 3 ? e.count + " BINGO" : "BINGO") + (e.solo ? "　ひとりで" : ""), "is-hot");
        await wait(1600);
        if (e.mult > 1) {
          say("報酬 ×" + e.mult + (e.solo ? "（自分のボールだけ ×" + S.RULES.soloBonus + "）" : "") + (e.count > 1 ? "（" + e.count + "列同時 ×" + (e.count + 1) + "）" : ""), "is-gain");
          await wait(1300);
        }
      } else if (e.t === "itemsLost") {
        say(e.count ? "アイテムがぜんぶなくなった" : "アイテムはなかった", "is-loss");
        await wait(1000);
      } else if (e.t === "reset") {
        // The finished lines start again: their balls leave (the numbers stay).
        for (const c of e.cells) {
          view.card.owners[c] = "";
          view.cells[c].classList.add("is-new");
          setTimeout(() => view?.cells[c]?.classList.remove("is-new"), 1200);
        }
        paintCard();
        hud();
        say(e.own ? (e.cells.length ? "自分のボールがぜんぶ消えた" : "自分のボールはなかった") : "そろった列のボールが戻る", e.own ? "is-loss" : "is-ball");
        await wait(900);
      } else if (e.t === "prize") {
        say("ビンゴ賞金　+" + fmt(e.amount) + api.unit() + (e.total > e.amount ? "（みんなに " + fmt(e.total - e.amount) + "）" : ""), "is-gain");
        await wait(1000);
      } else if (e.t === "bonus") {
        say("ミニゲーム：" + MINI[e.game] + (e.level > 1 ? "（" + e.level + "連続）" : ""), "is-hot");
        await wait(900);
      } else if (e.t === "give") {
        say("アクシデント　+" + fmt(e.amount) + api.unit(), "is-gain");
        await wait(900);
      } else if (e.t === "take") {
        if (e.red) continue;
        say("アクシデント　−" + fmt(e.amount) + api.unit(), "is-loss");
        await wait(900);
      } else if (e.t === "back") {
        live.pos = e.to;
        place(e.to);
        hud();
        say(e.by ? e.by + "マス戻る" : e.home ? "↩ STARTに戻る" : "STARTに戻る", "is-loss");
        await wait(900);
      } else if (e.t === "sure") {
        say("ボール確定　+" + fmt(e.amount) + api.unit(), "is-gain");
        await wait(800);
      } else if (e.t === "result") {
        // What the game gave and took, the bet included: 勝ち +200, 引き分け ±0, 負け −200.
        say({ win: "勝ち　+", push: "引き分け　±", lose: "負け　−" }[e.outcome] + fmt(Math.abs(e.net ?? e.amount)) + api.unit(), e.outcome === "win" ? "is-gain" : e.outcome === "lose" ? "is-loss" : "");
        await wait(900);
      } else if (e.t === "jackpot") {
        await jackpot(e.kind, e.amount);
      }
    }
  }

  // ---- The ＋ / − squares (10.262): a reel of digits rolls and stops on the amount ---------------
  async function reel(e) {
    const layer = view.layer,
      blue = e.kind === "blue";
    layer.className = "sg-layer is-reel is-" + e.kind;
    layer.hidden = false;
    const box = node("div", "sg-wheel sg-reelbox");
    box.append(node("p", "sg-wheel-title", blue ? "＋ PLUS" : "− MINUS"));
    const digits = String(e.amount).split(""),
      row = node("div", "sg-reel");
    row.append(node("span", "sg-reel-sign", blue ? "+" : "−"));
    const cols = digits.map((d, k) => {
      const col = node("span", "sg-reel-col"),
        strip = node("span", "sg-reel-strip");
      // Each column runs through 0–9 a few times and stops on its digit; the later columns stop later.
      for (let r = 0; r < 3; r++) for (let n = 0; n < 10; n++) strip.append(node("i", "", String(n)));
      strip.append(node("i", "", d));
      strip.style.setProperty("--n", String(30));
      strip.style.setProperty("--k", String(k));
      col.append(strip);
      row.append(col);
      return strip;
    });
    row.append(node("span", "sg-reel-unit", api.unit()));
    const out = node("p", "sg-wheel-out");
    box.append(row, out);
    layer.replaceChildren(box);
    void row.offsetWidth;
    const time = 1200 * pace();
    cols.forEach((strip, k) => {
      strip.style.transition = time ? "transform " + (time + k * 350 * pace()) + "ms cubic-bezier(.2,.7,.2,1)" : "none";
      strip.style.transform = "translateY(calc(-30 * var(--h)))";
    });
    await wait(1200 + digits.length * 350 + 100);
    out.className = "sg-wheel-out " + (blue ? "is-gold" : "is-worst");
    out.textContent = (blue ? "+" : "−") + fmt(e.amount) + api.unit();
    box.classList.add("is-done");
    await wait(1000);
    layer.hidden = true;
  }

  // ---- The ball draw: a numbered ball rolls in from the right; on the card it flies into its
  // number, otherwise it greys out and pays 2× ------------------------------------------------
  async function drawBall(e, live) {
    const ball = node("div", "sg-ball", String(e.number));
    // A ball for a number a line is waiting on: it glows and takes its time.
    const reachBefore = S.reach(view.card),
      onReach = e.cell >= 0 && reachBefore.some((line) => S.LINES[line].includes(e.cell)),
      hot = view.hot;
    if (onReach) {
      view.hot = true;
      ball.classList.add("is-reach");
    }
    view.cardWrap.append(ball);
    if (e.cell >= 0) turnTo(cardOf(e.cell), true);
    if (e.special) ball.classList.add("is-special");
    if (e.sure) ball.classList.add("is-sure");
    say(e.special ? "SPECIAL BALL ★" : e.sure ? "ゲージ満タン！空いている番号へ" : onReach ? "リーチの番号！" : e.amount ? "ボール +" + fmt(e.amount) + api.unit() : "", e.special || e.sure || onReach ? "is-hot" : "is-ball");
    ball.classList.add("is-in");
    await wait(onReach ? 1600 : 1100);
    if (e.special) {
      await wait(500);
      ball.remove();
      return;
    }
    if (e.miss) {
      ball.classList.add("is-miss");
      say("もう開いている " + e.number + "　+" + fmt(e.amount) + api.unit() + "　ゲージ " + (e.gauge ?? 0) + "/" + S.RULES.gaugeMax, "is-gain");
      if (Number.isInteger(e.gauge)) {
        view.state.gauge = e.gauge;
        hud();
      }
      await wait(900);
      ball.remove();
      return;
    }
    const cell = view.cells[e.cell],
      from = ball.getBoundingClientRect(),
      to = cell.getBoundingClientRect();
    ball.style.setProperty("--dx", to.left + to.width / 2 - (from.left + from.width / 2) + "px");
    ball.style.setProperty("--dy", to.top + to.height / 2 - (from.top + from.height / 2) + "px");
    ball.classList.add("is-hit");
    await wait(450);
    ball.remove();
    view.card.owners[e.cell] = e.owner;
    paintCard();
    cell.classList.add("is-new");
    setTimeout(() => cell.classList.remove("is-new"), 1300);
    // A new reach is called out.
    const more = S.reach(view.card).length > reachBefore.length;
    say(e.number + " にボール" + (e.amount ? "　+" + fmt(e.amount) + api.unit() : "") + (more ? "　リーチ！" : ""), more ? "is-hot" : "is-ball");
    if (Number.isInteger(e.gauge)) view.state.gauge = e.gauge;
    hud();
    await wait(more ? 1000 : 700);
    view.hot = hot;
  }

  // ---- Wheels ----------------------------------------------------------------------------
  // The colour says what a slot is worth before the label is read.
  function tone(wheel, slot) {
    if (wheel === "event") return slot === "ball" ? "ball" : slot === "stop5" ? "game-mini" : "game-" + slot;
    if (wheel === "lapballs") return slot >= 5 ? "jackpot" : slot >= 4 ? "gold" : slot >= 3 ? "champagne" : slot >= 2 ? "high" : "mid";
    if (wheel === "super") return slot.lucky ? "gold" : slot.take >= 10 ? "worst" : slot.take || slot.resetBalls || slot.resetItems ? "bad" : "safe";
    if (wheel === "accident") return slot.super ? "worst" : slot.give ? (slot.give >= 5 ? "gold" : "high") : slot.start ? "worst" : slot.back ? "bad" : slot.take >= 4 ? "worst" : slot.take ? "bad" : "safe";
    // (10.270: it reads ×1.5 now, so it looks like the other ×1.5 slots)
    if (slot.kakuhen) return "high";
    if (wheel === "rush") return slot >= 5 ? "gold" : slot >= 4 ? "champagne" : slot >= 3 ? "high" : "mid";
    if (slot.give) return slot.x >= 2 ? "gold" : "champagne";
    if (wheel === "item") return slot.miss ? "zero" : slot.twice ? "gold" : slot.item === "ball" ? "gold" : slot.item === "exact" ? "champagne" : "high";
    if (slot.item === true) return "gold";
    if (wheel === "prize") return slot.x >= 5 ? "gold" : slot.x >= 3 ? "champagne" : slot.x >= 2 ? "high" : "mid";
    if (wheel === "special") return slot.balls ? "ball" : slot.x >= 30 ? "gold" : slot.x >= 15 ? "champagne" : "high";
    if (wheel === "kakuhen") return slot.balls ? "ball" : slot.x >= 10 ? "gold" : slot.x >= 5 ? "champagne" : slot.x >= 3 ? "high" : "mid";
    if (slot.ball) return "ball";
    if (slot.game && wheel === "normal") return "game-mini";
    if (slot.event) return "game-" + slot.event;
    if (slot.next || slot.jackpot) return "jackpot";
    if (wheel !== "normal") return slot.game ? "game-mini" : slot.miss ? "zero" : slot.back ? "bad" : slot.x >= 20 ? "gold" : slot.x >= 10 ? "champagne" : "high";
    return slot.x >= 3 ? "gold" : slot.x >= 2 ? "champagne" : slot.x >= 1.25 ? "high" : slot.x >= 0.5 ? "mid" : slot.x > 0 ? "low" : slot.x < 0 ? "worst" : "zero";
  }
  function slotLabel(wheel, slot) {
    if (wheel === "event") return slot === "ball" ? "BALL" : { stop5: "STOP×5", blackjack: "BJ", dice: "DICE", chinchiro: "チンチロ" }[slot];
    if (wheel === "lapballs") return slot + "個";
    if (wheel === "super") return slot.lucky ? "LUCKY" : slot.resetBalls ? "ボール消" : slot.resetItems ? "アイテム消" : slot.take ? "−×" + slot.take : "SAFE";
    if (wheel === "accident") return slot.super ? "!!" : slot.give ? "+×" + slot.give : slot.start ? "START" : slot.back ? "−" + slot.back + "マス" : slot.take ? "−×" + slot.take : "SAFE";
    // Looks like any ×1.5 slot (×0 before 10.270): the player finds out when the bonus effect starts.
    if (slot.kakuhen) return "×1.5";
    if (wheel === "rush") return "×" + slot;
    if (slot.give) return ITEM_SHORT[slot.give] + "×" + slot.x;
    if (wheel === "item") return slot.miss ? "ハズレ" : slot.twice ? "2個" : ITEM_INFO[slot.item].n;
    if (slot.item === true) return "ITEM";
    if (slot.balls) return "●×" + slot.balls;
    if (slot.ball) return "●×1";
    if (slot.next) return "SJP";
    if (slot.jackpot) return slot.jackpot === "jp" ? "JACKPOT" : "SUPER";
    if (slot.game) return { timer: "10秒", tap: "連打", tapex: "連打EX", dice: "サイコロ", math: "暗算", stop: "STOP", hilo: "H&L", rush: "連打" }[slot.game];
    if (slot.event) return { blackjack: "BJ", dice: "DICE", chinchiro: "チンチロ" }[slot.event];
    if (slot.miss) return "ハズレ";
    if (slot.back) return "もう一回";
    return slot.x < 0 ? "−×" + -slot.x : "×" + slot.x;
  }
  function wheelSvg(e) {
    const n = e.slots.length,
      r = 100,
      ns = "http://www.w3.org/2000/svg",
      svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "-118 -118 236 236");
    svg.setAttribute("aria-hidden", "true");
    const el = (tag, attrs) => {
      const x = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) x.setAttribute(k, v);
      return x;
    };
    svg.append(el("circle", { r: 116, class: "sg-rim" }));
    // Lamps round the rim: they run while the wheel turns and flash on the result.
    const lamps = el("g", { class: "sg-lamps" });
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI * 2) / 24;
      const lamp = el("circle", { cx: Math.sin(a) * 108, cy: -Math.cos(a) * 108, r: 2.6, class: "sg-lamp" });
      lamp.style.setProperty("--i", i);
      lamps.append(lamp);
    }
    svg.append(lamps);
    const disc = el("g", { class: "sg-disc" });
    const at = (deg, rad) => [Math.sin((deg * Math.PI) / 180) * rad, -Math.cos((deg * Math.PI) / 180) * rad];
    // 10.270: the START BALL wheel's equal slots side by side (1 ball eight times, 2 six times…) are drawn as one big
    // slice each, with one label, as a 桃鉄 wheel is (it lands at the same place: the slices are the same size in all).
    const merge = e.wheel === "lapballs";
    const groups = [];
    e.slots.forEach((slot, i) => {
      const last = groups[groups.length - 1];
      if (merge && last && JSON.stringify(last.slot) === JSON.stringify(slot)) last.to = i + 1;
      else groups.push({ slot, from: i, to: i + 1 });
    });
    groups.forEach(({ slot, from, to }) => {
      const i = from,
        a = (from * 360) / n,
        b = (to * 360) / n,
        [x1, y1] = at(a, r),
        [x2, y2] = at(b, r);
      disc.append(el("path", { d: "M0 0L" + x1 + " " + y1 + "A" + r + " " + r + " 0 " + (b - a > 180 ? 1 : 0) + " 1 " + x2 + " " + y2 + "Z", class: "sg-seg is-" + tone(e.wheel, slot) }));
      const mid = (a + b) / 2,
        [tx, ty] = at(mid, (merge ? groups.length : n) > 12 ? 80 : 66),
        label = slotLabel(e.wheel, slot);
      // On a crowded wheel (the normal one) each label runs along its slice, from the rim in.
      const dense = n > 24,
        [dx, dy] = dense ? at(mid, 74) : [tx, ty];
      const text = el("text", { transform: "translate(" + dx + " " + dy + ") rotate(" + (dense ? mid - 90 : mid) + ")", class: "sg-seg-text is-" + tone(e.wheel, slot) + (dense ? " is-dense" : (label.length > 4 ? " is-long" : "") + (n > 12 && !merge ? " is-many" : "")) });
      text.textContent = label;
      // The ITEM roulette shows each item's picture (dice stacked as in the bag), not its name.
      if (e.wheel === "item" && !slot.miss) {
        const pics = slot.twice ? slot.items.map((id) => ITEM_INFO[id].img) : Array(ITEM_INFO[slot.item].dice || 1).fill(ITEM_INFO[slot.item].img),
          size = pics.length > 2 ? 21 : pics.length > 1 ? 24 : 32,
          group = el("g", { transform: "translate(" + tx + " " + ty + ") rotate(" + mid + ")", class: "sg-seg-pic" });
        group.append(el("title", {}));
        group.firstChild.textContent = slot.twice ? "アイテム2個" : ITEM_INFO[slot.item].n;
        // Several pictures sit one behind the other along the slice (from the hub out), so they stay inside it.
        pics.forEach((name, k) => {
          const at = (k - (pics.length - 1) / 2) * (pics.length > 2 ? 19 : 22);
          group.append(el("image", { href: "assets/sugoroku/" + name + ".png", x: -size / 2, y: at - size / 2, width: size, height: size, transform: "rotate(" + (k % 2 ? 10 : -10) + " 0 " + at + ")" }));
        });
        disc.append(group);
        return;
      }
      disc.append(text);
    });
    svg.append(disc, el("circle", { r: 20, class: "sg-hub" }));
    return { svg, disc };
  }
  async function wheel(e) {
    const layer = view.layer,
      hot = HOT.has(e.wheel);
    layer.className = "sg-layer is-" + e.wheel + (hot ? " is-hot" : "");
    layer.hidden = false;
    const box = node("div", "sg-wheel");
    box.append(node("p", "sg-wheel-title", e.wheel === "normal" ? "BET " + fmt(e.base) + api.unit() : WHEEL_NAMES[e.wheel]));
    const face = node("div", "sg-wheel-face");
    const { svg, disc } = wheelSvg(e);
    face.append(svg, node("i", "sg-pointer"));
    box.append(face);
    const outcome = node("p", "sg-wheel-out");
    box.append(outcome);
    if (e.mult > 1 && e.wheel === "prize") box.append(node("p", "sg-wheel-base", "列のボーナス ×" + Math.round(e.mult * 100) / 100));
    layer.replaceChildren(box);
    const n = e.slots.length,
      turns = { rush: 4, lapballs: 4, normal: 4, event: 4, accident: 4, super: 5, prize: 4, bingo: 5, jp: 6, sjp: 7, kakuhen: 5, special: 5, item: 4 }[e.wheel],
      jitter = (random(60) - 30) / 100,
      angle = turns * 360 - ((e.index + 0.5 + jitter * 0.8) * 360) / n;
    const full = { rush: 2000, lapballs: 1800, normal: 1700, event: 2000, accident: 2000, super: 2600, prize: 2800, bingo: 3000, jp: 3800, sjp: 4600, kakuhen: 3200, special: 3200, item: 2200 }[e.wheel],
      time = full * pace();
    box.classList.add("is-spinning");
    disc.style.transition = time ? "transform " + time + "ms cubic-bezier(.15,.6,.1,1)" : "none";
    void disc.getBoundingClientRect();
    disc.style.transform = "rotate(" + angle + "deg)";
    await wait(full + 60);
    box.classList.remove("is-spinning");
    const slot = e.slots[e.index];
    outcome.className = "sg-wheel-out is-" + tone(e.wheel, slot);
    outcome.textContent =
      e.wheel === "event"
        ? GAME_NAMES[slot]
        : e.wheel === "super"
          ? slot.lucky
            ? "LUCKY！ボーナスルーレット"
            : slot.resetBalls
                ? "ボールリセット"
                : slot.resetItems
                  ? "アイテムリセット"
                  : slot.take
                    ? "−" + fmt(Math.round(e.base * slot.take)) + api.unit()
                    : "セーフ"
        : e.wheel === "accident"
          ? slot.super
            ? "スーパーアクシデント！"
            : slot.start
            ? "STARTに戻る"
            : slot.back
              ? slot.back + "マス戻る"
              : slot.take
                ? "−" + fmt(Math.round(e.base * slot.take)) + api.unit()
                : "セーフ"
          : e.wheel === "lapballs"
            ? "ボール " + slot + "個！"
          : e.wheel === "rush"
            ? "連打数 ×" + slot + "！"
          : slot.give
            ? ITEM_INFO[slot.give].n + (Math.round(slot.x) > 1 ? " ×" + Math.round(slot.x) : "") + " ゲット！　+" + fmt(e.amount) + api.unit()
          : e.wheel === "item"
            ? slot.miss ? "ハズレ" : slot.twice ? slot.items.map((id) => ITEM_INFO[id].n).join("と") + "！" : ITEM_INFO[slot.item].n
          : e.wheel === "prize"
            ? "ボール1個につき " + fmt(Math.round(e.base * slot.x * (e.mult || 1))) + api.unit() + "（×" + slot.x + "）　+" + fmt(e.amount) + api.unit() + (e.total > e.amount ? "（みんなに " + fmt(e.total - e.amount) + "）" : "")
          : slot.item === true
            ? "ITEM チャンス"
          : slot.balls
            ? "ボール " + slot.balls + "連続！"
          : slot.ball && !slot.x
            ? "ボール ●1個ゲット！"
          : slot.next
            ? "SUPER JACKPOT CHANCE"
            : slot.jackpot
              ? slot.jackpot === "jp" ? "JACKPOT" : "SUPER JACKPOT"
              : slot.game
                ? MINI[slot.game] + " チャレンジ"
                : slot.event
                  ? GAME_NAMES[slot.event]
                  : slot.x < 0
                    ? "−×" + -slot.x + "　−" + fmt(-e.amount) + api.unit()
                : slot.miss
                  ? "ハズレ（ビンゴ賞金のみ）"
                  : slot.back
                    ? "もう一回！"
                    : "×" + slot.x + "　+" + fmt(e.amount) + api.unit() + (slot.ball ? "　BALL" : "") + (e.total > e.amount ? "（みんなに " + fmt(e.total - e.amount) + "）" : "");
    box.classList.add("is-done");
    if (slot.next || slot.jackpot || slot.balls || slot.ball || slot.x >= 5) layer.classList.add("is-hotter");
    // A hidden bonus slot: it reads ×1.5 (×0 before 10.270) for a moment, then the room goes gold and shakes.
    // (A hidden slot that did not start the bonus reads and pays ×1.5, like the other ×1.5 slots.)
    if (slot.kakuhen && e.chance !== false) {
      await wait(900);
      layer.classList.add("is-hot", "is-hotter");
      box.classList.add("is-surge");
      outcome.className = "sg-wheel-out is-gold";
      outcome.textContent = "CHANCE";
      window.AppSounds?.play("swipe-right");
      await wait(1700);
      layer.hidden = true;
      return;
    }
    await wait(hot || slot.x >= 2 || slot.x < 0 || slot.ball ? 1300 : 750);
    layer.hidden = true;
  }
  async function jackpot(kind, won) {
    const amount = won ?? (window.CasinoJackpot?.amounts()[kind] || 0),
      word = kind === "sjp" ? "SUPER JACKPOT" : "JACKPOT";
    const layer = view.layer;
    layer.className = "sg-layer is-hot is-hotter is-jackpot";
    layer.hidden = false;
    const box = node("div", "sg-jackpot");
    const value = node("b", "", "0pt");
    box.append(node("p", "sg-jackpot-word", word), value, ...(api.real() ? [] : [node("small", "", "練習チップのため、ジャックポットは演出のみです")]));
    layer.replaceChildren(box);
    const steps = calm() || view.fast ? 1 : 50;
    for (let i = 1; i <= steps; i++) {
      value.textContent = fmt(Math.round((amount * i) / steps)) + "pt";
      await wait(40);
    }
    await wait(2800);
    layer.hidden = true;
  }

  // ---- Event games -----------------------------------------------------------------------
  // The game's round lives in state.pending.round and is saved after every move.
  function keepRound(round) {
    view.state = { ...view.state, pending: { ...view.state.pending, round } };
    save(view.state);
  }
  function game() {
    const p = view.state.pending,
      layer = view.layer;
    layer.className = "sg-layer is-game";
    layer.hidden = false;
    view.busy = true;
    hud();
    const box = node("div", "sg-game");
    box.append(node("p", "sg-wheel-title", GAME_NAMES[p.game] + "　" + fmt(p.bet) + api.unit() + (p.x2 ? "　倍がけ×2" : "")), node("p", "sg-game-rule", p.plain ? "勝てば配当（ボールなし）。負けは賭け分がなくなります。" : "勝てば配当とボール。負けは賭け分がなくなります。"));
    const table = node("div", "sg-game-table"),
      actions = node("div", "sg-game-actions"),
      line = node("p", "sg-game-line");
    box.append(table, line, actions);
    layer.replaceChildren(box);
    // (No おまかせ: every game is played by hand.)
    const button = (text, onClick, data) => {
      const b = node("button", "sg-game-btn", text);
      b.type = "button";
      if (data) b.dataset.sgGame = data;
      b.onclick = onClick;
      // While おまかせ plays, the buttons are its own.
      actions.append(b);
      return b;
    };
    // The result shows for a moment and the board goes on by itself (no つづける to press).
    let ended = false;
    const end = (m) => {
      actions.replaceChildren();
      if (ended) return;
      ended = true;
      const target = view;
      setTimeout(() => target === view && view.layer === layer && !layer.hidden && finish(m), calm() ? 300 : 1400);
    };
    // The tables are the casino's own (casino.js, via window.CasinoUI): same felt, cards, dice and
    // bowl, same buttons and wording; only the money differs (the game pays through the card).
    const UI = window.CasinoUI;
    table.classList.add("cs-body");
    const put = (...nodes) => table.replaceChildren(...nodes);
    const rulesBox = (name, lines) => UI.rules(name, lines);
    // The casino's action buttons carry the game's data-sg-game, so the same tests can press them.
    const move = (text, sub, data, onClick, primary) => {
      const b = node("button", primary ? "cs-primary" : "");
      b.type = "button";
      b.dataset.sgGame = data;
      b.append(node("b", "", text));
      if (sub) b.append(node("small", "", sub));
      b.onclick = onClick;
      return b;
    };
    const out = (text, net) => {
      const r = UI.result(text, net);
      r.style.setProperty("--d", "0.4s");
      table.append(r);
      line.textContent = "";
    };
    if (p.game === "blackjack") {
      const seen = {};
      const draw = () => {
        const t = p.round;
        const felt = UI.bjFelt(t, "me", () => "あなた", seen);
        put(felt);
        actions.replaceChildren();
        line.textContent = "";
        if (!t.done) {
          const box2 = UI.bjActions(
            t,
            "me",
            (m) => {
              p.round = { ...C.tableAct(p.round, "me", m), dealtAt: t.dealtAt };
              keepRound(p.round);
              draw();
            },
            true,
          );
          box2.querySelectorAll("button[data-move]").forEach((b) => {
            b.dataset.sgGame = b.dataset.move === "hit" || b.dataset.move === "stand" || b.dataset.move === "double" || b.dataset.move === "split" ? b.dataset.move : "";
                });
          table.append(box2);
          table.append(rulesBox("ブラックジャックの遊び方", UI.BJ_RULES));
        } else {
          const o = C.tableOutcome(t, "me");
          table.append(UI.bjResultLine(o), rulesBox("ブラックジャックの遊び方", UI.BJ_RULES));
          end(o.net / p.bet);
        }
      };
      if (!p.round) keepRound((p.round = { ...C.tableDeal(["me"], { me: p.bet }, random), dealtAt: Date.now() }));
      draw();
    } else if (p.game === "dice") {
      let rolled = null;
      const draw = () => {
        const r = p.round;
        const { felt, suggest } = UI.diceFelt(r, rolled, (i) => {
          if (r.done) return;
          p.round = C.diceToggle(r, i);
          keepRound(p.round);
          rolled = null;
          draw();
        });
        rolled = null;
        put(felt);
        actions.replaceChildren();
        if (!r.done) {
          const left = 3 - r.rolls;
          const row = node("div", "cs-actions");
          const again = move(left ? "振り直す（あと" + left + "回）" : "もう振れません", "", "reroll", () => {
            rolled = r.held.map((h) => !h);
            p.round = C.diceReroll(r, random);
            keepRound(p.round);
            draw();
          });
          again.disabled = !C.diceCanRoll(r);
          row.append(again, move("これで勝負", "", "stand", () => stand(), true));
          table.append(row);
          if (left && suggest?.some((k, i) => k && !r.held[i])) {
            const keep = node("button", "cs-advice-btn", "おすすめのダイスをキープ");
            keep.type = "button";
            keep.onclick = () => {
              p.round = { ...r, held: suggest.slice() };
              keepRound(p.round);
              draw();
            };
            table.append(keep);
          }
          table.append(node("p", "cs-hint", left ? (suggest?.every(Boolean) ? "もう役ができています。このまま勝負できます" : "光っているダイスを残すのがおすすめ。タップで選べます") : "これで勝負しましょう"));
          table.append(rulesBox("ダイスポーカーの遊び方", UI.DICE_RULES));
        } else {
          const words = { win: "あなたの勝ち", lose: "ディーラーの勝ち", push: "引き分け（賭けは戻ります）" };
          out(words[r.outcome], r.net);
          end(r.net / p.bet);
        }
      };
      const stand = () => {
        if (p.round.done) return;
        p.round = C.diceStand(p.round, random);
        keepRound(p.round);
        draw();
      };
      if (!p.round) keepRound((p.round = C.diceStart(p.bet, random)));
      rolled = [true, true, true, true, true];
      draw();
    } else {
      let first = true,
        rolledNow = false;
      const draw = () => {
        const r = p.round;
        const felt = node("div", "cs-felt cs-chin");
        felt.append(UI.chinSide("親（ディーラー）", r.parent, false, first), UI.chinSide("あなた", r.child, false, rolledNow));
        first = false;
        rolledNow = false;
        put(felt);
        actions.replaceChildren();
        if (!r.child.done) {
          const left = C.CHILD_THROWS - r.child.rolls.length;
          const row = node("div", "cs-actions");
          row.append(move(r.child.rolls.length ? "もう一度振る（あと" + left + "回）" : "サイコロを振る", "", "roll", () => {
            p.round = { ...r, child: C.chinNext(r.child, random, C.CHILD_THROWS) };
            keepRound(p.round);
            rolledNow = true;
            draw();
          }, true));
          table.append(node("p", "cs-hint", "親は「" + r.parent.hand.name + "」。" + (r.child.rolls.length ? "役ができるまで、あと" + left + "回振れます" : "あなたの番です（" + C.CHILD_THROWS + "回まで）")), row);
        } else {
          const m = C.chinSettle(r.parent.hand, r.child.hand);
          out("親は「" + r.parent.hand.name + "」、あなたは「" + r.child.hand.name + "」。" + UI.chinWords(m), m * p.bet);
          end(m);
        }
        table.append(rulesBox("チンチロの遊び方", UI.CHIN_RULES));
      };
      if (!p.round) keepRound((p.round = { parent: C.chinTurn(random), child: C.chinStart() }));
      draw();
    }
  }
  function die(value) {
    const el = node("span", "cs-die");
    el.dataset.value = value;
    for (let i = 1; i <= 9; i++) el.append(node("i", PIPS[value].includes(i) ? "is-on" : ""));
    return el;
  }
  // The end of an event game, a moment after its result shows. If the shared card cannot be
  // written, the game stays (its round is saved) and a button sends it again. Only one settle
  // runs at a time, so a won game cannot be paid twice.
  async function finish(m) {
    if (!view || view.finishing || !view.state?.pending) return;
    const state = view.state,
      me = api.uid(),
      tape = [],
      local = S.settle(state, view.card, m, recorder(tape), me);
    const retry = view.layer.querySelector('[data-sg-game="retry"]');
    view.finishing = true;
    retry?.remove();
    let result;
    try {
      // A loss or a push draws no ball: no cloud round trip, as for a roll.
      if (view.online && !local.events.some((e) => e.t === "ball") && !(view.card.owed?.[me] > 0))
        result = { out: local, collected: 0, people: view.people, log: view.log, before: { card: view.card, people: view.people, log: view.log } };
      else result = await onCard((card) => S.settle(state, card, m, replay(tape), me));
    } catch (error) {
      console.warn("[sugoroku] settle", error);
      const line = view.layer.querySelector(".sg-game-line"),
        actions = view.layer.querySelector(".sg-game-actions");
      if (line) line.textContent = "通信できませんでした。もう一度送ってください";
      view.finishing = false;
      if (actions) {
        const again = node("button", "sg-game-btn", "もう一度送る");
        again.type = "button";
        again.dataset.sgGame = "retry";
        again.onclick = () => finish(m);
        actions.replaceChildren(again);
      }
      return;
    }
    // The pending game is gone from here on, so a late tap finds nothing to settle.
    view.state = result.out.state;
    view.finishing = false;
    view.layer.hidden = true;
    const { out, before, people, collected } = result;
    out.collected = collected;
    save(out.state);
    pay(out, 0);
    await payJackpots(out);
    if (collected) out.events.unshift({ t: "share", amount: collected });
    view.busy = false;
    await run(out, { ...state, pending: null }, before, people, result.log);
    if (view?.state.bonus?.length) await bonus();
    // The next game of a batch (the one that was waiting on this one, or a queue found on opening).
    const next = view?.gameDone;
    if (view) view.gameDone = null;
    if (next) next();
    else if (view?.state.queue?.length) await playQueue();
  }
  // The event games of a batch, one after another: each is moved from the queue to the screen and played as any
  // other event game, and the next comes when it is settled.
  async function playQueue() {
    const target = view;
    while (view === target && view?.state.queue?.length && !view.state.pending && !view.busy) {
      view.state = S.nextQueued(view.state);
      save(view.state);
      await new Promise((resolve) => {
        view.gameDone = resolve;
        game();
      });
    }
  }

  // ---- Mini games after a line ------------------------------------------------------------
  // Each waits in state.bonus. Starting one is saved first, so leaving half way and coming
  // back scores it 0 instead of trying again.
  const RULE_TEXT = {
    timer: "心の中で10秒数えて、ちょうどでストップ。表示は3秒で消えます。1,000点から、0.01秒ずれるごとに5点減ります。",
    tap: "10秒間、できるだけ連打。1回10点。",
    tapex: "10秒間、できるだけ連打。1回15点。",
    rush: "10秒間、できるだけ連打。連打した数 × ルーレットの倍率（×1〜×5）がもらえます。",
    dice: "サイコロ3個の合計×50点。",
    math: "むずかしさを選んで、時間内に答えます。正解で、かんたん600点・ふつう1,000点・むずかしい3,000点（むずかしいは30秒）。",
    stop: "動く光を、金色のところで止めます。決められた回数を続けて成功すると賞金。1回でも外すと0です（1回5秒まで）。",
    hilo: "めくったカード（A〜K）より\n次が大きい（HIGH）か小さい（LOW）か、\nまったく同じ数（ぴったり）かを当てます。\nHIGH・LOW当たり ×1.25　ぴったり当たり ×10　はずれ 0",
  };
  async function bonus() {
    while (view?.state.bonus?.length) {
      const item = view.state.bonus[0];
      let done = null;
      if (item.started) {
        await miniShell(item, (box, finish) => {
          box.append(node("p", "sg-game-line", "途中でやめたので0点です。"));
          finish(null);
        });
      } else {
        // 連打 (10.270): its rate wheel first (the rate was drawn when the square was landed on).
        if (item.game === "rush" && S.RULES.games.rush.rates.includes(item.rate)) {
          view.busy = true;
          const rates = S.RULES.games.rush.rates;
          await wheel({ t: "wheel", wheel: "rush", slots: rates, index: rates.indexOf(item.rate), base: item.bet || 100 });
          if (!view) return;
        }
        done = await miniShell(item, (box, finish) => miniGame(item, box, finish));
      }
      const out = S.settleBonus(view.state, done);
      view.state = out.state;
      save(out.state);
      pay(out, 0);
      hud();
      if (out.gain) say(MINI[item.game] + "　+" + fmt(out.gain) + api.unit(), "is-gain");
      api.refresh();
    }
  }
  // The frame every mini game is played in; resolves with what was done.
  function miniShell(item, build) {
    if (view.skip) view.skip.hidden = true;
    return new Promise((resolve) => {
      const layer = view.layer;
      layer.className = "sg-layer is-game is-mini";
      layer.hidden = false;
      view.busy = true;
      hud();
      const box = node("div", "sg-game sg-mini");
      box.append(node("p", "sg-wheel-title", MINI[item.game] + (item.game === "rush" && item.rate ? "　×" + item.rate : "") + (item.mult > 1 ? "　×" + item.mult : "") + (item.x2 ? "　倍がけ×" + (item.xm || 2) : "")), node("p", "sg-game-rule", RULE_TEXT[item.game]));
      // The bingo wheels' games pay at least a floor (a miss included).
      const least = S.bonusGain(item, 0);
      if (least > 0) box.append(node("p", "sg-game-rule", "最低でも " + fmt(least) + "点"));
      layer.replaceChildren(box);
      // The score shows for a moment, then the board goes on by itself.
      let over = false;
      build(box, (done) => {
        if (over) return;
        over = true;
        box.classList.add("is-over");
        setTimeout(() => {
          layer.hidden = true;
          if (view) view.busy = false;
          resolve(done);
        }, calm() ? 300 : 1600);
      });
    });
  }
  function started(item) {
    view.state = { ...view.state, bonus: [{ ...item, started: true }, ...view.state.bonus.slice(1)] };
    save(view.state);
  }
  function miniGame(item, box, finish) {
    const show = node("p", "sg-mini-big", ""),
      line = node("p", "sg-game-line", ""),
      go = node("button", "sg-game-btn", "スタート");
    go.type = "button";
    go.dataset.sgGame = "start";
    box.append(show, line, go);
    const score = (done) => S.bonusGain(item, S.gameScore(item.game, done, item.bet || 100, item.game === "rush" ? item.rate : item.level || 1));
    const end = (done, text) => {
      go.remove();
      // A normal square's quick game pays in chips or points; the bigger games score points.
      line.textContent = text + "　→　" + fmt(score(done)) + (QUICK_GAMES.has(item.game) ? api.unit() : "点");
      finish(done);
    };
    if (item.game === "timer") {
      show.textContent = "0.00";
      let t0 = 0,
        tick = 0;
      // Only real presses (not a script's) start and stop it.
      go.onclick = (e) => {
        if (!e.isTrusted) return;
        if (!t0) {
          started(item);
          t0 = performance.now();
          go.textContent = "ストップ";
          go.dataset.sgGame = "stop";
          tick = setInterval(() => {
            const t = (performance.now() - t0) / 1000;
            show.textContent = t < 3 ? t.toFixed(2) : "?.??";
          }, 30);
          return;
        }
        clearInterval(tick);
        const t = (performance.now() - t0) / 1000;
        show.textContent = t.toFixed(2);
        end(t, "ずれ " + Math.abs(t - 10).toFixed(2) + "秒");
      };
    } else if (item.game === "tap" || item.game === "tapex" || item.game === "rush") {
      show.textContent = "0";
      go.onclick = async () => {
        started(item);
        go.disabled = true;
        for (const n of ["3", "2", "1"]) {
          line.textContent = n;
          await new Promise((r) => setTimeout(r, calm() ? 10 : 600));
        }
        // Only real presses count (not ones made by a script). No cap a person can reach (10.282): the rules keep one
        // far above (40 a second) against tools that press for you.
        let taps = 0;
        const most = S.RULES.games[item.game].max;
        const tap = (e) => {
          if (!e.isTrusted || taps >= most) return;
          taps++;
          show.textContent = String(taps);
        };
        const pad = node("button", "sg-tap", "タップ！");
        pad.type = "button";
        pad.dataset.sgGame = "tap";
        pad.onpointerdown = (e) => {
          e.preventDefault();
          tap(e);
        };
        pad.onclick = (e) => e.detail === 0 && tap(e);
        go.replaceWith(pad);
        const seconds = S.RULES.games[item.game].seconds,
          t0 = performance.now();
        await new Promise((r) => {
          const tick = setInterval(() => {
            const left = seconds - (performance.now() - t0) / 1000;
            line.textContent = "のこり " + Math.max(0, left).toFixed(1) + "秒";
            if (left <= 0) clearInterval(tick), r();
          }, 50);
        });
        pad.remove();
        end(taps, taps + "回" + (item.game === "rush" ? " × " + (S.RULES.games.rush.rates.includes(item.rate) ? item.rate : 1) : ""));
      };
    } else if (item.game === "stop") {
      // 10.262: STOP is cleared by stopping the light on the gold part a number of times in a row (item.level: 1, 2
      // or 5, drawn when the square was landed on). Once: the bar as before. Twice: the bar, then a ring. Five times:
      // four of the bar (its gold part not always in the middle) or the ring, then a very fast bar. Where the light is
      // comes from the clock, not from the screen; a round left for 5 seconds is a miss.
      const level = S.RULES.games.stop.levels[item.level] ? item.level : 1,
        plan = level === 1 ? [{ ring: false, mid: 0.5, period: 1400 }] : level === 2 ? [{ ring: false, mid: 0.5, period: 1400 }, { ring: true, period: 1600 }] : [...Array(4)].map(() => (random(2) ? { ring: true, period: 1500 } : { ring: false, mid: random(2) ? 0.5 : 0.2 + random(61) / 100, period: 1300 })).concat([{ ring: false, mid: 0.5, period: 850 }]);
      line.textContent = level + "回" + (level > 1 ? "連続" : "") + "成功で " + fmt(score("clear")) + api.unit();
      if (level > 1) box.querySelector(".sg-wheel-title")?.append(node("small", "sg-stop-level", "　" + level + "連続チャレンジ"));
      const stage = node("div", "sg-stopstage"),
        count = node("p", "sg-stop-count", "");
      show.replaceWith(stage);
      stage.after(count);
      let round = 0,
        t0 = 0,
        frame = 0,
        timer = 0,
        light = null,
        at = null,
        judge = null;
      const paint = () => {
        count.textContent = plan.map((_, k) => (k < round ? "●" : "○")).join(" ") + (plan.length > 1 ? "　" + (round + 1) + "/" + plan.length + "回目" : "");
      };
      const setup = () => {
        const p = plan[round];
        stage.replaceChildren();
        if (p.ring) {
          // A ring: the light runs round it; the gold arc (44°) sits anywhere.
          const ring = node("div", "sg-stopring"),
            centre = random(360);
          light = node("i", "sg-stoplight");
          ring.style.setProperty("--a", centre - 22 + "deg");
          ring.append(light);
          stage.append(ring);
          at = () => (((performance.now() - t0) / p.period) % 1) * 360;
          const place = (deg) => (light.style.transform = "rotate(" + deg + "deg) translateY(calc(-1 * var(--r)))");
          judge = (deg) => {
            place(deg);
            const off = Math.abs(((deg - centre + 540) % 360) - 180);
            return off <= 22;
          };
          light.place = place;
          place(0);
        } else {
          // The bar: the gold part is 24% wide, round p.mid.
          const bar = node("div", "sg-stopbar"),
            gold = node("b", "is-perfect");
          gold.style.left = (p.mid - 0.12) * 100 + "%";
          gold.style.width = "24%";
          light = node("i", "sg-stoplight");
          bar.append(gold, light);
          if (p.period < 1000) bar.classList.add("is-fast");
          stage.append(bar);
          at = () => {
            const phase = ((performance.now() - t0) / p.period) % 1;
            return phase < 0.5 ? phase * 2 : 2 - phase * 2;
          };
          light.place = (x) => (light.style.left = x * 100 + "%");
          judge = (x) => {
            light.place(x);
            return Math.abs(x - p.mid) <= 0.12;
          };
        }
        paint();
      };
      const finishWith = (ok, text) => {
        cancelAnimationFrame(frame);
        clearTimeout(timer);
        stage.dataset.zone = ok ? "perfect" : "miss";
        end(ok ? "clear" : "miss", text);
      };
      const stopAt = (x) => {
        cancelAnimationFrame(frame);
        clearTimeout(timer);
        if (x === null) return finishWith(false, "時間切れ");
        if (!judge(x)) return finishWith(false, round ? round + "回成功、" + (round + 1) + "回目ではずれ" : "はずれ");
        round++;
        paint();
        if (round >= plan.length) return finishWith(true, level > 1 ? level + "回連続成功！" : "成功！");
        // The next round starts by itself after a moment.
        go.disabled = true;
        stage.dataset.zone = "perfect";
        setTimeout(() => {
          if (!stage.isConnected) return;
          delete stage.dataset.zone;
          setup();
          go.disabled = false;
          run();
        }, calm() ? 150 : 650);
      };
      const run = () => {
        t0 = performance.now();
        const tick = () => {
          light.place(at());
          frame = requestAnimationFrame(tick);
        };
        tick();
        timer = setTimeout(() => stopAt(null), S.RULES.games.stop.seconds * 1000);
      };
      setup();
      go.onclick = (e) => {
        if (!e.isTrusted || go.disabled) return;
        if (!t0) {
          started(item);
          go.textContent = "ストップ";
          go.dataset.sgGame = "stop";
          run();
          return;
        }
        stopAt(at());
      };
    } else if (item.game === "hilo") {
      const face = (n) => ({ 1: "A", 11: "J", 12: "Q", 13: "K" })[n] || String(n);
      const cards = node("div", "sg-hilo");
      const first = node("span", "sg-hilo-card", "?"),
        next = node("span", "sg-hilo-card is-next", "?");
      cards.append(first, next);
      show.replaceWith(cards);
      go.textContent = "カードをめくる";
      go.dataset.sgGame = "flip";
      let n = 0;
      const guess = (pick) => (e) => {
        if (!e.isTrusted || !n) return;
        const m = random(13) + 1;
        next.textContent = face(m);
        next.classList.add("is-open");
        hi.remove();
        lo.remove();
        same.remove();
        // 同じ数は「ぴったり」と予想した人だけの当たり（HIGH・LOWは同じ数ではずれ）。
        const outcome = pick === "same" ? (m === n ? "tie" : "lose") : m !== n && m > n === (pick === "high") ? "win" : "lose";
        end(outcome, { win: "当たり", tie: "ぴったり！×10", lose: "はずれ" }[outcome]);
      };
      const hi = node("button", "sg-game-btn", "HIGH ↑"),
        lo = node("button", "sg-game-btn", "LOW ↓"),
        same = node("button", "sg-game-btn", "ぴったり ＝");
      for (const [b, data] of [[hi, "high"], [same, "same"], [lo, "low"]]) {
        b.type = "button";
        b.dataset.sgGame = data;
        b.onclick = guess(data);
      }
      go.onclick = (e) => {
        if (!e.isTrusted || n) return;
        started(item);
        n = random(13) + 1;
        first.textContent = face(n);
        first.classList.add("is-open");
        go.replaceWith(hi, same, lo);
      };
    } else if (item.game === "dice") {
      // Three dice; the sum is the score.
      const count = S.RULES.games.dice.count,
        cubes = Array.from({ length: count }, () => cube()),
        tray = node("div", "sg-mini-dice");
      for (const c of cubes) {
        c.box.classList.add("sg-mini-die");
        tray.append(c.box);
      }
      show.replaceWith(tray);
      go.textContent = "サイコロを振る";
      go.dataset.sgGame = "roll";
      go.onclick = async () => {
        started(item);
        go.disabled = true;
        const faces = cubes.map(() => random(6) + 1);
        await Promise.all(cubes.map((c, i) => c.roll(faces[i])));
        const total = faces.reduce((n, v) => n + v, 0);
        end(total, faces.join(" + ") + " = " + total);
      };
    } else {
      // Mental arithmetic: the level is chosen first (easy 600 / normal 1,000 / hard 3,000 points).
      const LEVELS = [
        ["easy", "かんたん"],
        ["normal", "ふつう"],
        ["hard", "むずかしい"],
      ];
      show.textContent = "むずかしさを選んでください";
      const picks = LEVELS.map(([level, label]) => {
        const b = node("button", "sg-game-btn", label + "　" + fmt(S.bonusGain(item, S.gameScore("math", level, item.bet || 100))) + "点");
        b.type = "button";
        b.dataset.sgGame = "level-" + level;
        b.onclick = (e) => e.isTrusted && begin(level);
        return b;
      });
      go.replaceWith(...picks);
      const begin = (level) => {
        const q = S.sum(random, level);
        let typed = "",
          over = false;
        started(item);
        for (const b of picks) b.remove();
        show.textContent = q.text + " =";
        const keys = node("div", "sg-keys");
        const answer = node("p", "sg-mini-answer", "");
        const submit = () => {
          if (over) return;
          over = true;
          keys.remove();
          const right = typed !== "" && typed !== "−" && Number(typed.replace("−", "-")) === q.answer;
          end(right ? level : false, (right ? "正解" : "ざんねん") + "（答え " + q.answer + "）");
        };
        box.insertBefore(answer, line);
        box.insertBefore(keys, line);
        for (const k of ["7", "8", "9", "4", "5", "6", "1", "2", "3", "−", "0", "⌫"]) {
          const b = node("button", "sg-key", k);
          b.type = "button";
          b.dataset.key = k;
          b.onclick = (e) => {
            if (!e.isTrusted) return;
            if (k === "⌫") typed = typed.slice(0, -1);
            else if (k === "−") typed = typed.startsWith("−") ? typed.slice(1) : "−" + typed;
            else if (typed.replace("−", "").length < 5) typed += k;
            answer.textContent = typed;
          };
          keys.append(b);
        }
        const ok = node("button", "sg-game-btn", "こたえる");
        ok.type = "button";
        ok.dataset.sgGame = "answer";
        ok.onclick = (e) => e.isTrusted && submit();
        keys.append(ok);
        const t0 = performance.now(),
          seconds = S.RULES.games.math[level].seconds;
        const tick = setInterval(() => {
          const left = seconds - (performance.now() - t0) / 1000;
          if (over) return clearInterval(tick);
          line.textContent = "のこり " + Math.max(0, left).toFixed(1) + "秒";
          if (left <= 0) clearInterval(tick), submit();
        }, 100);
      };
    }
  }

  // Lifetime totals for the カジノ ranking, from this device's save of real play (never the practice
  // save): bet, won less bet, rolls, line count, JP, SJP and balls drawn. null with no save.
  function stats(id) {
    try {
      const state = JSON.parse(localStorage.getItem("aiglish_sugoroku_" + id) || "null");
      if (!S.valid(state)) return null;
      const n = (v) => (Number.isSafeInteger(v) && v > 0 ? v : 0);
      return { b: n(state.bet), n: Math.round((Number(state.won) || 0) - n(state.bet)), p: n(state.rolls), g: n(state.bingos), j: n(state.jps), s: n(state.sjps), l: n(state.balls), r: n(state.laps), t: n(state.taps) };
    } catch {
      return null;
    }
  }
  window.Sugoroku = Object.freeze({ play, waiting, stats });
})();
