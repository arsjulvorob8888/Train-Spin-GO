import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CAMPAIGN,
  applyClear,
  canStart,
  failText,
  formatClock,
  freshCampaign,
  judgeLevel,
  parseCampaign,
  passText,
  starsFor,
  totalStars,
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

test("часы уровня показывают минуты и секунды", () => {
  assert.equal(formatClock(0), "0:00");
  assert.equal(formatClock(59_100), "1:00");
  assert.equal(formatClock(125_000), "2:05");
});
