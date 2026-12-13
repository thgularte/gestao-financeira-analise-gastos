import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length } from 'class-validator';

export class CreateCategoryDto {
  @ApiProperty({ example: 'Alimentação', maxLength: 120 })
  @IsString()
  @Length(1, 120)
  name!: string;

  @ApiPropertyOptional({
    type: String,
    example: 'Mercado e refeições',
    maxLength: 500,
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @Length(1, 500)
  description?: string | null;
}
