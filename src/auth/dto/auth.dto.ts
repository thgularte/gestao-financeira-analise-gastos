import {
  IsByteLength,
  IsEmail,
  IsString,
  Length,
  MinLength,
} from 'class-validator';

export class SignUpDto {
  @IsEmail()
  @Length(3, 320)
  email!: string;

  @IsString()
  @MinLength(8)
  @IsByteLength(8, 72)
  password!: string;
}

export class SignInDto {
  @IsEmail()
  @Length(3, 320)
  email!: string;

  @IsString()
  @Length(1, 128)
  password!: string;
}

export class RefreshDto {
  @IsString()
  @Length(40, 100)
  refreshToken!: string;
}

export class SignOutDto extends RefreshDto {}
