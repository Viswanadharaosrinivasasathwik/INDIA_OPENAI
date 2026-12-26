import crypto from "node:crypto";
import type { CreateUserInput, StoredUser, UserRepository } from "../../src/repositories/userRepo.js";

export class InMemoryUserRepository implements UserRepository {
  private readonly usersById = new Map<string, StoredUser>();
  private readonly usersByEmail = new Map<string, StoredUser>();

  async findByEmail(email: string): Promise<StoredUser | null> {
    return this.usersByEmail.get(email.toLowerCase()) ?? null;
  }

  async findById(id: string): Promise<StoredUser | null> {
    return this.usersById.get(id) ?? null;
  }

  async create(input: CreateUserInput): Promise<StoredUser> {
    const normalizedEmail = input.email.toLowerCase();
    if (this.usersByEmail.has(normalizedEmail)) {
      const err = new Error("Unique constraint failed") as Error & { code: string };
      err.code = "P2002";
      throw err;
    }
    const user: StoredUser = {
      id: crypto.randomUUID(),
      email: normalizedEmail,
      passwordHash: input.passwordHash,
      name: input.name,
      role: input.role,
      createdAt: new Date(),
    };
    this.usersById.set(user.id, user);
    this.usersByEmail.set(user.email, user);
    return user;
  }

  async upsertAdmin(input: Omit<CreateUserInput, "role">): Promise<StoredUser> {
    const normalizedEmail = input.email.toLowerCase();
    const existing = this.usersByEmail.get(normalizedEmail);
    if (existing) {
      const updated: StoredUser = {
        ...existing,
        name: input.name,
        passwordHash: input.passwordHash,
        role: "admin",
      };
      this.usersById.set(updated.id, updated);
      this.usersByEmail.set(updated.email, updated);
      return updated;
    }
    return this.create({
      email: normalizedEmail,
      passwordHash: input.passwordHash,
      name: input.name,
      role: "admin",
    });
  }
}
