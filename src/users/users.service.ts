import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { PrismaService } from '../prisma/prisma.service';
import * as bcrypt from 'bcrypt';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  private readonly publicSelect = {
    id: true,
    name: true,
    email: true,
    createdAt: true,
    updatedAt: true,
  } as const;

  async create(dto: CreateUserDto) {
    const hashPassword = await bcrypt.hash(dto.password, 10);
    return this.prisma.user.create({
      data: {
        name: dto.name,
        email: dto.email,
        password: hashPassword,
      },
      select: this.publicSelect,
    });
  }

  async getProfile(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: this.publicSelect,
    });
    if (!user) throw new NotFoundException('Usuário não encontrado');
    return user;
  }

  findForAuthentication(email: string) {
    return this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, password: true },
    });
  }

  async update(id: string, updateUserDto: UpdateUserDto) {
    const userExists = await this.prisma.user.findUnique({
      where: { id },
    });

    if (!userExists) {
      throw new NotFoundException('Usuário não encontrado');
    }

    const dataToUpdate: UpdateUserDto = { ...updateUserDto };

    if (updateUserDto.password) {
      const isSamePassword = await bcrypt.compare(
        updateUserDto.password,
        userExists.password,
      );

      if (isSamePassword) {
        throw new BadRequestException(
          'A nova senha não pode ser igual à atual',
        );
      }

      const newHashPassword = await bcrypt.hash(updateUserDto.password, 10);
      dataToUpdate.password = newHashPassword;
    }

    return this.prisma.user.update({
      where: { id },
      data: dataToUpdate,
      select: this.publicSelect,
    });
  }

  async delete(id: string) {
    await this.getProfile(id);
    return this.prisma.user.delete({
      where: { id },
      select: this.publicSelect,
    });
  }
}
