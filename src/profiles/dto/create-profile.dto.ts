import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';

export class CreateProfileDto {
  @ApiProperty({ example: 'Pessoa Exemplo', maxLength: 120 })
  @IsString()
  @Length(1, 120)
  name!: string;
}
