import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';

const MAX_SAFE_PAGE = Math.floor(Number.MAX_SAFE_INTEGER / 100);

export class PaginationQueryDto {
  @ApiPropertyOptional({
    type: 'integer',
    minimum: 0,
    maximum: MAX_SAFE_PAGE,
    default: 0,
  })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_SAFE_PAGE)
  page = 0;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    maximum: 100,
    default: 25,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize = 25;
}
