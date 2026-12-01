/**
 * Падающие прямоугольные кусочки, как конфетти GitHub после включения 2FA.
 * На референсном кадре (весь экран, без панели задач) около 170 ярких кусочков.
 * Здесь их заметно больше: серия — в 2.5 раза, большая серия и победа — в 3.6.
 */
import { isStreakMilestone } from "./matrix-cheers.ts";

export const CONFETTI_BUILD_MARK = "train-spin-github-confetti-dense-2fa";

/** Те же яркие цвета, что на скриншоте: розовый, зелёный, голубой, жёлтый, фиолетовый, оранжевый. */
export const GITHUB_CONFETTI_COLORS: readonly string[] = [
  "#ff5e7e",
  "#ff36ff",
  "#88ff5a",
  "#26ccff",
  "#fcff42",
  "#a25afd",
  "#ffa62d",
];

/** Сколько кусочков видно на приложенном кадре GitHub. */
export const GITHUB_REFERENCE_PIECES = 170;

const STREAK_DENSITY = 2.5;
const DENSE_DENSITY = 3.6;

export type ConfettiReason = "streak" | "big-streak" | "victory";

export type ConfettiPlan = {
  show: boolean;
  reason: ConfettiReason | null;
  count: number;
};

export function pieceCount(reason: ConfettiReason): number {
  const scale = reason === "streak" ? STREAK_DENSITY : DENSE_DENSITY;
  return Math.round(GITHUB_REFERENCE_PIECES * scale);
}

/** Серия с 5, ещё плотнее с 10. Победа в прохождении — плотный залп. */
export function planConfetti(input: {
  streak: number;
  victory: boolean;
  reducedMotion: boolean;
}): ConfettiPlan {
  if (input.reducedMotion) return { show: false, reason: null, count: 0 };
  if (input.victory) return { show: true, reason: "victory", count: pieceCount("victory") };
  if (!isStreakMilestone(input.streak)) return { show: false, reason: null, count: 0 };
  const reason: ConfettiReason = input.streak >= 10 ? "big-streak" : "streak";
  return { show: true, reason, count: pieceCount(reason) };
}

export function confettiOverlayStyle(): {
  position: "fixed";
  pointerEvents: "none";
  top: number;
  right: number;
  bottom: number;
  left: number;
  width: string;
  height: string;
  zIndex: number;
} {
  return {
    position: "fixed",
    pointerEvents: "none",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: "100%",
    height: "100%",
    zIndex: 45,
  };
}

export type ConfettiPiece = {
  x: number;
  y: number;
  length: number;
  thickness: number;
  color: string;
  rotation: number;
  spin: number;
  tilt: number;
  tiltSpeed: number;
  vx: number;
  vy: number;
};

export interface ConfettiPainter {
  fillStyle: string | CanvasGradient | CanvasPattern;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(angle: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;
}

function between(rng: () => number, min: number, max: number) {
  return min + rng() * (max - min);
}

/** Кусочки сразу рассыпаны по экрану и уже крутятся, как на кадре GitHub. */
export function spawnPieces(
  count: number,
  width: number,
  height: number,
  rng: () => number = Math.random,
): ConfettiPiece[] {
  const safeWidth = Math.max(width, 1);
  const safeHeight = Math.max(height, 1);
  const pieces: ConfettiPiece[] = [];
  for (let index = 0; index < count; index += 1) {
    const direction = rng() < 0.5 ? -1 : 1;
    pieces.push({
      x: rng() * safeWidth,
      y: -safeHeight * 0.06 + rng() * safeHeight * 1.02,
      length: between(rng, 10, 16),
      thickness: between(rng, 3.2, 5.8),
      color: GITHUB_CONFETTI_COLORS[Math.floor(rng() * GITHUB_CONFETTI_COLORS.length)] ?? "#ff5e7e",
      rotation: rng() * Math.PI * 2,
      spin: direction * between(rng, 2.4, 8.5),
      tilt: rng() * Math.PI * 2,
      tiltSpeed: between(rng, 4.5, 11),
      vx: between(rng, -38, 38),
      vy: between(rng, 36, 110),
    });
  }
  return pieces;
}

const GRAVITY = 120;

export function stepPieces(
  pieces: ConfettiPiece[],
  dt: number,
  _width: number,
  _height: number,
): void {
  const span = Math.max(dt, 0);
  for (const piece of pieces) {
    piece.vy += GRAVITY * span;
    piece.y += piece.vy * span;
    piece.x += piece.vx * span + Math.sin(piece.tilt) * 20 * span;
    piece.rotation += piece.spin * span;
    piece.tilt += piece.tiltSpeed * span;
  }
}

/** Узкая сторона сжимается от поворота, поэтому часть кусочков выглядит как полоски. */
export function drawnThickness(piece: ConfettiPiece): number {
  return Math.max(1.15, piece.thickness * Math.abs(Math.cos(piece.tilt)));
}

export function drawPiece(ctx: ConfettiPainter, piece: ConfettiPiece): void {
  const height = drawnThickness(piece);
  ctx.save();
  ctx.translate(piece.x, piece.y);
  ctx.rotate(piece.rotation);
  ctx.fillStyle = piece.color;
  ctx.fillRect(-piece.length / 2, -height / 2, piece.length, height);
  ctx.restore();
}
