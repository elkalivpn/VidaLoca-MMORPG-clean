import { randomInt } from 'crypto';

export type CardSuit = 'S' | 'H' | 'D' | 'C';
export type CardRank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;

export interface Card {
  rank: CardRank;
  suit: CardSuit;
  code: string;
}

export const CARD_SUITS: readonly CardSuit[] = ['S', 'H', 'D', 'C'] as const;
export const CARD_RANKS: readonly CardRank[] = [
  2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14,
] as const;

const RANK_TO_CODE: Record<CardRank, string> = {
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: 'T',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
};

const SUIT_TO_SYMBOL: Record<CardSuit, string> = {
  S: '♠',
  H: '♥',
  D: '♦',
  C: '♣',
};

export function createStandardDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of CARD_SUITS) {
    for (const rank of CARD_RANKS) {
      deck.push({
        rank,
        suit,
        code: `${RANK_TO_CODE[rank]}${suit}`,
      });
    }
  }
  return deck;
}

/**
 * Generates a cryptographically shuffled 52-card deck using ONLY Node.js
 * crypto.randomInt CSPRNG (Fisher-Yates shuffle).
 */
export function createShuffledDeck(): Card[] {
  const deck = createStandardDeck();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  return deck;
}

/**
 * Draws `count` cards from the top of the deck, mutating the deck array.
 * Throws if `count` is invalid or the deck does not have enough cards.
 */
export function drawCards(deck: Card[], count: number): Card[] {
  if (!Number.isInteger(count) || count < 0) {
    throw new Error(`Invalid draw count: ${count}`);
  }
  if (count === 0) {
    return [];
  }
  if (deck.length < count) {
    throw new Error(
      `Insufficient cards in deck: requested ${count}, available ${deck.length}`,
    );
  }
  return deck.splice(0, count);
}

export function formatCardDisplay(card: Card): string {
  const rankLabel = card.rank === 10 ? '10' : RANK_TO_CODE[card.rank];
  return `${rankLabel}${SUIT_TO_SYMBOL[card.suit]}`;
}
