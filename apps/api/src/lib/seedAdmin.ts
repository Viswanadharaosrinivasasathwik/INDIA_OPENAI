import { hashPassword } from "../lib/auth.js";
import type { StoredUser, UserRepository } from "../repositories/userRepo.js";

export interface AdminSeedInput {
  email: string;
  password: string;
  name: string;
}

export function readAdminSeedEnv(source: NodeJS.ProcessEnv = process.env): AdminSeedInput {
  const email = source.ADMIN_EMAIL?.trim().toLowerCase();
  const password = source.ADMIN_PASSWORD;
  const name = source.ADMIN_NAME?.trim() || "Match Admin";

  if (!email || !password) {
    throw new Error(
      "ADMIN_EMAIL and ADMIN_PASSWORD must be set in the environment to seed the admin account."
    );
  }
  if (password.length < 8) {
    throw new Error("ADMIN_PASSWORD must be at least 8 characters long.");
  }

  return { email, password, name };
}

export async function seedAdminUser(
  userRepo: UserRepository,
  input: AdminSeedInput
): Promise<StoredUser> {
  const passwordHash = await hashPassword(input.password);
  return userRepo.upsertAdmin({
    email: input.email,
    passwordHash,
    name: input.name,
  });
}
