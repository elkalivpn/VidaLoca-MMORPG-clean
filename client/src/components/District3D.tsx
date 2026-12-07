'use client';

import {
  useEffect,
  useRef,
  useState,
  useCallback,
  type MutableRefObject,
} from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
  animateRealisticHumanRig,
  createCityTextures,
  createRealisticHumanRig,
  createRealisticTrafficCar,
  createRealisticVehicleRig,
  type AvatarRig,
  type VehicleRig,
} from '@/lib/models3d';
import {
  emitCombatPvpHit,
  emitCombatShot,
  type CombatDamagedEvent,
  type PlayerMovePayload,
  type RemoteCombatShot,
  type SpatialPlayer,
  type VoiceSignalEvent,
} from '@/lib/socket';
import type { PlayerAppearance3D, VehicleClass3D } from '@/lib/appearance3d';
import { api } from '@/lib/api';
import { ProximityVoiceManager, type VoiceStateSnapshot } from '@/lib/voice';
import { RADIO_STATIONS, urbanRadio, type RadioStationId } from '@/lib/radio';
import type { ActiveEmoteEntry } from '@/hooks/useRealtime';
import {
  playCrashSfx,
  playEnginePulseSfx,
  playGunshotSfx,
  playHeartbeatSfx,
  playImpactBloodSfx,
  playPoliceSirenSfx,
  playTireScreechSfx,
} from '@/lib/sfx';

export type DistrictAction = {
  id: string;
  label: string;
  description: string;
  lifestyle: string;
  minLevel: number;
  risk: number;
};

export type DistrictPlayerInfo = {
  id?: string;
  displayName?: string;
  level: number;
  euros: number;
  reputation: number;
  heat: number;
  lifestyle: string;
  locationId: string;
  appearance?: PlayerAppearance3D;
};

export interface DistrictPoi {
  id: 'movidas' | 'garaje' | 'piso_franco' | 'comisaria' | 'casino';
  title: string;
  subtitle: string;
  x: number;
  z: number;
  color: string;
  hex: number;
}

export interface ActiveMission3D {
  id: string;
  progress: number;
  status: string;
  template?: {
    id?: string;
    title: string;
    description: string;
    rewardEuros: number;
  };
}

export type CombatHitResult = {
  won?: boolean;
  eurosDelta?: number;
  xpDelta?: number;
  heatDelta?: number;
  damageTaken?: number;
  narrative?: string;
};

export interface District3DProps {
  zoneName: string;
  vibe: string;
  player: DistrictPlayerInfo;
  localPlayerId?: string | null;
  actions: DistrictAction[];
  remotePlayersRef: MutableRefObject<Map<string, SpatialPlayer>>;
  emitMove: (payload: PlayerMovePayload) => void;
  connected?: boolean;
  busy?: boolean;
  lastNarrative?: string;
  onAction: (actionId: string) => Promise<void> | void;
  onSetLifestyle: (lifestyle: string) => Promise<void> | void;
  onSwitchClassic?: () => void;
  onNavigateTab?: (tab: 'vehiculos' | 'propiedades' | 'misiones') => void;
  onCombatHit?: (
    targetType: 'THUG' | 'ENFORCER' | 'RIVAL_CAR',
    weaponUsed?: string,
  ) => Promise<CombatHitResult | void> | void;
  remoteShotsRef?: MutableRefObject<RemoteCombatShot[]>;
  onSubscribeCombatShot?: (cb: (shot: RemoteCombatShot) => void) => () => void;
  onSubscribeCombatDamaged?: (
    cb: (ev: CombatDamagedEvent) => void,
  ) => () => void;
  onRefreshPlayer?: () => Promise<void> | void;
  onChanged?: () => void;
  activeMissions?: ActiveMission3D[];
  onAdvanceMission?: (
    missionId: string,
    approach?: string,
  ) => Promise<void> | void;
  isPassive?: boolean;
  onTogglePassive?: () => void;
  activeEmotesRef?: MutableRefObject<Map<string, ActiveEmoteEntry>>;
  onSendEmote?: (emote: string) => void;
  onSendVoiceSignal?: (signal: VoiceSignalEvent) => void;
  onSubscribeVoiceSignal?: (
    cb: (signal: VoiceSignalEvent) => void,
  ) => () => void;
}

type VibeTheme = {
  sky: number;
  fogDensity: number;
  ground: number;
  asphalt: number;
  sidewalk: number;
  buildingBase: number;
  windowLit: string;
  windowDim: string;
  accent: number;
  accentSecondary: number;
  lampColor: number;
  ambientIntensity: number;
};

const VIBE_THEMES: Record<string, VibeTheme> = {
  business: {
    sky: 0x0b1628,
    fogDensity: 0.015,
    ground: 0x101827,
    asphalt: 0x1a2232,
    sidewalk: 0x2d3748,
    buildingBase: 0x162238,
    windowLit: '#38bdf8',
    windowDim: '#1e3a5f',
    accent: 0x0ea5e9,
    accentSecondary: 0x38bdf8,
    lampColor: 0xbae6fd,
    ambientIntensity: 0.85,
  },
  nightlife: {
    sky: 0x130924,
    fogDensity: 0.017,
    ground: 0x120a1f,
    asphalt: 0x171124,
    sidewalk: 0x2a1f3d,
    buildingBase: 0x1b102e,
    windowLit: '#e879f9',
    windowDim: '#3b1c54',
    accent: 0xa855f7,
    accentSecondary: 0xec4899,
    lampColor: 0xf0abfc,
    ambientIntensity: 0.78,
  },
  luxury: {
    sky: 0x171108,
    fogDensity: 0.013,
    ground: 0x1c160d,
    asphalt: 0x1f1b16,
    sidewalk: 0x3b3326,
    buildingBase: 0x261f15,
    windowLit: '#fbbf24',
    windowDim: '#4a3b1f',
    accent: 0xf59e0b,
    accentSecondary: 0xfde68a,
    lampColor: 0xfef3c7,
    ambientIntensity: 0.9,
  },
  street: {
    sky: 0x1a0d0d,
    fogDensity: 0.016,
    ground: 0x181111,
    asphalt: 0x1e1919,
    sidewalk: 0x332929,
    buildingBase: 0x261a1a,
    windowLit: '#fb923c',
    windowDim: '#45241e',
    accent: 0xef4444,
    accentSecondary: 0xf97316,
    lampColor: 0xfdba74,
    ambientIntensity: 0.8,
  },
  industrial: {
    sky: 0x11161b,
    fogDensity: 0.018,
    ground: 0x14181c,
    asphalt: 0x1d2126,
    sidewalk: 0x2f363d,
    buildingBase: 0x20272e,
    windowLit: '#facc15',
    windowDim: '#374151',
    accent: 0xeab308,
    accentSecondary: 0x94a3b8,
    lampColor: 0xfef08a,
    ambientIntensity: 0.82,
  },
};

const POIS: DistrictPoi[] = [
  {
    id: 'movidas',
    title: 'Club VIP & Movidas',
    subtitle: 'Encargos, golpes y club nocturno',
    x: 11,
    z: -11,
    color: '#f59e0b',
    hex: 0xf59e0b,
  },
  {
    id: 'garaje',
    title: 'Taller / Garaje 3D',
    subtitle: 'Pintura, neón, llantas y vehículos',
    x: -11,
    z: -11,
    color: '#38bdf8',
    hex: 0x38bdf8,
  },
  {
    id: 'piso_franco',
    title: 'Piso Franco 3D',
    subtitle: 'Descanso, calor, alijo y propiedades',
    x: -11,
    z: 11,
    color: '#a855f7',
    hex: 0xa855f7,
  },
  {
    id: 'comisaria',
    title: 'Comisaría / Enfriar Calor',
    subtitle: 'Baja el radar policial',
    x: 11,
    z: 11,
    color: '#ef4444',
    hex: 0xef4444,
  },
  {
    id: 'casino',
    title: 'Casino Clandestino',
    subtitle: 'Ruleta VIP y Dados en vivo',
    x: 15,
    z: -7,
    color: '#ec4899',
    hex: 0xec4899,
  },
];

const SAFE_ZONE_RADIUS = 18;

const MISSION_GPS_SPOTS: Array<[number, number]> = [
  [14, -24],
  [-14, -24],
  [24, 14],
  [-24, 14],
  [0, -28],
  [28, 0],
  [-28, 0],
  [0, 28],
];

function computeMissionGpsPos(missionId: string): { x: number; z: number } {
  let hash = 0;
  for (let i = 0; i < missionId.length; i++) {
    hash = (hash * 31 + missionId.charCodeAt(i)) >>> 0;
  }
  const [x, z] = MISSION_GPS_SPOTS[hash % MISSION_GPS_SPOTS.length];
  return { x, z };
}

type TimeMode = 'auto' | 'day' | 'sunset' | 'night';

const TIME_MODE_LABELS: Record<TimeMode, string> = {
  auto: '🌓 Auto',
  day: '☀️ Día',
  sunset: '🌇 Atardecer',
  night: '🌙 Noche',
};

const EMOTE_OPTIONS = [
  { id: 'saludar', label: '👋 Saludar' },
  { id: 'rendirse', label: '🙌 Rendirse' },
  { id: 'bailar', label: '💃 Bailar' },
  { id: 'flex', label: '💪 Flex' },
  { id: 'policia', label: '🚔 Alto Policía' },
  { id: 'trato', label: '🤝 Trato' },
] as const;

const CAR_PAINT_SWATCHES = [
  { label: 'Obsidiana', hex: '#18181b' },
  { label: 'Rojo Fuego', hex: '#dc2626' },
  { label: 'Azul Cobalto', hex: '#2563eb' },
  { label: 'Ámbar Oro', hex: '#d97706' },
  { label: 'Verde Esmeralda', hex: '#15803d' },
  { label: 'Morado VIP', hex: '#7c3aed' },
  { label: 'Blanco Perla', hex: '#e4e4e7' },
  { label: 'Naranja Apex', hex: '#ea580c' },
] as const;

const NEON_SWATCHES = [
  { label: 'Cian Neón', hex: '#00d4ff' },
  { label: 'Ámbar Oro', hex: '#fbbf24' },
  { label: 'Rosa Club', hex: '#ec4899' },
  { label: 'Verde Toxic', hex: '#22c55e' },
  { label: 'Violeta', hex: '#a855f7' },
  { label: 'Rojo Racing', hex: '#ef4444' },
] as const;

const RIM_GLOW_SWATCHES = [
  { label: 'Cromo', hex: '#e4e4e7', emissive: false },
  { label: 'Oro 24K', hex: '#fbbf24', emissive: true },
  { label: 'Neón Cian', hex: '#38bdf8', emissive: true },
  { label: 'Rosa VIP', hex: '#ec4899', emissive: true },
  { label: 'Esmeralda', hex: '#22c55e', emissive: true },
] as const;

type AABB = {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  h: number;
};

type QualityTier = 'high' | 'medium' | 'low';

const QUALITY_LABELS: Record<QualityTier, string> = {
  high: 'Alto',
  medium: 'Medio',
  low: 'Bajo',
};

const PORT_ZONES = new Set([
  'puerto_banus',
  'vigo_puerto',
  'palma_paseo',
  'ibiza_daltvila',
  'lanzarote_arrecife',
  'valencia_puerto',
]);

type RemoteAvatarEntry = {
  rig: AvatarRig;
  vehicleRig?: VehicleRig;
  vehicleClass?: VehicleClass3D;
  targetPos: THREE.Vector3;
  targetRotY: number;
  isMoving: boolean;
  isDriving: boolean;
  isDrifting: boolean;
  isPassive: boolean;
  displayName: string;
  hp: number;
  hudGroup: THREE.Group;
  hpBarContainer: THREE.Group;
  hpBarFill: THREE.Mesh;
  hpBarMat: THREE.MeshBasicMaterial;
  labelSprite: THREE.Sprite;
  emoteSprite?: THREE.Sprite;
  activeEmoteText?: string;
};

type SmokeParticle = {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
};

type BurstParticle = {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
};

type BulletProjectile = {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  dx: number;
  dz: number;
  speed: number;
  life: number;
  isEnemy: boolean;
  isRemote: boolean;
  weaponType: string;
};

type EnemyThug = {
  id: number;
  rig: AvatarRig;
  hpBarFill: THREE.Mesh;
  hpBarMat: THREE.MeshBasicMaterial;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  aggro: boolean;
  shootCooldown: number;
  patrolPoints: Array<[number, number]>;
  patrolIndex: number;
};

type TrafficCar = {
  group: THREE.Group;
  brakeMat: THREE.MeshStandardMaterial;
  axis: 'x' | 'z';
  dir: 1 | -1;
  laneCoord: number;
  posCoord: number;
  baseSpeed: number;
  currentSpeed: number;
};

type AmbientPedestrian = {
  rig: AvatarRig;
  waypoints: Array<[number, number]>;
  wpIndex: number;
  speed: number;
};

type CombatPulseEffect = {
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  beam: THREE.Mesh;
  beamMat: THREE.MeshBasicMaterial;
  light: THREE.PointLight;
  life: number;
  maxLife: number;
};

const WORLD_LIMIT = 41;

const LIFE_LABEL: Record<string, string> = {
  LEGAL: 'Legal',
  GREY: 'Gris',
  STREET: 'Calle',
};

function createNameLabelSprite(name: string, accent = '#f59e0b'): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 384, 64);
    ctx.fillStyle = 'rgba(9, 9, 11, 0.8)';
    ctx.beginPath();
    ctx.roundRect(10, 12, 364, 38, 12);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#fafafa';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name.slice(0, 28), 192, 32);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(4.1, 0.68, 1);
  sprite.position.set(0, 2.45, 0);
  return sprite;
}

function createEmoteBadgeSprite(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 320, 64);
    ctx.fillStyle = 'rgba(24, 24, 27, 0.92)';
    ctx.beginPath();
    ctx.roundRect(14, 8, 292, 46, 18);
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#fef3c7';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text.slice(0, 22), 160, 32);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(3.4, 0.68, 1);
  sprite.position.set(0, 3.25, 0);
  return sprite;
}

function disposeObject3D(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      geometries.add(mesh.geometry);
    }
    const rawMat = (mesh as { material?: THREE.Material | THREE.Material[] })
      .material;
    if (Array.isArray(rawMat)) {
      for (const m of rawMat) materials.add(m);
    } else if (rawMat) {
      materials.add(rawMat);
    }
  });

  for (const mat of materials) {
    for (const val of Object.values(mat) as unknown[]) {
      const isTex =
        typeof val === 'object' &&
        val !== null &&
        'isTexture' in val &&
        (val as { isTexture?: boolean }).isTexture === true;
      if (isTex) {
        textures.add(val as THREE.Texture);
      }
    }
    mat.dispose();
  }
  for (const geo of geometries) geo.dispose();
  for (const tex of textures) tex.dispose();
}

function detectGamepadBadge(id: string): string {
  const lower = id.toLowerCase();
  if (/dualsense|dualshock|playstation|wireless controller|054c/.test(lower)) {
    return 'PS5 / PlayStation';
  }
  if (/xbox|xinput|045e/.test(lower)) {
    return 'Xbox';
  }
  if (/nintendo|switch|pro controller|joy-con|057e/.test(lower)) {
    return 'Switch Pro';
  }
  return 'Mando';
}

export default function District3D({
  zoneName,
  vibe,
  player,
  localPlayerId,
  actions,
  remotePlayersRef,
  emitMove,
  connected = false,
  busy = false,
  lastNarrative,
  onAction,
  onSetLifestyle,
  onSwitchClassic,
  onNavigateTab,
  onCombatHit,
  remoteShotsRef,
  onSubscribeCombatShot,
  onSubscribeCombatDamaged,
  onRefreshPlayer,
  onChanged,
  activeMissions = [],
  onAdvanceMission,
  isPassive = false,
  onTogglePassive,
  activeEmotesRef,
  onSendEmote,
  onSendVoiceSignal,
  onSubscribeVoiceSignal,
}: District3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const radarCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stickBaseRef = useRef<HTMLDivElement | null>(null);

  const [webglError, setWebglError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [qualityTier, setQualityTier] = useState<QualityTier>(() => {
    if (
      typeof navigator !== 'undefined' &&
      (navigator.hardwareConcurrency ?? 4) < 4
    ) {
      return 'medium';
    }
    return 'high';
  });
  const [nearbyPoi, setNearbyPoi] = useState<DistrictPoi | null>(null);
  const [activePoi, setActivePoi] = useState<DistrictPoi | null>(null);
  const [nearbyMission, setNearbyMission] = useState<ActiveMission3D | null>(
    null,
  );
  const [remoteCount, setRemoteCount] = useState(0);
  const [sprintTouch, setSprintTouch] = useState(false);
  const [inVehicle, setInVehicle] = useState(false);
  const [speedKmh, setSpeedKmh] = useState(0);
  const [isDrifting, setIsDrifting] = useState(false);
  const [driftTouch, setDriftTouch] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [gamepadName, setGamepadName] = useState<string | null>(null);
  const [stickOffset, setStickOffset] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const [rainEnabled, setRainEnabled] = useState(
    vibe === 'street' || vibe === 'nightlife',
  );
  const [timeMode, setTimeMode] = useState<TimeMode>('auto');
  const [cameraMode, setCameraMode] = useState<'3p' | '1p'>('3p');
  const [inSafeZone, setInSafeZone] = useState(true);
  const [emoteWheelOpen, setEmoteWheelOpen] = useState(false);
  const [localEmoteBanner, setLocalEmoteBanner] = useState<string | null>(null);
  const [radioStation, setRadioStation] = useState<RadioStationId>(() =>
    urbanRadio.getStation(),
  );
  const [voiceState, setVoiceState] = useState<VoiceStateSnapshot>({
    pttActive: false,
    muted: false,
    permission: 'prompt',
    connectedPeers: [],
    audiblePeers: [],
    error: null,
  });

  // Live 3D Garaje visual customization overrides
  const [customCarPaint, setCustomCarPaint] = useState<string>('');
  const [customUnderglow, setCustomUnderglow] = useState<string>('');
  const [customRimHex, setCustomRimHex] = useState<string>('');
  const [customRimEmissive, setCustomRimEmissive] = useState(false);

  // Inline Casino Clandestino mini-play inside 3D POI modal
  const [casinoBet, setCasinoBet] = useState(50);
  const [casinoBusy, setCasinoBusy] = useState(false);
  const [casinoFeed, setCasinoFeed] = useState<string | null>(null);
  const [movidasSubtab, setMovidasSubtab] = useState<'actions' | 'vip'>(
    'actions',
  );

  // 60-Second Action Onboarding Tracker
  const [onboarding, setOnboarding] = useState<{
    vehicle: boolean;
    drift: boolean;
    poi: boolean;
    dismissed: boolean;
  }>(() => {
    if (typeof window !== 'undefined') {
      const done = localStorage.getItem('vidaloca_3d_onboarding_done') === '1';
      return { vehicle: done, drift: done, poi: done, dismissed: done };
    }
    return { vehicle: false, drift: false, poi: false, dismissed: false };
  });

  const [hp, setHp] = useState(100);
  const [armor, setArmor] = useState(40);
  const [adrenaline, setAdrenaline] = useState(0);
  const [driftCombo, setDriftCombo] = useState<{
    meters: number;
    points: number;
  }>({ meters: 0, points: 0 });
  const [combatPopup, setCombatPopup] = useState<string | null>(null);
  const [hitFlash, setHitFlash] = useState(0);

  // Input & simulation refs (no React re-render per key press)
  const keysRef = useRef<Record<string, boolean>>({});
  const touchDirRef = useRef<{ x: number; z: number }>({ x: 0, z: 0 });
  const touchThrottleRef = useRef(false);
  const touchBrakeRef = useRef(false);
  const stickPointerIdRef = useRef<number | null>(null);
  const sprintTouchRef = useRef(false);
  const driftTouchRef = useRef(false);
  const inVehicleRef = useRef(false);
  const rainEnabledRef = useRef(rainEnabled);
  const timeModeRef = useRef<TimeMode>(timeMode);
  const cameraModeRef = useRef<'3p' | '1p'>(cameraMode);
  const isPassiveRef = useRef(isPassive);
  const inSafeZoneRef = useRef(true);
  const qualityTierRef = useRef<QualityTier>(qualityTier);
  const applyQualityFnRef = useRef<((tier: QualityTier) => void) | null>(null);
  const applyTimeModeFnRef = useRef<((mode: TimeMode) => void) | null>(null);
  const applyCarTuningFnRef = useRef<(() => void) | null>(null);
  const hideoutRestFnRef = useRef<(() => void) | null>(null);
  const toggleVehicleFnRef = useRef<(() => void) | null>(null);
  const triggerPulseFnRef = useRef<(() => void) | null>(null);
  const triggerMeleeFnRef = useRef<(() => void) | null>(null);
  const rebuildLocalRigsFnRef = useRef<(() => void) | null>(null);
  const nearbyPoiRef = useRef<DistrictPoi | null>(null);
  const activePoiRef = useRef<DistrictPoi | null>(null);
  const nearbyMissionRef = useRef<ActiveMission3D | null>(null);
  const activeMissionsRef = useRef<ActiveMission3D[]>(activeMissions);
  const activeEmotesPropRef = useRef(activeEmotesRef);
  const onAdvanceMissionRef = useRef(onAdvanceMission);
  const onSendEmoteRef = useRef(onSendEmote);
  const onSendVoiceSignalRef = useRef(onSendVoiceSignal);
  const onSubscribeVoiceSignalRef = useRef(onSubscribeVoiceSignal);
  const voiceManagerRef = useRef<ProximityVoiceManager | null>(null);
  const carTuningRef = useRef({
    paint: '',
    underglow: '',
    rimHex: '',
    rimEmissive: false,
  });
  const emitMoveRef = useRef(emitMove);
  const onCombatHitRef = useRef(onCombatHit);
  const onSubscribeCombatShotRef = useRef(onSubscribeCombatShot);
  const onSubscribeCombatDamagedRef = useRef(onSubscribeCombatDamaged);
  const onRefreshPlayerRef = useRef(onRefreshPlayer);
  const onChangedRef = useRef(onChanged);
  const remoteShotsPropRef = useRef(remoteShotsRef);
  const locationIdRef = useRef(player.locationId);
  const localIdRef = useRef(localPlayerId || player.id || '');
  const playerHeatRef = useRef(player.heat || 0);
  const appearanceRef = useRef<PlayerAppearance3D | undefined>(
    player.appearance,
  );
  const poseRef = useRef({
    px: 0,
    pz: 2,
    pRotY: 0,
    cx: 3.5,
    cz: 4.5,
    cHeading: 0,
    inVehicle: false,
  });
  const camOrbitYawRef = useRef(0);
  const camOrbitPitchRef = useRef(0.18);
  const camZoomRef = useRef(1);
  const popupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    emitMoveRef.current = emitMove;
  }, [emitMove]);

  useEffect(() => {
    onCombatHitRef.current = onCombatHit;
  }, [onCombatHit]);

  useEffect(() => {
    onSubscribeCombatShotRef.current = onSubscribeCombatShot;
  }, [onSubscribeCombatShot]);

  useEffect(() => {
    onSubscribeCombatDamagedRef.current = onSubscribeCombatDamaged;
  }, [onSubscribeCombatDamaged]);

  useEffect(() => {
    onRefreshPlayerRef.current = onRefreshPlayer;
  }, [onRefreshPlayer]);

  useEffect(() => {
    onChangedRef.current = onChanged;
  }, [onChanged]);

  useEffect(() => {
    remoteShotsPropRef.current = remoteShotsRef;
  }, [remoteShotsRef]);

  useEffect(() => {
    activeMissionsRef.current = activeMissions;
  }, [activeMissions]);

  useEffect(() => {
    activeEmotesPropRef.current = activeEmotesRef;
  }, [activeEmotesRef]);

  useEffect(() => {
    onAdvanceMissionRef.current = onAdvanceMission;
  }, [onAdvanceMission]);

  useEffect(() => {
    onSendEmoteRef.current = onSendEmote;
  }, [onSendEmote]);

  useEffect(() => {
    onSendVoiceSignalRef.current = onSendVoiceSignal;
  }, [onSendVoiceSignal]);

  useEffect(() => {
    onSubscribeVoiceSignalRef.current = onSubscribeVoiceSignal;
  }, [onSubscribeVoiceSignal]);

  useEffect(() => {
    isPassiveRef.current = isPassive;
  }, [isPassive]);

  useEffect(() => {
    timeModeRef.current = timeMode;
    applyTimeModeFnRef.current?.(timeMode);
  }, [timeMode]);

  useEffect(() => {
    cameraModeRef.current = cameraMode;
  }, [cameraMode]);

  useEffect(() => {
    carTuningRef.current = {
      paint: customCarPaint,
      underglow: customUnderglow,
      rimHex: customRimHex,
      rimEmissive: customRimEmissive,
    };
    applyCarTuningFnRef.current?.();
  }, [customCarPaint, customUnderglow, customRimHex, customRimEmissive]);

  // Load saved local garage tuning
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = localStorage.getItem('vidaloca_car_tuning');
      if (saved) {
        const parsed = JSON.parse(saved) as {
          paint?: string;
          underglow?: string;
          rimHex?: string;
          rimEmissive?: boolean;
        };
        if (parsed.paint) setCustomCarPaint(parsed.paint);
        if (parsed.underglow) setCustomUnderglow(parsed.underglow);
        if (parsed.rimHex) setCustomRimHex(parsed.rimHex);
        if (typeof parsed.rimEmissive === 'boolean') {
          setCustomRimEmissive(parsed.rimEmissive);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Save garage tuning when edited
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!customCarPaint && !customUnderglow && !customRimHex) return;
    try {
      localStorage.setItem(
        'vidaloca_car_tuning',
        JSON.stringify({
          paint: customCarPaint,
          underglow: customUnderglow,
          rimHex: customRimHex,
          rimEmissive: customRimEmissive,
        }),
      );
    } catch {
      // Ignore storage errors
    }
  }, [customCarPaint, customUnderglow, customRimHex, customRimEmissive]);

  // Subscribe to urban radio & cleanup on unmount
  useEffect(() => {
    const unsub = urbanRadio.subscribe((st) => setRadioStation(st));
    return () => {
      unsub();
      urbanRadio.stop();
    };
  }, []);

  // Initialize Proximity Voice Manager
  useEffect(() => {
    const mgr = new ProximityVoiceManager();
    voiceManagerRef.current = mgr;
    mgr.configure({
      localPlayerId: localPlayerId || player.id || '',
      sendSignal: (sig) => onSendVoiceSignalRef.current?.(sig),
      onStateChange: (snap) => setVoiceState(snap),
    });
    const unsubSig = onSubscribeVoiceSignalRef.current?.((sig) => {
      void mgr.handleSignal(sig);
    });
    return () => {
      unsubSig?.();
      mgr.destroy();
      voiceManagerRef.current = null;
    };
  }, [localPlayerId, player.id]);

  // Track 60-Second Onboarding milestones automatically
  useEffect(() => {
    setOnboarding((prev) => {
      const next = {
        vehicle: prev.vehicle || inVehicle,
        drift: prev.drift || isDrifting || driftCombo.meters > 0,
        poi: prev.poi || Boolean(activePoi),
        dismissed: prev.dismissed,
      };
      if (
        next.vehicle === prev.vehicle &&
        next.drift === prev.drift &&
        next.poi === prev.poi
      ) {
        return prev;
      }
      if (
        next.vehicle &&
        next.drift &&
        next.poi &&
        typeof window !== 'undefined'
      ) {
        localStorage.setItem('vidaloca_3d_onboarding_done', '1');
      }
      return next;
    });
  }, [inVehicle, isDrifting, driftCombo.meters, activePoi]);

  useEffect(() => {
    locationIdRef.current = player.locationId;
  }, [player.locationId]);

  useEffect(() => {
    localIdRef.current = localPlayerId || player.id || '';
  }, [localPlayerId, player.id]);

  useEffect(() => {
    playerHeatRef.current = player.heat || 0;
  }, [player.heat]);

  useEffect(() => {
    activePoiRef.current = activePoi;
  }, [activePoi]);

  useEffect(() => {
    rainEnabledRef.current = rainEnabled;
  }, [rainEnabled]);

  useEffect(() => {
    qualityTierRef.current = qualityTier;
    applyQualityFnRef.current?.(qualityTier);
  }, [qualityTier]);

  useEffect(() => {
    setRainEnabled(vibe === 'street' || vibe === 'nightlife');
  }, [vibe]);

  useEffect(() => {
    return () => {
      if (popupTimerRef.current) clearTimeout(popupTimerRef.current);
    };
  }, []);

  const showPopup = useCallback((msg: string) => {
    setCombatPopup(msg);
    if (popupTimerRef.current) clearTimeout(popupTimerRef.current);
    popupTimerRef.current = setTimeout(() => setCombatPopup(null), 2400);
  }, []);

  const lastBuiltKeyRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    appearanceRef.current = player.appearance;
    const nextKey = player.appearance?.appearanceKey;
    if (
      lastBuiltKeyRef.current !== undefined &&
      lastBuiltKeyRef.current !== nextKey
    ) {
      rebuildLocalRigsFnRef.current?.();
    }
    lastBuiltKeyRef.current = nextKey;
  }, [player.appearance]);

  // Detect coarse pointer / touch capability (phones, tablets, iPad, Switch Touch)
  useEffect(() => {
    const detectTouch = () => {
      const coarse =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(pointer: coarse)')?.matches;
      const touchPoints =
        typeof navigator !== 'undefined' && (navigator.maxTouchPoints ?? 0) > 0;
      const hasTouch =
        Boolean(coarse) ||
        Boolean(touchPoints) ||
        (typeof window !== 'undefined' && 'ontouchstart' in window);
      if (hasTouch) setIsTouchDevice(true);
    };
    detectTouch();
    window.addEventListener('touchstart', detectTouch, {
      once: true,
      passive: true,
    });
    return () => window.removeEventListener('touchstart', detectTouch);
  }, []);

  // Detect connected gamepads (PS5 DualSense, Xbox, Switch Pro)
  useEffect(() => {
    const syncGamepads = () => {
      const pads = navigator.getGamepads?.() ?? [];
      const active = Array.from(pads).find((p) => p && p.connected);
      setGamepadName(active ? detectGamepadBadge(active.id) : null);
    };
    syncGamepads();
    window.addEventListener('gamepadconnected', syncGamepads);
    window.addEventListener('gamepaddisconnected', syncGamepads);
    return () => {
      window.removeEventListener('gamepadconnected', syncGamepads);
      window.removeEventListener('gamepaddisconnected', syncGamepads);
    };
  }, []);

  const toggleSprintTouch = useCallback(() => {
    setSprintTouch((prev) => {
      const next = !prev;
      sprintTouchRef.current = next;
      return next;
    });
  }, []);

  const toggleDriftTouch = useCallback(() => {
    setDriftTouch((prev) => {
      const next = !prev;
      driftTouchRef.current = next;
      return next;
    });
  }, []);

  const cycleQualityTier = useCallback(() => {
    setQualityTier((prev) =>
      prev === 'high' ? 'medium' : prev === 'medium' ? 'low' : 'high',
    );
  }, []);

  const handleToggleVehicle = useCallback(() => {
    toggleVehicleFnRef.current?.();
  }, []);

  const handleCombatPulse = useCallback(() => {
    triggerPulseFnRef.current?.();
  }, []);

  const handleMeleeAttack = useCallback(() => {
    triggerMeleeFnRef.current?.();
  }, []);

  const handleInteract = useCallback(() => {
    if (nearbyMissionRef.current && onAdvanceMissionRef.current) {
      const targetMission = nearbyMissionRef.current;
      showPopup(`🎯 Avanzando: ${targetMission.template?.title || 'Misión'}`);
      void Promise.resolve(onAdvanceMissionRef.current(targetMission.id)).then(
        () => {
          setOnboarding((prev) => ({ ...prev, poi: true }));
        },
      );
      return;
    }
    if (nearbyPoiRef.current) {
      setActivePoi(nearbyPoiRef.current);
    }
  }, [showPopup]);

  const cycleTimeMode = useCallback(() => {
    setTimeMode((prev) =>
      prev === 'auto'
        ? 'day'
        : prev === 'day'
          ? 'sunset'
          : prev === 'sunset'
            ? 'night'
            : 'auto',
    );
  }, []);

  const toggleCameraMode = useCallback(() => {
    setCameraMode((prev) => (prev === '3p' ? '1p' : '3p'));
  }, []);

  const triggerEmote = useCallback((label: string) => {
    setEmoteWheelOpen(false);
    setLocalEmoteBanner(label);
    onSendEmoteRef.current?.(label);
    window.setTimeout(() => {
      setLocalEmoteBanner((curr) => (curr === label ? null : curr));
    }, 4200);
  }, []);

  const handleVoicePtt = useCallback((active: boolean) => {
    void voiceManagerRef.current?.setPushToTalk(active);
  }, []);

  const handleToggleVoiceMute = useCallback(() => {
    const mgr = voiceManagerRef.current;
    if (!mgr) return;
    mgr.setMuted(!mgr.getState().muted);
  }, []);

  const handleQuickCasino = useCallback(
    async (
      mode: 'ROULETTE_RED' | 'ROULETTE_BLACK' | 'DICE_HIGH' | 'DICE_LOW',
    ) => {
      if (casinoBusy) return;
      setCasinoBusy(true);
      setCasinoFeed(null);
      try {
        if (mode === 'ROULETTE_RED' || mode === 'ROULETTE_BLACK') {
          const res = await api.casinoRoulette({
            bet: casinoBet,
            currency: 'EUR',
            betType: mode === 'ROULETTE_RED' ? 'RED' : 'BLACK',
          });
          setCasinoFeed(
            res.won
              ? `🎉 ¡Ganaste +${res.payout}€! (${res.outcomeNumber ?? res.resultNumber ?? ''})`
              : `🎲 Salió ${res.outcomeNumber ?? res.resultNumber ?? ''} (${res.color ?? res.resultColor ?? ''})`,
          );
        } else {
          const res = await api.casinoDice({
            bet: casinoBet,
            currency: 'EUR',
            choice: mode === 'DICE_HIGH' ? 'HIGH' : 'LOW',
          });
          setCasinoFeed(
            res.won
              ? `🎉 Dados = ${res.total}: ¡+${res.payout}€!`
              : `🎲 Dados = ${res.total}: sin premio`,
          );
        }
        await onRefreshPlayerRef.current?.();
        onChangedRef.current?.();
      } catch (err: unknown) {
        setCasinoFeed(
          err instanceof Error ? err.message : 'Error en el casino clandestino',
        );
      } finally {
        setCasinoBusy(false);
      }
    },
    [casinoBet, casinoBusy],
  );

  const updateStickFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const el = stickBaseRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const maxR = Math.max(24, rect.width * 0.38);
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      setStickOffset({ x: Math.round(dx), y: Math.round(dy) });
      touchDirRef.current = { x: dx / maxR, z: dy / maxR };
    },
    [],
  );

  const resetStick = useCallback(() => {
    stickPointerIdRef.current = null;
    setStickOffset({ x: 0, y: 0 });
    touchDirRef.current = { x: 0, z: 0 };
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const theme = VIBE_THEMES[vibe] || VIBE_THEMES.street;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(
        'Tu navegador o dispositivo no tiene WebGL disponible para el modo 3D.',
      );
      return;
    }

    setWebglError(null);
    const initialTier = qualityTierRef.current;
    renderer.setPixelRatio(
      initialTier === 'low'
        ? 1
        : initialTier === 'medium'
          ? Math.min(window.devicePixelRatio || 1, 1.5)
          : Math.min(window.devicePixelRatio || 1, 2),
    );
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = initialTier !== 'low';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(theme.sky);
    scene.fog = new THREE.FogExp2(theme.sky, theme.fogDensity);

    // PBR PMREM environment lighting (RoomEnvironment + district sky/neon bounce)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    const roomEnv = new RoomEnvironment();
    const envNeonA = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 4),
      new THREE.MeshBasicMaterial({
        color: theme.accent,
        side: THREE.DoubleSide,
      }),
    );
    envNeonA.position.set(0, 6, -15);
    roomEnv.add(envNeonA);
    const envNeonB = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 4),
      new THREE.MeshBasicMaterial({
        color: theme.lampColor,
        side: THREE.DoubleSide,
      }),
    );
    envNeonB.position.set(12, 5, 10);
    envNeonB.rotation.y = -Math.PI / 3;
    roomEnv.add(envNeonB);
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    disposeObject3D(roomEnv);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.92;

    const camera = new THREE.PerspectiveCamera(
      58,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      180,
    );
    camera.position.set(0, 7.5, 11);

    // Post-processing UnrealBloomPass (active on Alto quality)
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(
        Math.max(1, container.clientWidth),
        Math.max(1, container.clientHeight),
      ),
      0.38,
      0.45,
      0.86,
    );
    composer.addPass(bloomPass);

    const cityTextures = createCityTextures(
      vibe,
      theme.windowLit,
      theme.windowDim,
    );

    // Lights
    const hemi = new THREE.HemisphereLight(
      theme.accentSecondary,
      theme.ground,
      theme.ambientIntensity,
    );
    scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xffffff, 0.85);
    dirLight.position.set(18, 32, 16);
    dirLight.castShadow = initialTier !== 'low';
    dirLight.shadow.mapSize.set(1024, 1024);
    dirLight.shadow.camera.near = 2;
    dirLight.shadow.camera.far = 90;
    dirLight.shadow.camera.left = -46;
    dirLight.shadow.camera.right = 46;
    dirLight.shadow.camera.top = 46;
    dirLight.shadow.camera.bottom = -46;
    dirLight.shadow.bias = -0.0005;
    scene.add(dirLight);

    // Ground
    const groundGeo = new THREE.PlaneGeometry(110, 110);
    const groundMat = new THREE.MeshStandardMaterial({
      color: theme.ground,
      roughness: rainEnabledRef.current ? 0.45 : 0.95,
      metalness: rainEnabledRef.current ? 0.15 : 0,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // Streets (segmented arms eliminate intersection z-fighting)
    const asphaltMat = new THREE.MeshStandardMaterial({
      color: theme.asphalt,
      map: cityTextures.asphaltMap,
      roughnessMap: cityTextures.asphaltRoughness,
      roughness: rainEnabledRef.current ? 0.35 : 0.9,
      metalness: rainEnabledRef.current ? 0.42 : 0.08,
    });
    const roadNS = new THREE.Mesh(new THREE.PlaneGeometry(11, 92), asphaltMat);
    roadNS.rotation.x = -Math.PI / 2;
    roadNS.position.y = 0.015;
    roadNS.receiveShadow = true;
    scene.add(roadNS);

    const roadEWWest = new THREE.Mesh(
      new THREE.PlaneGeometry(40.5, 11),
      asphaltMat,
    );
    roadEWWest.rotation.x = -Math.PI / 2;
    roadEWWest.position.set(-25.75, 0.015, 0);
    roadEWWest.receiveShadow = true;
    scene.add(roadEWWest);

    const roadEWEast = new THREE.Mesh(
      new THREE.PlaneGeometry(40.5, 11),
      asphaltMat,
    );
    roadEWEast.rotation.x = -Math.PI / 2;
    roadEWEast.position.set(25.75, 0.015, 0);
    roadEWEast.receiveShadow = true;
    scene.add(roadEWEast);

    // Dashed road markings
    const dashMat = new THREE.MeshBasicMaterial({
      color: 0xe4e4e7,
      transparent: true,
      opacity: 0.45,
    });
    const dashGeoNS = new THREE.PlaneGeometry(0.24, 2.2);
    const dashGeoEW = new THREE.PlaneGeometry(2.2, 0.24);
    for (let i = -40; i <= 40; i += 6) {
      if (Math.abs(i) < 7) continue;
      const d1 = new THREE.Mesh(dashGeoNS, dashMat);
      d1.rotation.x = -Math.PI / 2;
      d1.position.set(0, 0.025, i);
      scene.add(d1);

      const d2 = new THREE.Mesh(dashGeoEW, dashMat);
      d2.rotation.x = -Math.PI / 2;
      d2.position.set(i, 0.025, 0);
      scene.add(d2);
    }

    // Sidewalks (4 city quadrants)
    const sidewalkMat = new THREE.MeshStandardMaterial({
      color: theme.sidewalk,
      roughness: 0.9,
    });
    const quadrantCenters = [
      [-23, -23],
      [23, -23],
      [-23, 23],
      [23, 23],
    ];
    for (const [qx, qz] of quadrantCenters) {
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(33, 0.16, 33),
        sidewalkMat,
      );
      pad.position.set(qx, 0.08, qz);
      pad.receiveShadow = true;
      scene.add(pad);
    }

    // District Diversity & Architectural Landmarks
    const zoneId = locationIdRef.current;
    const isPortZone = PORT_ZONES.has(zoneId);
    const isIndustrialZone = vibe === 'industrial' || zoneId === 'bilbao_casco';
    const isBusinessZone = vibe === 'business';
    const isStreetZone = vibe === 'street';

    let coastalWaterMesh: THREE.Mesh | null = null;
    let coastalWaterMat: THREE.MeshStandardMaterial | null = null;

    if (isPortZone) {
      // Coastal seawall promenade + animated reflective harbor water + marina pier & yacht
      const seawallMat = new THREE.MeshStandardMaterial({
        color: 0x3f3f46,
        roughness: 0.8,
        metalness: 0.1,
      });
      const seawall = new THREE.Mesh(
        new THREE.BoxGeometry(110, 0.5, 2.2),
        seawallMat,
      );
      seawall.position.set(0, 0.25, -43.5);
      seawall.receiveShadow = true;
      scene.add(seawall);

      coastalWaterMat = new THREE.MeshStandardMaterial({
        color: 0x0c4a6e,
        roughness: 0.12,
        metalness: 0.88,
      });
      coastalWaterMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(150, 64),
        coastalWaterMat,
      );
      coastalWaterMesh.rotation.x = -Math.PI / 2;
      coastalWaterMesh.position.set(0, -0.06, -76);
      coastalWaterMesh.receiveShadow = true;
      scene.add(coastalWaterMesh);

      const pierMat = new THREE.MeshStandardMaterial({
        color: 0x78350f,
        roughness: 0.85,
      });
      const pierDeck = new THREE.Mesh(
        new THREE.BoxGeometry(6.8, 0.26, 15.5),
        pierMat,
      );
      pierDeck.position.set(0, 0.36, -51.5);
      pierDeck.castShadow = true;
      pierDeck.receiveShadow = true;
      scene.add(pierDeck);

      const bollardMat = new THREE.MeshStandardMaterial({
        color: 0xd4d4d8,
        metalness: 0.8,
        roughness: 0.25,
      });
      for (const bz of [-46.5, -51.5, -56.5]) {
        for (const bx of [-2.9, 2.9]) {
          const bollard = new THREE.Mesh(
            new THREE.CylinderGeometry(0.14, 0.18, 0.5, 8),
            bollardMat,
          );
          bollard.position.set(bx, 0.65, bz);
          scene.add(bollard);
        }
      }

      const yachtHull = new THREE.Mesh(
        new THREE.BoxGeometry(3.4, 1.15, 11.5),
        new THREE.MeshStandardMaterial({
          color: 0xf8fafc,
          metalness: 0.65,
          roughness: 0.2,
        }),
      );
      yachtHull.position.set(7.8, 0.48, -53);
      const yachtCabin = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 0.85, 5.4),
        new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          metalness: 0.9,
          roughness: 0.12,
        }),
      );
      yachtCabin.position.set(7.8, 1.38, -53.5);
      scene.add(yachtHull, yachtCabin);

      const harborBeacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.35, 10, 10),
        new THREE.MeshBasicMaterial({ color: theme.accent }),
      );
      harborBeacon.position.set(0, 1.6, -58.5);
      scene.add(harborBeacon);
    }

    if (isStreetZone) {
      // Warm historic plaza stone arches at the 4 central avenue corners
      const archStoneMat = new THREE.MeshStandardMaterial({
        color: 0x7c5838,
        roughness: 0.88,
        metalness: 0.05,
      });
      const lanternMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
      const archCorners: Array<[number, number, number]> = [
        [-8.5, -8.5, 0],
        [8.5, -8.5, 0],
        [-8.5, 8.5, Math.PI / 2],
        [8.5, 8.5, Math.PI / 2],
      ];
      for (const [ax, az, rotY] of archCorners) {
        const arch = new THREE.Group();
        arch.position.set(ax, 0.16, az);
        arch.rotation.y = rotY;
        const pL = new THREE.Mesh(
          new THREE.BoxGeometry(0.75, 4.4, 0.75),
          archStoneMat,
        );
        pL.position.set(-1.65, 2.2, 0);
        const pR = pL.clone();
        pR.position.x = 1.65;
        const lintel = new THREE.Mesh(
          new THREE.BoxGeometry(4.3, 0.75, 0.85),
          archStoneMat,
        );
        lintel.position.set(0, 4.55, 0);
        const lantern = new THREE.Mesh(
          new THREE.SphereGeometry(0.22, 8, 8),
          lanternMat,
        );
        lantern.position.set(0, 3.95, 0);
        arch.add(pL, pR, lintel, lantern);
        scene.add(arch);
      }
    }

    // Procedural Buildings with collision AABBs & High-Res PBR Spanish Facades
    const buildingMat = new THREE.MeshStandardMaterial({
      color: isBusinessZone
        ? 0x1e3a5f
        : isStreetZone
          ? 0x6b4b38
          : theme.buildingBase,
      map: cityTextures.buildingMap,
      bumpMap: cityTextures.buildingBump,
      bumpScale: 0.14,
      roughness: isBusinessZone ? 0.18 : isStreetZone ? 0.84 : 0.65,
      metalness: isBusinessZone ? 0.82 : isStreetZone ? 0.05 : 0.2,
    });
    const neonStripMat = new THREE.MeshBasicMaterial({
      color: theme.accent,
    });
    const neonAltMat = new THREE.MeshBasicMaterial({
      color: theme.accentSecondary,
    });

    const buildingAABBs: AABB[] = [];
    const buildingSpecs: Array<{
      x: number;
      z: number;
      w: number;
      d: number;
      h: number;
      neon: boolean;
    }> = [
      // NW block
      { x: -21, z: -21, w: 9, d: 9, h: 16, neon: true },
      { x: -33, z: -18, w: 8, d: 11, h: 12, neon: false },
      { x: -19, z: -33, w: 11, d: 8, h: 20, neon: true },
      // NE block
      { x: 21, z: -21, w: 10, d: 9, h: 22, neon: true },
      { x: 33, z: -19, w: 8, d: 10, h: 14, neon: false },
      { x: 19, z: -33, w: 10, d: 8, h: 17, neon: true },
      // SW block
      { x: -21, z: 21, w: 9, d: 10, h: 15, neon: true },
      { x: -33, z: 20, w: 8, d: 10, h: 19, neon: false },
      { x: -19, z: 33, w: 11, d: 8, h: 13, neon: true },
      // SE block
      { x: 21, z: 21, w: 10, d: 9, h: 18, neon: true },
      { x: 33, z: 20, w: 8, d: 11, h: 24, neon: false },
      { x: 19, z: 33, w: 10, d: 8, h: 14, neon: true },
    ];

    for (let i = 0; i < buildingSpecs.length; i++) {
      const b = buildingSpecs[i];
      const effectiveH = isBusinessZone
        ? Math.round(b.h * 1.25)
        : isIndustrialZone && i % 2 === 1
          ? Math.max(8, Math.round(b.h * 0.55))
          : b.h;
      const effectiveW = isIndustrialZone && i % 2 === 1 ? b.w + 1.5 : b.w;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(effectiveW, effectiveH, b.d),
        buildingMat,
      );
      mesh.position.set(b.x, effectiveH / 2 + 0.16, b.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);

      if (b.neon) {
        const strip = new THREE.Mesh(
          new THREE.BoxGeometry(effectiveW + 0.2, 0.25, b.d + 0.2),
          i % 2 === 0 ? neonStripMat : neonAltMat,
        );
        strip.position.set(b.x, effectiveH - 0.5, b.z);
        scene.add(strip);
      }

      if (isBusinessZone && i % 3 === 0) {
        const spire = new THREE.Mesh(
          new THREE.CylinderGeometry(0.12, 0.22, 4.5, 8),
          neonAltMat,
        );
        spire.position.set(b.x, effectiveH + 2.4, b.z);
        scene.add(spire);
      }

      if (isStreetZone) {
        const cornice = new THREE.Mesh(
          new THREE.BoxGeometry(effectiveW + 0.4, 0.45, b.d + 0.4),
          new THREE.MeshStandardMaterial({
            color: 0xa16207,
            roughness: 0.85,
          }),
        );
        cornice.position.set(b.x, effectiveH + 0.18, b.z);
        scene.add(cornice);
      }

      buildingAABBs.push({
        minX: b.x - effectiveW / 2 - 0.65,
        maxX: b.x + effectiveW / 2 + 0.65,
        minZ: b.z - b.d / 2 - 0.65,
        maxZ: b.z + b.d / 2 + 0.65,
        h: effectiveH + 0.16,
      });
    }

    if (isIndustrialZone) {
      // Industrial gantry cranes & hazard cargo bays
      const craneSteelMat = new THREE.MeshStandardMaterial({
        color: 0xeab308,
        metalness: 0.65,
        roughness: 0.35,
      });
      const containerMat = new THREE.MeshStandardMaterial({
        color: 0x0f766e,
        metalness: 0.5,
        roughness: 0.45,
      });
      for (const [cx, cz, rot] of [
        [-28, -28, 0.35],
        [28, 28, -2.5],
      ] as Array<[number, number, number]>) {
        const crane = new THREE.Group();
        crane.position.set(cx, 0.16, cz);
        crane.rotation.y = rot;
        const mast = new THREE.Mesh(
          new THREE.BoxGeometry(1.1, 24, 1.1),
          craneSteelMat,
        );
        mast.position.y = 12;
        mast.castShadow = true;
        const jib = new THREE.Mesh(
          new THREE.BoxGeometry(1.0, 1.0, 14),
          craneSteelMat,
        );
        jib.position.set(0, 23.5, 4);
        const cable = new THREE.Mesh(
          new THREE.CylinderGeometry(0.06, 0.06, 6, 6),
          craneSteelMat,
        );
        cable.position.set(0, 20, 8.5);
        const cargo = new THREE.Mesh(
          new THREE.BoxGeometry(2.6, 2.4, 5.2),
          containerMat,
        );
        cargo.position.set(0, 16, 8.5);
        crane.add(mast, jib, cable, cargo);
        scene.add(crane);
      }
    }

    // Streetlamps along main avenues + Dynamic Day/Night Cycle
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x27272a,
      metalness: 0.7,
      roughness: 0.4,
    });
    const bulbMat = new THREE.MeshBasicMaterial({ color: theme.lampColor });
    const streetPointLights: THREE.PointLight[] = [];
    const lampPositions: [number, number, boolean][] = [
      [-6.5, -16, true],
      [6.5, -16, false],
      [-6.5, 16, false],
      [6.5, 16, true],
      [-16, -6.5, false],
      [16, 6.5, false],
    ];
    for (const [lx, lz, addLight] of lampPositions) {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.14, 4.8, 8),
        poleMat,
      );
      pole.position.set(lx, 2.4, lz);
      scene.add(pole);

      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 10, 10),
        bulbMat,
      );
      bulb.position.set(lx, 4.9, lz);
      scene.add(bulb);

      if (addLight) {
        const pt = new THREE.PointLight(theme.lampColor, 18, 22, 1.5);
        pt.position.set(lx, 4.6, lz);
        scene.add(pt);
        streetPointLights.push(pt);
      }
    }

    const resolveEffectiveTime = (
      mode: TimeMode,
    ): 'day' | 'sunset' | 'night' => {
      if (mode !== 'auto') return mode;
      const hr = new Date().getHours();
      if (hr >= 7 && hr < 18) return 'day';
      if (hr >= 18 && hr < 21) return 'sunset';
      return 'night';
    };

    const applyTimeMode = (mode: TimeMode) => {
      const eff = resolveEffectiveTime(mode);
      if (eff === 'day') {
        const daySky = new THREE.Color(0x38bdf8).lerp(
          new THREE.Color(theme.sky),
          0.22,
        );
        scene.background = daySky;
        scene.fog = new THREE.FogExp2(daySky.getHex(), theme.fogDensity * 0.48);
        dirLight.color.setHex(0xfffbeb);
        dirLight.intensity = 1.65;
        dirLight.position.set(24, 42, 18);
        hemi.intensity = Math.max(1.1, theme.ambientIntensity + 0.3);
        for (const pt of streetPointLights) pt.intensity = 2;
      } else if (eff === 'sunset') {
        const duskSky = new THREE.Color(0x7c2d12).lerp(
          new THREE.Color(theme.sky),
          0.45,
        );
        scene.background = duskSky;
        scene.fog = new THREE.FogExp2(
          duskSky.getHex(),
          theme.fogDensity * 0.85,
        );
        dirLight.color.setHex(0xfb923c);
        dirLight.intensity = 1.15;
        dirLight.position.set(-28, 16, 22);
        hemi.intensity = theme.ambientIntensity * 0.95;
        for (const pt of streetPointLights) pt.intensity = 14;
      } else {
        scene.background = new THREE.Color(theme.sky);
        scene.fog = new THREE.FogExp2(theme.sky, theme.fogDensity);
        dirLight.color.setHex(0xcbd5e1);
        dirLight.intensity = 0.75;
        dirLight.position.set(18, 32, 16);
        hemi.intensity = theme.ambientIntensity;
        for (const pt of streetPointLights) pt.intensity = 22;
      }
    };
    applyTimeModeFnRef.current = applyTimeMode;
    applyTimeMode(timeModeRef.current);

    // Safe Zone Ground Perimeter Ring (r = 18, Anti-RDM)
    const safeZoneRing = new THREE.Mesh(
      new THREE.RingGeometry(SAFE_ZONE_RADIUS - 0.16, SAFE_ZONE_RADIUS, 72),
      new THREE.MeshBasicMaterial({
        color: 0x22c55e,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.28,
      }),
    );
    safeZoneRing.rotation.x = -Math.PI / 2;
    safeZoneRing.position.y = 0.04;
    scene.add(safeZoneRing);

    // 3D Mission GPS Pillar + Directional Arrow
    const missionPillarGroup = new THREE.Group();
    const missionBeamMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const missionBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.15, 18, 20, 1, true),
      missionBeamMat,
    );
    missionBeam.position.y = 9;
    const missionRingMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    const missionRing = new THREE.Mesh(
      new THREE.RingGeometry(1.45, 2.0, 32),
      missionRingMat,
    );
    missionRing.rotation.x = -Math.PI / 2;
    missionRing.position.y = 0.22;
    const missionDiamond = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.72, 0),
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.9,
        roughness: 0.2,
      }),
    );
    missionDiamond.position.y = 2.6;
    const missionLabel = createNameLabelSprite('🎯 GPS Misión [E]', '#38bdf8');
    missionLabel.position.set(0, 4.1, 0);
    missionPillarGroup.add(
      missionBeam,
      missionRing,
      missionDiamond,
      missionLabel,
    );
    missionPillarGroup.visible = false;
    scene.add(missionPillarGroup);

    const gpsArrowGroup = new THREE.Group();
    const gpsArrowCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 0.65, 10),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24 }),
    );
    gpsArrowCone.rotation.x = Math.PI / 2;
    gpsArrowGroup.add(gpsArrowCone);
    gpsArrowGroup.visible = false;
    scene.add(gpsArrowGroup);

    // Interactive POIs
    const poiMeshes: Array<{
      poi: DistrictPoi;
      beacon: THREE.Mesh;
      ring: THREE.Mesh;
    }> = [];

    for (const poi of POIS) {
      const ringGeo = new THREE.RingGeometry(1.4, 1.85, 32);
      const ringMat = new THREE.MeshBasicMaterial({
        color: poi.hex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.75,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(poi.x, 0.2, poi.z);
      scene.add(ring);

      const beaconGeo = new THREE.OctahedronGeometry(0.65, 0);
      const beaconMat = new THREE.MeshStandardMaterial({
        color: poi.hex,
        emissive: poi.hex,
        emissiveIntensity: 0.75,
        roughness: 0.2,
      });
      const beacon = new THREE.Mesh(beaconGeo, beaconMat);
      beacon.position.set(poi.x, 2.2, poi.z);
      scene.add(beacon);

      const label = createNameLabelSprite(poi.title, poi.color);
      label.position.set(poi.x, 3.4, poi.z);
      scene.add(label);

      poiMeshes.push({ poi, beacon, ring });
    }

    // Local Player Avatar & Vehicle (supports in-place hot-swap without resetting WebGL)
    const buildLocalAvatar = (nextApp?: PlayerAppearance3D) =>
      createRealisticHumanRig(
        nextApp?.avatarBodyColor ?? 0x27272a,
        nextApp?.avatarAccentColor ?? theme.accent,
        {
          hasCrown: Boolean(nextApp?.hasVipCrown),
          role: 'player',
        },
      );

    const buildLocalVehicle = (nextApp?: PlayerAppearance3D) =>
      createRealisticVehicleRig(nextApp?.carAccentColor ?? theme.accent, {
        bodyColor: nextApp?.carBodyColor,
        underglowColor: nextApp?.carUnderglowColor,
        underglowOpacity: nextApp?.carUnderglowOpacity,
        hasBlueNeon: nextApp?.hasBlueNeon,
        hasGoldPlate: nextApp?.hasGoldPlate,
        vehicleClass: nextApp?.vehicleClass ?? 'SUPERCAR',
      });

    const initialPose = poseRef.current;
    const initialApp = appearanceRef.current;
    lastBuiltKeyRef.current = initialApp?.appearanceKey;

    const enableCastShadows = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = true;
        }
      });
    };

    let localRig = buildLocalAvatar(initialApp);
    enableCastShadows(localRig.group);
    localRig.group.position.set(initialPose.px, 0, initialPose.pz);
    localRig.group.rotation.y = initialPose.pRotY;
    localRig.group.visible =
      !initialPose.inVehicle && cameraModeRef.current !== '1p';
    scene.add(localRig.group);

    let localEmoteSprite: THREE.Sprite | null = null;
    let localEmoteKey = '';

    let carRig = buildLocalVehicle(initialApp);
    enableCastShadows(carRig.group);
    carRig.group.position.set(initialPose.cx, 0, initialPose.cz);
    carRig.group.rotation.y = initialPose.cHeading;
    carRig.headlightGlow.intensity = initialPose.inVehicle ? 10 : 0;
    scene.add(carRig.group);

    const applyCarTuningToRig = (rig: VehicleRig) => {
      const tuning = carTuningRef.current;
      if (tuning.paint && /^#[0-9a-f]{6}$/i.test(tuning.paint)) {
        const paintHex = Number.parseInt(tuning.paint.slice(1), 16);
        rig.chassis.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          const mat = mesh.material as THREE.MeshPhysicalMaterial;
          if (mat && mat.isMeshPhysicalMaterial && !mat.transparent) {
            mat.color.setHex(paintHex);
          }
        });
      }
      if (tuning.underglow && /^#[0-9a-f]{6}$/i.test(tuning.underglow)) {
        const glowHex = Number.parseInt(tuning.underglow.slice(1), 16);
        for (const child of rig.group.children) {
          const mesh = child as THREE.Mesh;
          if (
            mesh.isMesh &&
            Math.abs(mesh.rotation.x + Math.PI / 2) < 0.05 &&
            mesh.material instanceof THREE.MeshBasicMaterial
          ) {
            mesh.material.color.setHex(glowHex);
            mesh.material.opacity = 0.65;
          }
        }
      }
      if (tuning.rimHex && /^#[0-9a-f]{6}$/i.test(tuning.rimHex)) {
        const rimColorHex = Number.parseInt(tuning.rimHex.slice(1), 16);
        const wheels = [...rig.frontWheels, ...rig.rearWheels];
        for (const w of wheels) {
          w.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!mesh.isMesh) return;
            const mat = mesh.material as THREE.MeshStandardMaterial;
            if (mat && mat.isMeshStandardMaterial && mat.metalness >= 0.8) {
              mat.color.setHex(rimColorHex);
              mat.emissive.setHex(tuning.rimEmissive ? rimColorHex : 0x000000);
              mat.emissiveIntensity = tuning.rimEmissive ? 0.95 : 0;
            }
          });
        }
      }
    };
    applyCarTuningFnRef.current = () => applyCarTuningToRig(carRig);
    applyCarTuningToRig(carRig);

    inVehicleRef.current = initialPose.inVehicle;

    // Driving & Drift State
    let carVx = 0;
    let carVz = 0;
    let carHeading = initialPose.cHeading;
    let carRoll = 0;
    let carPitch = 0;
    let lastDrivingHudSync = 0;
    let lastVitalHudSync = 0;
    let lastSyncedSpeed = -1;
    let lastSyncedDrifting = false;
    let lastSyncedDriftPts = -1;
    let lastSyncedHp = 100;
    let lastSyncedArmor = 40;
    let lastSyncedAdrenaline = 0;
    let lastSyncedHitFlash = 0;

    rebuildLocalRigsFnRef.current = () => {
      const nextApp = appearanceRef.current;
      const pPos = localRig.group.position.clone();
      const pRotY = localRig.group.rotation.y;
      const cPos = carRig.group.position.clone();
      const cRotY = carRig.group.rotation.y;
      const wasInCar = inVehicleRef.current;

      scene.remove(localRig.group);
      disposeObject3D(localRig.group);
      localRig = buildLocalAvatar(nextApp);
      enableCastShadows(localRig.group);
      localRig.group.position.copy(pPos);
      localRig.group.rotation.y = pRotY;
      localRig.group.visible = !wasInCar && cameraModeRef.current !== '1p';
      scene.add(localRig.group);

      scene.remove(carRig.group);
      disposeObject3D(carRig.group);
      carRig = buildLocalVehicle(nextApp);
      enableCastShadows(carRig.group);
      carRig.group.position.copy(cPos);
      carRig.group.rotation.y = cRotY;
      carRig.headlightGlow.intensity = wasInCar ? 10 : 0;
      applyCarTuningToRig(carRig);
      scene.add(carRig.group);
    };

    // Tire Smoke Pool
    const smokeGeo = new THREE.SphereGeometry(0.28, 6, 6);
    const smokePool: SmokeParticle[] = [];
    for (let i = 0; i < 36; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xd4d4d8,
        transparent: true,
        opacity: 0,
      });
      const mesh = new THREE.Mesh(smokeGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      smokePool.push({
        mesh,
        mat,
        life: 0,
        maxLife: 0.7,
        vx: 0,
        vy: 0,
        vz: 0,
      });
    }
    let smokeCursor = 0;
    const spawnSmoke = (wx: number, wz: number, vx: number, vz: number) => {
      const p = smokePool[smokeCursor];
      smokeCursor = (smokeCursor + 1) % smokePool.length;
      p.mesh.visible = true;
      p.mesh.position.set(wx, 0.22, wz);
      p.mesh.scale.setScalar(0.75);
      p.life = 0.65;
      p.maxLife = 0.65;
      p.vx = vx * 0.15 + (Math.random() - 0.5) * 1.4;
      p.vy = 1.2 + Math.random() * 0.8;
      p.vz = vz * 0.15 + (Math.random() - 0.5) * 1.4;
      p.mat.opacity = 0.52;
    };

    // Persistent Skidmarks Circular Pool
    const skidGeo = new THREE.PlaneGeometry(0.28, 0.92);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x050507,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const skidPool: THREE.Mesh[] = [];
    for (let i = 0; i < 96; i++) {
      const m = new THREE.Mesh(skidGeo, skidMat);
      m.rotation.order = 'YXZ';
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      scene.add(m);
      skidPool.push(m);
    }
    let skidCursor = 0;
    let lastSkidMs = 0;
    const spawnSkidmark = (wx: number, wz: number, heading: number) => {
      const m = skidPool[skidCursor];
      skidCursor = (skidCursor + 1) % skidPool.length;
      m.visible = true;
      m.position.set(wx, 0.03, wz);
      m.rotation.set(-Math.PI / 2, heading, 0);
    };

    // Exhaust Boost Flame & Collision Spark Pools
    const flameGeo = new THREE.SphereGeometry(0.16, 6, 6);
    const flameBlueMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9,
    });
    const flameAmberMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.9,
    });
    const exhaustPool: BurstParticle[] = [];
    for (let i = 0; i < 28; i++) {
      const m = new THREE.Mesh(
        flameGeo,
        i % 2 === 0 ? flameBlueMat : flameAmberMat,
      );
      m.visible = false;
      scene.add(m);
      exhaustPool.push({
        mesh: m,
        life: 0,
        maxLife: 0.18,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 0,
      });
    }
    let exhaustCursor = 0;
    const spawnExhaustFlame = (
      wx: number,
      wy: number,
      wz: number,
      fx: number,
      fz: number,
    ) => {
      const p = exhaustPool[exhaustCursor];
      exhaustCursor = (exhaustCursor + 1) % exhaustPool.length;
      p.mesh.visible = true;
      p.mesh.position.set(wx, wy, wz);
      p.mesh.scale.setScalar(1.1);
      p.life = 0.17;
      p.maxLife = 0.17;
      p.vx = -fx * 8 + (Math.random() - 0.5) * 1.2;
      p.vy = 0.35 + Math.random() * 0.6;
      p.vz = -fz * 8 + (Math.random() - 0.5) * 1.2;
    };

    const sparkGeo = new THREE.BoxGeometry(0.11, 0.11, 0.24);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const sparkPool: BurstParticle[] = [];
    for (let i = 0; i < 36; i++) {
      const m = new THREE.Mesh(sparkGeo, sparkMat);
      m.visible = false;
      scene.add(m);
      sparkPool.push({
        mesh: m,
        life: 0,
        maxLife: 0.35,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 14,
      });
    }
    let sparkCursor = 0;
    const spawnSparks = (wx: number, wy: number, wz: number, count = 8) => {
      for (let i = 0; i < count; i++) {
        const p = sparkPool[sparkCursor];
        sparkCursor = (sparkCursor + 1) % sparkPool.length;
        p.mesh.visible = true;
        p.mesh.position.set(wx, wy, wz);
        p.mesh.scale.setScalar(1);
        const ang = Math.random() * Math.PI * 2;
        const spd = 4 + Math.random() * 7;
        p.vx = Math.cos(ang) * spd;
        p.vy = 2.5 + Math.random() * 4.5;
        p.vz = Math.sin(ang) * spd;
        p.life = 0.32;
        p.maxLife = 0.32;
      }
    };

    // 3D Blood Droplets & Persistent Blood Decals
    const bloodGeo = new THREE.SphereGeometry(0.11, 5, 5);
    const bloodMat = new THREE.MeshBasicMaterial({ color: 0xb91c1c });
    const bloodPool: BurstParticle[] = [];
    for (let i = 0; i < 48; i++) {
      const m = new THREE.Mesh(bloodGeo, bloodMat);
      m.visible = false;
      scene.add(m);
      bloodPool.push({
        mesh: m,
        life: 0,
        maxLife: 0.48,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 16,
      });
    }
    let bloodCursor = 0;
    const spawnBloodBurst = (
      wx: number,
      wy: number,
      wz: number,
      count = 12,
    ) => {
      for (let i = 0; i < count; i++) {
        const p = bloodPool[bloodCursor];
        bloodCursor = (bloodCursor + 1) % bloodPool.length;
        p.mesh.visible = true;
        p.mesh.position.set(wx, wy, wz);
        p.mesh.scale.setScalar(0.8 + Math.random() * 0.6);
        const ang = Math.random() * Math.PI * 2;
        const spd = 2.2 + Math.random() * 4.8;
        p.vx = Math.cos(ang) * spd;
        p.vy = 2.0 + Math.random() * 3.8;
        p.vz = Math.sin(ang) * spd;
        p.life = 0.45;
        p.maxLife = 0.45;
      }
    };

    const bloodDecalGeo = new THREE.CircleGeometry(0.65, 12);
    const bloodDecalMat = new THREE.MeshBasicMaterial({
      color: 0x7f1d1d,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const bloodDecalPool: THREE.Mesh[] = [];
    for (let i = 0; i < 28; i++) {
      const m = new THREE.Mesh(bloodDecalGeo, bloodDecalMat);
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      scene.add(m);
      bloodDecalPool.push(m);
    }
    let bloodDecalCursor = 0;
    const spawnBloodDecal = (wx: number, wz: number, scale = 1) => {
      const m = bloodDecalPool[bloodDecalCursor];
      bloodDecalCursor = (bloodDecalCursor + 1) % bloodDecalPool.length;
      m.visible = true;
      m.position.set(wx, 0.032, wz);
      m.rotation.z = Math.random() * Math.PI * 2;
      m.scale.setScalar(scale * (0.75 + Math.random() * 0.55));
    };

    // Night Rain Weather System (420 streaks in one BufferGeometry)
    const RAIN_COUNT = 420;
    const rainPositions = new Float32Array(RAIN_COUNT * 6);
    const rainOffsets = new Float32Array(RAIN_COUNT * 3);
    for (let i = 0; i < RAIN_COUNT; i++) {
      const rx = (Math.random() - 0.5) * 54;
      const ry = Math.random() * 20;
      const rz = (Math.random() - 0.5) * 54;
      rainOffsets[i * 3] = rx;
      rainOffsets[i * 3 + 1] = ry;
      rainOffsets[i * 3 + 2] = rz;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(rainPositions, 3),
    );
    const rainMat = new THREE.LineBasicMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.42,
    });
    const rainLines = new THREE.LineSegments(rainGeo, rainMat);
    rainLines.visible = rainEnabledRef.current;
    rainLines.frustumCulled = false;
    scene.add(rainLines);

    // 5 Hostile Street Thugs ("Matón · Rival")
    const thugConfigs: Array<Array<[number, number]>> = [
      [
        [-14, -12],
        [-14, -27],
        [-27, -27],
      ],
      [
        [14, -12],
        [27, -12],
        [27, -27],
      ],
      [
        [-14, 13],
        [-27, 13],
        [-27, 27],
      ],
      [
        [14, 13],
        [14, 27],
        [27, 27],
      ],
      [
        [-6, -24],
        [6, -24],
        [6, -15],
      ],
    ];
    const hpBgGeo = new THREE.PlaneGeometry(1.1, 0.14);
    const hpBgMat = new THREE.MeshBasicMaterial({
      color: 0x09090b,
      side: THREE.DoubleSide,
    });
    const hpFillGeo = new THREE.PlaneGeometry(1.04, 0.1);

    const thugs: EnemyThug[] = thugConfigs.map((pts, idx) => {
      const rig = createRealisticHumanRig(0x450a0a, 0xef4444, {
        role: 'thug',
        variantSeed: idx + 1,
      });
      rig.group.position.set(pts[0][0], 0.16, pts[0][1]);
      const tag = createNameLabelSprite('Matón · Rival', '#ef4444');
      tag.position.set(0, 2.55, 0);
      rig.group.add(tag);

      const hpBg = new THREE.Mesh(hpBgGeo, hpBgMat);
      hpBg.position.set(0, 2.15, 0);
      rig.group.add(hpBg);

      const hpBarMat = new THREE.MeshBasicMaterial({
        color: 0xef4444,
        side: THREE.DoubleSide,
      });
      const hpBarFill = new THREE.Mesh(hpFillGeo, hpBarMat);
      hpBarFill.position.set(0, 2.15, 0.02);
      rig.group.add(hpBarFill);

      scene.add(rig.group);
      return {
        id: idx,
        rig,
        hpBarFill,
        hpBarMat,
        hp: 100,
        maxHp: 100,
        alive: true,
        respawnTimer: 0,
        aggro: false,
        shootCooldown: 1.2 + Math.random() * 1.2,
        patrolPoints: pts,
        patrolIndex: 1,
      };
    });

    // 4 Autonomous AI Traffic Cars
    const trafficSpecs: Array<{
      axis: 'x' | 'z';
      dir: 1 | -1;
      laneCoord: number;
      startCoord: number;
      color: number;
      speed: number;
    }> = [
      {
        axis: 'z',
        dir: 1,
        laneCoord: 2.65,
        startCoord: -28,
        color: 0xeab308,
        speed: 11.5,
      },
      {
        axis: 'z',
        dir: -1,
        laneCoord: -2.65,
        startCoord: 26,
        color: 0x94a3b8,
        speed: 12.2,
      },
      {
        axis: 'x',
        dir: 1,
        laneCoord: -2.65,
        startCoord: -32,
        color: 0x1e3a8a,
        speed: 10.8,
      },
      {
        axis: 'x',
        dir: -1,
        laneCoord: 2.65,
        startCoord: 30,
        color: 0x991b1b,
        speed: 12.6,
      },
    ];
    const trafficTireMat = new THREE.MeshStandardMaterial({
      color: 0x0b0b0e,
      roughness: 0.88,
    });
    const trafficRimMat = new THREE.MeshStandardMaterial({
      color: 0xd4d4d8,
      metalness: 0.88,
      roughness: 0.18,
    });
    const trafficGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f172a,
      metalness: 0.2,
      roughness: 0.08,
      clearcoat: 1,
    });
    const trafficHeadMat = new THREE.MeshStandardMaterial({
      color: 0xfef9c3,
      emissive: 0xfef08a,
      emissiveIntensity: 2.4,
    });

    const trafficCars: TrafficCar[] = trafficSpecs.map((spec) => {
      const built = createRealisticTrafficCar(
        spec.color,
        trafficHeadMat,
        trafficGlassMat,
        trafficTireMat,
        trafficRimMat,
      );
      const g = built.group;
      const brakeMat = built.brakeMat;

      if (spec.axis === 'z') {
        g.position.set(spec.laneCoord, 0, spec.startCoord);
        g.rotation.y = spec.dir > 0 ? 0 : Math.PI;
      } else {
        g.position.set(spec.startCoord, 0, spec.laneCoord);
        g.rotation.y = spec.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      }
      enableCastShadows(g);
      scene.add(g);
      return {
        group: g,
        brakeMat,
        axis: spec.axis,
        dir: spec.dir,
        laneCoord: spec.laneCoord,
        posCoord: spec.startCoord,
        baseSpeed: spec.speed,
        currentSpeed: spec.speed,
      };
    });

    // 6 Ambient Pedestrians on Sidewalks
    const pedConfigs: Array<{
      color: number;
      accent: number;
      waypoints: Array<[number, number]>;
    }> = [
      {
        color: 0x334155,
        accent: 0x38bdf8,
        waypoints: [
          [-9, -9],
          [-9, -28],
        ],
      },
      {
        color: 0x475569,
        accent: 0xf472b6,
        waypoints: [
          [9, -9],
          [28, -9],
        ],
      },
      {
        color: 0x3f3f46,
        accent: 0xfbbf24,
        waypoints: [
          [-9, 9],
          [-28, 9],
        ],
      },
      {
        color: 0x1e293b,
        accent: 0x34d399,
        waypoints: [
          [9, 9],
          [9, 28],
        ],
      },
      {
        color: 0x52525b,
        accent: 0xa855f7,
        waypoints: [
          [-26, -10],
          [-10, -10],
        ],
      },
      {
        color: 0x27272a,
        accent: 0xfb923c,
        waypoints: [
          [26, 10],
          [10, 10],
        ],
      },
    ];
    const pedestrians: AmbientPedestrian[] = pedConfigs.map((cfg, idx) => {
      const rig = createRealisticHumanRig(cfg.color, cfg.accent, {
        role: idx === 0 ? 'police' : 'civilian',
        variantSeed: idx + 3,
      });
      rig.group.position.set(cfg.waypoints[0][0], 0.16, cfg.waypoints[0][1]);
      scene.add(rig.group);
      return {
        rig,
        waypoints: cfg.waypoints,
        wpIndex: 1,
        speed: 2.2 + Math.random() * 0.9,
      };
    });

    // Local Player Health, Armor, Adrenaline & Shake State
    let localHp = 100;
    let localArmor = 40;
    let localAdrenaline = 0;
    let lastDamageMs = 0;
    let cameraShake = 0;
    let driftMeters = 0;
    let driftPoints = 0;
    let driftGraceTimer = 0;

    const applyLocalDamage = (amount: number) => {
      if (amount <= 0) return;
      lastDamageMs = performance.now();
      let rem = amount;
      if (localArmor > 0) {
        const absorbed = Math.min(localArmor, rem * 0.7);
        localArmor = Math.max(0, localArmor - absorbed);
        rem -= absorbed;
      }
      localHp = Math.max(0, localHp - rem);
      cameraShake = Math.max(cameraShake, Math.min(0.6, amount * 0.03));
      setHitFlash(1);
      setHp(Math.round(localHp));
      setArmor(Math.round(localArmor));

      if (localHp <= 0) {
        localHp = 75;
        localArmor = 20;
        carVx = 0;
        carVz = 0;
        localRig.group.position.set(0, 0, 2);
        carRig.group.position.set(3.5, 0, 4.5);
        setHp(75);
        setArmor(20);
        showPopup('¡HERIDO! Reanimación táctica en zona segura');
      }
    };

    hideoutRestFnRef.current = () => {
      localHp = 100;
      localArmor = 40;
      setHp(100);
      setArmor(40);
      showPopup('🛋️ Descansaste en el Piso Franco · Salud y Blindaje al 100%');
    };

    // Active Ballistic Projectiles & Combat Pulse Effects [Q]
    const bulletGeo = new THREE.BoxGeometry(0.11, 0.11, 0.95);
    const playerBulletMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const remoteBulletMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const enemyBulletMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
    const activeBullets: BulletProjectile[] = [];

    const spawnBullet = (
      x: number,
      y: number,
      z: number,
      dx: number,
      dz: number,
      options: {
        isEnemy?: boolean;
        isRemote?: boolean;
        weaponType?: string;
        speed?: number;
      },
    ) => {
      const mat = options.isEnemy
        ? enemyBulletMat
        : options.isRemote
          ? remoteBulletMat
          : playerBulletMat;
      const mesh = new THREE.Mesh(bulletGeo, mat);
      mesh.position.set(x, y, z);
      mesh.rotation.y = Math.atan2(dx, dz);
      scene.add(mesh);
      activeBullets.push({
        mesh,
        x,
        y,
        z,
        dx,
        dz,
        speed: options.speed ?? (options.isEnemy ? 34 : 68),
        life: options.isEnemy ? 0.95 : 0.72,
        isEnemy: Boolean(options.isEnemy),
        isRemote: Boolean(options.isRemote),
        weaponType: options.weaponType ?? 'PISTOL',
      });
    };

    const pulseEffects: CombatPulseEffect[] = [];
    let lastPulseTime = 0;
    const triggerCombatPulse = () => {
      const nowMs = performance.now();
      if (nowMs - lastPulseTime < 260) return;
      lastPulseTime = nowMs;

      const origin = inVehicleRef.current
        ? carRig.group.position
        : localRig.group.position;
      const rot = inVehicleRef.current
        ? carRig.group.rotation.y
        : localRig.group.rotation.y;
      const fx = Math.sin(rot);
      const fz = Math.cos(rot);
      const weaponType = inVehicleRef.current ? 'DRIVE_BY' : 'PISTOL';

      // Real Ballistic Tracer + Muzzle Flash
      const muzzleX = origin.x + fx * (inVehicleRef.current ? 2.1 : 0.7);
      const muzzleY = inVehicleRef.current ? 0.95 : 1.18;
      const muzzleZ = origin.z + fz * (inVehicleRef.current ? 2.1 : 0.7);
      spawnBullet(muzzleX, muzzleY, muzzleZ, fx, fz, {
        isEnemy: false,
        weaponType,
      });

      // Audio & Shake & Network Emission
      playGunshotSfx(1);
      cameraShake = Math.max(cameraShake, 0.14);
      localAdrenaline = Math.min(100, localAdrenaline + 6);
      if (playerHeatRef.current >= 40) {
        playPoliceSirenSfx();
      }
      emitCombatShot({
        x: Number(muzzleX.toFixed(2)),
        y: Number(muzzleY.toFixed(2)),
        z: Number(muzzleZ.toFixed(2)),
        dirX: Number(fx.toFixed(4)),
        dirZ: Number(fz.toFixed(4)),
        weaponType,
      });

      // Tactical Pulse Ring + Muzzle Glow (preserved compatibility)
      const ringMat = new THREE.MeshBasicMaterial({
        color: theme.accent,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      });
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.45, 0.85, 32),
        ringMat,
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(origin.x, 0.25, origin.z);
      scene.add(ring);

      const beamMat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.95,
      });
      const beam = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.16, 1.4),
        beamMat,
      );
      beam.position.set(muzzleX + fx * 0.7, muzzleY, muzzleZ + fz * 0.7);
      beam.rotation.y = rot;
      scene.add(beam);

      const light = new THREE.PointLight(0xfbbf24, 26, 16, 1.5);
      light.position.set(muzzleX + fx * 0.4, muzzleY + 0.2, muzzleZ + fz * 0.4);
      scene.add(light);

      pulseEffects.push({
        ring,
        ringMat,
        beam,
        beamMat,
        light,
        life: 0.28,
        maxLife: 0.28,
      });
    };

    // Subscribe to remote players' combat shots
    const handledShotKeys = new Set<string>();
    const renderRemoteShot = (shot: RemoteCombatShot) => {
      if (!shot || shot.playerId === localIdRef.current) return;
      const key = `${shot.playerId}:${shot.timestamp}:${shot.x}:${shot.z}`;
      if (handledShotKeys.has(key)) return;
      handledShotKeys.add(key);
      if (handledShotKeys.size > 120) handledShotKeys.clear();

      const dx = shot.dirX || 0;
      const dz = shot.dirZ || 1;
      const mag = Math.hypot(dx, dz) || 1;
      spawnBullet(shot.x, shot.y || 1.15, shot.z, dx / mag, dz / mag, {
        isRemote: true,
        weaponType: shot.weaponType || 'PISTOL',
      });
      playGunshotSfx(0.55);

      const muzzleLight = new THREE.PointLight(0x38bdf8, 16, 12, 1.5);
      muzzleLight.position.set(shot.x, shot.y || 1.2, shot.z);
      scene.add(muzzleLight);
      const rRingMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.7,
      });
      const rRing = new THREE.Mesh(
        new THREE.RingGeometry(0.25, 0.45, 16),
        rRingMat,
      );
      rRing.rotation.x = -Math.PI / 2;
      rRing.position.set(shot.x, 0.2, shot.z);
      scene.add(rRing);
      const rBeamMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.85,
      });
      const rBeam = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.12, 0.9),
        rBeamMat,
      );
      rBeam.position.set(
        shot.x + (dx / mag) * 0.5,
        shot.y || 1.15,
        shot.z + (dz / mag) * 0.5,
      );
      rBeam.rotation.y = Math.atan2(dx, dz);
      scene.add(rBeam);
      pulseEffects.push({
        ring: rRing,
        ringMat: rRingMat,
        beam: rBeam,
        beamMat: rBeamMat,
        light: muzzleLight,
        life: 0.22,
        maxLife: 0.22,
      });
    };

    const unsubscribeRemoteShots = onSubscribeCombatShotRef.current
      ? onSubscribeCombatShotRef.current(renderRemoteShot)
      : undefined;

    const applyQuality = (tier: QualityTier) => {
      const targetPR =
        tier === 'low'
          ? 1
          : tier === 'medium'
            ? Math.min(window.devicePixelRatio || 1, 1.5)
            : Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(targetPR);
      composer.setPixelRatio(targetPR);
      renderer.shadowMap.enabled = tier !== 'low';
      dirLight.castShadow = tier !== 'low';
      bloomPass.enabled = tier === 'high';

      const activeRain =
        tier === 'low' ? 100 : tier === 'medium' ? 220 : RAIN_COUNT;
      rainGeo.setDrawRange(0, activeRain * 2);

      const maxPeds =
        tier === 'low' ? 2 : tier === 'medium' ? 4 : pedestrians.length;
      pedestrians.forEach((ped, idx) => {
        ped.rig.group.visible = idx < maxPeds;
      });

      const maxCars =
        tier === 'low' ? 2 : tier === 'medium' ? 3 : trafficCars.length;
      trafficCars.forEach((car, idx) => {
        car.group.visible = idx < maxCars;
      });
    };
    applyQualityFnRef.current = applyQuality;
    applyQuality(initialTier);

    const toggleVehicleMode = () => {
      if (inVehicleRef.current) {
        // Exit vehicle — validate safe position outside any building AABB
        inVehicleRef.current = false;
        setInVehicle(false);
        setSpeedKmh(0);
        setIsDrifting(false);
        carRig.headlightGlow.intensity = 0;
        carRig.group.position.y = 0;
        const cx = carRig.group.position.x;
        const cz = carRig.group.position.z;
        const candidates: Array<[number, number]> = [
          [cx - Math.cos(carHeading) * 1.9, cz + Math.sin(carHeading) * 1.9],
          [cx + Math.cos(carHeading) * 1.9, cz - Math.sin(carHeading) * 1.9],
          [cx - Math.sin(carHeading) * 2.5, cz - Math.cos(carHeading) * 2.5],
          [cx + Math.sin(carHeading) * 2.5, cz + Math.cos(carHeading) * 2.5],
          [cx, cz],
          [0, 2],
        ];
        let safeX = 0;
        let safeZ = 2;
        for (const [candX, candZ] of candidates) {
          const clampedX = THREE.MathUtils.clamp(
            candX,
            -WORLD_LIMIT,
            WORLD_LIMIT,
          );
          const clampedZ = THREE.MathUtils.clamp(
            candZ,
            -WORLD_LIMIT,
            WORLD_LIMIT,
          );
          if (!collidesWithBuilding(clampedX, clampedZ, 0)) {
            safeX = clampedX;
            safeZ = clampedZ;
            break;
          }
        }
        localRig.group.position.set(safeX, 0, safeZ);
        localRig.group.visible = true;
      } else {
        // Enter vehicle (if far, summon smoothly near player)
        const dist = Math.hypot(
          localRig.group.position.x - carRig.group.position.x,
          localRig.group.position.z - carRig.group.position.z,
        );
        if (dist > 6) {
          carRig.group.position.set(
            localRig.group.position.x,
            0,
            localRig.group.position.z,
          );
          carHeading = localRig.group.rotation.y;
          carRig.group.rotation.y = carHeading;
          carVx = 0;
          carVz = 0;
        }
        inVehicleRef.current = true;
        setInVehicle(true);
        localRig.group.visible = false;
        carRig.headlightGlow.intensity = 10;
      }
    };

    toggleVehicleFnRef.current = toggleVehicleMode;
    triggerPulseFnRef.current = triggerCombatPulse;

    // Remote Players Map managed by Three.js loop
    const remoteAvatars = new Map<string, RemoteAvatarEntry>();

    const updateRemoteHpBar = (entry: RemoteAvatarEntry) => {
      const clampedHp = THREE.MathUtils.clamp(entry.hp, 0, 100);
      const ratio = clampedHp / 100;
      entry.hpBarFill.scale.x = Math.max(0.001, ratio);
      entry.hpBarFill.position.x = -0.52 * (1 - ratio);
      if (clampedHp >= 65) {
        entry.hpBarMat.color.setHex(0x22c55e);
      } else if (clampedHp >= 35) {
        entry.hpBarMat.color.setHex(0xf59e0b);
      } else {
        entry.hpBarMat.color.setHex(0xef4444);
      }
    };

    // Melee Attack [V] / "👊 Pelear" (<= 3.6u vs remote players or hostile thugs)
    let lastMeleeTime = 0;
    let meleeAnimTimer = 0;
    const triggerMeleeAttack = () => {
      const nowMs = performance.now();
      if (nowMs - lastMeleeTime < 380) return;
      if (inVehicleRef.current) {
        showPopup('Baja del vehículo [F] para pelear cuerpo a cuerpo');
        return;
      }
      lastMeleeTime = nowMs;
      meleeAnimTimer = 0.26;

      const origin = localRig.group.position;
      const rot = localRig.group.rotation.y;
      const fx = Math.sin(rot);
      const fz = Math.cos(rot);
      const waveX = origin.x + fx * 1.1;
      const waveZ = origin.z + fz * 1.1;

      // Visual melee shockwave ring + punch arc
      const mRingMat = new THREE.MeshBasicMaterial({
        color: 0xf97316,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      });
      const mRing = new THREE.Mesh(
        new THREE.RingGeometry(0.35, 0.75, 24),
        mRingMat,
      );
      mRing.rotation.x = -Math.PI / 2;
      mRing.position.set(waveX, 0.28, waveZ);
      scene.add(mRing);

      const mBeamMat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.9,
      });
      const mBeam = new THREE.Mesh(
        new THREE.BoxGeometry(0.65, 0.16, 0.45),
        mBeamMat,
      );
      mBeam.position.set(waveX, 1.15, waveZ);
      mBeam.rotation.y = rot;
      scene.add(mBeam);

      const mLight = new THREE.PointLight(0xf97316, 18, 10, 1.5);
      mLight.position.set(waveX, 1.2, waveZ);
      scene.add(mLight);

      pulseEffects.push({
        ring: mRing,
        ringMat: mRingMat,
        beam: mBeam,
        beamMat: mBeamMat,
        light: mLight,
        life: 0.2,
        maxLife: 0.2,
      });

      // Find closest target within 3.6u (remote player or hostile thug)
      let bestRemote: {
        id: string;
        dist: number;
        x: number;
        z: number;
      } | null = null;
      for (const [targetPlayerId, entry] of remoteAvatars.entries()) {
        if (targetPlayerId === localIdRef.current) continue;
        const tPos =
          entry.isDriving && entry.vehicleRig
            ? entry.vehicleRig.group.position
            : entry.rig.group.position;
        const d = Math.hypot(tPos.x - origin.x, tPos.z - origin.z);
        if (d <= 3.6 && (!bestRemote || d < bestRemote.dist)) {
          bestRemote = { id: targetPlayerId, dist: d, x: tPos.x, z: tPos.z };
        }
      }

      let bestThug: { thug: EnemyThug; dist: number } | null = null;
      for (const thug of thugs) {
        if (!thug.alive) continue;
        const d = Math.hypot(
          thug.rig.group.position.x - origin.x,
          thug.rig.group.position.z - origin.z,
        );
        if (d <= 3.6 && (!bestThug || d < bestThug.dist)) {
          bestThug = { thug, dist: d };
        }
      }

      if (bestRemote && (!bestThug || bestRemote.dist <= bestThug.dist)) {
        const targetEntry = remoteAvatars.get(bestRemote.id);
        const targetInSafe =
          Math.hypot(bestRemote.x, bestRemote.z) <= SAFE_ZONE_RADIUS;
        if (
          isPassiveRef.current ||
          inSafeZoneRef.current ||
          targetEntry?.isPassive ||
          targetInSafe
        ) {
          showPopup('🛡️ Zona Segura / Modo Pasivo: combate PvP desactivado');
        } else {
          spawnBloodBurst(bestRemote.x, 1.15, bestRemote.z, 14);
          spawnBloodDecal(bestRemote.x, bestRemote.z, 0.95);
          playImpactBloodSfx();
          cameraShake = Math.max(cameraShake, 0.18);
          localAdrenaline = Math.min(100, localAdrenaline + 12);
          emitCombatPvpHit({
            targetPlayerId: bestRemote.id,
            attackType: 'MELEE',
            weaponType: 'FISTS',
          });
        }
      } else if (bestThug) {
        const thug = bestThug.thug;
        thug.hp -= 50;
        thug.aggro = true;
        thug.hpBarFill.scale.x = Math.max(0.01, thug.hp / thug.maxHp);
        spawnBloodBurst(
          thug.rig.group.position.x,
          1.1,
          thug.rig.group.position.z,
          14,
        );
        spawnBloodDecal(
          thug.rig.group.position.x,
          thug.rig.group.position.z,
          thug.hp <= 0 ? 1.4 : 0.9,
        );
        playImpactBloodSfx();
        cameraShake = Math.max(cameraShake, 0.16);
        localAdrenaline = Math.min(100, localAdrenaline + 14);

        if (thug.hp <= 0) {
          thug.alive = false;
          thug.rig.group.visible = false;
          thug.respawnTimer = 11;
          showPopup('+€ · ¡KO A PUÑOS!');
          const combatHandler = onCombatHitRef.current;
          if (combatHandler) {
            void Promise.resolve(combatHandler('THUG', 'FISTS')).then((res) => {
              if (res && typeof res.eurosDelta === 'number') {
                const sign = res.eurosDelta >= 0 ? '+' : '';
                showPopup(`${sign}${res.eurosDelta} € · ¡KO!`);
              }
            });
          }
        }
      }
    };
    triggerMeleeFnRef.current = triggerMeleeAttack;

    // Subscribe to real-time PvP damage / KO events
    const handleCombatDamaged = (ev: CombatDamagedEvent) => {
      if (!ev || !ev.targetPlayerId) return;
      const localId = localIdRef.current;

      if (ev.targetPlayerId !== localId) {
        const entry = remoteAvatars.get(ev.targetPlayerId);
        if (entry && typeof ev.remainingHp === 'number') {
          entry.hp = THREE.MathUtils.clamp(ev.remainingHp, 0, 100);
          updateRemoteHpBar(entry);
        }
      }

      if (ev.targetPlayerId === localId) {
        lastDamageMs = performance.now();
        localHp = THREE.MathUtils.clamp(ev.remainingHp, 0, 100);
        cameraShake = Math.max(
          cameraShake,
          Math.min(0.65, Math.max(12, ev.damage) * 0.03),
        );
        setHitFlash(1);
        const lp = inVehicleRef.current
          ? carRig.group.position
          : localRig.group.position;
        spawnBloodBurst(lp.x, 1.1, lp.z, 14);
        spawnBloodDecal(lp.x, lp.z, ev.knockout ? 1.45 : 0.95);
        playImpactBloodSfx();

        if (ev.knockout) {
          localHp = 100;
          localArmor = 20;
          carVx = 0;
          carVz = 0;
          localRig.group.position.set(0, 0, 2);
          carRig.group.position.set(3.5, 0, 4.5);
          setHp(100);
          setArmor(20);
          showPopup(
            ev.lootEuros && ev.lootEuros > 0
              ? `💀 ¡Noqueado! (-${ev.lootEuros} €)`
              : '💀 ¡Noqueado!',
          );
          void onRefreshPlayerRef.current?.();
          onChangedRef.current?.();
        } else {
          setHp(Math.round(localHp));
          showPopup(`🩸 -${ev.damage} HP · ${ev.attackerName || 'Rival'}`);
        }
      } else if (ev.attackerId === localId) {
        if (ev.knockout) {
          showPopup(
            typeof ev.lootEuros === 'number' && ev.lootEuros > 0
              ? `💀 KO +${ev.lootEuros} €`
              : `💀 ¡Noqueado! (${ev.targetName || 'Rival'})`,
          );
          if (ev.lootEuros && ev.lootEuros > 0) {
            void onRefreshPlayerRef.current?.();
            onChangedRef.current?.();
          }
        } else {
          showPopup(`🩸 PvP -${ev.damage} HP`);
        }
      } else if (typeof ev.x === 'number' && typeof ev.z === 'number') {
        spawnBloodBurst(ev.x, 1.1, ev.z, 10);
        spawnBloodDecal(ev.x, ev.z, ev.knockout ? 1.3 : 0.85);
        playImpactBloodSfx();
      }
    };

    const unsubscribeCombatDamaged = onSubscribeCombatDamagedRef.current
      ? onSubscribeCombatDamagedRef.current(handleCombatDamaged)
      : undefined;

    // Keyboard listeners
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const k = e.key.toLowerCase();
      if (
        k === 'arrowup' ||
        k === 'arrowdown' ||
        k === 'arrowleft' ||
        k === 'arrowright' ||
        k === ' '
      ) {
        e.preventDefault();
      }
      keysRef.current[k] = true;
      if (k === 'f' && !e.repeat) {
        toggleVehicleMode();
      } else if (k === 'q' && !e.repeat) {
        triggerCombatPulse();
      } else if (k === 'x' && !e.repeat) {
        triggerMeleeAttack();
      } else if (k === 'v' && !e.repeat) {
        void voiceManagerRef.current?.setPushToTalk(true);
      } else if (k === 'c' && !e.repeat) {
        setCameraMode((prev) => (prev === '3p' ? '1p' : '3p'));
      } else if (k === 'b' && !e.repeat) {
        setEmoteWheelOpen((prev) => !prev);
      } else if (k === 'e' && !e.repeat) {
        if (nearbyMissionRef.current && onAdvanceMissionRef.current) {
          const targetMission = nearbyMissionRef.current;
          showPopup(
            `🎯 Avanzando: ${targetMission.template?.title || 'Misión'}`,
          );
          void Promise.resolve(
            onAdvanceMissionRef.current(targetMission.id),
          ).then(() => {
            setOnboarding((prev) => ({ ...prev, poi: true }));
          });
        } else if (nearbyPoiRef.current) {
          if (activePoiRef.current?.id === nearbyPoiRef.current.id) {
            setActivePoi(null);
          } else {
            setActivePoi(nearbyPoiRef.current);
          }
        }
      } else if (k === 'escape') {
        if (activePoiRef.current) setActivePoi(null);
        setEmoteWheelOpen(false);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      keysRef.current[k] = false;
      if (k === 'v') {
        void voiceManagerRef.current?.setPushToTalk(false);
      }
    };

    const onWindowBlur = () => {
      keysRef.current = {};
      touchDirRef.current = { x: 0, z: 0 };
      touchThrottleRef.current = false;
      touchBrakeRef.current = false;
      sprintTouchRef.current = false;
      driftTouchRef.current = false;
    };

    // Mouse / Pointer camera orbit + wheel zoom on WebGL canvas
    let isOrbitDragging = false;
    let lastOrbitX = 0;
    let lastOrbitY = 0;
    const canvasEl = renderer.domElement;
    canvasEl.style.touchAction = 'none';

    const onCanvasPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
      isOrbitDragging = true;
      lastOrbitX = e.clientX;
      lastOrbitY = e.clientY;
    };
    const onCanvasPointerMove = (e: PointerEvent) => {
      if (!isOrbitDragging) return;
      const dx = e.clientX - lastOrbitX;
      const dy = e.clientY - lastOrbitY;
      lastOrbitX = e.clientX;
      lastOrbitY = e.clientY;
      camOrbitYawRef.current -= dx * 0.0065;
      camOrbitPitchRef.current = THREE.MathUtils.clamp(
        camOrbitPitchRef.current + dy * 0.0045,
        -0.3,
        0.65,
      );
    };
    const onCanvasPointerUp = () => {
      isOrbitDragging = false;
    };
    const onCanvasWheel = (e: WheelEvent) => {
      e.preventDefault();
      camZoomRef.current = THREE.MathUtils.clamp(
        camZoomRef.current + e.deltaY * 0.0008,
        0.65,
        1.75,
      );
    };
    const onCanvasDblClick = () => {
      camOrbitYawRef.current = 0;
      camOrbitPitchRef.current = 0.18;
      camZoomRef.current = 1;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    canvasEl.addEventListener('pointerdown', onCanvasPointerDown);
    window.addEventListener('pointermove', onCanvasPointerMove);
    window.addEventListener('pointerup', onCanvasPointerUp);
    window.addEventListener('pointercancel', onCanvasPointerUp);
    canvasEl.addEventListener('wheel', onCanvasWheel, { passive: false });
    canvasEl.addEventListener('dblclick', onCanvasDblClick);

    // ResizeObserver
    const handleResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      composer.setSize(w, h);
      bloomPass.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    // Animation loop
    let animId = 0;
    let lastTime = performance.now();
    let lastEmitTime = 0;
    let wasMoving = false;
    let lastRadarDraw = 0;
    let lastCountSync = 0;
    const loopStartTime = performance.now();
    let fpsWindowStart = loopStartTime;
    let fpsFrameCount = 0;
    let lowFpsStrikes = 0;
    let prevGpVehicle = false;
    let prevGpPulse = false;
    let prevGpInteract = false;
    let prevGpCancel = false;

    const camTarget = new THREE.Vector3();
    const desiredCamPos = new THREE.Vector3();
    const lookAtPos = new THREE.Vector3();

    const collidesWithBuilding = (nx: number, nz: number, entityY = 0) => {
      for (const b of buildingAABBs) {
        if (entityY >= b.h) continue;
        if (nx >= b.minX && nx <= b.maxX && nz >= b.minZ && nz <= b.maxZ) {
          return true;
        }
      }
      return false;
    };

    const drawRadar = (
      px: number,
      pz: number,
      rotY: number,
      missionGps: { x: number; z: number } | null,
    ) => {
      const canvas = radarCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const size = canvas.width;
      const half = size / 2;
      const scale = size / 92;

      ctx.clearRect(0, 0, size, size);

      // Background
      ctx.fillStyle = 'rgba(9, 9, 11, 0.88)';
      ctx.beginPath();
      ctx.arc(half, half, half - 2, 0, Math.PI * 2);
      ctx.fill();

      // Clip to circle
      ctx.save();
      ctx.beginPath();
      ctx.arc(half, half, half - 3, 0, Math.PI * 2);
      ctx.clip();

      // Streets
      ctx.fillStyle = 'rgba(63, 63, 70, 0.55)';
      ctx.fillRect(half - 5 * scale, 0, 10 * scale, size);
      ctx.fillRect(0, half - 5 * scale, size, 10 * scale);

      // Safe Zone green circle (r = 18)
      ctx.fillStyle = 'rgba(34, 197, 94, 0.12)';
      ctx.beginPath();
      ctx.arc(half, half, SAFE_ZONE_RADIUS * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(34, 197, 94, 0.65)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // POIs
      for (const poi of POIS) {
        const rx = half + poi.x * scale;
        const ry = half + poi.z * scale;
        ctx.fillStyle = poi.color;
        ctx.beginPath();
        ctx.arc(rx, ry, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Active Mission GPS Marker
      if (missionGps) {
        const mx = half + missionGps.x * scale;
        const my = half + missionGps.z * scale;
        const pulse = 5 + Math.sin(performance.now() * 0.008) * 2;
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(mx, my, pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(mx, my, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Remote players (green if passive, red if active)
      for (const entry of remoteAvatars.values()) {
        const tPos =
          entry.isDriving && entry.vehicleRig
            ? entry.vehicleRig.group.position
            : entry.rig.group.position;
        const rx = half + tPos.x * scale;
        const ry = half + tPos.z * scale;
        ctx.fillStyle = entry.isPassive ? '#22c55e' : '#ef4444';
        ctx.beginPath();
        ctx.arc(rx, ry, 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fafafa';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }

      // Hostile street thugs (amber-orange blips)
      ctx.fillStyle = '#f97316';
      for (const thug of thugs) {
        if (!thug.alive) continue;
        const rx = half + thug.rig.group.position.x * scale;
        const ry = half + thug.rig.group.position.z * scale;
        ctx.fillRect(rx - 2, ry - 2, 4, 4);
      }

      // Local player directional arrow
      const lx = half + px * scale;
      const ly = half + pz * scale;
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(-rotY + Math.PI);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.25)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 14, -Math.PI * 0.7, -Math.PI * 0.3);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -6.5);
      ctx.lineTo(4.5, 4.5);
      ctx.lineTo(0, 2);
      ctx.lineTo(-4.5, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      ctx.restore();

      // Outer ring
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(half, half, half - 2, 0, Math.PI * 2);
      ctx.stroke();
    };

    const animate = (now: number) => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      // Poll active Gamepad (PS5 DualSense, Xbox, Switch Pro)
      const pads = navigator.getGamepads?.() ?? [];
      const gp = Array.from(pads).find((p) => p && p.connected) ?? null;
      const deadzone = (val: number) =>
        Math.abs(val) < 0.16 ? 0 : (val - Math.sign(val) * 0.16) / 0.84;

      let gpMoveX = 0;
      let gpMoveZ = 0;
      let gpThrottle = 0;
      let gpBoost = false;
      let gpDrift = false;
      if (gp) {
        const lx = deadzone(gp.axes[0] ?? 0);
        const ly = deadzone(gp.axes[1] ?? 0);
        const rx = deadzone(gp.axes[2] ?? 0);
        const ry = deadzone(gp.axes[3] ?? 0);
        if (Math.abs(rx) > 0 || Math.abs(ry) > 0) {
          camOrbitYawRef.current -= rx * dt * 2.4;
          camOrbitPitchRef.current = THREE.MathUtils.clamp(
            camOrbitPitchRef.current + ry * dt * 1.6,
            -0.3,
            0.65,
          );
        }

        const dpadUp = gp.buttons[12]?.pressed ? 1 : 0;
        const dpadDown = gp.buttons[13]?.pressed ? 1 : 0;
        const dpadLeft = gp.buttons[14]?.pressed ? 1 : 0;
        const dpadRight = gp.buttons[15]?.pressed ? 1 : 0;

        gpMoveX = THREE.MathUtils.clamp(lx + dpadRight - dpadLeft, -1, 1);
        gpMoveZ = THREE.MathUtils.clamp(ly + dpadDown - dpadUp, -1, 1);

        const r2 = gp.buttons[7]?.value ?? 0;
        const l2 = gp.buttons[6]?.value ?? 0;
        gpThrottle = (r2 > 0.08 ? r2 : 0) - (l2 > 0.08 ? l2 : 0);
        gpBoost = Boolean(gp.buttons[5]?.pressed);

        const btnCross = Boolean(gp.buttons[0]?.pressed);
        const btnCircle = Boolean(gp.buttons[1]?.pressed);
        const btnSquare = Boolean(gp.buttons[2]?.pressed);
        const btnTriangle = Boolean(gp.buttons[3]?.pressed);

        if (btnTriangle && !prevGpVehicle) toggleVehicleMode();
        if (btnSquare && !prevGpPulse) triggerCombatPulse();
        if (btnCross && !prevGpInteract && nearbyPoiRef.current) {
          if (activePoiRef.current?.id === nearbyPoiRef.current.id) {
            setActivePoi(null);
          } else {
            setActivePoi(nearbyPoiRef.current);
          }
        }
        if (btnCircle && !prevGpCancel && activePoiRef.current) {
          setActivePoi(null);
        }

        gpDrift = btnCircle || (btnCross && !nearbyPoiRef.current);
        prevGpVehicle = btnTriangle;
        prevGpPulse = btnSquare;
        prevGpInteract = btnCross;
        prevGpCancel = btnCircle;
      } else {
        prevGpVehicle = false;
        prevGpPulse = false;
        prevGpInteract = false;
        prevGpCancel = false;
      }

      // Spin rotors / propellers on HELI and PLANE rigs
      for (const rotor of carRig.rotors) {
        const spinRate = inVehicleRef.current ? 22 : 2.8;
        rotor.obj.rotation[rotor.axis] += dt * spinRate;
      }

      // 1. Local movement (On-foot OR Vehicle + Drift Physics scaled by vehicle stats)
      const keys = keysRef.current;
      let isMoving = false;
      let currentSpeed = 0;

      let driftingNow = false;
      let boostingNow = false;

      if (inVehicleRef.current) {
        const appNow = appearanceRef.current;
        const speedStat = appNow?.vehicleSpeed ?? 75;
        const handlingStat = appNow?.vehicleHandling ?? 75;
        const condStat = appNow?.vehicleCondition ?? 100;
        const speedFactor = 0.72 + (speedStat / 100) * 0.58;
        const handlingFactor = 0.75 + (handlingStat / 100) * 0.5;
        const condFactor =
          0.65 + (THREE.MathUtils.clamp(condStat, 10, 100) / 100) * 0.35;

        const kbThrottle =
          (keys['w'] || keys['arrowup'] || touchThrottleRef.current ? 1 : 0) -
          (keys['s'] || keys['arrowdown'] || touchBrakeRef.current ? 1 : 0);
        const stickThrottle =
          Math.abs(touchDirRef.current.z) > 0.2 ? -touchDirRef.current.z : 0;
        const throttleInput = THREE.MathUtils.clamp(
          kbThrottle + stickThrottle + gpThrottle,
          -1,
          1,
        );

        const kbSteer =
          (keys['a'] || keys['arrowleft'] ? 1 : 0) -
          (keys['d'] || keys['arrowright'] ? 1 : 0);
        const stickSteer =
          Math.abs(touchDirRef.current.x) > 0.14 ? -touchDirRef.current.x : 0;
        const steerInput = THREE.MathUtils.clamp(
          kbSteer + stickSteer - gpMoveX,
          -1,
          1,
        );

        const handbrake = Boolean(
          keys[' '] || driftTouchRef.current || gpDrift,
        );
        const boost = Boolean(
          keys['shift'] || sprintTouchRef.current || gpBoost,
        );
        boostingNow = boost;

        const fx = Math.sin(carHeading);
        const fz = Math.cos(carHeading);
        const rx = Math.cos(carHeading);
        const rz = -Math.sin(carHeading);

        let forwardSpeed = carVx * fx + carVz * fz;
        let lateralSpeed = carVx * rx + carVz * rz;

        const maxForward = (boost ? 34 : 27) * speedFactor * condFactor;
        const accel = (boost ? 30 : 22) * speedFactor * condFactor;

        if (throttleInput > 0.05) {
          forwardSpeed += accel * throttleInput * dt;
        } else if (throttleInput < -0.05) {
          forwardSpeed += (forwardSpeed > 1 ? 36 : 16) * throttleInput * dt;
        } else {
          forwardSpeed *= Math.max(0, 1 - 1.5 * dt);
        }

        if (handbrake) {
          forwardSpeed *= Math.max(0, 1 - 1.15 * dt);
        }

        forwardSpeed = THREE.MathUtils.clamp(forwardSpeed, -14, maxForward);

        // Steering depends on speed & increases responsiveness during drift
        const speedAbs = Math.abs(forwardSpeed);
        const steerAuthority =
          carRig.vehicleClass === 'HELI'
            ? 1
            : THREE.MathUtils.clamp(speedAbs / 5.5, 0, 1);
        const reverseSign = forwardSpeed >= -0.2 ? 1 : -1;
        const steerRate = (handbrake ? 3.1 : 2.2) * handlingFactor;
        carHeading +=
          steerInput * steerRate * steerAuthority * reverseSign * dt;

        // Lateral grip: low grip when handbrake/drift is active => real oversteer slide
        const lateralGrip = handbrake ? 1.75 : 6.5 + (handlingStat / 100) * 3.5;
        lateralSpeed *= Math.max(0, 1 - lateralGrip * dt);

        const nfx = Math.sin(carHeading);
        const nfz = Math.cos(carHeading);
        const nrx = Math.cos(carHeading);
        const nrz = -Math.sin(carHeading);

        carVx = nfx * forwardSpeed + nrx * lateralSpeed;
        carVz = nfz * forwardSpeed + nrz * lateralSpeed;

        const curX = carRig.group.position.x;
        const curZ = carRig.group.position.z;
        const isAircraft =
          carRig.vehicleClass === 'HELI' || carRig.vehicleClass === 'PLANE';
        const vehicleCheckY = isAircraft ? carRig.group.position.y : 0;
        const impactSpeedPre = Math.hypot(carVx, carVz);
        let collidedWithBuilding = false;
        const candX = THREE.MathUtils.clamp(
          curX + carVx * dt,
          -WORLD_LIMIT,
          WORLD_LIMIT,
        );
        if (!collidesWithBuilding(candX, curZ, vehicleCheckY)) {
          carRig.group.position.x = candX;
        } else {
          carVx *= -0.35;
          collidedWithBuilding = true;
        }

        const candZ = THREE.MathUtils.clamp(
          curZ + carVz * dt,
          -WORLD_LIMIT,
          WORLD_LIMIT,
        );
        if (
          !collidesWithBuilding(carRig.group.position.x, candZ, vehicleCheckY)
        ) {
          carRig.group.position.z = candZ;
        } else {
          carVz *= -0.35;
          collidedWithBuilding = true;
        }

        if (collidedWithBuilding && impactSpeedPre > 5.5) {
          spawnSparks(
            carRig.group.position.x + nfx * 1.4,
            0.55,
            carRig.group.position.z + nfz * 1.4,
            10,
          );
          cameraShake = Math.max(
            cameraShake,
            Math.min(0.55, impactSpeedPre * 0.022),
          );
          playCrashSfx(Math.min(1.5, impactSpeedPre / 18));
          if (impactSpeedPre > 19) {
            applyLocalDamage(6);
          }
        }

        const targetAlt =
          carRig.vehicleClass === 'HELI'
            ? (boost ? 26 : 2.4) + Math.sin(now * 0.004) * 0.14
            : carRig.vehicleClass === 'PLANE'
              ? boost
                ? Math.min(26, Math.max(3.4, speedAbs * 0.9))
                : Math.min(3.4, speedAbs * 0.11)
              : 0;
        carRig.group.position.y +=
          (targetAlt - carRig.group.position.y) * Math.min(1, dt * 5);

        carRig.group.rotation.y = carHeading;
        localRig.group.position.set(
          carRig.group.position.x,
          0,
          carRig.group.position.z,
        );
        localRig.group.rotation.y = carHeading;

        // Chassis roll & pitch (extra lean for MOTO / HELI / PLANE)
        const leanMult =
          carRig.vehicleClass === 'MOTO' ||
          carRig.vehicleClass === 'HELI' ||
          carRig.vehicleClass === 'PLANE'
            ? 2.1
            : 1;
        const targetRoll = THREE.MathUtils.clamp(
          (-lateralSpeed * 0.018 + steerInput * 0.06) * leanMult,
          -0.28,
          0.28,
        );
        const targetPitch = THREE.MathUtils.clamp(
          -throttleInput * 0.04 + (handbrake ? 0.03 : 0),
          -0.08,
          0.08,
        );
        carRoll += (targetRoll - carRoll) * Math.min(1, dt * 10);
        carPitch += (targetPitch - carPitch) * Math.min(1, dt * 10);
        carRig.chassis.rotation.z = carRoll;
        carRig.chassis.rotation.x = carPitch;

        // Wheel spin & front wheel steering visual
        const wheelSpin = forwardSpeed * dt * 2.2;
        for (const fw of carRig.frontWheels) {
          fw.rotation.x += wheelSpin;
          fw.rotation.y = steerInput * 0.38;
        }
        for (const rw of carRig.rearWheels) {
          rw.rotation.x += wheelSpin;
        }

        // Brake / drift taillights
        const brakingOrDrifting =
          throttleInput < -0.1 || handbrake || Math.abs(lateralSpeed) > 3.2;
        carRig.brakeMat.emissiveIntensity = brakingOrDrifting ? 4.0 : 0.9;

        driftingNow =
          carRig.vehicleClass !== 'HELI' &&
          carRig.vehicleClass !== 'PLANE' &&
          ((handbrake && speedAbs > 4.5) || Math.abs(lateralSpeed) > 3.8);

        if (driftingNow) {
          const rearCx = carRig.group.position.x - nfx * 1.35;
          const rearCz = carRig.group.position.z - nfz * 1.35;
          if (Math.random() < 0.78) {
            spawnSmoke(rearCx - nrx * 0.85, rearCz - nrz * 0.85, carVx, carVz);
            spawnSmoke(rearCx + nrx * 0.85, rearCz + nrz * 0.85, carVx, carVz);
          }
          if (now - lastSkidMs > 36) {
            lastSkidMs = now;
            spawnSkidmark(rearCx - nrx * 0.85, rearCz - nrz * 0.85, carHeading);
            spawnSkidmark(rearCx + nrx * 0.85, rearCz + nrz * 0.85, carHeading);
          }
          playTireScreechSfx();
          const frameMeters = Math.hypot(carVx, carVz) * dt;
          driftMeters += frameMeters;
          driftPoints += Math.round(
            frameMeters * 22 + Math.abs(lateralSpeed) * dt * 16,
          );
          driftGraceTimer = 1.4;
          localAdrenaline = Math.min(100, localAdrenaline + dt * 28);
        } else if (driftGraceTimer > 0) {
          driftGraceTimer -= dt;
          if (driftGraceTimer <= 0) {
            driftMeters = 0;
            driftPoints = 0;
          }
        }

        // Exhaust nitro flames when boosting
        if (boost && forwardSpeed > 4 && Math.random() < 0.85) {
          const exX = carRig.group.position.x - nfx * 2.05;
          const exY = carRig.group.position.y + 0.36;
          const exZ = carRig.group.position.z - nfz * 2.05;
          spawnExhaustFlame(exX - nrx * 0.45, exY, exZ - nrz * 0.45, nfx, nfz);
          if (carRig.vehicleClass !== 'MOTO') {
            spawnExhaustFlame(
              exX + nrx * 0.45,
              exY,
              exZ + nrz * 0.45,
              nfx,
              nfz,
            );
          }
          localAdrenaline = Math.min(100, localAdrenaline + dt * 16);
        }

        currentSpeed = Math.hypot(carVx, carVz);
        isMoving = currentSpeed > 0.35;
        if (isMoving) {
          playEnginePulseSfx(currentSpeed * 5.2, boost);
        }

        if (now - lastDrivingHudSync > 85) {
          lastDrivingHudSync = now;
          const nextSpeed = Math.round(currentSpeed * 5.2);
          const nextDriftPts = driftPoints;
          if (nextSpeed !== lastSyncedSpeed) {
            lastSyncedSpeed = nextSpeed;
            setSpeedKmh(nextSpeed);
          }
          if (driftingNow !== lastSyncedDrifting) {
            lastSyncedDrifting = driftingNow;
            setIsDrifting(driftingNow);
          }
          if (nextDriftPts !== lastSyncedDriftPts) {
            lastSyncedDriftPts = nextDriftPts;
            setDriftCombo({
              meters: Math.round(driftMeters),
              points: nextDriftPts,
            });
          }
        }
      } else {
        if (carRig.group.position.y > 0.01) {
          carRig.group.position.y *= Math.max(0, 1 - dt * 6);
        }
        if (driftGraceTimer > 0) {
          driftGraceTimer = 0;
          driftMeters = 0;
          driftPoints = 0;
          setDriftCombo({ meters: 0, points: 0 });
        }
        let moveX = touchDirRef.current.x + gpMoveX;
        let moveZ = touchDirRef.current.z + gpMoveZ;

        if (keys['w'] || keys['arrowup']) moveZ -= 1;
        if (keys['s'] || keys['arrowdown']) moveZ += 1;
        if (keys['a'] || keys['arrowleft']) moveX -= 1;
        if (keys['d'] || keys['arrowright']) moveX += 1;

        const mag = Math.hypot(moveX, moveZ);
        isMoving = mag > 0.08;
        const isSprinting = Boolean(
          keys['shift'] || sprintTouchRef.current || gpBoost,
        );
        currentSpeed = isSprinting ? 12.5 : 7.2;

        if (isMoving) {
          const inputMag = Math.min(1, mag);
          const localNx = moveX / mag;
          const localNz = moveZ / mag;
          const camYaw = camOrbitYawRef.current;
          const cosY = Math.cos(camYaw);
          const sinY = Math.sin(camYaw);
          const nx = localNx * cosY + localNz * sinY;
          const nz = -localNx * sinY + localNz * cosY;

          const stepX = nx * currentSpeed * inputMag * dt;
          const stepZ = nz * currentSpeed * inputMag * dt;

          const curX = localRig.group.position.x;
          const curZ = localRig.group.position.z;

          const candX = THREE.MathUtils.clamp(
            curX + stepX,
            -WORLD_LIMIT,
            WORLD_LIMIT,
          );
          if (!collidesWithBuilding(candX, curZ)) {
            localRig.group.position.x = candX;
          }

          const candZ = THREE.MathUtils.clamp(
            curZ + stepZ,
            -WORLD_LIMIT,
            WORLD_LIMIT,
          );
          if (!collidesWithBuilding(localRig.group.position.x, candZ)) {
            localRig.group.position.z = candZ;
          }

          const targetRot = Math.atan2(nx, nz);
          let diff = targetRot - localRig.group.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          localRig.group.rotation.y += diff * Math.min(1, dt * 12);
        }

        animateRealisticHumanRig(localRig, isMoving, isSprinting, dt);
        if (meleeAnimTimer > 0) {
          meleeAnimTimer = Math.max(0, meleeAnimTimer - dt);
          const swing = Math.sin((meleeAnimTimer / 0.26) * Math.PI);
          localRig.rightArm.rotation.x = -swing * 1.65;
          localRig.rightArm.position.z = swing * 0.28;
          localRig.leftArm.rotation.x = swing * 0.45;
        } else if (localRig.rightArm.position.z !== 0) {
          localRig.rightArm.position.z = 0;
        }
      }

      const activePlayerPos = inVehicleRef.current
        ? carRig.group.position
        : localRig.group.position;

      // Update Rain Weather & Wet Asphalt Specular
      const rainActive = rainEnabledRef.current;
      if (rainLines.visible !== rainActive) {
        rainLines.visible = rainActive;
        asphaltMat.roughness = rainActive ? 0.22 : 0.85;
        asphaltMat.metalness = rainActive ? 0.35 : 0.05;
        groundMat.roughness = rainActive ? 0.45 : 0.95;
        groundMat.metalness = rainActive ? 0.15 : 0;
      }
      if (coastalWaterMesh && coastalWaterMat) {
        coastalWaterMesh.position.y = -0.06 + Math.sin(now * 0.0018) * 0.035;
        coastalWaterMat.roughness = 0.12 + Math.sin(now * 0.0024) * 0.04;
      }
      if (rainActive) {
        const posAttr = rainGeo.getAttribute(
          'position',
        ) as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        const cx = activePlayerPos.x;
        const cz = activePlayerPos.z;
        for (let i = 0; i < RAIN_COUNT; i++) {
          let ry = rainOffsets[i * 3 + 1] - 26 * dt;
          if (ry < 0) ry += 20;
          rainOffsets[i * 3 + 1] = ry;
          const rx = cx + rainOffsets[i * 3];
          const rz = cz + rainOffsets[i * 3 + 2];
          const base = i * 6;
          arr[base] = rx;
          arr[base + 1] = ry;
          arr[base + 2] = rz;
          arr[base + 3] = rx - 0.14;
          arr[base + 4] = ry - 0.85;
          arr[base + 5] = rz - 0.08;
        }
        posAttr.needsUpdate = true;
      }

      // Update Autonomous AI Traffic Cars & Player Collisions
      for (const tc of trafficCars) {
        const tx = tc.group.position.x;
        const tz = tc.group.position.z;
        const fwdX = tc.axis === 'x' ? tc.dir : 0;
        const fwdZ = tc.axis === 'z' ? tc.dir : 0;
        const toPlayerX = activePlayerPos.x - tx;
        const toPlayerZ = activePlayerPos.z - tz;
        const aheadDist = toPlayerX * fwdX + toPlayerZ * fwdZ;
        const sideDist = Math.abs(toPlayerX * fwdZ - toPlayerZ * fwdX);
        const shouldBrake = aheadDist > 0 && aheadDist < 7.5 && sideDist < 2.3;

        const targetSpd = shouldBrake ? 0 : tc.baseSpeed;
        tc.currentSpeed += (targetSpd - tc.currentSpeed) * Math.min(1, dt * 6);
        tc.brakeMat.emissiveIntensity = shouldBrake ? 4.0 : 0.8;

        tc.posCoord += tc.dir * tc.currentSpeed * dt;
        if (tc.posCoord > 42) tc.posCoord = -42;
        if (tc.posCoord < -42) tc.posCoord = 42;
        if (tc.axis === 'z') {
          tc.group.position.set(tc.laneCoord, 0, tc.posCoord);
        } else {
          tc.group.position.set(tc.posCoord, 0, tc.laneCoord);
        }

        // Player vs Traffic collision
        const hitDist = Math.hypot(
          activePlayerPos.x - tc.group.position.x,
          activePlayerPos.z - tc.group.position.z,
        );
        if (
          inVehicleRef.current &&
          hitDist < 2.4 &&
          carRig.group.position.y < 1
        ) {
          const pushX = carRig.group.position.x - tc.group.position.x || 0.2;
          const pushZ = carRig.group.position.z - tc.group.position.z || 0.2;
          const pMag = Math.hypot(pushX, pushZ) || 1;
          carRig.group.position.x += (pushX / pMag) * (2.45 - hitDist);
          carRig.group.position.z += (pushZ / pMag) * (2.45 - hitDist);
          const relSpeed = Math.hypot(carVx, carVz);
          carVx *= -0.4;
          carVz *= -0.4;
          if (relSpeed > 5) {
            spawnSparks(
              (carRig.group.position.x + tc.group.position.x) * 0.5,
              0.6,
              (carRig.group.position.z + tc.group.position.z) * 0.5,
              12,
            );
            playCrashSfx(Math.min(1.5, relSpeed / 16));
            cameraShake = Math.max(cameraShake, 0.42);
            if (relSpeed > 15) applyLocalDamage(8);
          }
        }
      }

      // Update Ambient Pedestrians
      for (const ped of pedestrians) {
        const [wx, wz] = ped.waypoints[ped.wpIndex];
        const dx = wx - ped.rig.group.position.x;
        const dz = wz - ped.rig.group.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.5) {
          ped.wpIndex = (ped.wpIndex + 1) % ped.waypoints.length;
        } else {
          const nx = dx / dist;
          const nz = dz / dist;
          ped.rig.group.position.x += nx * ped.speed * dt;
          ped.rig.group.position.z += nz * ped.speed * dt;
          ped.rig.group.rotation.y = Math.atan2(nx, nz);
        }
        animateRealisticHumanRig(ped.rig, true, false, dt);
      }

      // Update Hostile Street Thugs ("Matón · Rival")
      for (const thug of thugs) {
        if (!thug.alive) {
          thug.respawnTimer -= dt;
          if (thug.respawnTimer <= 0) {
            thug.alive = true;
            thug.hp = thug.maxHp;
            thug.aggro = false;
            thug.hpBarFill.scale.x = 1;
            const spawnPt = thug.patrolPoints[0];
            thug.rig.group.position.set(spawnPt[0], 0.16, spawnPt[1]);
            thug.rig.group.visible = true;
          }
          continue;
        }

        thug.shootCooldown = Math.max(0, thug.shootCooldown - dt);
        const dxP = activePlayerPos.x - thug.rig.group.position.x;
        const dzP = activePlayerPos.z - thug.rig.group.position.z;
        const distP = Math.hypot(dxP, dzP);

        if (distP < 9.5 || (thug.aggro && distP < 20)) {
          thug.aggro = true;
          const nx = dxP / (distP || 1);
          const nz = dzP / (distP || 1);
          thug.rig.group.rotation.y = Math.atan2(nx, nz);

          let thugMoving = false;
          if (distP > 6.5) {
            const stepX = thug.rig.group.position.x + nx * 3.4 * dt;
            const stepZ = thug.rig.group.position.z + nz * 3.4 * dt;
            if (!collidesWithBuilding(stepX, thug.rig.group.position.z)) {
              thug.rig.group.position.x = stepX;
              thugMoving = true;
            }
            if (!collidesWithBuilding(thug.rig.group.position.x, stepZ)) {
              thug.rig.group.position.z = stepZ;
              thugMoving = true;
            }
          }
          animateRealisticHumanRig(thug.rig, thugMoving, thugMoving, dt);

          if (thug.shootCooldown <= 0 && distP < 17) {
            thug.shootCooldown = 1.75 + Math.random() * 1.1;
            spawnBullet(
              thug.rig.group.position.x + nx * 0.6,
              1.18,
              thug.rig.group.position.z + nz * 0.6,
              nx,
              nz,
              { isEnemy: true, weaponType: 'THUG_PISTOL', speed: 32 },
            );
            playGunshotSfx(0.45);
          }
        } else {
          thug.aggro = false;
          const [tx, tz] = thug.patrolPoints[thug.patrolIndex];
          const dx = tx - thug.rig.group.position.x;
          const dz = tz - thug.rig.group.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.6) {
            thug.patrolIndex =
              (thug.patrolIndex + 1) % thug.patrolPoints.length;
          } else {
            const nx = dx / dist;
            const nz = dz / dist;
            thug.rig.group.position.x += nx * 2.4 * dt;
            thug.rig.group.position.z += nz * 2.4 * dt;
            thug.rig.group.rotation.y = Math.atan2(nx, nz);
          }
          animateRealisticHumanRig(thug.rig, true, false, dt);
        }
      }

      // Update Active Ballistic Bullets & Hit Detection
      for (let i = activeBullets.length - 1; i >= 0; i--) {
        const b = activeBullets[i];
        b.life -= dt;
        b.x += b.dx * b.speed * dt;
        b.z += b.dz * b.speed * dt;
        b.mesh.position.set(b.x, b.y, b.z);

        let removeBullet =
          b.life <= 0 || Math.abs(b.x) > 45 || Math.abs(b.z) > 45;
        if (!removeBullet && collidesWithBuilding(b.x, b.z)) {
          spawnSparks(b.x, b.y, b.z, 5);
          removeBullet = true;
        }

        if (!removeBullet && !b.isEnemy) {
          if (!b.isRemote) {
            for (const [targetPlayerId, entry] of remoteAvatars.entries()) {
              if (targetPlayerId === localIdRef.current) continue;
              const tPos =
                entry.isDriving && entry.vehicleRig
                  ? entry.vehicleRig.group.position
                  : entry.rig.group.position;
              const hitR = entry.isDriving ? 1.65 : 0.95;
              const dPvp = Math.hypot(b.x - tPos.x, b.z - tPos.z);
              if (dPvp < hitR) {
                removeBullet = true;
                const targetInSafe =
                  Math.hypot(tPos.x, tPos.z) <= SAFE_ZONE_RADIUS;
                if (
                  isPassiveRef.current ||
                  inSafeZoneRef.current ||
                  entry.isPassive ||
                  targetInSafe
                ) {
                  showPopup('🛡️ Zona Segura / Pasivo: PvP bloqueado');
                } else {
                  spawnBloodBurst(tPos.x, 1.15, tPos.z, 14);
                  spawnBloodDecal(tPos.x, tPos.z, 0.95);
                  playImpactBloodSfx();
                  localAdrenaline = Math.min(100, localAdrenaline + 14);
                  emitCombatPvpHit({
                    targetPlayerId,
                    attackType: 'SHOT',
                    weaponType: 'PISTOL',
                  });
                }
                break;
              }
            }
          }

          if (!removeBullet) {
            for (const thug of thugs) {
              if (!thug.alive) continue;
              const dHit = Math.hypot(
                b.x - thug.rig.group.position.x,
                b.z - thug.rig.group.position.z,
              );
              if (dHit < 1.05) {
                removeBullet = true;
                thug.hp -= 38;
                thug.aggro = true;
                thug.hpBarFill.scale.x = Math.max(0.01, thug.hp / thug.maxHp);
                spawnBloodBurst(
                  thug.rig.group.position.x,
                  1.1,
                  thug.rig.group.position.z,
                  14,
                );
                spawnBloodDecal(
                  thug.rig.group.position.x,
                  thug.rig.group.position.z,
                  thug.hp <= 0 ? 1.4 : 0.85,
                );
                playImpactBloodSfx();
                localAdrenaline = Math.min(100, localAdrenaline + 16);

                if (thug.hp <= 0) {
                  thug.alive = false;
                  thug.rig.group.visible = false;
                  thug.respawnTimer = 11;
                  showPopup('+€ · ¡MATÓN ABATIDO!');
                  const combatHandler = onCombatHitRef.current;
                  if (combatHandler) {
                    void Promise.resolve(
                      combatHandler('THUG', b.weaponType),
                    ).then((res) => {
                      if (res && typeof res.eurosDelta === 'number') {
                        const sign = res.eurosDelta >= 0 ? '+' : '';
                        showPopup(`${sign}${res.eurosDelta} € · ¡ABATIDO!`);
                      }
                    });
                  }
                }
                break;
              }
            }
          }
        } else if (!removeBullet && b.isEnemy) {
          const hitRadius = inVehicleRef.current ? 1.55 : 0.78;
          const dPlayer = Math.hypot(
            b.x - activePlayerPos.x,
            b.z - activePlayerPos.z,
          );
          if (dPlayer < hitRadius) {
            removeBullet = true;
            spawnBloodBurst(activePlayerPos.x, 1.1, activePlayerPos.z, 8);
            playImpactBloodSfx();
            applyLocalDamage(inVehicleRef.current ? 6 : 12);
          }
        }

        if (removeBullet) {
          scene.remove(b.mesh);
          activeBullets.splice(i, 1);
        }
      }

      // Check incoming remoteShotsRef fallback if no subscriber callback was wired
      if (!onSubscribeCombatShotRef.current && remoteShotsPropRef.current) {
        const pendingShots = remoteShotsPropRef.current.current;
        for (const s of pendingShots) {
          renderRemoteShot(s);
        }
      }

      // Update Burst Particle Pools (Exhaust, Sparks, Blood)
      const updateBurstPool = (pool: BurstParticle[], fadeScale = true) => {
        for (const p of pool) {
          if (p.life <= 0) continue;
          p.life -= dt;
          if (p.life <= 0) {
            p.mesh.visible = false;
          } else {
            p.vy -= p.gravity * dt;
            p.mesh.position.x += p.vx * dt;
            p.mesh.position.y = Math.max(0.05, p.mesh.position.y + p.vy * dt);
            p.mesh.position.z += p.vz * dt;
            if (fadeScale) {
              p.mesh.scale.setScalar(Math.max(0.1, p.life / p.maxLife));
            }
          }
        }
      };
      updateBurstPool(exhaustPool);
      updateBurstPool(sparkPool);
      updateBurstPool(bloodPool);

      // Health Regen, Critical Heartbeat & Adrenaline Decay
      if (now - lastDamageMs > 4500 && localHp < 100) {
        localHp = Math.min(100, localHp + dt * 3.5);
      }
      if (localHp < 35) {
        playHeartbeatSfx();
      }
      localAdrenaline = Math.max(0, localAdrenaline - dt * 6);
      cameraShake = Math.max(0, cameraShake - dt * 2.4);

      if (now - lastVitalHudSync > 120) {
        lastVitalHudSync = now;
        const nextHp = Math.round(localHp);
        const nextArmor = Math.round(localArmor);
        const nextAdr = Math.round(localAdrenaline);
        if (nextHp !== lastSyncedHp) {
          lastSyncedHp = nextHp;
          setHp(nextHp);
        }
        if (nextArmor !== lastSyncedArmor) {
          lastSyncedArmor = nextArmor;
          setArmor(nextArmor);
        }
        if (nextAdr !== lastSyncedAdrenaline) {
          lastSyncedAdrenaline = nextAdr;
          setAdrenaline(nextAdr);
        }
        if (lastSyncedHitFlash > 0.04) {
          lastSyncedHitFlash =
            lastSyncedHitFlash > 0.05 ? lastSyncedHitFlash * 0.72 : 0;
          setHitFlash(lastSyncedHitFlash);
        } else {
          setHitFlash((prev) => (prev > 0.05 ? prev * 0.72 : 0));
        }
      }

      // Update Smoke Particles
      for (const p of smokePool) {
        if (p.life <= 0) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.mesh.visible = false;
          p.mat.opacity = 0;
        } else {
          const t = 1 - p.life / p.maxLife;
          p.mesh.position.x += p.vx * dt;
          p.mesh.position.y += p.vy * dt;
          p.mesh.position.z += p.vz * dt;
          p.mesh.scale.setScalar(0.75 + t * 2.1);
          p.mat.opacity = (1 - t) * 0.48;
        }
      }

      // Update Combat Pulse Effects [Q]
      for (let i = pulseEffects.length - 1; i >= 0; i--) {
        const fxItem = pulseEffects[i];
        fxItem.life -= dt;
        if (fxItem.life <= 0) {
          scene.remove(fxItem.ring);
          scene.remove(fxItem.beam);
          scene.remove(fxItem.light);
          fxItem.ring.geometry.dispose();
          fxItem.beam.geometry.dispose();
          fxItem.ringMat.dispose();
          fxItem.beamMat.dispose();
          pulseEffects.splice(i, 1);
        } else {
          const progress = 1 - fxItem.life / fxItem.maxLife;
          const scale = 1 + progress * 7.5;
          fxItem.ring.scale.set(scale, scale, 1);
          fxItem.ringMat.opacity = (1 - progress) * 0.85;
          fxItem.beamMat.opacity = (1 - progress) * 0.95;
          fxItem.light.intensity = (1 - progress) * 20;
        }
      }

      // 2. Emit player:move throttled (~16 Hz) including vehicleClass & isDrifting
      if ((isMoving && now - lastEmitTime > 60) || (!isMoving && wasMoving)) {
        lastEmitTime = now;
        const sprinting = Boolean(
          keys['shift'] || sprintTouchRef.current || gpBoost,
        );
        emitMoveRef.current({
          x: Number(localRig.group.position.x.toFixed(2)),
          y: 0,
          z: Number(localRig.group.position.z.toFixed(2)),
          rotY: Number(localRig.group.rotation.y.toFixed(3)),
          anim: !isMoving
            ? 'idle'
            : inVehicleRef.current
              ? 'drive'
              : sprinting
                ? 'run'
                : 'walk',
          vehicleClass: inVehicleRef.current
            ? (appearanceRef.current?.vehicleClass ?? 'SUPERCAR')
            : undefined,
          isDrifting: inVehicleRef.current ? driftingNow : false,
        });
      }
      wasMoving = isMoving;

      // 3. Smooth Dynamic Camera (1st Person OR 3rd Person Orbit + Chase Cam + Shake)
      const shakeX =
        cameraShake > 0.01 ? (Math.random() - 0.5) * cameraShake : 0;
      const shakeY =
        cameraShake > 0.01 ? (Math.random() - 0.5) * cameraShake * 0.7 : 0;
      const isFirstPerson = cameraModeRef.current === '1p';
      if (!inVehicleRef.current) {
        localRig.group.visible = !isFirstPerson;
      }

      if (isFirstPerson) {
        if (inVehicleRef.current) {
          const lookHeading = carHeading + camOrbitYawRef.current;
          const fx = Math.sin(lookHeading);
          const fz = Math.cos(lookHeading);
          const carFx = Math.sin(carHeading);
          const carFz = Math.cos(carHeading);
          camera.position.set(
            carRig.group.position.x + carFx * 0.65 + shakeX,
            carRig.group.position.y + 1.32 + shakeY,
            carRig.group.position.z + carFz * 0.65,
          );
          camTarget.set(
            camera.position.x + fx * 12,
            camera.position.y - camOrbitPitchRef.current * 4,
            camera.position.z + fz * 12,
          );
          camera.lookAt(camTarget);
        } else {
          const lookHeading =
            localRig.group.rotation.y + camOrbitYawRef.current;
          const fx = Math.sin(lookHeading);
          const fz = Math.cos(lookHeading);
          camera.position.set(
            localRig.group.position.x + shakeX,
            localRig.group.position.y + 1.62 + shakeY,
            localRig.group.position.z,
          );
          camTarget.set(
            camera.position.x + fx * 12,
            camera.position.y - camOrbitPitchRef.current * 5,
            camera.position.z + fz * 12,
          );
          camera.lookAt(camTarget);
        }
        if (Math.abs(camera.fov - 72) > 0.05) {
          camera.fov += (72 - camera.fov) * Math.min(1, dt * 8);
          camera.updateProjectionMatrix();
        }
      } else if (inVehicleRef.current) {
        const speedRatio = THREE.MathUtils.clamp(currentSpeed / 34, 0, 1);
        const fx = Math.sin(carHeading);
        const fz = Math.cos(carHeading);
        const orbitHeading = carHeading + camOrbitYawRef.current;
        const camDist = (9.2 + speedRatio * 2.4) * camZoomRef.current;
        const camHeight =
          carRig.group.position.y +
          (3.6 + camOrbitPitchRef.current * 4.5 + speedRatio * 0.7) *
            camZoomRef.current;
        desiredCamPos.set(
          carRig.group.position.x - Math.sin(orbitHeading) * camDist + shakeX,
          camHeight + shakeY,
          carRig.group.position.z - Math.cos(orbitHeading) * camDist,
        );
        camera.position.lerp(desiredCamPos, Math.min(1, dt * 8));
        camTarget.set(
          carRig.group.position.x + fx * (2.5 + speedRatio * 2),
          carRig.group.position.y + 1.25,
          carRig.group.position.z + fz * (2.5 + speedRatio * 2),
        );
        lookAtPos.lerp(camTarget, Math.min(1, dt * 12));
        camera.lookAt(lookAtPos);

        const targetFov = 60 + speedRatio * 16 + (boostingNow ? 4 : 0);
        if (Math.abs(camera.fov - targetFov) > 0.05) {
          camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6);
          camera.updateProjectionMatrix();
        }
      } else {
        const yaw = camOrbitYawRef.current;
        const camDist = 10.5 * camZoomRef.current;
        const camHeight =
          (5.8 + camOrbitPitchRef.current * 5.0) * camZoomRef.current;
        desiredCamPos.set(
          localRig.group.position.x + Math.sin(yaw) * camDist + shakeX,
          localRig.group.position.y + camHeight + shakeY,
          localRig.group.position.z + Math.cos(yaw) * camDist,
        );
        camera.position.lerp(desiredCamPos, Math.min(1, dt * 6));
        camTarget.set(
          localRig.group.position.x,
          localRig.group.position.y + 1.4,
          localRig.group.position.z,
        );
        lookAtPos.lerp(camTarget, Math.min(1, dt * 10));
        camera.lookAt(lookAtPos);

        if (Math.abs(camera.fov - 58) > 0.05) {
          camera.fov += (58 - camera.fov) * Math.min(1, dt * 6);
          camera.updateProjectionMatrix();
        }
      }

      // 4. Safe Zone + POI animations + Mission GPS Pillar & Arrow
      const distCenter = Math.hypot(activePlayerPos.x, activePlayerPos.z);
      const isSafeNow = distCenter <= SAFE_ZONE_RADIUS;
      if (inSafeZoneRef.current !== isSafeNow) {
        inSafeZoneRef.current = isSafeNow;
        setInSafeZone(isSafeNow);
      }

      let closestPoi: DistrictPoi | null = null;
      let closestDist = 4.6;
      for (const item of poiMeshes) {
        item.beacon.rotation.y += dt * 1.6;
        item.beacon.position.y =
          2.1 + Math.sin(now * 0.003 + item.poi.x) * 0.25;
        const d = Math.hypot(
          activePlayerPos.x - item.poi.x,
          activePlayerPos.z - item.poi.z,
        );
        if (d < closestDist) {
          closestDist = d;
          closestPoi = item.poi;
        }
      }
      if (nearbyPoiRef.current?.id !== closestPoi?.id) {
        nearbyPoiRef.current = closestPoi;
        setNearbyPoi(closestPoi);
      }

      const activeMissionObj =
        activeMissionsRef.current.find(
          (m) => m.status === 'IN_PROGRESS' || m.status === 'PENDING',
        ) ?? null;
      let activeMissionGps: { x: number; z: number } | null = null;
      let nextNearbyMission: ActiveMission3D | null = null;
      if (activeMissionObj) {
        activeMissionGps = computeMissionGpsPos(activeMissionObj.id);
        missionPillarGroup.visible = true;
        missionPillarGroup.position.set(
          activeMissionGps.x,
          0,
          activeMissionGps.z,
        );
        missionDiamond.rotation.y += dt * 2.2;
        missionDiamond.position.y = 2.5 + Math.sin(now * 0.004) * 0.3;
        missionBeamMat.opacity = 0.2 + Math.sin(now * 0.005) * 0.08;

        const mDist = Math.hypot(
          activePlayerPos.x - activeMissionGps.x,
          activePlayerPos.z - activeMissionGps.z,
        );
        if (mDist < 4.6) {
          nextNearbyMission = activeMissionObj;
        }
        if (mDist > 5.0) {
          gpsArrowGroup.visible = true;
          const dxM = activeMissionGps.x - activePlayerPos.x;
          const dzM = activeMissionGps.z - activePlayerPos.z;
          const angM = Math.atan2(dxM, dzM);
          gpsArrowGroup.position.set(
            activePlayerPos.x + Math.sin(angM) * 2.1,
            activePlayerPos.y + (inVehicleRef.current ? 2.25 : 2.55),
            activePlayerPos.z + Math.cos(angM) * 2.1,
          );
          gpsArrowGroup.rotation.y = angM;
        } else {
          gpsArrowGroup.visible = false;
        }
      } else {
        missionPillarGroup.visible = false;
        gpsArrowGroup.visible = false;
      }
      if (nearbyMissionRef.current?.id !== nextNearbyMission?.id) {
        nearbyMissionRef.current = nextNearbyMission;
        setNearbyMission(nextNearbyMission);
      }

      // Local floating emote badge sync
      const localEmoteEntry = activeEmotesPropRef.current?.current.get(
        localIdRef.current,
      );
      const localEmoteText =
        localEmoteEntry && localEmoteEntry.expiresAt > Date.now()
          ? localEmoteEntry.emote
          : '';
      if (localEmoteText !== localEmoteKey) {
        localEmoteKey = localEmoteText;
        if (localEmoteSprite) {
          scene.remove(localEmoteSprite);
          localEmoteSprite.material.map?.dispose();
          localEmoteSprite.material.dispose();
          localEmoteSprite = null;
        }
        if (localEmoteText) {
          localEmoteSprite = createEmoteBadgeSprite(localEmoteText);
          scene.add(localEmoteSprite);
        }
      }
      if (localEmoteSprite) {
        localEmoteSprite.position.set(
          activePlayerPos.x,
          activePlayerPos.y + (inVehicleRef.current ? 2.4 : 2.9),
          activePlayerPos.z,
        );
      }

      // 5. Remote players sync (On-foot OR 3D Vehicle + Drift Smoke + Passive + Emotes)
      const snapshotMap = remotePlayersRef.current;
      for (const [id, remote] of snapshotMap.entries()) {
        if (id === localIdRef.current) continue;
        if (remote.locationId && remote.locationId !== locationIdRef.current) {
          continue;
        }
        const remoteRotY = remote.rotY ?? remote.rotationY ?? 0;
        const remoteMoving = remote.anim
          ? remote.anim !== 'idle'
          : Boolean(remote.isMoving);
        const remoteDriving = remote.anim === 'drive';
        const remoteDrifting = Boolean(remote.isDrifting);
        const remotePassive = Boolean(remote.isPassive);
        const remoteVehClass =
          (remote.vehicleClass as VehicleClass3D | undefined) ?? 'SUPERCAR';

        let entry = remoteAvatars.get(id);
        if (!entry) {
          const rig = createRealisticHumanRig(0x1e293b, 0x38bdf8, {
            role: 'remote',
          });
          rig.group.position.set(remote.x || 0, remote.y || 0, remote.z || 0);
          rig.group.rotation.y = remoteRotY;
          scene.add(rig.group);

          const hudGroup = new THREE.Group();
          hudGroup.position.set(remote.x || 0, remote.y || 0, remote.z || 0);

          const labelSprite = createNameLabelSprite(
            remote.displayName || 'Jugador',
            remotePassive ? '#22c55e' : '#38bdf8',
          );
          labelSprite.position.set(0, 2.55, 0);
          hudGroup.add(labelSprite);

          const hpBarContainer = new THREE.Group();
          hpBarContainer.position.set(0, 2.15, 0);
          const rHpBg = new THREE.Mesh(
            new THREE.PlaneGeometry(1.1, 0.14),
            new THREE.MeshBasicMaterial({
              color: 0x09090b,
              side: THREE.DoubleSide,
              transparent: true,
              opacity: 0.85,
            }),
          );
          const hpBarMat = new THREE.MeshBasicMaterial({
            color: 0x22c55e,
            side: THREE.DoubleSide,
          });
          const hpBarFill = new THREE.Mesh(
            new THREE.PlaneGeometry(1.04, 0.1),
            hpBarMat,
          );
          hpBarFill.position.set(0, 0, 0.02);
          hpBarContainer.add(rHpBg, hpBarFill);
          hudGroup.add(hpBarContainer);
          scene.add(hudGroup);

          entry = {
            rig,
            targetPos: new THREE.Vector3(
              remote.x || 0,
              remote.y || 0,
              remote.z || 0,
            ),
            targetRotY: remoteRotY,
            isMoving: remoteMoving,
            isDriving: remoteDriving,
            isDrifting: remoteDrifting,
            isPassive: remotePassive,
            vehicleClass: remoteVehClass,
            displayName: remote.displayName,
            hp: typeof remote.hp === 'number' ? remote.hp : 100,
            hudGroup,
            hpBarContainer,
            hpBarFill,
            hpBarMat,
            labelSprite,
          };
          updateRemoteHpBar(entry);
          remoteAvatars.set(id, entry);
        } else {
          entry.targetPos.set(remote.x || 0, remote.y || 0, remote.z || 0);
          entry.targetRotY = remoteRotY;
          entry.isMoving = remoteMoving;
          entry.isDriving = remoteDriving;
          entry.isDrifting = remoteDrifting;
          if (entry.isPassive !== remotePassive) {
            entry.isPassive = remotePassive;
            entry.hudGroup.remove(entry.labelSprite);
            entry.labelSprite.material.map?.dispose();
            entry.labelSprite.material.dispose();
            entry.labelSprite = createNameLabelSprite(
              remotePassive
                ? `🛡️ ${remote.displayName || 'Jugador'}`
                : remote.displayName || 'Jugador',
              remotePassive ? '#22c55e' : '#38bdf8',
            );
            entry.labelSprite.position.set(0, 2.55, 0);
            entry.hudGroup.add(entry.labelSprite);
          }
          if (typeof remote.hp === 'number') {
            entry.hp = remote.hp;
            updateRemoteHpBar(entry);
          }
        }

        // Remote floating emote badge
        const emoteObj = activeEmotesPropRef.current?.current.get(id);
        const nextEmote =
          emoteObj && emoteObj.expiresAt > Date.now() ? emoteObj.emote : '';
        if (nextEmote !== (entry.activeEmoteText || '')) {
          entry.activeEmoteText = nextEmote;
          if (entry.emoteSprite) {
            entry.hudGroup.remove(entry.emoteSprite);
            entry.emoteSprite.material.map?.dispose();
            entry.emoteSprite.material.dispose();
            entry.emoteSprite = undefined;
          }
          if (nextEmote) {
            const spr = createEmoteBadgeSprite(nextEmote);
            entry.emoteSprite = spr;
            entry.hudGroup.add(spr);
          }
        }

        if (remoteDriving) {
          if (!entry.vehicleRig || entry.vehicleClass !== remoteVehClass) {
            if (entry.vehicleRig) {
              scene.remove(entry.vehicleRig.group);
              disposeObject3D(entry.vehicleRig.group);
            }
            entry.vehicleRig = createRealisticVehicleRig(0x38bdf8, {
              bodyColor: 0x0f172a,
              underglowColor: 0x38bdf8,
              underglowOpacity: 0.3,
              vehicleClass: remoteVehClass,
            });
            entry.vehicleRig.group.position.copy(entry.targetPos);
            entry.vehicleRig.group.rotation.y = remoteRotY;
            scene.add(entry.vehicleRig.group);
            entry.vehicleClass = remoteVehClass;
          }
          entry.vehicleRig.group.visible = true;
          entry.rig.group.visible = false;
        } else {
          entry.rig.group.visible = true;
          if (entry.vehicleRig) {
            entry.vehicleRig.group.visible = false;
          }
        }
      }

      // Remove disconnected / left remote players
      for (const [id, entry] of remoteAvatars.entries()) {
        const snap = snapshotMap.get(id);
        if (
          !snap ||
          (snap.locationId && snap.locationId !== locationIdRef.current)
        ) {
          scene.remove(entry.rig.group);
          disposeObject3D(entry.rig.group);
          scene.remove(entry.hudGroup);
          disposeObject3D(entry.hudGroup);
          if (entry.vehicleRig) {
            scene.remove(entry.vehicleRig.group);
            disposeObject3D(entry.vehicleRig.group);
          }
          remoteAvatars.delete(id);
          continue;
        }
        entry.rig.group.position.lerp(entry.targetPos, Math.min(1, dt * 10));
        let rDiff = entry.targetRotY - entry.rig.group.rotation.y;
        while (rDiff > Math.PI) rDiff -= Math.PI * 2;
        while (rDiff < -Math.PI) rDiff += Math.PI * 2;
        entry.rig.group.rotation.y += rDiff * Math.min(1, dt * 10);
        const movingDist = entry.rig.group.position.distanceTo(entry.targetPos);

        if (entry.isDriving && entry.vehicleRig) {
          entry.vehicleRig.group.position.lerp(
            entry.targetPos,
            Math.min(1, dt * 10),
          );
          entry.vehicleRig.group.rotation.y = entry.rig.group.rotation.y;
          const vSpin = entry.isMoving ? dt * 14 : 0;
          for (const fw of entry.vehicleRig.frontWheels) fw.rotation.x += vSpin;
          for (const rw of entry.vehicleRig.rearWheels) rw.rotation.x += vSpin;
          for (const rot of entry.vehicleRig.rotors) {
            rot.obj.rotation[rot.axis] += dt * 18;
          }
          if (entry.isDrifting && Math.random() < 0.5) {
            spawnSmoke(
              entry.vehicleRig.group.position.x,
              entry.vehicleRig.group.position.z,
              0,
              0,
            );
          }
          entry.hudGroup.position.set(
            entry.vehicleRig.group.position.x,
            entry.vehicleRig.group.position.y + 0.4,
            entry.vehicleRig.group.position.z,
          );
        } else {
          animateRealisticHumanRig(
            entry.rig,
            entry.isMoving || movingDist > 0.08,
            false,
            dt,
          );
          entry.hudGroup.position.copy(entry.rig.group.position);
        }
        entry.hpBarContainer.quaternion.copy(camera.quaternion);
      }

      if (now - lastCountSync > 1000) {
        lastCountSync = now;
        setRemoteCount(remoteAvatars.size);
        voiceManagerRef.current?.syncPeers(Array.from(remoteAvatars.keys()));
      }

      if (now - lastRadarDraw > 65) {
        lastRadarDraw = now;
        drawRadar(
          activePlayerPos.x,
          activePlayerPos.z,
          inVehicleRef.current ? carHeading : localRig.group.rotation.y,
          activeMissionGps,
        );
        const peerCoords = new Map<string, { x: number; z: number }>();
        for (const [pid, entry] of remoteAvatars.entries()) {
          const p =
            entry.isDriving && entry.vehicleRig
              ? entry.vehicleRig.group.position
              : entry.rig.group.position;
          peerCoords.set(pid, { x: p.x, z: p.z });
        }
        voiceManagerRef.current?.updateDistances(
          { x: activePlayerPos.x, z: activePlayerPos.z },
          peerCoords,
        );
      }

      // Automatic FPS watchdog downgrade (after 2.5s warmup)
      if (now - loopStartTime > 2500) {
        fpsFrameCount += 1;
        const winElapsed = now - fpsWindowStart;
        if (winElapsed >= 2000) {
          const avgFps = (fpsFrameCount * 1000) / winElapsed;
          fpsFrameCount = 0;
          fpsWindowStart = now;
          if (avgFps < 26 && qualityTierRef.current !== 'low') {
            lowFpsStrikes += 1;
            if (lowFpsStrikes >= 2) {
              lowFpsStrikes = 0;
              const nextTier: QualityTier =
                qualityTierRef.current === 'high' ? 'medium' : 'low';
              qualityTierRef.current = nextTier;
              applyQuality(nextTier);
              setQualityTier(nextTier);
              showPopup(
                `⚡ Calidad ajustada a ${QUALITY_LABELS[nextTier]} para mantener FPS`,
              );
            }
          } else if (avgFps >= 36) {
            lowFpsStrikes = 0;
          }
        }
      }

      if (qualityTierRef.current === 'high') {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }
    };

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      cancelAnimationFrame(animId);
      setWebglError(
        'Se perdió el contexto gráfico 3D. Puedes reintentar o usar Vista Clásica.',
      );
    };
    const onContextRestored = () => {
      setWebglError(null);
      setRetryNonce((n) => n + 1);
    };
    canvasEl.addEventListener('webglcontextlost', onContextLost);
    canvasEl.addEventListener('webglcontextrestored', onContextRestored);

    animId = requestAnimationFrame(animate);

    return () => {
      poseRef.current = {
        px: localRig.group.position.x,
        pz: localRig.group.position.z,
        pRotY: localRig.group.rotation.y,
        cx: carRig.group.position.x,
        cz: carRig.group.position.z,
        cHeading: carHeading,
        inVehicle: inVehicleRef.current,
      };
      applyQualityFnRef.current = null;
      applyTimeModeFnRef.current = null;
      applyCarTuningFnRef.current = null;
      hideoutRestFnRef.current = null;
      rebuildLocalRigsFnRef.current = null;
      triggerMeleeFnRef.current = null;
      unsubscribeRemoteShots?.();
      unsubscribeCombatDamaged?.();
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      canvasEl.removeEventListener('pointerdown', onCanvasPointerDown);
      window.removeEventListener('pointermove', onCanvasPointerMove);
      window.removeEventListener('pointerup', onCanvasPointerUp);
      window.removeEventListener('pointercancel', onCanvasPointerUp);
      canvasEl.removeEventListener('wheel', onCanvasWheel);
      canvasEl.removeEventListener('dblclick', onCanvasDblClick);
      canvasEl.removeEventListener('webglcontextlost', onContextLost);
      canvasEl.removeEventListener('webglcontextrestored', onContextRestored);
      for (const fxItem of pulseEffects) {
        scene.remove(fxItem.ring);
        scene.remove(fxItem.beam);
        scene.remove(fxItem.light);
        fxItem.ring.geometry.dispose();
        fxItem.beam.geometry.dispose();
        fxItem.ringMat.dispose();
        fxItem.beamMat.dispose();
      }
      bulletGeo.dispose();
      playerBulletMat.dispose();
      remoteBulletMat.dispose();
      enemyBulletMat.dispose();
      scene.environment = null;
      envRT.dispose();
      pmremGenerator.dispose();
      bloomPass.dispose();
      composer.dispose();
      cityTextures.dispose();
      disposeObject3D(scene);
      renderer.dispose();
    };
  }, [vibe, player.locationId, remotePlayersRef, showPopup, retryNonce]);

  const heatStars = Math.min(5, Math.ceil((player.heat || 0) / 20));
  const app = player.appearance;

  return (
    <div className="relative w-full h-[500px] sm:h-[540px] md:h-[clamp(440px,calc(100vh-225px),620px)] rounded-xl overflow-hidden border border-zinc-800 bg-zinc-950 select-none">
      {/* Three.js Canvas Mount (kept mounted across WebGL context loss/retry) */}
      <div ref={mountRef} className="w-full h-full" />

      {webglError && (
        <div className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-zinc-950/90 backdrop-blur-md p-6 text-center space-y-3">
          <p className="text-amber-400 font-semibold">Modo 3D no disponible</p>
          <p className="text-sm text-zinc-400 max-w-md">{webglError}</p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setWebglError(null);
                setRetryNonce((n) => n + 1);
              }}
              className="px-4 py-2 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-xs hover:bg-amber-400"
            >
              Reintentar 3D
            </button>
            {onSwitchClassic && (
              <button
                type="button"
                onClick={onSwitchClassic}
                className="px-4 py-2 rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 font-semibold text-xs hover:border-amber-500/50"
              >
                Ir a Vista Clásica / Movidas
              </button>
            )}
          </div>
        </div>
      )}

      {/* Tactical Forward Aiming Reticle on Foot */}
      {!inVehicle && !activePoi && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-[45%] left-1/2 -translate-x-1/2 -translate-y-1/2 z-10 flex items-center justify-center"
        >
          <span className="h-5 w-5 rounded-full border border-amber-400/35 flex items-center justify-center">
            <span className="h-1 w-1 rounded-full bg-amber-300/80 shadow-[0_0_6px_rgba(251,191,36,0.9)]" />
          </span>
        </div>
      )}

      {/* Blood Vignette & Low HP Critical Pulse Overlay */}
      {(hitFlash > 0.04 || hp < 35) && (
        <div
          className={`pointer-events-none absolute inset-0 z-20 transition-opacity duration-100 ${
            hp < 35 ? 'animate-pulse' : ''
          }`}
          style={{
            opacity: Math.max(hitFlash * 0.85, hp < 35 ? 0.45 : 0),
            background:
              'radial-gradient(circle at center, transparent 48%, rgba(185, 28, 28, 0.72) 100%)',
          }}
        />
      )}

      {/* Combat / Takedown Floating Popup */}
      {combatPopup && (
        <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-30 max-w-[90%] truncate rounded-xl border border-amber-400/70 bg-zinc-950/90 px-4 py-1.5 text-xs font-black tracking-wide text-amber-300 shadow-[0_0_24px_rgba(245,158,11,0.4)] animate-bounce">
          {combatPopup}
        </div>
      )}

      {/* Top-Left HUD: District, Health, Heat Stars & Lifestyle */}
      <div className="absolute top-2.5 left-2.5 sm:top-3 sm:left-3 z-10 flex flex-col gap-1.5 sm:gap-2 max-w-[218px] sm:max-w-[295px] pointer-events-auto">
        <div className="rounded-xl bg-zinc-950/80 backdrop-blur-md border border-zinc-800/90 px-2.5 py-1.5 sm:px-3 sm:py-2">
          <div className="flex items-center justify-between gap-1.5 sm:gap-2">
            <span className="text-[10px] uppercase tracking-widest text-amber-400 font-semibold truncate">
              {zoneName}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              {gamepadName && (
                <span className="hidden sm:inline text-[10px] px-1.5 py-0.5 rounded bg-violet-500/20 border border-violet-400/40 text-violet-200 font-semibold">
                  🎮 {gamepadName}
                </span>
              )}
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded whitespace-nowrap ${
                  connected
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : 'bg-zinc-800 text-zinc-400'
                }`}
              >
                {connected ? `En vivo · ${remoteCount + 1}` : 'Offline'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 mt-1 text-xs text-zinc-200">
            <span className="font-bold">Nv.{player.level}</span>
            <span className="text-amber-300 font-semibold">
              {Math.floor(player.euros).toLocaleString('es-ES')} €
            </span>
            <span className="text-zinc-400">Rep {player.reputation}</span>
          </div>

          {/* Health, Armor & Adrenaline Bars */}
          <div className="mt-1.5 sm:mt-2 space-y-1">
            <div className="flex items-center gap-1.5 text-[10px]">
              <span className="w-7 sm:w-8 font-bold text-rose-300">HP</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-800">
                <div
                  className={`h-full transition-all duration-100 ${
                    hp < 35
                      ? 'bg-red-500'
                      : hp < 65
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                  }`}
                  style={{ width: `${hp}%` }}
                />
              </div>
              <span className="w-6 sm:w-7 text-right tabular-nums text-zinc-300">
                {hp}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[10px]">
              <span className="w-7 sm:w-8 font-bold text-sky-300">BLD</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full bg-sky-400 transition-all duration-100"
                  style={{
                    width: `${Math.min(100, Math.round((armor / 40) * 100))}%`,
                  }}
                />
              </div>
              <span className="w-6 sm:w-7 text-right tabular-nums text-zinc-400">
                {armor}
              </span>
            </div>
            {adrenaline > 0 && (
              <div className="flex items-center gap-1.5 text-[10px]">
                <span className="w-7 sm:w-8 font-bold text-amber-300">ADR</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full bg-gradient-to-r from-amber-400 to-rose-500 transition-all duration-100"
                    style={{ width: `${adrenaline}%` }}
                  />
                </div>
                <span className="w-6 sm:w-7 text-right tabular-nums text-amber-300">
                  {adrenaline}%
                </span>
              </div>
            )}
          </div>

          {/* Police Heat Stars */}
          <div className="flex items-center gap-1.5 mt-1.5">
            <span className="text-[10px] uppercase tracking-wider text-zinc-400">
              Calor
            </span>
            <div className="flex items-center gap-0.5">
              {[1, 2, 3, 4, 5].map((star) => (
                <span
                  key={star}
                  className={`text-xs ${
                    star <= heatStars ? 'text-red-500' : 'text-zinc-700'
                  }`}
                >
                  ★
                </span>
              ))}
            </div>
            <span className="text-[10px] text-zinc-400 ml-auto">
              {player.heat}/100
            </span>
          </div>

          {(app?.isVip ||
            app?.characterName ||
            app?.clothingName ||
            app?.cosmeticName ||
            app?.vehicleName) && (
            <div className="mt-1.5 hidden sm:flex flex-wrap gap-1 border-t border-zinc-800/80 pt-1.5 text-[10px]">
              {app.isVip && (
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-bold text-amber-300">
                  👑 VIP
                </span>
              )}
              {app.characterName && (
                <span className="rounded bg-fuchsia-500/15 px-1.5 py-0.5 text-fuchsia-200">
                  🎭 {app.characterName}
                </span>
              )}
              {app.clothingName && (
                <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-cyan-200">
                  👔 {app.clothingName}
                </span>
              )}
              {app.cosmeticName && (
                <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-sky-200">
                  ✨ {app.cosmeticName}
                </span>
              )}
              {app.vehicleName && (
                <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-200">
                  🏎️ {app.vehicleName}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Quick Lifestyle Selector */}
        <div className="flex gap-1 rounded-xl bg-zinc-950/80 backdrop-blur-md border border-zinc-800/90 p-1">
          {(['LEGAL', 'GREY', 'STREET'] as const).map((l) => (
            <button
              key={l}
              type="button"
              disabled={busy || player.lifestyle === l}
              onClick={() => {
                void onSetLifestyle(l);
              }}
              className={`flex-1 text-[10px] sm:text-[11px] py-1 px-1.5 sm:px-2 rounded-lg font-medium transition ${
                player.lifestyle === l
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {LIFE_LABEL[l]}
            </button>
          ))}
        </div>

        {/* Safe Zone & Passive Status Badges */}
        {(inSafeZone || isPassive) && (
          <div className="flex flex-wrap gap-1">
            {inSafeZone && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/50 bg-emerald-950/75 px-2 py-0.5 text-[10px] font-bold text-emerald-300 backdrop-blur-md">
                🛡️ Zona Segura (Anti-RDM)
              </span>
            )}
            {isPassive && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-sky-500/50 bg-sky-950/75 px-2 py-0.5 text-[10px] font-bold text-sky-200 backdrop-blur-md">
                🕊️ Pasivo Activo
              </span>
            )}
          </div>
        )}

        {/* 60-Second Action Onboarding Tracker */}
        {!onboarding.dismissed && (
          <div className="hidden sm:block rounded-xl border border-amber-500/35 bg-zinc-950/85 px-2.5 py-2 text-[10.5px] backdrop-blur-md space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-amber-300 uppercase tracking-wider text-[10px]">
                Primeros 60s en Calle
              </span>
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== 'undefined') {
                    localStorage.setItem('vidaloca_3d_onboarding_done', '1');
                  }
                  setOnboarding((prev) => ({ ...prev, dismissed: true }));
                }}
                className="text-zinc-500 hover:text-zinc-200 text-[10px]"
              >
                ✕
              </button>
            </div>
            <div
              className={
                onboarding.vehicle
                  ? 'text-emerald-300 line-through'
                  : 'text-zinc-300'
              }
            >
              {onboarding.vehicle ? '✅' : '⬜'} 1. Sube al coche [F]
            </div>
            <div
              className={
                onboarding.drift
                  ? 'text-emerald-300 line-through'
                  : 'text-zinc-300'
              }
            >
              {onboarding.drift ? '✅' : '⬜'} 2. Haz drift [Espacio]
            </div>
            <div
              className={
                onboarding.poi
                  ? 'text-emerald-300 line-through'
                  : 'text-zinc-300'
              }
            >
              {onboarding.poi ? '✅' : '⬜'} 3. Entra a un POI [E]
            </div>
          </div>
        )}
      </div>

      {/* Top-Right HUD: Live 136x136 Radar Minimap, Day/Night, Camera & Quality */}
      <div className="absolute top-2.5 right-2.5 sm:top-3 sm:right-3 z-10 flex flex-col items-end gap-1.5 sm:gap-2">
        <canvas
          ref={radarCanvasRef}
          width={136}
          height={136}
          className="w-24 h-24 sm:w-32 sm:h-32 md:w-[136px] md:h-[136px] rounded-full shadow-lg shadow-black/60"
        />
        <div className="flex flex-wrap justify-end items-center gap-1 max-w-[230px] sm:max-w-[320px]">
          <button
            type="button"
            onClick={cycleTimeMode}
            title="Ciclo Día / Atardecer / Noche"
            className="text-[10px] sm:text-[11px] px-2 py-1 rounded-lg border bg-zinc-950/85 border-zinc-700 text-zinc-200 hover:border-amber-500/60 backdrop-blur-md whitespace-nowrap"
          >
            {TIME_MODE_LABELS[timeMode]}
          </button>
          <button
            type="button"
            onClick={toggleCameraMode}
            title="Cambiar cámara [C]: 3ª Persona / 1ª Persona"
            className={`text-[10px] sm:text-[11px] px-2 py-1 rounded-lg border backdrop-blur-md whitespace-nowrap ${
              cameraMode === '1p'
                ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                : 'bg-zinc-950/85 border-zinc-700 text-zinc-200 hover:border-amber-500/60'
            }`}
          >
            📷 {cameraMode === '1p' ? '1ªP [C]' : '3ªP [C]'}
          </button>
          <button
            type="button"
            onClick={cycleQualityTier}
            title="Cambiar calidad gráfica 3D (Alto / Medio / Bajo)"
            className="text-[10px] sm:text-[11px] px-2 py-1 rounded-lg border bg-zinc-950/85 border-zinc-700 text-zinc-300 hover:border-amber-500/60 backdrop-blur-md whitespace-nowrap"
          >
            🎨 {QUALITY_LABELS[qualityTier]}
          </button>
          <button
            type="button"
            onClick={() => setRainEnabled((v) => !v)}
            className={`text-[10px] sm:text-[11px] px-2 py-1 rounded-lg border backdrop-blur-md transition whitespace-nowrap ${
              rainEnabled
                ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                : 'bg-zinc-950/85 border-zinc-700 text-zinc-300 hover:border-zinc-500'
            }`}
          >
            {rainEnabled ? '🌧️ Lluvia' : '☀️ Despejado'}
          </button>
          {onSwitchClassic && (
            <button
              type="button"
              onClick={onSwitchClassic}
              className="text-[10px] sm:text-[11px] px-2 py-1 rounded-lg bg-zinc-950/85 border border-zinc-700 text-zinc-200 hover:border-amber-500/60 backdrop-blur-md whitespace-nowrap"
            >
              Vista Clásica
            </button>
          )}
        </div>
      </div>

      {/* Proximity [E] Prompt (Mission GPS Pillar OR POI) */}
      {(nearbyMission || nearbyPoi) && !activePoi && (
        <div className="absolute bottom-[172px] md:bottom-28 left-1/2 -translate-x-1/2 z-20">
          <button
            type="button"
            onClick={handleInteract}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-zinc-950/90 border border-amber-500/70 text-zinc-100 shadow-lg shadow-amber-500/10 hover:bg-zinc-900 transition whitespace-nowrap"
          >
            <span className="px-1.5 py-0.5 rounded bg-amber-500 text-zinc-950 font-black text-xs">
              E
            </span>
            <span className="text-xs font-semibold">
              {nearbyMission
                ? `Avanzar Misión · ${nearbyMission.template?.title || 'Objetivo GPS'}`
                : `Interactuar · ${nearbyPoi?.title}`}
            </span>
          </button>
        </div>
      )}

      {/* Local Emote Floating Banner */}
      {localEmoteBanner && (
        <div className="pointer-events-none absolute top-24 left-1/2 -translate-x-1/2 z-20 rounded-full border border-amber-400/60 bg-zinc-950/90 px-3 py-1 text-xs font-bold text-amber-200 shadow-lg">
          {localEmoteBanner}
        </div>
      )}

      {/* Rueda de Emotes [B] */}
      {emoteWheelOpen && (
        <div className="absolute inset-x-0 bottom-24 z-30 flex justify-center px-3">
          <div className="w-full max-w-sm rounded-2xl border border-amber-500/50 bg-zinc-950/95 p-3 shadow-2xl backdrop-blur-md space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-amber-300">
                🎭 Rueda de Emotes RP [B]
              </span>
              <button
                type="button"
                onClick={() => setEmoteWheelOpen(false)}
                className="text-zinc-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {EMOTE_OPTIONS.map((em) => (
                <button
                  key={em.id}
                  type="button"
                  onClick={() => triggerEmote(em.label)}
                  className="rounded-xl border border-zinc-800 bg-zinc-900 px-2 py-2 text-xs font-semibold text-zinc-100 hover:border-amber-400 hover:bg-amber-500/15 transition"
                >
                  {em.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Last Narrative Toast */}
      {lastNarrative && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 hidden md:block max-w-md">
          <div className="px-3 py-1.5 rounded-lg bg-zinc-950/85 border border-zinc-800 text-[11px] text-zinc-300 backdrop-blur-md truncate">
            {lastNarrative}
          </div>
        </div>
      )}

      {/* Universal Virtual Analog Thumbstick (Mobile, Tablets, iPad, Switch Touch) */}
      <div
        className={`absolute bottom-2.5 left-2.5 sm:bottom-3 sm:left-3 z-10 ${
          isTouchDevice ? 'flex' : 'flex md:hidden'
        } items-center`}
      >
        <div
          ref={stickBaseRef}
          role="application"
          aria-label="Joystick analógico virtual"
          style={{ touchAction: 'none' }}
          onPointerDown={(e) => {
            stickPointerIdRef.current = e.pointerId;
            e.currentTarget.setPointerCapture(e.pointerId);
            updateStickFromClient(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (stickPointerIdRef.current === e.pointerId) {
              updateStickFromClient(e.clientX, e.clientY);
            }
          }}
          onPointerUp={(e) => {
            if (stickPointerIdRef.current === e.pointerId) {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
              resetStick();
            }
          }}
          onPointerCancel={resetStick}
          className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-zinc-950/70 border border-zinc-700/80 backdrop-blur-md flex items-center justify-center shadow-lg"
        >
          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full border border-zinc-800/90 pointer-events-none" />
          <div
            className="absolute w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-amber-500/80 border-2 border-amber-200/80 shadow-md pointer-events-none transition-transform duration-75"
            style={{
              transform: `translate(${stickOffset.x}px, ${stickOffset.y}px)`,
            }}
          />
        </div>
      </div>

      {/* Speedometer, Drift Combo & Urban Radio HUD when in Vehicle */}
      {inVehicle && (
        <div className="absolute bottom-[114px] md:bottom-14 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5">
          {driftCombo.points > 0 && (
            <div className="pointer-events-none rounded-full border border-rose-500/60 bg-rose-950/85 px-3 py-0.5 sm:px-3.5 sm:py-1 text-[10px] sm:text-[11px] font-black tracking-wider text-rose-200 shadow-lg backdrop-blur-md whitespace-nowrap">
              🔥 DRIFT COMBO · {driftCombo.meters}m ·{' '}
              {driftCombo.points.toLocaleString('es-ES')} pts
            </div>
          )}
          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 rounded-2xl border border-zinc-700/80 bg-zinc-950/85 px-3 py-1.5 sm:px-4 sm:py-2 backdrop-blur-md shadow-xl">
            <div className="pointer-events-none flex items-baseline gap-1">
              <span className="text-xl sm:text-2xl font-black tabular-nums tracking-tight text-white">
                {speedKmh}
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                km/h
              </span>
            </div>
            <div className="pointer-events-none h-2 w-14 sm:w-20 overflow-hidden rounded-full bg-zinc-800">
              <div
                className={`h-full transition-all duration-75 ${
                  isDrifting ? 'bg-rose-500' : 'bg-amber-400'
                }`}
                style={{
                  width: `${Math.min(100, Math.round((speedKmh / 190) * 100))}%`,
                }}
              />
            </div>
            {isDrifting && (
              <span className="pointer-events-none animate-pulse rounded-md bg-rose-500/20 border border-rose-500/60 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-rose-300">
                DRIFT
              </span>
            )}
            <label className="flex items-center gap-1 text-[10px] text-zinc-300 border-l border-zinc-800 pl-2">
              <span>📻</span>
              <select
                aria-label="Radio Urbana"
                value={radioStation}
                onChange={(e) =>
                  urbanRadio.setStation(e.target.value as RadioStationId)
                }
                className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300"
              >
                {RADIO_STATIONS.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}

      <div className="absolute bottom-2.5 right-2.5 sm:bottom-3 sm:right-3 z-20 flex flex-wrap items-center justify-end gap-1.5 max-w-[260px] sm:max-w-[420px] md:max-w-none">
        {onTogglePassive && (
          <button
            type="button"
            onClick={onTogglePassive}
            title="Activar/Desactivar Modo Pasivo Anti-RDM"
            className={`px-2 py-1.5 sm:px-2.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold border backdrop-blur-md transition ${
              isPassive
                ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                : 'bg-zinc-900/85 border-zinc-700 text-zinc-300 hover:border-emerald-500/50'
            }`}
          >
            🛡️ {isPassive ? 'Pasivo ON' : 'Pasivo'}
          </button>
        )}
        <button
          type="button"
          onClick={() => setEmoteWheelOpen((v) => !v)}
          title="Rueda de Emotes RP [B]"
          className={`px-2 py-1.5 sm:px-2.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold border backdrop-blur-md ${
            emoteWheelOpen
              ? 'bg-amber-500/25 border-amber-400 text-amber-200'
              : 'bg-zinc-900/85 border-zinc-700 text-zinc-200 hover:border-amber-500/50'
          }`}
        >
          🎭 [B]
        </button>
        <div className="inline-flex items-center rounded-xl border border-zinc-700 bg-zinc-900/85 backdrop-blur-md overflow-hidden">
          <button
            type="button"
            style={{ touchAction: 'none' }}
            title={
              voiceState.error ||
              'Mantener [V] o pulsar para hablar por proximidad'
            }
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              handleVoicePtt(true);
            }}
            onPointerUp={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
              handleVoicePtt(false);
            }}
            onPointerCancel={() => handleVoicePtt(false)}
            className={`px-2 py-1.5 sm:px-2.5 sm:py-2 text-[11px] sm:text-xs font-bold transition ${
              voiceState.pttActive
                ? 'bg-emerald-500 text-zinc-950 animate-pulse'
                : voiceState.permission === 'denied'
                  ? 'text-zinc-500'
                  : 'text-sky-200 hover:bg-sky-500/20'
            }`}
          >
            🎙️ Voz [V]
          </button>
          <button
            type="button"
            onClick={handleToggleVoiceMute}
            title={voiceState.muted ? 'Activar audio voz' : 'Silenciar voz'}
            className="border-l border-zinc-700 px-1.5 py-1.5 sm:py-2 text-[11px] text-zinc-300 hover:text-white"
          >
            {voiceState.muted ? '🔇' : '🔊'}
          </button>
        </div>
        {!inVehicle && (
          <button
            type="button"
            onClick={handleMeleeAttack}
            className="px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold border bg-zinc-900/85 border-amber-500/50 text-amber-200 hover:bg-amber-500/20 backdrop-blur-md"
          >
            [X] 👊 Pelear
          </button>
        )}
        <button
          type="button"
          onClick={handleCombatPulse}
          className="px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold border bg-zinc-900/85 border-rose-500/50 text-rose-300 hover:bg-rose-500/20 backdrop-blur-md"
        >
          [Q] Disparar
        </button>
        <button
          type="button"
          onClick={handleToggleVehicle}
          className={`px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold border backdrop-blur-md ${
            inVehicle
              ? 'bg-sky-500/25 border-sky-400 text-sky-200'
              : 'bg-zinc-900/85 border-zinc-700 text-zinc-200 hover:border-amber-500/60'
          }`}
        >
          {inVehicle ? '[F] Bajar' : '[F] Vehículo'}
        </button>
        {inVehicle && (
          <>
            <button
              type="button"
              style={{ touchAction: 'none' }}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                touchBrakeRef.current = true;
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                touchBrakeRef.current = false;
              }}
              onPointerLeave={() => {
                touchBrakeRef.current = false;
              }}
              onPointerCancel={() => {
                touchBrakeRef.current = false;
              }}
              className={`${
                isTouchDevice ? 'inline-flex' : 'md:hidden inline-flex'
              } px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold border bg-zinc-900/85 border-zinc-700 text-zinc-200 active:bg-red-500/30`}
            >
              Freno
            </button>
            <button
              type="button"
              style={{ touchAction: 'none' }}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                touchThrottleRef.current = true;
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                touchThrottleRef.current = false;
              }}
              onPointerLeave={() => {
                touchThrottleRef.current = false;
              }}
              onPointerCancel={() => {
                touchThrottleRef.current = false;
              }}
              className={`${
                isTouchDevice ? 'inline-flex' : 'md:hidden inline-flex'
              } px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold border bg-emerald-500/20 border-emerald-500/60 text-emerald-200 active:bg-emerald-500/40`}
            >
              Acel
            </button>
            <button
              type="button"
              onClick={toggleDriftTouch}
              className={`${
                isTouchDevice ? 'inline-flex' : 'md:hidden inline-flex'
              } px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold border ${
                driftTouch
                  ? 'bg-rose-500/30 border-rose-400 text-rose-200'
                  : 'bg-zinc-900/80 border-zinc-700 text-zinc-300'
              }`}
            >
              Drift
            </button>
          </>
        )}
        <button
          type="button"
          onClick={toggleSprintTouch}
          className={`${
            isTouchDevice ? 'inline-flex' : 'md:hidden inline-flex'
          } px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold border ${
            sprintTouch
              ? 'bg-amber-500/25 border-amber-500 text-amber-300'
              : 'bg-zinc-900/80 border-zinc-700 text-zinc-300'
          }`}
        >
          {inVehicle ? 'Turbo' : 'Correr'}
        </button>
        {(nearbyPoi || nearbyMission) && (
          <button
            type="button"
            onClick={handleInteract}
            className={`${
              isTouchDevice ? 'inline-flex' : 'md:hidden inline-flex'
            } px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold bg-amber-500 text-zinc-950`}
          >
            [E] Usar
          </button>
        )}
      </div>

      {/* Desktop / Controller Hint */}
      {!isTouchDevice && (
        <div
          data-testid="desktop-shortcut-bar"
          className="hidden md:flex absolute bottom-3 left-3 z-10 items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-950/80 border border-zinc-800 text-[10.5px] text-zinc-400 backdrop-blur-md max-w-[calc(100%-520px)] overflow-hidden whitespace-nowrap"
        >
          <span>WASD: Mover</span>
          <span>·</span>
          <span>F: Auto</span>
          <span>·</span>
          <span>C: Cám</span>
          <span>·</span>
          <span>V: Voz</span>
          <span>·</span>
          <span>B: Emotes</span>
          <span>·</span>
          <span>Q/X: Combate</span>
          <span>·</span>
          <span>E: POI/GPS</span>
        </div>
      )}

      {/* Active POI 3D Interior Modal */}
      {activePoi && (
        <div className="absolute inset-0 z-30 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-zinc-700 bg-zinc-900 p-5 shadow-2xl space-y-4 max-h-[90%] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p
                  className="text-[10px] uppercase tracking-widest font-bold"
                  style={{ color: activePoi.color }}
                >
                  Interior 3D · {zoneName}
                </p>
                <h3 className="text-lg font-black text-zinc-100">
                  {activePoi.title}
                </h3>
                <p className="text-xs text-zinc-400">{activePoi.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setActivePoi(null)}
                className="text-xs px-2 py-1 rounded-lg bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
              >
                Cerrar [Esc]
              </button>
            </div>

            {activePoi.id === 'movidas' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-950/20 px-3 py-2 text-xs">
                  <span>
                    {app?.isVip ? (
                      <strong className="text-amber-300">
                        👑 Socio Club Nocturno VIP Activo (+bono sala)
                      </strong>
                    ) : (
                      <span className="text-zinc-300">
                        🥂 Acceso General · Hazte VIP en el Móvil para salas
                        privadas
                      </span>
                    )}
                  </span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setMovidasSubtab('actions')}
                      className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                        movidasSubtab === 'actions'
                          ? 'bg-amber-500 text-zinc-950'
                          : 'bg-zinc-800 text-zinc-300'
                      }`}
                    >
                      Movidas
                    </button>
                    <button
                      type="button"
                      onClick={() => setMovidasSubtab('vip')}
                      className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                        movidasSubtab === 'vip'
                          ? 'bg-pink-500 text-white'
                          : 'bg-zinc-800 text-zinc-300'
                      }`}
                    >
                      🎰 Club VIP
                    </button>
                  </div>
                </div>

                {movidasSubtab === 'actions' ? (
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {actions.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        disabled={busy || player.level < a.minLevel}
                        onClick={() => {
                          void onAction(a.id);
                        }}
                        className="w-full text-left rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 hover:border-amber-500/50 disabled:opacity-40"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold text-zinc-100">
                            {a.label}
                          </span>
                          <span className="text-[10px] uppercase text-zinc-400">
                            {LIFE_LABEL[a.lifestyle] || a.lifestyle} · Riesgo{' '}
                            {Math.round(a.risk * 100)}%
                          </span>
                        </div>
                        <p className="text-xs text-zinc-500 mt-1">
                          {a.description}
                        </p>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-3 rounded-xl border border-pink-500/30 bg-pink-950/15 p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-pink-300">
                        🎰 Mesa Express Clandestina
                      </span>
                      <span className="text-zinc-400">
                        Saldo:{' '}
                        {Math.floor(player.euros).toLocaleString('es-ES')}€
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {[25, 50, 200, 500].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setCasinoBet(amt)}
                          className={`flex-1 rounded-lg border py-1 text-xs font-bold ${
                            casinoBet === amt
                              ? 'border-pink-400 bg-pink-500/25 text-pink-200'
                              : 'border-zinc-700 bg-zinc-950 text-zinc-300'
                          }`}
                        >
                          {amt}€
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={casinoBusy}
                        onClick={() => void handleQuickCasino('ROULETTE_RED')}
                        className="rounded-lg bg-red-600/80 py-2 text-xs font-bold text-white hover:bg-red-500 disabled:opacity-50"
                      >
                        🔴 Ruleta Rojo
                      </button>
                      <button
                        type="button"
                        disabled={casinoBusy}
                        onClick={() => void handleQuickCasino('ROULETTE_BLACK')}
                        className="rounded-lg bg-zinc-800 border border-zinc-600 py-2 text-xs font-bold text-white hover:bg-zinc-700 disabled:opacity-50"
                      >
                        ⚫ Ruleta Negro
                      </button>
                    </div>
                    {casinoFeed && (
                      <div className="rounded-lg bg-zinc-950/90 border border-zinc-800 px-3 py-2 text-xs text-amber-200">
                        {casinoFeed}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {activePoi.id === 'casino' && (
              <div className="space-y-3">
                <div className="rounded-xl border border-pink-500/35 bg-pink-950/20 p-3 flex items-center justify-between text-xs">
                  <span className="font-bold text-pink-200">
                    {app?.isVip
                      ? '👑 Mesa VIP Desbloqueada (+Límite Alto)'
                      : '🍸 Lounge Nocturno & Ruleta +18'}
                  </span>
                  <span className="font-bold text-amber-300">
                    {Math.floor(player.euros).toLocaleString('es-ES')}€
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {[25, 50, 200, 500].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setCasinoBet(amt)}
                      className={`flex-1 rounded-lg border py-1.5 text-xs font-bold ${
                        casinoBet === amt
                          ? 'border-pink-400 bg-pink-500/25 text-pink-200'
                          : 'border-zinc-700 bg-zinc-950 text-zinc-300'
                      }`}
                    >
                      {amt}€
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={casinoBusy}
                    onClick={() => void handleQuickCasino('ROULETTE_RED')}
                    className="rounded-xl bg-red-600/85 py-2 text-xs font-bold text-white hover:bg-red-500 disabled:opacity-50"
                  >
                    🔴 Ruleta Rojo ({casinoBet}€)
                  </button>
                  <button
                    type="button"
                    disabled={casinoBusy}
                    onClick={() => void handleQuickCasino('ROULETTE_BLACK')}
                    className="rounded-xl bg-zinc-800 border border-zinc-600 py-2 text-xs font-bold text-white hover:bg-zinc-700 disabled:opacity-50"
                  >
                    ⚫ Ruleta Negro ({casinoBet}€)
                  </button>
                  <button
                    type="button"
                    disabled={casinoBusy}
                    onClick={() => void handleQuickCasino('DICE_HIGH')}
                    className="rounded-xl bg-amber-500/20 border border-amber-400/50 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/30 disabled:opacity-50"
                  >
                    🎲 Dados Alto (8-12)
                  </button>
                  <button
                    type="button"
                    disabled={casinoBusy}
                    onClick={() => void handleQuickCasino('DICE_LOW')}
                    className="rounded-xl bg-sky-500/20 border border-sky-400/50 py-2 text-xs font-bold text-sky-200 hover:bg-sky-500/30 disabled:opacity-50"
                  >
                    🎲 Dados Bajo (2-6)
                  </button>
                </div>
                {casinoFeed && (
                  <div className="rounded-xl bg-zinc-950 border border-amber-500/30 px-3 py-2 text-xs font-semibold text-amber-200">
                    {casinoFeed}
                  </div>
                )}
              </div>
            )}

            {activePoi.id === 'garaje' && (
              <div className="space-y-3">
                <p className="text-xs text-zinc-300">
                  Personaliza tu vehículo en vivo dentro de la escena 3D:
                  pintura, neón inferior y brillo de llantas.
                </p>

                <div>
                  <p className="text-[11px] font-bold text-zinc-400 mb-1.5">
                    🎨 Pintura de Carrocería
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {CAR_PAINT_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        onClick={() => setCustomCarPaint(sw.hex)}
                        title={sw.label}
                        className={`h-7 w-7 rounded-full border-2 transition ${
                          customCarPaint === sw.hex
                            ? 'border-white scale-110'
                            : 'border-zinc-700'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-[11px] font-bold text-zinc-400 mb-1.5">
                    ✨ Neón Underglow
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {NEON_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        onClick={() => setCustomUnderglow(sw.hex)}
                        className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                          customUnderglow === sw.hex
                            ? 'border-white bg-zinc-800 text-white'
                            : 'border-zinc-700 bg-zinc-950 text-zinc-300'
                        }`}
                      >
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-full mr-1 align-middle"
                          style={{ backgroundColor: sw.hex }}
                        />
                        {sw.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-[11px] font-bold text-zinc-400 mb-1.5">
                    🛞 Brillo de Llantas
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {RIM_GLOW_SWATCHES.map((sw) => (
                      <button
                        key={sw.label}
                        type="button"
                        onClick={() => {
                          setCustomRimHex(sw.hex);
                          setCustomRimEmissive(sw.emissive);
                        }}
                        className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                          customRimHex === sw.hex
                            ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                            : 'border-zinc-700 bg-zinc-950 text-zinc-300'
                        }`}
                      >
                        {sw.label}
                      </button>
                    ))}
                  </div>
                </div>

                {onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => {
                      setActivePoi(null);
                      onNavigateTab('vehiculos');
                    }}
                    className="w-full py-2.5 rounded-xl bg-sky-500 text-zinc-950 font-bold text-xs hover:bg-sky-400"
                  >
                    Abrir Catálogo de Vehículos y Reparación
                  </button>
                )}
              </div>
            )}

            {activePoi.id === 'piso_franco' && (
              <div className="space-y-3">
                <div className="rounded-xl border border-purple-500/35 bg-purple-950/20 p-3 space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-purple-200">
                      🛋️ Refugio Seguro · Estado
                    </span>
                    <span
                      className={`font-bold ${
                        player.heat >= 50 ? 'text-rose-400' : 'text-emerald-300'
                      }`}
                    >
                      Calor: {player.heat}/100
                    </span>
                  </div>
                  <p className="text-zinc-400">
                    {player.heat >= 50
                      ? 'Alerta activa: permanece en Zona Segura o pasa a perfil Legal para enfriar el radar.'
                      : 'Radar bajo control. Puedes descansar para recuperar salud y blindaje.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => hideoutRestFnRef.current?.()}
                  className="w-full py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 font-bold text-xs hover:bg-emerald-500/30"
                >
                  🛌 Descansar en Piso Franco (100% HP & Blindaje)
                </button>

                <div className="flex gap-2">
                  {(['LEGAL', 'GREY', 'STREET'] as const).map((l) => (
                    <button
                      key={l}
                      type="button"
                      disabled={busy || player.lifestyle === l}
                      onClick={() => {
                        void onSetLifestyle(l);
                      }}
                      className={`flex-1 py-2 rounded-lg text-xs font-semibold border ${
                        player.lifestyle === l
                          ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                          : 'border-zinc-700 text-zinc-300 hover:border-zinc-500'
                      }`}
                    >
                      {LIFE_LABEL[l]}
                    </button>
                  ))}
                </div>
                {onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => {
                      setActivePoi(null);
                      onNavigateTab('propiedades');
                    }}
                    className="w-full py-2.5 rounded-xl bg-purple-500 text-white font-bold text-xs hover:bg-purple-400"
                  >
                    Abrir Alijo y Propiedades
                  </button>
                )}
              </div>
            )}

            {activePoi.id === 'comisaria' && (
              <div className="space-y-3">
                <p className="text-xs text-zinc-300">
                  Calor policial actual:{' '}
                  <span className="font-bold text-red-400">
                    {player.heat}/100
                  </span>
                  . Mantener un perfil Legal o realizar trabajos limpios ayuda a
                  enfriar el radar.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy || player.lifestyle === 'LEGAL'}
                    onClick={() => {
                      void onSetLifestyle('LEGAL');
                    }}
                    className="flex-1 py-2 rounded-xl bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 text-xs font-semibold disabled:opacity-40"
                  >
                    Pasar a perfil Legal
                  </button>
                  {actions.find((a) => a.lifestyle === 'LEGAL') && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        const legalAct = actions.find(
                          (a) => a.lifestyle === 'LEGAL',
                        );
                        if (legalAct) void onAction(legalAct.id);
                      }}
                      className="flex-1 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold hover:border-amber-500/40"
                    >
                      Hacer encargo limpio
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
