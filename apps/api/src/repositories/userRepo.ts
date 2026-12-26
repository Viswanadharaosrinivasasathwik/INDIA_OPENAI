import type { PrismaClient } from "@prisma/client";
import type { PublicUser, UserRole } from "@krikbuzz/shared";

export interface StoredUser {
  id: string;
  email: string;
  passwordHash: string;
  name: string;
  role: UserRole;
  createdAt: Date;
}

export interface CreateUserInput {
  email: string;
  passwordHash: string;
  name: string;
  role: UserRole;
}

export interface UserRepository {
  findByEmail(email: string): Promise<StoredUser | null>;
  findById(id: string): Promise<StoredUser | null>;
  create(input: CreateUserInput): Promise<StoredUser>;
  upsertAdmin(input: Omit<CreateUserInput, "role">): Promise<StoredUser>;
}

export function toPublicUser(user: StoredUser): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    createdAt: user.createdAt.toISOString(),
  };
}

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly db: PrismaClient) {}

  findByEmail(email: string): Promise<StoredUser | null> {
    return this.db.user.findUnique({ where: { email } });
  }

  findById(id: string): Promise<StoredUser | null> {
    return this.db.user.findUnique({ where: { id } });
  }

  create(input: CreateUserInput): Promise<StoredUser> {
    return this.db.user.create({
      data: {
        email: input.email,
        passwordHash: input.passwordHash,
        name: input.name,
        role: input.role,
      },
    });
  }

  upsertAdmin(input: Omit<CreateUserInput, "role">): Promise<StoredUser> {
    return this.db.user.upsert({
      where: { email: input.email },
      update: {
        name: input.name,
        passwordHash: input.passwordHash,
        role: "admin",
      },
      create: {
        email: input.email,
        name: input.name,
        passwordHash: input.passwordHash,
        role: "admin",
      },
    });
  }
}
