'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

type CardSuit = 'S' | 'H' | 'D' | 'C';

interface PokerCard {
  rank: number;
  suit: CardSuit;
  code: string;
}

interface PokerSeatState {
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
  holeCards: PokerCard[] | null;
}

interface PokerShowdownResult {
  handNumber: number;
  reason: 'SHOWDOWN' | 'LAST_STANDING';
  communityCards: PokerCard[];
  winners: Array<{
    entryId: string;
    displayName: string;
    isBot: boolean;
    amountWon: number;
    handLabelEs: string;
    bestCards: PokerCard[];
    holeCards: PokerCard[] | null;
  }>;
  revealedHands: Array<{
    entryId: string;
    displayName: string;
    holeCards: PokerCard[];
    handLabelEs: string;
  }>;
}

interface PokerGameState {
  phase:
    | 'WAITING'
    | 'PREFLOP'
    | 'FLOP'
    | 'TURN'
    | 'RIVER'
    | 'SHOWDOWN'
    | 'FINISHED';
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
  communityCards: PokerCard[];
  seats: PokerSeatState[];
  lastShowdown: PokerShowdownResult | null;
  actionHistory: Array<{
    handNumber: number;
    phase: string;
    seatNumber: number;
    displayName: string;
    action: string;
    amount: number;
  }>;
}

interface PokerTournamentSummary {
  id: string;
  name: string;
  status: 'WAITING' | 'IN_PROGRESS' | 'FINISHED' | 'CANCELLED';
  buyInVidaCoins: number;
  maxPlayers: number;
  startingStack: number;
  prizePool: number;
  playerCount: number;
  humanCount: number;
  botCount: number;
  winnerTrophyTitle: string | null;
  isJoined: boolean;
}

interface PokerTournamentDetail {
  prizeType: string;
  cashoutAllowed: boolean;
  legalNotice: string;
  tournament: {
    id: string;
    name: string;
    status: 'WAITING' | 'IN_PROGRESS' | 'FINISHED' | 'CANCELLED';
    buyInVidaCoins: number;
    maxPlayers: number;
    startingStack: number;
    prizePool: number;
    winnerPlayerId: string | null;
    winnerTrophyTitle: string | null;
    playerCount: number;
    humanCount: number;
    botCount: number;
    entries: Array<{
      id: string;
      playerId: string | null;
      seatNumber: number;
      displayName: string;
      isBot: boolean;
      chipStack: number;
      placement: number | null;
      prizeAwarded: number;
      trophyTitle: string | null;
    }>;
  };
  viewer: {
    isSeated: boolean;
    entryId: string | null;
    isCreator: boolean;
    isMyTurn: boolean;
    toCall: number;
    minRaiseTo: number;
    canCheck: boolean;
    canCall: boolean;
    canRaise: boolean;
  };
  gameState: PokerGameState | null;
}

interface PokerLeaderboardEntry {
  playerId: string;
  displayName: string;
  totalPrizesVc: number;
  wins: number;
  finishesInMoney: number;
  trophies: string[];
}

const RAW_API_BASE = (process.env.NEXT_PUBLIC_API_URL || '')
  .trim()
  .replace(/\/+$/, '');
const API_BASE = RAW_API_BASE.endsWith('/api')
  ? RAW_API_BASE.slice(0, -4)
  : RAW_API_BASE;

async function pokerRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token =
    typeof window !== 'undefined' ? localStorage.getItem('accessToken') : null;
  const res = await fetch(`${API_BASE}/api/casino/poker${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  const raw: unknown = await res.json().catch(() => ({}));
  const body = (raw && typeof raw === 'object' ? raw : {}) as {
    success?: boolean;
    data?: T;
    message?: string | string[];
  };
  if (!res.ok || body.success === false) {
    const msg = Array.isArray(body.message)
      ? body.message.join(', ')
      : body.message || `Error ${res.status}`;
    throw new Error(msg);
  }
  return body.success === true && 'data' in body ? (body.data as T) : (raw as T);
}

const RANK_LABELS: Record<number, string> = {
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
};

const SUIT_SYMBOLS: Record<CardSuit, string> = {
  S: '♠',
  H: '♥',
  D: '♦',
  C: '♣',
};

function CardView({
  card,
  hidden = false,
  size = 'md',
}: {
  card?: PokerCard | null;
  hidden?: boolean;
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizeClass =
    size === 'sm'
      ? 'h-12 w-9 text-[10px] p-1 rounded-md'
      : size === 'lg'
        ? 'h-24 w-16 text-xs p-2 rounded-xl'
        : 'h-16 w-11 text-[11px] p-1.5 rounded-lg';

  if (hidden || !card) {
    return (
      <div
        className={`${sizeClass} flex items-center justify-center border border-amber-400/50 bg-gradient-to-br from-rose-950 via-zinc-900 to-amber-950 shadow-md`}
      >
        <div className="h-full w-full rounded border border-amber-500/30 bg-[repeating-linear-gradient(45deg,rgba(245,158,11,0.12)_0,rgba(245,158,11,0.12)_3px,transparent_3px,transparent_6px)]" />
      </div>
    );
  }

  const isRed = card.suit === 'H' || card.suit === 'D';
  const rank = RANK_LABELS[card.rank] ?? String(card.rank);
  const suit = SUIT_SYMBOLS[card.suit] ?? card.suit;

  return (
    <div
      className={`${sizeClass} flex flex-col justify-between border bg-zinc-50 font-black shadow-lg ${
        isRed ? 'border-rose-300 text-rose-600' : 'border-zinc-300 text-zinc-900'
      }`}
    >
      <div className="flex items-center justify-between leading-none">
        <span>{rank}</span>
        <span>{suit}</span>
      </div>
      <div className="self-center text-base leading-none sm:text-xl">
        {suit}
      </div>
      <div className="rotate-180 flex items-center justify-between leading-none">
        <span>{rank}</span>
        <span>{suit}</span>
      </div>
    </div>
  );
}

const PHASE_LABEL_ES: Record<string, string> = {
  WAITING: 'Esperando Jugadores',
  PREFLOP: 'Preflop',
  FLOP: 'Flop',
  TURN: 'Turn',
  RIVER: 'River',
  SHOWDOWN: 'Showdown',
  FINISHED: 'Torneo Finalizado',
};

const STATUS_BADGE: Record<string, string> = {
  WAITING: 'border-amber-500/40 bg-amber-500/15 text-amber-200',
  IN_PROGRESS: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200',
  FINISHED: 'border-zinc-600 bg-zinc-800 text-zinc-300',
  CANCELLED: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
};

const STATUS_TEXT: Record<string, string> = {
  WAITING: 'En espera',
  IN_PROGRESS: 'En juego',
  FINISHED: 'Finalizado',
  CANCELLED: 'Cancelado',
};

export default function PokerTournamentPanel() {
  const [tables, setTables] = useState<PokerTournamentSummary[]>([]);
  const [leaderboard, setLeaderboard] = useState<PokerLeaderboardEntry[]>([]);
  const [activeTable, setActiveTable] = useState<PokerTournamentDetail | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Create form state
  const [name, setName] = useState('Mesa Velvet Madrid');
  const [buyIn, setBuyIn] = useState(0);
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [startingStack, setStartingStack] = useState(1500);

  // Raise slider state
  const [raiseAmount, setRaiseAmount] = useState(100);

  const loadLobby = useCallback(async () => {
    try {
      const [tablesRes, lbRes] = await Promise.all([
        pokerRequest<{ tables: PokerTournamentSummary[] }>('/tables'),
        pokerRequest<{ leaderboard: PokerLeaderboardEntry[] }>('/leaderboard'),
      ]);
      setTables(tablesRes.tables ?? []);
      setLeaderboard(lbRes.leaderboard ?? []);
    } catch (e: unknown) {
      setError(
        e instanceof Error
          ? e.message
          : 'No se pudo cargar el salón de póker',
      );
    }
  }, []);

  const loadTable = useCallback(async (tableId: string) => {
    try {
      const detail = await pokerRequest<PokerTournamentDetail>(
        `/tables/${tableId}`,
      );
      setActiveTable(detail);
    } catch (e: unknown) {
      setError(
        e instanceof Error ? e.message : 'Error al sincronizar la mesa',
      );
    }
  }, []);

  useEffect(() => {
    void loadLobby();
  }, [loadLobby]);

  // Keep raise slider bounded to valid minRaiseTo..maxTotal
  const mySeat = useMemo(() => {
    if (!activeTable?.gameState || !activeTable.viewer.entryId) return null;
    return (
      activeTable.gameState.seats.find(
        (s) => s.entryId === activeTable.viewer.entryId,
      ) ?? null
    );
  }, [activeTable]);

  const maxRaiseTotal = mySeat ? mySeat.currentBet + mySeat.chipStack : 0;
  const minRaiseTotal = Math.min(
    maxRaiseTotal,
    activeTable?.viewer.minRaiseTo ?? 100,
  );

  useEffect(() => {
    if (activeTable?.viewer.isMyTurn && minRaiseTotal > 0) {
      setRaiseAmount((prev) =>
        prev < minRaiseTotal || prev > maxRaiseTotal ? minRaiseTotal : prev,
      );
    }
  }, [activeTable?.viewer.isMyTurn, maxRaiseTotal, minRaiseTotal]);

  // Lightweight polling for live multiplayer synchronization
  useEffect(() => {
    if (!activeTable) return;
    const status = activeTable.tournament.status;
    if (status === 'FINISHED' || status === 'CANCELLED') return;
    const timer = window.setInterval(() => {
      void loadTable(activeTable.tournament.id);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [activeTable, loadTable]);

  const flashToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3500);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const detail = await pokerRequest<PokerTournamentDetail>('/tables', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim() || undefined,
          buyInVidaCoins: Number(buyIn),
          maxPlayers: Number(maxPlayers),
          startingStack: Number(startingStack),
        }),
      });
      setActiveTable(detail);
      flashToast('Mesa creada. Invita jugadores o rellena con bots.');
      void loadLobby();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error al crear la mesa');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (id: string) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const detail = await pokerRequest<PokerTournamentDetail>(
        `/tables/${id}/join`,
        { method: 'POST' },
      );
      setActiveTable(detail);
      void loadLobby();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No pudiste unirte');
    } finally {
      setBusy(false);
    }
  };

  const handleFillBots = async () => {
    if (busy || !activeTable) return;
    setBusy(true);
    setError('');
    try {
      const detail = await pokerRequest<PokerTournamentDetail>(
        `/tables/${activeTable.tournament.id}/fill-bots`,
        { method: 'POST' },
      );
      setActiveTable(detail);
      flashToast('Asientos vacíos cubiertos por Bots de la Casa.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error al añadir bots');
    } finally {
      setBusy(false);
    }
  };

  const handleStart = async () => {
    if (busy || !activeTable) return;
    setBusy(true);
    setError('');
    try {
      const detail = await pokerRequest<PokerTournamentDetail>(
        `/tables/${activeTable.tournament.id}/start`,
        { method: 'POST' },
      );
      setActiveTable(detail);
      flashToast('¡Reparto inicial! Que empiece el torneo.');
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'No se pudo iniciar el torneo',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAction = async (
    action: 'FOLD' | 'CHECK' | 'CALL' | 'RAISE' | 'ALL_IN',
  ) => {
    if (busy || !activeTable) return;
    setBusy(true);
    setError('');
    try {
      const detail = await pokerRequest<PokerTournamentDetail>(
        `/tables/${activeTable.tournament.id}/action`,
        {
          method: 'POST',
          body: JSON.stringify(
            action === 'RAISE'
              ? { action, raiseAmount: Math.trunc(raiseAmount) }
              : { action },
          ),
        },
      );
      setActiveTable(detail);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Acción rechazada');
    } finally {
      setBusy(false);
    }
  };

  const handleNextHand = async () => {
    if (busy || !activeTable) return;
    setBusy(true);
    setError('');
    try {
      const detail = await pokerRequest<PokerTournamentDetail>(
        `/tables/${activeTable.tournament.id}/next-hand`,
        { method: 'POST' },
      );
      setActiveTable(detail);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Error al repartir nueva mano',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async () => {
    if (busy || !activeTable) return;
    setBusy(true);
    setError('');
    try {
      await pokerRequest(`/tables/${activeTable.tournament.id}/leave`, {
        method: 'POST',
      });
      setActiveTable(null);
      flashToast('Has abandonado la mesa.');
      void loadLobby();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo salir');
    } finally {
      setBusy(false);
    }
  };

  const complianceBanner = (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-950/25 px-4 py-2 text-[11px] text-amber-200">
      <div className="flex items-center gap-2 font-bold">
        <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] uppercase tracking-wider text-amber-300">
          DGOJ Safe
        </span>
        <span>
          Solo VidaCoins virtuales + trofeos cosméticos (sin retiro de dinero
          real)
        </span>
      </div>
      <span className="text-[10px] text-amber-300/80">
        Sin retiro a dinero real · Premio virtual
      </span>
    </div>
  );

  // ============== TABLE VIEW ==============
  if (activeTable) {
    const { tournament, viewer, gameState } = activeTable;
    const isWaiting = tournament.status === 'WAITING';
    const isFinished = tournament.status === 'FINISHED';
    const isShowdown = gameState?.phase === 'SHOWDOWN';
    const opponents = (gameState?.seats ?? []).filter(
      (s) => s.entryId !== viewer.entryId,
    );
    const waitingEntries = tournament.entries;
    const champion = tournament.entries.find((e) => e.placement === 1) ?? null;

    return (
      <div className="space-y-4">
        {complianceBanner}

        {/* Table Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-zinc-950 p-4 shadow-xl">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-black text-amber-300">
                {tournament.name}
              </h2>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${STATUS_BADGE[tournament.status]}`}
              >
                {STATUS_TEXT[tournament.status]}
              </span>
              {gameState && (
                <span className="rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 text-[10px] font-semibold text-zinc-300">
                  Mano #{gameState.handNumber} ·{' '}
                  {PHASE_LABEL_ES[gameState.phase] ?? gameState.phase}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              Buy-in:{' '}
              <strong className="text-amber-200">
                {tournament.buyInVidaCoins === 0
                  ? 'Freeroll · 0 VC'
                  : `${tournament.buyInVidaCoins} VC`}
              </strong>{' '}
              · Bote real humanos:{' '}
              <strong className="text-emerald-300">
                {tournament.prizePool} VC
              </strong>{' '}
              {gameState && (
                <>
                  · Ciegas:{' '}
                  <strong className="text-zinc-200">
                    {gameState.smallBlind}/{gameState.bigBlind}
                  </strong>
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveTable(null);
                void loadLobby();
              }}
              className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:bg-zinc-800"
            >
              Volver al Lobby
            </button>
            {viewer.isSeated && !isFinished && (
              <button
                type="button"
                disabled={busy}
                onClick={handleLeave}
                className="rounded-xl border border-rose-500/40 bg-rose-950/50 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-900/60 disabled:opacity-50"
              >
                {isWaiting ? 'Salir (Reembolso)' : 'Abandonar Mesa'}
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}
        {toast && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-4 py-2 text-xs text-emerald-200">
            {toast}
          </div>
        )}

        {/* Green/Gold Velvet Felt Table */}
        <div className="relative rounded-[2.5rem] border-4 border-amber-500/60 bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-950 p-6 shadow-[0_0_60px_rgba(6,78,59,0.55)]">
          <div className="pointer-events-none absolute inset-2 rounded-[2rem] border border-amber-400/25" />

          {/* Opponents Row */}
          {!isWaiting && gameState ? (
            <div className="relative z-10 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {opponents.map((seat) => {
                const isTurn = gameState.activeSeat === seat.seatNumber;
                const isDealer = gameState.dealerSeat === seat.seatNumber;
                const isSb = gameState.smallBlindSeat === seat.seatNumber;
                const isBb = gameState.bigBlindSeat === seat.seatNumber;
                return (
                  <div
                    key={seat.entryId}
                    className={`flex items-center justify-between gap-3 rounded-2xl border p-3 transition ${
                      isTurn
                        ? 'border-amber-400 bg-zinc-950/90 shadow-[0_0_20px_rgba(251,191,36,0.4)]'
                        : 'border-emerald-700/60 bg-zinc-950/75'
                    } ${seat.folded || seat.eliminated ? 'opacity-55' : ''}`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-xs font-black text-zinc-100">
                          {seat.displayName}
                        </span>
                        {seat.isBot && (
                          <span className="rounded bg-fuchsia-500/20 px-1.5 py-0.5 text-[9px] font-black text-fuchsia-300">
                            BOT
                          </span>
                        )}
                        {isDealer && (
                          <span className="rounded-full bg-amber-400 px-1.5 text-[9px] font-black text-zinc-950">
                            D
                          </span>
                        )}
                        {isSb && (
                          <span className="rounded bg-sky-500/30 px-1 text-[9px] font-bold text-sky-200">
                            SB
                          </span>
                        )}
                        {isBb && (
                          <span className="rounded bg-rose-500/30 px-1 text-[9px] font-bold text-rose-200">
                            BB
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-bold tabular-nums text-amber-300">
                        {seat.chipStack.toLocaleString('es-ES')} fichas
                      </p>
                      <div className="flex items-center gap-2 text-[10px] text-zinc-400">
                        {seat.currentBet > 0 && (
                          <span className="text-emerald-300">
                            Apuesta: {seat.currentBet}
                          </span>
                        )}
                        {seat.lastAction && (
                          <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-200">
                            {seat.lastAction}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      {seat.eliminated ? (
                        <span className="rounded-lg border border-rose-500/40 bg-rose-950/60 px-2 py-1 text-[10px] font-black text-rose-300">
                          #{seat.placement ?? '-'}
                        </span>
                      ) : seat.holeCards && seat.holeCards.length === 2 ? (
                        seat.holeCards.map((c) => (
                          <CardView key={c.code} card={c} size="sm" />
                        ))
                      ) : (
                        <>
                          <CardView hidden size="sm" />
                          <CardView hidden size="sm" />
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="relative z-10 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: tournament.maxPlayers }).map((_, idx) => {
                const entry = waitingEntries.find((e) => e.seatNumber === idx);
                return (
                  <div
                    key={idx}
                    className={`rounded-2xl border p-3 ${
                      entry
                        ? 'border-amber-400/40 bg-zinc-950/80'
                        : 'border-dashed border-emerald-500/35 bg-zinc-950/35'
                    }`}
                  >
                    <p className="text-[10px] uppercase tracking-wider text-emerald-300/70">
                      Asiento #{idx + 1}
                    </p>
                    {entry ? (
                      <div className="mt-1 flex items-center justify-between">
                        <span className="text-xs font-black text-zinc-100">
                          {entry.displayName}
                        </span>
                        {entry.isBot ? (
                          <span className="rounded bg-fuchsia-500/20 px-1.5 py-0.5 text-[9px] font-black text-fuchsia-300">
                            BOT
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold text-amber-300">
                            {entry.chipStack} fichas
                          </span>
                        )}
                      </div>
                    ) : (
                      <p className="mt-1 text-xs text-zinc-400">Libre</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Community Cards + Pot Center */}
          <div className="relative z-10 my-6 flex flex-col items-center gap-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/50 bg-zinc-950/85 px-5 py-1.5 shadow-lg">
              <span className="text-[10px] uppercase tracking-widest text-amber-300/80">
                Bote
              </span>
              <span className="text-lg font-black tabular-nums text-amber-300">
                {(gameState?.pot ?? 0).toLocaleString('es-ES')}
              </span>
              <span className="text-[10px] text-zinc-400">fichas</span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              {Array.from({ length: 5 }).map((_, idx) => {
                const c = gameState?.communityCards[idx];
                return c ? (
                  <CardView key={c.code} card={c} size="md" />
                ) : (
                  <div
                    key={idx}
                    className="h-16 w-11 rounded-lg border border-dashed border-amber-400/35 bg-emerald-950/60"
                  />
                );
              })}
            </div>
          </div>

          {/* Waiting Room Controls */}
          {isWaiting && (
            <div className="relative z-10 flex flex-wrap items-center justify-center gap-3 pt-2">
              {tournament.playerCount < tournament.maxPlayers && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleFillBots}
                  className="rounded-xl border border-fuchsia-400/50 bg-fuchsia-600/20 px-4 py-2 text-xs font-black text-fuchsia-200 hover:bg-fuchsia-600/30 disabled:opacity-50"
                >
                  Rellenar con Bots
                </button>
              )}
              <button
                type="button"
                disabled={busy || tournament.playerCount < 2}
                onClick={handleStart}
                className="rounded-xl bg-amber-500 px-5 py-2 text-xs font-black text-zinc-950 shadow-lg hover:bg-amber-400 disabled:opacity-40"
              >
                Iniciar Torneo ({tournament.playerCount}/{tournament.maxPlayers})
              </button>
            </div>
          )}

          {/* Showdown Banner */}
          {isShowdown && gameState?.lastShowdown && (
            <div className="relative z-10 mx-auto max-w-2xl rounded-2xl border border-amber-400/60 bg-zinc-950/92 p-4 text-center shadow-2xl">
              <p className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                Resultado Mano #{gameState.lastShowdown.handNumber}
              </p>
              <div className="mt-2 space-y-1">
                {gameState.lastShowdown.winners.map((w, idx) => (
                  <p key={`${w.entryId}-${idx}`} className="text-sm font-black text-emerald-300">
                    {w.displayName} gana +{w.amountWon.toLocaleString('es-ES')}{' '}
                    fichas — <span className="text-amber-300">{w.handLabelEs}</span>
                  </p>
                ))}
              </div>
              {!isFinished && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleNextHand}
                  className="mt-3 rounded-xl bg-amber-500 px-5 py-2 text-xs font-black text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
                >
                  Siguiente Mano
                </button>
              )}
            </div>
          )}

          {/* Finished Tournament Banner */}
          {isFinished && (
            <div className="relative z-10 mx-auto max-w-2xl rounded-2xl border border-amber-400 bg-gradient-to-br from-zinc-950 via-amber-950/40 to-zinc-950 p-5 text-center shadow-2xl">
              <p className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                Torneo Finalizado
              </p>
              {champion && (
                <>
                  <h3 className="mt-1 text-2xl font-black text-amber-200">
                    {champion.displayName}
                  </h3>
                  <p className="mt-1 text-sm font-bold text-emerald-300">
                    Premio virtual:{' '}
                    {champion.prizeAwarded.toLocaleString('es-ES')} VidaCoins
                  </p>
                  {champion.trophyTitle && (
                    <p className="mt-1 inline-block rounded-full border border-amber-400/50 bg-amber-500/20 px-3 py-0.5 text-xs font-black text-amber-300">
                      Trofeo: {champion.trophyTitle}
                    </p>
                  )}
                </>
              )}
              <div className="mt-4">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTable(null);
                    void loadLobby();
                  }}
                  className="rounded-xl bg-amber-500 px-5 py-2 text-xs font-black text-zinc-950 hover:bg-amber-400"
                >
                  Volver al Lobby
                </button>
              </div>
            </div>
          )}

          {/* Viewer Private Seat & Hole Cards */}
          {!isWaiting && mySeat && (
            <div className="relative z-10 mt-6 flex flex-col items-center gap-3">
              <div
                className={`flex flex-wrap items-center gap-4 rounded-2xl border p-4 shadow-xl ${
                  viewer.isMyTurn
                    ? 'border-amber-400 bg-zinc-950/95 shadow-[0_0_24px_rgba(251,191,36,0.45)]'
                    : 'border-amber-500/35 bg-zinc-950/85'
                }`}
              >
                <div className="flex gap-2">
                  {mySeat.holeCards && mySeat.holeCards.length === 2 ? (
                    mySeat.holeCards.map((c) => (
                      <CardView key={c.code} card={c} size="lg" />
                    ))
                  ) : (
                    <>
                      <CardView hidden size="lg" />
                      <CardView hidden size="lg" />
                    </>
                  )}
                </div>
                <div className="space-y-1 text-left">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-black text-zinc-100">
                      {mySeat.displayName} (Tú)
                    </span>
                    {viewer.isMyTurn && (
                      <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-black text-zinc-950">
                        TU TURNO
                      </span>
                    )}
                  </div>
                  <p className="text-base font-black tabular-nums text-amber-300">
                    {mySeat.chipStack.toLocaleString('es-ES')} fichas
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    Apuesta actual: {mySeat.currentBet} · Para igualar:{' '}
                    {viewer.toCall}
                  </p>
                </div>
              </div>

              {/* Action Controls */}
              {viewer.isMyTurn && (
                <div className="flex w-full max-w-2xl flex-col gap-3 rounded-2xl border border-amber-500/35 bg-zinc-950/90 p-4 shadow-2xl">
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAction('FOLD')}
                      className="rounded-xl border border-rose-500/50 bg-rose-900/40 px-4 py-2 text-xs font-black text-rose-200 hover:bg-rose-800/50 disabled:opacity-50"
                    >
                      Retirarse (Fold)
                    </button>
                    {viewer.canCheck && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAction('CHECK')}
                        className="rounded-xl border border-sky-500/50 bg-sky-900/40 px-4 py-2 text-xs font-black text-sky-200 hover:bg-sky-800/50 disabled:opacity-50"
                      >
                        Pasar (Check)
                      </button>
                    )}
                    {viewer.canCall && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAction('CALL')}
                        className="rounded-xl border border-emerald-500/50 bg-emerald-800/50 px-4 py-2 text-xs font-black text-emerald-100 hover:bg-emerald-700/60 disabled:opacity-50"
                      >
                        Igualar {viewer.toCall}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAction('ALL_IN')}
                      className="rounded-xl border border-amber-400/70 bg-gradient-to-r from-amber-600 to-rose-600 px-4 py-2 text-xs font-black text-white hover:brightness-110 disabled:opacity-50"
                    >
                      All-In ({maxRaiseTotal})
                    </button>
                  </div>

                  {viewer.canRaise && maxRaiseTotal >= minRaiseTotal && (
                    <div className="flex flex-wrap items-center gap-3 border-t border-zinc-800 pt-3">
                      <input
                        type="range"
                        min={minRaiseTotal}
                        max={maxRaiseTotal}
                        step={Math.max(10, gameState?.bigBlind ?? 50)}
                        value={Math.min(
                          maxRaiseTotal,
                          Math.max(minRaiseTotal, raiseAmount),
                        )}
                        onChange={(e) => setRaiseAmount(Number(e.target.value))}
                        className="min-w-[140px] flex-1 accent-amber-400"
                      />
                      <input
                        type="number"
                        min={minRaiseTotal}
                        max={maxRaiseTotal}
                        value={raiseAmount}
                        onChange={(e) => setRaiseAmount(Number(e.target.value))}
                        className="w-24 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-center text-xs font-bold text-amber-300"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAction('RAISE')}
                        className="rounded-xl bg-amber-500 px-4 py-1.5 text-xs font-black text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
                      >
                        Subir a {raiseAmount}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ============== LOBBY VIEW ==============
  return (
    <div className="space-y-4">
      {complianceBanner}

      <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-zinc-900 via-zinc-950 to-emerald-950/30 p-5 shadow-2xl">
        <h2 className="text-2xl font-black tracking-tight text-amber-300">
          Torneos Sit-&-Go · Texas Hold&apos;em
        </h2>
        <p className="mt-1 text-xs text-zinc-400">
          Compite PvP o contra Bots de la Casa por pozos virtuales en VidaCoins
          y títulos cosméticos exclusivos.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}
      {toast && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-4 py-2 text-xs text-emerald-200">
          {toast}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Create Form */}
        <form
          onSubmit={handleCreate}
          className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950/90 p-4 shadow-xl"
        >
          <h3 className="text-sm font-black uppercase tracking-wider text-amber-300">
            Crear Mesa Sit-&-Go
          </h3>
          <div>
            <label className="text-[11px] font-semibold text-zinc-400">
              Nombre de mesa
            </label>
            <input
              type="text"
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-semibold text-zinc-400">
                Buy-in (VC)
              </label>
              <input
                type="number"
                min={0}
                max={10000}
                value={buyIn}
                onChange={(e) => setBuyIn(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-bold text-amber-300"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-zinc-400">
                Jugadores (2-6)
              </label>
              <select
                value={maxPlayers}
                onChange={(e) => setMaxPlayers(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-bold text-zinc-100"
              >
                {[2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>
                    {n} asientos
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[0, 50, 100, 250].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setBuyIn(preset)}
                className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                  buyIn === preset
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {preset === 0 ? '0 VC (Freeroll)' : `${preset} VC`}
              </button>
            ))}
          </div>
          <div>
            <label className="text-[11px] font-semibold text-zinc-400">
              Stack Inicial (fichas)
            </label>
            <input
              type="number"
              min={500}
              max={10000}
              step={100}
              value={startingStack}
              onChange={(e) => setStartingStack(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-amber-500 py-2.5 text-xs font-black uppercase tracking-wider text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
          >
            {busy
              ? 'Creando...'
              : buyIn === 0
                ? 'Crear Mesa Freeroll (0 VC)'
                : `Crear Mesa (${buyIn} VC)`}
          </button>
        </form>

        {/* Active Tables */}
        <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950/90 p-4 shadow-xl lg:col-span-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black uppercase tracking-wider text-amber-300">
              Mesas Disponibles
            </h3>
            <button
              type="button"
              onClick={() => void loadLobby()}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[10px] font-bold text-zinc-300 hover:bg-zinc-800"
            >
              Actualizar
            </button>
          </div>

          {tables.length === 0 ? (
            <p className="py-8 text-center text-xs text-zinc-500">
              No hay mesas activas ahora mismo. ¡Abre la primera!
            </p>
          ) : (
            <div className="space-y-2">
              {tables.map((t) => (
                <div
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/70 p-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black text-zinc-100">
                        {t.name}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${STATUS_BADGE[t.status]}`}
                      >
                        {STATUS_TEXT[t.status]}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-zinc-400">
                      {t.buyInVidaCoins === 0
                        ? 'Freeroll · 0 VC'
                        : `Buy-in ${t.buyInVidaCoins} VC`}{' '}
                      · Pozo real{' '}
                      <strong className="text-emerald-300">
                        {t.prizePool} VC
                      </strong>{' '}
                      · {t.playerCount}/{t.maxPlayers} asientos
                      {t.botCount > 0 ? ` (${t.botCount} bots)` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {t.isJoined || t.status !== 'WAITING' ? (
                      <button
                        type="button"
                        onClick={() => void loadTable(t.id)}
                        className="rounded-lg border border-emerald-500/50 bg-emerald-600/20 px-3 py-1.5 text-[11px] font-black text-emerald-200 hover:bg-emerald-600/30"
                      >
                        Entrar
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy || t.playerCount >= t.maxPlayers}
                        onClick={() => void handleJoin(t.id)}
                        className="rounded-lg bg-amber-500 px-3 py-1.5 text-[11px] font-black text-zinc-950 hover:bg-amber-400 disabled:opacity-40"
                      >
                        {t.buyInVidaCoins === 0
                          ? 'Unirse (Freeroll)'
                          : `Unirse (${t.buyInVidaCoins} VC)`}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Mini Leaderboard */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-950/90 p-4 shadow-xl">
        <h3 className="text-sm font-black uppercase tracking-wider text-amber-300">
          Ranking de Campeones Hold&apos;em
        </h3>
        {leaderboard.length === 0 ? (
          <p className="py-4 text-xs text-zinc-500">
            Aún no hay ganadores registrados. ¡Estrena el palmarés!
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {leaderboard.slice(0, 6).map((row, idx) => (
              <div
                key={row.playerId}
                className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-black text-zinc-100">
                    #{idx + 1} {row.displayName}
                  </p>
                  <p className="truncate text-[10px] text-amber-300/80">
                    {row.trophies[0] ?? `${row.wins} victorias`}
                  </p>
                </div>
                <span className="text-xs font-black tabular-nums text-emerald-300">
                  {row.totalPrizesVc.toLocaleString('es-ES')} VC
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
