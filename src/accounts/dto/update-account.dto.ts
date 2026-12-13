import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length } from 'class-validator';

export class UpdateAccountDto {
  @ApiPropertyOptional({ example: 'Conta salário', maxLength: 120 })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  name?: string;

  @ApiPropertyOptional({
    type: String,
    example: 'Banco Exemplo',
    maxLength: 120,
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  institutionName?: string | null;
}
