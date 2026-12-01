import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  CONFETTI_BUILD_MARK,
  confettiOverlayStyle,
  drawPiece,
  spawnPieces,
  stepPieces,
} from "@/lib/spin-drill/github-confetti";

/** Полный экран поверх интерфейса. Клики проходят сквозь холст. */
export function GithubConfetti({ token, count }: { token: number; count: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame = 0;
    let stopped = false;
    const started = performance.now();
    let last = started;
    const pieces = spawnPieces(count, window.innerWidth, window.innerHeight);

    const fit = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = window.innerWidth;
      const height = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    window.addEventListener("resize", fit);

    const tick = (now: number) => {
      if (stopped) return;
      const dt = Math.min(0.034, (now - last) / 1000);
      last = now;
      const width = window.innerWidth;
      const height = window.innerHeight;
      stepPieces(pieces, dt, width, height);
      context.clearRect(0, 0, width, height);
      for (const piece of pieces) {
        if (piece.y > height + 28 || piece.x < -48 || piece.x > width + 48) continue;
        drawPiece(context, piece);
      }
      const falling = pieces.some((piece) => piece.y < height + 24);
      if (falling && now - started < 6500) frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => {
      stopped = true;
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", fit);
    };
  }, [token, count]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <canvas
      ref={ref}
      data-confetti={CONFETTI_BUILD_MARK}
      data-testid="github-confetti"
      aria-hidden="true"
      style={confettiOverlayStyle()}
    />,
    document.body,
  );
}
