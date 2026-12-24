import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class MakeStoryChoiceDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  chapterId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  choiceId!: string;
}
