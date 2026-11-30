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
