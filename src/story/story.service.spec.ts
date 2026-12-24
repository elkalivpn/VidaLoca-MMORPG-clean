import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Currency, FactionType, Prisma, TransactionType } from '@prisma/client';
import { StoryService, StoryProgressRecord } from './story.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  INITIAL_CHAPTER_ID,
  STORY_ACTS,
  STORY_CHAPTERS,
  STORY_ENDINGS,
  TOTAL_STORY_CHAPTERS,
  validateStoryGraph,
} from './story.constants';

interface MockPlayerState {
  id: string;
  userId: string;
  displayName: string;
  euros: Prisma.Decimal;
  vidaCoins: number;
  xp: number;
  level: number;
  reputation: number;
  heat: number;
  faction: FactionType;
}

describe('StoryService', () => {
  let service: StoryService;
  let dbPlayer: MockPlayerState | null;
  let dbProgress: StoryProgressRecord | null;
  let txLogs: Array<Record<string, unknown>>;

  let prisma: {
    player: {
      findUnique: jest.Mock;
      update: jest.Mock;
    };
    storyProgress: {
      findUnique: jest.Mock;
      create: jest.Mock;
      upsert: jest.Mock;
      update: jest.Mock;
    };
    transactionLog: {
      create: jest.Mock;
    };
    $transaction: jest.Mock;
  };

  function cloneProgress(p: StoryProgressRecord): StoryProgressRecord {
    return {
      ...p,
      completedChapters: [...p.completedChapters],
      decisionHistory: [...p.decisionHistory],
      storyFlags: [...p.storyFlags],
      branchScores: { ...p.branchScores },
      unlockedEndings: [...p.unlockedEndings],
    };
  }

  beforeEach(async () => {
    dbPlayer = {
      id: 'player-1',
      userId: 'user-1',
      displayName: 'Don Mateo',
      euros: new Prisma.Decimal('1000.00'),
      vidaCoins: 5,
      xp: 0,
      level: 1,
      reputation: 10,
      heat: 10,
      faction: FactionType.CIVILIAN,
    };
    dbProgress = null;
    txLogs = [];

    prisma = {
      player: {
        findUnique: jest.fn(({ where }: { where: { userId: string } }) => {
          if (dbPlayer && dbPlayer.userId === where.userId) {
            return Promise.resolve({ ...dbPlayer });
          }
          return Promise.resolve(null);
        }),
        update: jest.fn(({ data }: { data: Record<string, unknown> }) => {
          if (!dbPlayer) throw new Error('No player');
          dbPlayer = {
            ...dbPlayer,
            ...(data as Partial<MockPlayerState>),
          };
          return Promise.resolve({ ...dbPlayer });
        }),
      },
      storyProgress: {
        findUnique: jest.fn(({ where }: { where: { playerId: string } }) => {
          if (dbProgress && dbProgress.playerId === where.playerId) {
            return Promise.resolve(cloneProgress(dbProgress));
          }
          return Promise.resolve(null);
        }),
        create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
          dbProgress = {
            id: 'story-1',
            ...(data as Omit<StoryProgressRecord, 'id'>),
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          return Promise.resolve(cloneProgress(dbProgress));
        }),
        upsert: jest.fn(
          ({
            where,
            create,
          }: {
            where: { playerId: string };
            create: Record<string, unknown>;
            update: Record<string, unknown>;
          }) => {
            if (dbProgress && dbProgress.playerId === where.playerId) {
              return Promise.resolve(cloneProgress(dbProgress));
            }
            dbProgress = {
              id: 'story-1',
              ...(create as Omit<StoryProgressRecord, 'id'>),
              createdAt: new Date(),
              updatedAt: new Date(),
            };
            return Promise.resolve(cloneProgress(dbProgress));
          },
        ),
        update: jest.fn(({ data }: { data: Record<string, unknown> }) => {
          if (!dbProgress) throw new Error('No progress');
          dbProgress = {
            ...dbProgress,
            ...(data as Partial<StoryProgressRecord>),
            updatedAt: new Date(),
          };
          return Promise.resolve(cloneProgress(dbProgress));
        }),
      },
      transactionLog: {
        create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
          txLogs.push(data);
          return Promise.resolve(data);
        }),
      },
      $transaction: jest.fn((cb: (tx: typeof prisma) => unknown) =>
        Promise.resolve(cb(prisma)),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [StoryService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<StoryService>(StoryService);
  });

  describe('campaign graph integrity', () => {
    it('contains 4 acts, 12 chapters (3 per city), zero dead ends, and 4 reachable endings', () => {
      const report = validateStoryGraph();
      expect(report.valid).toBe(true);
      expect(report.errors).toEqual([]);
      expect(STORY_ACTS).toHaveLength(4);
      expect(STORY_CHAPTERS).toHaveLength(12);
      expect(TOTAL_STORY_CHAPTERS).toBe(12);
      expect(STORY_ENDINGS).toHaveLength(4);
      expect(report.reachableEndings.sort()).toEqual([
        'fantasma_gotico',
        'infiltrado_estado',
        'magnate_puerto_banus',
        'rey_gran_via',
      ]);
    });

    it('getCampaignMeta returns public structure without leaking internal flags', () => {
      const meta = service.getCampaignMeta();
      expect(meta.totalChapters).toBe(12);
      expect(meta.totalActs).toBe(4);
      expect(meta.totalEndings).toBe(4);
      expect(meta.initialChapterId).toBe(INITIAL_CHAPTER_ID);
      expect(JSON.stringify(meta)).not.toContain('setFlags');
    });
  });

  describe('getState', () => {
    it('throws NotFoundException when player does not exist', async () => {
      dbPlayer = null;
      await expect(service.getState('missing-user')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('bootstraps initial StoryProgress at mad_01_llamada', async () => {
      const state = await service.getState('user-1');

      expect(state.currentChapter?.id).toBe('mad_01_llamada');
      expect(state.currentChapter?.city).toBe('Madrid');
      expect(state.currentChapter?.act).toBe(1);
      expect(state.completedCount).toBe(0);
      expect(state.totalChapters).toBe(12);
      expect(state.isCompleted).toBe(false);
      expect(state.endingUnlocked).toBeNull();
      expect(state.unlockedEndings).toEqual([]);
      expect(state.playthroughCount).toBe(1);
      expect(state.player.euros).toBe(1000);
      expect(prisma.storyProgress.upsert).toHaveBeenCalledTimes(1);
    });
  });

  describe('makeChoice', () => {
    it('applies stat deltas, faction shift, story flags, branch scores and TransactionLog atomically', async () => {
      const res = await service.makeChoice('user-1', {
        chapterId: 'mad_01_llamada',
        choiceId: 'mad_01_clonar_sombra',
      });

      expect(res.currentChapter?.id).toBe('mad_02_neon');
      expect(res.player.euros).toBe(1600);
      expect(res.player.vidaCoins).toBe(15);
      expect(res.player.xp).toBe(140);
      expect(res.player.reputation).toBe(18);
      expect(res.player.heat).toBe(8);
      expect(res.player.faction).toBe(FactionType.CYBER_HACKER);
      expect(res.branchScores.SHADOW).toBe(1);
      expect(res.activeBranch).toBe('SHADOW');
      expect(res.completedChapters).toEqual(['mad_01_llamada']);
      expect(res.decisionHistory).toHaveLength(1);
      expect(dbProgress?.storyFlags).toContain('mad_wiretap_copy');

      expect(txLogs).toHaveLength(2);
      expect(txLogs[0]).toMatchObject({
        playerId: 'player-1',
        type: TransactionType.EARN,
        currency: Currency.EUR,
        reference: 'story:mad_01_llamada:mad_01_clonar_sombra',
      });
      expect(txLogs[1]).toMatchObject({
        playerId: 'player-1',
        type: TransactionType.EARN,
        currency: Currency.VIDACOIN,
        reference: 'story:mad_01_llamada:mad_01_clonar_sombra',
      });

      expect(res.lastChoiceOutcome).toMatchObject({
        chapterId: 'mad_01_llamada',
        choiceId: 'mad_01_clonar_sombra',
        eurosDelta: 600,
        vidaCoinsDelta: 10,
        xpDelta: 140,
        reputationDelta: 8,
        heatDelta: -2,
        factionShift: FactionType.CYBER_HACKER,
        unlockedEnding: null,
      });
    });

    it('clamps euros >= 0, heat 0..100, and logs PENALTY on negative euros delta', async () => {
      dbPlayer!.euros = new Prisma.Decimal('200.00');
      dbPlayer!.heat = 95;

      // Move to mad_02_neon -> mad_03_cruce
      await service.makeChoice('user-1', {
        chapterId: 'mad_01_llamada',
        choiceId: 'mad_01_bajar_sindicato',
      });
      // Now drop euros low before taking mad_03_jet_magnate (-600 EUR)
      dbPlayer!.euros = new Prisma.Decimal('250.00');
      await service.makeChoice('user-1', {
        chapterId: 'mad_02_neon',
        choiceId: 'mad_02_golpe_mesa',
      });
      // mad_02_golpe_mesa adds +20 heat -> clamped at 100
      expect(dbPlayer!.heat).toBe(100);

      // Force euros to 250 right before mad_03_jet_magnate (-600 EUR)
      dbPlayer!.euros = new Prisma.Decimal('250.00');
      txLogs.length = 0;

      const res = await service.makeChoice('user-1', {
        chapterId: 'mad_03_cruce',
        choiceId: 'mad_03_jet_magnate',
      });

      expect(res.player.euros).toBe(0);
      expect(res.lastChoiceOutcome.eurosDelta).toBe(-250);
      expect(txLogs).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            type: TransactionType.PENALTY,
            currency: Currency.EUR,
          }),
        ]),
      );
      const eurLog = txLogs.find((l) => l.currency === Currency.EUR);
      expect((eurLog?.amount as Prisma.Decimal).toNumber()).toBe(250);
    });

    it('rejects out-of-sequence chapterId (anti-skip / anti-replay) with ConflictException', async () => {
      await service.getState('user-1');

      await expect(
        service.makeChoice('user-1', {
          chapterId: 'ibz_03_juicio',
          choiceId: 'ibz_03_trono_fuego',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('rejects invalid choiceId with BadRequestException', async () => {
      await service.getState('user-1');

      await expect(
        service.makeChoice('user-1', {
          chapterId: 'mad_01_llamada',
          choiceId: 'invented_choice',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('unlocks all 4 distinct endings depending on choices and prevents replay after completion', async () => {
      async function playRun(choices: Array<[string, string]>) {
        let last: Awaited<ReturnType<StoryService['makeChoice']>> | null = null;
        for (const [chapterId, choiceId] of choices) {
          last = await service.makeChoice('user-1', { chapterId, choiceId });
        }
        return last!;
      }

      // Run 1: Rey de la Gran Vía
      const run1 = await playRun([
        ['mad_01_llamada', 'mad_01_bajar_sindicato'],
        ['mad_02_neon', 'mad_02_golpe_mesa'],
        ['mad_03_cruce', 'mad_03_convoy_sindicato'],
        ['mar_01_muelle', 'mar_01_extorsion_muelle'],
        ['mar_02_yate', 'mar_02_tomar_cubierta'],
        ['mar_03_pacto', 'mar_03_pacto_sangre'],
        ['bcn_01_sombras', 'bcn_01_emboscada_ramblas'],
        ['bcn_02_puerto', 'bcn_02_asalto_nocturno'],
        ['bcn_03_traicion', 'bcn_03_purga_total'],
        ['ibz_01_botafoch', 'ibz_01_confrontacion'],
        ['ibz_02_boveda', 'ibz_02_fuerza_bruta'],
        ['ibz_03_juicio', 'ibz_03_trono_fuego'],
      ]);
      expect(run1.isCompleted).toBe(true);
      expect(run1.endingUnlocked?.id).toBe('rey_gran_via');
      expect(run1.lastChoiceOutcome.newlyUnlockedEnding).toBe(true);
      expect(run1.currentChapter).toBeNull();
      expect(run1.completedCount).toBe(12);
      expect(run1.player.level).toBeGreaterThan(1);

      // Anti-replay after ending unlocked
      await expect(
        service.makeChoice('user-1', {
          chapterId: 'ibz_03_juicio',
          choiceId: 'ibz_03_imperio_oro',
        }),
      ).rejects.toThrow(ConflictException);

      // Reset -> New Game+ preserves unlockedEndings and increments playthroughCount
      const reset1 = await service.resetCampaign('user-1');
      expect(reset1.playthroughCount).toBe(2);
      expect(reset1.currentChapter?.id).toBe('mad_01_llamada');
      expect(reset1.completedCount).toBe(0);
      expect(reset1.decisionHistory).toEqual([]);
      expect(reset1.isCompleted).toBe(false);
      expect(reset1.unlockedEndings.map((e) => e.id)).toEqual(['rey_gran_via']);

      // Run 2: Magnate de Puerto Banús
      const run2 = await playRun([
        ['mad_01_llamada', 'mad_01_negociar_magnate'],
        ['mad_02_neon', 'mad_02_fantasma_servidores'],
        ['mad_03_cruce', 'mad_03_jet_magnate'],
        ['mar_01_muelle', 'mar_01_gala_magnate'],
        ['mar_02_yate', 'mar_02_fideicomiso'],
        ['mar_03_pacto', 'mar_03_pacto_sangre'],
        ['bcn_01_sombras', 'bcn_01_opa_hotelera'],
        ['bcn_02_puerto', 'bcn_02_manifiesto_falso'],
        ['bcn_03_traicion', 'bcn_03_golpe_corporativo'],
        ['ibz_01_botafoch', 'ibz_01_comprar_noche'],
        ['ibz_02_boveda', 'ibz_02_fuerza_bruta'],
        ['ibz_03_juicio', 'ibz_03_imperio_oro'],
      ]);
      expect(run2.endingUnlocked?.id).toBe('magnate_puerto_banus');
      expect(run2.unlockedEndings.map((e) => e.id)).toEqual([
        'rey_gran_via',
        'magnate_puerto_banus',
      ]);

      // Run 3: Fantasma del Gótico (pure SHADOW path -> SHADOW_OR_LAW resolves to fantasma_gotico)
      await service.resetCampaign('user-1');
      const run3 = await playRun([
        ['mad_01_llamada', 'mad_01_clonar_sombra'],
        ['mad_02_neon', 'mad_02_fantasma_servidores'],
        ['mad_03_cruce', 'mad_03_jet_magnate'],
        ['mar_01_muelle', 'mar_01_enlace_sombra'],
        ['mar_02_yate', 'mar_02_clonar_servidor'],
        ['mar_03_pacto', 'mar_03_filtrar_lista'],
        ['bcn_01_sombras', 'bcn_01_red_clandestina'],
        ['bcn_02_puerto', 'bcn_02_manifiesto_falso'],
        ['bcn_03_traicion', 'bcn_03_golpe_corporativo'],
        ['ibz_01_botafoch', 'ibz_01_transpondedor'],
        ['ibz_02_boveda', 'ibz_02_descifrar_sombra'],
        ['ibz_03_juicio', 'ibz_03_ultimo_corte'],
      ]);
      expect(run3.endingUnlocked?.id).toBe('fantasma_gotico');
      expect(run3.activeBranch).toBe('SHADOW');

      // Run 4: Infiltrado del Estado (LAW path -> SHADOW_OR_LAW resolves to infiltrado_estado)
      const reset3 = await service.resetCampaign('user-1');
      expect(reset3.playthroughCount).toBe(4);
      const run4 = await playRun([
        ['mad_01_llamada', 'mad_01_clonar_sombra'],
        ['mad_02_neon', 'mad_02_inspectora_vega'],
        ['mad_03_cruce', 'mad_03_ruta_oficial'],
        ['mar_01_muelle', 'mar_01_enlace_sombra'],
        ['mar_02_yate', 'mar_02_fideicomiso'],
        ['mar_03_pacto', 'mar_03_inmunidad'],
        ['bcn_01_sombras', 'bcn_01_red_clandestina'],
        ['bcn_02_puerto', 'bcn_02_intercepcion'],
        ['bcn_03_traicion', 'bcn_03_expediente_final'],
        ['ibz_01_botafoch', 'ibz_01_transpondedor'],
        ['ibz_02_boveda', 'ibz_02_sellar_evidencia'],
        ['ibz_03_juicio', 'ibz_03_ultimo_corte'],
      ]);
      expect(run4.endingUnlocked?.id).toBe('infiltrado_estado');
      expect(run4.activeBranch).toBe('LAW');
      expect(run4.unlockedEndings).toHaveLength(4);
    });
  });
});
