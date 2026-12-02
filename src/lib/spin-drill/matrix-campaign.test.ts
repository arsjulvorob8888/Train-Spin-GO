import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CAMPAIGN,
  applyClear,
  canStart,
  failText,
  formatClock,
  handsToWin,
  victoryLine,
  shortfallLine,
  freshCampaign,
  judgeLevel,
  parseCampaign,
  passText,
  starsFor,
  totalStars,
  tuneLevel,
  missPenaltyMs,
  chargedElapsed,
  parseBook,
  applyTrack,
  DIFFICULTIES,
  championTitle,
  hazardsFor,
  motionHazards,
} from "./matrix-campaign.ts";

const play = { correct: 1, solved: 1, lives: 3, elapsedMs: 1000 };

test("кампания из 6 уровней, время на руку сужается, цель растёт", () => {
  assert.ok(CAMPAIGN.length >= 5 && CAMPAIGN.length <= 7);
  assert.equal(CAMPAIGN[0].filter, "pair");
  assert.equal(CAMPAIGN[1].filter, "suited");
  assert.ok(CAMPAIGN.at(-1)?.filter === "all");
  assert.ok(CAMPAIGN.at(-1)!.minAccuracy != null);
  assert.ok(CAMPAIGN.at(-1)!.lives < CAMPAIGN[0].lives);
  for (let i = 1; i < CAMPAIGN.length; i++) {
    assert.ok(CAMPAIGN[i].handMs < CAMPAIGN[i - 1].handMs);
    assert.ok(CAMPAIGN[i].need >= CAMPAIGN[i - 1].need);
  }
  assert.match(passText(CAMPAIGN[0]), new RegExp(String(CAMPAIGN[0].need)));
  assert.match(failText(CAMPAIGN[0]), /жизн/i);
  assert.match(failText(CAMPAIGN[3]), /точност/i);
});

test("победа, проигрыш жизнями, временем и точностью", () => {
  const easy = CAMPAIGN[0];
  assert.deepEqual(judgeLevel(easy, play), { outcome: "play" });
  assert.equal(
    judgeLevel(easy, { correct: easy.need, solved: easy.need, lives: easy.lives, elapsedMs: 1000 })
      .outcome,
    "win",
  );
  assert.deepEqual(
    judgeLevel(easy, { correct: easy.need, solved: easy.need, lives: 0, elapsedMs: 1000 }),
    { outcome: "lose", reason: "lives" },
  );
  assert.deepEqual(judgeLevel(easy, { correct: 1, solved: 1, lives: 2, elapsedMs: easy.levelMs }), {
    outcome: "lose",
    reason: "time",
  });
  const hard = CAMPAIGN.find((level) => level.minAccuracy != null)!;
  assert.deepEqual(
    judgeLevel(hard, {
      correct: hard.need,
      solved: hard.need * 3,
      lives: hard.lives,
      elapsedMs: 1000,
    }),
    { outcome: "lose", reason: "accuracy" },
  );
});

test("три звезды без потерь и с высокой точностью, две если жизнь цела", () => {
  const level = CAMPAIGN[0];
  assert.equal(starsFor(level, { correct: level.need - 1, solved: level.need, livesLeft: 3 }), 0);
  assert.equal(
    starsFor(level, { correct: level.need, solved: level.need, livesLeft: level.lives }),
    3,
  );
  assert.equal(starsFor(level, { correct: level.need, solved: level.need + 2, livesLeft: 1 }), 2);
  assert.equal(starsFor(level, { correct: level.need, solved: level.need + 4, livesLeft: 1 }), 1);
});

test("прохождение открывает следующий уровень и не понижает звёзды", () => {
  let save = freshCampaign();
  assert.equal(canStart(save, 1), true);
  assert.equal(canStart(save, 2), false);
  save = applyClear(save, 1, 2);
  assert.equal(canStart(save, 2), true);
  assert.equal(save.stars[1], 2);
  assert.equal(save.cleared, false);
  save = applyClear(save, 1, 1);
  assert.equal(save.stars[1], 2);
  for (const level of CAMPAIGN.slice(1, -1)) save = applyClear(save, level.id, 1);
  assert.equal(save.cleared, false);
  save = applyClear(save, CAMPAIGN.at(-1)!.id, 3);
  assert.equal(save.cleared, true);
  assert.equal(totalStars(save) >= CAMPAIGN.length, true);
  const again = parseCampaign(JSON.stringify(save));
  assert.equal(again.cleared, true);
  assert.equal(again.stars[1], 2);
  assert.deepEqual(parseCampaign("нет"), freshCampaign());
});

test("до победы остаётся столько верных рук, сколько не хватает до need", () => {
  const level = CAMPAIGN[0];
  assert.equal(handsToWin(level.need, 0), level.need);
  assert.match(victoryLine(level.need, 0), new RegExp(`^До победы: ${level.need} `));
  assert.equal(handsToWin(level.need, level.need - 1), 1);
  assert.equal(victoryLine(level.need, level.need - 1), "До победы: 1 рука");
  assert.equal(victoryLine(5, 2), "До победы: 3 руки");
  assert.equal(victoryLine(5, 5), "До победы: 0 рук");
  assert.equal(victoryLine(14, 3), "До победы: 11 рук");
  assert.equal(victoryLine(25, 4), "До победы: 21 рука");
  assert.equal(shortfallLine({ ...level, need: 5 }, 2, "lives"), "Не хватило 3 рук.");
  assert.equal(shortfallLine({ ...level, need: 5 }, 4, "time"), "Не хватило 1 руки.");
  assert.equal(shortfallLine(level, level.need, "lives"), "Верных рук хватило.");
  const strict = CAMPAIGN.find((item) => item.minAccuracy != null)!;
  assert.equal(
    shortfallLine(strict, strict.need, "accuracy"),
    `Не хватило точности: нужно ${strict.minAccuracy}%.`,
  );
  const tuned = tuneLevel(level, "hard");
  assert.equal(handsToWin(tuned.need, 0), tuned.need);
  assert.ok(tuned.need > level.need);
});

test("часы уровня показывают минуты и секунды", () => {
  assert.equal(formatClock(0), "0:00");
  assert.equal(formatClock(59_100), "1:00");
  assert.equal(formatClock(125_000), "2:05");
});

test("обычная сложность не меняет уровни, остальные жёстче по цепочке", () => {
  const base = CAMPAIGN[0];
  assert.deepEqual(tuneLevel(base, "normal"), base);
  const hard = tuneLevel(base, "hard");
  const insane = tuneLevel(base, "insane");
  const nightmare = tuneLevel(base, "nightmare");
  assert.ok(hard.handMs < base.handMs && hard.levelMs < base.levelMs);
  assert.ok(hard.need > base.need && hard.lives < base.lives && hard.minAccuracy != null);
  assert.ok(insane.handMs < hard.handMs && insane.need > hard.need);
  assert.ok(nightmare.handMs < insane.handMs && nightmare.need > insane.need);
  assert.ok((nightmare.minAccuracy ?? 0) >= (insane.minAccuracy ?? 0));
  for (const level of CAMPAIGN.filter((item) => item.id >= 4)) {
    assert.equal(tuneLevel(level, "nightmare").lives, 1);
  }
});

test("на кошмаре ошибка съедает время, а конец уровня идёт быстрее", () => {
  assert.equal(missPenaltyMs("normal"), 0);
  assert.equal(missPenaltyMs("hard"), 0);
  assert.equal(missPenaltyMs("insane"), 0);
  assert.ok(missPenaltyMs("nightmare") >= 2000);
  const levelMs = 100_000;
  assert.equal(chargedElapsed(40_000, 2, levelMs, "hard"), 40_000);
  assert.equal(chargedElapsed(40_000, 0, levelMs, "nightmare"), 40_000);
  const rushed = chargedElapsed(levelMs, 0, levelMs, "nightmare");
  assert.ok(rushed > levelMs);
  const penalized = chargedElapsed(40_000, 2, levelMs, "nightmare");
  assert.equal(penalized, 40_000 + 2 * missPenaltyMs("nightmare"));
});

test("прогресс сложностей раздельный, старое сохранение остаётся обычным", () => {
  const legacy = JSON.stringify({ unlocked: 2, stars: { 1: 3 }, cleared: false });
  const book = parseBook(legacy);
  assert.equal(book.tracks.normal.unlocked, 2);
  assert.equal(book.tracks.normal.stars[1], 3);
  assert.equal(book.tracks.hard.unlocked, 1);
  assert.equal(book.tracks.nightmare.cleared, false);
  const next = applyTrack(book, "hard", 1, 2);
  assert.equal(next.tracks.hard.unlocked, 2);
  assert.equal(next.tracks.normal.unlocked, 2);
  assert.equal(next.tracks.normal.stars[1], 3);
  const titles = DIFFICULTIES.map((id) => championTitle(id));
  assert.equal(new Set(titles).size, titles.length);
  assert.match(championTitle("nightmare"), /Кошмар/);
});

test("помехи: безумная лёгкая, кошмар двигает доску и гасит зоны с середины", () => {
  assert.deepEqual(hazardsFor("normal", 6), []);
  assert.deepEqual(hazardsFor("hard", 6), []);
  const insane = hazardsFor("insane", 1);
  assert.ok(insane.includes("hint-flicker") && insane.includes("board-dim"));
  assert.equal(insane.includes("drift"), false);
  const early = hazardsFor("nightmare", 1);
  const late = hazardsFor("nightmare", 3);
  assert.ok(
    early.includes("drift") && early.includes("time-penalty") && early.includes("rush-clock"),
  );
  assert.equal(early.includes("hide-zones"), false);
  assert.ok(late.includes("hide-zones"));
  assert.deepEqual(motionHazards(late).sort(), ["drift", "mirror", "pulse-scale", "wobble"]);
});
