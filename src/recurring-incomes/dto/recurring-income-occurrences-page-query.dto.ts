import { ApiProperty } from '@nestjs/swagger';
import { Matches } from 'class-validator';
import { IsCivilDate } from '../../common/dates/civil-date';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

export class RecurringIncomeOccurrencesPageQueryDto extends PaginationQueryDto {
  @ApiProperty({ format: 'date', example: '2026-12-01' })
  @IsCivilDate()
  @Matches(/^\d{4}-\d{2}-01$/)
  month!: string;
}
