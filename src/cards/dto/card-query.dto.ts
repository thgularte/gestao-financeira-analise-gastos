import { ApiProperty } from '@nestjs/swagger';
import { IsBooleanString, IsOptional } from 'class-validator';
import { IsCivilDate } from '../../common/dates/civil-date';
import { Matches } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

export class CardsQueryDto {
  @ApiProperty({ required: false, enum: ['true', 'false'] })
  @IsOptional()
  @IsBooleanString()
  active?: string;
}
export class StatementQueryDto {
  @ApiProperty({ format: 'date', example: '2026-11-21' })
  @IsCivilDate()
  today!: string;
}
export class StatementPageQueryDto extends PaginationQueryDto {
  @ApiProperty({ format: 'date', example: '2026-11-21' })
  @IsCivilDate()
  today!: string;
}
export class InstallmentQueryDto {
  @ApiProperty({ format: 'date', example: '2026-12-01' })
  @IsCivilDate()
  @Matches(/^\d{4}-\d{2}-01$/)
  statementMonth!: string;
}
