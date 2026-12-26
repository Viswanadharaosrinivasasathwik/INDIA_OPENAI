import crypto from "node:crypto";
import type { ChatMessageDTO } from "@krikbuzz/shared";
import type {
  ChatRepository,
  CreateChatRecordInput,
} from "../../src/repositories/chatRepo.js";
import type { UserRepository } from "../../src/repositories/userRepo.js";

interface StoredChat extends ChatMessageDTO {
  flagged: boolean;
  moderationReason: string | null;
}

export class InMemoryChatRepository implements ChatRepository {
  readonly rows: StoredChat[] = [];

  constructor(private readonly userRepo: UserRepository) {}

  async create(input: CreateChatRecordInput): Promise<ChatMessageDTO> {
    const user = await this.userRepo.findById(input.userId);
    const stored: StoredChat = {
      id: crypto.randomUUID(),
      matchId: input.matchId,
      userId: input.userId,
      userName: user?.name ?? "Fan",
      text: input.text,
      createdAt: new Date().toISOString(),
      flagged: input.flagged,
      moderationReason: input.moderationReason ?? null,
    };
    this.rows.push(stored);
    return {
      id: stored.id,
      matchId: stored.matchId,
      userId: stored.userId,
      userName: stored.userName,
      text: stored.text,
      createdAt: stored.createdAt,
    };
  }

  async listRecent(matchId: string, limit = 50): Promise<ChatMessageDTO[]> {
    return this.rows
      .filter((r) => r.matchId === matchId && !r.flagged)
      .slice(-limit)
      .map(({ flagged: _f, moderationReason: _m, ...dto }) => dto);
  }
}
