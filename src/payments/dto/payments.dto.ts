import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class CreatePayPalOrderDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  productId!: string;

  @IsOptional()
  @IsIn(['/', '/play'])
  returnPath?: '/' | '/play';

  @IsOptional()
  @IsIn(['landing', 'ingame', 'battlepass'])
  source?: 'landing' | 'ingame' | 'battlepass';
}

export class CapturePayPalOrderDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  orderId!: string;
}
