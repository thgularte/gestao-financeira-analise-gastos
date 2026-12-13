import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class CreateCardDto {
  @ApiProperty({ example: 'Cartão principal', maxLength: 120 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  name!: string;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Banco Exemplo',
  })
  @IsOptional()
  @IsString()
  institutionName?: string | null;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 31, example: 10 })
  @IsInt()
  @Min(1)
  @Max(31)
  closingDay!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 31, example: 20 })
  @IsInt()
  @Min(1)
  @Max(31)
  dueDay!: number;
  @ApiPropertyOptional({
    example: 500000,
    description: 'Limite do cartão em centavos.',
    type: 'integer',
    format: 'int64',
    nullable: true,
    minimum: 1,
    maximum: Number.MAX_SAFE_INTEGER,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  creditLimitCents?: number | null;
}

export class UpdateCardMetadataDto {
  @ApiProperty({ example: 'Cartão principal', maxLength: 120 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  name!: string;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Banco Exemplo',
  })
  @IsOptional()
  @IsString()
  institutionName?: string | null;
}
