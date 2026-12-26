import { describe, expect, it } from "vitest";
import { verifyPassword } from "../src/lib/auth.js";
import { readAdminSeedEnv, seedAdminUser } from "../src/lib/seedAdmin.js";
import { InMemoryUserRepository } from "./helpers/inMemoryUserRepo.js";

describe("Admin seeding from environment variables", () => {
  it("throws when ADMIN_EMAIL or ADMIN_PASSWORD is missing", () => {
    expect(() => readAdminSeedEnv({})).toThrow(/ADMIN_EMAIL and ADMIN_PASSWORD/);
    expect(() => readAdminSeedEnv({ ADMIN_EMAIL: "a@b.com" })).toThrow(
      /ADMIN_EMAIL and ADMIN_PASSWORD/
    );
  });

  it("throws when ADMIN_PASSWORD is too short", () => {
    expect(() =>
      readAdminSeedEnv({ ADMIN_EMAIL: "admin@krikbuzz.local", ADMIN_PASSWORD: "short" })
    ).toThrow(/at least 8 characters/);
  });

  it("seeds and updates the admin user idempotently with hashed password", async () => {
    const repo = new InMemoryUserRepository();
    const input = readAdminSeedEnv({
      ADMIN_EMAIL: "Admin@Krikbuzz.Local",
      ADMIN_PASSWORD: "super-secret-password",
      ADMIN_NAME: "Lead Admin",
    });

    const first = await seedAdminUser(repo, input);
    expect(first.email).toBe("admin@krikbuzz.local");
    expect(first.role).toBe("admin");
    expect(first.name).toBe("Lead Admin");
    expect(await verifyPassword("super-secret-password", first.passwordHash)).toBe(true);

    const second = await seedAdminUser(repo, {
      ...input,
      password: "rotated-secret-password",
    });
    expect(second.id).toBe(first.id);
    expect(second.role).toBe("admin");
    expect(await verifyPassword("rotated-secret-password", second.passwordHash)).toBe(true);
  });
});
