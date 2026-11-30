"use client";

import { useNavigate } from "@tanstack/react-router";
import { MiniCard, PipCard, type Face } from "@/components/spin-drill/pip-card";
import { StackRail } from "@/components/spin-drill/stack-rail";
import { ActionLine } from "@/components/spin-drill/bb-line";
import { EquityDesk, HandProvider, QuickLine, StartBank, useHand } from "@/components/spin-drill/equity-desk";
import { HandSim } from "@/components/spin-drill/hand-sim";
import { MixGrid } from "@/components/spin-drill/mix-grid";
import { MathDrill } from "@/components/spin-drill/math-drill";
import { EquityHintLine, EquitySheet } from "@/components/spin-drill/equity-sheet";
import { EquityDrill } from "@/components/spin-drill/equity-drill";
import { PotOddsDrill } from "@/components/spin-drill/pot-odds-drill";
import { PostflopLesson } from "@/components/spin-drill/postflop-lesson";
import { MatrixNav } from "@/components/spin-drill/matrix-nav";
import { RangeExperiment } from "@/components/spin-drill/range-experiment";
import { RpgWorld } from "@/components/spin-drill/rpg-world";
import { SimLab } from "@/components/spin-drill/sim-lab";
import { MttDesk } from "@/components/spin-drill/mtt-desk";
import { GroupHint, SpotExplain } from "@/components/spin-drill/spot-explain";
import { COMBOS, closeEnough } from "@/lib/spin-drill/combos";
import { ALL, gridName } from "@/lib/spin-drill/legacy-ranges";
import { continueHands, continuePct, grade, mixOf, primary, segs, type MixAction, type MixRange } from "@/lib/spin-drill/mix";
import {
  GROUPS,
  ICM,
  SEAT_NAME,
  SPOTS,
  STACK,
  findSpot,
  spotContinue,
  spotsIn,
  SPOT_CHART,
  type SpotDef,
  type SpotGroup,
} from "@/lib/spin-drill/spots";
import {
  chooseHand,
  dueInPool,
  isDue,
  leakHands,
  loadStore,
  record,
  resetSpot,
  spotStat,
  type Store,
} from "@/lib/spin-drill/stats";
import { sizeCaption, paintHex, SIZE_ORDER, type BbSize } from "@/lib/spin-drill/hu-bb-limp";
import { studyPaint, studyRange } from "@/lib/spin-drill/study-range";
import { rangeMetaText } from "@/lib/spin-drill/range-meta";
import { Consultants } from "@/components/spin-drill/consultants";
import { CraftTable } from "@/components/spin-drill/craft-view";
import { clearBlind, readBlind, retargetChips } from "@/lib/spin-drill/craft";
import { JournalPanel } from "@/components/spin-drill/journal-panel";
import { publishLive, readLive, type LiveStrategy } from "@/lib/spin-drill/live-strategy";
import { MICRO_NAME, microStrategy } from "@/lib/spin-drill/micro-plan";
import { sizedRaise } from "@/lib/spin-drill/equity-calc";
import { chartDepth, postBlinds, splitStacks, stackNote, type TableStacks } from "@/lib/spin-drill/stack-ranges";
import { cn } from "@/lib/utils";
import { hotCode } from "@/lib/spin-drill/hotkey";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export type Tab = "practice" | "strategy" | "table" | "experiment" | "sim" | "hands" | "math" | "stats" | "journal" | "craft" | "sources" | "mtt" | "rpg" | "matrix";
export type AppPane = "lesson" | "anchors" | "drill";

const KEYS: Record<string, MixAction> = {
  KeyF: "fold",
  KeyC: "call",
  KeyR: "raise",
  KeyA: "allin",
};

const SUITS = ["s", "h", "d", "c"] as const;
const ACT_CLS: Record<MixAction, string> = {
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

function pick<T>(xs: readonly T[]): T {
  return xs[Math.floor(Math.random() * xs.length)]!;
}

function dealCombo(hand: string): [Face, Face] {
  const r1 = hand[0]!;
  const r2 = hand[1]!;
  if (hand.length === 2) {
    const s1 = pick(SUITS);
    const s2 = pick(SUITS.filter((s) => s !== s1));
    return [
      { rank: r1, suit: s1 },
      { rank: r2, suit: s2 },
    ];
  }
  if (hand.endsWith("s")) {
    const s = pick(SUITS);
    return [
      { rank: r1, suit: s },
      { rank: r2, suit: s },
    ];
  }
  const s1 = pick(SUITS);
  const s2 = pick(SUITS.filter((s) => s !== s1));
  return [
    { rank: r1, suit: s1 },
    { rank: r2, suit: s2 },
  ];
}

function pickHand(range: MixRange, statId: string, store: Store, includeFolds: boolean, avoid?: string) {
  const playable = continueHands(range, ALL);
  const base = playable.length ? playable : ALL;
  const st = spotStat(store, statId);
  const reps = store.reps ?? 0;
  let pool = !includeFolds || Math.random() < 0.62 ? [...base] : [...ALL];
  if (includeFolds) {
    for (const h of ALL) {
      if (!pool.includes(h) && isDue(st, h, reps)) pool.push(h);
    }
  }
  return chooseHand(pool, st, reps, avoid);
}

function labelsAt(spot: SpotDef, bb: number, hand: string, paint: Record<string, string> | null): SpotDef["labels"] {
  return {
    ...spot.labels,
    allin: `All-in ${bb}`,
    raise: sizedRaise(spot.id, spot.labels.raise ?? "Raise", bb, hand ? paint?.[hand] : null),
    call: spot.id === "sb_fold" || spot.id === "hu_sb" ? "Limp" : spot.labels.call,
  };
}

function MixBars({ range, hand, labels }: { range: SpotDef["range"]; hand: string; labels: SpotDef["labels"] }) {
  const m = mixOf(range, hand);
  return (
    <div className="space-y-2">
      {segs(m).map((s) => (
        <div key={s.a}>
          <div className="flex justify-between font-mono text-xs">
            <span>{labels[s.a]}</span>
            <span>{s.p}%</span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2">
            <i className={cn("block h-full", BAR[s.a])} style={{ width: `${s.p}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function SpotPills({
  group,
  spot,
  onGroup,
  onSpot,
  compact = false,
  showQuick = true,
  extra,
}: {
  group: SpotGroup;
  spot: SpotDef;
  onGroup: (g: SpotGroup) => void;
  onSpot: (id: string) => void;
  compact?: boolean;
  showQuick?: boolean;
  extra?: ReactNode;
}) {
  const list = spotsIn(group);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {GROUPS.map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => onGroup(g)}
            className={cn(
              "h-11 rounded-full border px-3 text-sm",
              group === g ? "border-fg bg-fg text-bg" : "border-border bg-surface-2 text-muted",
            )}
          >
            {g}
            <span className="ml-1.5 font-mono text-xs opacity-60">{spotsIn(g).length}</span>
          </button>
        ))}
        {extra}
      </div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <GroupHint group={group} />
        </div>
        {compact && showQuick ? <QuickLine /> : null}
      </div>
      {compact ? null : (
        <>
          <div className="flex flex-wrap gap-1.5">
            {list.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onSpot(s.id)}
                className={cn(
                  "h-11 rounded-full border px-3 text-sm",
                  spot.id === s.id ? "border-fg bg-fg text-bg" : "border-border bg-surface-2 text-muted",
                )}
              >
                {s.vs}
              </button>
            ))}
          </div>
          <SpotExplain spot={spot} />
        </>
      )}
    </div>
  );
}

function StackPick({ bb, onPick, onClose }: { bb: number; onPick: (bb: number) => void; onClose: () => void }) {
  const [text, setText] = useState(String(bb));
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  function commit(raw: string) {
    const n = Number(raw.replace(",", "."));
    if (!Number.isFinite(n)) return;
    const next = Math.round(n * 2) / 2;
    if (next < 1 || next > 30) return;
    onPick(next);
  }

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 p-3 sm:items-center" onPointerDown={onClose}>
      <div className="relative w-full max-w-sm rounded-2xl border border-border bg-surface p-3" onPointerDown={(event) => event.stopPropagation()}>
        <button
          type="button"
          aria-label="Закрыть"
          onClick={onClose}
          className="absolute top-2 right-2 grid h-8 w-8 place-items-center rounded-full text-xl leading-none text-muted hover:bg-surface-2 hover:text-fg"
        >
          ×
        </button>
        <p className="pr-8 text-sm font-medium">Стек, bb</p>
        <p className="mt-1 text-xs text-muted">От 1 до 30. После выбора сразу откроются карты.</p>
        <form
          className="mt-2 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            commit(text);
          }}
        >
          <input
            ref={field}
            inputMode="decimal"
            aria-label="Свой размер стека"
            value={text}
            onChange={(event) => setText(event.target.value.replace(/[^\d.,]/g, "").slice(0, 4))}
            className="h-11 min-w-0 flex-1 rounded-md border border-border bg-surface-2 px-3 font-mono text-lg text-fg"
          />
          <button type="submit" className="h-11 rounded-md bg-fg px-4 text-sm font-semibold text-bg">
            Дальше
          </button>
        </form>
        <div className="mt-2 grid grid-cols-6 gap-1">
          {Array.from({ length: 30 }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => onPick(n)}
              className={cn(
                "h-9 rounded-md font-mono text-sm",
                n === bb ? "bg-fg font-semibold text-bg" : n === 15 ? "bg-surface-2 font-semibold text-fg ring-1 ring-fg" : "bg-surface-2 text-muted",
              )}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function ChartPop({ id, bb, onClose }: { id: string; bb: number; onClose: () => void }) {
  const spot = findSpot(id);
  const fact = SPOT_CHART[id];
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!fact) return;
    playChartPing(fact.exact);
    const timer = window.setTimeout(() => closeRef.current(), 1400);
    return () => window.clearTimeout(timer);
  }, [fact]);
  if (!fact) return null;
  return createPortal(
    <div className="pointer-events-none fixed top-16 left-1/2 z-[80] w-[min(92vw,28rem)] -translate-x-1/2">
      <div className={cn("chart-fx rounded-2xl border-2 px-4 py-3 text-center shadow-lg", fact.exact ? "border-emerald-400 bg-emerald-950/90 text-emerald-50" : "border-amber-400 bg-amber-950/90 text-amber-50")}>
        <p className="text-[11px] font-semibold tracking-[0.16em] uppercase">{fact.exact ? "Свой чарт" : "Ближайший чарт"}</p>
        <p className="mt-1 text-xl font-semibold leading-tight">{spot.vs}</p>
        <p className="mt-1 text-sm">{fact.chart}{bb === 15 ? " · 15bb" : ` · ${bb}bb`}</p>
      </div>
    </div>,
    document.body,
  );
}

let chartAudio: AudioContext | null = null;
function playChartPing(exact: boolean) {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  chartAudio = chartAudio ?? new Ctx();
  void chartAudio.resume();
  const now = chartAudio.currentTime;
  const notes = exact ? [659, 880] : [349, 294];
  notes.forEach((freq, index) => {
    const osc = chartAudio!.createOscillator();
    const gain = chartAudio!.createGain();
    osc.type = exact ? "triangle" : "sine";
    osc.frequency.value = freq;
    const start = now + index * 0.06;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.07, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
    osc.connect(gain);
    gain.connect(chartAudio!.destination);
    osc.start(start);
    osc.stop(start + 0.18);
  });
}

function SeatStacks({
  hero,
  stacks,
  pins,
  onChange,
}: {
  hero: "BTN" | "SB" | "BB";
  stacks: TableStacks;
  pins: Record<keyof TableStacks, boolean>;
  onChange: (seat: keyof TableStacks, value: number) => void;
}) {
  return (
    <div className="flex items-end gap-1">
      {(["BTN", "SB", "BB"] as const).map((seat) => {
        const mine = seat === hero;
        return (
          <label key={seat} className="block w-14 text-center">
            <span className={cn("block text-[11px] font-semibold leading-none tracking-wide", mine ? "text-ok" : "text-fg")} title={pins[seat] ? "Стек поправлен вручную" : seat}>{seat}</span>
            <span className={cn("mt-0.5 block h-3 text-[10px] font-medium leading-none", mine ? "text-ok" : "text-transparent")}>{mine ? "Вы" : "·"}</span>
            <input
              inputMode="decimal"
              defaultValue={String(stacks[seat])}
              key={`${seat}-${stacks[seat]}`}
              aria-label={`Стек ${seat}`}
              onBlur={(event) => {
                const n = Number(event.target.value.replace(",", "."));
                if (n >= 0.5 && n <= 80) onChange(seat, Math.round(n * 10) / 10);
              }}
              className={cn("mt-1 h-11 w-14 rounded-md border bg-surface px-1.5 text-center font-mono text-sm text-fg normal-case", mine ? "border-ok ring-2 ring-ok/60" : "border-border")}
            />
          </label>
        );
      })}
    </div>
  );
}

function GameControl({ onStart }: { onStart: () => void }) {
  const { resetHand } = useHand();
  const [live, setLive] = useState(false);
  useEffect(() => {
    const sync = () => setLive(Boolean(readBlind()));
    sync();
    window.addEventListener("spin-blind", sync);
    return () => window.removeEventListener("spin-blind", sync);
  }, []);
  return (
    <button
      type="button"
      onClick={() => {
        if (live) {
          window.dispatchEvent(new Event("spin-end-ask"));
          return;
        }
        resetHand();
        clearBlind();
        window.dispatchEvent(new Event("spin-new-game"));
        onStart();
      }}
      className={cn(
        "h-11 shrink-0 rounded-full px-3 text-sm font-semibold",
        live
          ? "border-2 border-orange-500 bg-orange-500/20 text-orange-300"
          : "border border-fg text-fg",
      )}
    >
      {live ? "Спин окончен" : "Новая игра"}
    </button>
  );
}

function NewHand({ onAdvance }: { onAdvance: () => void }) {
  const { resetHand, archiveHand } = useHand();
  return (
    <button
      type="button"
      aria-label="Новая раздача"
      title="Новая раздача и следующая позиция"
      onClick={() => {
        archiveHand();
        resetHand();
        onAdvance();
      }}
      className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-border text-fg"
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M21 12a9 9 0 1 1-2.2-5.8" strokeLinecap="round" />
        <path d="M21 3v6h-6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

function StackType({ bb, onChange }: { bb: number; onChange: (bb: number) => void }) {
  const [text, setText] = useState(String(bb));
  const wait = useRef<number | null>(null);

  useEffect(() => {
    setText(String(bb));
  }, [bb]);

  useEffect(() => {
    return () => {
      if (wait.current != null) window.clearTimeout(wait.current);
    };
  }, []);

  function apply(raw: string) {
    const n = Number(raw);
    if (n >= 1 && n <= 30) onChange(n);
  }

  function type(raw: string) {
    const next = raw.replace(/\D/g, "").slice(0, 2);
    setText(next);
    if (wait.current != null) window.clearTimeout(wait.current);
    if (!next) return;
    const n = Number(next);
    const done = next.length === 2 || (next.length === 1 && n >= 4);
    if (n >= 1 && n <= 30 && done) apply(next);
    else if (n >= 1 && n <= 3) wait.current = window.setTimeout(() => apply(next), 450);
  }

  return (
    <label className="flex h-11 items-center gap-1.5 rounded-full border border-border bg-surface-2 px-3">
      <span className="text-xs text-muted">Стек</span>
      <input
        inputMode="numeric"
        aria-label="Размер стека"
        value={text}
        onChange={(event) => type(event.target.value)}
        onBlur={() => setText(String(bb))}
        onKeyDown={(event) => {
          if (event.key === "Enter") apply(text);
        }}
        className="w-8 bg-transparent text-center font-mono text-base font-semibold text-fg outline-none"
      />
      <span className="font-mono text-xs text-muted">bb</span>
    </label>
  );
}

function Legend({ spot, paint, bb }: { spot: SpotDef; paint?: Record<string, string> | null; bb?: number }) {
  // When the chart uses size paint, show one legend with the actual cell colors.
  if (paint && bb != null) {
    const used = new Set(Object.values(paint));
    const sizes = SIZE_ORDER.filter((s) => used.has(s));
    if (sizes.length) {
      return (
        <div className="flex flex-wrap gap-3 text-xs text-muted">
          {sizes.map((size) => {
            const hex = paintHex(size);
            return (
              <span key={size} className="inline-flex items-center gap-1.5">
                <i
                  className="size-2.5 rounded-sm"
                  style={hex ? { background: hex } : undefined}
                />
                {sizeCaption(size, bb)}
              </span>
            );
          })}
        </div>
      );
    }
  }
  // Standard action legend
  return (
    <div className="flex flex-wrap gap-3 text-xs text-muted">
      {spot.actions.map((a) => (
        <span key={a} className="inline-flex items-center gap-1.5">
          <i className={cn("size-2.5 rounded-sm", BAR[a])} />
          {spot.labels[a]}
        </span>
      ))}
    </div>
  );
}

function PreflopNote({
  mine,
  selected,
  range,
  labels,
}: {
  mine: MixAction | "";
  selected: string;
  range: MixRange;
  labels: SpotDef["labels"];
}) {
  const { shown } = useHand();
  const chart = selected ? primary(mixOf(range, selected)) : null;
  const priced = shown?.street === "Префлоп" && shown.need != null;
  const want = shown ? verdictMix(shown.verdict) : null;
  if (!mine) return null;
  if (priced && want && want !== mine) {
    return (
      <p className="mt-2 rounded-lg border border-bad bg-bad/10 px-3 py-2 text-sm">
        Пот-оддс пересчитал решение: {shown.verdict}. Вы отметили {labels[mine]}.
        {chart && want !== chart ? ` Чарт на стандартный размер: ${labels[chart]}.` : ""}
      </p>
    );
  }
  if (chart && chart !== mine) {
    return (
      <p className="mt-2 rounded-lg border border-bad bg-bad/10 px-3 py-2 text-sm">
        Чарт {gridName(selected)}: {labels[chart]}. Вы отметили {labels[mine]}. На стандартном размере верное действие — цвет клетки.
      </p>
    );
  }
  return null;
}

function verdictMix(verdict: string): MixAction | null {
  const name = verdict.toLowerCase();
  if (name === "fold" || name === "фолд") return "fold";
  if (name === "call" || name === "колл" || name === "check" || name === "чек" || name.startsWith("check")) return "call";
  if (name.startsWith("raise") || name === "рейз" || name === "ставка") return "raise";
  if (name.startsWith("all-in") || name === "пуш") return "allin";
  return null;
}

function Meta({ spot, bb, range, labels }: { spot: SpotDef; bb: number; range: MixRange; labels: SpotDef["labels"] }) {
  const cont = continuePct(range, ALL);
  return (
    <div className="space-y-3 text-sm">
      <div className="rounded-lg border-2 border-ok bg-surface-2 p-3">
        <div className="flex justify-between">
          <strong>Вы: {SEAT_NAME[spot.hero]}</strong>
          <span className="font-mono">{bb}bb</span>
        </div>
        <p className="mt-1 font-mono text-xs text-subtle">{spot.line}</p>
        <ul className="mt-2 space-y-1 text-sm">
          {spot.actions.map((a) => (
            <li key={a} className="flex items-center gap-2">
              <i className={cn("size-2.5 rounded-sm", BAR[a])} />
              {labels[a]}
            </li>
          ))}
        </ul>
      </div>
      <dl className="grid grid-cols-2 gap-2 font-mono text-xs">
        <div className="rounded-md bg-surface-2 px-2 py-1.5">
          <dt className="text-subtle">Stacks</dt>
          <dd>{bb}bb</dd>
        </div>
        <div className="rounded-md bg-surface-2 px-2 py-1.5">
          <dt className="text-subtle">ICM</dt>
          <dd>{ICM}</dd>
        </div>
        <div className="col-span-2 rounded-md bg-surface-2 px-2 py-1.5">
          <dt className="text-subtle">Continue</dt>
          <dd>{cont.toFixed(1)}% combos</dd>
        </div>
      </dl>
    </div>
  );
}

export function SpinApp({ tab, pane, mode }: { tab: Tab; pane: AppPane; mode: "spin" | "mtt" }) {
  const navigate = useNavigate();
  function setTab(next: Tab) {
    localStorage.setItem("spin-open-tab", next);
    void navigate({ to: "/", search: { tab: next, pane, mode }, replace: true });
  }
  function setMathPane(next: AppPane) {
    localStorage.setItem("spin-open-pane", next);
    void navigate({ to: "/", search: { tab, pane: next, mode }, replace: true });
  }
  function pickMode(next: "spin" | "mtt") {
    localStorage.setItem("spin-table-mode", next);
    void navigate({ to: "/", search: { tab, pane, mode: next }, replace: true });
  }
  const [spotId, setSpotId] = useState("btn");
  const [mine, setMine] = useState<MixAction | "">("");
  const [group, setGroup] = useState<SpotGroup>("BTN");
  const [store, setStore] = useState<Store>({ spots: {}, reps: 0 });
  const [selected, setSelected] = useState("AA");
  const [includeFolds, setIncludeFolds] = useState(true);
  const [hideRange, setHideRange] = useState(false);
  const [session, setSession] = useState({ total: 0, correct: 0, streak: 0 });
  const [current, setCurrent] = useState<string | null>(null);
  const [cards, setCards] = useState<[Face, Face] | null>(null);
  const [locked, setLocked] = useState(false);
  const [lastGrade, setLastGrade] = useState<"correct" | "mix" | "wrong" | null>(null);
  const [quiz, setQuiz] = useState<{ checked: boolean; ok: number; guesses: Record<number, string> } | null>(null);
  const [review, setReview] = useState(false);
  const [practiceMode, setPracticeMode] = useState<"ranges" | "math">("ranges");
  const [mathDrill, setMathDrill] = useState<"odds" | "equity">("odds");
  const [bb, setBb] = useState(15);
  const bbKey = useRef(15);
  bbKey.current = bb;
  const depthRef = useRef(15);
  const blindRef = useRef(20);
  const [stacks, setStacks] = useState<TableStacks>({ BTN: 15, SB: 14.5, BB: 14 });
  const pins = useRef<Record<keyof TableStacks, boolean>>({ BTN: false, SB: false, BB: false });
  const [pinView, setPinView] = useState<Record<keyof TableStacks, boolean>>({ BTN: false, SB: false, BB: false });
  const [live, setLive] = useState<LiveStrategy | null>(null);
  const [cardAsk, setCardAsk] = useState(0);
  const [stackOpen, setStackOpen] = useState(false);
  const [chartPop, setChartPop] = useState<string | null>(null);
  const advanceRef = useRef<number | null>(null);

  const spot = useMemo(() => findSpot(spotId), [spotId]);
  const seatKey = useRef({ group, id: spot.id, hero: spot.hero });
  seatKey.current = { group, id: spot.id, hero: spot.hero };
  const returnSeat = useRef<SpotGroup>("BTN");
  const depth = useMemo(() => chartDepth(spot.id, spot.hero, stacks), [spot.id, spot.hero, stacks]);
  const chartBb = live?.adaptStack === false ? 15 : depth.bb;
  const range = useMemo(() => studyRange(spot.id, chartBb, live), [spot.id, chartBb, live]);
  const paint = useMemo(() => studyPaint(spot.id, chartBb), [spot.id, chartBb]);
  const labels = useMemo(() => labelsAt(spot, chartBb, selected, paint), [spot, chartBb, selected, paint]);
  const statId = bb === 15 ? spot.id : `${spot.id}@${bb}`;
  const st = spotStat(store, spot.id);
  const drillStat = spotStat(store, statId);
  const waiting = useMemo(() => {
    const playable = continueHands(range, ALL);
    const pool = includeFolds ? ALL : playable.length ? playable : ALL;
    return dueInPool(drillStat, pool, store.reps ?? 0);
  }, [range, drillStat, includeFolds, store.reps]);
  const leaks = useMemo(() => leakHands(st), [st]);

  useEffect(() => {
    if (tab === "table" || tab === "stats") setTab("strategy");
  }, [tab]);

  useEffect(() => {
    setStore(loadStore());
    setHideRange(localStorage.getItem("spin-hide-range") === "1");
    if (!readLive()) publishLive(microStrategy(), false);
    setLive(readLive());
    const params = new URLSearchParams(window.location.search);
    const savedMode = localStorage.getItem("spin-table-mode") === "mtt" ? "mtt" : "spin";
    if (!params.has("tab")) {
      const saved = localStorage.getItem("spin-open-tab");
      const savedPane = localStorage.getItem("spin-open-pane");
      const tabs: Tab[] = ["practice", "strategy", "mtt", "experiment", "rpg", "matrix", "sim", "hands", "math", "journal", "craft", "sources"];
      const nextPane: AppPane = savedPane === "anchors" || savedPane === "drill" ? savedPane : "lesson";
      const keep = savedMode === "mtt" ? "mtt" : mode;
      if (saved === "table" || saved === "stats") {
        void navigate({ to: "/", search: { tab: "strategy", pane: nextPane, mode: keep }, replace: true });
      } else if (saved && tabs.includes(saved as Tab) && (saved !== "strategy" || nextPane !== "lesson" || keep === "mtt")) {
        void navigate({ to: "/", search: { tab: saved as Tab, pane: nextPane, mode: keep }, replace: true });
      } else if (keep === "mtt") {
        void navigate({ to: "/", search: { tab, pane, mode: "mtt" }, replace: true });
      }
    } else if (!params.has("mode") && savedMode === "mtt") {
      void navigate({ to: "/", search: { tab, pane, mode: "mtt" }, replace: true });
    }
    const sync = (event: Event) => {
      setLive(readLive());
      if ((event as CustomEvent<{ open?: boolean }>).detail?.open) setTab("strategy");
    };
    window.addEventListener("spin-live", sync);
    return () => window.removeEventListener("spin-live", sync);
  }, []);

  function deal(nextRange = range, nextId = statId, nextStore = store, avoid?: string) {
    const picked = pickHand(nextRange, nextId, nextStore, includeFolds, avoid);
    setQuiz(null);
    setReview(picked.review);
    setCurrent(picked.hand);
    setCards(dealCombo(picked.hand));
    setLocked(false);
    setLastGrade(null);
  }

  function startRpgMission(id: "btn" | "sb_fold") {
    try {
      const saved = JSON.parse(localStorage.getItem("range-quest-v1") || "{}");
      localStorage.setItem("range-quest-v1", JSON.stringify({ ...saved, activeMission: id }));
    } catch {
      localStorage.setItem("range-quest-v1", JSON.stringify({ activeMission: id, xp: 0, hp: 100, missions: {} }));
    }
    const missionSpot = findSpot(id);
    setGroup(missionSpot.group);
    setSpotId(id);
    setBb(15);
    setPracticeMode("ranges");
    setSession({ total: 0, correct: 0, streak: 0 });
    setMine("");
    setSelected("");
    setLocked(false);
    setLastGrade(null);
    setQuiz(null);
    const missionRange = studyRange(id, 15, live);
    const picked = pickHand(missionRange, id, store, includeFolds);
    setReview(picked.review);
    setCurrent(picked.hand);
    setCards(dealCombo(picked.hand));
    setTab("practice");
  }

  function clearAdvance() {
    if (advanceRef.current != null) {
      window.clearTimeout(advanceRef.current);
      advanceRef.current = null;
    }
  }

  function nextAfter(total: number, nextStore: Store = store, avoid?: string) {
    if (total > 0 && total % 8 === 0) {
      setQuiz({ checked: false, ok: 0, guesses: {} });
      return;
    }
    deal(range, statId, nextStore, avoid);
  }

  useEffect(() => () => clearAdvance(), []);

  useEffect(() => {
    if (tab === "practice" && practiceMode === "ranges" && !current && !quiz) deal();
  }, [tab, practiceMode]);

  useEffect(() => {
    if (tab !== "practice" || practiceMode !== "ranges") return;
    clearAdvance();
    setSession({ total: 0, correct: 0, streak: 0 });
    setLocked(false);
    setLastGrade(null);
    setQuiz(null);
    const picked = pickHand(range, statId, store, includeFolds);
    setReview(picked.review);
    setCurrent(picked.hand);
    setCards(dealCombo(picked.hand));
    // New stack means a new chart, so the open hand is dealt again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bb]);

  function resetLine() {
    setMine("");
    setSelected("");
    const first = spotsIn(group)[0];
    if (first) setSpotId(first.id);
  }

  function shiftSpot(id: string) {
    const next = findSpot(id);
    if (!next || next.id === spot.id) return;
    setSpotId(id);
    setGroup(next.group);
    setMine("");
    setSelected("");
    if (SPOT_CHART[id]) setChartPop(id);
  }

  function changeSpot(id: string) {
    clearAdvance();
    const s = findSpot(id);
    setSpotId(id);
    setMine("");
    setGroup(s.group);
    if (id !== spot.id && SPOT_CHART[id]) setChartPop(id);
    setSession({ total: 0, correct: 0, streak: 0 });
    setLocked(false);
    setLastGrade(null);
    setQuiz(null);
    const nextDepth = live?.adaptStack === false ? 15 : chartDepth(s.id, s.hero, stacks).bb;
    const nextRange = studyRange(s.id, nextDepth, live);
    const nextId = bb === 15 ? s.id : `${s.id}@${bb}`;
    const picked = pickHand(nextRange, nextId, store, includeFolds);
    setReview(picked.review);
    setCurrent(picked.hand);
    setCards(dealCombo(picked.hand));
  }

  function advanceSeat() {
    if (group === "HU") {
      setStacks((prev) => postBlinds(prev, "hu"));
      setSpotId(spot.hero === "SB" ? "hu_bb_raise" : "hu_sb");
      setMine("");
      setSelected("");
      setStackOpen(false);
      return;
    }
    setStacks((prev) => postBlinds(prev, "3max"));
    const turn: Record<string, SpotGroup> = { BTN: "BB", BB: "SB", SB: "BTN" };
    const next = turn[group] ?? "BTN";
    const first = spotsIn(next)[0];
    if (!first) return;
    setGroup(next);
    setSpotId(first.id);
    setMine("");
    setSelected("");
    setStackOpen(false);
  }

  function beginSpin() {
    const first = spotsIn("BTN")[0];
    if (first) {
      setGroup("BTN");
      setSpotId(first.id);
    }
    setMine("");
    setSelected("");
    setStackOpen(false);
  }

  function changeGroup(g: SpotGroup) {
    const first = spotsIn(g)[0];
    if (first) changeSpot(first.id);
    if (tab === "strategy") {
      setSelected("");
      setStackOpen(true);
    }
  }

  function tuneStack(next: number) {
    setBb(next);
    depthRef.current = next;
    pins.current = { BTN: false, SB: false, BB: false };
    setPinView({ BTN: false, SB: false, BB: false });
    setStacks(splitStacks(next));
    retargetChips(next);
  }

  function autoStack(next: number, blind = 0) {
    const prevBlind = blindRef.current;
    setBb(next);
    depthRef.current = next;
    if (!blind || !prevBlind || prevBlind === blind) {
      if (blind) blindRef.current = blind;
      return;
    }
    const ratio = prevBlind / blind;
    blindRef.current = blind;
    setStacks((cur) => ({
      BTN: Math.round(cur.BTN * ratio * 10) / 10,
      SB: Math.round(cur.SB * ratio * 10) / 10,
      BB: Math.round(cur.BB * ratio * 10) / 10,
    }));
  }

  function correctStack(seat: keyof TableStacks, value: number) {
    pins.current = { ...pins.current, [seat]: true };
    setPinView({ ...pins.current });
    setStacks((prev) => ({ ...prev, [seat]: value }));
  }

  function takeStack(next: number) {
    tuneStack(next);
    setStackOpen(false);
    window.setTimeout(() => setCardAsk((n) => n + 1), 0);
  }

  function nudgeStack(delta: number) {
    const shown = Math.round(depth.bb);
    const next = Math.min(30, Math.max(1, shown + delta));
    if (next === shown) return;
    tuneStack(next);
  }

  function hotSeat(dir: 1 | -1) {
    const cur = seatKey.current;
    if (cur.group === "HU") {
      const id = dir > 0 && cur.hero === "SB" ? "hu_bb_raise" : dir < 0 && cur.hero === "BB" ? "hu_sb" : "";
      if (!id) return;
      const hero = id === "hu_sb" ? "SB" : "BB";
      seatKey.current = { group: "HU", id, hero };
      setSpotId(id);
      setMine("");
      setSelected("");
      return;
    }
    const table: SpotGroup[] = ["BTN", "SB", "BB"];
    const index = table.indexOf(cur.group);
    const next = table[(index + dir + table.length) % table.length] ?? "BTN";
    const first = spotsIn(next)[0];
    if (!first) return;
    seatKey.current = { group: next, id: first.id, hero: first.hero };
    setGroup(next);
    setSpotId(first.id);
    setMine("");
    setSelected("");
  }

  function toggleHu() {
    const cur = seatKey.current;
    if (cur.group === "HU") {
      const back = returnSeat.current === "HU" ? "BTN" : returnSeat.current;
      const first = spotsIn(back)[0];
      if (!first) return;
      seatKey.current = { group: back, id: first.id, hero: first.hero };
      setGroup(back);
      setSpotId(first.id);
      setMine("");
      setSelected("");
      return;
    }
    returnSeat.current = cur.group;
    seatKey.current = { group: "HU", id: "hu_sb", hero: "SB" };
    setGroup("HU");
    setSpotId("hu_sb");
    setMine("");
    setSelected("");
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (tab !== "strategy" || mode !== "spin") return;
      const typing = event.target instanceof HTMLElement && (event.target.tagName === "INPUT" || event.target.tagName === "TEXTAREA" || event.target.isContentEditable);
      const code = hotCode(event);
      if (code === "CapsLock" || event.key === "CapsLock") {
        if (event.repeat || typing) return;
        event.preventDefault();
        event.stopPropagation();
        toggleHu();
        return;
      }
      const shift = code === "ShiftLeft" || code === "ShiftRight" || event.key === "Shift";
      const ctrl = code === "ControlLeft" || code === "ControlRight" || event.key === "Control";
      if (shift || ctrl) {
        if (event.repeat) return;
        if (shift && (event.ctrlKey || event.metaKey || event.altKey)) return;
        if (ctrl && (event.shiftKey || event.metaKey || event.altKey)) return;
        event.preventDefault();
        event.stopPropagation();
        hotSeat(shift ? 1 : -1);
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey || typing) return;
      if (code !== "KeyA" && code !== "KeyZ") return;
      event.preventDefault();
      event.stopPropagation();
      nudgeStack(code === "KeyA" ? 1 : -1);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  function answer(a: MixAction) {
    if (quiz || !current || locked) return;
    if (!spot.actions.includes(a)) return;
    const g = grade(mixOf(range, current), a);
    setLastGrade(g);
    setLocked(true);
    const ok = g !== "wrong";
    const nextTotal = session.total + 1;
    const nextStore = record(store, statId, current, g);
    setStore(nextStore);
    // RANGE QUEST rewards are tied to the actual evaluated answer, never to clicks or navigation.
    try {
      const saved = JSON.parse(localStorage.getItem("range-quest-v1") || "{}");
      const missionId = saved.activeMission;
      if (missionId === "btn" || missionId === "sb_fold") {
        const missions = saved.missions && typeof saved.missions === "object" ? saved.missions : {};
        const previous = missions[missionId] && typeof missions[missionId] === "object" ? missions[missionId] : {};
        const correct = g === "correct";
        const streak = correct ? (Number(previous.streak) || 0) + 1 : 0;
        missions[missionId] = {
          hands: (Number(previous.hands) || 0) + 1,
          correctCount: (Number(previous.correctCount) || 0) + (correct ? 1 : 0),
          streak,
          bestStreak: Math.max(Number(previous.bestStreak) || 0, streak),
        };
        const xpGain = correct ? 10 : g === "mix" ? 2 : 0;
        const hpLoss = g === "wrong" ? 10 : 0;
        localStorage.setItem("range-quest-v1", JSON.stringify({
          ...saved,
          xp: Math.max(0, Number(saved.xp) || 0) + xpGain,
          hp: Math.max(0, Math.min(100, (saved.hp == null ? 100 : Number(saved.hp)) - hpLoss + (correct ? 2 : 0))),
          missions,
        }));
      }
    } catch {
      // Training remains available even if browser storage is unavailable.
    }
    setSession((s) => ({
      total: nextTotal,
      correct: s.correct + (ok ? 1 : 0),
      streak: ok ? s.streak + 1 : 0,
    }));
    if (g === "correct") {
      clearAdvance();
      const hand = current;
      advanceRef.current = window.setTimeout(() => {
        advanceRef.current = null;
        nextAfter(nextTotal, nextStore, hand);
      }, 280);
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (tab !== "practice" || quiz || practiceMode !== "ranges") return;
      const a = KEYS[hotCode(e)];
      if (a) answer(a);
      if ((e.key === " " || e.key === "Enter") && locked) {
        e.preventDefault();
        afterHand();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function afterHand() {
    if (quiz || !locked || advanceRef.current != null) return;
    nextAfter(session.total, store, current ?? undefined);
  }

  const sessPct = session.total ? Math.round((session.correct / session.total) * 100) : 0;

  const tabs: { id: Tab; label: string }[] = [
    { id: "practice", label: "Тренировка" },
    { id: "sim", label: "Симулятор" },
    { id: "strategy", label: "Стратегия" },
    { id: "mtt", label: "MTT 8-max" },
    { id: "journal", label: "Журнал" },
    { id: "craft", label: "PokerCraft" },
    { id: "sources", label: "Источники" },
    { id: "experiment", label: "GAME" },
    { id: "hands", label: "Комбинации" },
    { id: "math", label: "Математика" },
  ];

  function saveDoc(path: string, filename: string) {
    void fetch(path)
      .then((res) => res.blob())
      .then((blob) => {
        const url = URL.createObjectURL(
          new Blob([blob], {
            type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          }),
        );
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      });
  }

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-fg">
      {chartPop && SPOT_CHART[chartPop] ? <ChartPop key={chartPop} id={chartPop} bb={chartBb} onClose={() => setChartPop(null)} /> : null}
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 sm:px-5">
        <div className="mr-auto">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-subtle">
            Spin & Go · 3-max · {STACK} · Preflop
          </p>
          <h1 className="font-display text-xl font-medium">
            Spin Drill{" "}
            <span className="font-mono text-sm font-normal text-muted">
              {tab === "mtt"
                ? "MTT 8-max"
                : tab === "hands"
                ? "Комбинации"
                 : tab === "rpg"
                  ? "RANGE QUEST"
                  : tab === "matrix"
                  ? "Матрица"
                  : tab === "experiment"
                  ? "GAME"
                  : tab === "sim"
                    ? "Симулятор"
                    : tab === "math"
                      ? "Математика"
                  : tab === "practice" && practiceMode === "math"
                    ? mathDrill === "equity"
                      ? "Эквити"
                      : "Pot Odds"
                    : quiz
                      ? "Квиз"
                      : spot.title}
            </span>
          </h1>
          <div className="flex flex-wrap gap-x-4">
            <button type="button" className="text-sm text-muted underline" onClick={() => saveDoc("/spin-go-checklist.docx", "spin-go-checklist.docx")}>
              Скачать чек-лист
            </button>
            <button type="button" className="text-sm text-muted underline" onClick={() => saveDoc("/spin-go-anchors.docx", "spin-go-anchors.docx")}>
              Скачать якоря
            </button>
          </div>
        </div>
        <nav className="flex flex-wrap rounded-lg bg-surface p-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                if (t.id === "practice" && !current) deal();
              }}
              className={cn("h-11 rounded-md px-3 text-sm", tab === t.id || (t.id === "experiment" && tab === "matrix") ? "bg-surface-2 text-fg" : "text-muted")}
            >
              {t.label}
            </button>
          ))}
        </nav>
        {(tab === "experiment" || tab === "rpg" || tab === "matrix") && (
          <div className="flex w-full items-center gap-2 border-t border-border pt-2">
            <span className="mr-2 font-mono text-[10px] tracking-widest text-muted">GAME</span>
            <button type="button" onClick={() => setTab("experiment")} className={cn("rounded-md px-3 py-1.5 text-xs", tab === "experiment" ? "bg-surface-2 text-fg" : "text-muted hover:text-fg")}>Тренировка</button>
            <button type="button" onClick={() => setTab("matrix")} className={cn("rounded-md px-3 py-1.5 text-xs", tab === "matrix" ? "bg-surface-2 text-fg" : "text-muted hover:text-fg")}>Матрица</button>
            <button type="button" onClick={() => setTab("rpg")} className={cn("rounded-md px-3 py-1.5 text-xs", tab === "rpg" ? "bg-amber-950/50 text-amber-200" : "text-muted hover:text-fg")}>⚔ RPG</button>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-[1280px] flex-1 p-4 sm:p-5">
        {tab === "table" && <HandSim />}
        {tab === "mtt" && <MttDesk />}

        {tab === "strategy" && (
          <>
          <div className="mb-3 flex flex-wrap gap-1">
            <button type="button" onClick={() => pickMode("spin")} className={cn("h-9 rounded-full px-4 text-sm", mode === "spin" ? "bg-fg text-bg" : "bg-surface-2 text-muted")}>Spin & Go · 3-max</button>
            <button type="button" onClick={() => pickMode("mtt")} className={cn("h-9 rounded-full px-4 text-sm", mode === "mtt" ? "bg-fg text-bg" : "bg-surface-2 text-muted")}>MTT · 8-max</button>
          </div>
          {mode === "mtt" ? <MttDesk /> : (
          <HandProvider spot={spot} range={range} bb={depth.bb} stacks={stacks} labels={labels} onHand={setSelected} onReset={resetLine} openCards={cardAsk}>
          <section className="rounded-2xl border border-border bg-surface p-4">
              <StartBank
                onStack={tuneStack}
                onAuto={autoStack}
                onSeat={(seat) => {
                  const first = spotsIn(seat)[0];
                  if (first) {
                    setGroup(seat);
                    setSpotId(first.id);
                  }
                  setMine("");
                  setSelected("");
                  setStackOpen(false);
                }}
                onStarted={() => setCardAsk((n) => n + 1)}
              />
              <div className="mt-4">
                <p className="mb-2 text-xs text-muted">
                  {group === "HU"
                    ? "Caps Lock — выйти из хедз-апа. Shift и Ctrl здесь только меняют, кто ходит первым. A — стек выше, Z — ниже. Q — вы выиграли, W — выиграл оппонент, E — ничья. Те же клавиши на русской и английской раскладке."
                    : "Shift — следующая позиция, Ctrl — предыдущая. Только BTN, SB и BB, без хедз-апа. Caps Lock — войти в хедз-ап. A — стек выше, Z — ниже. Q — вы выиграли, W — выиграл оппонент, E — ничья. Те же клавиши на русской и английской раскладке."}
                </p>
                <SpotPills
                  compact
                  showQuick={false}
                  group={group}
                  spot={spot}
                  onGroup={changeGroup}
                  onSpot={changeSpot}
                  extra={
                    <>
                      <StackType bb={bb} onChange={tuneStack} />
                      <NewHand onAdvance={advanceSeat} />
                      <SeatStacks hero={spot.hero} stacks={stacks} pins={pinView} onChange={correctStack} />
                      <div className="grid h-11 min-w-[4.5rem] place-items-center rounded-xl border-2 border-ok bg-ok/15 px-2" title={`A — стек выше, Z — ниже. ${depth.why}`}>
                        <span className="text-[9px] font-medium uppercase leading-none text-ok">Эфф.</span>
                        <span className="font-mono text-lg font-semibold leading-none">{depth.bb}</span>
                      </div>
                      <GameControl onStart={beginSpin} />
                    </>
                  }
                />
              </div>
              <ActionLine
                spot={spot}
                bb={depth.bb}
                labels={labels}
                mine={mine}
                range={range}
                selected={selected}
                onSpot={changeSpot}
                onShift={shiftSpot}
                onMine={setMine}
                onAdvance={advanceSeat}
              />
              {stackOpen ? <StackPick bb={bb} onPick={takeStack} onClose={() => setStackOpen(false)} /> : null}
              <div className="mt-3 grid items-start gap-4 lg:grid-cols-[auto_minmax(300px,1fr)]">
                <div className="flex w-full max-w-[440px] items-stretch gap-2 select-none">
                  <div className="min-w-0 flex-1">
                    <MixGrid compact range={range} paint={paint} bb={chartBb} selected={selected} onPick={setSelected} />
                  </div>
                  <StackRail bb={bb} onChange={tuneStack} />
                </div>
                <div className="min-w-0 lg:sticky lg:top-3">
                  <EquityDesk />
                  <PreflopNote mine={mine} selected={selected} range={range} labels={labels} />
                </div>
              </div>
              <p className="mt-2 rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm">
                <span className="font-medium">Чарт {depth.bb}bb.</span> {depth.why}
              </p>
              {live?.name === MICRO_NAME ? (
                <p className="mt-2 text-sm text-muted">Постфлоп без блефа: воздух чек, пара и сильнее — ставка, если пот-оддс не велят сбрасывать.</p>
              ) : null}
              <p className="mt-2 text-sm text-muted">
                {SPOT_CHART[spot.id]
                  ? `${SPOT_CHART[spot.id]!.exact ? "Свой чарт" : "Ближайший чарт"} «${SPOT_CHART[spot.id]!.chart}». ${SPOT_CHART[spot.id]!.note}`
                  : spot.id === "hu_bb_limp"
                  ? "BB против лимпа SB. Один цвет — действие с наибольшей долей. Цифра на клетке — размер рейза, он меняется вместе со стеком."
                  : spot.id === "hu_bb_raise"
                    ? "BB против рейза SB до 2. Один цвет — действие с наибольшей долей. Цифра — размер 3-бета."
                    : spot.id === "hu_bb_jam"
                      ? "BB против пуша SB. Зелёный — колл, синий — фолд. Чем короче стек, тем шире колл."
                      : stackNote(chartBb)}
              </p>
            </section>
          </HandProvider>
          )}
          </>
        )}

        {(tab === "experiment" || tab === "rpg" || tab === "matrix") && (
          <div className="mb-4 flex gap-2 border-b border-border pb-3">
            <button type="button" onClick={() => setTab("experiment")} className={cn("rounded-md px-4 py-2 text-sm", tab === "experiment" ? "bg-surface-2 text-fg" : "text-muted")}>GAME</button>
            <button type="button" onClick={() => setTab("matrix")} className={cn("rounded-md px-4 py-2 text-sm", tab === "matrix" ? "bg-surface-2 text-fg" : "text-muted")}>Матрица</button>
            <button type="button" onClick={() => setTab("rpg")} className={cn("rounded-md px-4 py-2 text-sm", tab === "rpg" ? "bg-surface-2 text-fg" : "text-muted")}>⚔ RPG</button>
          </div>
        )}
        {tab === "experiment" && (
          <RangeExperiment
            group={group}
            spotId={spot.id}
            bb={chartBb}
            range={range}
            onGroup={changeGroup}
            onSpot={changeSpot}
            onBb={tuneStack}
          />
        )}
        {tab === "rpg" && <RpgWorld onStartMission={startRpgMission} />}
        {tab === "matrix" && <MatrixNav live={live} />}
        {tab === "sim" && <SimLab chartBb={chartBb} focusSpot={spot.id} focusRange={range} live={live} />}
        {tab === "journal" && <JournalPanel />}
        {tab === "craft" && <CraftTable />}
        {tab === "sources" && <Consultants />}

        {tab === "practice" && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["ranges", "Ренжи"],
                  ["math", "Математика"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPracticeMode(id)}
                  className={cn(
                    "h-11 rounded-full border px-3 text-sm",
                    practiceMode === id ? "border-fg bg-fg text-bg" : "border-border bg-surface-2 text-muted",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            {practiceMode === "math" ? (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["odds", "Pot Odds"],
                      ["equity", "Эквити"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setMathDrill(id)}
                      className={cn(
                        "h-11 rounded-full border px-3 text-sm",
                        mathDrill === id ? "border-fg bg-fg text-bg" : "border-border bg-surface-2 text-muted",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {mathDrill === "equity" ? <EquityDrill /> : <PotOddsDrill />}
              </div>
            ) : (
          <div className={cn("grid gap-5", hideRange ? "lg:grid-cols-1" : "lg:grid-cols-[1fr_minmax(22rem,26rem)]")}>
            {!hideRange && (
              <section className="rounded-2xl border border-border bg-surface p-4">
                <SpotPills group={group} spot={spot} onGroup={changeGroup} onSpot={changeSpot} />
                <div className="mt-3 mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <strong>{spot.title}</strong>
                    <p className="mt-0.5 text-xs text-muted">{rangeMetaText(spot.id)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTab("experiment")}
                      className="h-11 rounded-full bg-fg px-4 text-sm font-medium text-bg"
                    >
                      Тренировать в GAME · {chartBb}bb
                    </button>
                    <label className="flex h-11 items-center gap-2 text-sm text-muted">
                      <input
                        type="checkbox"
                        checked={hideRange}
                        onChange={(e) => {
                          setHideRange(e.target.checked);
                          localStorage.setItem("spin-hide-range", e.target.checked ? "1" : "0");
                        }}
                      />
                      Скрыть рендж
                    </label>
                  </div>
                </div>
                <Legend spot={{ ...spot, labels }} paint={paint} bb={chartBb} />
                <div className="mt-3 flex items-stretch gap-2 select-none">
                  <div className="min-w-0 flex-1">
                    <MixGrid range={range} paint={paint} bb={chartBb} selected={current} onPick={setSelected} />
                  </div>
                  <StackRail bb={bb} onChange={tuneStack} />
                </div>
                <p className="mt-2 text-sm text-muted">{stackNote(chartBb)} Тот же спот и тот же стек, что в GAME и в Стратегии.</p>
              </section>
            )}
            <section className="flex items-stretch gap-2 rounded-2xl border border-border bg-surface p-4">
              <div className="min-w-0 flex-1">
              {quiz ? (
                <QuizPanel quiz={quiz} setQuiz={setQuiz} onDone={() => deal()} />
              ) : (
                <>
                  {hideRange && <SpotPills group={group} spot={spot} onGroup={changeGroup} onSpot={changeSpot} />}
                  {hideRange ? <p className="mb-2 text-sm text-muted">{stackNote(chartBb)} Тот же спот и тот же стек, что в GAME и в Стратегии.</p> : null}
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-sm text-muted">
                      Сессия {session.correct}/{session.total} <b className="text-fg">{sessPct}%</b>
                      {session.streak > 1 ? ` · ${session.streak} подряд` : ""}
                      {waiting > 0 ? ` · к повтору ${waiting}` : ""}
                    </span>
                    <label className="flex h-11 items-center gap-2 text-sm text-muted">
                      <input type="checkbox" checked={includeFolds} onChange={(e) => setIncludeFolds(e.target.checked)} />
                      Фолды
                    </label>
                  </div>
                  {hideRange && (
                    <label className="mb-2 flex h-11 items-center gap-2 text-sm text-muted">
                      <input
                        type="checkbox"
                        checked={hideRange}
                        onChange={(e) => {
                          setHideRange(e.target.checked);
                          localStorage.setItem("spin-hide-range", e.target.checked ? "1" : "0");
                        }}
                      />
                      Скрыть рендж
                    </label>
                  )}
                  <p className="text-center text-sm text-muted">{spot.detail}</p>
                  {review ? (
                    <p className="mt-1 text-center text-sm text-bad">Повтор · в этой руке уже была ошибка</p>
                  ) : null}
                  <div className="my-4 flex justify-center gap-3">
                    <PipCard card={cards?.[0]} tilt={-6} />
                    <PipCard card={cards?.[1]} tilt={7} />
                  </div>
                  <p
                    className={cn(
                      "min-h-7 text-center text-lg font-medium",
                      lastGrade === "correct" && "text-ok",
                      lastGrade === "wrong" && "text-bad",
                    )}
                  >
                    {!lastGrade && "Выберите действие"}
                    {lastGrade === "correct" && "Верно"}
                    {lastGrade === "mix" && current && `Микс · чаще ${labels[primary(mixOf(range, current))]}`}
                    {lastGrade === "wrong" && current && `Ошибка · нужно ${paint?.[current] ? sizeCaption(paint[current], chartBb) : labels[primary(mixOf(range, current))]}`}
                  </p>
                  <p className="text-center font-mono text-sm text-muted">{current}</p>
                  <EquityHintLine hand={current} spotId={spot.id} />
                  <div
                    className={cn(
                      "mt-3 grid gap-2",
                      spot.actions.length === 2 ? "grid-cols-2" : spot.actions.length === 4 ? "grid-cols-2" : "grid-cols-3",
                    )}
                  >
                    {spot.actions.map((a) => (
                      <button
                        key={a}
                        type="button"
                        disabled={locked}
                        onClick={() => answer(a)}
                        className={cn("h-14 rounded-[10px] text-sm font-semibold", ACT_CLS[a])}
                      >
                        {labels[a]}
                        <kbd className="ml-1 text-[10px] opacity-70">{a[0]!.toUpperCase()}</kbd>
                      </button>
                    ))}
                  </div>
                  {locked && current && lastGrade !== "correct" && (
                    <div className="mt-4">
                      <MixBars range={range} hand={current} labels={labels} />
                      <button type="button" className="mt-3 h-11 w-full text-sm text-muted" onClick={afterHand}>
                        Следующая рука
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    className="mt-2 h-11 w-full text-sm text-muted"
                    onClick={() => setQuiz({ checked: false, ok: 0, guesses: {} })}
                  >
                    Квиз вероятностей
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setTab("experiment")}
                className="mt-3 h-14 w-full rounded-[10px] bg-fg text-sm font-semibold text-bg"
              >
                Тренировать в GAME
              </button>
              <p className="mt-1 text-center text-xs text-muted">
                {spot.title} · {spot.hero} · {chartBb}bb. {rangeMetaText(spot.id)}. В GAME откроется этот спот и этот рейндж.
              </p>
              </div>
              {hideRange ? <StackRail bb={bb} onChange={tuneStack} /> : null}
            </section>
          </div>
            )}
          </div>
        )}

        {tab === "stats" && (
          <div className="grid gap-5 lg:grid-cols-[1fr_260px]">
            <section className="rounded-2xl border border-border bg-surface p-4">
              <div className="mb-4">
                <strong>Все споты</strong>
                <p className="text-sm text-muted">{SPOTS.length} сценариев · 15bb · ICM {ICM}</p>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="font-mono text-xs text-subtle">
                      <tr>
                        <th className="py-1 font-medium">Спот</th>
                        <th className="py-1 font-medium">Cont</th>
                        <th className="py-1 font-medium">Точность</th>
                      </tr>
                    </thead>
                    <tbody>
                      {SPOTS.map((s) => {
                        const rec = spotStat(store, s.id).overall;
                        const pct = rec.total ? ((rec.correct / rec.total) * 100).toFixed(0) : "—";
                        return (
                          <tr
                            key={s.id}
                            className={cn("cursor-pointer border-t border-border", s.id === spot.id && "bg-surface-2")}
                            onClick={() => changeSpot(s.id)}
                          >
                            <td className="py-1.5">
                              <span className="font-mono text-xs text-subtle">{s.hero}</span> {s.vs}
                            </td>
                            <td className="py-1.5 font-mono text-xs">{spotContinue(s).toFixed(0)}%</td>
                            <td className="py-1.5 font-mono text-xs">
                              {rec.total ? `${pct}% · ${rec.total}` : "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
              <SpotPills group={group} spot={spot} onGroup={changeGroup} onSpot={changeSpot} />
              <div className="mt-3 mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <strong>Точность · {spot.title}</strong><span className="ml-2 text-xs text-muted">{rangeMetaText(spot.id)}</span>
                  <p className="text-sm text-muted">
                    Всего {st.overall.total} · верно {st.overall.correct} ·{" "}
                    {st.overall.total ? ((st.overall.correct / st.overall.total) * 100).toFixed(1) : "—"}%
                    {waiting > 0 ? ` · к повтору ${waiting}` : ""}
                  </p>
                  {leaks.length > 0 ? (
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {leaks.map((leak) => (
                        <li key={leak.hand} className="rounded-full bg-surface-2 px-2.5 py-1 font-mono text-xs text-muted">
                          {leak.hand} {leak.correct}/{leak.total}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="h-11 rounded-lg bg-bad/20 px-3 text-sm text-bad"
                  onClick={() => setStore(resetSpot(store, spot.id))}
                >
                  Сбросить спот
                </button>
              </div>
              <MixGrid range={range} paint={paint} bb={chartBb} selected={selected} stats={st} onPick={setSelected} />
            </section>
            <aside className="rounded-2xl border border-border bg-surface p-4">
              <p className="font-mono text-lg font-semibold">{selected}</p>
              <MixBars range={range} hand={selected} labels={spot.labels} />
              <p className="mt-3 text-sm text-muted">
                {st.hands[selected] ? `${st.hands[selected]!.correct}/${st.hands[selected]!.total}` : "Ещё не тренировали"}
              </p>
            </aside>
          </div>
        )}

        {tab === "hands" && <HandsPanel />}
        {tab === "math" && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["lesson", "Дро и EV"],
                  ["anchors", "Якоря"],
                  ["drill", "Задачи"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMathPane(id)}
                  className={cn(
                    "h-11 rounded-full border px-3 text-sm",
                    pane === id ? "border-fg bg-fg text-bg" : "border-border bg-surface-2 text-muted",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            {pane === "lesson" && <PostflopLesson />}
            {pane === "anchors" && <EquitySheet hand={current} />}
            {pane === "drill" && <MathDrill />}
          </div>
        )}
      </main>
    </div>
  );
}

function QuizPanel({
  quiz,
  setQuiz,
  onDone,
}: {
  quiz: { checked: boolean; ok: number; guesses: Record<number, string> };
  setQuiz: (q: { checked: boolean; ok: number; guesses: Record<number, string> }) => void;
  onDone: () => void;
}) {
  return (
    <div>
      <p className="font-medium">Квиз · вероятности 2+5</p>
      <p className="mb-3 text-sm text-muted">Введите % для каждой комбинации.</p>
      <div className="space-y-1.5">
        {COMBOS.map((c) => {
          const guess = quiz.guesses[c.n] || "";
          const g = parseFloat(String(guess).replace(",", ".").replace("%", ""));
          const cls = !quiz.checked ? "" : closeEnough(g, c.val) ? "border-ok" : "border-bad";
          return (
            <label
              key={c.n}
              className={cn("grid grid-cols-[28px_1fr_88px] items-center gap-2 rounded-[10px] border border-border bg-surface-2 px-2 py-1.5", cls)}
            >
              <span className="text-muted">{c.n}</span>
              <span>{c.name}</span>
              <input
                inputMode="decimal"
                placeholder="%"
                disabled={quiz.checked}
                value={guess}
                onChange={(e) => setQuiz({ ...quiz, guesses: { ...quiz.guesses, [c.n]: e.target.value } })}
                className="h-10 rounded-lg border border-border bg-bg px-2 font-mono text-sm text-fg"
              />
            </label>
          );
        })}
      </div>
      {quiz.checked && (
        <p className={cn("mt-3 text-center text-lg", quiz.ok === 10 ? "text-ok" : quiz.ok >= 7 ? "text-fg" : "text-bad")}>
          {quiz.ok}/10 верно
        </p>
      )}
      {quiz.checked ? (
        <button type="button" className="mt-3 h-12 w-full rounded-[10px] bg-fg font-semibold text-bg" onClick={onDone}>
          Дальше к рукам
        </button>
      ) : (
        <>
          <button
            type="button"
            className="mt-3 h-12 w-full rounded-[10px] bg-fg font-semibold text-bg"
            onClick={() => {
              let ok = 0;
              COMBOS.forEach((c) => {
                const g = parseFloat(String(quiz.guesses[c.n] || "").replace(",", ".").replace("%", ""));
                if (closeEnough(g, c.val)) ok++;
              });
              setQuiz({ ...quiz, checked: true, ok });
            }}
          >
            Проверить
          </button>
          <button type="button" className="mt-1 h-11 w-full text-sm text-muted" onClick={onDone}>
            Пропустить
          </button>
        </>
      )}
    </div>
  );
}

function HandsPanel() {
  return (
    <section className="rounded-2xl border border-border bg-surface p-4">
      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">Texas Hold'em · 7 cards</p>
      <h2 className="mt-1 font-display text-xl font-medium">Комбинации по старшинству</h2>
      <p className="mb-4 text-sm text-muted">Вероятность — лучшие 5 из 7 карт. Всего 133 784 560 раздач.</p>
      <div className="space-y-2.5">
        {COMBOS.map((x) => (
          <article key={x.n} className="grid items-center gap-3 rounded-xl bg-surface-2 p-3 sm:grid-cols-[48px_180px_1fr_1.2fr]">
            <div className="font-mono text-3xl font-semibold text-raise">{x.n}</div>
            <div>
              <h3 className="text-base font-semibold">{x.name}</h3>
              <p className="font-mono text-[11px] uppercase tracking-wider text-subtle">{x.en}</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {x.cards.map((c, i) => (
                <MiniCard key={i} r={c.r} s={c.s} dim={c.dim} />
              ))}
            </div>
            <p className="text-sm text-muted">
              {x.text} <strong className="text-fg">{x.pct}</strong> <span>· {x.odds}</span>
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}
