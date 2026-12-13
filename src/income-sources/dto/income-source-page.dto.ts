import { ApiProperty } from '@nestjs/swagger';
import { IncomeSourceResponseDto } from '../../common/openapi/phase1-response.dto';

export class IncomeSourcePageDto {
  @ApiProperty({ type: 'integer', minimum: 0, example: 0 })
  page!: number;

  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100, example: 25 })
  pageSize!: number;

  @ApiProperty({ type: 'integer', minimum: 0, example: 42 })
  total!: number;

  @ApiProperty({ type: IncomeSourceResponseDto, isArray: true })
  entries!: IncomeSourceResponseDto[];
}
