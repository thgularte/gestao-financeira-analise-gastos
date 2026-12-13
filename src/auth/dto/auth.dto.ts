import { ApiProperty } from '@nestjs/swagger';
import {
  IsByteLength,
  IsEmail,
  IsString,
  Length,
  MinLength,
} from 'class-validator';

export class SignUpDto {
  @ApiProperty({ format: 'email', example: 'pessoa@example.test' })
  @IsEmail()
  @Length(3, 320)
  email!: string;

  @ApiProperty({
    minLength: 8,
    maxLength: 72,
    example: 'Example-Password-123',
    writeOnly: true,
  })
  @IsString()
  @MinLength(8)
  @IsByteLength(8, 72)
  password!: string;
}

export class SignInDto {
  @ApiProperty({ format: 'email', example: 'pessoa@example.test' })
  @IsEmail()
  @Length(3, 320)
  email!: string;

  @ApiProperty({
    minLength: 1,
    maxLength: 128,
    example: 'Example-Password-123',
    writeOnly: true,
  })
  @IsString()
  @Length(1, 128)
  password!: string;
}

export class RefreshDto {
  @ApiProperty({
    minLength: 40,
    maxLength: 100,
    example: 'example-refresh-token-placeholder-not-a-credential',
    writeOnly: true,
  })
  @IsString()
  @Length(40, 100)
  refreshToken!: string;
}

export class SignOutDto extends RefreshDto {}
