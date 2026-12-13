import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';

export class CreateIncomeSourceDto {
  @ApiProperty({ example: 'Salário', maxLength: 120 })
  @IsString()
  @Length(1, 120)
  name!: string;
}
