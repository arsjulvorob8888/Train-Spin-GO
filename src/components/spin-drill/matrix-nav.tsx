import { GithubConfetti } from "@/components/spin-drill/github-confetti";
import { PipCard, type Face } from "@/components/spin-drill/pip-card";
import { sizedRaise } from "@/lib/spin-drill/equity-calc";
import { hotCode } from "@/lib/spin-drill/hotkey";
import type { LiveStrategy } from "@/lib/spin-drill/live-strategy";
import {
  MATRIX,
  drawQuestion,
  handByLabel,
  handsMatching,
  laserPlan,
  parseSpotKey,
  rangePaint,
  scheduleRepeat,
  scoreAnswer,
  spotKey,
  zoneOf,
  zoneTone,
  type CellPos,
  type HandFilter,
  type HandKind,
  type LaserBeam,
  type LaserPlan,
  type MatrixHand,
  type RangePaint,
  type MatrixZone,
  type RepeatItem,
  type ZoneTone,
} from "@/lib/spin-drill/matrix-nav";
import { grade, mixOf, primary, segs, type MixAction } from "@/lib/spin-drill/mix";
import {
  GROUPS,
  SPOTS,
  findSpot,
  spotsIn,
  type SpotDef,
  type SpotGroup,
} from "@/lib/spin-drill/spots";
import { studyPaint, studyRange } from "@/lib/spin-drill/study-range";
import {
  AUTO_ADVANCE_MS,
  BLITZ_LIVES,
  BLITZ_MS,
  EMPTY_RECORDS,
  RECORDS_KEY,
  SPRINT_MS,
  accuracyPct,
  applySoundToggle,
  averageMs,
  comboMultiplier,
  dangerTicks,
  dingPitch,
  inDanger,
  noteRecords,
  parseRecords,
  readSound,
  remainingMs,
  nextLives,
  settleAnswer,
  sprintEnded,
  topMisses,
  weightedPool,
  type MistakeBook,
  type Pace,
  type Records,
  type SoundCue,
} from "@/lib/spin-drill/matrix-game";
import {
  cheerKind,
  emptyQueues,
  isStreakMilestone,
  rankAt,
  rankedUp,
  takeCheer,
  type CheerQueues,
} from "@/lib/spin-drill/matrix-cheers";
import {
  CAMPAIGN,
  CAMPAIGN_KEY,
  canStart,
  failText,
  formatClock,
  applyTrack,
  chargedElapsed,
  championTitle,
  difficultyBlurb,
  difficultyTitle,
  freshBook,
  hazardsFor,
  handsToWin,
  judgeLevel,
  levelById,
  shortfallLine,
  victoryLine,
  motionHazards,
  parseBook,
  passText,
  totalStars,
  tuneLevel,
  type CampaignBook,
  type Difficulty,
  type LoseReason,
} from "@/lib/spin-drill/matrix-campaign";
import { planConfetti } from "@/lib/spin-drill/github-confetti";
import { cn } from "@/lib/utils";
import { useEffect, useRef, useState, type CSSProperties } from "react";

const BEST_KEY = "matrix-nav-best";
const SPOTS_KEY = "matrix-nav-spots";
const DEPTHS = [8, 10, 12, 15, 18, 20, 25];

const TONE: Record<ZoneTone, string> = {
  "1": "bg-[#ddd5fb]",
  "2": "bg-[#c8efed]",
  "3": "bg-[#ffd7cb]",
  "4": "bg-[#d6f0d5]",
  "8p": "bg-[#ffe9b0]",
  "8s": "bg-[#bde9e4]",
  "8o": "bg-[#ffd0df]",
};

/** Same hues as TONE, used as an inset ring so zone blocks stay visible over the range wash. */
const ZONE_HEX: Record<ZoneTone, string> = {
  "1": "#ddd5fb",
  "2": "#c8efed",
  "3": "#ffd7cb",
  "4": "#d6f0d5",
  "8p": "#ffe9b0",
  "8s": "#bde9e4",
  "8o": "#ffd0df",
};

/** Soft half-tones. The trainer uses saturated raise/call/fold; this chart stays in the zone palette. */
const RANGE_PASTEL: Record<RangePaint, string> = {
  fold: "#d5deea",
  call: "#d4e6f8",
  limp: "#f4e6c8",
  check: "#e6e0d4",
  raise: "#f3cfd4",
  allin: "#d4adc4",
};

const RANGE_CAPTION: Record<RangePaint, string> = {
  fold: "Fold",
  call: "Call",
  limp: "Limp",
  check: "Check",
  raise: "Raise",
  allin: "All-in",
};

const ZONE_NAME: Record<MatrixZone, string> = {
  "1": "Зона 1, обе карты старше восьмёрки",
  "2": "Зона 2, одномастная рука",
  "3": "Зона 3, разномастная рука",
  "4": "Зона 4, обе карты младше восьмёрки",
  "8": "Граница восьмёрок",
};

const KIND: Record<HandKind, string> = {
  pair: "пара",
  suited: "одномастная комбинация",
  offsuit: "разномастная комбинация",
};

const FILTERS: { id: HandFilter; label: string }[] = [
  { id: "all", label: "Все" },
  { id: "pair", label: "Пары" },
  { id: "suited", label: "Одномастные" },
  { id: "offsuit", label: "Разномастные" },
];

const KEYS: Record<string, MixAction> = {
  KeyF: "fold",
  KeyC: "call",
  KeyR: "raise",
  KeyA: "allin",
};

const ACT: Record<MixAction, string> = {
  fold: "bg-fold text-fg",
  call: "bg-call text-fg",
  raise: "bg-raise text-fg",
  allin: "bg-allin text-fg",
};

const BAR: Record<MixAction, string> = {
  allin: "bg-allin",
  raise: "bg-raise",
  call: "bg-call",
  fold: "bg-fold",
};

const SUITS = ["s", "h", "d", "c"] as const;

type Mode = "free" | "range";
type Phase = "ask" | "action" | "done";
type SpotPick = { id: string; bb: number };
type Question = { hand: MatrixHand; spotKey: string; cards: [Face, Face] };
type Result = {
  cellOk: boolean;
  action: MixAction | null;
  grade: "correct" | "mix" | "wrong" | null;
  plan: LaserPlan;
  timeout: boolean;
};
type Stats = { correct: number; solved: number; streak: number; best: number };

function pickSuit(skip?: string): string {
  const pool = SUITS.filter((suit) => suit !== skip);
  return pool[Math.floor(Math.random() * pool.length)] ?? "s";
}

function dealFaces(hand: string): [Face, Face] {
  const a = hand[0] ?? "A";
  const b = hand[1] ?? "A";
  if (hand.length === 2) {
    const s1 = pickSuit();
    return [
      { rank: a, suit: s1 },
      { rank: b, suit: pickSuit(s1) },
    ];
  }
  if (hand.endsWith("s")) {
    const suit = pickSuit();
    return [
      { rank: a, suit },
      { rank: b, suit },
    ];
  }
  const s1 = pickSuit();
  return [
    { rank: a, suit: s1 },
    { rank: b, suit: pickSuit(s1) },
  ];
}

function readSpots(): SpotPick[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SPOTS_KEY) || "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    const out: SpotPick[] = [];
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const id = (item as { id?: unknown }).id;
      const bb = (item as { bb?: unknown }).bb;
      if (typeof id !== "string" || typeof bb !== "number") continue;
      if (!SPOTS.some((spot) => spot.id === id)) continue;
      const depth = Math.round(bb);
      if (depth < 1 || depth > 30) continue;
      out.push({ id, bb: depth });
    }
    return out;
  } catch {
    return [];
  }
}

function writeSpots(spots: SpotPick[]) {
  try {
    localStorage.setItem(SPOTS_KEY, JSON.stringify(spots));
  } catch {
    // The picker still works for this session when storage is blocked.
  }
}

function actionLabels(spot: SpotDef, bb: number, hand: string): Record<MixAction, string> {
  const paint = studyPaint(spot.id, bb);
  return {
    ...spot.labels,
    allin: `All-in ${bb}`,
    raise: sizedRaise(spot.id, spot.labels.raise ?? "Raise", bb, paint?.[hand] ?? null),
    call: spot.id === "sb_fold" || spot.id === "hu_sb" ? "Limp" : spot.labels.call,
  };
}

let audioCtx: AudioContext | null = null;

function ensureAudio(): AudioContext | null {
  const Ctx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === "suspended") void audioCtx.resume();
  return audioCtx;
}

function tone(
  ctx: AudioContext,
  when: number,
  freq: number,
  dur: number,
  peak: number,
  type: OscillatorType,
  slideTo?: number,
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, when);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, when + dur);
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(peak, when + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(when);
  osc.stop(when + dur + 0.02);
}

/** Короткие сигналы без файлов. Контекст создаётся только после жеста. */
function playMatrixCue(cue: SoundCue, streak: number) {
  const ctx = ensureAudio();
  if (!ctx) return;
  const t = ctx.currentTime;
  if (cue === "tick") {
    tone(ctx, t, 880, 0.045, 0.02, "sine");
    return;
  }
  if (cue === "miss") {
    tone(ctx, t, 196, 0.22, 0.028, "triangle", 140);
    return;
  }
  if (cue === "level") {
    const mult = comboMultiplier(streak);
    const notes = mult >= 5 ? [784, 1046, 1318] : mult >= 3 ? [659, 784, 1046] : [523, 659, 784];
    notes.forEach((freq, index) => tone(ctx, t + index * 0.09, freq, 0.16, 0.045, "sine"));
    return;
  }
  const pitch = dingPitch(streak);
  tone(ctx, t, pitch, 0.16, 0.05, "sine");
  tone(ctx, t, pitch * 1.5, 0.14, 0.02, "sine");
}

const PACES: { id: Pace; label: string }[] = [
  { id: "off", label: "Без таймера" },
  { id: "blitz", label: "Блиц 8 с" },
  { id: "sprint", label: "Спринт 60 с" },
];

type CampScreen = null | "difficulty" | "pick" | "play" | "fail" | "champion";

type Summary = {
  pace: Pace;
  title: string;
  accuracy: number | null;
  average: number | null;
  bestStreak: number;
  score: number;
  sprintCorrect: number | null;
  top: { hand: string; misses: number }[];
  fresh: { score: boolean; streak: boolean; sprint: boolean };
};

function formatSeconds(ms: number) {
  return `${(ms / 1000).toFixed(1)} с`;
}

function Burst({ token, kind }: { token: number; kind: "ok" | "combo" | "record" | "party" }) {
  const count = kind === "party" ? 28 : kind === "record" ? 20 : kind === "combo" ? 12 : 10;
  const colors =
    kind === "ok"
      ? ["#fff6c8", "#9af7c8", "#8fd4ff"]
      : ["#ffe08a", "#fff6c8", "#ff9ec8", "#9af7c8"];
  return (
    <div className="pointer-events-none absolute inset-0 z-[5] overflow-hidden" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => {
        const angle = (index / count) * Math.PI * 2;
        const dist = kind === "ok" ? 42 : kind === "party" ? 78 : 64;
        return (
          <i
            key={`${token}-${index}`}
            className="matrix-bit"
            style={
              {
                background: colors[index % colors.length],
                "--dx": `${Math.cos(angle) * dist}px`,
                "--dy": `${Math.sin(angle) * dist * 0.72}px`,
              } as CSSProperties
            }
          />
        );
      })}
    </div>
  );
}

function center(pos: CellPos) {
  return { x: pos.col + 0.5, y: pos.row + 0.5 };
}

function beamGeometry(beam: LaserBeam) {
  const from = center(beam.from);
  const to = center(beam.to);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const end = { x: to.x - ux * 0.3, y: to.y - uy * 0.3 };
  const draw = Math.hypot(end.x - from.x, end.y - from.y);
  const base = { x: end.x - ux * 0.2, y: end.y - uy * 0.2 };
  const wing = 0.15;
  const arrow = `${to.x},${to.y} ${base.x + -uy * wing},${base.y + ux * wing} ${base.x - -uy * wing},${base.y - ux * wing}`;
  return { x1: from.x, y1: from.y, x2: end.x, y2: end.y, len: draw, arrow };
}

function LaserOverlay({
  plan,
  picked,
  cellOk,
  shot,
}: {
  plan: LaserPlan;
  picked: MatrixHand | null;
  cellOk: boolean;
  shot: number;
}) {
  const labels = new Map<string, CellPos>();
  if (plan.kind === "pair") labels.set(plan.label, plan.cell);
  else {
    labels.set(plan.label, plan.target);
    for (const beam of plan.beams) labels.set(beam.fromLabel, beam.from);
  }
  if (picked) labels.set(picked.label, { row: picked.row, col: picked.col });
  const target = plan.kind === "pair" ? plan.cell : plan.target;
  const anchors = plan.kind === "cross" ? plan.beams.map((beam) => beam.from) : [];
  const diagonal = Math.hypot(12.55, 12.55);

  return (
    <svg
      key={shot}
      className="pointer-events-none absolute inset-0 z-[2] h-full w-full"
      viewBox="0 0 13 13"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <filter id="matrix-laser-glow" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="0.07" />
        </filter>
      </defs>
      {plan.kind === "pair" ? (
        <g>
          {/* Main pair diagonal: top-left AA (0,0) → bottom-right 22 (12,12). */}
          <line
            x1={0.22}
            y1={0.22}
            x2={12.78}
            y2={12.78}
            stroke="#ffe08a"
            strokeWidth={0.2}
            strokeLinecap="round"
            opacity={0.45}
            filter="url(#matrix-laser-glow)"
            className="matrix-laser-draw"
            style={{ strokeDasharray: diagonal, ["--laser-len" as string]: String(diagonal) }}
          />
          <line
            x1={0.22}
            y1={0.22}
            x2={12.78}
            y2={12.78}
            stroke="#fff6d0"
            strokeWidth={0.045}
            strokeLinecap="round"
            className="matrix-laser-draw"
            style={{ strokeDasharray: diagonal, ["--laser-len" as string]: String(diagonal) }}
          />
        </g>
      ) : null}
      {picked && !cellOk ? (
        <rect
          className="matrix-laser-cell"
          x={picked.col + 0.04}
          y={picked.row + 0.04}
          width={0.92}
          height={0.92}
          rx={0.06}
          fill="rgba(214,54,54,0.78)"
          stroke="#ffd0c8"
          strokeWidth={0.05}
        />
      ) : null}
      <rect
        className="matrix-laser-cell"
        x={target.col + 0.03}
        y={target.row + 0.03}
        width={0.94}
        height={0.94}
        rx={0.06}
        fill="rgba(255,248,210,0.42)"
        stroke="#fff4b0"
        strokeWidth={0.07}
      />
      {anchors.map((pos) => (
        <g key={`${pos.row}-${pos.col}`}>
          <rect
            x={pos.col + 0.05}
            y={pos.row + 0.05}
            width={0.9}
            height={0.9}
            fill="none"
            stroke="#1a1206"
            strokeWidth={0.075}
          />
          <rect
            x={pos.col + 0.11}
            y={pos.row + 0.11}
            width={0.78}
            height={0.78}
            fill="none"
            stroke="#fffaf0"
            strokeWidth={0.03}
          />
        </g>
      ))}
      {plan.kind === "cross"
        ? plan.beams.map((beam, index) => {
            const line = beamGeometry(beam);
            const delay = `${index * 0.16}s`;
            const style = {
              strokeDasharray: line.len,
              ["--laser-len" as string]: String(line.len),
              animationDelay: delay,
            };
            const hot = beam.axis === "horizontal" ? "#7af7ff" : "#ff7ad9";
            return (
              <g key={beam.axis}>
                <line
                  x1={line.x1}
                  y1={line.y1}
                  x2={line.x2}
                  y2={line.y2}
                  stroke={hot}
                  strokeWidth={0.2}
                  strokeLinecap="round"
                  opacity={0.9}
                  filter="url(#matrix-laser-glow)"
                  className="matrix-laser-draw"
                  style={style}
                />
                <line
                  x1={line.x1}
                  y1={line.y1}
                  x2={line.x2}
                  y2={line.y2}
                  stroke="#f7feff"
                  strokeWidth={0.045}
                  strokeLinecap="round"
                  className="matrix-laser-draw"
                  style={style}
                />
                <polygon
                  points={line.arrow}
                  fill="#f7feff"
                  className="matrix-laser-tip"
                  style={{ animationDelay: `${0.5 + index * 0.16}s` }}
                />
              </g>
            );
          })
        : null}
      {[...labels.entries()].map(([label, pos]) => {
        const wrong = picked != null && picked.label === label && !cellOk;
        return (
          <text
            key={label}
            x={pos.col + 0.5}
            y={pos.row + 0.5}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize={0.23}
            fontWeight={700}
            fill={wrong ? "#fff" : "#1c1408"}
            stroke={wrong ? "rgba(90,16,16,0.85)" : "rgba(255,255,255,0.92)"}
            strokeWidth={0.04}
            paintOrder="stroke"
            style={{ fontFamily: "IBM Plex Mono, ui-monospace, monospace" }}
          >
            {label}
          </text>
        );
      })}
    </svg>
  );
}

function RunProgress({
  need,
  correct,
  lives,
  maxLives,
}: {
  need: number;
  correct: number;
  lives: number;
  maxLives: number;
}) {
  const left = handsToWin(need, correct);
  const last = left === 1;
  const filled = need > 0 ? Math.min(100, (Math.min(correct, need) / need) * 100) : 0;
  return (
    <section
      data-testid="matrix-run-progress"
      className={cn(
        "order-first rounded-2xl border px-4 py-3 lg:col-span-2",
        last ? "border-[#e07a3d] bg-[#fff6ee] text-[#1c1408]" : "border-border bg-surface",
      )}
      aria-live="polite"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p
            data-testid="matrix-hands-left"
            className={cn(
              "text-[1.65rem] leading-tight font-bold sm:text-4xl",
              last ? "text-[#1c1408]" : "text-fg",
            )}
          >
            {victoryLine(need, correct)}
          </p>
          {last ? (
            <p
              data-testid="matrix-last-hand"
              className="mt-1 text-xl leading-tight font-bold text-[#c2410c]"
            >
              Последняя рука!
            </p>
          ) : null}
        </div>
        <p
          className="shrink-0 text-right"
          data-testid="matrix-run-lives"
          aria-label={`Жизни: ${lives} из ${maxLives}`}
        >
          <span
            className={cn(
              "block font-mono text-[11px] uppercase tracking-[0.14em]",
              last ? "text-[#7a4a32]" : "text-subtle",
            )}
          >
            Жизни
          </span>
          <span className="mt-1 flex justify-end gap-1 text-3xl leading-none sm:text-4xl">
            {Array.from({ length: maxLives }, (_, index) => (
              <span key={index} className={index < lives ? "text-bad" : "text-subtle"}>
                ♥
              </span>
            ))}
          </span>
        </p>
      </div>
      <div
        className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#3a3a44]"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={need}
        aria-valuenow={Math.min(Math.max(correct, 0), need)}
        aria-label={victoryLine(need, correct)}
      >
        <div className="h-full rounded-full bg-ok" style={{ width: `${filled}%` }} />
      </div>
    </section>
  );
}

export function MatrixNav({ live }: { live: LiveStrategy | null }) {
  const [mode, setMode] = useState<Mode>("free");
  const [filter, setFilter] = useState<HandFilter>("all");
  const [group, setGroup] = useState<SpotGroup>("BTN");
  const [depth, setDepth] = useState(15);
  const [spots, setSpots] = useState<SpotPick[]>([]);
  const [question, setQuestion] = useState<Question | null>(null);
  const [picked, setPicked] = useState<MatrixHand | null>(null);
  const [phase, setPhase] = useState<Phase>("ask");
  const [result, setResult] = useState<Result | null>(null);
  const [shot, setShot] = useState(0);
  const [queue, setQueue] = useState<RepeatItem[]>([]);
  const [sound, setSound] = useState(true);
  const [rules, setRules] = useState(false);
  const [showRange, setShowRange] = useState(false);
  const [stats, setStats] = useState<Stats>({ correct: 0, solved: 0, streak: 0, best: 0 });
  const [pace, setPace] = useState<Pace>("off");
  const [training, setTraining] = useState(false);
  const [lives, setLives] = useState(BLITZ_LIVES);
  const [score, setScore] = useState(0);
  const [sprintHits, setSprintHits] = useState(0);
  const [records, setRecords] = useState<Records>(EMPTY_RECORDS);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [clock, setClock] = useState(() => Date.now());
  const [fx, setFx] = useState<"ok" | "bad" | null>(null);
  const [burst, setBurst] = useState<"ok" | "combo" | "record" | "party" | null>(null);
  const [burstToken, setBurstToken] = useState(0);
  const [confetti, setConfetti] = useState<{ token: number; count: number } | null>(null);
  const [multPop, setMultPop] = useState(0);
  const [recordBanner, setRecordBanner] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [party, setParty] = useState(false);
  const [toast, setToast] = useState<{
    id: number;
    text: string;
    kind: "regular" | "streak" | "record" | "support";
  } | null>(null);
  const [book, setBook] = useState<CampaignBook>(freshBook);
  const [difficulty, setDifficulty] = useState<Difficulty>("normal");
  const [campMisses, setCampMisses] = useState(0);
  const [hintLie, setHintLie] = useState(false);
  const [dimBoard, setDimBoard] = useState(false);
  const [falseFlash, setFalseFlash] = useState(false);
  const [campScreen, setCampScreen] = useState<CampScreen>(null);
  const [campLevelId, setCampLevelId] = useState<number | null>(null);
  const [campStart, setCampStart] = useState(0);
  const [fail, setFail] = useState<{
    reason: LoseReason;
    phrase: string;
    levelId: number;
    gap: string;
  } | null>(null);
  const [finale, setFinale] = useState<{
    stars: number;
    score: number;
    title: string;
  } | null>(null);

  const modeRef = useRef(mode);
  const filterRef = useRef(filter);
  const spotsRef = useRef(spots);
  const questionRef = useRef(question);
  const queueRef = useRef(queue);
  const phaseRef = useRef(phase);
  const soundRef = useRef(sound);
  const paceRef = useRef(pace);
  const trainingRef = useRef(training);
  const pickedRef = useRef<MatrixHand | null>(null);
  const livesRef = useRef(BLITZ_LIVES);
  const scoreRef = useRef(0);
  const streakRef = useRef(0);
  const sessionBestRef = useRef(0);
  const solvedRef = useRef(0);
  const correctRef = useRef(0);
  const sprintCorrectRef = useRef(0);
  const timeSumRef = useRef(0);
  const bookRef = useRef<MistakeBook>({});
  const recordsRef = useRef<Records>(EMPTY_RECORDS);
  const summaryRef = useRef<Summary | null>(null);
  const freshRef = useRef({ score: false, streak: false, sprint: false });
  const askedAtRef = useRef(Date.now());
  const sprintStartRef = useRef(Date.now());
  const advanceRef = useRef<number | null>(null);
  const reduceMotionRef = useRef(false);
  const queuesRef = useRef<CheerQueues>(emptyQueues());
  const cheerIdRef = useRef(0);
  const partyTimerRef = useRef<number | null>(null);
  const campaignRef = useRef<CampaignBook>(freshBook());
  const difficultyRef = useRef<Difficulty>("normal");
  const campMissesRef = useRef(0);
  const campScreenRef = useRef<CampScreen>(null);
  const campLevelRef = useRef<number | null>(null);
  const campStartRef = useRef(0);
  const failLevelRef = useRef<(reason: LoseReason) => void>(() => {});
  const finishRef = useRef<
    (cell: MatrixHand | null, action: MixAction | null, reason?: "timeout") => void
  >(() => {});
  const endSprintRef = useRef<() => void>(() => {});
  modeRef.current = mode;
  filterRef.current = filter;
  spotsRef.current = spots;
  questionRef.current = question;
  queueRef.current = queue;
  phaseRef.current = phase;
  soundRef.current = sound;
  paceRef.current = pace;
  trainingRef.current = training;
  reduceMotionRef.current = reduceMotion;
  finishRef.current = finish;
  endSprintRef.current = endSprint;
  failLevelRef.current = failLevel;

  function rememberQueue(next: RepeatItem[]) {
    queueRef.current = next;
    setQueue(next);
  }

  function clearAdvance() {
    if (advanceRef.current != null) {
      window.clearTimeout(advanceRef.current);
      advanceRef.current = null;
    }
  }

  function deal(
    nextMode = modeRef.current,
    nextFilter = filterRef.current,
    picks = spotsRef.current,
  ) {
    if (summaryRef.current) return;
    if (
      campScreenRef.current === "pick" ||
      campScreenRef.current === "difficulty" ||
      campScreenRef.current === "fail" ||
      campScreenRef.current === "champion"
    )
      return;
    clearAdvance();
    const labels = (nextMode === "free" ? handsMatching(nextFilter) : MATRIX).map(
      (hand) => hand.label,
    );
    const pool = trainingRef.current ? weightedPool(labels, bookRef.current) : labels;
    const keys = nextMode === "free" ? [""] : picks.map((spot) => spotKey(spot.id, spot.bb));
    const current = questionRef.current;
    const drawn = drawQuestion(
      pool,
      keys,
      queueRef.current,
      current ? { hand: current.hand.label, spotKey: current.spotKey } : null,
    );
    if (!drawn) {
      questionRef.current = null;
      phaseRef.current = "ask";
      setQuestion(null);
      setPicked(null);
      setResult(null);
      setPhase("ask");
      rememberQueue(queueRef.current);
      return;
    }
    const hand = handByLabel(drawn.hand);
    if (!hand) return;
    const next = { hand, spotKey: drawn.spotKey, cards: dealFaces(hand.label) };
    questionRef.current = next;
    phaseRef.current = "ask";
    pickedRef.current = null;
    askedAtRef.current = Date.now();
    rememberQueue(drawn.queue);
    setQuestion(next);
    setPicked(null);
    setResult(null);
    setPhase("ask");
    setClock(Date.now());
    setFx(null);
  }

  function popBurst(kind: "ok" | "combo" | "record" | "party") {
    if (reduceMotionRef.current) return;
    setBurst(kind);
    setBurstToken((value) => value + 1);
  }

  function launchConfetti(input: { streak: number; victory: boolean }) {
    const plan = planConfetti({ ...input, reducedMotion: reduceMotionRef.current });
    if (!plan.show) return;
    setConfetti((current) => ({ token: (current?.token ?? 0) + 1, count: plan.count }));
  }

  function persistRecords(next: { score: number; streak: number; sprint: number | null }) {
    const noted = noteRecords(recordsRef.current, next);
    const was = freshRef.current;
    const newly =
      (noted.fresh.score && !was.score) ||
      (noted.fresh.streak && !was.streak) ||
      (noted.fresh.sprint && !was.sprint);
    recordsRef.current = noted.records;
    setRecords(noted.records);
    freshRef.current = {
      score: was.score || noted.fresh.score,
      streak: was.streak || noted.fresh.streak,
      sprint: was.sprint || noted.fresh.sprint,
    };
    try {
      localStorage.setItem(RECORDS_KEY, JSON.stringify(noted.records));
      localStorage.setItem(BEST_KEY, String(noted.records.bestStreak));
    } catch {
      // Рекорд остаётся на экране, даже если хранилище недоступно.
    }
    if (newly) {
      setRecordBanner(true);
      if (!isStreakMilestone(next.streak)) popBurst("record");
    }
    return { records: noted.records, fresh: noted.fresh, celebrated: newly };
  }

  function openSummary(reason: "lives" | "sprint") {
    clearAdvance();
    const paceNow = paceRef.current;
    const next: Summary = {
      pace: paceNow,
      title: reason === "sprint" ? "Спринт окончен" : "Блиц окончен",
      accuracy: accuracyPct(correctRef.current, solvedRef.current),
      average: averageMs(timeSumRef.current, solvedRef.current),
      bestStreak: sessionBestRef.current,
      score: scoreRef.current,
      sprintCorrect: reason === "sprint" ? sprintCorrectRef.current : null,
      top: topMisses(bookRef.current, 3),
      fresh: { ...freshRef.current },
    };
    summaryRef.current = next;
    setSummary(next);
  }

  function resetSitting(nextPace: Pace, keepBook: boolean) {
    clearAdvance();
    paceRef.current = nextPace;
    setPace(nextPace);
    livesRef.current = BLITZ_LIVES;
    setLives(BLITZ_LIVES);
    scoreRef.current = 0;
    setScore(0);
    streakRef.current = 0;
    sessionBestRef.current = 0;
    solvedRef.current = 0;
    correctRef.current = 0;
    sprintCorrectRef.current = 0;
    setSprintHits(0);
    timeSumRef.current = 0;
    freshRef.current = { score: false, streak: false, sprint: false };
    sprintStartRef.current = Date.now();
    if (!keepBook) bookRef.current = {};
    summaryRef.current = null;
    setSummary(null);
    setRecordBanner(false);
    setFx(null);
    setStats((prev) => ({ correct: 0, solved: 0, streak: 0, best: prev.best }));
    setClock(Date.now());
  }

  function finish(cell: MatrixHand | null, action: MixAction | null, reason?: "timeout") {
    const current = questionRef.current;
    if (!current || phaseRef.current === "done" || summaryRef.current) return;
    phaseRef.current = "done";
    const timeout = reason === "timeout";
    const matched = cell != null && cell.label === current.hand.label;
    const cellOk = matched && !timeout;
    const parsed = parseSpotKey(current.spotKey);
    const spot = parsed ? findSpot(parsed.id) : null;
    const range = parsed && spot ? studyRange(spot.id, parsed.bb, live) : null;
    const actionGrade =
      !timeout && action && range ? grade(mixOf(range, current.hand.label), action) : undefined;
    const judged = scoreAnswer(cellOk, timeout ? "wrong" : actionGrade);
    const elapsed = timeout ? BLITZ_MS : Math.max(Date.now() - askedAtRef.current, 0);
    const step = settleAnswer({
      ok: judged.ok,
      timeout,
      elapsedMs: elapsed,
      limitMs: BLITZ_MS,
      lives: livesRef.current,
      pace: paceRef.current,
      streak: streakRef.current,
      hand: current.hand.label,
      book: bookRef.current,
    });
    if (judged.repeat)
      rememberQueue(scheduleRepeat(queueRef.current, current.hand.label, current.spotKey));
    bookRef.current = step.book;
    livesRef.current = step.lives;
    scoreRef.current += step.gain.points;
    const prevStreak = streakRef.current;
    const beforeBest = recordsRef.current.bestScore;
    streakRef.current = step.streak;
    sessionBestRef.current = Math.max(sessionBestRef.current, step.streak);
    solvedRef.current += 1;
    if (step.ok) correctRef.current += 1;
    if (step.ok && paceRef.current === "sprint") {
      sprintCorrectRef.current += 1;
      setSprintHits(sprintCorrectRef.current);
    }
    timeSumRef.current += Math.min(elapsed, 60_000);
    setLives(step.lives);
    setScore(scoreRef.current);
    setStats((prev) => ({
      correct: prev.correct + (step.ok ? 1 : 0),
      solved: prev.solved + 1,
      streak: step.streak,
      best: Math.max(prev.best, step.streak),
    }));
    const saved = persistRecords({
      score: scoreRef.current,
      streak: Math.max(sessionBestRef.current, step.streak),
      sprint: null,
    });
    if (soundRef.current) playMatrixCue(step.cue, step.streak);
    const milestone = step.ok && isStreakMilestone(step.streak);
    if (step.leveledUp) setMultPop((value) => value + 1);
    if (milestone) {
      if (!reduceMotionRef.current) {
        setParty(true);
        if (partyTimerRef.current != null) window.clearTimeout(partyTimerRef.current);
        partyTimerRef.current = window.setTimeout(() => {
          partyTimerRef.current = null;
          setParty(false);
        }, 720);
      }
      launchConfetti({ streak: step.streak, victory: false });
    } else if (step.ok && !saved.celebrated) popBurst("ok");
    const kind = cheerKind({
      ok: step.ok,
      streak: step.streak,
      prevStreak,
      record: saved.celebrated,
      roll: Math.random(),
    });
    let line = "";
    if (kind) {
      const drawn = takeCheer(queuesRef.current, kind);
      queuesRef.current = drawn.queues;
      line = drawn.phrase;
    }
    if (rankedUp(beforeBest, recordsRef.current.bestScore)) {
      const title = rankAt(recordsRef.current.bestScore).name;
      line = line ? `${line} Новое звание: ${title}.` : `Новое звание: ${title}!`;
    }
    if (line) {
      const id = cheerIdRef.current + 1;
      cheerIdRef.current = id;
      setToast({ id, text: line, kind: kind ?? "record" });
      window.setTimeout(() => {
        setToast((current) => (current?.id === id ? null : current));
      }, 2400);
    }
    setFx(step.ok ? "ok" : "bad");
    const shownPick = cell && !matched ? cell : cellOk ? cell : null;
    pickedRef.current = shownPick;
    setPicked(shownPick);
    setResult({
      cellOk,
      action: timeout ? null : action,
      grade: timeout ? "wrong" : (actionGrade ?? null),
      plan: laserPlan(current.hand),
      timeout,
    });
    setShot((value) => value + 1);
    setPhase("done");
    if (campScreenRef.current === "play") {
      const base = levelById(campLevelRef.current ?? 0);
      const level = base ? tuneLevel(base, difficultyRef.current) : null;
      if (level) {
        if (!step.ok) {
          livesRef.current = nextLives(livesRef.current, false);
          setLives(livesRef.current);
          campMissesRef.current += 1;
          setCampMisses(campMissesRef.current);
        }
        const judged = judgeLevel(level, {
          correct: correctRef.current,
          solved: solvedRef.current,
          lives: livesRef.current,
          elapsedMs: chargedElapsed(
            Date.now() - campStartRef.current,
            campMissesRef.current,
            level.levelMs,
            difficultyRef.current,
          ),
        });
        if (judged.outcome === "win") {
          winLevel(judged.stars);
          return;
        }
        if (judged.outcome === "lose") {
          failLevel(judged.reason);
          return;
        }
      }
    }
    if (step.ended) openSummary("lives");
    else if (step.autoAdvance) {
      advanceRef.current = window.setTimeout(() => {
        advanceRef.current = null;
        if (summaryRef.current || phaseRef.current !== "done") return;
        deal();
      }, AUTO_ADVANCE_MS);
    }
  }

  function chooseCell(hand: MatrixHand) {
    if (
      campScreenRef.current === "pick" ||
      campScreenRef.current === "difficulty" ||
      campScreenRef.current === "fail" ||
      campScreenRef.current === "champion"
    )
      return;
    if (phaseRef.current !== "ask" || !questionRef.current || summaryRef.current) return;
    if (
      modeRef.current === "free" &&
      filterRef.current !== "all" &&
      hand.type !== filterRef.current
    )
      return;
    pickedRef.current = hand;
    setPicked(hand);
    if (modeRef.current === "free") {
      finish(hand, null);
      return;
    }
    phaseRef.current = "action";
    setPhase("action");
  }

  function chooseAction(action: MixAction) {
    if (phaseRef.current !== "action" || !pickedRef.current || summaryRef.current) return;
    const parsed = questionRef.current ? parseSpotKey(questionRef.current.spotKey) : null;
    const spot = parsed ? findSpot(parsed.id) : null;
    if (!spot || !spot.actions.includes(action)) return;
    finish(pickedRef.current, action);
  }

  function leaveCampaign() {
    campScreenRef.current = null;
    setCampScreen(null);
    filterRef.current = "all";
    setFilter("all");
  }

  function writeBook(next: CampaignBook) {
    campaignRef.current = next;
    setBook(next);
    try {
      localStorage.setItem(CAMPAIGN_KEY, JSON.stringify(next));
    } catch {
      // Прогресс остаётся на экране.
    }
  }

  function showLine(text: string, kind: "regular" | "streak" | "record" | "support") {
    const id = cheerIdRef.current + 1;
    cheerIdRef.current = id;
    setToast({ id, text, kind });
    window.setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, 2400);
  }

  function beginLevel(id: number, resetScore: boolean) {
    const base = levelById(id);
    const level = base ? tuneLevel(base, difficultyRef.current) : null;
    const track = campaignRef.current.tracks[difficultyRef.current];
    if (!level || !canStart(track, id)) return;
    clearAdvance();
    summaryRef.current = null;
    setSummary(null);
    trainingRef.current = false;
    setTraining(false);
    paceRef.current = "off";
    setPace("off");
    modeRef.current = "free";
    setMode("free");
    filterRef.current = level.filter;
    setFilter(level.filter);
    livesRef.current = level.lives;
    setLives(level.lives);
    streakRef.current = 0;
    sessionBestRef.current = 0;
    solvedRef.current = 0;
    correctRef.current = 0;
    if (resetScore) {
      scoreRef.current = 0;
      setScore(0);
    }
    setStats((prev) => ({ correct: 0, solved: 0, streak: 0, best: prev.best }));
    campMissesRef.current = 0;
    setCampMisses(0);
    campLevelRef.current = id;
    setCampLevelId(id);
    campStartRef.current = Date.now();
    setCampStart(campStartRef.current);
    campScreenRef.current = "play";
    setCampScreen("play");
    setFail(null);
    deal("free", level.filter);
  }

  function winLevel(stars: 1 | 2 | 3) {
    if (campScreenRef.current !== "play") return;
    const id = campLevelRef.current ?? 0;
    const next = applyTrack(campaignRef.current, difficultyRef.current, id, stars);
    writeBook(next);
    const track = next.tracks[difficultyRef.current];
    launchConfetti({ streak: 0, victory: true });
    const marks = "★★★".slice(0, stars) + "☆☆☆".slice(stars);
    showLine(`Уровень пройден! ${marks}`, "streak");
    const last = CAMPAIGN[CAMPAIGN.length - 1]?.id ?? id;
    if (track.cleared && id === last) {
      if (soundRef.current) playMatrixCue("level", 20);
      setFinale({
        stars: totalStars(track),
        score: scoreRef.current,
        title: championTitle(difficultyRef.current),
      });
      campScreenRef.current = "champion";
      setCampScreen("champion");
      return;
    }
    window.setTimeout(() => {
      if (campScreenRef.current !== "play") return;
      beginLevel(id + 1, false);
    }, 1200);
  }

  function failLevel(reason: LoseReason) {
    if (campScreenRef.current !== "play") return;
    clearAdvance();
    const drawn = takeCheer(queuesRef.current, "support");
    queuesRef.current = drawn.queues;
    campScreenRef.current = "fail";
    const base = levelById(campLevelRef.current ?? 0);
    const level = base ? tuneLevel(base, difficultyRef.current) : null;
    const gap = level ? shortfallLine(level, correctRef.current, reason) : "";
    setFail({ reason, phrase: drawn.phrase, levelId: campLevelRef.current ?? 1, gap });
    setCampScreen("fail");
    showLine(drawn.phrase, "support");
  }

  function openCampaign() {
    clearAdvance();
    summaryRef.current = null;
    setSummary(null);
    paceRef.current = "off";
    setPace("off");
    trainingRef.current = false;
    setTraining(false);
    campScreenRef.current = "difficulty";
    setCampScreen("difficulty");
  }

  function choosePace(next: Pace) {
    if (
      next === paceRef.current &&
      !trainingRef.current &&
      !summaryRef.current &&
      !campScreenRef.current
    )
      return;
    leaveCampaign();
    trainingRef.current = false;
    setTraining(false);
    resetSitting(next, false);
    deal();
  }

  function again() {
    const nextPace = summaryRef.current?.pace ?? paceRef.current;
    trainingRef.current = false;
    setTraining(false);
    resetSitting(nextPace, false);
    deal();
  }

  function startTraining() {
    if (!topMisses(bookRef.current, 1).length) return;
    leaveCampaign();
    trainingRef.current = true;
    setTraining(true);
    resetSitting("off", true);
    deal();
  }

  function endSprint() {
    if (summaryRef.current || paceRef.current !== "sprint") return;
    persistRecords({
      score: scoreRef.current,
      streak: sessionBestRef.current,
      sprint: sprintCorrectRef.current,
    });
    openSummary("sprint");
  }

  useEffect(() => {
    let nextBest = 0;
    let storedRecords = EMPTY_RECORDS;
    try {
      nextBest = Number(localStorage.getItem(BEST_KEY)) || 0;
      storedRecords = parseRecords(localStorage.getItem(RECORDS_KEY));
      const on = readSound(localStorage);
      setSound(on);
      soundRef.current = on;
    } catch {
      nextBest = 0;
    }
    const merged = {
      ...storedRecords,
      bestStreak: Math.max(storedRecords.bestStreak, nextBest),
    };
    recordsRef.current = merged;
    setRecords(merged);
    const storedBook = parseBook(
      (() => {
        try {
          return localStorage.getItem(CAMPAIGN_KEY);
        } catch {
          return null;
        }
      })(),
    );
    campaignRef.current = storedBook;
    difficultyRef.current = storedBook.current;
    setBook(storedBook);
    setDifficulty(storedBook.current);
    const saved = readSpots();
    setSpots(saved);
    spotsRef.current = saved;
    setStats((prev) => ({ ...prev, best: merged.bestStreak }));
    deal("free", "all", saved);
    // The first hand is dealt once, after stored settings are read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const unlock = () => {
      if (ensureAudio()) {
        window.removeEventListener("pointerdown", unlock);
        window.removeEventListener("keydown", unlock);
      }
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => {
      reduceMotionRef.current = media.matches;
      setReduceMotion(media.matches);
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    if (!recordBanner) return;
    const id = window.setTimeout(() => setRecordBanner(false), 2600);
    return () => window.clearTimeout(id);
  }, [recordBanner]);

  useEffect(() => {
    return () => clearAdvance();
  }, []);

  useEffect(() => {
    const baseLimit = levelById(campLevelId ?? 0);
    const handLimit =
      campScreen === "play"
        ? baseLimit
          ? tuneLevel(baseLimit, difficulty).handMs
          : 0
        : pace === "blitz"
          ? BLITZ_MS
          : 0;
    if (!handLimit || summary || (phase !== "ask" && phase !== "action") || !question) return;
    let prev = remainingMs(Date.now() - askedAtRef.current, handLimit);
    const id = window.setInterval(() => {
      const next = remainingMs(Date.now() - askedAtRef.current, handLimit);
      if (soundRef.current) {
        for (const _mark of dangerTicks(prev, next)) playMatrixCue("tick", 0);
      }
      prev = next;
      if (next <= 0) {
        window.clearInterval(id);
        finishRef.current(pickedRef.current, null, "timeout");
        return;
      }
      setClock(Date.now());
    }, 100);
    return () => window.clearInterval(id);
  }, [pace, phase, question, summary, campScreen, campLevelId, difficulty]);

  useEffect(() => {
    if (campScreen !== "play" || campLevelId == null) return;
    const hazards = hazardsFor(difficulty, campLevelId);
    if (
      !hazards.includes("hint-flicker") &&
      !hazards.includes("board-dim") &&
      !hazards.includes("false-flash")
    )
      return;
    const id = window.setInterval(() => {
      const tick = Date.now();
      setHintLie(hazards.includes("hint-flicker") && tick % 3400 < 450);
      setDimBoard(hazards.includes("board-dim") && tick % 4200 < 550);
      setFalseFlash(hazards.includes("false-flash") && tick % 5100 < 320);
    }, 200);
    return () => {
      window.clearInterval(id);
      setHintLie(false);
      setDimBoard(false);
      setFalseFlash(false);
    };
  }, [campScreen, campLevelId, difficulty]);

  useEffect(() => {
    if (campScreen !== "play") return;
    const id = window.setInterval(() => {
      const base = levelById(campLevelRef.current ?? 0);
      const level = base ? tuneLevel(base, difficultyRef.current) : null;
      if (!level || campScreenRef.current !== "play") return;
      const elapsed = chargedElapsed(
        Date.now() - campStartRef.current,
        campMissesRef.current,
        level.levelMs,
        difficultyRef.current,
      );
      if (elapsed >= level.levelMs) {
        window.clearInterval(id);
        failLevelRef.current("time");
        return;
      }
      setClock(Date.now());
    }, 100);
    return () => window.clearInterval(id);
  }, [campScreen, campLevelId]);

  useEffect(() => {
    if (pace !== "sprint" || summary) return;
    const id = window.setInterval(() => {
      if (sprintEnded(Date.now() - sprintStartRef.current)) {
        window.clearInterval(id);
        endSprintRef.current();
        return;
      }
      setClock(Date.now());
    }, 100);
    return () => window.clearInterval(id);
  }, [pace, summary]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      )
        return;
      if (event.key === "Enter" && phaseRef.current === "done") {
        if (
          summaryRef.current ||
          campScreenRef.current === "fail" ||
          campScreenRef.current === "pick"
        )
          return;
        if (target instanceof HTMLButtonElement && target.dataset.testid === "matrix-next") return;
        event.preventDefault();
        deal();
        return;
      }
      if (phaseRef.current !== "action") return;
      const action = KEYS[hotCode(event)];
      if (!action) return;
      event.preventDefault();
      chooseAction(action);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const parsed = question ? parseSpotKey(question.spotKey) : null;
  const spot = parsed ? findSpot(parsed.id) : null;
  const range = parsed && spot ? studyRange(spot.id, parsed.bb, live) : null;
  const labels =
    parsed && spot && question ? actionLabels(spot, parsed.bb, question.hand.label) : null;
  const mix = range && question ? mixOf(range, question.hand.label) : null;
  const shownRange = mode === "range" && showRange && question ? range : null;
  const shownCall =
    shownRange && spot && parsed ? actionLabels(spot, parsed.bb, "AA").call : "Call";
  const accuracy = stats.solved ? `${Math.round((stats.correct / stats.solved) * 100)}%` : "—";
  const waiting = queue.filter((item) =>
    mode === "free"
      ? item.spotKey === ""
      : spots.some((pick) => spotKey(pick.id, pick.bb) === item.spotKey),
  ).length;

  function toggleSpot(id: string) {
    const prev = spotsRef.current;
    const has = prev.some((item) => item.id === id && item.bb === depth);
    const next = has
      ? prev.filter((item) => !(item.id === id && item.bb === depth))
      : [...prev, { id, bb: depth }];
    spotsRef.current = next;
    setSpots(next);
    writeSpots(next);
    if (modeRef.current === "range" && !questionRef.current) deal("range", filterRef.current, next);
  }

  let status = "Выбери клетку в таблице";
  let statusTone = "bg-surface-2 text-muted";
  if (mode === "range" && !spots.length) {
    status = "Отметь споты галочками — рука появится сразу";
  } else if (phase === "action") {
    status = "Клетка выбрана. Теперь действие в этом споте";
    statusTone = "bg-surface-2 text-fg";
  } else if (phase === "done" && result && question) {
    if (result.timeout) {
      status = `Время вышло. Верно — ${question.hand.label}.`;
      statusTone = "bg-bad/15 text-bad";
    }
    const cellText = result.cellOk
      ? `Клетка верная: ${question.hand.label}.`
      : `Клетка мимо. Верно — ${question.hand.label}.`;
    if (result.timeout) {
      statusTone = "bg-bad/15 text-bad";
    } else if (!mix || !labels || !result.grade || !result.action) {
      status = result.cellOk ? `Верно. ${question.hand.label} на своём месте.` : cellText;
    } else if (result.grade === "correct") {
      status = `${cellText} Действие верное: ${labels[result.action]}.`;
    } else if (result.grade === "mix") {
      const best = primary(mix);
      status = `${cellText} Микс: ${labels[result.action]} — ${mix[result.action]}%. Основное — ${labels[best]} (${mix[best]}%).`;
    } else {
      const best = primary(mix);
      status = `${cellText} Нужно ${labels[best]} (${mix[best]}%).`;
    }
    if (!result.timeout) {
      statusTone =
        result.cellOk && result.grade !== "wrong" ? "bg-ok/15 text-ok" : "bg-bad/15 text-bad";
    }
  }

  const activeBase = campScreen === "play" ? levelById(campLevelId ?? 0) : null;
  const activeLevel = activeBase ? tuneLevel(activeBase, difficulty) : null;
  const playHazards = activeLevel ? hazardsFor(difficulty, activeLevel.id) : [];
  const boardMoves = !reduceMotion && motionHazards(playHazards).length > 0;
  const levelElapsed = activeLevel
    ? chargedElapsed(Math.max(0, clock - campStart), campMisses, activeLevel.levelMs, difficulty)
    : 0;
  const handLimit = activeLevel?.handMs ?? BLITZ_MS;
  const blitzActive =
    (pace === "blitz" || campScreen === "play") &&
    !summary &&
    (phase === "ask" || phase === "action");
  const blitzLeft = blitzActive ? remainingMs(clock - askedAtRef.current, handLimit) : handLimit;
  const blitzDanger = blitzActive && inDanger(blitzLeft);
  const sprintLeft =
    pace === "sprint" && !summary
      ? remainingMs(clock - sprintStartRef.current, SPRINT_MS)
      : SPRINT_MS;
  const ring = 2 * Math.PI * 15;
  const ringOffset = ring * (1 - blitzLeft / handLimit);

  const standing = rankAt(records.bestScore);
  const nextRank = standing.nextScore;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-subtle">
            Навигация по матрице
          </p>
          <h2 className="text-lg font-medium">Найди руку на карте 13×13</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Подписи рук скрыты. Ориентир — цвет зоны и граница восьмёрок. Верная рука сама открывает
            следующую, ошибка остаётся на экране.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs text-muted">
            Лучший стрик <b className="text-fg">{stats.best}</b>
          </span>
          <button
            type="button"
            data-testid="matrix-sound"
            aria-pressed={sound}
            onClick={() => {
              setSound((on) => {
                let next = !on;
                try {
                  next = applySoundToggle(on, localStorage);
                } catch {
                  next = !on;
                }
                soundRef.current = next;
                if (next) ensureAudio();
                return next;
              });
            }}
            className={cn(
              "h-11 rounded-lg border px-3 text-sm",
              sound ? "border-fg bg-fg text-bg" : "border-border bg-surface-2 text-muted",
            )}
          >
            {sound ? "Звук включён" : "Звук выключен"}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ["free", "Свободный"],
            ["range", "С рейнджами"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              if (id === mode && !summaryRef.current && !campScreenRef.current) return;
              leaveCampaign();
              summaryRef.current = null;
              setSummary(null);
              setMode(id);
              modeRef.current = id;
              deal(id);
            }}
            className={cn(
              "h-11 rounded-full border px-3 text-sm",
              mode === id ? "border-fg bg-fg text-bg" : "border-border bg-surface-2 text-muted",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-muted">Темп</span>
        {PACES.map((item) => (
          <button
            key={item.id}
            type="button"
            data-testid={`matrix-pace-${item.id}`}
            aria-pressed={pace === item.id && !training && !campScreen}
            onClick={() => choosePace(item.id)}
            className={cn(
              "h-11 rounded-full border px-3 text-sm",
              pace === item.id && !training && !campScreen
                ? "border-fg bg-fg text-bg"
                : "border-border bg-surface-2 text-muted",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        data-testid="matrix-campaign"
        aria-pressed={campScreen != null}
        onClick={openCampaign}
        className={cn(
          "h-12 w-full rounded-xl text-base font-bold sm:w-auto sm:px-6",
          campScreen ? "bg-fg text-bg" : "bg-[#f0c14a] text-[#1c1408]",
        )}
      >
        Играть в прохождение
      </button>
      {training ? (
        <p className="text-sm text-muted">
          Тренируем ошибки: эти руки выпадают чаще, пока дважды подряд не закроешь их верно.
        </p>
      ) : null}

      {campScreen === "pick" ||
      campScreen === "champion" ||
      campScreen === "difficulty" ? null : campScreen === "play" ? (
        <p className="text-sm text-muted">Набор рук на этом уровне зафиксирован.</p>
      ) : mode === "free" ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted">Набор рук</span>
          <div className="flex flex-wrap gap-1 rounded-lg bg-surface-2 p-1">
            {FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setFilter(item.id);
                  filterRef.current = item.id;
                  deal("free", item.id);
                }}
                className={cn(
                  "h-9 rounded-md px-3 text-xs",
                  filter === item.id ? "bg-fg text-bg" : "text-muted",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-3 rounded-2xl border border-border bg-surface p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs text-muted">Стек</span>
            {DEPTHS.map((bb) => (
              <button
                key={bb}
                type="button"
                onClick={() => setDepth(bb)}
                className={cn(
                  "h-9 rounded-full border px-3 font-mono text-xs",
                  depth === bb
                    ? "border-fg bg-fg text-bg"
                    : "border-border bg-surface-2 text-muted",
                )}
              >
                {bb}bb
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {GROUPS.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setGroup(item)}
                className={cn(
                  "h-11 rounded-full border px-3 text-sm",
                  group === item
                    ? "border-fg bg-fg text-bg"
                    : "border-border bg-surface-2 text-muted",
                )}
              >
                {item}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {spotsIn(group).map((item) => {
              const on = spots.some((pick) => pick.id === item.id && pick.bb === depth);
              return (
                <label
                  key={item.id}
                  className={cn(
                    "flex h-11 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm",
                    on ? "border-fg bg-fg text-bg" : "border-border bg-surface-2 text-muted",
                  )}
                >
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => toggleSpot(item.id)}
                    className="accent-current"
                  />
                  {item.title} · {depth}bb
                </label>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="matrix-range-toggle"
              aria-pressed={showRange && spots.length > 0}
              disabled={!spots.length}
              onClick={() => setShowRange((on) => !on)}
              className={cn(
                "h-11 rounded-full border px-3 text-sm",
                !spots.length && "cursor-default opacity-50",
                showRange && spots.length
                  ? "border-fg bg-fg text-bg"
                  : "border-border bg-surface-2 text-muted",
              )}
            >
              {showRange && spots.length ? "Скрыть рейндж" : "Показать рейндж"}
            </button>
          </div>
          {spots.length > 0 ? (
            <p className="text-sm text-muted">
              В колоде: {spots.length}
              <button
                type="button"
                onClick={() => {
                  spotsRef.current = [];
                  setSpots([]);
                  writeSpots([]);
                  if (modeRef.current === "range") deal("range", filterRef.current, []);
                }}
                className="ml-2 text-fg underline"
              >
                сбросить
              </button>
            </p>
          ) : (
            <p className="text-sm text-muted">
              Отметь один или несколько спотов. Например, BTN open · 15bb.
            </p>
          )}
        </div>
      )}

      {campScreen === "champion" && finale ? (
        <section
          data-testid="matrix-champion"
          className="rounded-2xl border border-[#ffe08a] bg-[#3a2e08] px-4 py-8 text-center text-[#1c1408]"
        >
          <p className="text-5xl" aria-hidden="true">
            🏆
          </p>
          <h2 className="mt-2 text-3xl font-bold sm:text-4xl">Игра пройдена!</h2>
          <p className="mt-2 text-lg font-medium">Звание: {finale.title}</p>
          <p className="mt-3 font-mono text-4xl font-bold">{finale.stars} ★</p>
          <p className="mt-1 text-base">Очки {finale.score}</p>
          <button
            type="button"
            onClick={() => {
              campScreenRef.current = "pick";
              setCampScreen("pick");
            }}
            className="mt-5 h-11 w-full rounded-lg bg-[#1c1408] text-sm font-medium text-[#fff6c8] sm:w-auto sm:px-8"
          >
            К уровням
          </button>
        </section>
      ) : null}
      {campScreen === "difficulty" ? (
        <section data-testid="matrix-difficulties" className="space-y-3">
          <div>
            <h2 className="text-lg font-medium">Прохождение</h2>
            <p className="mt-1 text-sm text-muted">
              У каждой сложности свой прогресс, свои звёзды и своя отметка «пройдено».
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {(["normal", "hard", "insane", "nightmare"] as const).map((id) => {
              const track = book.tracks[id];
              return (
                <button
                  key={id}
                  type="button"
                  data-testid={`matrix-diff-${id}`}
                  onClick={() => {
                    difficultyRef.current = id;
                    setDifficulty(id);
                    const next = { ...campaignRef.current, current: id };
                    writeBook(next);
                    campScreenRef.current = "pick";
                    setCampScreen("pick");
                  }}
                  className="w-full rounded-2xl border border-border bg-surface p-4 text-left"
                >
                  <span className="flex flex-wrap items-baseline justify-between gap-2">
                    <b className="text-base font-medium">{difficultyTitle(id)}</b>
                    <span className="font-mono text-sm text-[#e0a106]">
                      {track.cleared ? "Пройдено" : `${totalStars(track)} ★`}
                    </span>
                  </span>
                  <span className="mt-1 block text-sm text-muted">{difficultyBlurb(id)}</span>
                  {id === "insane" || id === "nightmare" ? (
                    <span className="mt-1 block text-xs text-muted">
                      Если в системе включено уменьшение движения, доска не двигается. Остальные
                      помехи остаются.
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}
      {campScreen === "pick" ? (
        <section data-testid="matrix-levels" className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-lg font-medium">Прохождение · {difficultyTitle(difficulty)}</h2>
              <p className="mt-1 text-sm text-muted">
                {difficultyBlurb(difficulty)}
                {book.tracks[difficulty].cleared ? " Эта сложность уже пройдена." : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                campScreenRef.current = "difficulty";
                setCampScreen("difficulty");
              }}
              className="h-11 rounded-lg border border-border px-3 text-sm"
            >
              Сложности
            </button>
          </div>
          <div className="grid gap-2">
            {CAMPAIGN.map((base) => {
              const level = tuneLevel(base, difficulty);
              const track = book.tracks[difficulty];
              const open = canStart(track, level.id);
              const got = track.stars[level.id] ?? 0;
              return (
                <button
                  key={level.id}
                  type="button"
                  data-testid={`matrix-level-${level.id}`}
                  disabled={!open}
                  onClick={() => beginLevel(level.id, true)}
                  className={cn(
                    "w-full rounded-2xl border p-3 text-left",
                    open
                      ? "border-border bg-surface"
                      : "cursor-default border-border bg-surface-2 opacity-60",
                  )}
                >
                  <span className="flex flex-wrap items-baseline justify-between gap-2">
                    <b className="font-medium">
                      {level.id}. {level.title}
                    </b>
                    <span className="font-mono text-sm text-[#e0a106]">
                      {open ? "★★★".slice(0, got) + "☆☆☆".slice(got) : "Закрыт"}
                    </span>
                  </span>
                  <span className="mt-1 block text-sm text-muted">{passText(level)}</span>
                  <span className="mt-1 block text-sm text-muted">{failText(level)}</span>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}
      {campScreen === "fail" && fail ? (
        <section
          data-testid="matrix-fail"
          className="rounded-2xl border border-[#ffd0b0] bg-[#e07a3d] p-4 text-[#1c1408]"
        >
          <h2 className="text-2xl font-bold">Уровень не пройден</h2>
          <p className="mt-2 text-base font-medium">
            {fail.reason === "lives"
              ? "Жизни кончились."
              : fail.reason === "time"
                ? "Время уровня вышло."
                : "Точность ниже порога."}
          </p>
          {fail.gap ? (
            <p className="mt-1 text-base font-medium" data-testid="matrix-fail-gap">
              {fail.gap}
            </p>
          ) : null}
          <p className="mt-2 text-lg font-medium">💪 {fail.phrase}</p>
          <button
            type="button"
            data-testid="matrix-level-again"
            onClick={() => beginLevel(fail.levelId, false)}
            className="mt-4 h-11 w-full rounded-lg bg-[#1c1408] text-sm font-medium text-[#fff6c8]"
          >
            Ещё раз
          </button>
          <button
            type="button"
            disabled={!topMisses(bookRef.current, 1).length}
            onClick={startTraining}
            className="mt-2 h-11 w-full rounded-lg border border-[#1c1408] text-sm font-medium disabled:opacity-50"
          >
            Тренировать ошибки
          </button>
        </section>
      ) : null}
      {campScreen === "pick" || campScreen === "champion" || campScreen === "difficulty" ? null : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          {activeLevel && campScreen === "play" ? (
            <RunProgress
              need={activeLevel.need}
              correct={stats.correct}
              lives={lives}
              maxLives={activeLevel.lives}
            />
          ) : null}
          <section className="order-2 rounded-2xl border border-border bg-surface p-3 sm:p-4 lg:order-1">
            <div className="relative mx-auto w-full max-w-[720px]">
              <div
                className={cn(
                  "relative grid aspect-square w-full grid-cols-13 overflow-hidden rounded-md border border-[#34445d]",
                  fx === "bad" && !reduceMotion && "matrix-shake",
                  party && !reduceMotion && "matrix-party-shake",
                  boardMoves && "matrix-nightmare-board",
                )}
                style={{ gridTemplateRows: "repeat(13, minmax(0, 1fr))" }}
                role="grid"
                aria-label="Матрица стартовых рук"
                data-testid="matrix-grid"
              >
                {MATRIX.map((hand) => {
                  const dim = mode === "free" && filter !== "all" && hand.type !== filter;
                  const marked = phase === "action" && picked?.label === hand.label;
                  const hit =
                    phase === "done" &&
                    result?.cellOk &&
                    question?.hand.label === hand.label &&
                    !reduceMotion;
                  const tone = zoneTone(hand);
                  const slices = shownRange ? segs(mixOf(shownRange, hand.label)) : null;
                  return (
                    <button
                      key={hand.label}
                      type="button"
                      role="gridcell"
                      data-hand={hand.label}
                      aria-disabled={dim}
                      tabIndex={dim ? -1 : 0}
                      aria-label={phase === "done" ? hand.label : ZONE_NAME[zoneOf(hand)]}
                      onClick={() => chooseCell(hand)}
                      className={cn(
                        "relative h-full w-full min-h-0 min-w-0 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.55)]",
                        playHazards.includes("hide-zones") ? "bg-[#2c3344]" : TONE[tone],
                        dim
                          ? "pointer-events-none cursor-default opacity-20"
                          : phase === "ask" && "hover:brightness-110",
                        phase !== "ask" && "cursor-default",
                        marked && "z-[3] shadow-[inset_0_0_0_2px_#f7f4ee]",
                        hit && "matrix-cell-pulse",
                      )}
                    >
                      {slices ? (
                        <>
                          <span
                            className="pointer-events-none absolute inset-0 flex"
                            aria-hidden="true"
                          >
                            {slices.map((slice) => (
                              <i
                                key={slice.a}
                                className="block h-full min-w-0"
                                style={{
                                  width: `${slice.p}%`,
                                  background: RANGE_PASTEL[rangePaint(slice.a, shownCall)],
                                }}
                              />
                            ))}
                          </span>
                          <span
                            className="pointer-events-none absolute inset-0"
                            aria-hidden="true"
                            style={{
                              boxShadow: marked
                                ? `inset 0 0 0 2px #f7f4ee, inset 0 0 0 5px ${ZONE_HEX[tone]}`
                                : `inset 0 0 0 1px rgba(255,255,255,0.72), inset 0 0 0 4px ${ZONE_HEX[tone]}`,
                            }}
                          />
                        </>
                      ) : null}
                    </button>
                  );
                })}
                {/* 45° band is the main diagonal: top-left AA → bottom-right 22. 135° would be the anti-diagonal. */}
                <div
                  className="pointer-events-none absolute inset-0 z-[1]"
                  style={{
                    background:
                      "linear-gradient(45deg, transparent 49.65%, rgba(28,40,58,0.34) 49.8%, rgba(28,40,58,0.34) 50.2%, transparent 50.35%)",
                  }}
                />
                {phase === "done" && result ? (
                  <LaserOverlay
                    plan={result.plan}
                    picked={picked}
                    cellOk={result.cellOk}
                    shot={shot}
                  />
                ) : null}
                {fx === "bad" && !reduceMotion ? (
                  <div className="matrix-flash pointer-events-none absolute inset-0 z-[4] bg-[#d63636]" />
                ) : null}
                {party && !reduceMotion ? (
                  <div className="matrix-gold-flash pointer-events-none absolute inset-0 z-[4] bg-[#ffe08a]" />
                ) : null}
                {burst && !reduceMotion ? <Burst token={burstToken} kind={burst} /> : null}
                {dimBoard ? (
                  <div className="pointer-events-none absolute inset-y-0 left-0 z-[4] w-[46%] bg-[#07080c]/70" />
                ) : null}
                {falseFlash ? (
                  <div className="pointer-events-none absolute inset-0 z-[4] bg-[#ffe08a]/45" />
                ) : null}
              </div>
              <div className="mt-1 flex justify-between px-1 font-mono text-[10px] uppercase tracking-wider text-subtle">
                <span>Старше</span>
                <span>Младше</span>
              </div>
              {shownRange && spot && parsed ? (
                <div className="mt-2 flex flex-wrap gap-1.5" data-testid="matrix-range-legend">
                  {(["allin", "raise", "call", "fold"] as const)
                    .filter((action) => action === "fold" || spot.actions.includes(action))
                    .map((action) => {
                      const paint = rangePaint(action, shownCall);
                      return (
                        <span
                          key={action}
                          className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2 py-1 text-xs text-muted"
                        >
                          <i
                            className="block size-3 rounded-sm"
                            style={{ background: RANGE_PASTEL[paint] }}
                          />
                          {RANGE_CAPTION[paint]}
                        </span>
                      );
                    })}
                </div>
              ) : null}
            </div>
            <p className="mt-3 text-xs text-muted">
              {mode === "range"
                ? shownRange && spot && parsed
                  ? `На матрице ${spot.title} · ${parsed.bb}bb, спот этого вопроса. Рамка клетки — зона, заливка — действие.`
                  : "Сначала клетка, затем действие. Лучи к верной клетке появляются после обоих шагов."
                : hintLie
                  ? "Подсказка врёт: диагональ — не пары, зоны перепутаны. Не верь секунду."
                  : "Над диагональю — одномастные, под ней — разномастные. Пары стоят на диагонали."}
            </p>
            <div
              data-testid="matrix-cheer"
              role="status"
              className={cn(
                "pointer-events-none mt-3 flex h-[120px] items-center justify-center overflow-hidden rounded-2xl border px-4 text-center",
                toast?.kind === "support"
                  ? "border-[#ffd0b0] bg-[#e07a3d] text-[#1c1408]"
                  : toast?.kind === "regular"
                    ? "border-[#d8ffe8] bg-[#1f8a4d] text-white"
                    : toast
                      ? "border-[#fff6c8] bg-[#f0c14a] text-[#1c1408]"
                      : "border-border bg-surface-2 text-muted",
              )}
            >
              {toast ? (
                <p
                  key={toast.id}
                  className={cn(
                    "text-[22px] leading-tight font-bold lg:text-[32px]",
                    !reduceMotion && "matrix-cheer-pop",
                  )}
                >
                  <span aria-hidden="true">
                    {toast.kind === "support"
                      ? "💪 "
                      : toast.kind === "regular"
                        ? "✨ "
                        : toast.kind === "streak"
                          ? "🔥 "
                          : "🏆 "}
                  </span>
                  {toast.text}
                </p>
              ) : (
                <p className="text-sm text-muted">Здесь появится поздравление или поддержка.</p>
              )}
            </div>
          </section>

          <aside className="order-1 space-y-3 lg:order-2">
            {activeLevel && campScreen === "play" ? (
              <section
                data-testid="matrix-campaign-hud"
                className="rounded-2xl border border-border bg-surface p-3"
              >
                <p className="text-sm font-medium">
                  {difficultyTitle(difficulty)} · Уровень {activeLevel.id}. {activeLevel.title}
                </p>
                <p className="mt-1 font-mono text-lg">
                  Верно {stats.correct} из {activeLevel.need}
                </p>
                <p className="text-sm text-muted">
                  Жизни {lives} из {activeLevel.lives} · уровень{" "}
                  {formatClock(remainingMs(levelElapsed, activeLevel.levelMs))}
                </p>
                {playHazards.length > 0 ? (
                  <p className="mt-1 text-xs text-muted">
                    {boardMoves
                      ? "Доска мешает: плывёт, качается, иногда зеркало."
                      : "Движение доски выключено. Остальные помехи на месте."}
                  </p>
                ) : null}
                <p className="mt-1 text-xs text-muted">{passText(activeLevel)}</p>
              </section>
            ) : null}
            {summary ? (
              <section
                className="rounded-2xl border border-border bg-surface p-4"
                data-testid="matrix-results"
              >
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-subtle">
                  Сессия
                </p>
                <h3 className="mt-1 text-xl font-medium">{summary.title}</h3>
                <p className="mt-3 text-center font-mono text-5xl text-fg">{summary.score}</p>
                <p className="text-center text-sm text-muted">
                  Звание: {rankAt(Math.max(records.bestScore, summary.score)).name}
                </p>
                {summary.fresh.score || summary.fresh.streak || summary.fresh.sprint ? (
                  <p className="mt-2 text-center text-lg font-medium text-ok">Новый рекорд!</p>
                ) : null}
                <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                  <div className="rounded-lg bg-surface-2 px-3 py-2">
                    <dt className="text-xs text-muted">Точность</dt>
                    <dd className="font-mono text-lg">
                      {summary.accuracy == null ? "—" : `${summary.accuracy}%`}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-surface-2 px-3 py-2">
                    <dt className="text-xs text-muted">Среднее время</dt>
                    <dd className="font-mono text-lg">
                      {summary.average == null ? "—" : formatSeconds(summary.average)}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-surface-2 px-3 py-2">
                    <dt className="text-xs text-muted">Лучшая серия</dt>
                    <dd className="font-mono text-lg">{summary.bestStreak}</dd>
                  </div>
                  <div className="rounded-lg bg-surface-2 px-3 py-2">
                    <dt className="text-xs text-muted">Очки</dt>
                    <dd className="font-mono text-lg">{summary.score}</dd>
                  </div>
                </dl>
                {summary.sprintCorrect != null ? (
                  <p className="mt-3 text-sm">
                    Верных за минуту: <b className="font-mono">{summary.sprintCorrect}</b>
                  </p>
                ) : null}
                <div className="mt-3">
                  <p className="text-xs text-muted">Где чаще ошибался</p>
                  {summary.top.length ? (
                    <ol className="mt-1 space-y-1 font-mono text-sm">
                      {summary.top.map((item, index) => (
                        <li key={item.hand}>
                          {index + 1}. {item.hand} · {item.misses}
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="mt-1 text-sm">Ошибок не было.</p>
                  )}
                </div>
                <div className={cn("mt-3 rounded-lg px-3 py-2 text-sm", statusTone)}>{status}</div>
                <button
                  type="button"
                  data-testid="matrix-again"
                  onClick={again}
                  className="mt-3 h-11 w-full rounded-lg bg-fg text-sm font-medium text-bg"
                >
                  Ещё раз
                </button>
                <button
                  type="button"
                  data-testid="matrix-train"
                  disabled={!summary.top.length}
                  onClick={startTraining}
                  className="mt-2 h-11 w-full rounded-lg border border-border bg-surface-2 text-sm font-medium disabled:cursor-default disabled:text-muted"
                >
                  Тренировать ошибки
                </button>
              </section>
            ) : null}
            <section
              className={cn("rounded-2xl border border-border bg-surface p-4", summary && "hidden")}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-subtle">
                  Найди на карте
                </p>
                {pace === "blitz" || campScreen === "play" ? (
                  <p
                    className="flex gap-1 text-lg leading-none"
                    data-testid="matrix-lives"
                    aria-label={`Жизни: ${lives} из ${activeLevel?.lives ?? BLITZ_LIVES}`}
                  >
                    {Array.from({ length: activeLevel?.lives ?? BLITZ_LIVES }, (_, index) => (
                      <span key={index} className={index < lives ? "text-bad" : "text-subtle"}>
                        ♥
                      </span>
                    ))}
                  </p>
                ) : null}
              </div>
              {question && spot ? (
                <p className="mt-1 text-sm font-medium">
                  {spot.title} · {parsed?.bb}bb
                </p>
              ) : (
                <h3 className="mt-1 text-base font-medium">Где эта рука?</h3>
              )}
              {question ? (
                <>
                  <p className="text-xs text-muted">
                    {spot ? spot.line : KIND[question.hand.type]}
                  </p>
                  <div
                    className="mt-3 flex items-center justify-center gap-2"
                    aria-label={question.hand.label}
                    data-testid="matrix-hand"
                  >
                    <PipCard card={question.cards[0]} tilt={-5} hero />
                    <PipCard card={question.cards[1]} tilt={5} hero />
                  </div>
                  {blitzActive ? (
                    <div className="mx-auto mt-3 flex max-w-[240px] items-center gap-2">
                      <svg viewBox="0 0 36 36" className="size-10 shrink-0" aria-hidden="true">
                        <circle
                          cx="18"
                          cy="18"
                          r="15"
                          className="fill-none stroke-border"
                          strokeWidth="3"
                        />
                        <circle
                          cx="18"
                          cy="18"
                          r="15"
                          className={cn("fill-none", blitzDanger ? "stroke-bad" : "stroke-ok")}
                          strokeWidth="3"
                          strokeLinecap="round"
                          strokeDasharray={ring}
                          strokeDashoffset={ringOffset}
                          transform="rotate(-90 18 18)"
                        />
                      </svg>
                      <div className="min-w-0 flex-1">
                        <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                          <div
                            className={cn("h-full", blitzDanger ? "bg-bad" : "bg-ok")}
                            style={{
                              width: `${Math.max(0, Math.min(100, (blitzLeft / handLimit) * 100))}%`,
                            }}
                          />
                        </div>
                        <p
                          className={cn(
                            "mt-1 text-center font-mono text-xs",
                            blitzDanger ? "text-bad" : "text-muted",
                          )}
                        >
                          {formatSeconds(blitzLeft)}
                        </p>
                      </div>
                    </div>
                  ) : null}
                  <p className="text-center text-xs text-muted">{KIND[question.hand.type]}</p>
                </>
              ) : (
                <p className="mt-3 text-sm text-muted">
                  {mode === "range"
                    ? "Рука появится, когда будет выбран хотя бы один спот."
                    : "Сдаём руку…"}
                </p>
              )}
              <div
                className={cn("mt-3 rounded-lg px-3 py-2 text-sm", statusTone)}
                aria-live="polite"
              >
                {status}
              </div>
              {phase === "action" && spot && labels ? (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {spot.actions.map((action) => (
                    <button
                      key={action}
                      type="button"
                      onClick={() => chooseAction(action)}
                      className={cn("h-11 rounded-lg text-sm font-medium", ACT[action])}
                    >
                      {labels[action]}
                    </button>
                  ))}
                </div>
              ) : null}
              {phase === "done" && mix && labels ? (
                <div className="mt-3 space-y-2">
                  {segs(mix).map((slice) => (
                    <div key={slice.a}>
                      <div className="flex justify-between font-mono text-xs">
                        <span>{labels[slice.a]}</span>
                        <span>{slice.p}%</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2">
                        <i
                          className={cn("block h-full", BAR[slice.a])}
                          style={{ width: `${slice.p}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
              <button
                type="button"
                data-testid="matrix-next"
                disabled={phase !== "done" || campScreen === "fail"}
                onClick={() => {
                  if (campScreenRef.current === "fail") return;
                  deal();
                }}
                className="mt-3 h-11 w-full rounded-lg bg-fg text-sm font-medium text-bg disabled:cursor-default disabled:bg-surface-2 disabled:text-muted"
              >
                Следующая рука
              </button>
              <p className="mt-2 text-center text-[11px] text-subtle">
                Верный ответ сам сдаёт следующую руку. Enter — сразу.
              </p>
            </section>

            {pace === "sprint" && !summary ? (
              <section
                className="rounded-2xl border border-border bg-surface px-4 py-3"
                data-testid="matrix-sprint"
              >
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                  <div
                    className="h-full bg-ok"
                    style={{
                      width: `${Math.max(0, Math.min(100, (sprintLeft / SPRINT_MS) * 100))}%`,
                    }}
                  />
                </div>
                <p className="mt-2 text-center font-mono text-xs text-muted">
                  Осталось {Math.ceil(sprintLeft / 1000)} с · верных {sprintHits}
                </p>
              </section>
            ) : null}

            <section className="rounded-2xl border border-border bg-surface px-4 py-3 text-center">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-subtle">
                {standing.name}
                {nextRank != null ? ` · до следующего ${nextRank - records.bestScore}` : ""}
              </p>
              <p
                key={score}
                data-testid="matrix-score"
                className={cn(
                  "font-mono text-4xl text-fg",
                  score > 0 && !reduceMotion && "matrix-score-pop",
                )}
              >
                {score}
              </p>
            </section>
            <section className="grid grid-cols-3 gap-px overflow-hidden rounded-2xl border border-border bg-border">
              {(
                [
                  ["Серия", stats.streak ? `${stats.streak}×` : "0"],
                  ["Точность", accuracy],
                  ["Решено", String(stats.solved)],
                  ["Очки", String(score)],
                  ["Комбо", `x${comboMultiplier(stats.streak)}`],
                  ["Рекорд", String(records.bestScore)],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="bg-surface px-2 py-3 text-center">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-subtle">
                    {label}
                  </p>
                  <p
                    className={cn(
                      "mt-1 font-mono text-lg text-fg",
                      label === "Комбо" && multPop > 0 && !reduceMotion && "matrix-mult-pop",
                    )}
                    key={label === "Комбо" ? multPop : label}
                  >
                    {value}
                  </p>
                </div>
              ))}
            </section>
            {recordBanner ? (
              <p className="text-center text-sm font-medium text-ok" aria-live="polite">
                Новый рекорд!
              </p>
            ) : null}
            {waiting > 0 ? (
              <p className="text-center font-mono text-xs text-muted">К повтору {waiting}</p>
            ) : null}

            <section className="rounded-2xl border border-border bg-surface p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-sm font-medium">Как ориентироваться</h3>
                <button
                  type="button"
                  onClick={() => setRules(true)}
                  className="text-xs text-fg underline"
                >
                  Как читать матрицу
                </button>
              </div>
              {(
                [
                  ["1", "bg-[#ddd5fb]", "Обе карты старше 8", "AA–99, AKs…T9o"],
                  ["2", "bg-[#c8efed]", "Одномастные", "одна карта старше 8, другая младше"],
                  ["3", "bg-[#ffd7cb]", "Разномастные", "та же граница, ниже диагонали"],
                  ["4", "bg-[#d6f0d5]", "Обе карты младше 8", "77–22, 76s…32o"],
                  ["8", "bg-[#ffe9b0]", "Граница 8", "88 и строка со столбцом восьмёрок"],
                ] as const
              ).map(([mark, color, title, note]) => (
                <div
                  key={mark}
                  className="flex items-center gap-2 border-t border-border py-2 text-sm"
                >
                  <i
                    className={cn(
                      "grid size-6 shrink-0 place-items-center rounded-full font-mono text-[11px] text-[#1c1408]",
                      color,
                    )}
                  >
                    {mark}
                  </i>
                  <span>
                    <b className="font-medium">{title}</b>
                    <span className="mt-0.5 block text-xs text-muted">{note}</span>
                  </span>
                </div>
              ))}
            </section>
          </aside>
        </div>
      )}

      {rules ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-bg/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="matrix-rules-title"
        >
          <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-surface p-5">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-subtle">
              Шпаргалка
            </p>
            <h2 id="matrix-rules-title" className="mt-1 text-xl font-medium">
              Как читать матрицу
            </h2>
            <div className="mt-3 space-y-3 text-sm leading-relaxed text-muted">
              <p>
                Диагональ — пары, от AA в левом верхнем углу до 22 в правом нижнем. Над диагональю
                одномастные руки (s), под ней разномастные (o). Ранги идут слева направо и сверху
                вниз: от туза к двойке.
              </p>
              <p>
                Зона 1 — обе карты старше восьмёрки. Зона 4 — обе младше. Зона 2 — одномастные руки
                между этими блоками, зона 3 — такие же разномастные. Граница 8 — пара 88 и вся
                полоса восьмёрок, у неё свой цвет.
              </p>
              <p>
                Для 72s лучи идут вправо от 77 и вверх от 22. Для 72o — вниз от 77 и влево от 22. У
                пары подсвечивается сама клетка и мягкий луч вдоль диагонали.
              </p>
              <p>
                В режиме с рейнджами сначала клетка, потом действие спота. «Показать рейндж» рисует
                спот текущего вопроса мягкими цветами: рамка клетки остаётся цветом зоны. Следующая
                рука показывает рейндж уже нового вопроса. Микс засчитывается так же, как в
                тренировке: доля от 20%, если это не главное действие. Точные частоты видны после
                ответа. Ошибочная рука возвращается через несколько ходов. Блиц даёт 8 секунд и три
                жизни, спринт считает верные ответы за минуту. Серия с 5, 10 и 20 рук поднимает
                множитель очков.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRules(false)}
              className="mt-4 h-11 w-full rounded-lg bg-fg text-sm font-medium text-bg"
            >
              Понятно, тренируюсь
            </button>
          </div>
        </div>
      ) : null}
      {confetti && !reduceMotion ? (
        <GithubConfetti token={confetti.token} count={confetti.count} />
      ) : null}
    </div>
  );
}
