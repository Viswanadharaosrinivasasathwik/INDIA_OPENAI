import { z } from "zod";
import type { AiProvider } from "./aiProvider.js";
import { parseJsonObject } from "./aiProvider.js";
import type { AiModeratorFn } from "./moderation.js";

const moderationResponseSchema = z.object({
  allowed: z.boolean(),
  reason: z.string().max(160).nullable().optional(),
});

export function createAiModerator(aiProvider: AiProvider): AiModeratorFn | undefined {
  if (!aiProvider.isConfigured) {
    return undefined;
  }

  return async (text: string) => {
    const raw = await aiProvider.generateText({
      systemPrompt:
        "You are a sports chat moderator for a live cricket match centre. " +
        "Block hate speech, slurs, harassment, threats, explicit abuse, or spam scams. " +
        "Allow passionate sports banter like 'what a terrible shot' or 'bowl him out'. " +
        'Respond ONLY with JSON: {"allowed": boolean, "reason": string|null}.',
      userPrompt: JSON.stringify({ message: text }),
      maxTokens: 80,
      temperature: 0,
      jsonMode: true,
      timeoutMs: 4000,
    });

    const parsed = moderationResponseSchema.parse(parseJsonObject(raw));
    return {
      allowed: parsed.allowed,
      reason: parsed.reason ?? null,
    };
  };
}
