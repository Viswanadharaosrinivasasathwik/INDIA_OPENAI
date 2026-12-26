export interface ModerationResult {
  allowed: boolean;
  reason: string | null;
  source: "ai" | "wordlist";
}

export type AiModeratorFn = (text: string) => Promise<{ allowed: boolean; reason?: string | null }>;

const BLOCKED_TERMS: readonly string[] = [
  "abuse",
  "idiot",
  "moron",
  "stupid",
  "dumbass",
  "bastard",
  "bitch",
  "fuck",
  "fucking",
  "shit",
  "asshole",
  "dickhead",
  "loser",
  "scam",
  "kill yourself",
  "kys",
  "die",
  "slur",
  "hate you",
  "racist",
  "terrorist",
  "madarchod",
  "bhenchod",
  "chutiya",
];

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replaceAll("0", "o")
    .replaceAll("1", "i")
    .replaceAll("3", "e")
    .replaceAll("4", "a")
    .replaceAll("5", "s")
    .replaceAll("@", "a")
    .replaceAll("$", "s")
    .replace(/[^a-z\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function checkWordListModeration(text: string): ModerationResult {
  const normalized = normalizeText(text);
  const padded = ` ${normalized} `;

  for (const term of BLOCKED_TERMS) {
    if (padded.includes(` ${term} `)) {
      return {
        allowed: false,
        reason: "Message contains abusive or prohibited language",
        source: "wordlist",
      };
    }
  }

  return {
    allowed: true,
    reason: null,
    source: "wordlist",
  };
}

export class ModerationService {
  private aiModerator?: AiModeratorFn;

  constructor(aiModerator?: AiModeratorFn) {
    this.aiModerator = aiModerator;
  }

  setAiModerator(fn: AiModeratorFn | undefined): void {
    this.aiModerator = fn;
  }

  async moderate(text: string): Promise<ModerationResult> {
    if (this.aiModerator) {
      try {
        const aiResult = await this.aiModerator(text);
        if (!aiResult.allowed) {
          return {
            allowed: false,
            reason: aiResult.reason ?? "Message flagged as abusive by AI moderation",
            source: "ai",
          };
        }
        // Double-check with word-list as a safety net even if AI allows.
        const fallback = checkWordListModeration(text);
        if (!fallback.allowed) {
          return fallback;
        }
        return {
          allowed: true,
          reason: null,
          source: "ai",
        };
      } catch {
        // AI failure or rate limit -> graceful word-list fallback.
        return checkWordListModeration(text);
      }
    }

    return checkWordListModeration(text);
  }
}
