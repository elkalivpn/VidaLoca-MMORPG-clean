import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export enum PokerAction {
  FOLD = 'FOLD',
  CHECK = 'CHECK',
  CALL = 'CALL',
  RAISE = 'RAISE',
  ALL_IN = 'ALL_IN',
}

export class CreatePokerTournamentDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  name?: string;

  @IsInt()
  @Min(50)
  @Max(10000)
  buyInVidaCoins: number;

  @IsInt()
  @Min(2)
  @Max(6)
  maxPlayers: number;

  @IsOptional()
  @IsInt()
  @Min(500)
  @Max(10000)
  startingStack?: number;
}

export class PokerActionDto {
  @IsEnum(PokerAction)
  action: PokerAction;

  @IsOptional()
  @IsInt()
  @Min(1)
  raiseAmount?: number;
}
