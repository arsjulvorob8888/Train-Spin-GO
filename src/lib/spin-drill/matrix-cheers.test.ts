import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CHEER_POOLS,
  RANK_LADDER,
  REGULAR_CHEER_RATE,
  cheerKind,
  emptyQueues,
  isStreakMilestone,
  rankAt,
  rankedUp,
  takeCheer,
  type CheerKind,
} from "./matrix-cheers.ts";

const KINDS: CheerKind[] = ["regular", "streak", "record", "support"];

test("в пулах не меньше 200 разных фраз и нет повторов", () => {
  const all = KINDS.flatMap((kind) => CHEER_POOLS[kind]);
  assert.ok(all.length >= 200);
  assert.equal(new Set(all).size, all.length);
  for (const kind of KINDS) {
    assert.ok(CHEER_POOLS[kind].length >= 30);
    for (const phrase of CHEER_POOLS[kind]) {
      assert.equal(phrase.trim(), phrase);
      assert.ok(phrase.length >= 8);
    }
  }
});

test("фраза не повторяется, пока не кончится весь пул", () => {
  for (const kind of KINDS) {
    let queues = emptyQueues();
    const seen: string[] = [];
    for (let i = 0; i < CHEER_POOLS[kind].length; i++) {
      const next = takeCheer(queues, kind, () => 0);
      seen.push(next.phrase);
      queues = next.queues;
    }
    assert.equal(new Set(seen).size, CHEER_POOLS[kind].length);
    assert.deepEqual(new Set(seen), new Set(CHEER_POOLS[kind]));
    const again = takeCheer(queues, kind, () => 0);
    assert.ok(CHEER_POOLS[kind].includes(again.phrase));
    assert.equal(again.queues[kind].length, CHEER_POOLS[kind].length - 1);
  }
});

test("серия празднуется на 5, 10, 15 и 20, обычный ответ — только при низком жребии", () => {
  assert.equal(isStreakMilestone(4), false);
  assert.equal(isStreakMilestone(5), true);
  assert.equal(isStreakMilestone(6), false);
  assert.equal(isStreakMilestone(10), true);
  assert.equal(isStreakMilestone(15), true);
  assert.equal(isStreakMilestone(20), true);
  assert.equal(isStreakMilestone(25), true);

  const base = { prevStreak: 4, record: false, roll: 0.99 };
  assert.equal(cheerKind({ ...base, ok: true, streak: 5 }), "streak");
  assert.equal(cheerKind({ ...base, ok: true, streak: 10 }), "streak");
  assert.equal(cheerKind({ ...base, ok: true, streak: 20 }), "streak");
  assert.equal(cheerKind({ ...base, ok: true, streak: 3 }), null);
  assert.equal(cheerKind({ ...base, ok: true, streak: 3, roll: 0 }), "regular");
  assert.equal(cheerKind({ ...base, ok: true, streak: 5, record: true }), "record");
});

test("частота: серия и ошибка всегда, обычный ответ примерно каждый второй-третий", () => {
  assert.ok(REGULAR_CHEER_RATE >= 1 / 3 && REGULAR_CHEER_RATE <= 1 / 2);

  const trials = 300;
  let regular = 0;
  for (let i = 0; i < trials; i++) {
    const kind = cheerKind({
      ok: true,
      streak: 2,
      prevStreak: 1,
      record: false,
      roll: i / trials,
    });
    if (kind === "regular") regular += 1;
    else assert.equal(kind, null);
  }
  const rate = regular / trials;
  assert.ok(rate >= 1 / 3 && rate <= 1 / 2, `доля обычных фраз ${rate}`);

  assert.equal(
    cheerKind({ ok: false, streak: 0, prevStreak: 0, record: false, roll: 0.99 }),
    "support",
  );
  assert.equal(
    cheerKind({ ok: false, streak: 0, prevStreak: 1, record: false, roll: 0 }),
    "support",
  );
  assert.equal(
    cheerKind({ ok: true, streak: 5, prevStreak: 4, record: false, roll: 0.99 }),
    "streak",
  );
  assert.equal(cheerKind({ ok: true, streak: 2, prevStreak: 1, record: false, roll: 0.99 }), null);
  assert.equal(
    cheerKind({ ok: true, streak: 2, prevStreak: 1, record: false, roll: 0 }),
    "regular",
  );
});

test("звание растёт по очкам и не прыгает внутри той же ступени", () => {
  assert.equal(rankAt(0).name, RANK_LADDER[0].name);
  assert.equal(rankAt(0).level, 1);
  assert.equal(rankAt(RANK_LADDER[1].score).name, RANK_LADDER[1].name);
  assert.equal(rankAt(RANK_LADDER[1].score - 1).name, RANK_LADDER[0].name);
  assert.equal(
    rankAt(RANK_LADDER[RANK_LADDER.length - 1].score + 5000).name,
    RANK_LADDER.at(-1)?.name,
  );
  assert.equal(rankedUp(RANK_LADDER[1].score - 1, RANK_LADDER[1].score), true);
  assert.equal(rankedUp(RANK_LADDER[1].score, RANK_LADDER[1].score + 10), false);
  assert.equal(rankedUp(100, 50), false);
  assert.ok(RANK_LADDER.length >= 6);
});
