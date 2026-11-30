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
  previewSpotKey,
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
import { cn } from "@/lib/utils";
import { useEffect, useRef, useState } from "react";

const BEST_KEY = "matrix-nav-best";
const SOUND_KEY = "matrix-nav-sound";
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

function beep(ok: boolean) {
  const Ctx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === "suspended") void audioCtx.resume();
  const ctx = audioCtx;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = ok ? "sine" : "triangle";
  osc.frequency.setValueAtTime(ok ? 590 : 180, t);
  gain.gain.setValueAtTime(0.045, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.16);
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
  const [pinnedKey, setPinnedKey] = useState<string | null>(null);
  const [stats, setStats] = useState<Stats>({ correct: 0, solved: 0, streak: 0, best: 0 });

  const modeRef = useRef(mode);
  const filterRef = useRef(filter);
  const spotsRef = useRef(spots);
  const questionRef = useRef(question);
  const queueRef = useRef(queue);
  const phaseRef = useRef(phase);
  const soundRef = useRef(sound);
  modeRef.current = mode;
  filterRef.current = filter;
  spotsRef.current = spots;
  questionRef.current = question;
  queueRef.current = queue;
  phaseRef.current = phase;
  soundRef.current = sound;

  function rememberQueue(next: RepeatItem[]) {
    queueRef.current = next;
    setQueue(next);
  }

  function deal(
    nextMode = modeRef.current,
    nextFilter = filterRef.current,
    picks = spotsRef.current,
  ) {
    const pool = (nextMode === "free" ? handsMatching(nextFilter) : MATRIX).map(
      (hand) => hand.label,
    );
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
    rememberQueue(drawn.queue);
    setQuestion(next);
    setPicked(null);
    setResult(null);
    setPhase("ask");
  }

  function finish(cell: MatrixHand, action: MixAction | null) {
    const current = questionRef.current;
    if (!current) return;
    phaseRef.current = "done";
    const cellOk = cell.label === current.hand.label;
    const parsed = parseSpotKey(current.spotKey);
    const spot = parsed ? findSpot(parsed.id) : null;
    const range = parsed && spot ? studyRange(spot.id, parsed.bb, live) : null;
    const actionGrade =
      action && range ? grade(mixOf(range, current.hand.label), action) : undefined;
    const score = scoreAnswer(cellOk, actionGrade);
    if (score.repeat)
      rememberQueue(scheduleRepeat(queueRef.current, current.hand.label, current.spotKey));
    setStats((prev) => {
      const streak = score.ok ? prev.streak + 1 : 0;
      let stored = 0;
      try {
        stored = Number(localStorage.getItem(BEST_KEY)) || 0;
      } catch {
        stored = prev.best;
      }
      const best = Math.max(prev.best, stored, streak);
      if (best > stored) {
        try {
          localStorage.setItem(BEST_KEY, String(best));
        } catch {
          // Best streak stays on screen even if it cannot be stored.
        }
      }
      return { correct: prev.correct + (score.ok ? 1 : 0), solved: prev.solved + 1, streak, best };
    });
    if (soundRef.current) beep(score.ok);
    setPicked(cell);
    setResult({ cellOk, action, grade: actionGrade ?? null, plan: laserPlan(current.hand) });
    setShot((value) => value + 1);
    setPhase("done");
  }

  function chooseCell(hand: MatrixHand) {
    if (phaseRef.current !== "ask" || !questionRef.current) return;
    if (
      modeRef.current === "free" &&
      filterRef.current !== "all" &&
      hand.type !== filterRef.current
    )
      return;
    setPicked(hand);
    if (modeRef.current === "free") {
      finish(hand, null);
      return;
    }
    phaseRef.current = "action";
    setPhase("action");
  }

  function chooseAction(action: MixAction) {
    if (phaseRef.current !== "action" || !picked) return;
    const parsed = questionRef.current ? parseSpotKey(questionRef.current.spotKey) : null;
    const spot = parsed ? findSpot(parsed.id) : null;
    if (!spot || !spot.actions.includes(action)) return;
    finish(picked, action);
  }

  useEffect(() => {
    let nextBest = 0;
    try {
      nextBest = Number(localStorage.getItem(BEST_KEY)) || 0;
      setSound(localStorage.getItem(SOUND_KEY) !== "0");
      soundRef.current = localStorage.getItem(SOUND_KEY) !== "0";
    } catch {
      nextBest = 0;
    }
    const saved = readSpots();
    setSpots(saved);
    spotsRef.current = saved;
    setStats((prev) => ({ ...prev, best: nextBest }));
    deal("free", "all", saved);
    // The first hand is dealt once, after stored settings are read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      )
        return;
      if (event.key === "Enter" && phaseRef.current === "done") {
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
  const previewKey =
    mode === "range" && showRange
      ? previewSpotKey(spots, question?.spotKey ?? null, pinnedKey)
      : null;
  const previewParsed = previewKey ? parseSpotKey(previewKey) : null;
  const previewSpot = previewParsed ? findSpot(previewParsed.id) : null;
  const previewRange =
    previewParsed && previewSpot ? studyRange(previewSpot.id, previewParsed.bb, live) : null;
  const previewCall =
    previewSpot && previewParsed ? actionLabels(previewSpot, previewParsed.bb, "AA").call : "Call";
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
    const cellText = result.cellOk
      ? `Клетка верная: ${question.hand.label}.`
      : `Клетка мимо. Верно — ${question.hand.label}.`;
    if (!mix || !labels || !result.grade || !result.action) {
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
    statusTone =
      result.cellOk && result.grade !== "wrong" ? "bg-ok/15 text-ok" : "bg-bad/15 text-bad";
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-subtle">
            Навигация по матрице
          </p>
          <h2 className="text-lg font-medium">Найди руку на карте 13×13</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Подписи рук скрыты. Ориентир — цвет зоны и граница восьмёрок. После ответа лучи
            показывают путь от опорных пар.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs text-muted">
            Лучший стрик <b className="text-fg">{stats.best}</b>
          </span>
          <button
            type="button"
            onClick={() => {
              setSound((on) => {
                const next = !on;
                soundRef.current = next;
                try {
                  localStorage.setItem(SOUND_KEY, next ? "1" : "0");
                } catch {
                  // Sound stays toggled on screen.
                }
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
              if (id === mode) return;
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

      {mode === "free" ? (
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
            {previewRange && spots.length > 1 ? (
              <div className="flex flex-wrap gap-1" role="group" aria-label="Рейндж на матрице">
                {spots.map((pick) => {
                  const key = spotKey(pick.id, pick.bb);
                  const def = findSpot(pick.id);
                  const on = key === previewKey;
                  const asked = key === question?.spotKey;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setPinnedKey(asked ? null : key)}
                      className={cn(
                        "h-9 rounded-full border px-3 text-xs",
                        on ? "border-fg bg-fg text-bg" : "border-border bg-surface-2 text-muted",
                      )}
                    >
                      {def.title} · {pick.bb}bb
                      {asked ? " · вопрос" : ""}
                    </button>
                  );
                })}
              </div>
            ) : null}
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

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="order-2 rounded-2xl border border-border bg-surface p-3 sm:p-4 lg:order-1">
          <div className="relative mx-auto w-full max-w-[720px]">
            <div
              className="relative grid aspect-square w-full grid-cols-13 overflow-hidden rounded-md border border-[#34445d]"
              style={{ gridTemplateRows: "repeat(13, minmax(0, 1fr))" }}
              role="grid"
              aria-label="Матрица стартовых рук"
              data-testid="matrix-grid"
            >
              {MATRIX.map((hand) => {
                const dim = mode === "free" && filter !== "all" && hand.type !== filter;
                const marked = phase === "action" && picked?.label === hand.label;
                const tone = zoneTone(hand);
                const slices = previewRange ? segs(mixOf(previewRange, hand.label)) : null;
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
                      TONE[tone],
                      dim
                        ? "pointer-events-none cursor-default opacity-20"
                        : phase === "ask" && "hover:brightness-110",
                      phase !== "ask" && "cursor-default",
                      marked && "z-[3] shadow-[inset_0_0_0_2px_#f7f4ee]",
                    )}
                  >
                    {slices ? (
                      <>
                        <span className="pointer-events-none absolute inset-0 flex" aria-hidden="true">
                          {slices.map((slice) => (
                            <i
                              key={slice.a}
                              className="block h-full min-w-0"
                              style={{
                                width: `${slice.p}%`,
                                background: RANGE_PASTEL[rangePaint(slice.a, previewCall)],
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
              {phase === "done" && result && picked ? (
                <LaserOverlay
                  plan={result.plan}
                  picked={picked}
                  cellOk={result.cellOk}
                  shot={shot}
                />
              ) : null}
            </div>
            <div className="mt-1 flex justify-between px-1 font-mono text-[10px] uppercase tracking-wider text-subtle">
              <span>Старше</span>
              <span>Младше</span>
            </div>
            {previewRange && previewSpot && previewParsed ? (
              <div className="mt-2 flex flex-wrap gap-1.5" data-testid="matrix-range-legend">
                {(["allin", "raise", "call", "fold"] as const)
                  .filter((action) => action === "fold" || previewSpot.actions.includes(action))
                  .map((action) => {
                    const paint = rangePaint(action, previewCall);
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
              ? previewSpot && previewParsed
                ? `На матрице ${previewSpot.title} · ${previewParsed.bb}bb${
                    question && previewKey !== question.spotKey ? ", не спот вопроса" : ""
                  }. Рамка клетки — зона, заливка — действие.`
                : "Сначала клетка, затем действие. Лучи к верной клетке появляются после обоих шагов."
              : "Над диагональю — одномастные, под ней — разномастные. Пары стоят на диагонали."}
          </p>
        </section>

        <aside className="order-1 space-y-3 lg:order-2">
          <section className="rounded-2xl border border-border bg-surface p-4">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-subtle">
              Найди на карте
            </p>
            {question && spot ? (
              <p className="mt-1 text-sm font-medium">
                {spot.title} · {parsed?.bb}bb
              </p>
            ) : (
              <h3 className="mt-1 text-base font-medium">Где эта рука?</h3>
            )}
            {question ? (
              <>
                <p className="text-xs text-muted">{spot ? spot.line : KIND[question.hand.type]}</p>
                <div
                  className="mt-3 flex items-center justify-center gap-3"
                  aria-label={question.hand.label}
                >
                  <PipCard card={question.cards[0]} tilt={-8} small />
                  <PipCard card={question.cards[1]} tilt={7} small />
                </div>
                <p className="text-center text-xs text-muted">{KIND[question.hand.type]}</p>
              </>
            ) : (
              <p className="mt-3 text-sm text-muted">
                {mode === "range"
                  ? "Рука появится, когда будет выбран хотя бы один спот."
                  : "Сдаём руку…"}
              </p>
            )}
            <div className={cn("mt-3 rounded-lg px-3 py-2 text-sm", statusTone)} aria-live="polite">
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
              disabled={phase !== "done"}
              onClick={() => deal()}
              className="mt-3 h-11 w-full rounded-lg bg-fg text-sm font-medium text-bg disabled:cursor-default disabled:bg-surface-2 disabled:text-muted"
            >
              Следующая рука
            </button>
            <p className="mt-2 text-center text-[11px] text-subtle">Enter — следующая рука</p>
          </section>

          <section className="grid grid-cols-3 gap-px overflow-hidden rounded-2xl border border-border bg-border">
            {(
              [
                ["Серия", stats.streak ? `${stats.streak}×` : "0"],
                ["Точность", accuracy],
                ["Решено", String(stats.solved)],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="bg-surface px-2 py-3 text-center">
                <p className="font-mono text-[10px] uppercase tracking-wider text-subtle">
                  {label}
                </p>
                <p className="mt-1 font-mono text-lg text-fg">{value}</p>
              </div>
            ))}
          </section>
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
                В режиме с рейнджами сначала клетка, потом действие спота. «Показать рейндж»
                рисует выбранный спот мягкими цветами: рамка клетки остаётся цветом зоны. Если
                спотов несколько, на матрице спот вопроса, а соседние кнопки переключают остальные.
                Микс засчитывается так
                же, как в тренировке: доля от 20%, если это не главное действие. Точные частоты
                видны после ответа. Ошибочная рука возвращается через несколько ходов.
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
    </div>
  );
}
