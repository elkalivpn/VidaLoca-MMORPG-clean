import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Currency, Prisma, TransactionType } from '@prisma/client';
import { randomInt, randomUUID } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AntiCheatService } from '../../security/anti-cheat.service';
import {
  CreatePokerTournamentDto,
  PokerAction,
  PokerActionDto,
} from './dto/poker.dto';
import { Card, createShuffledDeck, drawCards } from './poker-deck';
import {
  compareHandValues,
  evaluateHand,
  HandRank,
  HandValue,
} from './poker-hand-evaluator';

export type PokerTournamentStatus =
  'WAITING' | 'IN_PROGRESS' | 'FINISHED' | 'CANCELLED';

export type PokerPhase =
  'WAITING' | 'PREFLOP' | 'FLOP' | 'TURN' | 'RIVER' | 'SHOWDOWN' | 'FINISHED';

export const POKER_COMPLIANCE = {
  prizeType: 'VIRTUAL_VIDACOINS_AND_COSMETICS' as const,
  cashoutAllowed: false as const,
  legalNotice:
    'Premios exclusivamente en VidaCoins virtuales y títulos cosméticos no retirables ni canjeables por dinero real.',
};

const TROPHY_TITLES = [
  "Campeón Hold'em Madrid",
  'Tiburón de Puerto Banús',
  'Rey del Paño Nocturno',
  'As de la Castellana',
  'Leyenda de Chueca High Roller',
  'Crupier de Oro Ibérico',
] as const;

const BOT_NAMES = [
  '[BOT] El Crupier',
  '[BOT] La Reina Roja',
  '[BOT] As de Picas',
  '[BOT] Don Farol',
  '[BOT] Sombra Madrid',
  '[BOT] Tiburón IA',
] as const;

const DEFAULT_STARTING_STACK = 1500;
const BASE_BIG_BLIND = 50;
const HANDS_PER_BLIND_LEVEL = 3;
const MAX_BLIND_TIER = 6;
const MAX_BOT_LOOP_ITERATIONS = 500;

export interface PokerPlayerState {
  entryId: string;
  seatNumber: number;
  playerId: string | null;
  userId: string | null;
  displayName: string;
  isBot: boolean;
  chipStack: number;
  currentBet: number;
  totalHandBet: number;
  folded: boolean;
  allIn: boolean;
  eliminated: boolean;
  placement: number | null;
  lastAction: string | null;
  /** SERVER-ONLY: Always redacted to null for opponents until showdown. */
  holeCards: Card[];
  hasActedThisStreet: boolean;
}

export interface RedactedPokerPlayerState extends Omit<
  PokerPlayerState,
  'holeCards'
> {
  holeCards: Card[] | null;
}

export interface PokerSidePot {
  amount: number;
  eligibleEntryIds: string[];
}

export interface PokerShowdownWinner {
  entryId: string;
  displayName: string;
  isBot: boolean;
  amountWon: number;
  handRank: number;
  handName: string;
  handLabelEs: string;
  bestCards: Card[];
  holeCards: Card[] | null;
  potIndex: number;
}

export interface PokerShowdownRevealedHand {
  entryId: string;
  displayName: string;
  holeCards: Card[];
  handRank: number;
  handName: string;
  handLabelEs: string;
  bestCards: Card[];
}

export interface PokerShowdownResult {
  handNumber: number;
  reason: 'SHOWDOWN' | 'LAST_STANDING';
  communityCards: Card[];
  winners: PokerShowdownWinner[];
  revealedHands: PokerShowdownRevealedHand[];
}

export interface PokerActionLogEntry {
  handNumber: number;
  phase: PokerPhase;
  seatNumber: number;
  displayName: string;
  action: string;
  amount: number;
}

export interface PokerGameState {
  phase: PokerPhase;
  handNumber: number;
  dealerSeat: number;
  smallBlindSeat: number | null;
  bigBlindSeat: number | null;
  activeSeat: number | null;
  smallBlind: number;
  bigBlind: number;
  minRaise: number;
  currentBet: number;
  pot: number;
  /** SERVER-ONLY: NEVER serialized in API responses. */
  deck: Card[];
  communityCards: Card[];
  seats: PokerPlayerState[];
  lastShowdown: PokerShowdownResult | null;
  actionHistory: PokerActionLogEntry[];
  updatedAt: string;
}

export interface RedactedPokerGameState {
  phase: PokerPhase;
  handNumber: number;
  dealerSeat: number;
  smallBlindSeat: number | null;
  bigBlindSeat: number | null;
  activeSeat: number | null;
  smallBlind: number;
  bigBlind: number;
  minRaise: number;
  currentBet: number;
  pot: number;
  communityCards: Card[];
  seats: RedactedPokerPlayerState[];
  lastShowdown: PokerShowdownResult | null;
  actionHistory: PokerActionLogEntry[];
  updatedAt: string;
}

export interface PokerTournamentEntryRow {
  id: string;
  tournamentId: string;
  playerId: string | null;
  seatNumber: number;
  displayName: string;
  isBot: boolean;
  chipStack: number;
  placement: number | null;
  prizeAwarded: number;
  trophyTitle: string | null;
  eliminatedAt: Date | null;
  createdAt: Date;
  player?: {
    id: string;
    userId: string;
    displayName: string;
  } | null;
}

export interface PokerTournamentRow {
  id: string;
  name: string;
  status: PokerTournamentStatus;
  buyInVidaCoins: number;
  maxPlayers: number;
  startingStack: number;
  prizePool: number;
  createdByPlayerId: string;
  winnerPlayerId: string | null;
  winnerTrophyTitle: string | null;
  gameState: unknown;
  startedAt: Date | null;
  finishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  entries?: PokerTournamentEntryRow[];
}

interface PokerDbDelegate<TRow> {
  findMany: (args?: Record<string, unknown>) => Promise<TRow[]>;
  findUnique: (args: Record<string, unknown>) => Promise<TRow | null>;
  create: (args: Record<string, unknown>) => Promise<TRow>;
  update: (args: Record<string, unknown>) => Promise<TRow>;
  updateMany: (args: Record<string, unknown>) => Promise<{ count: number }>;
  deleteMany: (args: Record<string, unknown>) => Promise<{ count: number }>;
}

interface PokerDbClient {
  pokerTournament: PokerDbDelegate<PokerTournamentRow>;
  pokerTournamentEntry: PokerDbDelegate<PokerTournamentEntryRow>;
}

function asPokerDb(
  client: Prisma.TransactionClient | PrismaService,
): PokerDbClient {
  return client as unknown as PokerDbClient;
}

export function computeBlinds(handNumber: number): { sb: number; bb: number } {
  const tier = Math.min(
    MAX_BLIND_TIER,
    Math.floor(Math.max(0, handNumber - 1) / HANDS_PER_BLIND_LEVEL),
  );
  const bb = BASE_BIG_BLIND * Math.pow(2, tier);
  const sb = Math.floor(bb / 2);
  return { sb, bb };
}

export function computeSidePots(seats: PokerPlayerState[]): PokerSidePot[] {
  const contributors = seats.filter((s) => s.totalHandBet > 0);
  if (contributors.length === 0) {
    return [];
  }

  const levels = Array.from(
    new Set(contributors.map((s) => s.totalHandBet)),
  ).sort((a, b) => a - b);

  const pots: PokerSidePot[] = [];
  let prevLevel = 0;

  for (const level of levels) {
    const diff = level - prevLevel;
    if (diff <= 0) continue;
    const atLevel = contributors.filter((s) => s.totalHandBet >= level);
    const amount = diff * atLevel.length;
    const eligibleEntryIds = atLevel
      .filter((s) => !s.folded)
      .map((s) => s.entryId);

    if (eligibleEntryIds.length === 0 && pots.length > 0) {
      pots[pots.length - 1].amount += amount;
    } else {
      pots.push({ amount, eligibleEntryIds });
    }
    prevLevel = level;
  }

  return pots;
}

function pickTrophyTitle(buyInVidaCoins: number): string {
  if (buyInVidaCoins >= 1000) {
    return 'Tiburón de Puerto Banús';
  }
  return TROPHY_TITLES[randomInt(0, TROPHY_TITLES.length)];
}

@Injectable()
export class PokerService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly antiCheat?: AntiCheatService,
  ) {}

  private assertNotJailed(jailUntil?: Date | null): void {
    if (jailUntil && new Date(jailUntil).getTime() > Date.now()) {
      const remainingSec = Math.ceil(
        (new Date(jailUntil).getTime() - Date.now()) / 1000,
      );
      throw new ForbiddenException(
        `Estás en el calabozo (${remainingSec}s restantes). No puedes entrar a las mesas de póker ahora.`,
      );
    }
  }

  private getActiveSeatsSorted(state: PokerGameState): PokerPlayerState[] {
    return state.seats
      .filter((s) => !s.eliminated)
      .sort((a, b) => a.seatNumber - b.seatNumber);
  }

  private findNextSeat(
    seats: PokerPlayerState[],
    fromSeatNumber: number,
    predicate: (seat: PokerPlayerState) => boolean,
  ): PokerPlayerState | null {
    const sorted = [...seats].sort((a, b) => a.seatNumber - b.seatNumber);
    if (sorted.length === 0) return null;

    // Look strictly clockwise after fromSeatNumber
    for (const seat of sorted) {
      if (seat.seatNumber > fromSeatNumber && predicate(seat)) {
        return seat;
      }
    }
    for (const seat of sorted) {
      if (seat.seatNumber <= fromSeatNumber && predicate(seat)) {
        return seat;
      }
    }
    return null;
  }

  private buildInitialGameState(
    entries: PokerTournamentEntryRow[],
    startingStack: number,
  ): PokerGameState {
    const seats: PokerPlayerState[] = [...entries]
      .sort((a, b) => a.seatNumber - b.seatNumber)
      .map((entry) => ({
        entryId: entry.id,
        seatNumber: entry.seatNumber,
        playerId: entry.playerId,
        userId: entry.isBot ? null : (entry.player?.userId ?? null),
        displayName: entry.displayName,
        isBot: entry.isBot,
        chipStack: entry.chipStack || startingStack,
        currentBet: 0,
        totalHandBet: 0,
        folded: false,
        allIn: false,
        eliminated: entry.placement !== null,
        placement: entry.placement,
        lastAction: null,
        holeCards: [],
        hasActedThisStreet: false,
      }));

    return {
      phase: 'WAITING',
      handNumber: 0,
      dealerSeat: seats[0]?.seatNumber ?? 0,
      smallBlindSeat: null,
      bigBlindSeat: null,
      activeSeat: null,
      smallBlind: 25,
      bigBlind: 50,
      minRaise: 50,
      currentBet: 0,
      pot: 0,
      deck: [],
      communityCards: [],
      seats,
      lastShowdown: null,
      actionHistory: [],
      updatedAt: new Date().toISOString(),
    };
  }

  private recordAction(
    state: PokerGameState,
    seat: PokerPlayerState,
    action: string,
    amount = 0,
  ): void {
    state.actionHistory.push({
      handNumber: state.handNumber,
      phase: state.phase,
      seatNumber: seat.seatNumber,
      displayName: seat.displayName,
      action,
      amount,
    });
    if (state.actionHistory.length > 40) {
      state.actionHistory.splice(0, state.actionHistory.length - 40);
    }
  }

  private postBlind(
    state: PokerGameState,
    seat: PokerPlayerState,
    blindAmount: number,
    label: 'SB' | 'BB',
  ): void {
    const paid = Math.min(blindAmount, seat.chipStack);
    seat.chipStack -= paid;
    seat.currentBet += paid;
    seat.totalHandBet += paid;
    state.pot += paid;
    if (seat.chipStack === 0) {
      seat.allIn = true;
    }
    seat.lastAction = `${label} ${paid}`;
    this.recordAction(state, seat, label, paid);
  }

  private startNewHand(state: PokerGameState, isFirstHand: boolean): void {
    const alive = this.getActiveSeatsSorted(state).filter(
      (s) => s.chipStack > 0,
    );
    if (alive.length < 2) {
      state.phase = 'FINISHED';
      state.activeSeat = null;
      return;
    }

    state.handNumber += 1;
    const { sb, bb } = computeBlinds(state.handNumber);
    state.smallBlind = sb;
    state.bigBlind = bb;
    state.minRaise = bb;
    state.currentBet = 0;
    state.pot = 0;
    state.communityCards = [];
    state.deck = createShuffledDeck();
    state.phase = 'PREFLOP';

    // Reset per-hand fields
    for (const seat of state.seats) {
      seat.currentBet = 0;
      seat.totalHandBet = 0;
      seat.folded = seat.eliminated || seat.chipStack <= 0;
      seat.allIn = false;
      seat.holeCards = [];
      seat.hasActedThisStreet = false;
      seat.lastAction = seat.eliminated ? 'OUT' : null;
    }

    // Advance dealer button
    const dealer = isFirstHand
      ? alive[randomInt(0, alive.length)]
      : (this.findNextSeat(
          alive,
          state.dealerSeat,
          (s) => !s.eliminated && s.chipStack > 0,
        ) ?? alive[0]);
    state.dealerSeat = dealer.seatNumber;

    // Assign blinds (heads-up vs multiway)
    let sbSeat: PokerPlayerState;
    let bbSeat: PokerPlayerState;
    if (alive.length === 2) {
      sbSeat = dealer;
      bbSeat = this.findNextSeat(alive, dealer.seatNumber, () => true)!;
    } else {
      sbSeat = this.findNextSeat(alive, dealer.seatNumber, () => true)!;
      bbSeat = this.findNextSeat(alive, sbSeat.seatNumber, () => true)!;
    }

    state.smallBlindSeat = sbSeat.seatNumber;
    state.bigBlindSeat = bbSeat.seatNumber;

    this.postBlind(state, sbSeat, sb, 'SB');
    this.postBlind(state, bbSeat, bb, 'BB');

    state.currentBet = Math.max(sbSeat.currentBet, bbSeat.currentBet);
    state.minRaise = bb;

    // Deal 2 hole cards to each active seat clockwise from SB
    const dealOrder: PokerPlayerState[] = [];
    let cursor = sbSeat;
    for (let i = 0; i < alive.length; i++) {
      dealOrder.push(cursor);
      const next = this.findNextSeat(alive, cursor.seatNumber, () => true);
      if (!next) break;
      cursor = next;
    }
    for (let round = 0; round < 2; round++) {
      for (const seat of dealOrder) {
        const [card] = drawCards(state.deck, 1);
        seat.holeCards.push(card);
      }
    }

    // First to act preflop: UTG (next after BB) who can act
    const firstActor = this.findNextSeat(
      state.seats,
      bbSeat.seatNumber,
      (s) => !s.eliminated && !s.folded && !s.allIn,
    );

    if (!firstActor) {
      // Everyone is already all-in from blinds
      this.runOutToShowdown(state);
    } else {
      state.activeSeat = firstActor.seatNumber;
      const canBet = state.seats.filter(
        (s) => !s.eliminated && !s.folded && !s.allIn,
      );
      if (canBet.length === 1 && canBet[0].currentBet >= state.currentBet) {
        this.runOutToShowdown(state);
      }
    }

    state.updatedAt = new Date().toISOString();
  }

  private eliminateBustedSeats(state: PokerGameState): void {
    const busted = state.seats.filter(
      (s) => !s.eliminated && s.chipStack === 0,
    );
    if (busted.length === 0) return;

    const remainingBefore = state.seats.filter((s) => !s.eliminated).length;
    // Order busted ascending by totalHandBet this hand so smaller stack gets worse placement
    busted.sort((a, b) => {
      if (a.totalHandBet !== b.totalHandBet) {
        return a.totalHandBet - b.totalHandBet;
      }
      return a.seatNumber - b.seatNumber;
    });

    let nextPlacement = remainingBefore;
    for (const seat of busted) {
      seat.eliminated = true;
      seat.folded = true;
      seat.allIn = false;
      seat.placement = nextPlacement;
      seat.lastAction = 'OUT';
      nextPlacement -= 1;
    }

    const survivors = state.seats.filter((s) => !s.eliminated);
    if (survivors.length === 1) {
      survivors[0].placement = 1;
      state.phase = 'FINISHED';
      state.activeSeat = null;
    } else if (survivors.length === 0) {
      state.phase = 'FINISHED';
      state.activeSeat = null;
    }
  }

  private resolveShowdown(
    state: PokerGameState,
    reason: 'SHOWDOWN' | 'LAST_STANDING',
  ): void {
    const contenders = state.seats.filter((s) => !s.eliminated && !s.folded);

    // Ensure 5 community cards on real showdown
    if (reason === 'SHOWDOWN') {
      while (state.communityCards.length < 5 && state.deck.length > 0) {
        state.communityCards.push(...drawCards(state.deck, 1));
      }
    }

    const pots = computeSidePots(state.seats);
    const winners: PokerShowdownWinner[] = [];
    const revealedHands: PokerShowdownRevealedHand[] = [];
    const evalCache = new Map<string, HandValue>();

    if (reason === 'SHOWDOWN') {
      for (const seat of contenders) {
        const hv = evaluateHand([...seat.holeCards, ...state.communityCards]);
        evalCache.set(seat.entryId, hv);
        revealedHands.push({
          entryId: seat.entryId,
          displayName: seat.displayName,
          holeCards: seat.holeCards,
          handRank: hv.rank,
          handName: hv.name,
          handLabelEs: hv.labelEs,
          bestCards: hv.bestCards,
        });
      }
    }

    let totalDistributed = 0;

    pots.forEach((pot, potIndex) => {
      const eligible = pot.eligibleEntryIds
        .map((id) => state.seats.find((s) => s.entryId === id))
        .filter((s): s is PokerPlayerState => Boolean(s && !s.folded));

      if (eligible.length === 0) {
        // Fallback: award to first surviving contender
        if (contenders[0]) {
          contenders[0].chipStack += pot.amount;
          totalDistributed += pot.amount;
        }
        return;
      }

      if (reason === 'LAST_STANDING' || eligible.length === 1) {
        const solo = eligible[0];
        solo.chipStack += pot.amount;
        totalDistributed += pot.amount;
        winners.push({
          entryId: solo.entryId,
          displayName: solo.displayName,
          isBot: solo.isBot,
          amountWon: pot.amount,
          handRank:
            reason === 'SHOWDOWN'
              ? (evalCache.get(solo.entryId)?.rank ?? 0)
              : -1,
          handName:
            reason === 'SHOWDOWN'
              ? (evalCache.get(solo.entryId)?.name ?? 'HIGH_CARD')
              : 'UNCONTESTED',
          handLabelEs:
            reason === 'SHOWDOWN'
              ? (evalCache.get(solo.entryId)?.labelEs ?? 'Carta Alta')
              : 'Todos se retiraron',
          bestCards:
            reason === 'SHOWDOWN'
              ? (evalCache.get(solo.entryId)?.bestCards ?? [])
              : [],
          holeCards: reason === 'SHOWDOWN' ? solo.holeCards : null,
          potIndex,
        });
        return;
      }

      // Compare hands to find winners (supports exact split pots)
      let bestVal = evalCache.get(eligible[0].entryId)!;
      let potWinners: PokerPlayerState[] = [eligible[0]];

      for (let i = 1; i < eligible.length; i++) {
        const seat = eligible[i];
        const hv = evalCache.get(seat.entryId)!;
        const cmp = compareHandValues(hv, bestVal);
        if (cmp > 0) {
          bestVal = hv;
          potWinners = [seat];
        } else if (cmp === 0) {
          potWinners.push(seat);
        }
      }

      // Order winners clockwise from after dealer for odd-chip casino rule
      potWinners.sort((a, b) => {
        const distA = (a.seatNumber - state.dealerSeat - 1 + 100) % 100;
        const distB = (b.seatNumber - state.dealerSeat - 1 + 100) % 100;
        return distA - distB;
      });

      const share = Math.floor(pot.amount / potWinners.length);
      let remainder = pot.amount - share * potWinners.length;

      for (const winner of potWinners) {
        const extra = remainder > 0 ? 1 : 0;
        if (remainder > 0) remainder -= 1;
        const wonAmount = share + extra;
        winner.chipStack += wonAmount;
        totalDistributed += wonAmount;
        const hv = evalCache.get(winner.entryId)!;
        winners.push({
          entryId: winner.entryId,
          displayName: winner.displayName,
          isBot: winner.isBot,
          amountWon: wonAmount,
          handRank: hv.rank,
          handName: hv.name,
          handLabelEs: hv.labelEs,
          bestCards: hv.bestCards,
          holeCards: winner.holeCards,
          potIndex,
        });
      }
    });

    // Safety invariant: keep chip total conservative
    state.pot = Math.max(0, state.pot - totalDistributed);
    state.pot = 0;
    state.currentBet = 0;
    state.activeSeat = null;
    state.phase = 'SHOWDOWN';
    state.lastShowdown = {
      handNumber: state.handNumber,
      reason,
      communityCards: [...state.communityCards],
      winners,
      revealedHands,
    };

    for (const seat of state.seats) {
      seat.currentBet = 0;
      seat.hasActedThisStreet = false;
    }

    this.eliminateBustedSeats(state);
    state.updatedAt = new Date().toISOString();
  }

  private runOutToShowdown(state: PokerGameState): void {
    if (state.phase === 'PREFLOP') {
      state.communityCards.push(...drawCards(state.deck, 3));
      state.phase = 'FLOP';
    }
    if (state.phase === 'FLOP') {
      state.communityCards.push(...drawCards(state.deck, 1));
      state.phase = 'TURN';
    }
    if (state.phase === 'TURN') {
      state.communityCards.push(...drawCards(state.deck, 1));
      state.phase = 'RIVER';
    }
    this.resolveShowdown(state, 'SHOWDOWN');
  }

  private advanceStreet(state: PokerGameState): void {
    for (const seat of state.seats) {
      seat.currentBet = 0;
      seat.hasActedThisStreet = false;
    }
    state.currentBet = 0;
    state.minRaise = state.bigBlind;

    if (state.phase === 'PREFLOP') {
      state.communityCards.push(...drawCards(state.deck, 3));
      state.phase = 'FLOP';
    } else if (state.phase === 'FLOP') {
      state.communityCards.push(...drawCards(state.deck, 1));
      state.phase = 'TURN';
    } else if (state.phase === 'TURN') {
      state.communityCards.push(...drawCards(state.deck, 1));
      state.phase = 'RIVER';
    } else if (state.phase === 'RIVER') {
      this.resolveShowdown(state, 'SHOWDOWN');
      return;
    }

    const canAct = state.seats.filter(
      (s) => !s.eliminated && !s.folded && !s.allIn,
    );
    if (canAct.length <= 1) {
      this.runOutToShowdown(state);
      return;
    }

    const firstActor = this.findNextSeat(
      state.seats,
      state.dealerSeat,
      (s) => !s.eliminated && !s.folded && !s.allIn,
    );
    if (!firstActor) {
      this.runOutToShowdown(state);
      return;
    }
    state.activeSeat = firstActor.seatNumber;
    state.updatedAt = new Date().toISOString();
  }

  private isBettingRoundComplete(state: PokerGameState): boolean {
    const canAct = state.seats.filter(
      (s) => !s.eliminated && !s.folded && !s.allIn,
    );
    if (canAct.length === 0) {
      return true;
    }
    if (canAct.length === 1) {
      const lone = canAct[0];
      return lone.hasActedThisStreet && lone.currentBet >= state.currentBet;
    }
    return canAct.every(
      (s) => s.hasActedThisStreet && s.currentBet === state.currentBet,
    );
  }

  private applyActionToState(
    state: PokerGameState,
    seat: PokerPlayerState,
    dto: PokerActionDto,
  ): void {
    const toCall = Math.max(0, state.currentBet - seat.currentBet);

    switch (dto.action) {
      case PokerAction.FOLD: {
        seat.folded = true;
        seat.hasActedThisStreet = true;
        seat.lastAction = 'FOLD';
        this.recordAction(state, seat, 'FOLD', 0);
        break;
      }

      case PokerAction.CHECK: {
        if (toCall > 0) {
          throw new BadRequestException(
            `No puedes pasar: debes igualar ${toCall} fichas o retirarte`,
          );
        }
        seat.hasActedThisStreet = true;
        seat.lastAction = 'CHECK';
        this.recordAction(state, seat, 'CHECK', 0);
        break;
      }

      case PokerAction.CALL: {
        if (toCall <= 0) {
          throw new BadRequestException(
            'No hay apuesta pendiente que igualar; usa CHECK',
          );
        }
        const paid = Math.min(toCall, seat.chipStack);
        seat.chipStack -= paid;
        seat.currentBet += paid;
        seat.totalHandBet += paid;
        state.pot += paid;
        seat.hasActedThisStreet = true;
        if (seat.chipStack === 0) {
          seat.allIn = true;
          seat.lastAction = `ALL_IN ${seat.currentBet}`;
          this.recordAction(state, seat, 'ALL_IN', paid);
        } else {
          seat.lastAction = `CALL ${paid}`;
          this.recordAction(state, seat, 'CALL', paid);
        }
        break;
      }

      case PokerAction.RAISE: {
        if (
          dto.raiseAmount === undefined ||
          !Number.isInteger(dto.raiseAmount)
        ) {
          throw new BadRequestException(
            'Debes indicar un raiseAmount entero válido para subir',
          );
        }
        const maxTotal = seat.currentBet + seat.chipStack;
        if (maxTotal <= state.currentBet) {
          throw new BadRequestException(
            'No tienes suficientes fichas para subir; usa CALL o ALL_IN',
          );
        }
        const minRaiseTo = state.currentBet + state.minRaise;
        const targetBet = dto.raiseAmount;

        if (targetBet < maxTotal && targetBet < minRaiseTo) {
          throw new BadRequestException(
            `La subida mínima es hasta ${minRaiseTo} fichas`,
          );
        }

        const clampedTarget = Math.min(targetBet, maxTotal);
        const committed = clampedTarget - seat.currentBet;
        const raiseBy = clampedTarget - state.currentBet;
        const isFullRaise = raiseBy >= state.minRaise;

        seat.chipStack -= committed;
        seat.currentBet = clampedTarget;
        seat.totalHandBet += committed;
        state.pot += committed;
        seat.hasActedThisStreet = true;

        if (clampedTarget > state.currentBet) {
          state.currentBet = clampedTarget;
          if (isFullRaise) {
            state.minRaise = raiseBy;
            for (const other of state.seats) {
              if (
                other.entryId !== seat.entryId &&
                !other.eliminated &&
                !other.folded &&
                !other.allIn
              ) {
                other.hasActedThisStreet = false;
              }
            }
          }
        }

        if (seat.chipStack === 0) {
          seat.allIn = true;
          seat.lastAction = `ALL_IN ${clampedTarget}`;
          this.recordAction(state, seat, 'ALL_IN', committed);
        } else {
          seat.lastAction = `RAISE ${clampedTarget}`;
          this.recordAction(state, seat, 'RAISE', committed);
        }
        break;
      }

      case PokerAction.ALL_IN: {
        const committed = seat.chipStack;
        if (committed <= 0) {
          throw new BadRequestException('No te quedan fichas para ir All-In');
        }
        const newTotal = seat.currentBet + committed;
        const raiseBy = newTotal - state.currentBet;
        const isFullRaise =
          newTotal > state.currentBet && raiseBy >= state.minRaise;

        seat.chipStack = 0;
        seat.currentBet = newTotal;
        seat.totalHandBet += committed;
        state.pot += committed;
        seat.allIn = true;
        seat.hasActedThisStreet = true;
        seat.lastAction = `ALL_IN ${newTotal}`;
        this.recordAction(state, seat, 'ALL_IN', committed);

        if (newTotal > state.currentBet) {
          state.currentBet = newTotal;
          if (isFullRaise) {
            state.minRaise = raiseBy;
            for (const other of state.seats) {
              if (
                other.entryId !== seat.entryId &&
                !other.eliminated &&
                !other.folded &&
                !other.allIn
              ) {
                other.hasActedThisStreet = false;
              }
            }
          }
        }
        break;
      }

      default:
        throw new BadRequestException('Acción de póker no válida');
    }

    // Check immediate uncontested win
    const remaining = state.seats.filter((s) => !s.eliminated && !s.folded);
    if (remaining.length === 1) {
      this.resolveShowdown(state, 'LAST_STANDING');
      return;
    }

    if (this.isBettingRoundComplete(state)) {
      this.advanceStreet(state);
      return;
    }

    const nextActor = this.findNextSeat(
      state.seats,
      seat.seatNumber,
      (s) => !s.eliminated && !s.folded && !s.allIn,
    );
    if (!nextActor) {
      this.runOutToShowdown(state);
      return;
    }
    state.activeSeat = nextActor.seatNumber;
    state.updatedAt = new Date().toISOString();
  }

  private evaluatePreflopStrength(cards: Card[]): number {
    if (cards.length < 2) return 0;
    const [a, b] =
      cards[0].rank >= cards[1].rank
        ? [cards[0], cards[1]]
        : [cards[1], cards[0]];
    const suited = a.suit === b.suit;
    const gap = a.rank - b.rank;

    if (a.rank === b.rank) {
      // Pocket pairs: 22 -> 0.55, AA -> 1.0
      return Math.min(1, 0.5 + (a.rank - 2) * 0.042);
    }

    let score = (a.rank / 14) * 0.45 + (b.rank / 14) * 0.25;
    if (suited) score += 0.1;
    if (gap === 1) score += 0.08;
    else if (gap === 2) score += 0.04;
    if (a.rank === 14 && b.rank >= 10) score += 0.12;
    return Math.min(0.95, score);
  }

  private decideBotAction(
    state: PokerGameState,
    bot: PokerPlayerState,
  ): PokerActionDto {
    const toCall = Math.max(0, state.currentBet - bot.currentBet);
    const roll = randomInt(0, 100);
    let strength = 0.25;

    if (state.phase === 'PREFLOP') {
      strength = this.evaluatePreflopStrength(bot.holeCards);
    } else if (state.communityCards.length >= 3 && bot.holeCards.length === 2) {
      const hv = evaluateHand([...bot.holeCards, ...state.communityCards]);
      strength = Math.min(1, 0.2 + hv.rank * 0.16);
      if (
        hv.rank === HandRank.HIGH_CARD &&
        Math.max(bot.holeCards[0].rank, bot.holeCards[1].rank) >= 13
      ) {
        strength = 0.34;
      }
    }

    const canRaise = bot.chipStack + bot.currentBet > state.currentBet;
    const minRaiseTo = state.currentBet + state.minRaise;
    const maxTotal = bot.currentBet + bot.chipStack;

    if (toCall === 0) {
      if (
        canRaise &&
        ((strength >= 0.72 && roll < 65) ||
          (strength >= 0.5 && roll < 22) ||
          roll < 8)
      ) {
        const target = Math.min(
          maxTotal,
          Math.max(minRaiseTo, state.bigBlind * (strength >= 0.75 ? 3 : 2)),
        );
        if (target >= maxTotal) {
          return { action: PokerAction.ALL_IN };
        }
        return { action: PokerAction.RAISE, raiseAmount: target };
      }
      return { action: PokerAction.CHECK };
    }

    const potOdds = toCall / Math.max(1, state.pot + toCall);
    const stackRatio = toCall / Math.max(1, bot.chipStack);

    // Very strong hand: raise or go all-in
    if (strength >= 0.78 && canRaise) {
      if (roll < 35 || stackRatio > 0.65) {
        return { action: PokerAction.ALL_IN };
      }
      const target = Math.min(
        maxTotal,
        Math.max(minRaiseTo, state.currentBet + state.minRaise * 2),
      );
      return { action: PokerAction.RAISE, raiseAmount: target };
    }

    // Playable hand
    if (strength >= 0.52 || (potOdds < 0.28 && strength >= 0.32)) {
      if (toCall >= bot.chipStack) {
        return strength >= 0.55 || roll < 40
          ? { action: PokerAction.ALL_IN }
          : { action: PokerAction.FOLD };
      }
      return { action: PokerAction.CALL };
    }

    // Occasional loose call or bluff on small bets
    if (stackRatio <= 0.15 && roll < 30) {
      return { action: PokerAction.CALL };
    }

    return { action: PokerAction.FOLD };
  }

  private runBotTurns(state: PokerGameState): void {
    let iterations = 0;
    while (iterations < MAX_BOT_LOOP_ITERATIONS) {
      iterations += 1;

      if (state.phase === 'FINISHED') {
        return;
      }

      if (state.phase === 'SHOWDOWN') {
        // If no human players remain alive, auto-resolve remaining bot-vs-bot hands
        const aliveHumans = state.seats.filter(
          (s) => !s.eliminated && !s.isBot && s.chipStack > 0,
        );
        if (aliveHumans.length === 0) {
          this.startNewHand(state, false);
          continue;
        }
        return;
      }

      if (state.activeSeat === null) {
        return;
      }

      const active = state.seats.find((s) => s.seatNumber === state.activeSeat);
      if (
        !active ||
        !active.isBot ||
        active.eliminated ||
        active.folded ||
        active.allIn
      ) {
        return;
      }

      const botDecision = this.decideBotAction(state, active);
      this.applyActionToState(state, active, botDecision);
    }
  }

  private async syncEntriesAndFinalizeIfFinished(
    tx: Prisma.TransactionClient,
    tournament: PokerTournamentRow,
    state: PokerGameState,
  ): Promise<PokerTournamentRow> {
    const db = asPokerDb(tx);

    // Sync chipStack and placement back to PokerTournamentEntry rows
    for (const seat of state.seats) {
      await db.pokerTournamentEntry.update({
        where: { id: seat.entryId },
        data: {
          chipStack: seat.chipStack,
          placement: seat.placement,
          ...(seat.eliminated ? { eliminatedAt: new Date() } : {}),
        },
      });
    }

    if (state.phase !== 'FINISHED') {
      return db.pokerTournament.update({
        where: { id: tournament.id },
        data: {
          gameState: state as unknown as Prisma.InputJsonValue,
        },
        include: {
          entries: {
            include: {
              player: { select: { id: true, userId: true, displayName: true } },
            },
            orderBy: { seatNumber: 'asc' },
          },
        },
      });
    }

    // Idempotent atomic transition IN_PROGRESS -> FINISHED
    const championSeat = state.seats.find((s) => s.placement === 1) ?? null;
    const trophyTitle =
      championSeat && !championSeat.isBot
        ? pickTrophyTitle(tournament.buyInVidaCoins)
        : null;

    const locked = await db.pokerTournament.updateMany({
      where: { id: tournament.id, status: 'IN_PROGRESS' },
      data: {
        status: 'FINISHED',
        winnerPlayerId:
          championSeat && !championSeat.isBot ? championSeat.playerId : null,
        winnerTrophyTitle: trophyTitle,
        gameState: state as unknown as Prisma.InputJsonValue,
        finishedAt: new Date(),
      },
    });

    if (locked.count === 1) {
      // ANTI-MINT INVARIANT:
      // prizePool is strictly the sum of REAL HUMAN buy-ins.
      // Bots NEVER receive real VidaCoins, and total payouts never exceed prizePool.
      const humanCount = state.seats.filter((s) => !s.isBot).length;
      const prizePool = Math.max(0, tournament.prizePool);
      const payoutPlan: Array<{ placement: number; amount: number }> = [];

      if (humanCount >= 4) {
        const firstPrize = Math.floor(prizePool * 0.7);
        const secondPrize = Math.max(0, prizePool - firstPrize);
        payoutPlan.push({ placement: 1, amount: firstPrize });
        payoutPlan.push({ placement: 2, amount: secondPrize });
      } else {
        payoutPlan.push({ placement: 1, amount: prizePool });
      }

      let awardedTotal = 0;
      for (const plan of payoutPlan) {
        const seat = state.seats.find((s) => s.placement === plan.placement);
        if (!seat || seat.isBot || !seat.playerId) continue;

        const cappedAmount = Math.min(plan.amount, prizePool - awardedTotal);
        if (cappedAmount <= 0) continue;

        awardedTotal += cappedAmount;
        await tx.player.update({
          where: { id: seat.playerId },
          data: { vidaCoins: { increment: cappedAmount } },
        });
        await tx.transactionLog.create({
          data: {
            playerId: seat.playerId,
            type: TransactionType.EARN,
            amount: cappedAmount,
            currency: Currency.VIDACOIN,
            reason: 'POKER:TOURNAMENT_PRIZE',
            reference: `${tournament.id}:PLACE_${plan.placement}`,
          },
        });
        await db.pokerTournamentEntry.update({
          where: { id: seat.entryId },
          data: {
            prizeAwarded: cappedAmount,
            ...(plan.placement === 1 && trophyTitle ? { trophyTitle } : {}),
          },
        });
      }
    }

    const updated = await db.pokerTournament.findUnique({
      where: { id: tournament.id },
      include: {
        entries: {
          include: {
            player: { select: { id: true, userId: true, displayName: true } },
          },
          orderBy: { seatNumber: 'asc' },
        },
      },
    });
    return updated!;
  }

  /**
   * CRITICAL SECURITY PROJECTION:
   * Strictly strips `deck` and redacts every opponent's `holeCards` to `null`
   * unless `phase === 'SHOWDOWN'`, `lastShowdown.reason === 'SHOWDOWN'`, and
   * the opponent did not fold.
   */
  public sanitizeGameState(
    state: PokerGameState | null,
    viewerUserId: string,
  ): RedactedPokerGameState | null {
    if (!state) return null;

    const isRealShowdown =
      state.phase === 'SHOWDOWN' && state.lastShowdown?.reason === 'SHOWDOWN';

    const seats: RedactedPokerPlayerState[] = state.seats.map((seat) => {
      const isSelf = seat.userId !== null && seat.userId === viewerUserId;
      const canReveal = isSelf || (isRealShowdown && !seat.folded);
      return {
        entryId: seat.entryId,
        seatNumber: seat.seatNumber,
        playerId: seat.playerId,
        userId: seat.userId,
        displayName: seat.displayName,
        isBot: seat.isBot,
        chipStack: seat.chipStack,
        currentBet: seat.currentBet,
        totalHandBet: seat.totalHandBet,
        folded: seat.folded,
        allIn: seat.allIn,
        eliminated: seat.eliminated,
        placement: seat.placement,
        lastAction: seat.lastAction,
        hasActedThisStreet: seat.hasActedThisStreet,
        holeCards: canReveal ? seat.holeCards.map((c) => ({ ...c })) : null,
      };
    });

    return {
      phase: state.phase,
      handNumber: state.handNumber,
      dealerSeat: state.dealerSeat,
      smallBlindSeat: state.smallBlindSeat,
      bigBlindSeat: state.bigBlindSeat,
      activeSeat: state.activeSeat,
      smallBlind: state.smallBlind,
      bigBlind: state.bigBlind,
      minRaise: state.minRaise,
      currentBet: state.currentBet,
      pot: state.pot,
      communityCards: state.communityCards.map((c) => ({ ...c })),
      seats,
      lastShowdown: state.lastShowdown,
      actionHistory: state.actionHistory,
      updatedAt: state.updatedAt,
    };
  }

  private formatTournamentResponse(
    tournament: PokerTournamentRow,
    viewerUserId: string,
  ) {
    const entries = tournament.entries ?? [];
    const viewerEntry =
      entries.find((e) => !e.isBot && e.player?.userId === viewerUserId) ??
      null;
    const rawState = (tournament.gameState as PokerGameState | null) ?? null;
    const state = this.sanitizeGameState(rawState, viewerUserId);

    const activeSeatInfo =
      state && state.activeSeat !== null
        ? (state.seats.find((s) => s.seatNumber === state.activeSeat) ?? null)
        : null;
    const isMyTurn = Boolean(
      tournament.status === 'IN_PROGRESS' &&
      activeSeatInfo &&
      activeSeatInfo.userId === viewerUserId &&
      state &&
      ['PREFLOP', 'FLOP', 'TURN', 'RIVER'].includes(state.phase),
    );

    const mySeat = state?.seats.find((s) => s.userId === viewerUserId) ?? null;
    const toCall =
      mySeat && state ? Math.max(0, state.currentBet - mySeat.currentBet) : 0;
    const minRaiseTo = state ? state.currentBet + state.minRaise : 0;

    return {
      ...POKER_COMPLIANCE,
      tournament: {
        id: tournament.id,
        name: tournament.name,
        status: tournament.status,
        buyInVidaCoins: tournament.buyInVidaCoins,
        maxPlayers: tournament.maxPlayers,
        startingStack: tournament.startingStack,
        prizePool: tournament.prizePool,
        createdByPlayerId: tournament.createdByPlayerId,
        winnerPlayerId: tournament.winnerPlayerId,
        winnerTrophyTitle: tournament.winnerTrophyTitle,
        playerCount: entries.length,
        humanCount: entries.filter((e) => !e.isBot).length,
        botCount: entries.filter((e) => e.isBot).length,
        startedAt: tournament.startedAt,
        finishedAt: tournament.finishedAt,
        createdAt: tournament.createdAt,
        entries: entries.map((e) => ({
          id: e.id,
          playerId: e.playerId,
          seatNumber: e.seatNumber,
          displayName: e.displayName,
          isBot: e.isBot,
          chipStack: e.chipStack,
          placement: e.placement,
          prizeAwarded: e.prizeAwarded,
          trophyTitle: e.trophyTitle,
        })),
      },
      viewer: {
        isSeated: Boolean(viewerEntry),
        entryId: viewerEntry?.id ?? null,
        isCreator: Boolean(
          viewerEntry && viewerEntry.playerId === tournament.createdByPlayerId,
        ),
        isMyTurn,
        toCall,
        minRaiseTo,
        canCheck: isMyTurn && toCall === 0,
        canCall: isMyTurn && toCall > 0,
        canRaise:
          isMyTurn &&
          Boolean(mySeat) &&
          mySeat!.currentBet + mySeat!.chipStack > (state?.currentBet ?? 0),
      },
      gameState: state,
    };
  }

  async listTables(userId: string) {
    const db = asPokerDb(this.prisma);
    const tables = await db.pokerTournament.findMany({
      where: { status: { in: ['WAITING', 'IN_PROGRESS', 'FINISHED'] } },
      include: {
        entries: {
          include: {
            player: { select: { id: true, userId: true, displayName: true } },
          },
          orderBy: { seatNumber: 'asc' },
        },
      },
      orderBy: [{ createdAt: 'desc' }],
      take: 25,
    });

    return {
      ...POKER_COMPLIANCE,
      tables: tables.map((t) => {
        const entries = t.entries ?? [];
        const isJoined = entries.some(
          (e) => !e.isBot && e.player?.userId === userId,
        );
        return {
          id: t.id,
          name: t.name,
          status: t.status,
          buyInVidaCoins: t.buyInVidaCoins,
          maxPlayers: t.maxPlayers,
          startingStack: t.startingStack,
          prizePool: t.prizePool,
          playerCount: entries.length,
          humanCount: entries.filter((e) => !e.isBot).length,
          botCount: entries.filter((e) => e.isBot).length,
          winnerTrophyTitle: t.winnerTrophyTitle,
          isJoined,
          createdAt: t.createdAt,
        };
      }),
    };
  }

  async createTournament(userId: string, dto: CreatePokerTournamentDto) {
    const buyIn = dto.buyInVidaCoins;
    const maxPlayers = dto.maxPlayers;
    const startingStack = dto.startingStack ?? DEFAULT_STARTING_STACK;

    if (
      !Number.isInteger(buyIn) ||
      (buyIn !== 0 && (buyIn < 50 || buyIn > 10000))
    ) {
      throw new BadRequestException(
        'El buy-in debe ser 0 (Freeroll) o entre 50 y 10.000 VidaCoins',
      );
    }
    if (!Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > 6) {
      throw new BadRequestException(
        'La mesa debe admitir entre 2 y 6 jugadores',
      );
    }
    if (
      !Number.isInteger(startingStack) ||
      startingStack < 500 ||
      startingStack > 10000
    ) {
      throw new BadRequestException(
        'El stack inicial debe ser entre 500 y 10.000 fichas',
      );
    }

    const sanitizedName =
      (dto.name ?? '').trim().slice(0, 60) ||
      (buyIn === 0 ? "Mesa Freeroll Hold'em" : `Mesa Hold'em ${buyIn} VC`);

    return this.prisma.$transaction(async (tx) => {
      const player = await tx.player.findUnique({ where: { userId } });
      if (!player) {
        throw new NotFoundException('Player not found');
      }
      this.assertNotJailed(player.jailUntil);

      if (buyIn > 0) {
        const debited = await tx.player.updateMany({
          where: { id: player.id, vidaCoins: { gte: buyIn } },
          data: { vidaCoins: { decrement: buyIn } },
        });
        if (debited.count === 0) {
          throw new BadRequestException('VidaCoins insuficientes');
        }
      }

      const db = asPokerDb(tx);
      const tournamentId = randomUUID();

      await db.pokerTournament.create({
        data: {
          id: tournamentId,
          name: sanitizedName,
          status: 'WAITING',
          buyInVidaCoins: buyIn,
          maxPlayers,
          startingStack,
          prizePool: buyIn,
          createdByPlayerId: player.id,
          gameState: null,
        },
      });

      await db.pokerTournamentEntry.create({
        data: {
          id: randomUUID(),
          tournamentId,
          playerId: player.id,
          seatNumber: 0,
          displayName: player.displayName,
          isBot: false,
          chipStack: startingStack,
          prizeAwarded: 0,
        },
      });

      if (buyIn > 0) {
        await tx.transactionLog.create({
          data: {
            playerId: player.id,
            type: TransactionType.SPEND,
            amount: buyIn,
            currency: Currency.VIDACOIN,
            reason: 'POKER:TOURNAMENT_BUYIN',
            reference: tournamentId,
          },
        });
      }

      const created = await db.pokerTournament.findUnique({
        where: { id: tournamentId },
        include: {
          entries: {
            include: {
              player: { select: { id: true, userId: true, displayName: true } },
            },
            orderBy: { seatNumber: 'asc' },
          },
        },
      });

      return this.formatTournamentResponse(created!, userId);
    });
  }

  async getTournamentState(userId: string, tournamentId: string) {
    const db = asPokerDb(this.prisma);
    const tournament = await db.pokerTournament.findUnique({
      where: { id: tournamentId },
      include: {
        entries: {
          include: {
            player: { select: { id: true, userId: true, displayName: true } },
          },
          orderBy: { seatNumber: 'asc' },
        },
      },
    });
    if (!tournament) {
      throw new NotFoundException('Torneo de póker no encontrado');
    }
    return this.formatTournamentResponse(tournament, userId);
  }

  async joinTournament(userId: string, tournamentId: string) {
    return this.prisma.$transaction(async (tx) => {
      const player = await tx.player.findUnique({ where: { userId } });
      if (!player) {
        throw new NotFoundException('Player not found');
      }
      this.assertNotJailed(player.jailUntil);

      const db = asPokerDb(tx);
      const tournament = await db.pokerTournament.findUnique({
        where: { id: tournamentId },
        include: {
          entries: {
            include: {
              player: { select: { id: true, userId: true, displayName: true } },
            },
            orderBy: { seatNumber: 'asc' },
          },
        },
      });
      if (!tournament) {
        throw new NotFoundException('Torneo de póker no encontrado');
      }
      if (tournament.status !== 'WAITING') {
        throw new ConflictException('Este torneo ya ha comenzado o finalizado');
      }

      const entries = tournament.entries ?? [];
      if (entries.some((e) => e.playerId === player.id)) {
        throw new ConflictException('Ya estás inscrito en este torneo');
      }
      if (entries.length >= tournament.maxPlayers) {
        throw new ConflictException('La mesa está llena');
      }

      if (tournament.buyInVidaCoins > 0) {
        const debited = await tx.player.updateMany({
          where: {
            id: player.id,
            vidaCoins: { gte: tournament.buyInVidaCoins },
          },
          data: { vidaCoins: { decrement: tournament.buyInVidaCoins } },
        });
        if (debited.count === 0) {
          throw new BadRequestException('VidaCoins insuficientes');
        }
      }

      const takenSeats = new Set(entries.map((e) => e.seatNumber));
      let seatNumber = 0;
      while (takenSeats.has(seatNumber)) seatNumber += 1;

      await db.pokerTournamentEntry.create({
        data: {
          id: randomUUID(),
          tournamentId: tournament.id,
          playerId: player.id,
          seatNumber,
          displayName: player.displayName,
          isBot: false,
          chipStack: tournament.startingStack,
          prizeAwarded: 0,
        },
      });

      if (tournament.buyInVidaCoins > 0) {
        await db.pokerTournament.update({
          where: { id: tournament.id },
          data: { prizePool: tournament.prizePool + tournament.buyInVidaCoins },
        });

        await tx.transactionLog.create({
          data: {
            playerId: player.id,
            type: TransactionType.SPEND,
            amount: tournament.buyInVidaCoins,
            currency: Currency.VIDACOIN,
            reason: 'POKER:TOURNAMENT_BUYIN',
            reference: tournament.id,
          },
        });
      }

      const updated = await db.pokerTournament.findUnique({
        where: { id: tournament.id },
        include: {
          entries: {
            include: {
              player: { select: { id: true, userId: true, displayName: true } },
            },
            orderBy: { seatNumber: 'asc' },
          },
        },
      });
      return this.formatTournamentResponse(updated!, userId);
    });
  }

  async fillWithHouseBots(userId: string, tournamentId: string) {
    return this.prisma.$transaction(async (tx) => {
      const player = await tx.player.findUnique({ where: { userId } });
      if (!player) {
        throw new NotFoundException('Player not found');
      }

      const db = asPokerDb(tx);
      const tournament = await db.pokerTournament.findUnique({
        where: { id: tournamentId },
        include: {
          entries: {
            include: {
              player: { select: { id: true, userId: true, displayName: true } },
            },
            orderBy: { seatNumber: 'asc' },
          },
        },
      });
      if (!tournament) {
        throw new NotFoundException('Torneo de póker no encontrado');
      }
      if (tournament.status !== 'WAITING') {
        throw new ConflictException(
          'Solo se pueden añadir bots mientras el torneo está en espera',
        );
      }

      const entries = tournament.entries ?? [];
      const isSeated = entries.some((e) => e.playerId === player.id);
      if (!isSeated && tournament.createdByPlayerId !== player.id) {
        throw new ForbiddenException(
          'Debes estar sentado en la mesa para rellenar con bots',
        );
      }

      const takenSeats = new Set(entries.map((e) => e.seatNumber));
      const usedNames = new Set(entries.map((e) => e.displayName));
      let addedCount = 0;

      for (let seat = 0; seat < tournament.maxPlayers; seat++) {
        if (takenSeats.has(seat)) continue;
        const botName =
          BOT_NAMES.find((name) => !usedNames.has(name)) ??
          `[BOT] Mesa #${seat + 1}`;
        usedNames.add(botName);

        // ANTI-MINT INVARIANT:
        // House bots receive virtual table chips (startingStack) but playerId is null
        // and prizePool is NOT increased — bots can NEVER mint free VidaCoins.
        await db.pokerTournamentEntry.create({
          data: {
            id: randomUUID(),
            tournamentId: tournament.id,
            playerId: null,
            seatNumber: seat,
            displayName: botName,
            isBot: true,
            chipStack: tournament.startingStack,
            prizeAwarded: 0,
          },
        });
        addedCount += 1;
      }

      if (addedCount === 0) {
        throw new BadRequestException('La mesa ya está completa');
      }

      const updated = await db.pokerTournament.findUnique({
        where: { id: tournament.id },
        include: {
          entries: {
            include: {
              player: { select: { id: true, userId: true, displayName: true } },
            },
            orderBy: { seatNumber: 'asc' },
          },
        },
      });
      return this.formatTournamentResponse(updated!, userId);
    });
  }

  async startTournament(userId: string, tournamentId: string) {
    return this.prisma.$transaction(async (tx) => {
      const player = await tx.player.findUnique({ where: { userId } });
      if (!player) {
        throw new NotFoundException('Player not found');
      }

      const db = asPokerDb(tx);
      const tournament = await db.pokerTournament.findUnique({
        where: { id: tournamentId },
        include: {
          entries: {
            include: {
              player: { select: { id: true, userId: true, displayName: true } },
            },
            orderBy: { seatNumber: 'asc' },
          },
        },
      });
      if (!tournament) {
        throw new NotFoundException('Torneo de póker no encontrado');
      }
      if (tournament.status !== 'WAITING') {
        throw new ConflictException('El torneo ya ha comenzado o ha terminado');
      }

      const entries = tournament.entries ?? [];
      if (entries.length < 2) {
        throw new BadRequestException(
          'Se necesitan al menos 2 jugadores (o bots) para iniciar el torneo',
        );
      }

      const isSeated = entries.some((e) => e.playerId === player.id);
      if (!isSeated && tournament.createdByPlayerId !== player.id) {
        throw new ForbiddenException(
          'Solo los jugadores inscritos pueden iniciar la mesa',
        );
      }

      const locked = await db.pokerTournament.updateMany({
        where: { id: tournament.id, status: 'WAITING' },
        data: { status: 'IN_PROGRESS', startedAt: new Date() },
      });
      if (locked.count === 0) {
        throw new ConflictException(
          'El torneo ya fue iniciado simultáneamente',
        );
      }

      const state = this.buildInitialGameState(
        entries,
        tournament.startingStack,
      );
      this.startNewHand(state, true);
      this.runBotTurns(state);

      const updated = await this.syncEntriesAndFinalizeIfFinished(
        tx,
        { ...tournament, status: 'IN_PROGRESS' },
        state,
      );
      return this.formatTournamentResponse(updated, userId);
    });
  }

  async submitAction(
    userId: string,
    tournamentId: string,
    dto: PokerActionDto,
  ) {
    this.antiCheat?.assertActionCooldown(userId, 'poker_action', 200);

    return this.prisma.$transaction(async (tx) => {
      const db = asPokerDb(tx);
      const tournament = await db.pokerTournament.findUnique({
        where: { id: tournamentId },
        include: {
          entries: {
            include: {
              player: { select: { id: true, userId: true, displayName: true } },
            },
            orderBy: { seatNumber: 'asc' },
          },
        },
      });
      if (!tournament) {
        throw new NotFoundException('Torneo de póker no encontrado');
      }
      if (tournament.status !== 'IN_PROGRESS') {
        throw new ConflictException('El torneo no está en curso');
      }

      const state = tournament.gameState as PokerGameState | null;
      if (!state) {
        throw new ConflictException('Estado de partida no inicializado');
      }
      if (!['PREFLOP', 'FLOP', 'TURN', 'RIVER'].includes(state.phase)) {
        throw new ConflictException(
          `No puedes actuar durante la fase ${state.phase}`,
        );
      }

      const seat = state.seats.find((s) => s.userId === userId);
      if (!seat) {
        throw new ForbiddenException('No estás sentado en este torneo');
      }
      if (seat.eliminated || seat.folded || seat.allIn) {
        throw new ConflictException(
          'Tu asiento no puede realizar acciones ahora',
        );
      }
      if (state.activeSeat !== seat.seatNumber) {
        throw new ConflictException('No es tu turno de actuar');
      }

      this.applyActionToState(state, seat, dto);
      this.runBotTurns(state);

      const updated = await this.syncEntriesAndFinalizeIfFinished(
        tx,
        tournament,
        state,
      );
      return this.formatTournamentResponse(updated, userId);
    });
  }

  async nextHand(userId: string, tournamentId: string) {
    return this.prisma.$transaction(async (tx) => {
      const db = asPokerDb(tx);
      const tournament = await db.pokerTournament.findUnique({
        where: { id: tournamentId },
        include: {
          entries: {
            include: {
              player: { select: { id: true, userId: true, displayName: true } },
            },
            orderBy: { seatNumber: 'asc' },
          },
        },
      });
      if (!tournament) {
        throw new NotFoundException('Torneo de póker no encontrado');
      }
      if (tournament.status !== 'IN_PROGRESS') {
        throw new ConflictException('El torneo no está en curso');
      }

      const state = tournament.gameState as PokerGameState | null;
      if (!state || state.phase !== 'SHOWDOWN') {
        throw new ConflictException('La mano actual aún no ha terminado');
      }

      const isSeated = state.seats.some((s) => s.userId === userId);
      if (!isSeated) {
        throw new ForbiddenException('No estás sentado en este torneo');
      }

      this.startNewHand(state, false);
      this.runBotTurns(state);

      const updated = await this.syncEntriesAndFinalizeIfFinished(
        tx,
        tournament,
        state,
      );
      return this.formatTournamentResponse(updated, userId);
    });
  }

  async leaveTournament(userId: string, tournamentId: string) {
    return this.prisma.$transaction(async (tx) => {
      const player = await tx.player.findUnique({ where: { userId } });
      if (!player) {
        throw new NotFoundException('Player not found');
      }

      const db = asPokerDb(tx);
      const tournament = await db.pokerTournament.findUnique({
        where: { id: tournamentId },
        include: {
          entries: {
            include: {
              player: { select: { id: true, userId: true, displayName: true } },
            },
            orderBy: { seatNumber: 'asc' },
          },
        },
      });
      if (!tournament) {
        throw new NotFoundException('Torneo de póker no encontrado');
      }

      const entries = tournament.entries ?? [];
      const entry = entries.find((e) => e.playerId === player.id);
      if (!entry) {
        throw new NotFoundException('No estás inscrito en este torneo');
      }

      if (tournament.status === 'WAITING') {
        // Atomic delete-first prevents double refund under concurrent leave calls
        const deleted = await db.pokerTournamentEntry.deleteMany({
          where: { id: entry.id, tournamentId: tournament.id },
        });
        if (deleted.count === 0) {
          throw new ConflictException('Ya has salido de este torneo');
        }

        if (tournament.buyInVidaCoins > 0) {
          await tx.player.update({
            where: { id: player.id },
            data: { vidaCoins: { increment: tournament.buyInVidaCoins } },
          });
          await tx.transactionLog.create({
            data: {
              playerId: player.id,
              type: TransactionType.EARN,
              amount: tournament.buyInVidaCoins,
              currency: Currency.VIDACOIN,
              reason: 'POKER:TOURNAMENT_REFUND',
              reference: tournament.id,
            },
          });
        }

        const remainingHumans = entries.filter(
          (e) => !e.isBot && e.id !== entry.id,
        ).length;
        const newPrizePool = Math.max(
          0,
          tournament.prizePool - tournament.buyInVidaCoins,
        );

        await db.pokerTournament.update({
          where: { id: tournament.id },
          data: {
            prizePool: newPrizePool,
            ...(remainingHumans === 0
              ? { status: 'CANCELLED', finishedAt: new Date() }
              : {}),
          },
        });

        return {
          ...POKER_COMPLIANCE,
          left: true,
          refundedVidaCoins: tournament.buyInVidaCoins,
          cancelled: remainingHumans === 0,
        };
      }

      if (tournament.status === 'IN_PROGRESS') {
        const state = tournament.gameState as PokerGameState | null;
        if (state) {
          const seat = state.seats.find((s) => s.entryId === entry.id);
          if (seat && !seat.eliminated) {
            const remainingBefore = state.seats.filter(
              (s) => !s.eliminated,
            ).length;
            const wasActiveTurn = state.activeSeat === seat.seatNumber;
            seat.folded = true;
            seat.eliminated = true;
            seat.allIn = false;
            seat.chipStack = 0;
            seat.placement = remainingBefore;
            seat.lastAction = 'FORFEIT';
            this.recordAction(state, seat, 'FORFEIT', 0);

            const nonFolded = state.seats.filter(
              (s) => !s.eliminated && !s.folded,
            );
            const survivors = state.seats.filter((s) => !s.eliminated);

            if (survivors.length === 1) {
              survivors[0].placement = 1;
              if (state.pot > 0) {
                survivors[0].chipStack += state.pot;
                state.pot = 0;
              }
              state.phase = 'FINISHED';
              state.activeSeat = null;
            } else if (
              ['PREFLOP', 'FLOP', 'TURN', 'RIVER'].includes(state.phase)
            ) {
              if (nonFolded.length === 1) {
                this.resolveShowdown(state, 'LAST_STANDING');
              } else if (this.isBettingRoundComplete(state)) {
                this.advanceStreet(state);
              } else if (wasActiveTurn) {
                const nextActor = this.findNextSeat(
                  state.seats,
                  seat.seatNumber,
                  (s) => !s.eliminated && !s.folded && !s.allIn,
                );
                if (!nextActor) {
                  this.runOutToShowdown(state);
                } else {
                  state.activeSeat = nextActor.seatNumber;
                }
              }
            }

            this.runBotTurns(state);
            await this.syncEntriesAndFinalizeIfFinished(tx, tournament, state);
          }
        }

        return {
          ...POKER_COMPLIANCE,
          left: true,
          forfeited: true,
          refundedVidaCoins: 0,
        };
      }

      throw new ConflictException('El torneo ya ha finalizado');
    });
  }

  async getLeaderboard() {
    const db = asPokerDb(this.prisma);
    const entries = await db.pokerTournamentEntry.findMany({
      where: {
        isBot: false,
        playerId: { not: null },
        OR: [{ placement: 1 }, { prizeAwarded: { gt: 0 } }],
      },
      include: {
        player: { select: { id: true, displayName: true } },
      },
      orderBy: { prizeAwarded: 'desc' },
      take: 200,
    });

    const stats = new Map<
      string,
      {
        playerId: string;
        displayName: string;
        totalPrizesVc: number;
        wins: number;
        finishesInMoney: number;
        trophies: Set<string>;
      }
    >();

    for (const entry of entries) {
      if (!entry.playerId) continue;
      let agg = stats.get(entry.playerId);
      if (!agg) {
        agg = {
          playerId: entry.playerId,
          displayName: entry.player?.displayName ?? entry.displayName,
          totalPrizesVc: 0,
          wins: 0,
          finishesInMoney: 0,
          trophies: new Set<string>(),
        };
        stats.set(entry.playerId, agg);
      }
      agg.totalPrizesVc += entry.prizeAwarded;
      if (entry.placement === 1) agg.wins += 1;
      if (entry.prizeAwarded > 0) agg.finishesInMoney += 1;
      if (entry.trophyTitle) agg.trophies.add(entry.trophyTitle);
    }

    const ranking = Array.from(stats.values())
      .map((item) => ({
        playerId: item.playerId,
        displayName: item.displayName,
        totalPrizesVc: item.totalPrizesVc,
        wins: item.wins,
        finishesInMoney: item.finishesInMoney,
        trophies: Array.from(item.trophies),
      }))
      .sort((a, b) => {
        if (b.totalPrizesVc !== a.totalPrizesVc) {
          return b.totalPrizesVc - a.totalPrizesVc;
        }
        return b.wins - a.wins;
      })
      .slice(0, 20);

    return {
      ...POKER_COMPLIANCE,
      leaderboard: ranking,
    };
  }
}
