import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AUTO_ADVANCE_MS,
  BLITZ_LIVES,
  BLITZ_MS,
  EMPTY_RECORDS,
  SOUND_KEY,
  applySoundToggle,
  averageMs,
  comboMultiplier,
  cueForAnswer,
  dingPitch,
  handWeight,
  isHandTimeout,
  nextLives,
  noteHand,
  noteRecords,
  readSound,
  scoreGain,
  settleAnswer,
  shouldAutoAdvance,
  sprintEnded,
  topMisses,
  weightedPool,
} from "./matrix-game.ts";

const play = {
  ok: true,
  timeout: false,
  elapsedMs: 1000,
  limitMs: BLITZ_MS,
  lives: BLITZ_LIVES,
  pace: "blitz" as const,
  streak: 0,
  hand: "AKs",
  book: {},
};

test("пауза перед автопереходом укладывается в 600–900 мс", () => {
  assert.ok(AUTO_ADVANCE_MS >= 600 && AUTO_ADVANCE_MS <= 900);
});

test("верный ответ сам открывает следующую руку, ошибка — нет", () => {
  const hit = settleAnswer(play);
  assert.equal(hit.ok, true);
  assert.equal(hit.autoAdvance, true);
  assert.equal(hit.streak, 1);
  assert.equal(hit.lives, BLITZ_LIVES);

  const miss = settleAnswer({ ...play, ok: false, hand: "72o" });
  assert.equal(miss.ok, false);
  assert.equal(miss.autoAdvance, false);
  assert.equal(miss.streak, 0);
  assert.equal(miss.lives, BLITZ_LIVES - 1);
  assert.equal(shouldAutoAdvance(false, false), false);
});

test("таймаут блица считается ошибкой и не перелистывает руку", () => {
  assert.equal(isHandTimeout(BLITZ_MS - 1, BLITZ_MS), false);
  assert.equal(isHandTimeout(BLITZ_MS, BLITZ_MS), true);

  const late = settleAnswer({ ...play, ok: true, timeout: true, elapsedMs: BLITZ_MS });
  assert.equal(late.ok, false);
  assert.equal(late.autoAdvance, false);
  assert.equal(late.streak, 0);
  assert.equal(late.lives, 2);
  assert.equal(late.gain.points, 0);
  assert.equal(late.book["AKs"]?.misses, 1);
});

test("три ошибки в блице заканчивают сессию без автоперехода", () => {
  let lives = BLITZ_LIVES;
  let ended = false;
  for (let i = 0; i < 3; i++) {
    const step = settleAnswer({ ...play, ok: false, lives, hand: "72o" });
    lives = step.lives;
    ended = step.ended;
    assert.equal(step.autoAdvance, false);
  }
  assert.equal(lives, 0);
  assert.equal(ended, true);
  assert.equal(nextLives(0, false), 0);
});

test("множитель растёт на 5, 10 и 20, бонус скорости тает к концу лимита", () => {
  assert.equal(comboMultiplier(0), 1);
  assert.equal(comboMultiplier(4), 1);
  assert.equal(comboMultiplier(5), 2);
  assert.equal(comboMultiplier(9), 2);
  assert.equal(comboMultiplier(10), 3);
  assert.equal(comboMultiplier(19), 3);
  assert.equal(comboMultiplier(20), 5);

  const fast = scoreGain(true, 5, 0, BLITZ_MS);
  assert.equal(fast.multiplier, 2);
  assert.equal(fast.speed, 50);
  assert.equal(fast.points, 250);

  const slow = scoreGain(true, 5, BLITZ_MS, BLITZ_MS);
  assert.equal(slow.speed, 0);
  assert.equal(slow.points, 200);
  assert.deepEqual(scoreGain(false, 5, 0, BLITZ_MS), { points: 0, multiplier: 1, speed: 0 });

  const level = settleAnswer({ ...play, streak: 4, elapsedMs: 0, pace: "off" });
  assert.equal(level.leveledUp, true);
  assert.equal(level.cue, "level");
  assert.equal(settleAnswer({ ...play, streak: 2, pace: "off" }).cue, "ok");
  assert.equal(cueForAnswer(false, false), "miss");
});

test("звук верного ответа выше на длинной серии и не уходит в бесконечность", () => {
  assert.ok(dingPitch(6) > dingPitch(1));
  assert.ok(dingPitch(10) > dingPitch(5));
  assert.equal(dingPitch(80), dingPitch(400));
});

test("рекорды обновляются только когда результат строго лучше", () => {
  const first = noteRecords(EMPTY_RECORDS, { score: 400, streak: 6, sprint: 11 });
  assert.equal(first.fresh.score, true);
  assert.equal(first.fresh.streak, true);
  assert.equal(first.fresh.sprint, true);
  assert.deepEqual(first.records, { bestScore: 400, bestStreak: 6, bestSprint: 11 });

  const same = noteRecords(first.records, { score: 400, streak: 6, sprint: 11 });
  assert.deepEqual(same.fresh, { score: false, streak: false, sprint: false });

  const sprintOnly = noteRecords(first.records, { score: 100, streak: 2, sprint: 12 });
  assert.equal(sprintOnly.fresh.sprint, true);
  assert.equal(sprintOnly.fresh.score, false);
  assert.equal(sprintOnly.records.bestScore, 400);
  assert.equal(sprintOnly.records.bestSprint, 12);

  const idle = noteRecords(EMPTY_RECORDS, { score: 0, streak: 0, sprint: 0 });
  assert.deepEqual(idle.fresh, { score: false, streak: false, sprint: false });
});

test("ошибки выпадают чаще, пока рука не закрыта двумя верными ответами", () => {
  let book = noteHand({}, "72o", false);
  book = noteHand(book, "72o", false);
  book = noteHand(book, "AKs", true);
  assert.equal(handWeight(book["72o"]), 9);
  assert.equal(handWeight(book["AKs"]), 1);

  book = noteHand(book, "72o", true);
  assert.equal(book["72o"]?.fixes, 1);
  assert.equal(handWeight(book["72o"]), 5);

  book = noteHand(book, "72o", false);
  assert.equal(book["72o"]?.fixes, 0);
  assert.equal(book["72o"]?.misses, 3);

  book = noteHand(book, "72o", true);
  book = noteHand(book, "72o", true);
  assert.equal(handWeight(book["72o"]), 1);

  const pool = weightedPool(["AA", "72o"], { "72o": { misses: 1, fixes: 0 } });
  assert.equal(pool.filter((hand) => hand === "72o").length, 9);
  assert.equal(pool.filter((hand) => hand === "AA").length, 1);
  assert.deepEqual(
    topMisses({
      "72o": { misses: 3, fixes: 0 },
      AA: { misses: 1, fixes: 0 },
      KK: { misses: 0, fixes: 2 },
    }),
    [
      { hand: "72o", misses: 3 },
      { hand: "AA", misses: 1 },
    ],
  );
});

test("среднее время не считается, пока нет ответов", () => {
  assert.equal(averageMs(0, 0), null);
  assert.equal(averageMs(4500, 3), 1500);
});

test("спринт заканчивается ровно на 60-й секунде", () => {
  assert.equal(sprintEnded(59_999), false);
  assert.equal(sprintEnded(60_000), true);
});

test("переключатель звука пишет localStorage и читает его обратно", () => {
  const saved = new Map<string, string>();
  const storage = {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => {
      saved.set(key, value);
    },
  };
  assert.equal(readSound(storage), true);
  const off = applySoundToggle(true, storage);
  assert.equal(off, false);
  assert.equal(saved.get(SOUND_KEY), "0");
  assert.equal(readSound(storage), false);
  const on = applySoundToggle(off, storage);
  assert.equal(on, true);
  assert.equal(saved.get(SOUND_KEY), "1");
  assert.equal(readSound(storage), true);
});
