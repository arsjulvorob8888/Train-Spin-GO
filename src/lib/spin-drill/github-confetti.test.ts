import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CONFETTI_BUILD_MARK,
  GITHUB_CONFETTI_COLORS,
  GITHUB_REFERENCE_PIECES,
  confettiOverlayStyle,
  drawPiece,
  planConfetti,
  spawnPieces,
  stepPieces,
  type ConfettiPainter,
} from "./github-confetti.ts";

function rngFrom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

test("конфетти появляется на серии и на победе в прохождении", () => {
  const streak = planConfetti({ streak: 5, victory: false, reducedMotion: false });
  assert.equal(streak.show, true);
  assert.equal(streak.reason, "streak");

  const victory = planConfetti({ streak: 0, victory: true, reducedMotion: false });
  assert.equal(victory.show, true);
  assert.equal(victory.reason, "victory");

  const early = planConfetti({ streak: 4, victory: false, reducedMotion: false });
  assert.equal(early.show, false);
  assert.equal(early.count, 0);

  const miss = planConfetti({ streak: 0, victory: false, reducedMotion: false });
  assert.equal(miss.show, false);
});

test("плотность выше референса GitHub, на большой серии и победе ещё выше", () => {
  assert.ok(GITHUB_REFERENCE_PIECES >= 140 && GITHUB_REFERENCE_PIECES <= 200);

  const streak = planConfetti({ streak: 5, victory: false, reducedMotion: false });
  assert.ok(streak.count >= GITHUB_REFERENCE_PIECES * 2);
  assert.ok(streak.count <= GITHUB_REFERENCE_PIECES * 3);

  const big = planConfetti({ streak: 10, victory: false, reducedMotion: false });
  assert.equal(big.show, true);
  assert.equal(big.reason, "big-streak");
  assert.ok(big.count > streak.count);
  assert.ok(big.count >= GITHUB_REFERENCE_PIECES * 3);

  const later = planConfetti({ streak: 20, victory: false, reducedMotion: false });
  assert.equal(later.reason, "big-streak");
  assert.equal(later.count, big.count);

  const victory = planConfetti({ streak: 1, victory: true, reducedMotion: false });
  assert.ok(victory.count > streak.count);
  assert.ok(victory.count >= GITHUB_REFERENCE_PIECES * 3);

  const plainRecord = planConfetti({ streak: 1, victory: false, reducedMotion: false });
  assert.equal(plainRecord.show, false);
});

test("оверлей на весь экран и не перехватывает клики", () => {
  const style = confettiOverlayStyle();
  assert.equal(style.position, "fixed");
  assert.equal(style.pointerEvents, "none");
  assert.equal(style.top, 0);
  assert.equal(style.right, 0);
  assert.equal(style.bottom, 0);
  assert.equal(style.left, 0);
  assert.equal(style.width, "100%");
  assert.equal(style.height, "100%");
  assert.ok(style.zIndex > 40);
});

test("prefers-reduced-motion выключает конфетти на серии и на победе", () => {
  const streak = planConfetti({ streak: 15, victory: false, reducedMotion: true });
  assert.equal(streak.show, false);
  assert.equal(streak.count, 0);

  const victory = planConfetti({ streak: 0, victory: true, reducedMotion: true });
  assert.equal(victory.show, false);
  assert.equal(victory.count, 0);
});

test("кусочки — разноцветные прямоугольники на весь экран, часть уже тонкая", () => {
  const width = 1280;
  const height = 800;
  const count = 80;
  const pieces = spawnPieces(count, width, height, rngFrom(20261201));
  assert.equal(pieces.length, count);

  const colors = new Set(pieces.map((piece) => piece.color));
  assert.deepEqual(colors, new Set(GITHUB_CONFETTI_COLORS));
  for (const piece of pieces) {
    assert.ok(GITHUB_CONFETTI_COLORS.includes(piece.color));
    assert.ok(piece.length >= piece.thickness * 1.6);
    assert.ok(piece.spin !== 0);
    assert.ok(piece.tiltSpeed !== 0);
  }

  const onScreen = pieces.filter((piece) => piece.y >= 0 && piece.y <= height).length;
  assert.ok(onScreen >= count * 0.85);
  const xs = pieces.map((piece) => piece.x);
  const ys = pieces.map((piece) => piece.y);
  assert.ok(Math.min(...xs) < width * 0.15);
  assert.ok(Math.max(...xs) > width * 0.85);
  assert.ok(Math.min(...ys) < height * 0.2);
  assert.ok(Math.max(...ys) > height * 0.75);

  const thin = pieces.filter((piece) => {
    const face = Math.abs(Math.cos(piece.tilt));
    return piece.thickness * face <= 1.8;
  });
  const wide = pieces.filter((piece) => Math.abs(Math.cos(piece.tilt)) > 0.75);
  assert.ok(thin.length >= 1);
  assert.ok(wide.length >= 1);
});

test("кусочек рисуется прямоугольником и падает вниз", () => {
  const calls: number[][] = [];
  const painter: ConfettiPainter = {
    fillStyle: "",
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    fillRect(_x, _y, w, h) {
      calls.push([w, h]);
    },
  };
  const [piece] = spawnPieces(1, 800, 600, rngFrom(7));
  assert.ok(piece);
  drawPiece(painter, piece);
  assert.equal(calls.length, 1);
  const [drawnWidth, drawnHeight] = calls[0] ?? [];
  assert.ok(drawnWidth > drawnHeight);
  assert.ok(drawnHeight >= 1);
  assert.equal(painter.fillStyle, piece.color);

  const before = piece.y;
  stepPieces([piece], 0.5, 800, 600);
  assert.ok(piece.y > before + 10);
});

test("в бандле остаётся уникальная метка эффекта", () => {
  assert.equal(CONFETTI_BUILD_MARK, "train-spin-github-confetti-dense-2fa");
});
