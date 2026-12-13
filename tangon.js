// タンゴン (10.285, 10.295 slower, 10.296 calmer still, 10.297 moving again but changing very slowly): which picture of Tangon to show, and what he says.
// The picture follows Japan time (the same for every viewer): 0:00-6:00 asleep in bed, 8:00-8:40 and 16:30-18:00 off
// to school, from 20:00 drowsy, otherwise a random pose that changes now and then; while he speaks, the talking one.
// A player may fix one pose for others to see (設定); "auto" follows the clock.
(function (root) {
  "use strict";
  const DIR = "assets/tangon/";
  const POSES = Object.freeze({
    study: "勉強中",
    read: "読書",
    chair: "くつろぐ",
    coffee: "コーヒー",
    phone: "スマホ",
    wave: "手を振る",
    hooray: "ばんざい",
  });
  const RANDOM = ["study", "read", "chair", "coffee", "phone", "wave", "hooray"];
  const src = (pose) => DIR + ({ asleep: "bed", drowsy: "sleepy" }[pose] || pose) + ".webp";
  // (10.296) The same picture held still (its first frame, a tenth of the size): shown at once when
  // the tab opens while the moving picture loads, and all the time with motion calm/off (10.297).
  const still = (pose) => DIR + "still/" + ({ asleep: "bed", drowsy: "sleepy" }[pose] || pose) + ".webp";
  // Minutes of the day in Japan.
  function japanMinutes(now = Date.now()) {
    const d = new Date(now + 9 * 3600000);
    return d.getUTCHours() * 60 + d.getUTCMinutes();
  }
  function timePose(now = Date.now()) {
    const t = japanMinutes(now);
    if (t < 360) return "asleep";
    if ((t >= 480 && t < 520) || (t >= 990 && t < 1080)) return "school";
    if (t >= 1200) return "drowsy";
    return null;
  }
  // The pose for this moment: a fixed one, the clock's, or a random one that holds for `hold` ms.
  function pose(choice = "auto", now = Date.now(), seed = 0, hold = 180000) {
    if (choice && choice !== "auto" && POSES[choice]) return choice;
    const t = timePose(now);
    if (t) return t;
    const slot = Math.floor(now / hold) + seed;
    // (10.297) Keep the hash unsigned: a negative one picked RANDOM[-n] (undefined) in about
    // four slots in ten, so no picture loaded and the card started blank.
    let a = Math.imul(slot, 2654435761) >>> 0;
    a = (a ^ (a >>> 15)) >>> 0;
    return RANDOM[a % RANDOM.length];
  }
  // What he says: picked from lines whose condition fits (the time, today's study, the streak), one per `hold`.
  const LINES = [
    [(c) => c.t < 360, ["…すやすや。", "（寝ている）"]],
    [(c) => c.t >= 360 && c.t < 600, ["おはよう。今日も一歩ずつだペン。", "朝の単語は頭に残りやすいペン。", "朝ごはんは食べたか？"]],
    [(c) => c.t >= 1200, ["そろそろ眠いペン…", "夜ふかしはほどほどにするペン。", "今日の復習、5分だけやるか？"]],
    [(c) => c.today === 0, ["今日はまだ勉強していないペン。", "1単語からでいいペン。", "さあ、始めるペン。"]],
    [(c) => c.today > 0 && c.today < 1800, ["いい出だしだペン。", "その調子だペン。", "あと少し続けてみるか？"]],
    [(c) => c.today >= 3600, ["今日はもうたっぷり勉強したペン。", "えらい。休むのも大事だペン。", "今日のきみは輝いているペン。"]],
    [(c) => c.streak >= 3, [(c) => c.streak + "日連続、なかなかやるペン。", (c) => "連続" + c.streak + "日。続けることが一番だペン。"]],
    [() => true, ["単語は使うと覚えるペン。", "わからないは、伸びしろだペン。", "コーヒーでも飲むか。", "バラは今日もきれいだペン。", "帽子の角度、決まってるペン？", "ランキング、上を目指すペン。"]],
  ];
  function line(ctx = {}, now = Date.now(), hold = 180000) {
    const c = { t: japanMinutes(now), today: Math.max(0, Number(ctx.today) || 0), streak: Math.max(0, Number(ctx.streak) || 0) };
    const pool = [];
    // Asleep, he only sleeps (unless a pose is fixed in Settings: then he is awake, ctx.awake).
    for (const [fits, lines] of c.t < 360 && !ctx.awake ? LINES.slice(0, 1) : LINES.slice(1)) if (fits(c)) pool.push(...lines);
    if (!pool.length) return "";
    const pick = pool[Math.floor(now / hold) % pool.length];
    return typeof pick === "function" ? pick(c) : pick;
  }
  // (10.291) The choices in Settings: "auto" or one of the everyday poses (not the sleeping ones).
  const CHOICES = Object.freeze(["auto", "study", "read", "chair", "coffee", "phone", "wave", "hooray"]);
  const valid = (choice) => CHOICES.includes(choice);
  const api = { POSES, CHOICES, valid, src, still, japanMinutes, timePose, pose, line };
  if (typeof module === "object" && module.exports) module.exports = api;
  root.Tangon = Object.freeze(api);
})(typeof window !== "undefined" ? window : globalThis);
