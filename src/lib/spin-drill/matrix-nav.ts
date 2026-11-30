/** Same order as `handAt` in legacy-ranges.ts: ace at the top-left, deuce at the bottom-right. */
const RANKS = ["A", "K", "Q", "J", "T", "9", "8", "7", "6", "5", "4", "3", "2"];

function handLabel(row: number, col: number): string {
  const a = RANKS[row] ?? "";
  const b = RANKS[col] ?? "";
  if (row === col) return a + b;
  return col > row ? a + b + "s" : b + a + "o";
}

/** How a starting hand sits in the 13×13 matrix. */
export type HandKind = "pair" | "suited" | "offsuit";

/** Free-mode deck: every hand, or one shape. */
export type HandFilter = "all" | HandKind;

/**
 * Zone 1 — both cards above 8.
 * Zone 2 — suited, one card above 8 and one below.
 * Zone 3 — offsuit, one card above 8 and one below.
 * Zone 4 — both cards below 8.
 * Zone 8 — the pair 88 and the whole eight rank (row and column).
 */
export type MatrixZone = "1" | "2" | "3" | "4" | "8";

/** Paint key. The eight-boundary keeps a separate tone for the pair, suited, and offsuit. */
export type ZoneTone = "1" | "2" | "3" | "4" | "8p" | "8s" | "8o";

export type MatrixHand = {
  label: string;
  row: number;
  col: number;
  type: HandKind;
};

export type CellPos = { row: number; col: number };

export type LaserBeam = {
  axis: "horizontal" | "vertical";
  from: CellPos;
  to: CellPos;
  fromLabel: string;
};

/** Pair hands get a soft diagonal accent. Unpaired hands get the two anchor-pair beams. */
export type LaserPlan =
  | { kind: "pair"; cell: CellPos; label: string }
  | { kind: "cross"; target: CellPos; label: string; beams: LaserBeam[] };

export type RepeatItem = { hand: string; spotKey: string; wait: number };

/** Other questions dealt before a missed hand is mixed back in. */
export const REPEAT_AFTER = 4;

export function matrixHand(row: number, col: number): MatrixHand {
  const label = handLabel(row, col);
  const type: HandKind = row === col ? "pair" : row < col ? "suited" : "offsuit";
  return { label, row, col, type };
}

export const MATRIX: MatrixHand[] = [];
for (let row = 0; row < RANKS.length; row++) {
  for (let col = 0; col < RANKS.length; col++) MATRIX.push(matrixHand(row, col));
}

const BY_LABEL = new Map(MATRIX.map((hand) => [hand.label, hand]));

export function handByLabel(label: string): MatrixHand | null {
  return BY_LABEL.get(label) ?? null;
}

/** Eight is rank index 6. Cards above it are indexes 0–5, cards below it are 7–12. */
export function zoneOf(hand: MatrixHand): MatrixZone {
  if (hand.row === 6 || hand.col === 6) return "8";
  if (Math.max(hand.row, hand.col) <= 5) return "1";
  if (Math.min(hand.row, hand.col) >= 7) return "4";
  return hand.type === "suited" ? "2" : "3";
}

export function zoneTone(hand: MatrixHand): ZoneTone {
  const zone = zoneOf(hand);
  if (zone !== "8") return zone;
  if (hand.type === "pair") return "8p";
  return hand.type === "suited" ? "8s" : "8o";
}

export function handsMatching(filter: HandFilter): MatrixHand[] {
  if (filter === "all") return MATRIX;
  return MATRIX.filter((hand) => hand.type === filter);
}

function pairLabel(index: number): string {
  const rank = RANKS[index] ?? "";
  return rank + rank;
}

/**
 * Anchor pairs are the pocket pairs of the two ranks.
 * Suited (above the diagonal): horizontal from the higher pair, vertical from the lower pair.
 * Offsuit (below the diagonal): vertical from the higher pair, horizontal from the lower pair.
 * 72s → 77 right and 22 up. 72o → 77 down and 22 left.
 */
export function laserPlan(hand: MatrixHand): LaserPlan {
  if (hand.type === "pair") {
    return { kind: "pair", cell: { row: hand.row, col: hand.col }, label: hand.label };
  }
  const high = Math.min(hand.row, hand.col);
  const low = Math.max(hand.row, hand.col);
  const highPair: CellPos = { row: high, col: high };
  const lowPair: CellPos = { row: low, col: low };
  if (hand.type === "suited") {
    const target: CellPos = { row: high, col: low };
    return {
      kind: "cross",
      target,
      label: hand.label,
      beams: [
        { axis: "horizontal", from: highPair, to: target, fromLabel: pairLabel(high) },
        { axis: "vertical", from: lowPair, to: target, fromLabel: pairLabel(low) },
      ],
    };
  }
  const target: CellPos = { row: low, col: high };
  return {
    kind: "cross",
    target,
    label: hand.label,
    beams: [
      { axis: "vertical", from: highPair, to: target, fromLabel: pairLabel(high) },
      { axis: "horizontal", from: lowPair, to: target, fromLabel: pairLabel(low) },
    ],
  };
}

export function spotKey(id: string, bb: number): string {
  return `${id}@${bb}`;
}

export function parseSpotKey(key: string): { id: string; bb: number } | null {
  const at = key.lastIndexOf("@");
  if (at <= 0) return null;
  const id = key.slice(0, at);
  const bb = Number(key.slice(at + 1));
  if (!id || !Number.isFinite(bb)) return null;
  return { id, bb };
}

/**
 * Which selected spot the range overlay paints.
 * A pin wins while that spot is still selected. Otherwise follow the question,
 * then the first selected spot.
 */
export function previewSpotKey(
  picks: { id: string; bb: number }[],
  questionKey: string | null,
  pinnedKey: string | null,
): string | null {
  const keys = picks.map((pick) => spotKey(pick.id, pick.bb));
  if (pinnedKey && keys.includes(pinnedKey)) return pinnedKey;
  if (questionKey && keys.includes(questionKey)) return questionKey;
  return keys[0] ?? null;
}

/** Paint key for a mix slice. Call becomes limp or check when that is the spot's label. */
export type RangePaint = "fold" | "call" | "limp" | "check" | "raise" | "allin";

export function rangePaint(action: "fold" | "call" | "raise" | "allin", callLabel: string): RangePaint {
  if (action !== "call") return action;
  if (callLabel.startsWith("Limp")) return "limp";
  if (callLabel.startsWith("Check")) return "check";
  return "call";
}

/** Replace a pending repeat of the same hand in the same spot, then wait `delay` draws. */
export function scheduleRepeat(
  queue: RepeatItem[],
  hand: string,
  spotKeyValue: string,
  delay = REPEAT_AFTER,
): RepeatItem[] {
  return [
    ...queue.filter((item) => item.hand !== hand || item.spotKey !== spotKeyValue),
    { hand, spotKey: spotKeyValue, wait: delay },
  ];
}

/**
 * Deal the next hand. A repeat that has waited out its gap is taken first,
 * and only when that hand is still in the active pool and spot list.
 * Returns null when there is nothing to deal. Does not mutate `queue`.
 */
export function drawQuestion(
  pool: string[],
  spotKeys: string[],
  queue: RepeatItem[],
  avoid: { hand: string; spotKey: string } | null,
  rng: () => number = Math.random,
): { hand: string; spotKey: string; queue: RepeatItem[] } | null {
  if (!pool.length || !spotKeys.length) return null;
  const aged = queue.map((item) => ({ ...item, wait: item.wait - 1 }));
  const dueIndex = aged.findIndex((item) => {
    if (item.wait > 0) return false;
    if (!pool.includes(item.hand) || !spotKeys.includes(item.spotKey)) return false;
    if (avoid && avoid.hand === item.hand && avoid.spotKey === item.spotKey) return false;
    return true;
  });
  if (dueIndex >= 0) {
    const due = aged[dueIndex]!;
    return {
      hand: due.hand,
      spotKey: due.spotKey,
      queue: aged.filter((_, index) => index !== dueIndex),
    };
  }
  const spot = spotKeys[Math.floor(rng() * spotKeys.length)] ?? spotKeys[0]!;
  const choices = pool.filter((hand) => !(avoid && avoid.hand === hand && avoid.spotKey === spot));
  const source = choices.length ? choices : pool;
  const hand = source[Math.floor(rng() * source.length)] ?? source[0]!;
  return { hand, spotKey: spot, queue: aged };
}

export type ActionGrade = "correct" | "mix" | "wrong";

/** Same credit as the range trainer: a mix keeps the streak, a miss schedules the hand again. */
export function scoreAnswer(
  cellOk: boolean,
  action?: ActionGrade,
): { ok: boolean; repeat: boolean } {
  if (action == null) return { ok: cellOk, repeat: !cellOk };
  const actionOk = action !== "wrong";
  return { ok: cellOk && actionOk, repeat: !cellOk || action === "wrong" };
}
