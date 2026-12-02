/** Правила кампании матрицы: уровни, звёзды, открытие. Без DOM. */

export type CampaignFilter = "pair" | "suited" | "all";

export type LevelDef = {
  id: number;
  title: string;
  filter: CampaignFilter;
  need: number;
  handMs: number;
  levelMs: number;
  lives: number;
  /** Минимальная точность в процентах. null — порога нет. */
  minAccuracy: number | null;
};

export const CAMPAIGN: readonly LevelDef[] = [
  {
    id: 1,
    title: "Разминка",
    filter: "pair",
    need: 5,
    handMs: 12_000,
    levelMs: 80_000,
    lives: 3,
    minAccuracy: null,
  },
  {
    id: 2,
    title: "Одномастные",
    filter: "suited",
    need: 6,
    handMs: 10_000,
    levelMs: 80_000,
    lives: 3,
    minAccuracy: null,
  },
  {
    id: 3,
    title: "Вся таблица",
    filter: "all",
    need: 8,
    handMs: 9_000,
    levelMs: 90_000,
    lives: 3,
    minAccuracy: null,
  },
  {
    id: 4,
    title: "Без поблажек",
    filter: "all",
    need: 10,
    handMs: 8_000,
    levelMs: 100_000,
    lives: 3,
    minAccuracy: 60,
  },
  {
    id: 5,
    title: "Короткий запас",
    filter: "all",
    need: 12,
    handMs: 7_000,
    levelMs: 100_000,
    lives: 2,
    minAccuracy: 70,
  },
  {
    id: 6,
    title: "Финал",
    filter: "all",
    need: 14,
    handMs: 6_000,
    levelMs: 100_000,
    lives: 2,
    minAccuracy: 80,
  },
];

export type LoseReason = "lives" | "time" | "accuracy";

export type LevelJudge =
  | { outcome: "play" }
  | { outcome: "win"; stars: 1 | 2 | 3 }
  | { outcome: "lose"; reason: LoseReason };

export type CampaignSave = {
  unlocked: number;
  stars: Record<number, number>;
  cleared: boolean;
};

const HAND: Record<CampaignFilter, string> = {
  pair: "только пары",
  suited: "только одномастные",
  all: "вся таблица",
};

export function levelById(id: number): LevelDef | null {
  return CAMPAIGN.find((level) => level.id === id) ?? null;
}

export function passText(level: LevelDef): string {
  const acc = level.minAccuracy != null ? ` Точность не ниже ${level.minAccuracy}%.` : "";
  return `Набрать ${level.need} верных. На руку ${level.handMs / 1000} с, на уровень ${level.levelMs / 1000} с. Руки: ${HAND[level.filter]}.${acc}`;
}

export function failText(level: LevelDef): string {
  const acc = level.minAccuracy != null ? ` или точность ниже ${level.minAccuracy}%` : "";
  return `Проигрыш: кончились жизни (${level.lives}), вышло время уровня${acc}.`;
}

/** Сколько верных рук ещё нужно до победы. Победа — это `need` верных, не очки. */
export function handsToWin(need: number, correct: number): number {
  const left = Math.trunc(need) - Math.max(0, Math.trunc(correct));
  return left > 0 ? left : 0;
}

/** «1 рука», «3 руки», «5 рук», «11 рук», «21 рука». */
export function handsNominative(count: number): string {
  const n = Math.abs(Math.trunc(count)) % 100;
  const last = n % 10;
  if (n > 10 && n < 20) return "рук";
  if (last === 1) return "рука";
  if (last >= 2 && last <= 4) return "руки";
  return "рук";
}

/** После «не хватило»: «1 руки», «3 рук», «21 руки». */
export function handsGenitive(count: number): string {
  const n = Math.abs(Math.trunc(count)) % 100;
  const last = n % 10;
  if (last === 1 && n !== 11) return "руки";
  return "рук";
}

export function victoryLine(need: number, correct: number): string {
  const left = handsToWin(need, correct);
  return `До победы: ${left} ${handsNominative(left)}`;
}

export function shortfallLine(level: LevelDef, correct: number, reason: LoseReason): string {
  if (reason === "accuracy") {
    return level.minAccuracy == null
      ? "Не хватило точности."
      : `Не хватило точности: нужно ${level.minAccuracy}%.`;
  }
  const left = handsToWin(level.need, correct);
  if (left === 0) return "Верных рук хватило.";
  return `Не хватило ${left} ${handsGenitive(left)}.`;
}

export function freshCampaign(): CampaignSave {
  return { unlocked: 1, stars: {}, cleared: false };
}

export function formatClock(ms: number): string {
  const safe = Math.max(0, ms);
  const total = Math.ceil(safe / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function starsFor(
  level: LevelDef,
  result: { correct: number; solved: number; livesLeft: number },
): 0 | 1 | 2 | 3 {
  if (result.correct < level.need) return 0;
  const accuracy = result.solved ? result.correct / result.solved : 1;
  if (result.livesLeft >= level.lives && accuracy >= 0.9) return 3;
  if (result.livesLeft >= 1 && accuracy >= 0.7) return 2;
  return 1;
}

export function judgeLevel(
  level: LevelDef,
  state: { correct: number; solved: number; lives: number; elapsedMs: number },
): LevelJudge {
  if (state.lives <= 0) return { outcome: "lose", reason: "lives" };
  if (state.elapsedMs >= level.levelMs) return { outcome: "lose", reason: "time" };
  if (state.correct >= level.need) {
    const accuracy = state.solved ? (state.correct / state.solved) * 100 : 100;
    if (level.minAccuracy != null && accuracy < level.minAccuracy) {
      return { outcome: "lose", reason: "accuracy" };
    }
    return {
      outcome: "win",
      stars: starsFor(level, {
        correct: state.correct,
        solved: state.solved,
        livesLeft: state.lives,
      }) as 1 | 2 | 3,
    };
  }
  return { outcome: "play" };
}

export function canStart(save: CampaignSave, id: number): boolean {
  return id >= 1 && id <= CAMPAIGN.length && id <= save.unlocked;
}

export function applyClear(save: CampaignSave, levelId: number, stars: number): CampaignSave {
  const best = Math.max(save.stars[levelId] ?? 0, stars);
  const last = CAMPAIGN[CAMPAIGN.length - 1]?.id ?? levelId;
  const unlocked = Math.min(
    CAMPAIGN.length,
    Math.max(save.unlocked, levelId < last ? levelId + 1 : levelId),
  );
  return {
    unlocked,
    stars: { ...save.stars, [levelId]: best },
    cleared: save.cleared || levelId === last,
  };
}

export function totalStars(save: CampaignSave): number {
  return Object.values(save.stars).reduce((sum, value) => sum + value, 0);
}

export function parseCampaign(raw: string | null): CampaignSave {
  if (!raw) return freshCampaign();
  try {
    const data = JSON.parse(raw) as Partial<CampaignSave>;
    const unlocked = Math.min(CAMPAIGN.length, Math.max(1, Math.floor(Number(data.unlocked)) || 1));
    const stars: Record<number, number> = {};
    if (data.stars && typeof data.stars === "object") {
      for (const [key, value] of Object.entries(data.stars)) {
        const id = Number(key);
        const star = Math.floor(Number(value));
        if (id >= 1 && id <= CAMPAIGN.length && star >= 1 && star <= 3) stars[id] = star;
      }
    }
    return { unlocked, stars, cleared: data.cleared === true };
  } catch {
    return freshCampaign();
  }
}

export const CAMPAIGN_KEY = "matrix-campaign";

export const DIFFICULTIES = ["normal", "hard", "insane", "nightmare"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export type Hazard =
  | "hint-flicker"
  | "board-dim"
  | "drift"
  | "wobble"
  | "mirror"
  | "pulse-scale"
  | "false-flash"
  | "hide-zones"
  | "rush-clock"
  | "time-penalty";

const MOTION: readonly Hazard[] = ["drift", "wobble", "mirror", "pulse-scale"];

export const NIGHTMARE_MISS_PENALTY_MS = 2500;

export function tuneLevel(base: LevelDef, difficulty: Difficulty): LevelDef {
  if (difficulty === "normal") return { ...base };
  const spec =
    difficulty === "hard"
      ? { hand: 0.75, level: 0.8, need: 2, lifeCut: 1, accBase: 55, accAdd: 10 }
      : difficulty === "insane"
        ? { hand: 0.6, level: 0.65, need: 4, lifeCut: 2, accBase: 70, accAdd: 15 }
        : { hand: 0.5, level: 0.55, need: 6, lifeCut: 2, accBase: 80, accAdd: 15 };
  const handMs = Math.max(2500, Math.round((base.handMs * spec.hand) / 100) * 100);
  const levelMs = Math.max(20_000, Math.round((base.levelMs * spec.level) / 1000) * 1000);
  let lives = Math.max(1, base.lives - spec.lifeCut);
  if (difficulty === "nightmare") lives = base.id >= 4 ? 1 : 2;
  const minAccuracy =
    base.minAccuracy == null ? spec.accBase : Math.min(95, base.minAccuracy + spec.accAdd);
  return { ...base, handMs, levelMs, need: base.need + spec.need, lives, minAccuracy };
}

export function missPenaltyMs(difficulty: Difficulty): number {
  return difficulty === "nightmare" ? NIGHTMARE_MISS_PENALTY_MS : 0;
}

/** На кошмаре последние 30% уровня идут в 1.6 раза быстрее. */
export function effectiveElapsed(realMs: number, levelMs: number, difficulty: Difficulty): number {
  if (difficulty !== "nightmare" || levelMs <= 0) return Math.max(0, realMs);
  const rushFrom = levelMs * 0.7;
  if (realMs <= rushFrom) return realMs;
  return rushFrom + (realMs - rushFrom) * 1.6;
}

export function chargedElapsed(
  realMs: number,
  misses: number,
  levelMs: number,
  difficulty: Difficulty,
): number {
  return (
    effectiveElapsed(realMs, levelMs, difficulty) + Math.max(0, misses) * missPenaltyMs(difficulty)
  );
}

export type CampaignBook = {
  version: 2;
  current: Difficulty;
  tracks: Record<Difficulty, CampaignSave>;
};

export function freshBook(): CampaignBook {
  return {
    version: 2,
    current: "normal",
    tracks: {
      normal: freshCampaign(),
      hard: freshCampaign(),
      insane: freshCampaign(),
      nightmare: freshCampaign(),
    },
  };
}

export function parseBook(raw: string | null): CampaignBook {
  const empty = freshBook();
  if (!raw) return empty;
  try {
    const data = JSON.parse(raw) as {
      version?: number;
      current?: string;
      tracks?: Partial<Record<Difficulty, CampaignSave>>;
      unlocked?: number;
    };
    if (data && data.version === 2 && data.tracks) {
      const tracks = { ...empty.tracks };
      for (const id of DIFFICULTIES) {
        tracks[id] = parseCampaign(JSON.stringify(data.tracks[id] ?? null));
      }
      const current = DIFFICULTIES.includes(data.current as Difficulty)
        ? (data.current as Difficulty)
        : "normal";
      return { version: 2, current, tracks };
    }
    return { ...empty, tracks: { ...empty.tracks, normal: parseCampaign(raw) } };
  } catch {
    return empty;
  }
}

export function applyTrack(
  book: CampaignBook,
  difficulty: Difficulty,
  levelId: number,
  stars: number,
): CampaignBook {
  return {
    ...book,
    current: difficulty,
    tracks: { ...book.tracks, [difficulty]: applyClear(book.tracks[difficulty], levelId, stars) },
  };
}

export function championTitle(difficulty: Difficulty): string {
  switch (difficulty) {
    case "normal":
      return "Чемпион";
    case "hard":
      return "Железный чемпион";
    case "insane":
      return "Безумец стола";
    case "nightmare":
      return "Кошмарный чемпион";
  }
}

export function difficultyTitle(difficulty: Difficulty): string {
  switch (difficulty) {
    case "normal":
      return "Обычная";
    case "hard":
      return "Жёсткая";
    case "insane":
      return "Безумная";
    case "nightmare":
      return "Кошмар";
  }
}

export function difficultyBlurb(difficulty: Difficulty): string {
  switch (difficulty) {
    case "normal":
      return "Текущие шесть уровней: время, жизни и точность без помех.";
    case "hard":
      return "Меньше времени на руку и на уровень, больше верных, меньше жизней, порог точности выше.";
    case "insane":
      return "Ещё короче и строже. Подсказки мигают враньём, часть доски на миг темнеет.";
    case "nightmare":
      return "Поздние уровни — одна жизнь. Доска плывёт, качается и зеркалится, ложные вспышки, зоны гаснут, часы спешат, ошибка съедает время.";
  }
}

export function hazardsFor(difficulty: Difficulty, levelId: number): Hazard[] {
  if (difficulty === "normal" || difficulty === "hard") return [];
  if (difficulty === "insane") return ["hint-flicker", "board-dim"];
  const list: Hazard[] = [
    "hint-flicker",
    "board-dim",
    "drift",
    "wobble",
    "mirror",
    "pulse-scale",
    "false-flash",
    "rush-clock",
    "time-penalty",
  ];
  if (levelId >= 3) list.push("hide-zones");
  return list;
}

export function motionHazards(hazards: readonly Hazard[]): Hazard[] {
  return hazards.filter((hazard) => MOTION.includes(hazard));
}
