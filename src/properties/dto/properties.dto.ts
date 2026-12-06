import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsObject,
  IsIn,
} from 'class-validator';

export class BuyPropertyDto {
  @IsString()
  @IsNotEmpty()
  templateId: string;

  @IsOptional()
  @IsIn(['EUR', 'VIDACOIN'])
  currency?: 'EUR' | 'VIDACOIN';
}

export class CustomizePropertyDto {
  @IsObject()
  @IsOptional()
  customized?: Record<string, any>;
}
