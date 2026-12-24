import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Currency, FactionType, Prisma, TransactionType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { calculateLevelFromXp } from '../common/utils/level.util';
import { roundEuros, toEuros } from '../common/utils/money.util';
import { MakeStoryChoiceDto } from './dto/story.dto';
import {
  BranchScores,
  EMPTY_BRANCH_SCORES,
  INITIAL_CHAPTER_ID,
  STORY_ACTS,
  STORY_BRANCH_META,
  STORY_CHAPTERS,
  STORY_CHAPTERS_BY_ID,
  STORY_ENDINGS,
  STORY_ENDINGS_BY_ID,
  StoryBranchTag,
  StoryChapterDef,
  StoryEndingDef,
  StoryEndingId,
  TOTAL_STORY_CHAPTERS,
  resolveDominantBranch,
  resolveStoryEnding,
} from './story.constants';

export interface StoryDecisionRecord {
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
    factionShift: FactionType | null;
  };
  endingUnlocked: StoryEndingId | null;
  decidedAt: string;
}

export interface StoryProgressRecord {
  id: string;
  playerId: string;
  currentChapterId: string;
  completedChapters: string[];
  decisionHistory: StoryDecisionRecord[];
  storyFlags: string[];
  branchScores: BranchScores;
  activeBranch: StoryBranchTag;
  endingUnlocked: StoryEndingId | null;
  unlockedEndings: StoryEndingId[];
  playthroughCount: number;
  createdAt?: Date;
  updatedAt?: Date;
}

interface StoryProgressDelegate {
  findUnique(args: { where: { playerId: string } }): Promise<unknown>;
  create(args: { data: Record<string, unknown> }): Promise<unknown>;
  upsert(args: {
    where: { playerId: string };
    create: Record<string, unknown>;
    update: Record<string, unknown>;
  }): Promise<unknown>;
  update(args: {
    where: { playerId: string };
    data: Record<string, unknown>;
  }): Promise<unknown>;
}

interface PlayerSnapshot {
  id: string;
  userId: string;
  displayName: string;
  euros: Prisma.Decimal | number | string;
  vidaCoins: number;
  xp: number;
  level: number;
  reputation: number;
  heat: number;
  faction: FactionType;
}

export interface StoryStateResponse {
  player: {
    id: string;
    displayName: string;
    euros: number;
    vidaCoins: number;
    reputation: number;
    heat: number;
    faction: FactionType;
    level: number;
    xp: number;
  };
  currentChapter: {
    id: string;
    act: number;
    actRoman: string;
    orderInAct: number;
    city: string;
    zoneId: string;
    title: string;
    locationLabel: string;
    narrative: string;
    choices: Array<{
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
        factionShift: FactionType | null;
      };
      endingId: StoryEndingId | null;
      endingResolution: 'SHADOW_OR_LAW' | null;
    }>;
  } | null;
  completedChapters: string[];
  completedCount: number;
  totalChapters: number;
  decisionHistory: StoryDecisionRecord[];
  branchScores: BranchScores;
  activeBranch: StoryBranchTag;
  endingUnlocked: StoryEndingDef | null;
  unlockedEndings: StoryEndingDef[];
  playthroughCount: number;
  isCompleted: boolean;
}

export interface StoryChoiceResponse extends StoryStateResponse {
  lastChoiceOutcome: {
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
    factionShift: FactionType | null;
    leveledUp: boolean;
    newLevel: number;
    unlockedEnding: StoryEndingDef | null;
    newlyUnlockedEnding: boolean;
  };
}

const VALID_FACTIONS = new Set<string>(Object.values(FactionType));
const VALID_BRANCHES = new Set<StoryBranchTag>([
  'SYNDICATE',
  'MAGNATE',
  'SHADOW',
  'LAW',
]);

@Injectable()
export class StoryService {
  constructor(private readonly prisma: PrismaService) {}

  private getStoryDelegate(
    client: PrismaService | Prisma.TransactionClient,
  ): StoryProgressDelegate {
    return (client as unknown as { storyProgress: StoryProgressDelegate })
      .storyProgress;
  }

  private normalizeStringArray(raw: unknown): string[] {
    if (!Array.isArray(raw)) return [];
    return raw.filter((item): item is string => typeof item === 'string');
  }

  private normalizeDecisionHistory(raw: unknown): StoryDecisionRecord[] {
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (item): item is StoryDecisionRecord =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as StoryDecisionRecord).chapterId === 'string' &&
        typeof (item as StoryDecisionRecord).choiceId === 'string',
    );
  }

  private normalizeBranchScores(raw: unknown): BranchScores {
    if (!raw || typeof raw !== 'object') {
      return { ...EMPTY_BRANCH_SCORES };
    }
    const obj = raw as Record<string, unknown>;
    return {
      SYNDICATE:
        typeof obj.SYNDICATE === 'number' && Number.isFinite(obj.SYNDICATE)
          ? obj.SYNDICATE
          : 0,
      MAGNATE:
        typeof obj.MAGNATE === 'number' && Number.isFinite(obj.MAGNATE)
          ? obj.MAGNATE
          : 0,
      SHADOW:
        typeof obj.SHADOW === 'number' && Number.isFinite(obj.SHADOW)
          ? obj.SHADOW
          : 0,
      LAW:
        typeof obj.LAW === 'number' && Number.isFinite(obj.LAW) ? obj.LAW : 0,
    };
  }

  private normalizeEndingIds(raw: unknown): StoryEndingId[] {
    const arr = this.normalizeStringArray(raw);
    return Array.from(
      new Set(
        arr.filter((id): id is StoryEndingId => id in STORY_ENDINGS_BY_ID),
      ),
    );
  }

  private normalizeProgress(raw: unknown): StoryProgressRecord {
    const rec = raw as Record<string, unknown>;
    const rawBranch =
      typeof rec.activeBranch === 'string'
        ? (rec.activeBranch as StoryBranchTag)
        : 'SYNDICATE';
    const rawEnding =
      typeof rec.endingUnlocked === 'string' &&
      rec.endingUnlocked in STORY_ENDINGS_BY_ID
        ? (rec.endingUnlocked as StoryEndingId)
        : null;
    const rawChapterId =
      typeof rec.currentChapterId === 'string' &&
      STORY_CHAPTERS_BY_ID[rec.currentChapterId]
        ? rec.currentChapterId
        : INITIAL_CHAPTER_ID;

    return {
      id: typeof rec.id === 'string' ? rec.id : '',
      playerId: typeof rec.playerId === 'string' ? rec.playerId : '',
      currentChapterId: rawChapterId,
      completedChapters: this.normalizeStringArray(rec.completedChapters),
      decisionHistory: this.normalizeDecisionHistory(rec.decisionHistory),
      storyFlags: this.normalizeStringArray(rec.storyFlags),
      branchScores: this.normalizeBranchScores(rec.branchScores),
      activeBranch: VALID_BRANCHES.has(rawBranch) ? rawBranch : 'SYNDICATE',
      endingUnlocked: rawEnding,
      unlockedEndings: this.normalizeEndingIds(rec.unlockedEndings),
      playthroughCount:
        typeof rec.playthroughCount === 'number' && rec.playthroughCount >= 1
          ? Math.floor(rec.playthroughCount)
          : 1,
      createdAt: rec.createdAt instanceof Date ? rec.createdAt : undefined,
      updatedAt: rec.updatedAt instanceof Date ? rec.updatedAt : undefined,
    };
  }

  private initialProgressData(playerId: string): Record<string, unknown> {
    return {
      playerId,
      currentChapterId: INITIAL_CHAPTER_ID,
      completedChapters: [] as string[],
      decisionHistory: [] as StoryDecisionRecord[],
      storyFlags: [] as string[],
      branchScores: { ...EMPTY_BRANCH_SCORES },
      activeBranch: 'SYNDICATE',
      endingUnlocked: null,
      unlockedEndings: [] as string[],
      playthroughCount: 1,
    };
  }

  private sanitizeChapter(chapter: StoryChapterDef) {
    const actMeta = STORY_ACTS.find((a) => a.act === chapter.act);
    return {
      id: chapter.id,
      act: chapter.act,
      actRoman: actMeta?.roman ?? 'I',
      orderInAct: chapter.orderInAct,
      city: chapter.city,
      zoneId: chapter.zoneId,
      title: chapter.title,
      locationLabel: chapter.locationLabel,
      narrative: chapter.narrative,
      choices: chapter.choices.map((c) => ({
        id: c.id,
        label: c.label,
        consequenceHint: c.consequenceHint,
        branchTag: c.branchTag,
        previewEffects: {
          eurosDelta: c.effects.eurosDelta,
          vidaCoinsDelta: c.effects.vidaCoinsDelta,
          xpDelta: c.effects.xpDelta,
          reputationDelta: c.effects.reputationDelta,
          heatDelta: c.effects.heatDelta,
          factionShift: c.effects.factionShift ?? null,
        },
        endingId: c.endingId ?? null,
        endingResolution: c.endingResolution ?? null,
      })),
    };
  }

  private buildStateResponse(
    player: PlayerSnapshot,
    progress: StoryProgressRecord,
  ): StoryStateResponse {
    const currentChapterDef = progress.endingUnlocked
      ? null
      : (STORY_CHAPTERS_BY_ID[progress.currentChapterId] ??
        STORY_CHAPTERS_BY_ID[INITIAL_CHAPTER_ID]);

    const endingDef = progress.endingUnlocked
      ? (STORY_ENDINGS_BY_ID[progress.endingUnlocked] ?? null)
      : null;

    const unlockedEndings = progress.unlockedEndings
      .map((id) => STORY_ENDINGS_BY_ID[id])
      .filter((item): item is StoryEndingDef => Boolean(item));

    return {
      player: {
        id: player.id,
        displayName: player.displayName,
        euros: toEuros(player.euros),
        vidaCoins: player.vidaCoins,
        reputation: player.reputation,
        heat: player.heat,
        faction: player.faction,
        level: player.level,
        xp: player.xp,
      },
      currentChapter: currentChapterDef
        ? this.sanitizeChapter(currentChapterDef)
        : null,
      completedChapters: progress.completedChapters,
      completedCount: progress.completedChapters.length,
      totalChapters: TOTAL_STORY_CHAPTERS,
      decisionHistory: progress.decisionHistory,
      branchScores: progress.branchScores,
      activeBranch: progress.activeBranch,
      endingUnlocked: endingDef,
      unlockedEndings,
      playthroughCount: progress.playthroughCount,
      isCompleted: Boolean(progress.endingUnlocked),
    };
  }

  getCampaignMeta() {
    return {
      title: 'Campaña Noir: Las 4 Ciudades de España (+18)',
      subtitle:
        'Un thriller interactivo de decisiones irreversibles entre Madrid, Marbella, Barcelona e Ibiza.',
      initialChapterId: INITIAL_CHAPTER_ID,
      totalChapters: TOTAL_STORY_CHAPTERS,
      totalActs: STORY_ACTS.length,
      totalEndings: STORY_ENDINGS.length,
      acts: STORY_ACTS.map((act) => ({
        act: act.act,
        roman: act.roman,
        city: act.city,
        zoneId: act.zoneId,
        title: act.title,
        subtitle: act.subtitle,
        chapterCount: act.chapterIds.length,
        chapters: act.chapterIds.map((chapterId) => {
          const ch = STORY_CHAPTERS_BY_ID[chapterId];
          return {
            id: ch.id,
            orderInAct: ch.orderInAct,
            title: ch.title,
            locationLabel: ch.locationLabel,
          };
        }),
      })),
      branches: STORY_BRANCH_META,
      endings: STORY_ENDINGS,
      branchingSummary: {
        branches: ['SYNDICATE', 'MAGNATE', 'SHADOW', 'LAW'] as StoryBranchTag[],
        choicesPerChapter: STORY_CHAPTERS.reduce(
          (acc, ch) => {
            acc[ch.id] = ch.choices.length;
            return acc;
          },
          {} as Record<string, number>,
        ),
      },
    };
  }

  async getState(userId: string): Promise<StoryStateResponse> {
    const player = (await this.prisma.player.findUnique({
      where: { userId },
    })) as PlayerSnapshot | null;

    if (!player) {
      throw new NotFoundException('Perfil de jugador no encontrado');
    }

    const delegate = this.getStoryDelegate(this.prisma);
    const rawProgress = await delegate.upsert({
      where: { playerId: player.id },
      create: this.initialProgressData(player.id),
      update: {},
    });

    const progress = this.normalizeProgress(rawProgress);
    return this.buildStateResponse(player, progress);
  }

  async makeChoice(
    userId: string,
    dto: MakeStoryChoiceDto,
  ): Promise<StoryChoiceResponse> {
    return this.prisma.$transaction(async (tx) => {
      const player = (await tx.player.findUnique({
        where: { userId },
      })) as PlayerSnapshot | null;

      if (!player) {
        throw new NotFoundException('Perfil de jugador no encontrado');
      }

      const delegate = this.getStoryDelegate(tx);
      const existingRaw = await delegate.findUnique({
        where: { playerId: player.id },
      });

      const progressRaw =
        existingRaw ??
        (await delegate.create({
          data: this.initialProgressData(player.id),
        }));

      const progress = this.normalizeProgress(progressRaw);

      if (progress.endingUnlocked) {
        throw new ConflictException(
          'La campaña actual ya ha finalizado. Inicia Nueva Partida + para explorar otro final.',
        );
      }

      if (dto.chapterId !== progress.currentChapterId) {
        throw new ConflictException(
          `Capítulo fuera de secuencia. Tu capítulo activo es "${progress.currentChapterId}".`,
        );
      }

      const chapter = STORY_CHAPTERS_BY_ID[progress.currentChapterId];
      if (!chapter) {
        throw new NotFoundException('Capítulo de historia no encontrado');
      }

      const choice = chapter.choices.find((c) => c.id === dto.choiceId);
      if (!choice) {
        throw new BadRequestException(
          `La decisión "${dto.choiceId}" no pertenece al capítulo "${chapter.id}".`,
        );
      }

      // Compute clamped stat deltas
      const currentEuros = toEuros(player.euros);
      const nextEuros = roundEuros(
        Math.max(0, currentEuros + choice.effects.eurosDelta),
      );
      const appliedEurosDelta = roundEuros(nextEuros - currentEuros);

      const currentVida = player.vidaCoins;
      const nextVida = Math.max(0, currentVida + choice.effects.vidaCoinsDelta);
      const appliedVidaDelta = nextVida - currentVida;

      const nextXp = Math.max(0, player.xp + choice.effects.xpDelta);
      const appliedXpDelta = nextXp - player.xp;
      const calculatedLevel = calculateLevelFromXp(nextXp);
      const nextLevel = Math.max(player.level, calculatedLevel);
      const leveledUp = nextLevel > player.level;

      const nextReputation = Math.max(
        0,
        player.reputation + choice.effects.reputationDelta,
      );
      const appliedRepDelta = nextReputation - player.reputation;

      const nextHeat = Math.min(
        100,
        Math.max(0, player.heat + choice.effects.heatDelta),
      );
      const appliedHeatDelta = nextHeat - player.heat;

      const validFactionShift =
        choice.effects.factionShift &&
        VALID_FACTIONS.has(choice.effects.factionShift)
          ? choice.effects.factionShift
          : null;

      // Update player stats atomically
      const updatedPlayer = (await tx.player.update({
        where: { id: player.id },
        data: {
          euros: new Prisma.Decimal(nextEuros.toFixed(2)),
          vidaCoins: nextVida,
          xp: nextXp,
          level: nextLevel,
          reputation: nextReputation,
          heat: nextHeat,
          ...(validFactionShift ? { faction: validFactionShift } : {}),
        },
      })) as PlayerSnapshot;

      // Record economy audit logs when real currency moved
      const reference = `story:${chapter.id}:${choice.id}`;
      if (appliedEurosDelta !== 0) {
        await tx.transactionLog.create({
          data: {
            playerId: player.id,
            type:
              appliedEurosDelta > 0
                ? TransactionType.EARN
                : TransactionType.PENALTY,
            amount: new Prisma.Decimal(Math.abs(appliedEurosDelta).toFixed(2)),
            currency: Currency.EUR,
            reason: `Historia (${chapter.city}): ${chapter.title}`,
            reference,
          },
        });
      }

      if (appliedVidaDelta !== 0) {
        await tx.transactionLog.create({
          data: {
            playerId: player.id,
            type:
              appliedVidaDelta > 0
                ? TransactionType.EARN
                : TransactionType.PENALTY,
            amount: new Prisma.Decimal(Math.abs(appliedVidaDelta).toFixed(2)),
            currency: Currency.VIDACOIN,
            reason: `Historia (${chapter.city}): ${chapter.title}`,
            reference,
          },
        });
      }

      // Compute persistent flags, scores & ending resolution
      const nextFlags = Array.from(
        new Set([...progress.storyFlags, ...(choice.effects.setFlags ?? [])]),
      );

      const provisionalScores: BranchScores = {
        SYNDICATE: progress.branchScores.SYNDICATE,
        MAGNATE: progress.branchScores.MAGNATE,
        SHADOW: progress.branchScores.SHADOW,
        LAW: progress.branchScores.LAW,
      };

      const endingId =
        choice.nextChapterId === null
          ? resolveStoryEnding(choice, provisionalScores, nextFlags)
          : null;

      const effectiveBranchTag: StoryBranchTag =
        endingId === 'infiltrado_estado' &&
        choice.endingResolution === 'SHADOW_OR_LAW'
          ? 'LAW'
          : choice.branchTag;

      const nextScores: BranchScores = {
        ...provisionalScores,
        [effectiveBranchTag]: provisionalScores[effectiveBranchTag] + 1,
      };

      const nextActiveBranch = resolveDominantBranch(
        nextScores,
        effectiveBranchTag,
      );

      const nextCompletedChapters = progress.completedChapters.includes(
        chapter.id,
      )
        ? progress.completedChapters
        : [...progress.completedChapters, chapter.id];

      const decisionRecord: StoryDecisionRecord = {
        chapterId: chapter.id,
        chapterTitle: chapter.title,
        city: chapter.city,
        act: chapter.act,
        choiceId: choice.id,
        choiceLabel: choice.label,
        branchTag: effectiveBranchTag,
        appliedEffects: {
          eurosDelta: appliedEurosDelta,
          vidaCoinsDelta: appliedVidaDelta,
          xpDelta: appliedXpDelta,
          reputationDelta: appliedRepDelta,
          heatDelta: appliedHeatDelta,
          factionShift: validFactionShift,
        },
        endingUnlocked: endingId,
        decidedAt: new Date().toISOString(),
      };

      const nextHistory = [...progress.decisionHistory, decisionRecord];
      const newlyUnlockedEnding =
        endingId !== null && !progress.unlockedEndings.includes(endingId);
      const nextUnlockedEndings = endingId
        ? Array.from(new Set([...progress.unlockedEndings, endingId]))
        : progress.unlockedEndings;

      const nextChapterId =
        choice.nextChapterId !== null
          ? choice.nextChapterId
          : progress.currentChapterId;

      const savedRaw = await delegate.update({
        where: { playerId: player.id },
        data: {
          currentChapterId: nextChapterId,
          completedChapters: nextCompletedChapters,
          decisionHistory: nextHistory,
          storyFlags: nextFlags,
          branchScores: nextScores,
          activeBranch: nextActiveBranch,
          endingUnlocked: endingId,
          unlockedEndings: nextUnlockedEndings,
        },
      });

      const savedProgress = this.normalizeProgress(savedRaw);
      const baseState = this.buildStateResponse(updatedPlayer, savedProgress);
      const unlockedEndingDef = endingId
        ? (STORY_ENDINGS_BY_ID[endingId] ?? null)
        : null;

      return {
        ...baseState,
        lastChoiceOutcome: {
          chapterId: chapter.id,
          chapterTitle: chapter.title,
          choiceId: choice.id,
          choiceLabel: choice.label,
          branchTag: effectiveBranchTag,
          eurosDelta: appliedEurosDelta,
          vidaCoinsDelta: appliedVidaDelta,
          xpDelta: appliedXpDelta,
          reputationDelta: appliedRepDelta,
          heatDelta: appliedHeatDelta,
          factionShift: validFactionShift,
          leveledUp,
          newLevel: nextLevel,
          unlockedEnding: unlockedEndingDef,
          newlyUnlockedEnding,
        },
      };
    });
  }

  async resetCampaign(userId: string): Promise<StoryStateResponse> {
    return this.prisma.$transaction(async (tx) => {
      const player = (await tx.player.findUnique({
        where: { userId },
      })) as PlayerSnapshot | null;

      if (!player) {
        throw new NotFoundException('Perfil de jugador no encontrado');
      }

      const delegate = this.getStoryDelegate(tx);
      const existingRaw = await delegate.findUnique({
        where: { playerId: player.id },
      });

      if (!existingRaw) {
        const created = await delegate.create({
          data: this.initialProgressData(player.id),
        });
        return this.buildStateResponse(player, this.normalizeProgress(created));
      }

      const existing = this.normalizeProgress(existingRaw);
      const savedRaw = await delegate.update({
        where: { playerId: player.id },
        data: {
          currentChapterId: INITIAL_CHAPTER_ID,
          completedChapters: [],
          decisionHistory: [],
          storyFlags: [],
          branchScores: { ...EMPTY_BRANCH_SCORES },
          activeBranch: 'SYNDICATE',
          endingUnlocked: null,
          unlockedEndings: existing.unlockedEndings,
          playthroughCount: existing.playthroughCount + 1,
        },
      });

      return this.buildStateResponse(player, this.normalizeProgress(savedRaw));
    });
  }
}
