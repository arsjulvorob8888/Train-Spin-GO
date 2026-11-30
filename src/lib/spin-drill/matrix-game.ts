/** Правила блица, спринта, очков и ошибок. Без DOM, чтобы их можно было гонять в node:test. */

export const AUTO_ADVANCE_MS = 750;
export const BLITZ_MS = 8_000;
export const SPRINT_MS = 60_000;
export const BLITZ_LIVES = 3;
export const DANGER_MS = 3_000;
export const FIXES_TO_CLEAR = 2;
export const SOUND_KEY = "matrix-nav-sound";
export const RECORDS_KEY = "matrix-nav-records";

export type Pace = "off" | "blitz" | "sprint";
export type SoundCue = "ok" | "miss" | "level" | "tick";

export type MissStat = { misses: number; fixes: number };
export type MistakeBook = Record<string, MissStat>;

export type Records = { bestScore: number; bestStreak: number; bestSprint: number };

export const EMPTY_RECORDS: Records = { bestScore: 0, bestStreak: 0, bestSprint: 0 };

/** Верная рука уходит сама. Ошибка и конец сессии ждут кнопку или экран итогов. */
export function shouldAutoAdvance(ok: boolean, ended: boolean): boolean {
  return ok && !ended;
}

/** Время на руку вышло. Это ошибка, даже если клетка уже была выбрана. */
export function isHandTimeout(elapsedMs: number, limitMs: number): boolean {
  return elapsedMs >= limitMs;
}

export function nextLives(lives: number, ok: boolean): number {
  if (ok) return lives;
  return Math.max(0, lives - 1);
}

export function blitzEnded(lives: number): boolean {
  return lives <= 0;
}

export function sprintEnded(elapsedMs: number, limitMs = SPRINT_MS): boolean {
  return elapsedMs >= limitMs;
}

export function remainingMs(elapsedMs: number, limitMs: number): number {
  return Math.max(0, limitMs - elapsedMs);
}

export function inDanger(leftMs: number): boolean {
  return leftMs > 0 && leftMs <= DANGER_MS;
}

/** Секундные отметки 3, 2 и 1, которые остаток только что пересёк. */
export function dangerTicks(prevRemaining: number, nextRemaining: number): number[] {
  return [3000, 2000, 1000].filter((mark) => prevRemaining > mark && nextRemaining <= mark);
}

/** x1, с пятой подряд x2, с десятой x3, с двадцатой x5. */
export function comboMultiplier(streak: number): 1 | 2 | 3 | 5 {
  if (streak >= 20) return 5;
  if (streak >= 10) return 3;
  if (streak >= 5) return 2;
  return 1;
}

export function multiplierLeveledUp(prevStreak: number, nextStreak: number): boolean {
  return comboMultiplier(nextStreak) > comboMultiplier(prevStreak);
}

/**
 * 100 очков за верную руку, умноженные на серию, плюс до 50 за скорость.
 * На нулевой миллисекунде бонус полный, на лимите — ноль. Ошибка ничего не даёт.
 */
export function scoreGain(
  ok: boolean,
  streakAfter: number,
  elapsedMs: number,
  limitMs = BLITZ_MS,
): { points: number; multiplier: number; speed: number } {
  if (!ok) return { points: 0, multiplier: comboMultiplier(0), speed: 0 };
  const multiplier = comboMultiplier(streakAfter);
  const span = limitMs > 0 ? limitMs : BLITZ_MS;
  const clamped = Math.min(Math.max(elapsedMs, 0), span);
  const speed = Math.round(50 * (1 - clamped / span));
  return { points: 100 * multiplier + speed, multiplier, speed };
}

/** Тон «дзынь» чуть выше с каждой верной рукой и упирается в потолок. */
export function dingPitch(streak: number): number {
  return Math.min(660 + Math.max(streak, 0) * 18, 660 + 40 * 18);
}

export function cueForAnswer(ok: boolean, leveledUp: boolean): SoundCue {
  if (!ok) return "miss";
  if (leveledUp) return "level";
  return "ok";
}

export function noteRecords(
  prev: Records,
  next: { score: number; streak: number; sprint: number | null },
): { records: Records; fresh: { score: boolean; streak: boolean; sprint: boolean } } {
  const fresh = {
    score: next.score > prev.bestScore && next.score > 0,
    streak: next.streak > prev.bestStreak && next.streak > 0,
    sprint: next.sprint != null && next.sprint > prev.bestSprint && next.sprint > 0,
  };
  return {
    records: {
      bestScore: Math.max(prev.bestScore, next.score, 0),
      bestStreak: Math.max(prev.bestStreak, next.streak, 0),
      bestSprint: next.sprint == null ? prev.bestSprint : Math.max(prev.bestSprint, next.sprint, 0),
    },
    fresh,
  };
}

export function parseRecords(raw: string | null): Records {
  if (!raw) return { ...EMPTY_RECORDS };
  try {
    const data = JSON.parse(raw) as Partial<Records>;
    const num = (value: unknown) =>
      typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
    return {
      bestScore: num(data.bestScore),
      bestStreak: num(data.bestStreak),
      bestSprint: num(data.bestSprint),
    };
  } catch {
    return { ...EMPTY_RECORDS };
  }
}

/** Промах обнуляет прогресс закрытия. Два верных ответа подряд снимают лишний вес. */
export function noteHand(book: MistakeBook, hand: string, ok: boolean): MistakeBook {
  const prev = book[hand] ?? { misses: 0, fixes: 0 };
  const next = ok
    ? { misses: prev.misses, fixes: prev.misses > 0 ? prev.fixes + 1 : 0 }
    : { misses: prev.misses + 1, fixes: 0 };
  return { ...book, [hand]: next };
}

export function handWeight(stat: MissStat | undefined): number {
  if (!stat || stat.misses === 0 || stat.fixes >= FIXES_TO_CLEAR) return 1;
  return 1 + (FIXES_TO_CLEAR - stat.fixes) * 4;
}

export function weightedPool(pool: string[], book: MistakeBook): string[] {
  const out: string[] = [];
  for (const hand of pool) {
    const weight = handWeight(book[hand]);
    for (let i = 0; i < weight; i++) out.push(hand);
  }
  return out.length ? out : pool.slice();
}

export function topMisses(book: MistakeBook, n = 3): { hand: string; misses: number }[] {
  return Object.entries(book)
    .filter(([, stat]) => stat.misses > 0)
    .map(([hand, stat]) => ({ hand, misses: stat.misses }))
    .sort((a, b) => b.misses - a.misses || a.hand.localeCompare(b.hand))
    .slice(0, n);
}

export function accuracyPct(correct: number, solved: number): number | null {
  if (!solved) return null;
  return Math.round((correct / solved) * 100);
}

export function averageMs(sumMs: number, solved: number): number | null {
  if (!solved) return null;
  return Math.round(sumMs / solved);
}

export type SoundStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export function soundEnabled(stored: string | null): boolean {
  return stored !== "0";
}

export function soundStored(on: boolean): "1" | "0" {
  return on ? "1" : "0";
}

export function readSound(storage: Pick<SoundStorage, "getItem">): boolean {
  return soundEnabled(storage.getItem(SOUND_KEY));
}

export function applySoundToggle(current: boolean, storage: SoundStorage): boolean {
  const next = !current;
  storage.setItem(SOUND_KEY, soundStored(next));
  return next;
}

export type SettleInput = {
  ok: boolean;
  timeout: boolean;
  elapsedMs: number;
  limitMs: number;
  lives: number;
  pace: Pace;
  streak: number;
  hand: string;
  book: MistakeBook;
};

/** Один шаг после ответа или таймаута. Интерфейс матрицы только показывает результат. */
export function settleAnswer(input: SettleInput): {
  ok: boolean;
  lives: number;
  streak: number;
  ended: boolean;
  autoAdvance: boolean;
  gain: { points: number; multiplier: number; speed: number };
  book: MistakeBook;
  leveledUp: boolean;
  cue: SoundCue;
} {
  const timedOut =
    input.timeout || (input.pace === "blitz" && isHandTimeout(input.elapsedMs, input.limitMs));
  const ok = timedOut ? false : input.ok;
  const streak = ok ? input.streak + 1 : 0;
  const lives = input.pace === "blitz" ? nextLives(input.lives, ok) : input.lives;
  const ended = input.pace === "blitz" && blitzEnded(lives);
  const leveledUp = multiplierLeveledUp(input.streak, streak);
  return {
    ok,
    lives,
    streak,
    ended,
    autoAdvance: shouldAutoAdvance(ok, ended),
    gain: scoreGain(ok, streak, timedOut ? input.limitMs : input.elapsedMs, input.limitMs),
    book: noteHand(input.book, input.hand, ok),
    leveledUp,
    cue: cueForAnswer(ok, leveledUp),
  };
}
