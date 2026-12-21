(function (root) {
  "use strict";
  const duration = 60000,
    durations = [30000, 60000, 120000, 180000],
    maxAnswers = 1200;
  // 用語・年号モード questions carry a kind: "whole" (answer the headword), "blank" (answer the
  // 「」 term), "year" (type the year or the century) or "era" (answer the era, 平安時代 …).
  // Answers only need to be distinct within their kind.
  const kinds = ["whole", "blank", "year", "era"];
  function entryOf(word) {
    const kind = kinds.includes(word.kind) ? word.kind : "",
      meaning = String(word.meanings?.[0]?.text || word.meaning || "")
        .trim()
        .slice(0, 240),
      prompt = String(word.word || word.en || word.prompt || "")
        .trim()
        .slice(0, kind ? 400 : 160);
    // Different events can share a year, so year questions are told apart by their prompt.
    const key = kind === "year" ? "year\n" + prompt : kind + "\n" + meaning;
    return { kind, meaning, prompt, key };
  }
  // (10.341) The sort of answer (a 暗記シート's 人物 / 出来事 / a table's column…): wrong choices are of the same sort first.
  function groupOf(word) {
    const g = typeof word?.group === "string" ? word.group.trim().slice(0, 40) : "";
    return g;
  }
  // (10.344) A question asked as in a 暗記シート's テスト: this many choices (2–6), and no 「選択肢の中にはない」.
  function choicesOf(word) {
    const n = Number(word?.choices);
    return Number.isInteger(n) && n >= 2 && n <= 6 ? n : 0;
  }
  // (10.345) A 暗記シート question's own wrong choices, as its テスト makes them (the word's 【選択肢】, then the words most
  // like it): asked first, before any other answer of the battle.
  function altsOf(word) {
    const meaning = String(word?.meanings?.[0]?.text || word?.meaning || "").trim();
    if (!Array.isArray(word?.alts)) return null;
    const out = [];
    for (const alt of word.alts) {
      const text = typeof alt === "string" ? alt.trim().slice(0, 240) : "";
      if (text && text !== meaning && !out.includes(text)) out.push(text);
      if (out.length === 5) break;
    }
    return out.length ? out : null;
  }
  function pool(words, seed = 0) {
    const seen = new Set(),
      prompts = new Set(),
      result = [],
      random = rng(seed);
    let count = 0;
    for (const word of words || []) {
      const { kind, meaning, prompt, key } = entryOf(word);
      if (
        !meaning ||
        !prompt ||
        seen.has(key) ||
        prompts.has(prompt.toLowerCase())
      )
        continue;
      seen.add(key);
      prompts.add(prompt.toLowerCase());
      count++;
      const group = groupOf(word),
        choices = choicesOf(word);
      const item = {
        prompt,
        meaning,
        ...(kind ? { kind } : {}),
        ...(group ? { group } : {}),
        ...(choices ? { choices } : {}),
        ...(choices && altsOf(word) ? { alts: altsOf(word) } : {}),
        ...(word.duelRef ? { ref: word.duelRef } : {}),
      };
      if (result.length < 120) result.push(item);
      else {
        const index = Math.floor(random() * count);
        if (index < 120) result[index] = item;
      }
    }
    return result;
  }
  function rng(seed) {
    let n = seed >>> 0;
    return () => {
      n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
      return n / 4294967296;
    };
  }
  function shuffle(values, random) {
    const copy = values.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }
  const layouts = new WeakMap();
  function layout(words, seed, cycle) {
    let seeds = layouts.get(words);
    if (!seeds) {
      seeds = new Map();
      layouts.set(words, seeds);
    }
    let plan = seeds.get(seed);
    if (!plan) {
      plan = {
        choices: shuffle(words, rng(seed ^ 3266489917)),
        cycles: new Map(),
      };
      seeds.set(seed, plan);
      if (seeds.size > 2) seeds.delete(seeds.keys().next().value);
    }
    if (!plan.cycles.has(cycle)) {
      plan.cycles.set(
        cycle,
        shuffle(words, rng(seed ^ Math.imul(cycle + 1, 2246822519))),
      );
      if (plan.cycles.size > 40)
        plan.cycles.delete(plan.cycles.keys().next().value);
    }
    return { choices: plan.choices, deck: plan.cycles.get(cycle) };
  }
  function answerPosition(seed, index) {
    const block = Math.floor(index / 10),
      order = (n) =>
        shuffle(
          [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
          rng(seed ^ Math.imul(n + 1, 1597334677)),
        ),
      positions = order(block);
    if (block > 0 && positions[0] === 9 && order(block - 1)[9] === 9)
      [positions[0], positions[1]] = [positions[1], positions[0]];
    return positions[index % 10];
  }
  function question(words, seed, index) {
    if (words.length < 10)
      throw Error("異なる意味を持つ単語が10個以上必要です。");
    const random = rng((seed + Math.imul(index + 1, 2654435761)) >>> 0),
      cycle = Math.floor(index / words.length),
      { deck, choices } = layout(words, seed, cycle),
      word = deck[index % words.length];
    // A year is typed, so there are no choices to make.
    if (word.kind === "year")
      return {
        prompt: word.prompt,
        meaning: word.meaning,
        kind: "year",
        ...(word.ref ? { ref: word.ref } : {}),
        typed: true,
        options: [],
        correct: null,
      };
    // (a 暗記シート's question: a few choices, the answer always among them)
    const few = choicesOf(word),
      position = few ? Math.floor(random() * few) : answerPosition(seed, index),
      absent = !few && position === 9,
      others = [],
      taken = new Set([word.meaning]),
      // Distractors of the same kind first (headwords for headwords, terms for terms), then any.
      // (a group only in rooms of version 12: in a pool without groups these passes take exactly what they did before.
      // A sheet mixed with a word book: a word book's question takes its choices from the word book first, and the other
      // way round, so a 人物 is never the odd one out among English meanings.)
      sameGroup = (item) => (item.group || "") === (word.group || ""),
      passes = word.kind
        ? [
            (item) => item.kind === word.kind && sameGroup(item),
            (item) => item.kind === word.kind,
            (item) => item.kind !== "year",
            () => true,
          ]
        : [(item) => !item.group, () => true];
    const want = few ? few - 1 : 9;
    // (its own wrong choices first, 10.345)
    if (few && Array.isArray(word.alts))
      for (const alt of word.alts)
        if (others.length < want && typeof alt === "string" && !taken.has(alt)) {
          taken.add(alt);
          others.push(alt);
        }
    for (const fits of passes)
      for (let i = 0; i < choices.length && others.length < want; i++) {
        const item = choices[(index * 9 + i) % choices.length];
        if (fits(item) && !taken.has(item.meaning)) {
          taken.add(item.meaning);
          others.push(item.meaning);
        }
      }
    if (others.length < want)
      throw Error("異なる意味を持つ単語が10個以上必要です。");
    if (few) {
      const options = shuffle(others, random);
      options.splice(position, 0, word.meaning);
      return {
        prompt: word.prompt,
        meaning: word.meaning,
        ...(word.kind ? { kind: word.kind } : {}),
        ...(word.ref ? { ref: word.ref } : {}),
        few: true,
        options,
        correct: position,
      };
    }
    const options = shuffle(absent ? others : others.slice(0, 8), random);
    if (!absent) options.splice(position, 0, word.meaning);
    return {
      prompt: word.prompt,
      meaning: word.meaning,
      ...(word.kind ? { kind: word.kind } : {}),
      ...(word.ref ? { ref: word.ref } : {}),
      options: [...options, "選択肢の中にはない"],
      correct: absent ? 9 : options.indexOf(word.meaning),
    };
  }
  // Year answers: digits only; full-width digits are accepted and leading zeros ignored.
  function yearOf(text) {
    return String(text ?? "")
      .replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0))
      .replace(/[^0-9]/g, "")
      .replace(/^0+(?=\d)/, "")
      .slice(0, 4);
  }
  const correctness = new WeakMap();
  function correctChoice(words, seed, index) {
    let seeds = correctness.get(words);
    if (!seeds) {
      seeds = new Map();
      correctness.set(words, seeds);
    }
    let choices = seeds.get(seed);
    if (!choices) {
      choices = new Map();
      seeds.set(seed, choices);
      if (seeds.size > 2) seeds.delete(seeds.keys().next().value);
    }
    if (!choices.has(index))
      choices.set(index, question(words, seed, index).correct);
    return choices.get(index);
  }
  const pass = 10;
  // Whether an answer record is right: a choice for choice questions, typed digits for years.
  function isRight(words, seed, index, answer) {
    if (answer?.choice === pass) return false;
    const correct = correctChoice(words, seed, index);
    if (correct === null)
      return (
        typeof answer?.typed === "string" &&
        yearOf(answer.typed) !== "" &&
        yearOf(answer.typed) === yearOf(question(words, seed, index).meaning)
      );
    return correct === answer?.choice;
  }
  const eventCatalog = [
    {
      id: "double",
      name: "ダブル",
      hint: "正解すると得点2倍！",
      group: "得点",
      description: "正解の獲得点が2倍。",
      recommended: true,
    },
    {
      id: "triple",
      name: "トリプル",
      hint: "正解すると得点3倍！",
      group: "得点",
      description: "正解の獲得点が3倍。",
      recommended: false,
    },
    {
      id: "half",
      name: "ハーフ",
      hint: "正解の得点が半分に",
      group: "得点",
      description: "正解の獲得点が半分。",
      recommended: false,
    },
    {
      id: "reset",
      name: "リセット注意",
      hint: "ミスすると自分の点が0に！",
      group: "特殊",
      description: "ミスすると自分の累積スコアが0。",
      recommended: false,
    },
    {
      id: "attack",
      name: "全員に攻撃",
      hint: "正解で相手全員の点を削れる！",
      group: "特殊",
      description: "正解で相手全員からイベント点を減点。",
      recommended: false,
    },
    {
      id: "gift",
      name: "相手にプレゼント",
      hint: "ミスすると相手に点が入る",
      group: "特殊",
      description: "ミスで相手全員にイベント点を加点。",
      recommended: false,
    },
    {
      id: "steal",
      name: "横取り",
      hint: "首位から点を奪え！",
      group: "順位",
      description: "開始時の首位からイベント点を奪う。同点首位は全員対象。",
      recommended: false,
    },
    {
      id: "chase",
      name: "首位を追え",
      hint: "首位以外は正解で2倍！",
      group: "順位",
      description: "開始時に首位でなかった人の正解点が2倍。",
      recommended: false,
    },
    {
      id: "pressure",
      name: "首位の重圧",
      hint: "首位はミスの失点が2倍",
      group: "順位",
      description: "開始時の首位はミスの失点が2倍。",
      recommended: false,
    },
    {
      id: "comeback",
      name: "最下位の逆襲",
      hint: "最下位は正解で3倍！",
      group: "順位",
      description: "開始時の最下位は正解点が3倍。",
      recommended: false,
    },
    {
      id: "hunt",
      name: "僅差の勝負",
      hint: "正解で一つ上の相手を減点！",
      group: "順位",
      description: "正解で開始時の一つ上の順位の相手全員を減点。",
      recommended: false,
    },
    {
      id: "lead",
      name: "独走ボーナス",
      hint: "首位は正解でボーナス",
      group: "順位",
      description: "開始時の首位は正解にイベント点を追加。",
      recommended: false,
    },
    {
      id: "comboBoost",
      name: "コンボ加速",
      hint: "正解1回でコンボ2段階アップ！",
      group: "コンボ",
      description: "正解1回でコンボが2段階進む。",
      recommended: true,
    },
    {
      id: "comboGuard",
      name: "コンボ保護",
      hint: "ミスしてもコンボが切れない",
      group: "コンボ",
      description: "ミスしてもコンボが切れない。失点と3秒待ちは残る。",
      recommended: true,
    },
    {
      id: "comboCashout",
      name: "コンボ清算",
      hint: "コンボを得点に交換！",
      group: "コンボ",
      description: "開始時にコンボ数×イベント点を加点してコンボを0に。",
      recommended: false,
    },
    {
      id: "streak",
      name: "連続正解チャレンジ",
      hint: "3連続正解でボーナス！",
      group: "チャレンジ",
      description: "期間中に3連続正解で一度だけイベント点を追加。",
      recommended: true,
    },
    {
      id: "perfect",
      name: "全問正解チャレンジ",
      hint: "3問以上全問正解でボーナス！",
      group: "チャレンジ",
      description: "期間中3問以上、全問正解なら終了時にイベント点を追加。",
      recommended: true,
    },
    {
      id: "first",
      name: "初速勝負",
      hint: "最初に正解した人にボーナス！",
      group: "チャレンジ",
      description: "期間中、最初に正解した1人にイベント点を追加。",
      recommended: true,
    },
    {
      id: "last",
      name: "ラストチャンス",
      hint: "最後の3秒の正解にボーナス！",
      group: "チャレンジ",
      description: "終了までの最後の3秒間、正解にイベント点を追加。",
      recommended: true,
    },
    {
      id: "speed",
      name: "スピード勝負",
      hint: "3秒以内に答えるとボーナス！",
      group: "チャレンジ",
      description: "問題が出て3秒以内の正解にイベント点を追加。",
      recommended: true,
    },
    {
      id: "careful",
      name: "慎重に回答",
      hint: "正解でボーナス、ミスは失点3倍",
      group: "得点",
      description: "正解にイベント点を追加。ミスの失点は3倍。",
      recommended: false,
    },
    {
      id: "safe",
      name: "ノーペナルティ",
      hint: "ミスしても減点なし！",
      group: "得点",
      description: "ミスの失点が0。コンボ解除と3秒待ちは残る。",
      recommended: true,
    },
    {
      id: "fixed",
      name: "得点固定",
      hint: "正解の得点がコンボに関係なく一定",
      group: "得点",
      description: "コンボに関係なく正解は設定した基本得点。",
      recommended: true,
    },
    {
      id: "risk",
      name: "一発勝負",
      hint: "最初の1問だけ得点も失点も3倍！",
      group: "チャレンジ",
      description: "期間中の最初の回答だけ得点・失点が3倍。",
      recommended: false,
    },
    {
      id: "shield",
      name: "盾",
      hint: "次の失点を1回防ぐ盾をもらえる",
      group: "特殊",
      description: "次の失点を1回防ぐ。終了後も持ち越し、重複はしない。",
      recommended: true,
    },
    {
      id: "counter",
      name: "カウンター",
      hint: "次に受けた攻撃の半分を返す",
      group: "特殊",
      description:
        "次に受けた攻撃の半分を返す。終了後も持ち越し、重複はしない。",
      recommended: false,
    },
    {
      id: "share",
      name: "おすそ分け",
      hint: "正解で相手にも点をおすそ分け",
      group: "特殊",
      description: "正解で自分に通常点、相手全員にイベント点の半分を加点。",
      recommended: true,
    },
    {
      id: "cooperate",
      name: "全員で達成",
      hint: "全員で人数×3問正解すると全員に点！",
      group: "チャレンジ",
      description: "期間中の合計正解が人数×3問で全員にイベント点。",
      recommended: true,
    },
    {
      id: "collective",
      name: "連帯責任",
      hint: "ミスすると全員が減点",
      group: "特殊",
      description: "ミスの通常失点に加えて全員からイベント点を減点。",
      recommended: false,
    },
    {
      id: "bank",
      name: "得点を貯金",
      hint: "正解点を貯めて最後にまとめて加点",
      group: "特殊",
      description: "期間中の正解点をため、終了時にまとめて加点。",
      recommended: true,
    },
  ];
  const eventTypes = eventCatalog.map((event) => event.id),
    recommendedEvents = eventCatalog
      .filter((event) => event.recommended)
      .map((event) => event.id);
  const defaultRules = {
    points: 100,
    combo: 1.1,
    answerBonus: 10,
    events: false,
    eventTypes: eventTypes.slice(0, 6),
    eventSeconds: 8,
    eventPoints: 100,
  };
  // New rooms: an event every 30 seconds.
  const newRules = { ...defaultRules, eventEvery: 30 };
  // Seconds between events. Rooms from before this setting have none and keep 15.
  const eventIntervals = [15, 30, 45, 60];
  function eventEvery(rules) {
    return (rules?.eventEvery ?? 15) * 1000;
  }
  function validRules(r) {
    return (
      !!r &&
      (r.eventEvery === undefined || eventIntervals.includes(r.eventEvery)) &&
      Number.isInteger(r.points) &&
      r.points >= 1 &&
      r.points <= 10000 &&
      Number.isFinite(r.combo) &&
      r.combo >= 1 &&
      r.combo <= 3 &&
      Number.isInteger(r.answerBonus) &&
      r.answerBonus >= 0 &&
      r.answerBonus <= 1000 &&
      typeof r.events === "boolean" &&
      Array.isArray(r.eventTypes) &&
      r.eventTypes.length <= 30 &&
      new Set(r.eventTypes).size === r.eventTypes.length &&
      r.eventTypes.every((t) => eventTypes.includes(t)) &&
      (!r.events || r.eventTypes.length > 0) &&
      Number.isInteger(r.eventSeconds) &&
      r.eventSeconds >= 3 &&
      r.eventSeconds <= 15 &&
      Number.isInteger(r.eventPoints) &&
      r.eventPoints >= 0 &&
      r.eventPoints <= 10000
    );
  }
  function validDuration(limit) {
    return (
      Number.isInteger(limit) &&
      limit >= 15000 &&
      limit <= 600000 &&
      limit % 5000 === 0
    );
  }
  function eventAt(seed, at, rules) {
    const every = eventEvery(rules);
    if (!rules?.events || !rules.eventTypes.length || at < every) return null;
    const slot = Math.floor(at / every);
    if (at % every >= rules.eventSeconds * 1000) return null;
    const type =
      rules.eventTypes[
        Math.floor(
          rng(seed ^ Math.imul(slot, 374761393))() * rules.eventTypes.length,
        )
      ];
    return { type, until: slot * every + rules.eventSeconds * 1000 };
  }
  function eventPreview(seed, at, rules, limit = 600000) {
    if (!rules?.events) return null;
    const every = eventEvery(rules),
      start = (Math.floor(at / every) + 1) * every;
    if (start >= limit || start - at > 3000) return null;
    const next = eventAt(seed, start, rules);
    return next ? { ...next, start } : null;
  }
  // A year question takes typed digits (or 「わからない」); every other question takes a choice.
  function validAnswer(room, index, answer, lastChoice) {
    if (correctChoice(room.pool, room.seed, index) === null)
      return answer.choice === undefined
        ? typeof answer.typed === "string" && /^[0-9]{1,4}$/.test(answer.typed)
        : answer.choice === pass && lastChoice === pass;
    return (
      answer.typed === undefined &&
      Number.isInteger(answer.choice) &&
      answer.choice >= 0 &&
      answer.choice <= lastChoice
    );
  }
  function replay(room, elapsed, cashOutBank = false) {
    room = { duration, missPenalty: 50, ...room };
    const rules = room.rules || defaultRules;
    if (
      !validRules(rules) ||
      !validDuration(room.duration) ||
      !Number.isInteger(room.missPenalty) ||
      room.missPenalty < 0 ||
      room.missPenalty > 1000
    )
      throw Error("対戦の設定を確認できません。");
    elapsed = Math.max(0, Math.min(room.duration, elapsed ?? room.duration));
    // 「わからない」 (choice 10) exists from version 10 rooms on, and in solo play (no version).
    const lastChoice = room.version && room.version < 10 ? 9 : pass;
    const ids = Object.keys(room.players).sort(),
      values = {},
      timeline = [],
      shields = {},
      counters = {};
    for (const id of ids) {
      const answers = room.players[id].answers;
      if (!Array.isArray(answers) || answers.length > maxAnswers)
        throw Error("回答記録を確認できません。");
      values[id] = { total: 0, combo: 0 };
      let last = -1,
        unlockAt = 0,
        previousRight = true;
      answers.forEach((answer, index) => {
        if (
          !Number.isFinite(answer.at) ||
          answer.at < 0 ||
          answer.at >= room.duration ||
          answer.at < last ||
          answer.at < unlockAt ||
          !validAnswer(room, index, answer, lastChoice) ||
          (answer.shownAt !== undefined &&
            (!Number.isFinite(answer.shownAt) ||
              answer.shownAt < Math.max(0, last) ||
              answer.shownAt > answer.at))
        )
          throw Error("回答記録を確認できません。");
        const shownAt =
          answer.shownAt ?? Math.max(0, last + (previousRight ? 180 : 3000));
        last = answer.at;
        const correct = correctChoice(room.pool, room.seed, index),
          right = isRight(room.pool, room.seed, index, answer),
          skipped = answer.choice === pass;
        if (!right) unlockAt = answer.at + 3000;
        previousRight = right;
        if (answer.at <= elapsed)
          timeline.push({
            kind: "answer",
            order: 2,
            id,
            index,
            at: answer.at,
            right,
            // Seeing that the meaning is missing from the choices is worth double.
            absent: right && correct === 9,
            skipped,
            shownAt,
          });
      });
    }
    if (rules.events)
      for (
        let start = eventEvery(rules);
        start < room.duration && start <= elapsed;
        start += eventEvery(rules)
      ) {
        const event = eventAt(room.seed, start, rules),
          end = Math.min(event.until, room.duration);
        timeline.push({
          kind: "start",
          order: 1,
          at: start,
          type: event.type,
          end,
        });
        if (end <= elapsed) timeline.push({ kind: "end", order: 0, at: end });
      }
    timeline.sort(
      (a, b) =>
        a.at - b.at ||
        a.order - b.order ||
        (a.id || "").localeCompare(b.id || "") ||
        (a.index || 0) - (b.index || 0),
    );
    let active = null;
    function loss(id, amount, source) {
      if (amount <= 0) return 0;
      if (shields[id]) {
        shields[id] = false;
        return 0;
      }
      values[id].total -= amount;
      if (source && source !== id && counters[id]) {
        counters[id] = false;
        loss(source, Math.round(amount / 2));
      }
      return amount;
    }
    for (const entry of timeline) {
      if (entry.kind === "start") {
        const levels = [...new Set(ids.map((id) => values[id].total))].sort(
            (a, b) => b - a,
          ),
          ranks = Object.fromEntries(
            ids.map((id) => [id, levels.indexOf(values[id].total)]),
          );
        active = {
          ...entry,
          ranks,
          lastRank: levels.length - 1,
          correct: Object.fromEntries(ids.map((id) => [id, 0])),
          misses: {},
          streaks: {},
          awarded: {},
          used: {},
          bank: {},
          first: false,
          cooperated: false,
        };
        if (entry.type === "comboCashout")
          for (const id of ids) {
            values[id].total += values[id].combo * rules.eventPoints;
            values[id].combo = 0;
          }
        if (entry.type === "shield") for (const id of ids) shields[id] = true;
        if (entry.type === "counter") for (const id of ids) counters[id] = true;
        continue;
      }
      if (entry.kind === "end") {
        if (active?.type === "perfect")
          for (const id of ids)
            if (active.correct[id] >= 3 && !active.misses[id])
              values[id].total += rules.eventPoints;
        if (active?.type === "bank")
          for (const id of ids) values[id].total += active.bank[id] || 0;
        active = null;
        continue;
      }
      const { id, right } = entry,
        v = values[id],
        type = active?.type;
      if (right) {
        let gain = rules.points * (1 + v.combo * (rules.combo - 1));
        if (type === "fixed") gain = rules.points;
        if (entry.absent) gain *= 2;
        if (type === "double" || (type === "chase" && active.ranks[id] > 0))
          gain *= 2;
        if (
          type === "triple" ||
          (type === "comeback" && active.ranks[id] === active.lastRank)
        )
          gain *= 3;
        if (type === "half") gain *= 0.5;
        if (type === "risk" && !active.used[id]) gain *= 3;
        gain = Math.round(gain);
        if (type === "careful" || (type === "lead" && active.ranks[id] === 0))
          gain += rules.eventPoints;
        if (type === "first" && !active.first) {
          gain += rules.eventPoints;
          active.first = true;
        }
        if (type === "last" && active.end - entry.at <= 3000)
          gain += rules.eventPoints;
        if (type === "speed" && entry.at - entry.shownAt <= 3000)
          gain += rules.eventPoints;
        if (active) {
          active.correct[id]++;
          active.streaks[id] = (active.streaks[id] || 0) + 1;
          if (
            type === "streak" &&
            active.streaks[id] >= 3 &&
            !active.awarded[id]
          ) {
            gain += rules.eventPoints;
            active.awarded[id] = true;
          }
        }
        if (type === "bank") active.bank[id] = (active.bank[id] || 0) + gain;
        else v.total += gain;
        v.combo += type === "comboBoost" ? 2 : 1;
        if (["attack", "hunt", "steal"].includes(type))
          for (const other of ids) {
            if (other === id) continue;
            if (type === "hunt" && active.ranks[other] !== active.ranks[id] - 1)
              continue;
            if (type === "steal" && active.ranks[other] !== 0) continue;
            const amount =
              type === "steal"
                ? Math.min(rules.eventPoints, Math.max(0, values[other].total))
                : rules.eventPoints;
            const taken = loss(other, amount, id);
            if (type === "steal") v.total += taken;
          }
        if (type === "share")
          for (const other of ids)
            if (other !== id)
              values[other].total += Math.round(rules.eventPoints / 2);
        if (
          type === "cooperate" &&
          !active.cooperated &&
          Object.values(active.correct).reduce(
            (sum, count) => sum + count,
            0,
          ) >=
            ids.length * 3
        ) {
          for (const other of ids) values[other].total += rules.eventPoints;
          active.cooperated = true;
        }
      } else if (entry.skipped) {
        // 「わからない」: no penalty of any kind, but the combo breaks and it is not a correct answer.
        v.combo = 0;
        if (active) {
          active.misses[id] = true;
          active.streaks[id] = 0;
        }
      } else {
        let penalty = room.missPenalty;
        if (type === "safe") penalty = 0;
        if (type === "careful" || (type === "risk" && !active.used[id]))
          penalty *= 3;
        if (type === "pressure" && active.ranks[id] === 0) penalty *= 2;
        if (type === "reset") {
          if (shields[id]) shields[id] = false;
          else v.total = 0;
        } else loss(id, penalty);
        if (type !== "comboGuard") v.combo = 0;
        if (active) {
          active.misses[id] = true;
          active.streaks[id] = 0;
        }
        if (type === "gift")
          for (const other of ids)
            if (other !== id) values[other].total += rules.eventPoints;
        if (type === "collective")
          for (const other of ids) loss(other, rules.eventPoints, id);
      }
      if (active) active.used[id] = true;
    }
    if (cashOutBank && active?.type === "bank")
      for (const id of ids) values[id].total += active.bank[id] || 0;
    return values;
  }
  function score(
    words,
    seed,
    answers,
    limit = duration,
    missPenalty = 50,
    rules = defaultRules,
    elapsed,
  ) {
    return replay(
      {
        pool: words,
        seed,
        players: { self: { answers } },
        duration: limit,
        missPenalty,
        rules,
      },
      elapsed,
    ).self;
  }
  function finalScore(
    words,
    seed,
    answers,
    limit = duration,
    missPenalty = 50,
    rules = defaultRules,
    elapsed,
  ) {
    const base = replay(
        {
          pool: words,
          seed,
          players: { self: { answers } },
          duration: limit,
          missPenalty,
          rules,
        },
        elapsed,
        true,
      ).self,
      answered = countAnswered(answers),
      bonus = answered * rules.answerBonus;
    return {
      base: base.total,
      bonus,
      answered,
      total: base.total + bonus,
    };
  }
  // 「わからない」 earns no answer bonus, so passing cannot be repeated for points.
  function countAnswered(answers) {
    return answers.filter((answer) => answer.choice !== pass).length;
  }
  function roomScores(room, final = false, elapsed) {
    const values = replay(room, final ? room.duration : elapsed);
    if (final)
      for (const [id, value] of Object.entries(values)) {
        value.answered = countAnswered(room.players[id].answers);
        value.bonus = value.answered * (room.rules || defaultRules).answerBonus;
        value.base = value.total;
        value.total += value.bonus;
      }
    return values;
  }
  // Weighted reservoir: previous errors are more likely, but mastered words keep a nonzero chance.
  function poolSampler(seed, weak = false) {
    const random = rng(seed),
      seen = new Set(),
      prompts = new Set(),
      ranked = [];
    return {
      add(word) {
        const { kind, meaning, prompt, key: id } = entryOf(word);
        if (
          !meaning ||
          !prompt ||
          seen.has(id) ||
          prompts.has(prompt.toLowerCase())
        )
          return;
        seen.add(id);
        prompts.add(prompt.toLowerCase());
        const h = word.duelHistory || [],
          weight = weak
            ? 1 +
              h.filter((s) => s === "bad").length * 3 +
              h.filter((s) => s === "so").length +
              (word.duelStatus === "bad" ? 6 : word.duelStatus === "so" ? 3 : 0)
            : 1,
          key = -Math.log(Math.max(random(), 1e-10)) / weight;
        if (ranked.length === 120 && key >= ranked[119].key) return;
        let lo = 0,
          hi = ranked.length;
        while (lo < hi) {
          const mid = (lo + hi) >>> 1;
          if (ranked[mid].key <= key) lo = mid + 1;
          else hi = mid;
        }
        ranked.splice(lo, 0, {
          key,
          word: {
            word: prompt,
            meaning,
            ...(kind ? { kind } : {}),
            ...(groupOf(word) ? { group: groupOf(word) } : {}),
            ...(choicesOf(word) ? { choices: choicesOf(word) } : {}),
            ...(choicesOf(word) && altsOf(word) ? { alts: altsOf(word) } : {}),
            ...(word.duelRef ? { duelRef: word.duelRef } : {}),
          },
        });
        if (ranked.length > 120) ranked.pop();
      },
      result: () =>
        pool(
          ranked.map((x) => x.word),
          seed,
        ),
    };
  }
  function selectPool(candidates, seed, weak = false) {
    const sampler = poolSampler(seed, weak);
    for (const word of candidates) sampler.add(word);
    return sampler.result();
  }
  function placements(room) {
    const scores = roomScores(room, true),
      entries = Object.entries(room.players).map(([id, player]) => ({
        id,
        abandoned: !!player.abandoned,
        score: scores[id].total,
      }));
    entries.sort(
      (a, b) =>
        Number(a.abandoned) - Number(b.abandoned) ||
        b.score - a.score ||
        a.id.localeCompare(b.id),
    );
    if (entries.every((entry) => entry.abandoned)) return null;
    for (let i = 0; i < entries.length; ) {
      let end = i + 1;
      while (
        end < entries.length &&
        entries[end].abandoned === entries[i].abandoned &&
        (entries[i].abandoned || entries[end].score === entries[i].score)
      )
        end++;
      for (let j = i; j < end; j++) {
        entries[j].place = i + 1;
      }
      i = end;
    }
    return entries;
  }
  // Rooms with term questions need version 11; others stay at 10 so older apps can still join.
  // Older apps would place events every 15 seconds, so another interval also needs version 11.
  function versionFor(pool, rules) {
    // 12: questions with a group (10.341, 暗記シート). An app from before cannot play them the same way, so it does not
    // take such a room.
    // 13: questions with their own number of choices (10.344, a 暗記シート asked as in its テスト).
    // 14: questions with their own wrong choices (10.345).
    if ((pool || []).some((word) => word.alts)) return 14;
    if ((pool || []).some((word) => word.choices)) return 13;
    if ((pool || []).some((word) => word.group)) return 12;
    return (pool || []).some((word) => word.kind) ||
      (rules?.eventEvery !== undefined && rules.eventEvery !== 15)
      ? 11
      : 10;
  }
  function validRoom(room) {
    try {
      if (
        !(
          [7, 8, 9, 10, 11, 12, 13, 14].includes(room?.version) &&
          (room.version < 8 ||
            (room.matchType === "casual" &&
              validRules(room.rules) &&
              (room.version >= 11 || [undefined, 15].includes(room.rules.eventEvery)) &&
              Array.isArray(room.books) &&
              room.books.length >= 1 &&
              room.books.length <= 10 &&
              new Set(room.books).size === room.books.length &&
              room.books.every(
                (book) =>
                  typeof book === "string" &&
                  book.length > 0 &&
                  book.length <= 160,
              ) &&
              room.books[0] === room.book &&
              room.pool?.every((word) =>
                room.books.includes(word.ref?.book),
              ))) &&
          room.matchType === "casual" &&
          Number.isInteger(room.missPenalty) &&
          room.missPenalty >= 0 &&
          room.missPenalty <= 1000 &&
          validDuration(room.duration) &&
          [2, 3, 4].includes(room.capacity) &&
          typeof room.book === "string" &&
          room.book.length > 0 &&
          room.book.length <= 160 &&
          Number.isInteger(room.seed) &&
          Array.isArray(room.pool) &&
          room.pool.length >= 10 &&
          room.pool.length <= 120 &&
          room.pool.every(
            (word) =>
              typeof word.prompt === "string" &&
              typeof word.meaning === "string" &&
              // Term questions exist from version 11 on; a year is 1–4 digits.
              (word.kind === undefined ||
                (room.version >= 11 && kinds.includes(word.kind))) &&
              (word.alts === undefined ||
                (room.version >= 14 &&
                  word.choices !== undefined &&
                  Array.isArray(word.alts) &&
                  word.alts.length >= 1 &&
                  word.alts.length <= 5 &&
                  word.alts.every((alt) => typeof alt === "string" && alt.length > 0 && alt.length <= 240 && alt !== word.meaning))) &&
              (word.choices === undefined ||
                (room.version >= 13 &&
                  Number.isInteger(word.choices) &&
                  word.choices >= 2 &&
                  word.choices <= 6)) &&
              (word.group === undefined ||
                (room.version >= 12 &&
                  typeof word.group === "string" &&
                  word.group.length > 0 &&
                  word.group.length <= 40)) &&
              (word.kind !== "year" || /^[0-9]{1,4}$/.test(word.meaning)) &&
              word.prompt.length <= (word.kind ? 400 : 160) &&
              (word.ref?.term === undefined ||
                (typeof word.ref.term === "string" &&
                  word.ref.term.length <= 200)) &&
              word.meaning.length <= 240 &&
              word.ref &&
              typeof word.ref.num === "string" &&
              word.ref.num.length <= 80 &&
              typeof word.ref.mid === "string" &&
              word.ref.mid.length <= 80 &&
              typeof word.ref.sig === "string" &&
              word.ref.sig.length > 0 &&
              word.ref.sig.length <= 8192 &&
              Number.isInteger(word.ref.count) &&
              word.ref.count > 0 &&
              word.ref.count <= 100,
          ) &&
          new Set(room.pool.map((word) => entryOf(word).key)).size ===
            room.pool.length &&
          new Set(room.pool.map((word) => word.meaning)).size >= 10 &&
          room.players &&
          typeof room.host === "string" &&
          room.players[room.host] &&
          Object.keys(room.players).length >= 1 &&
          Object.keys(room.players).length <= room.capacity &&
          ["waiting", "playing", "finished", "cancelled"].includes(room.status)
        )
      )
        return false;
      roomScores(room);
      if (
        ["playing", "finished"].includes(room.status) &&
        Object.keys(room.players).length !== room.capacity
      )
        return false;
      if (
        room.status === "finished" &&
        (!room.result ||
          !Object.keys(room.players).every(
            (id) =>
              Number.isFinite(room.result.scores?.[id]) &&
              Number.isInteger(room.result.places?.[id]) &&
              room.result.places[id] >= 1 &&
              room.result.places[id] <= room.capacity,
          ))
      )
        return false;
      return true;
    } catch {
      return false;
    }
  }
  const model = {
    defaultRules,
    newRules,
    eventEvery,
    eventIntervals,
    eventCatalog,
    recommendedEvents,
    eventPreview,
    eventTypes,
    validRules,
    validDuration,
    eventAt,
    correctChoice,
    isRight,
    yearOf,
    versionFor,
    pass,
    roomScores,
    poolSampler,
    selectPool,
    duration,
    durations,
    maxAnswers,
    pool,
    question,
    score,
    finalScore,
    placements,
    validRoom,
  };
  root.WordDuelModel = model;
  if (typeof module !== "undefined") module.exports = model;
})(typeof window === "undefined" ? globalThis : window);
