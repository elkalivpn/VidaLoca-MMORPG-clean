import type { Card } from './poker-deck';

export enum HandRank {
  HIGH_CARD = 0,
  ONE_PAIR = 1,
  TWO_PAIR = 2,
  THREE_OF_A_KIND = 3,
  STRAIGHT = 4,
  FLUSH = 5,
  FULL_HOUSE = 6,
  FOUR_OF_A_KIND = 7,
  STRAIGHT_FLUSH = 8,
  ROYAL_FLUSH = 9,
}

export const HAND_RANK_NAMES: Record<HandRank, string> = {
  [HandRank.HIGH_CARD]: 'HIGH_CARD',
  [HandRank.ONE_PAIR]: 'ONE_PAIR',
  [HandRank.TWO_PAIR]: 'TWO_PAIR',
  [HandRank.THREE_OF_A_KIND]: 'THREE_OF_A_KIND',
  [HandRank.STRAIGHT]: 'STRAIGHT',
  [HandRank.FLUSH]: 'FLUSH',
  [HandRank.FULL_HOUSE]: 'FULL_HOUSE',
  [HandRank.FOUR_OF_A_KIND]: 'FOUR_OF_A_KIND',
  [HandRank.STRAIGHT_FLUSH]: 'STRAIGHT_FLUSH',
  [HandRank.ROYAL_FLUSH]: 'ROYAL_FLUSH',
};

export const HAND_RANK_LABELS_ES: Record<HandRank, string> = {
  [HandRank.HIGH_CARD]: 'Carta Alta',
  [HandRank.ONE_PAIR]: 'Pareja',
  [HandRank.TWO_PAIR]: 'Doble Pareja',
  [HandRank.THREE_OF_A_KIND]: 'Trío',
  [HandRank.STRAIGHT]: 'Escalera',
  [HandRank.FLUSH]: 'Color',
  [HandRank.FULL_HOUSE]: 'Full House',
  [HandRank.FOUR_OF_A_KIND]: 'Póker',
  [HandRank.STRAIGHT_FLUSH]: 'Escalera de Color',
  [HandRank.ROYAL_FLUSH]: 'Escalera Real',
};

export interface HandValue {
  rank: HandRank;
  name: string;
  labelEs: string;
  /** Exact lexicographical tiebreaker tuple: [rank, ...tiebreakers] */
  score: number[];
  bestCards: Card[];
}

function getStraightHighCard(ranksDesc: number[]): number | null {
  // Assumes 5 ranks sorted descending
  const unique = Array.from(new Set(ranksDesc));
  if (unique.length !== 5) {
    return null;
  }
  // Standard straight: e.g. 9-8-7-6-5
  if (unique[0] - unique[4] === 4) {
    return unique[0];
  }
  // Wheel straight: A-5-4-3-2
  if (
    unique[0] === 14 &&
    unique[1] === 5 &&
    unique[2] === 4 &&
    unique[3] === 3 &&
    unique[4] === 2
  ) {
    return 5;
  }
  return null;
}

/**
 * Evaluates an exact 5-card Texas Hold'em hand.
 */
export function evaluateFiveCards(cards: Card[]): HandValue {
  if (cards.length !== 5) {
    throw new Error(
      `evaluateFiveCards requires exactly 5 cards, got ${cards.length}`,
    );
  }

  const sortedCards = [...cards].sort((a, b) => b.rank - a.rank);
  const ranksDesc = sortedCards.map((c) => c.rank);
  const isFlush = sortedCards.every((c) => c.suit === sortedCards[0].suit);
  const straightHigh = getStraightHighCard(ranksDesc);

  const countMap = new Map<number, number>();
  for (const r of ranksDesc) {
    countMap.set(r, (countMap.get(r) ?? 0) + 1);
  }

  // Sort groups by frequency desc, then rank desc
  const groups = Array.from(countMap.entries()).sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return b[0] - a[0];
  });

  let rank: HandRank;
  let score: number[];

  if (isFlush && straightHigh !== null) {
    if (straightHigh === 14) {
      rank = HandRank.ROYAL_FLUSH;
      score = [rank, 14];
    } else {
      rank = HandRank.STRAIGHT_FLUSH;
      score = [rank, straightHigh];
    }
  } else if (groups[0][1] === 4) {
    rank = HandRank.FOUR_OF_A_KIND;
    score = [rank, groups[0][0], groups[1][0]];
  } else if (groups[0][1] === 3 && groups[1][1] === 2) {
    rank = HandRank.FULL_HOUSE;
    score = [rank, groups[0][0], groups[1][0]];
  } else if (isFlush) {
    rank = HandRank.FLUSH;
    score = [rank, ...ranksDesc];
  } else if (straightHigh !== null) {
    rank = HandRank.STRAIGHT;
    score = [rank, straightHigh];
  } else if (groups[0][1] === 3) {
    rank = HandRank.THREE_OF_A_KIND;
    const kickers = groups
      .slice(1)
      .map((g) => g[0])
      .sort((a, b) => b - a);
    score = [rank, groups[0][0], ...kickers];
  } else if (groups[0][1] === 2 && groups[1][1] === 2) {
    rank = HandRank.TWO_PAIR;
    const highPair = Math.max(groups[0][0], groups[1][0]);
    const lowPair = Math.min(groups[0][0], groups[1][0]);
    const kicker = groups[2][0];
    score = [rank, highPair, lowPair, kicker];
  } else if (groups[0][1] === 2) {
    rank = HandRank.ONE_PAIR;
    const kickers = groups
      .slice(1)
      .map((g) => g[0])
      .sort((a, b) => b - a);
    score = [rank, groups[0][0], ...kickers];
  } else {
    rank = HandRank.HIGH_CARD;
    score = [rank, ...ranksDesc];
  }

  // Reorder bestCards so wheel straight displays 5-4-3-2-A nicely
  const bestCards =
    (rank === HandRank.STRAIGHT || rank === HandRank.STRAIGHT_FLUSH) &&
    straightHigh === 5
      ? [...sortedCards.slice(1), sortedCards[0]]
      : sortedCards;

  return {
    rank,
    name: HAND_RANK_NAMES[rank],
    labelEs: HAND_RANK_LABELS_ES[rank],
    score,
    bestCards,
  };
}

/**
 * Compares two HandValues.
 * Returns 1 if a > b, -1 if a < b, 0 if exact tie (split pot).
 */
export function compareHandValues(a: HandValue, b: HandValue): number {
  const len = Math.max(a.score.length, b.score.length);
  for (let i = 0; i < len; i++) {
    const va = a.score[i] ?? 0;
    const vb = b.score[i] ?? 0;
    if (va !== vb) {
      return va > vb ? 1 : -1;
    }
  }
  return 0;
}

/**
 * Evaluates the best 5-card Texas Hold'em hand from 5, 6, or 7 cards.
 * Checks all C(n, 5) combinations (all 21 combinations for 7 cards).
 */
export function evaluateHand(cards: Card[]): HandValue {
  if (cards.length < 5 || cards.length > 7) {
    throw new Error(
      `evaluateHand requires between 5 and 7 cards, got ${cards.length}`,
    );
  }
  if (cards.length === 5) {
    return evaluateFiveCards(cards);
  }

  let best: HandValue | null = null;
  const n = cards.length;
  const chosen: Card[] = [];

  const combine = (startIdx: number) => {
    if (chosen.length === 5) {
      const value = evaluateFiveCards(chosen);
      if (!best || compareHandValues(value, best) > 0) {
        best = value;
      }
      return;
    }
    const remainingNeeded = 5 - chosen.length;
    for (let i = startIdx; i <= n - remainingNeeded; i++) {
      chosen.push(cards[i]);
      combine(i + 1);
      chosen.pop();
    }
  };

  combine(0);
  return best!;
}
