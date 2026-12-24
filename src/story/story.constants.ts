import { FactionType } from '@prisma/client';

export type StoryBranchTag = 'SYNDICATE' | 'MAGNATE' | 'SHADOW' | 'LAW';

export type StoryZoneId =
  'madrid_centro' | 'puerto_banus' | 'barcelona_gotico' | 'ibiza_daltvila';

export type StoryEndingId =
  | 'rey_gran_via'
  | 'magnate_puerto_banus'
  | 'fantasma_gotico'
  | 'infiltrado_estado';

export interface StoryChoiceEffects {
  eurosDelta: number;
  vidaCoinsDelta: number;
  xpDelta: number;
  reputationDelta: number;
  heatDelta: number;
  factionShift?: FactionType;
  setFlags?: string[];
}

export interface StoryChoiceDef {
  id: string;
  label: string;
  consequenceHint: string;
  branchTag: StoryBranchTag;
  nextChapterId: string | null;
  effects: StoryChoiceEffects;
  endingId?: StoryEndingId;
  endingResolution?: 'SHADOW_OR_LAW';
}

export interface StoryChapterDef {
  id: string;
  act: 1 | 2 | 3 | 4;
  orderInAct: 1 | 2 | 3;
  city: 'Madrid' | 'Marbella' | 'Barcelona' | 'Ibiza';
  zoneId: StoryZoneId;
  title: string;
  locationLabel: string;
  narrative: string;
  choices: StoryChoiceDef[];
}

export interface StoryActDef {
  act: 1 | 2 | 3 | 4;
  roman: 'I' | 'II' | 'III' | 'IV';
  city: 'Madrid' | 'Marbella' | 'Barcelona' | 'Ibiza';
  zoneId: StoryZoneId;
  title: string;
  subtitle: string;
  chapterIds: string[];
}

export interface StoryEndingDef {
  id: StoryEndingId;
  title: string;
  subtitle: string;
  branchTag: StoryBranchTag;
  factionLabel: string;
  epilogue: string;
  badgeColor: 'rose' | 'amber' | 'violet' | 'sky';
}

export interface BranchScores {
  SYNDICATE: number;
  MAGNATE: number;
  SHADOW: number;
  LAW: number;
}

export const INITIAL_CHAPTER_ID = 'mad_01_llamada';

export const EMPTY_BRANCH_SCORES: BranchScores = {
  SYNDICATE: 0,
  MAGNATE: 0,
  SHADOW: 0,
  LAW: 0,
};

export const STORY_BRANCH_META: Record<
  StoryBranchTag,
  { label: string; description: string; accent: string }
> = {
  SYNDICATE: {
    label: 'Sindicato',
    description: 'Sangre, pólvora y lealtad absoluta bajo la ley de la calle.',
    accent: 'rose',
  },
  MAGNATE: {
    label: 'Magnate',
    description:
      'Corbatas de seda, banca offshore y poder que no deja huellas.',
    accent: 'amber',
  },
  SHADOW: {
    label: 'Sombra',
    description: 'Códigos cifrados, identidades borradas y control invisible.',
    accent: 'violet',
  },
  LAW: {
    label: 'Ley',
    description: 'Placas ocultas, inmunidad pactada y el Estado como arma.',
    accent: 'sky',
  },
};

export const STORY_ACTS: StoryActDef[] = [
  {
    act: 1,
    roman: 'I',
    city: 'Madrid',
    zoneId: 'madrid_centro',
    title: 'Madrid Centro',
    subtitle: 'Gran Vía · Donde se compra el silencio',
    chapterIds: ['mad_01_llamada', 'mad_02_neon', 'mad_03_cruce'],
  },
  {
    act: 2,
    roman: 'II',
    city: 'Marbella',
    zoneId: 'puerto_banus',
    title: 'Marbella',
    subtitle: 'Puerto Banús · Lujo sucio y salitre',
    chapterIds: ['mar_01_muelle', 'mar_02_yate', 'mar_03_pacto'],
  },
  {
    act: 3,
    roman: 'III',
    city: 'Barcelona',
    zoneId: 'barcelona_gotico',
    title: 'Barcelona',
    subtitle: 'Barrio Gótico & Las Ramblas · Cuchillos de piedra',
    chapterIds: ['bcn_01_sombras', 'bcn_02_puerto', 'bcn_03_traicion'],
  },
  {
    act: 4,
    roman: 'IV',
    city: 'Ibiza',
    zoneId: 'ibiza_daltvila',
    title: 'Ibiza',
    subtitle: 'Marina Botafoch · El juicio del amanecer',
    chapterIds: ['ibz_01_botafoch', 'ibz_02_boveda', 'ibz_03_juicio'],
  },
];

export const STORY_ENDINGS: StoryEndingDef[] = [
  {
    id: 'rey_gran_via',
    title: 'Rey de la Gran Vía',
    subtitle: 'Dominio Syndicate',
    branchTag: 'SYNDICATE',
    factionLabel: 'Sindicato Ibérico',
    epilogue:
      'El humo del último puro se mezcla con la lluvia sobre el edificio Schweppes. Los jefes de Madrid, Marbella, Barcelona e Ibiza ya no hablan de alianzas: te besan el sello. Tu nombre no aparece en el BOE, pero decide quién respira cada lunes en la capital.',
    badgeColor: 'rose',
  },
  {
    id: 'magnate_puerto_banus',
    title: 'Magnate de Puerto Banús',
    subtitle: 'Imperio Entrepreneur',
    branchTag: 'MAGNATE',
    factionLabel: 'Holding Costa Dorada',
    epilogue:
      'Comandaste la guerra sin mancharte el esmoquin. Las cuentas suizas se fusionaron con fondos inmobiliarios de la Costa del Sol y un consejo de administración te aplaude mientras brindas en cubierta. En España no eres un criminal: eres el mercado.',
    badgeColor: 'amber',
  },
  {
    id: 'fantasma_gotico',
    title: 'Fantasma del Gótico',
    subtitle: 'Leyenda Shadow / Hacker',
    branchTag: 'SHADOW',
    factionLabel: 'Célula Cero',
    epilogue:
      'Al salir el sol en Ibiza tu rostro ya no existe en los servidores de la Policía ni en los archivos de las familias. Solo quedan tus llaves cifradas moviendo millones en silencio desde un piso de piedra frente al Barrio Gótico. Nadie puede cazar un rumor.',
    badgeColor: 'violet',
  },
  {
    id: 'infiltrado_estado',
    title: 'Infiltrado del Estado',
    subtitle: 'Ley y Justicia',
    branchTag: 'LAW',
    factionLabel: 'Unidad Especial del Estado',
    epilogue:
      'El libro mayor sellado aterriza sobre la mesa de la Audiencia Nacional antes de que despegue el último jet de Botafoch. Cae toda la cúpula de las cuatro ciudades. Te conceden un pasaporte limpio y una plaza discreta en la sombra del Estado: nunca serás libre, pero hoy ganó la ley.',
    badgeColor: 'sky',
  },
];

export const STORY_ENDINGS_BY_ID: Record<StoryEndingId, StoryEndingDef> =
  STORY_ENDINGS.reduce(
    (acc, ending) => {
      acc[ending.id] = ending;
      return acc;
    },
    {} as Record<StoryEndingId, StoryEndingDef>,
  );

export const STORY_CHAPTERS: StoryChapterDef[] = [
  // ─── ACTO I — MADRID CENTRO (GRAN VÍA) ──────────────────────────────────
  {
    id: 'mad_01_llamada',
    act: 1,
    orderInAct: 1,
    city: 'Madrid',
    zoneId: 'madrid_centro',
    title: 'La Llamada de las Tres',
    locationLabel: 'Azotea de Gran Vía · 03:17 AM',
    narrative:
      'La lluvia de octubre empapa el asfalto frente al neón rojo de Callao. Tu teléfono encriptado vibra una sola vez: «El viejo ha caído en la M-30. Deja un cuaderno negro con las cuatro llaves de España. Quien lo abra esta semana se queda el país.» Abajo, un Mercedes blindado aguarda con las luces apagadas y una sirena lejana corta el silencio de Madrid.',
    choices: [
      {
        id: 'mad_01_bajar_sindicato',
        label: 'Bajar al Mercedes y reclamar la deuda de sangre',
        consequenceHint:
          '+900 € · +120 XP · +15 Rep · +12 Calor · Rama Sindicato',
        branchTag: 'SYNDICATE',
        nextChapterId: 'mad_02_neon',
        effects: {
          eurosDelta: 900,
          vidaCoinsDelta: 0,
          xpDelta: 120,
          reputationDelta: 15,
          heatDelta: 12,
          factionShift: FactionType.SYNDICATE,
          setFlags: ['mad_inherited_debt'],
        },
      },
      {
        id: 'mad_01_negociar_magnate',
        label: 'Citar al albacea en el salón privado del Palace',
        consequenceHint:
          '+1.400 € · +100 XP · +12 Rep · +4 Calor · Rama Magnate',
        branchTag: 'MAGNATE',
        nextChapterId: 'mad_02_neon',
        effects: {
          eurosDelta: 1400,
          vidaCoinsDelta: 0,
          xpDelta: 100,
          reputationDelta: 12,
          heatDelta: 4,
          factionShift: FactionType.ENTREPRENEUR,
          setFlags: ['mad_palace_ledger'],
        },
      },
      {
        id: 'mad_01_clonar_sombra',
        label: 'Pinchar el repetidor y copiar el mensaje antes de responder',
        consequenceHint:
          '+600 € · +10 VC · +140 XP · +8 Rep · -2 Calor · Rama Sombra',
        branchTag: 'SHADOW',
        nextChapterId: 'mad_02_neon',
        effects: {
          eurosDelta: 600,
          vidaCoinsDelta: 10,
          xpDelta: 140,
          reputationDelta: 8,
          heatDelta: -2,
          factionShift: FactionType.CYBER_HACKER,
          setFlags: ['mad_wiretap_copy'],
        },
      },
    ],
  },
  {
    id: 'mad_02_neon',
    act: 1,
    orderInAct: 2,
    city: 'Madrid',
    zoneId: 'madrid_centro',
    title: 'Neón y Pólvora en Callao',
    locationLabel: 'Sótano de Club Eclipse · Gran Vía',
    narrative:
      'Bajo una pista de cristal tintado, los matones de la vieja guardia brindan con ginebra cara mientras esperan el relevo. En el reservado del fondo te aguardan dos sobres: uno huele a pólvora y cuero nuevo; el otro lleva el membrete frío de una inspectora de Asuntos Internos que conoce tu nombre real desde 2021.',
    choices: [
      {
        id: 'mad_02_golpe_mesa',
        label: 'Entrar armado y partir la mesa con el tesorero',
        consequenceHint:
          '+1.800 € · +180 XP · +25 Rep · +20 Calor · Rama Sindicato',
        branchTag: 'SYNDICATE',
        nextChapterId: 'mad_03_cruce',
        effects: {
          eurosDelta: 1800,
          vidaCoinsDelta: 0,
          xpDelta: 180,
          reputationDelta: 25,
          heatDelta: 20,
          setFlags: ['mad_club_purged'],
        },
      },
      {
        id: 'mad_02_fantasma_servidores',
        label: 'Vaciar las cámaras y vender la grabación a un rival',
        consequenceHint:
          '+1.100 € · +15 VC · +160 XP · +18 Rep · +2 Calor · Rama Sombra',
        branchTag: 'SHADOW',
        nextChapterId: 'mad_03_cruce',
        effects: {
          eurosDelta: 1100,
          vidaCoinsDelta: 15,
          xpDelta: 160,
          reputationDelta: 18,
          heatDelta: 2,
          setFlags: ['mad_blackmail_tape'],
        },
      },
      {
        id: 'mad_02_inspectora_vega',
        label: 'Reunirte con la Inspectora Vega en el callejón trasero',
        consequenceHint:
          '+500 € · +20 VC · +190 XP · +14 Rep · -15 Calor · Rama Ley',
        branchTag: 'LAW',
        nextChapterId: 'mad_03_cruce',
        effects: {
          eurosDelta: 500,
          vidaCoinsDelta: 20,
          xpDelta: 190,
          reputationDelta: 14,
          heatDelta: -15,
          factionShift: FactionType.POLICE,
          setFlags: ['mad_vega_contact', 'law_badge_accepted'],
        },
      },
    ],
  },
  {
    id: 'mad_03_cruce',
    act: 1,
    orderInAct: 3,
    city: 'Madrid',
    zoneId: 'madrid_centro',
    title: 'El Cruce de Cibeles',
    locationLabel: 'Nudo de Cibeles · Madrugada',
    narrative:
      'Una llamada desde la costa rompe el empate: el cuaderno negro no está en Madrid, sino en la caja fuerte de un yate atracado en Puerto Banús. Tienes seis horas para elegir cómo cruzas media España antes de que los francotiradores del sur cierren la A-4.',
    choices: [
      {
        id: 'mad_03_convoy_sindicato',
        label: 'Salir en convoy blindado y cobrar peaje a los intermediarios',
        consequenceHint:
          '+2.200 € · +200 XP · +30 Rep · +16 Calor · Rumbo Marbella',
        branchTag: 'SYNDICATE',
        nextChapterId: 'mar_01_muelle',
        effects: {
          eurosDelta: 2200,
          vidaCoinsDelta: 0,
          xpDelta: 200,
          reputationDelta: 30,
          heatDelta: 16,
          setFlags: ['act1_convoy_south'],
        },
      },
      {
        id: 'mad_03_jet_magnate',
        label: 'Fletar un reactor privado con cobertura empresarial',
        consequenceHint:
          '-600 € · +25 VC · +220 XP · +22 Rep · -8 Calor · Rumbo Marbella',
        branchTag: 'MAGNATE',
        nextChapterId: 'mar_01_muelle',
        effects: {
          eurosDelta: -600,
          vidaCoinsDelta: 25,
          xpDelta: 220,
          reputationDelta: 22,
          heatDelta: -8,
          factionShift: FactionType.ENTREPRENEUR,
          setFlags: ['act1_private_jet'],
        },
      },
      {
        id: 'mad_03_ruta_oficial',
        label: 'Cruzar bajo escolta encubierta de la Guardia Civil',
        consequenceHint:
          '+700 € · +18 VC · +210 XP · +16 Rep · -18 Calor · Rumbo Marbella',
        branchTag: 'LAW',
        nextChapterId: 'mar_01_muelle',
        effects: {
          eurosDelta: 700,
          vidaCoinsDelta: 18,
          xpDelta: 210,
          reputationDelta: 16,
          heatDelta: -18,
          factionShift: FactionType.GUARDIA_CIVIL,
          setFlags: ['act1_state_escort'],
        },
      },
    ],
  },

  // ─── ACTO II — MARBELLA (PUERTO BANÚS) ──────────────────────────────────
  {
    id: 'mar_01_muelle',
    act: 2,
    orderInAct: 1,
    city: 'Marbella',
    zoneId: 'puerto_banus',
    title: 'Salitre y Rolex en el Pantalán 7',
    locationLabel: 'Marina de Puerto Banús · Atardecer',
    narrative:
      'El sol se hunde sobre superyates de setenta metros y el aire huele a queroseno, perfume caro y traición. Los hombres del Cártel Marítimo vigilan el acceso al pantalán con gafas espejo. El dueño del cuaderno ofrece una cena privada antes de decidir a qué perro tira el hueso.',
    choices: [
      {
        id: 'mar_01_gala_magnate',
        label: 'Comprar la mesa presidencial y deslumbrar a los inversores',
        consequenceHint:
          '+2.600 € · +210 XP · +26 Rep · +4 Calor · Rama Magnate',
        branchTag: 'MAGNATE',
        nextChapterId: 'mar_02_yate',
        effects: {
          eurosDelta: 2600,
          vidaCoinsDelta: 0,
          xpDelta: 210,
          reputationDelta: 26,
          heatDelta: 4,
          setFlags: ['mar_vip_table'],
        },
      },
      {
        id: 'mar_01_extorsion_muelle',
        label: 'Acorralar al capitán del pantalán y exigir la llave',
        consequenceHint:
          '+3.100 € · +230 XP · +34 Rep · +18 Calor · Rama Sindicato',
        branchTag: 'SYNDICATE',
        nextChapterId: 'mar_02_yate',
        effects: {
          eurosDelta: 3100,
          vidaCoinsDelta: 0,
          xpDelta: 230,
          reputationDelta: 34,
          heatDelta: 18,
          factionShift: FactionType.CARTEL_MARITIMO,
          setFlags: ['mar_captain_broken'],
        },
      },
      {
        id: 'mar_01_enlace_sombra',
        label: 'Infiltrarte entre el servicio con un micrófono láser',
        consequenceHint:
          '+1.200 € · +20 VC · +240 XP · +18 Rep · -4 Calor · Rama Sombra',
        branchTag: 'SHADOW',
        nextChapterId: 'mar_02_yate',
        effects: {
          eurosDelta: 1200,
          vidaCoinsDelta: 20,
          xpDelta: 240,
          reputationDelta: 18,
          heatDelta: -4,
          factionShift: FactionType.CYBER_HACKER,
          setFlags: ['mar_laser_audio'],
        },
      },
    ],
  },
  {
    id: 'mar_02_yate',
    act: 2,
    orderInAct: 2,
    city: 'Marbella',
    zoneId: 'puerto_banus',
    title: 'A Bordo del «Soberana»',
    locationLabel: 'Alta Mar frente a Marbella · 01:40 AM',
    narrative:
      'A dos millas de la costa el móvil pierde cobertura y la música baja a un latido grave. En el despacho de caoba te espera Doña Valeria, viuda de un armador ruso y banquera de tres carteles. Abre un portafolio de titanio con tres salidas: un fideicomiso en Zúrich, un servidor cifrado o una Glock sobre el mapa del Estrecho.',
    choices: [
      {
        id: 'mar_02_fideicomiso',
        label: 'Firmar el fideicomiso offshore y partir los beneficios',
        consequenceHint:
          '+4.000 € · +15 VC · +240 XP · +28 Rep · +3 Calor · Rama Magnate',
        branchTag: 'MAGNATE',
        nextChapterId: 'mar_03_pacto',
        effects: {
          eurosDelta: 4000,
          vidaCoinsDelta: 15,
          xpDelta: 240,
          reputationDelta: 28,
          heatDelta: 3,
          setFlags: ['mar_offshore_escrow'],
        },
      },
      {
        id: 'mar_02_clonar_servidor',
        label: 'Clonar su servidor frío durante el apagón del generador',
        consequenceHint:
          '+1.600 € · +30 VC · +270 XP · +22 Rep · +6 Calor · Rama Sombra',
        branchTag: 'SHADOW',
        nextChapterId: 'mar_03_pacto',
        effects: {
          eurosDelta: 1600,
          vidaCoinsDelta: 30,
          xpDelta: 270,
          reputationDelta: 22,
          heatDelta: 6,
          setFlags: ['mar_server_cloned'],
        },
      },
      {
        id: 'mar_02_tomar_cubierta',
        label: 'Desarmar a la escolta y quedarte con el portafolio completo',
        consequenceHint:
          '+4.600 € · +260 XP · +40 Rep · +22 Calor · Rama Sindicato',
        branchTag: 'SYNDICATE',
        nextChapterId: 'mar_03_pacto',
        effects: {
          eurosDelta: 4600,
          vidaCoinsDelta: 0,
          xpDelta: 260,
          reputationDelta: 40,
          heatDelta: 22,
          setFlags: ['mar_yacht_seized'],
        },
      },
    ],
  },
  {
    id: 'mar_03_pacto',
    act: 2,
    orderInAct: 3,
    city: 'Marbella',
    zoneId: 'puerto_banus',
    title: 'El Pacto del Alborán',
    locationLabel: 'Helipuerto de Nagüeles · 05:10 AM',
    narrative:
      'Las hélices del helicóptero cortan la bruma cálida. La mitad del cuaderno ya es tuya, pero la segunda llave descansa en el puerto de Barcelona, custodiada por la vieja red de los almacenes del Gótico. Valeria te susurra al oído: «Si juegas sucio, Barcelona te come vivo.»',
    choices: [
      {
        id: 'mar_03_pacto_sangre',
        label: 'Sellar la alianza con los capos portuarios del sur',
        consequenceHint:
          '+3.000 € · +260 XP · +35 Rep · +14 Calor · Rumbo Barcelona',
        branchTag: 'SYNDICATE',
        nextChapterId: 'bcn_01_sombras',
        effects: {
          eurosDelta: 3000,
          vidaCoinsDelta: 0,
          xpDelta: 260,
          reputationDelta: 35,
          heatDelta: 14,
          factionShift: FactionType.SYNDICATE,
          setFlags: ['act2_south_alliance'],
        },
      },
      {
        id: 'mar_03_filtrar_lista',
        label:
          'Filtrar la lista de sobornos a la prensa y desaparecer en la niebla',
        consequenceHint:
          '+1.500 € · +28 VC · +290 XP · +24 Rep · -10 Calor · Rumbo Barcelona',
        branchTag: 'SHADOW',
        nextChapterId: 'bcn_01_sombras',
        effects: {
          eurosDelta: 1500,
          vidaCoinsDelta: 28,
          xpDelta: 290,
          reputationDelta: 24,
          heatDelta: -10,
          setFlags: ['act2_press_leak'],
        },
      },
      {
        id: 'mar_03_inmunidad',
        label: 'Firmar inmunidad condicional con la Fiscalía Anticorrupción',
        consequenceHint:
          '+900 € · +32 VC · +300 XP · +20 Rep · -22 Calor · Rumbo Barcelona',
        branchTag: 'LAW',
        nextChapterId: 'bcn_01_sombras',
        effects: {
          eurosDelta: 900,
          vidaCoinsDelta: 32,
          xpDelta: 300,
          reputationDelta: 20,
          heatDelta: -22,
          factionShift: FactionType.GUARDIA_CIVIL,
          setFlags: ['law_immunity_deal'],
        },
      },
    ],
  },

  // ─── ACTO III — BARCELONA (BARRIO GÓTICO & LAS RAMBLAS) ──────────────────
  {
    id: 'bcn_01_sombras',
    act: 3,
    orderInAct: 1,
    city: 'Barcelona',
    zoneId: 'barcelona_gotico',
    title: 'Gárgolas sobre el Gótico',
    locationLabel: 'Carrer del Bisbe · 23:55 PM',
    narrative:
      'Las farolas de hierro fundido proyectan sombras afiladas sobre la piedra húmeda. A dos pasos de Las Ramblas, un enjambre de mensajeros en moto cruza silenciosamente con mochilas térmicas. El hombre que guarda la segunda llave se hace llamar «El Relojero» y solo responde a quien sobrevive una noche en su laberinto.',
    choices: [
      {
        id: 'bcn_01_red_clandestina',
        label: 'Entrar por los túneles de fibra óptica junto a Célula Cero',
        consequenceHint:
          '+2.000 € · +25 VC · +310 XP · +26 Rep · -5 Calor · Rama Sombra',
        branchTag: 'SHADOW',
        nextChapterId: 'bcn_02_puerto',
        effects: {
          eurosDelta: 2000,
          vidaCoinsDelta: 25,
          xpDelta: 310,
          reputationDelta: 26,
          heatDelta: -5,
          factionShift: FactionType.CYBER_HACKER,
          setFlags: ['bcn_fiber_tunnels'],
        },
      },
      {
        id: 'bcn_01_emboscada_ramblas',
        label:
          'Tenderle una emboscada al enlace en plena esquina de Las Ramblas',
        consequenceHint:
          '+3.800 € · +300 XP · +38 Rep · +19 Calor · Rama Sindicato',
        branchTag: 'SYNDICATE',
        nextChapterId: 'bcn_02_puerto',
        effects: {
          eurosDelta: 3800,
          vidaCoinsDelta: 0,
          xpDelta: 300,
          reputationDelta: 38,
          heatDelta: 19,
          setFlags: ['bcn_ramblas_ambush'],
        },
      },
      {
        id: 'bcn_01_opa_hotelera',
        label:
          'Comprar la galería entera y echar al Relojero con sus propios abogados',
        consequenceHint:
          '+4.500 € · +12 VC · +290 XP · +30 Rep · +2 Calor · Rama Magnate',
        branchTag: 'MAGNATE',
        nextChapterId: 'bcn_02_puerto',
        effects: {
          eurosDelta: 4500,
          vidaCoinsDelta: 12,
          xpDelta: 290,
          reputationDelta: 30,
          heatDelta: 2,
          factionShift: FactionType.ENTREPRENEUR,
          setFlags: ['bcn_gallery_buyout'],
        },
      },
    ],
  },
  {
    id: 'bcn_02_puerto',
    act: 3,
    orderInAct: 2,
    city: 'Barcelona',
    zoneId: 'barcelona_gotico',
    title: 'Contenedor 404 en el Muelle Sur',
    locationLabel: 'Terminal Marítima · 02:20 AM',
    narrative:
      'Las grúas del puerto chirrían bajo un cielo color plomo. En el contenedor 404 descansan dos millones en bonos al portador y la llave maestra del último archivo ibicenco. Pero las luces azules ya rodean la avenida paralela: tienes noventa segundos antes de la redada.',
    choices: [
      {
        id: 'bcn_02_asalto_nocturno',
        label: 'Romper el candado con soplete y escapar en lancha rápida',
        consequenceHint:
          '+5.500 € · +320 XP · +45 Rep · +24 Calor · Rama Sindicato',
        branchTag: 'SYNDICATE',
        nextChapterId: 'bcn_03_traicion',
        effects: {
          eurosDelta: 5500,
          vidaCoinsDelta: 0,
          xpDelta: 320,
          reputationDelta: 45,
          heatDelta: 24,
          setFlags: ['bcn_container_stolen'],
        },
      },
      {
        id: 'bcn_02_manifiesto_falso',
        label:
          'Reescribir el manifiesto digital y desviar el contenedor a tu nave',
        consequenceHint:
          '+3.200 € · +35 VC · +350 XP · +32 Rep · +4 Calor · Rama Sombra',
        branchTag: 'SHADOW',
        nextChapterId: 'bcn_03_traicion',
        effects: {
          eurosDelta: 3200,
          vidaCoinsDelta: 35,
          xpDelta: 350,
          reputationDelta: 32,
          heatDelta: 4,
          setFlags: ['bcn_ghost_manifest'],
        },
      },
      {
        id: 'bcn_02_intercepcion',
        label:
          'Abrir el contenedor ante los Mossos y asegurar la cadena de custodia',
        consequenceHint:
          '+1.800 € · +40 VC · +360 XP · +26 Rep · -25 Calor · Rama Ley',
        branchTag: 'LAW',
        nextChapterId: 'bcn_03_traicion',
        effects: {
          eurosDelta: 1800,
          vidaCoinsDelta: 40,
          xpDelta: 360,
          reputationDelta: 26,
          heatDelta: -25,
          factionShift: FactionType.ERTZAINTZA_MOSSOS,
          setFlags: ['bcn_mossos_pact'],
        },
      },
    ],
  },
  {
    id: 'bcn_03_traicion',
    act: 3,
    orderInAct: 3,
    city: 'Barcelona',
    zoneId: 'barcelona_gotico',
    title: 'La Traición de la Catedral',
    locationLabel: 'Plaça de la Seu · Amanecer',
    narrative:
      'Las campanas dan las seis cuando descubres el doble fondo del contenedor: el viejo nunca murió en la M-30. Se esconde en una bóveda blindada bajo Dalt Vila, en Ibiza, manipulando a las tres ciudades para vendérselas al mejor postor extranjero. Todos los hilos convergen en el Mediterráneo.',
    choices: [
      {
        id: 'bcn_03_purga_total',
        label: 'Llamar a tus lugartenientes: esta noche arde la isla',
        consequenceHint:
          '+4.000 € · +340 XP · +42 Rep · +20 Calor · Rumbo Ibiza',
        branchTag: 'SYNDICATE',
        nextChapterId: 'ibz_01_botafoch',
        effects: {
          eurosDelta: 4000,
          vidaCoinsDelta: 0,
          xpDelta: 340,
          reputationDelta: 42,
          heatDelta: 20,
          setFlags: ['act3_blood_vow'],
        },
      },
      {
        id: 'bcn_03_golpe_corporativo',
        label:
          'Congelar sus cuentas suizas y comprar el hotel donde se esconde',
        consequenceHint:
          '+6.000 € · +18 VC · +350 XP · +36 Rep · +4 Calor · Rumbo Ibiza',
        branchTag: 'MAGNATE',
        nextChapterId: 'ibz_01_botafoch',
        effects: {
          eurosDelta: 6000,
          vidaCoinsDelta: 18,
          xpDelta: 350,
          reputationDelta: 36,
          heatDelta: 4,
          setFlags: ['act3_accounts_frozen'],
        },
      },
      {
        id: 'bcn_03_expediente_final',
        label:
          'Mandar copia encriptada a Vega y preparar el cierre final en Ibiza',
        consequenceHint:
          '+2.200 € · +38 VC · +370 XP · +28 Rep · -15 Calor · Rumbo Ibiza',
        branchTag: 'LAW',
        nextChapterId: 'ibz_01_botafoch',
        effects: {
          eurosDelta: 2200,
          vidaCoinsDelta: 38,
          xpDelta: 370,
          reputationDelta: 28,
          heatDelta: -15,
          setFlags: ['act3_evidence_dispatched'],
        },
      },
    ],
  },

  // ─── ACTO IV — IBIZA (MARINA BOTAFOC) ────────────────────────────────────
  {
    id: 'ibz_01_botafoch',
    act: 4,
    orderInAct: 1,
    city: 'Ibiza',
    zoneId: 'ibiza_daltvila',
    title: 'Champán y Pólvora en Botafoch',
    locationLabel: 'Marina Botafoch · 01:05 AM',
    narrative:
      'Bajo los láseres violetas de la bahía, el dinero negro de media Europa se lava en copas de cristal. En la proa del último megayate, las sombras de los cuatro sindicatos te observan sin parpadear. Solo uno cruzará las puertas de piedra de Dalt Vila con el mando intacto.',
    choices: [
      {
        id: 'ibz_01_comprar_noche',
        label:
          'Cerrar el reservado entero y doblegar a los socios con cheques al portador',
        consequenceHint:
          '+7.500 € · +20 VC · +380 XP · +40 Rep · +6 Calor · Rama Magnate',
        branchTag: 'MAGNATE',
        nextChapterId: 'ibz_02_boveda',
        effects: {
          eurosDelta: 7500,
          vidaCoinsDelta: 20,
          xpDelta: 380,
          reputationDelta: 40,
          heatDelta: 6,
          setFlags: ['ibz_vip_dominion'],
        },
      },
      {
        id: 'ibz_01_transpondedor',
        label: 'Secuestrar el transpondedor del yate y apagar toda la marina',
        consequenceHint:
          '+4.000 € · +45 VC · +410 XP · +38 Rep · -6 Calor · Rama Sombra',
        branchTag: 'SHADOW',
        nextChapterId: 'ibz_02_boveda',
        effects: {
          eurosDelta: 4000,
          vidaCoinsDelta: 45,
          xpDelta: 410,
          reputationDelta: 38,
          heatDelta: -6,
          setFlags: ['ibz_blackout_executed'],
        },
      },
      {
        id: 'ibz_01_confrontacion',
        label: 'Anotar una última ronda de plomo en el pantalán de invitados',
        consequenceHint:
          '+6.800 € · +400 XP · +55 Rep · +25 Calor · Rama Sindicato',
        branchTag: 'SYNDICATE',
        nextChapterId: 'ibz_02_boveda',
        effects: {
          eurosDelta: 6800,
          vidaCoinsDelta: 0,
          xpDelta: 400,
          reputationDelta: 55,
          heatDelta: 25,
          setFlags: ['ibz_pier_massacre'],
        },
      },
    ],
  },
  {
    id: 'ibz_02_boveda',
    act: 4,
    orderInAct: 2,
    city: 'Ibiza',
    zoneId: 'ibiza_daltvila',
    title: 'La Bóveda de Dalt Vila',
    locationLabel: 'Subsuelo de la Muralla · 03:45 AM',
    narrative:
      'Tras tres puertas de acero en el corazón de la ciudad antigua te recibe el viejo, envejecido y sereno frente a un escritorio limpio. «No he perdido el imperio», te dice. «Solo buscaba un heredero digno o un verdugo con estómago.» Sobre el mármol descansa el disco maestro de las cuatro ciudades.',
    choices: [
      {
        id: 'ibz_02_fuerza_bruta',
        label: 'Tomar el disco por la fuerza y silenciar la habitación',
        consequenceHint:
          '+8.500 € · +450 XP · +60 Rep · +22 Calor · Rama Sindicato',
        branchTag: 'SYNDICATE',
        nextChapterId: 'ibz_03_juicio',
        effects: {
          eurosDelta: 8500,
          vidaCoinsDelta: 0,
          xpDelta: 450,
          reputationDelta: 60,
          heatDelta: 22,
          setFlags: ['ibz_master_seized'],
        },
      },
      {
        id: 'ibz_02_descifrar_sombra',
        label: 'Inyectar un gusano lógico que disperse la red en mil fantasmas',
        consequenceHint:
          '+5.000 € · +60 VC · +480 XP · +48 Rep · -12 Calor · Rama Sombra',
        branchTag: 'SHADOW',
        nextChapterId: 'ibz_03_juicio',
        effects: {
          eurosDelta: 5000,
          vidaCoinsDelta: 60,
          xpDelta: 480,
          reputationDelta: 48,
          heatDelta: -12,
          setFlags: ['ibz_worm_deployed'],
        },
      },
      {
        id: 'ibz_02_sellar_evidencia',
        label: 'Sellar el disco maestro como prueba judicial irrebatible',
        consequenceHint:
          '+3.000 € · +65 VC · +500 XP · +45 Rep · -30 Calor · Rama Ley',
        branchTag: 'LAW',
        nextChapterId: 'ibz_03_juicio',
        effects: {
          eurosDelta: 3000,
          vidaCoinsDelta: 65,
          xpDelta: 500,
          reputationDelta: 45,
          heatDelta: -30,
          factionShift: FactionType.POLICE,
          setFlags: ['ibz_evidence_sealed'],
        },
      },
    ],
  },
  {
    id: 'ibz_03_juicio',
    act: 4,
    orderInAct: 3,
    city: 'Ibiza',
    zoneId: 'ibiza_daltvila',
    title: 'El Juicio del Amanecer',
    locationLabel: 'Mirador de Dalt Vila · 06:02 AM',
    narrative:
      'El cielo sobre Formentera se tiñe de oro y ceniza. A tus pies duermen los yates, los blindados y los coches sin distintivos esperando una sola orden. El teléfono del viejo vibra por última vez en tu bolsillo: el país entero aguarda el nombre de quien acaba de ganar la noche.',
    choices: [
      {
        id: 'ibz_03_trono_fuego',
        label: 'Reclamar el trono a sangre y fuego sobre la Gran Vía',
        consequenceHint:
          '+18.000 € · +50 VC · +900 XP · +150 Rep · Desbloquea final: Rey de la Gran Vía',
        branchTag: 'SYNDICATE',
        nextChapterId: null,
        endingId: 'rey_gran_via',
        effects: {
          eurosDelta: 18000,
          vidaCoinsDelta: 50,
          xpDelta: 900,
          reputationDelta: 150,
          heatDelta: 25,
          factionShift: FactionType.SYNDICATE,
          setFlags: ['ending_rey_gran_via'],
        },
      },
      {
        id: 'ibz_03_imperio_oro',
        label: 'Blanquear el mapa completo bajo el holding de Puerto Banús',
        consequenceHint:
          '+25.000 € · +60 VC · +850 XP · +130 Rep · -20 Calor · Desbloquea final: Magnate de Puerto Banús',
        branchTag: 'MAGNATE',
        nextChapterId: null,
        endingId: 'magnate_puerto_banus',
        effects: {
          eurosDelta: 25000,
          vidaCoinsDelta: 60,
          xpDelta: 850,
          reputationDelta: 130,
          heatDelta: -20,
          factionShift: FactionType.ENTREPRENEUR,
          setFlags: ['ending_magnate_puerto_banus'],
        },
      },
      {
        id: 'ibz_03_ultimo_corte',
        label:
          'Ejecutar el protocolo final: desaparecer en la red o entregar las pruebas al Estado',
        consequenceHint:
          '+12.000 € · +110 VC · +1.000 XP · +140 Rep · -40 Calor · Final: Fantasma del Gótico o Infiltrado del Estado (según tu ruta)',
        branchTag: 'SHADOW',
        nextChapterId: null,
        endingResolution: 'SHADOW_OR_LAW',
        effects: {
          eurosDelta: 12000,
          vidaCoinsDelta: 110,
          xpDelta: 1000,
          reputationDelta: 140,
          heatDelta: -40,
          setFlags: ['ending_final_protocol'],
        },
      },
    ],
  },
];

export const STORY_CHAPTERS_BY_ID: Record<string, StoryChapterDef> =
  STORY_CHAPTERS.reduce(
    (acc, chapter) => {
      acc[chapter.id] = chapter;
      return acc;
    },
    {} as Record<string, StoryChapterDef>,
  );

export const TOTAL_STORY_CHAPTERS = STORY_CHAPTERS.length;

export function resolveDominantBranch(
  scores: BranchScores,
  fallback: StoryBranchTag = 'SYNDICATE',
): StoryBranchTag {
  const ordered: StoryBranchTag[] = ['SYNDICATE', 'MAGNATE', 'SHADOW', 'LAW'];
  let best: StoryBranchTag = fallback;
  let bestScore = -1;
  for (const tag of ordered) {
    const val = scores[tag] ?? 0;
    if (val > bestScore) {
      bestScore = val;
      best = tag;
    }
  }
  return bestScore > 0 ? best : fallback;
}

export function resolveStoryEnding(
  choice: StoryChoiceDef,
  branchScores: BranchScores,
  storyFlags: string[],
): StoryEndingId | null {
  if (choice.endingId) {
    return choice.endingId;
  }
  if (choice.endingResolution === 'SHADOW_OR_LAW') {
    const flagSet = new Set(storyFlags);
    const sidedWithLaw =
      flagSet.has('ibz_evidence_sealed') ||
      flagSet.has('law_immunity_deal') ||
      flagSet.has('bcn_mossos_pact') ||
      flagSet.has('act3_evidence_dispatched') ||
      branchScores.LAW > branchScores.SHADOW;
    return sidedWithLaw ? 'infiltrado_estado' : 'fantasma_gotico';
  }
  return null;
}

export function validateStoryGraph(): {
  valid: boolean;
  errors: string[];
  reachableEndings: StoryEndingId[];
} {
  const errors: string[] = [];
  const reachableEndings = new Set<StoryEndingId>();

  if (!STORY_CHAPTERS_BY_ID[INITIAL_CHAPTER_ID]) {
    errors.push(`Missing initial chapter: ${INITIAL_CHAPTER_ID}`);
  }

  for (const chapter of STORY_CHAPTERS) {
    if (chapter.choices.length < 2 || chapter.choices.length > 3) {
      errors.push(
        `Chapter ${chapter.id} must have 2-3 choices, found ${chapter.choices.length}`,
      );
    }
    const seenChoiceIds = new Set<string>();
    for (const choice of chapter.choices) {
      if (seenChoiceIds.has(choice.id)) {
        errors.push(`Duplicate choice id ${choice.id} in ${chapter.id}`);
      }
      seenChoiceIds.add(choice.id);

      if (choice.nextChapterId === null) {
        if (!choice.endingId && !choice.endingResolution) {
          errors.push(
            `Dead-end choice ${choice.id} in ${chapter.id} has no nextChapterId or ending`,
          );
        }
        if (choice.endingId) {
          if (!STORY_ENDINGS_BY_ID[choice.endingId]) {
            errors.push(
              `Choice ${choice.id} references unknown ending ${choice.endingId}`,
            );
          } else {
            reachableEndings.add(choice.endingId);
          }
        }
        if (choice.endingResolution === 'SHADOW_OR_LAW') {
          reachableEndings.add('fantasma_gotico');
          reachableEndings.add('infiltrado_estado');
        }
      } else if (!STORY_CHAPTERS_BY_ID[choice.nextChapterId]) {
        errors.push(
          `Broken nextChapterId ${choice.nextChapterId} on choice ${choice.id} in ${chapter.id}`,
        );
      }
    }
  }

  for (const ending of STORY_ENDINGS) {
    if (!reachableEndings.has(ending.id)) {
      errors.push(`Ending ${ending.id} is not reachable`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    reachableEndings: Array.from(reachableEndings),
  };
}
