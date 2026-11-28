import { ApiProperty } from '@nestjs/swagger';
import { Matches } from 'class-validator';
import { IsCivilDate } from '../../common/dates/civil-date';

export class DashboardMonthQueryDto {
  @ApiProperty({ format: 'date', example: '2026-11-01' })
  @IsCivilDate()
  @Matches(/^\d{4}-\d{2}-01$/)
  month!: string;
}
