import "dotenv/config";
import crypto from "node:crypto";
import { prisma } from "../src/lib/prisma.js";
import { readAdminSeedEnv, seedAdminUser } from "../src/lib/seedAdmin.js";
import { PrismaUserRepository } from "../src/repositories/userRepo.js";

async function main(): Promise<void> {
  const adminInput = readAdminSeedEnv();
  const userRepo = new PrismaUserRepository(prisma);

  const admin = await seedAdminUser(userRepo, adminInput);
  console.log(`Seeded admin user: ${admin.email} (role: ${admin.role})`);

  const demoMatch = await prisma.match.upsert({
    where: { id: "demo" },
    update: {},
    create: {
      id: "demo",
      title: "India vs Australia — Live Demo",
      teamA: "IND",
      teamB: "AUS",
      venue: "Wankhede Stadium, Mumbai",
      status: "live",
      oversLimit: 20,
      currentInnings: 1,
      currentCycleId: crypto.randomUUID(),
      lastSeq: 0,
      isSimPaused: false,
    },
  });
  console.log(`Seeded match: ${demoMatch.id} (${demoMatch.title})`);

  const scheduledMatch = await prisma.match.upsert({
    where: { id: "scheduled-demo" },
    update: {},
    create: {
      id: "scheduled-demo",
      title: "England vs South Africa — Scheduled",
      teamA: "ENG",
      teamB: "RSA",
      venue: "The Oval, London",
      status: "upcoming",
      oversLimit: 20,
      currentInnings: 1,
      currentCycleId: crypto.randomUUID(),
      lastSeq: 0,
      isSimPaused: true,
      scheduledAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  });
  console.log(`Seeded scheduled match: ${scheduledMatch.id}`);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
