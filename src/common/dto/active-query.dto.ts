import { IsIn, IsOptional } from 'class-validator';

export class ActiveQueryDto {
  @IsOptional()
  @IsIn(['true', 'false'])
  active?: string;
}
