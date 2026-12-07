import {
  IsString,
  IsNotEmpty,
  IsOptional,
  MaxLength,
  IsNumber,
  IsIn,
  IsBoolean,
  IsObject,
} from 'class-validator';

export type PlayerAnim = 'idle' | 'walk' | 'run' | 'drive';

export class ChatMessageDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  message: string;

  @IsOptional()
  @IsString()
  locationId?: string;
}

export class JoinZoneDto {
  @IsString()
  @IsNotEmpty()
  locationId: string;
}

export class PlayerMoveDto {
  @IsNumber()
  x: number;

  @IsNumber()
  y: number;

  @IsNumber()
  z: number;

  @IsNumber()
  rotY: number;

  @IsOptional()
  @IsIn(['idle', 'walk', 'run', 'drive'])
  anim?: PlayerAnim;

  @IsOptional()
  @IsString()
  vehicleId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  vehicleClass?: string;

  @IsOptional()
  @IsBoolean()
  isDrifting?: boolean;
}

export class CombatFireDto {
  @IsNumber()
  x: number;

  @IsNumber()
  y: number;

  @IsNumber()
  z: number;

  @IsNumber()
  dirX: number;

  @IsNumber()
  dirZ: number;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  weaponType?: string;
}

export class CombatPvpHitDto {
  @IsString()
  @IsNotEmpty()
  targetPlayerId: string;

  @IsIn(['SHOT', 'MELEE'])
  attackType: 'SHOT' | 'MELEE';

  @IsOptional()
  @IsString()
  @MaxLength(32)
  weaponType?: string;
}

export class PassiveModeDto {
  @IsBoolean()
  isPassive: boolean;
}

export class RegisterE2eeKeyDto {
  @IsObject()
  publicKeyJwk: Record<string, unknown>;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  fingerprint: string;
}

export class EncryptedDmDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  toPlayerId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  iv: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(4096)
  ciphertext: string;

  @IsObject()
  senderPublicKeyJwk: Record<string, unknown>;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  senderFingerprint: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  algorithm: string;
}

export class VoiceSignalDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  toPlayerId: string;

  @IsIn(['offer', 'answer', 'ice'])
  signalType: 'offer' | 'answer' | 'ice';

  @IsObject()
  payload: Record<string, unknown>;
}

export const ALLOWED_EMOTES = [
  'wave',
  'surrender',
  'dance',
  'flex',
  'police_halt',
  'deal',
] as const;

export type AllowedEmote = (typeof ALLOWED_EMOTES)[number];

export class PlayerEmoteDto {
  @IsIn(ALLOWED_EMOTES)
  emote: AllowedEmote;
}
