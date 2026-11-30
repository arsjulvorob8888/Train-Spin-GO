import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MATRIX,
  drawQuestion,
  handsMatching,
  laserPlan,
  matrixHand,
  previewSpotKey,
  rangePaint,
  scheduleRepeat,
  scoreAnswer,
  zoneOf,
  zoneTone,
} from "./matrix-nav.ts";

test("zones match the 8-boundary and the four blocks", () => {
  assert.equal(zoneOf(matrixHand(0, 1)), "1");
  assert.equal(matrixHand(0, 1).label, "AKs");
  assert.equal(zoneOf(matrixHand(1, 0)), "1");
  assert.equal(matrixHand(1, 0).label, "AKo");
  assert.equal(zoneOf(matrixHand(0, 0)), "1");
  assert.equal(zoneOf(matrixHand(5, 5)), "1");

  const a7s = matrixHand(0, 7);
  assert.equal(a7s.label, "A7s");
  assert.equal(zoneOf(a7s), "2");
  const k5o = matrixHand(9, 1);
  assert.equal(k5o.label, "K5o");
  assert.equal(zoneOf(k5o), "3");

  const sixFive = matrixHand(8, 9);
  assert.equal(sixFive.label, "65s");
  assert.equal(zoneOf(sixFive), "4");
  assert.equal(zoneOf(matrixHand(12, 12)), "4");
  assert.equal(zoneOf(matrixHand(7, 7)), "4");

  assert.equal(zoneOf(matrixHand(6, 6)), "8");
  assert.equal(matrixHand(6, 6).label, "88");
  assert.equal(zoneTone(matrixHand(6, 6)), "8p");
  assert.equal(zoneOf(matrixHand(5, 6)), "8");
  assert.equal(matrixHand(5, 6).label, "98s");
  assert.equal(zoneTone(matrixHand(5, 6)), "8s");
  assert.equal(zoneOf(matrixHand(7, 6)), "8");
  assert.equal(matrixHand(7, 6).label, "87o");
  assert.equal(zoneTone(matrixHand(7, 6)), "8o");
});

test("the four zones and the eight boundary cover every cell once", () => {
  const counts = { "1": 0, "2": 0, "3": 0, "4": 0, "8": 0 };
  for (const hand of MATRIX) counts[zoneOf(hand)] += 1;
  assert.equal(MATRIX.length, 169);
  assert.deepEqual(counts, { "1": 36, "2": 36, "3": 36, "4": 36, "8": 25 });
  assert.equal(handsMatching("pair").length, 13);
  assert.equal(handsMatching("suited").length, 78);
  assert.equal(handsMatching("offsuit").length, 78);
});

test("72s lasers run right from 77 and up from 22", () => {
  const hand = matrixHand(7, 12);
  assert.equal(hand.label, "72s");
  assert.equal(zoneOf(hand), "4");
  const plan = laserPlan(hand);
  assert.equal(plan.kind, "cross");
  if (plan.kind !== "cross") return;
  assert.deepEqual(plan.target, { row: 7, col: 12 });
  assert.deepEqual(plan.beams[0], {
    axis: "horizontal",
    from: { row: 7, col: 7 },
    to: { row: 7, col: 12 },
    fromLabel: "77",
  });
  assert.deepEqual(plan.beams[1], {
    axis: "vertical",
    from: { row: 12, col: 12 },
    to: { row: 7, col: 12 },
    fromLabel: "22",
  });
});

test("72o lasers run down from 77 and left from 22", () => {
  const hand = matrixHand(12, 7);
  assert.equal(hand.label, "72o");
  const plan = laserPlan(hand);
  assert.equal(plan.kind, "cross");
  if (plan.kind !== "cross") return;
  assert.deepEqual(plan.target, { row: 12, col: 7 });
  assert.deepEqual(plan.beams[0], {
    axis: "vertical",
    from: { row: 7, col: 7 },
    to: { row: 12, col: 7 },
    fromLabel: "77",
  });
  assert.deepEqual(plan.beams[1], {
    axis: "horizontal",
    from: { row: 12, col: 12 },
    to: { row: 12, col: 7 },
    fromLabel: "22",
  });
});

test("range preview follows the question unless another selected spot is pinned", () => {
  const picks = [
    { id: "btn", bb: 15 },
    { id: "sb_fold", bb: 15 },
  ];
  assert.equal(previewSpotKey(picks, "btn@15", null), "btn@15");
  assert.equal(previewSpotKey(picks, "btn@15", "sb_fold@15"), "sb_fold@15");
  assert.equal(previewSpotKey(picks, "btn@15", "hu_sb@10"), "btn@15");
  assert.equal(previewSpotKey(picks, "missing@8", null), "btn@15");
  assert.equal(previewSpotKey([], "btn@15", "btn@15"), null);
});

test("call paint follows the spot label for limp and check", () => {
  assert.equal(rangePaint("raise", "Call"), "raise");
  assert.equal(rangePaint("call", "Call"), "call");
  assert.equal(rangePaint("call", "Limp"), "limp");
  assert.equal(rangePaint("call", "Check|FOLD"), "check");
  assert.equal(rangePaint("fold", "Limp"), "fold");
  assert.equal(rangePaint("allin", "Call"), "allin");
});

test("a pocket pair is the cell itself, with no cross beams", () => {
  const plan = laserPlan(matrixHand(0, 0));
  assert.deepEqual(plan, { kind: "pair", cell: { row: 0, col: 0 }, label: "AA" });
});

test("a missed hand returns after three other deals and does not double-queue", () => {
  let queue = scheduleRepeat([], "72s", "", 4);
  queue = scheduleRepeat(queue, "72s", "", 4);
  assert.equal(queue.length, 1);
  const pool = ["AA", "KK", "QQ", "72s"];
  const seen: string[] = [];
  for (let i = 0; i < 3; i++) {
    const next = drawQuestion(pool, [""], queue, null, () => 0);
    assert.ok(next);
    seen.push(next.hand);
    queue = next.queue;
  }
  assert.deepEqual(seen, ["AA", "AA", "AA"]);
  const due = drawQuestion(pool, [""], queue, null, () => 0);
  assert.equal(due?.hand, "72s");
  assert.equal(
    due?.queue.some((item) => item.hand === "72s"),
    false,
  );
});

test("a repeat waits while its filter or spot is off, and the source queue stays intact", () => {
  const original = [{ hand: "72o", spotKey: "btn@15", wait: 1 }];
  const hidden = drawQuestion(["72o", "AA"], ["btn@10"], original, null, () => 0);
  assert.equal(hidden?.hand, "72o");
  assert.equal(hidden?.spotKey, "btn@10");
  assert.equal(hidden?.queue[0]?.wait, 0);
  assert.equal(original[0]?.wait, 1);
  const back = drawQuestion(["72o", "AA"], ["btn@15"], hidden?.queue ?? [], null, () => 0.99);
  assert.equal(back?.hand, "72o");
  assert.equal(back?.spotKey, "btn@15");
});

test("scoring follows the trainer: a mix keeps credit, a miss comes back", () => {
  assert.deepEqual(scoreAnswer(true), { ok: true, repeat: false });
  assert.deepEqual(scoreAnswer(false), { ok: false, repeat: true });
  assert.deepEqual(scoreAnswer(true, "correct"), { ok: true, repeat: false });
  assert.deepEqual(scoreAnswer(true, "mix"), { ok: true, repeat: false });
  assert.deepEqual(scoreAnswer(true, "wrong"), { ok: false, repeat: true });
  assert.deepEqual(scoreAnswer(false, "correct"), { ok: false, repeat: true });
});
