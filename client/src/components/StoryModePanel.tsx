'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/store/auth';

type StoryBranchTag = 'SYNDICATE' | 'MAGNATE' | 'SHADOW' | 'LAW';

type StoryEndingId =
  | 'rey_gran_via'
  | 'magnate_puerto_banus'
  | 'fantasma_gotico'
  | 'infiltrado_estado';

interface StoryEnding {
  id: StoryEndingId;
  title: string;
  subtitle: string;
  branchTag: StoryBranchTag;
  factionLabel: string;
  epilogue: string;
  badgeColor: 'rose' | 'amber' | 'violet' | 'sky';
}

interface StoryActMeta {
  act: 1 | 2 | 3 | 4;
  roman: 'I' | 'II' | 'III' | 'IV';
  city: string;
  zoneId: string;
  title: string;
  subtitle: string;
  chapterCount: number;
  chapters: Array<{
    id: string;
    orderInAct: number;
    title: string;
    locationLabel: string;
  }>;
}

interface StoryCampaignMeta {
  title: string;
  subtitle: string;
  initialChapterId: string;
  totalChapters: number;
  totalActs: number;
  totalEndings: number;
  acts: StoryActMeta[];
  endings: StoryEnding[];
}

interface StoryChoice {
  id: string;
  label: string;
  consequenceHint: string;
  branchTag: StoryBranchTag;
  previewEffects: {
    eurosDelta: number;
    vidaCoinsDelta: number;
    xpDelta: number;
    reputationDelta: number;
    heatDelta: number;
    factionShift: string | null;
  };
  endingId: StoryEndingId | null;
  endingResolution: 'SHADOW_OR_LAW' | null;
}

interface StoryChapter {
  id: string;
  act: number;
  actRoman: string;
  orderInAct: number;
  city: string;
  zoneId: string;
  title: string;
  locationLabel: string;
  narrative: string;
  choices: StoryChoice[];
}

interface StoryDecisionRecord {
  chapterId: string;
  chapterTitle: string;
  city: string;
  act: number;
  choiceId: string;
  choiceLabel: string;
  branchTag: StoryBranchTag;
  appliedEffects: {
    eurosDelta: number;
    vidaCoinsDelta: number;
    xpDelta: number;
    reputationDelta: number;
    heatDelta: number;
    factionShift: string | null;
  };
  endingUnlocked: StoryEndingId | null;
  decidedAt: string;
}

interface BranchScores {
  SYNDICATE: number;
  MAGNATE: number;
  SHADOW: number;
  LAW: number;
}

interface StoryStateResponse {
  player: {
    id: string;
    displayName: string;
    euros: number;
    vidaCoins: number;
    reputation: number;
    heat: number;
    faction: string;
    level: number;
    xp: number;
  };
  currentChapter: StoryChapter | null;
  completedChapters: string[];
  completedCount: number;
  totalChapters: number;
  decisionHistory: StoryDecisionRecord[];
  branchScores: BranchScores;
  activeBranch: StoryBranchTag;
  endingUnlocked: StoryEnding | null;
  unlockedEndings: StoryEnding[];
  playthroughCount: number;
  isCompleted: boolean;
}

interface LastChoiceOutcome {
  chapterId: string;
  chapterTitle: string;
  choiceId: string;
  choiceLabel: string;
  branchTag: StoryBranchTag;
  eurosDelta: number;
  vidaCoinsDelta: number;
  xpDelta: number;
  reputationDelta: number;
  heatDelta: number;
  factionShift: string | null;
  leveledUp: boolean;
  newLevel: number;
  unlockedEnding: StoryEnding | null;
  newlyUnlockedEnding: boolean;
}

interface StoryChoiceResponse extends StoryStateResponse {
  lastChoiceOutcome: LastChoiceOutcome;
}

const RAW_API_BASE = (process.env.NEXT_PUBLIC_API_URL || '')
  .trim()
  .replace(/\/+$/, '');
const API_BASE = RAW_API_BASE.endsWith('/api')
  ? RAW_API_BASE.slice(0, -4)
  : RAW_API_BASE;

async function storyRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token =
    typeof window !== 'undefined' ? localStorage.getItem('accessToken') : null;

  const res = await fetch(`${API_BASE}/api${path}`, {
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

  if (body.success === true && 'data' in body && body.data !== undefined) {
    return body.data;
  }
  return body as unknown as T;
}

const BRANCH_STYLE: Record<
  StoryBranchTag,
  {
    label: string;
    badge: string;
    borderHover: string;
    bar: string;
    dot: string;
  }
> = {
  SYNDICATE: {
    label: 'Sindicato',
    badge: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
    borderHover: 'hover:border-rose-500/60 hover:bg-rose-950/20',
    bar: 'bg-gradient-to-r from-rose-600 to-rose-400',
    dot: 'bg-rose-400',
  },
  MAGNATE: {
    label: 'Magnate',
    badge: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    borderHover: 'hover:border-amber-500/60 hover:bg-amber-950/20',
    bar: 'bg-gradient-to-r from-amber-600 to-yellow-400',
    dot: 'bg-amber-400',
  },
  SHADOW: {
    label: 'Sombra',
    badge: 'bg-violet-500/15 text-violet-300 border-violet-500/35',
    borderHover: 'hover:border-violet-500/60 hover:bg-violet-950/20',
    bar: 'bg-gradient-to-r from-violet-600 to-fuchsia-400',
    dot: 'bg-violet-400',
  },
  LAW: {
    label: 'Ley',
    badge: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
    borderHover: 'hover:border-sky-500/60 hover:bg-sky-950/20',
    bar: 'bg-gradient-to-r from-sky-600 to-cyan-400',
    dot: 'bg-sky-400',
  },
};

const ENDING_BORDER: Record<StoryEnding['badgeColor'], string> = {
  rose: 'border-rose-500/45 bg-rose-950/25 text-rose-200',
  amber: 'border-amber-500/45 bg-amber-950/25 text-amber-200',
  violet: 'border-violet-500/45 bg-violet-950/25 text-violet-200',
  sky: 'border-sky-500/45 bg-sky-950/25 text-sky-200',
};

const FACTION_LABELS: Record<string, string> = {
  CIVILIAN: 'Civil',
  POLICE: 'Policía',
  GUARDIA_CIVIL: 'Guardia Civil',
  SYNDICATE: 'Sindicato',
  ENTREPRENEUR: 'Empresario',
  ERTZAINTZA_MOSSOS: 'Mossos / Ertzaintza',
  CYBER_HACKER: 'Célula Hacker',
  CARTEL_MARITIMO: 'Cártel Marítimo',
  NIGHT_RACING: 'Carreras Nocturnas',
};

function formatSigned(val: number, suffix = ''): string {
  const absFormatted = Math.abs(val).toLocaleString('es-ES');
  return `${val > 0 ? '+' : '-'}${absFormatted}${suffix}`;
}

export default function StoryModePanel() {
  const { token, refreshPlayer } = useAuth();
  const [meta, setMeta] = useState<StoryCampaignMeta | null>(null);
  const [state, setState] = useState<StoryStateResponse | null>(null);
  const [outcome, setOutcome] = useState<LastChoiceOutcome | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyChoiceId, setBusyChoiceId] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const load = useCallback(async () => {
    if (!token) {
      setLoading(false);
      return;
    }
    setErrMsg('');
    try {
      const [campaignMeta, storyState] = await Promise.all([
        storyRequest<StoryCampaignMeta>('/story/campaign'),
        storyRequest<StoryStateResponse>('/story/state'),
      ]);
      setMeta(campaignMeta);
      setState(storyState);
    } catch (e: unknown) {
      setErrMsg(
        e instanceof Error ? e.message : 'No se pudo cargar el Modo Historia',
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleChoose(chapterId: string, choiceId: string) {
    if (!token || busyChoiceId || resetting) return;
    setBusyChoiceId(choiceId);
    setErrMsg('');
    try {
      const updated = await storyRequest<StoryChoiceResponse>('/story/choose', {
        method: 'POST',
        body: JSON.stringify({ chapterId, choiceId }),
      });
      setState(updated);
      setOutcome(updated.lastChoiceOutcome);
      await refreshPlayer();
    } catch (e: unknown) {
      setErrMsg(
        e instanceof Error ? e.message : 'Error al registrar tu decisión',
      );
    } finally {
      setBusyChoiceId(null);
    }
  }

  async function handleReset() {
    if (!token || resetting) return;
    setResetting(true);
    setErrMsg('');
    setOutcome(null);
    try {
      const fresh = await storyRequest<StoryStateResponse>('/story/reset', {
        method: 'POST',
      });
      setState(fresh);
    } catch (e: unknown) {
      setErrMsg(
        e instanceof Error ? e.message : 'No se pudo iniciar Nueva Partida +',
      );
    } finally {
      setResetting(false);
    }
  }

  const branchTotals = useMemo(() => {
    const scores = state?.branchScores ?? {
      SYNDICATE: 0,
      MAGNATE: 0,
      SHADOW: 0,
      LAW: 0,
    };
    const total =
      scores.SYNDICATE + scores.MAGNATE + scores.SHADOW + scores.LAW;
    return { scores, total };
  }, [state]);

  const unlockedEndingIds = useMemo(
    () => new Set((state?.unlockedEndings ?? []).map((e) => e.id)),
    [state],
  );

  if (!token) {
    return (
      <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-6 text-center text-sm text-zinc-400">
        Inicia sesión para entrar en la campaña noir de VidaLoca (+18).
      </div>
    );
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-28 animate-pulse rounded-xl border border-zinc-800 bg-zinc-900/60" />
        <div className="h-64 animate-pulse rounded-xl border border-zinc-800 bg-zinc-900/60" />
      </div>
    );
  }

  if (!state || !meta) {
    return (
      <div className="rounded-xl border border-red-500/35 bg-red-950/25 p-5 text-sm text-red-200">
        <p>{errMsg || 'Campaña no disponible en este momento.'}</p>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            void load();
          }}
          className="mt-3 rounded-lg border border-red-400/40 bg-red-500/15 px-3 py-1.5 text-xs font-medium text-red-100 hover:bg-red-500/25"
        >
          Reintentar
        </button>
      </div>
    );
  }

  const progressPct = Math.round(
    (state.completedCount / Math.max(1, state.totalChapters)) * 100,
  );
  const completedSet = new Set(state.completedChapters);

  return (
    <div className="space-y-5">
      {/* Header & Player Telemetry */}
      <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-zinc-950 via-zinc-900/95 to-amber-950/20 p-5 shadow-xl">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-300">
                +18 Noir España
              </span>
              <span className="rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                Partida #{state.playthroughCount}
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${BRANCH_STYLE[state.activeBranch].badge}`}
              >
                Rama: {BRANCH_STYLE[state.activeBranch].label}
              </span>
            </div>
            <h2 className="mt-2 text-xl font-bold tracking-tight text-amber-300">
              {meta.title}
            </h2>
            <p className="mt-1 max-w-2xl text-xs text-zinc-400">
              {meta.subtitle}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/80 px-2.5 py-1.5 text-xs">
              <div className="text-[10px] text-zinc-500">Euros</div>
              <div className="font-bold text-emerald-300">
                {state.player.euros.toLocaleString('es-ES')} €
              </div>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/80 px-2.5 py-1.5 text-xs">
              <div className="text-[10px] text-zinc-500">VidaCoins</div>
              <div className="font-bold text-amber-300">
                {state.player.vidaCoins} VC
              </div>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/80 px-2.5 py-1.5 text-xs">
              <div className="text-[10px] text-zinc-500">Nivel</div>
              <div className="font-bold text-zinc-100">
                {state.player.level}{' '}
                <span className="font-normal text-zinc-500">
                  ({state.player.xp} XP)
                </span>
              </div>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/80 px-2.5 py-1.5 text-xs">
              <div className="text-[10px] text-zinc-500">Reputación</div>
              <div className="font-bold text-violet-300">
                {state.player.reputation}
              </div>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/80 px-2.5 py-1.5 text-xs">
              <div className="text-[10px] text-zinc-500">Calor</div>
              <div
                className={`font-bold ${
                  state.player.heat >= 70
                    ? 'text-rose-400'
                    : state.player.heat >= 35
                      ? 'text-amber-300'
                      : 'text-sky-300'
                }`}
              >
                {state.player.heat}/100
              </div>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/80 px-2.5 py-1.5 text-xs">
              <div className="text-[10px] text-zinc-500">Facción</div>
              <div className="font-bold text-zinc-200">
                {FACTION_LABELS[state.player.faction] ?? state.player.faction}
              </div>
            </div>
          </div>
        </div>

        {/* 4-City Campaign Progress */}
        <div className="mt-5 space-y-2">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Progreso de la Campaña (4 Ciudades)</span>
            <span className="font-semibold text-amber-300">
              {state.completedCount} / {state.totalChapters} capítulos (
              {progressPct}%)
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-zinc-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-400 transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="grid grid-cols-2 gap-2 pt-1 md:grid-cols-4">
            {meta.acts.map((act) => {
              const actDone = act.chapters.filter((ch) =>
                completedSet.has(ch.id),
              ).length;
              const isActive = state.currentChapter?.act === act.act;
              return (
                <div
                  key={act.act}
                  className={`rounded-lg border px-3 py-2 text-xs transition ${
                    isActive
                      ? 'border-amber-500/60 bg-amber-500/10 text-amber-200'
                      : actDone === act.chapterCount
                        ? 'border-emerald-500/35 bg-emerald-950/20 text-emerald-200'
                        : 'border-zinc-800 bg-zinc-950/60 text-zinc-500'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold">Acto {act.roman}</span>
                    <span className="text-[10px]">
                      {actDone}/{act.chapterCount}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] font-medium text-zinc-200">
                    {act.city}
                  </div>
                  <div className="mt-1.5 flex gap-1">
                    {act.chapters.map((ch) => (
                      <span
                        key={ch.id}
                        className={`h-1.5 flex-1 rounded-full ${
                          completedSet.has(ch.id)
                            ? 'bg-emerald-400'
                            : state.currentChapter?.id === ch.id
                              ? 'bg-amber-400'
                              : 'bg-zinc-800'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {errMsg && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-2.5 text-xs text-red-200">
          {errMsg}
        </div>
      )}

      {/* Last Choice Outcome Banner */}
      {outcome && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/25 p-3.5 text-xs text-emerald-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-semibold text-emerald-300">
                Decisión registrada:
              </span>{' '}
              {outcome.chapterTitle} — «{outcome.choiceLabel}»
            </div>
            <button
              type="button"
              onClick={() => setOutcome(null)}
              className="text-[10px] text-zinc-400 hover:text-zinc-200"
            >
              Ocultar
            </button>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
            {outcome.eurosDelta !== 0 && (
              <span
                className={`rounded border px-2 py-0.5 ${
                  outcome.eurosDelta > 0
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-500/15 text-rose-200'
                }`}
              >
                {formatSigned(outcome.eurosDelta, ' €')}
              </span>
            )}
            {outcome.vidaCoinsDelta !== 0 && (
              <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-amber-200">
                {formatSigned(outcome.vidaCoinsDelta, ' VC')}
              </span>
            )}
            {outcome.xpDelta !== 0 && (
              <span className="rounded border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-sky-200">
                {formatSigned(outcome.xpDelta, ' XP')}
              </span>
            )}
            {outcome.reputationDelta !== 0 && (
              <span className="rounded border border-violet-500/40 bg-violet-500/15 px-2 py-0.5 text-violet-200">
                {formatSigned(outcome.reputationDelta, ' Rep')}
              </span>
            )}
            {outcome.heatDelta !== 0 && (
              <span
                className={`rounded border px-2 py-0.5 ${
                  outcome.heatDelta > 0
                    ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
                    : 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                }`}
              >
                {formatSigned(outcome.heatDelta, ' Calor')}
              </span>
            )}
            {outcome.factionShift && (
              <span className="rounded border border-zinc-600 bg-zinc-800/80 px-2 py-0.5 text-zinc-200">
                Facción:{' '}
                {FACTION_LABELS[outcome.factionShift] ?? outcome.factionShift}
              </span>
            )}
            {outcome.leveledUp && (
              <span className="rounded border border-amber-400/60 bg-amber-500/25 px-2 py-0.5 font-bold text-amber-200">
                ¡Nivel {outcome.newLevel}!
              </span>
            )}
          </div>
        </div>
      )}

      {/* Active Chapter Stage OR Ending Epilogue */}
      {state.isCompleted && state.endingUnlocked ? (
        <div
          className={`rounded-2xl border p-6 shadow-2xl ${ENDING_BORDER[state.endingUnlocked.badgeColor]}`}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl">
              <div className="text-[11px] font-bold uppercase tracking-[0.2em] opacity-80">
                Final Desbloqueado · {state.endingUnlocked.subtitle}
              </div>
              <h3 className="mt-1.5 text-2xl font-extrabold tracking-tight text-white">
                {state.endingUnlocked.title}
              </h3>
              <div className="mt-1 text-xs font-medium opacity-85">
                {state.endingUnlocked.factionLabel} ·{' '}
                {state.unlockedEndings.length} / {meta.totalEndings} finales
                conseguidos
              </div>
              <p className="mt-4 text-sm leading-relaxed text-zinc-100/90">
                {state.endingUnlocked.epilogue}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleReset()}
              disabled={resetting}
              className="rounded-xl border border-amber-400/60 bg-amber-500/20 px-5 py-2.5 text-sm font-bold text-amber-200 transition hover:bg-amber-500/30 disabled:opacity-50"
            >
              {resetting ? 'Reiniciando...' : 'Nueva Partida +'}
            </button>
          </div>
        </div>
      ) : (
        state.currentChapter && (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950/90 p-6 shadow-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 font-bold uppercase tracking-wider text-amber-300">
                Acto {state.currentChapter.actRoman}
              </span>
              <span className="rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 font-semibold text-zinc-200">
                {state.currentChapter.city}
              </span>
              <span className="text-zinc-500">
                Capítulo {state.currentChapter.orderInAct} / 3 ·{' '}
                {state.currentChapter.locationLabel}
              </span>
            </div>

            <h3 className="mt-3 text-2xl font-bold tracking-tight text-white">
              {state.currentChapter.title}
            </h3>

            <blockquote className="mt-4 rounded-xl border-l-2 border-amber-500/70 bg-zinc-900/70 px-5 py-4 text-sm leading-relaxed text-zinc-200">
              {state.currentChapter.narrative}
            </blockquote>

            <div className="mt-5 grid gap-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Elige tu movimiento
              </div>
              {state.currentChapter.choices.map((choice) => {
                const style = BRANCH_STYLE[choice.branchTag];
                const isBusy = busyChoiceId === choice.id;
                return (
                  <button
                    key={choice.id}
                    type="button"
                    disabled={Boolean(busyChoiceId)}
                    onClick={() =>
                      void handleChoose(state.currentChapter!.id, choice.id)
                    }
                    className={`group w-full rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${style.borderHover}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-zinc-100 group-hover:text-white">
                        {isBusy ? 'Ejecutando decisión...' : choice.label}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${style.badge}`}
                      >
                        {style.label}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-zinc-400">
                      {choice.consequenceHint}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )
      )}

      {/* Lower Grid: Branch Meter + Endings Gallery */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Branch Dominance Meter */}
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-4">
          <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
            Dominancia de Ramas
          </h4>
          <p className="mt-0.5 text-[11px] text-zinc-500">
            Tu perfil moral y táctico en esta partida define el equilibrio final
            en Ibiza.
          </p>
          <div className="mt-4 space-y-3">
            {(
              ['SYNDICATE', 'MAGNATE', 'SHADOW', 'LAW'] as StoryBranchTag[]
            ).map((tag) => {
              const count = branchTotals.scores[tag];
              const pct =
                branchTotals.total > 0
                  ? Math.round((count / branchTotals.total) * 100)
                  : 0;
              const style = BRANCH_STYLE[tag];
              return (
                <div key={tag}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 font-medium text-zinc-200">
                      <span className={`h-2 w-2 rounded-full ${style.dot}`} />
                      {style.label}
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      {count} dec. ({pct}%)
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-zinc-900">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${style.bar}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Unlocked Endings Gallery */}
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-4">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
              Galería de Finales
            </h4>
            <span className="text-[11px] font-semibold text-amber-300">
              {state.unlockedEndings.length} / {meta.totalEndings}
            </span>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {meta.endings.map((ending) => {
              const unlocked = unlockedEndingIds.has(ending.id);
              return (
                <div
                  key={ending.id}
                  className={`rounded-lg border p-3 transition ${
                    unlocked
                      ? ENDING_BORDER[ending.badgeColor]
                      : 'border-zinc-800/80 bg-zinc-900/40 text-zinc-500'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
                    <span>{BRANCH_STYLE[ending.branchTag].label}</span>
                    <span>{unlocked ? 'Desbloqueado' : 'Bloqueado'}</span>
                  </div>
                  <div
                    className={`mt-1 text-xs font-bold ${unlocked ? 'text-white' : 'text-zinc-400'}`}
                  >
                    {ending.title}
                  </div>
                  <div className="mt-0.5 text-[10px] opacity-80">
                    {ending.subtitle}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Decision Timeline */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-4">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
            Línea Temporal de Decisiones
          </h4>
          <span className="text-[11px] text-zinc-500">
            {state.decisionHistory.length} registrada(s)
          </span>
        </div>

        {state.decisionHistory.length === 0 ? (
          <p className="mt-3 text-xs text-zinc-500">
            Aún no has tomado ninguna decisión en esta partida. Elige tu primer
            movimiento en Madrid Centro.
          </p>
        ) : (
          <ol className="mt-3 space-y-2 border-l border-zinc-800 pl-4">
            {[...state.decisionHistory].reverse().map((item) => {
              const style = BRANCH_STYLE[item.branchTag];
              return (
                <li
                  key={`${item.chapterId}-${item.decidedAt}`}
                  className="relative"
                >
                  <span
                    className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-zinc-950 ${style.dot}`}
                  />
                  <div className="rounded-lg border border-zinc-800/80 bg-zinc-900/50 p-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-zinc-200">
                        Acto {item.act} · {item.city} — {item.chapterTitle}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${style.badge}`}
                      >
                        {style.label}
                      </span>
                    </div>
                    <p className="mt-1 text-zinc-400">«{item.choiceLabel}»</p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
