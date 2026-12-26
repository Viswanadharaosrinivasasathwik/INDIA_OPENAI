import type { PrismaClient } from "@prisma/client";
import type { ChatMessageDTO } from "@krikbuzz/shared";

export interface CreateChatRecordInput {
  matchId: string;
  userId: string;
  text: string;
  flagged: boolean;
  moderationReason?: string | null;
}

export interface ChatRepository {
  create(input: CreateChatRecordInput): Promise<ChatMessageDTO>;
  listRecent(matchId: string, limit?: number): Promise<ChatMessageDTO[]>;
}

export class PrismaChatRepository implements ChatRepository {
  constructor(private readonly db: PrismaClient) {}

  async create(input: CreateChatRecordInput): Promise<ChatMessageDTO> {
    const created = await this.db.chatMessage.create({
      data: {
        matchId: input.matchId,
        userId: input.userId,
        text: input.text,
        flagged: input.flagged,
        moderationReason: input.moderationReason ?? null,
      },
      include: {
        user: {
          select: { name: true },
        },
      },
    });

    return {
      id: created.id,
      matchId: created.matchId,
      userId: created.userId,
      userName: created.user.name,
      text: created.text,
      createdAt: created.createdAt.toISOString(),
    };
  }

  async listRecent(matchId: string, limit = 50): Promise<ChatMessageDTO[]> {
    const rows = await this.db.chatMessage.findMany({
      where: { matchId, flagged: false },
      include: {
        user: {
          select: { name: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    return rows
      .reverse()
      .map((row) => ({
        id: row.id,
        matchId: row.matchId,
        userId: row.userId,
        userName: row.user.name,
        text: row.text,
        createdAt: row.createdAt.toISOString(),
      }));
  }
}
