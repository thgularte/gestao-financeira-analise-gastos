import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { IsCivilDate } from '../../common/dates/civil-date';

export class CreateReserveDto {
  @ApiProperty() @IsString() name!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  description?: string | null;
  @ApiPropertyOptional({ type: 'integer', format: 'int64', nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  targetAmountCents?: number | null;
}

export class UpdateReserveDto extends CreateReserveDto {}

export class ReserveMovementDto {
  @ApiProperty({ type: 'integer', format: 'int64' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  amountCents!: number;
  @ApiProperty({ format: 'date' }) @IsCivilDate() movementDate!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  notes?: string | null;
}

export class CorrectReserveMovementDto extends ReserveMovementDto {
  @ApiPropertyOptional() @IsOptional() @IsString() reason?: string;
}

export class ReserveActionDto {
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  reason?: string | null;
}

export class ActiveReserveQueryDto {
  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsString()
  active?: string;
}
