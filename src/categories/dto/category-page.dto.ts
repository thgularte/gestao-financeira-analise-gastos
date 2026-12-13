import { ApiProperty } from '@nestjs/swagger';
import { CategoryResponseDto } from '../../common/openapi/phase1-response.dto';

export class CategoryPageDto {
  @ApiProperty({ type: 'integer', minimum: 0, example: 0 })
  page!: number;

  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100, example: 25 })
  pageSize!: number;

  @ApiProperty({ type: 'integer', minimum: 0, example: 42 })
  total!: number;

  @ApiProperty({ type: CategoryResponseDto, isArray: true })
  entries!: CategoryResponseDto[];
}
