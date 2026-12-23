import { z } from "zod";

export const MEDIA_TYPES = ["BOOK", "SHOW", "ANIME", "GAME"] as const;
export const UNIT_LABELS = ["Chapter", "Episode", "Part", "Act"] as const;
export const REACTION_KINDS = ["REACTION", "THEORY", "QUOTE"] as const;
export const THEORY_VERDICTS = ["PENDING", "NAILED_IT", "AGED_POORLY"] as const;
export const SANDBOX_ACTORS = ["maya", "leo"] as const;
export const CHECKPOINT_PASS_MODES = [
  "AUTHORED",
  "VERIFIED",
  "BROKEN_SEAL",
] as const;
export const BOOK_SOURCES = [
  "COMPANION",
  "S3_UPLOAD",
  "POSTGRES_ONLY",
  "SAMPLE",
] as const;

export type MediaType = (typeof MEDIA_TYPES)[number];
export type UnitLabel = (typeof UNIT_LABELS)[number];
export type ReactionKind = (typeof REACTION_KINDS)[number];
export type TheoryVerdict = (typeof THEORY_VERDICTS)[number];
export type SandboxActor = (typeof SANDBOX_ACTORS)[number];
export type CheckpointPassMode = (typeof CHECKPOINT_PASS_MODES)[number];
export type BookSource = (typeof BOOK_SOURCES)[number];

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export const SignInSchema = z.object({
  email: z.string().trim().pipe(z.email("Please enter a valid email address.")),
  password: z
    .string()
    .min(1, "Password is required.")
    .max(200, "Password is too long."),
});

export const CreateClubSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Title is required.")
      .max(140, "Title must be 140 characters or fewer."),
    authorOrCreator: z
      .string()
      .trim()
      .max(140, "Author or creator must be 140 characters or fewer.")
      .optional()
      .default(""),
    mediaType: z.enum(MEDIA_TYPES),
    unitLabel: z.enum(UNIT_LABELS).optional().default("Chapter"),
    totalUnits: z
      .number()
      .int("Total units must be a whole number.")
      .min(1, "Total units must be at least 1.")
      .max(500, "Total units cannot exceed 500."),
    coverAccent: z
      .string()
      .trim()
      .regex(HEX_COLOR_RE, "Cover accent must be a 6-digit hex color.")
      .optional()
      .default("#D97706"),
    displayName: z
      .string()
      .trim()
      .min(1, "Display name is required.")
      .max(60, "Display name must be 60 characters or fewer."),
    avatarColor: z
      .string()
      .trim()
      .regex(HEX_COLOR_RE, "Avatar color must be a 6-digit hex color.")
      .optional()
      .default("#2563EB"),
    initialProgress: z
      .number()
      .int("Initial progress must be a whole number.")
      .min(0, "Initial progress cannot be negative.")
      .max(500, "Initial progress cannot exceed 500.")
      .optional()
      .default(1),
  })
  .refine((data) => data.initialProgress <= data.totalUnits, {
    message: "Initial progress cannot exceed total units.",
    path: ["initialProgress"],
  });

export const JoinClubSchema = z.object({
  inviteCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      /^[A-Z0-9]{4,8}$/,
      "Invite code must be 4 to 8 letters or numbers."
    ),
  displayName: z
    .string()
    .trim()
    .min(1, "Display name is required.")
    .max(60, "Display name must be 60 characters or fewer."),
  avatarColor: z
    .string()
    .trim()
    .regex(HEX_COLOR_RE, "Avatar color must be a 6-digit hex color.")
    .optional()
    .default("#2563EB"),
});

export const UpdateProgressSchema = z.object({
  currentProgress: z
    .number()
    .int("Progress must be a whole number.")
    .min(0, "Progress cannot be negative.")
    .max(500, "Progress cannot exceed 500."),
});

export const CreateReactionSchema = z.object({
  progressUnit: z
    .number()
    .int("Chapter/episode must be a whole number.")
    .min(1, "Chapter/episode must be at least 1.")
    .max(500, "Chapter/episode cannot exceed 500."),
  kind: z.enum(REACTION_KINDS),
  body: z
    .string()
    .trim()
    .min(1, "Write a note before posting.")
    .max(600, "Notes must be 600 characters or fewer."),
  highlightQuote: z
    .string()
    .trim()
    .max(280, "Highlighted quote must be 280 characters or fewer.")
    .nullable()
    .optional(),
});

export const UpdateVerdictSchema = z.object({
  reactionId: z.uuid("Invalid reaction ID."),
  verdict: z.enum(THEORY_VERDICTS),
  resolvedAtUnit: z
    .number()
    .int("Resolved unit must be a whole number.")
    .min(1, "Resolved unit must be at least 1.")
    .max(500, "Resolved unit cannot exceed 500.")
    .nullable()
    .optional(),
});

export const UpsertCheckpointSchema = z.object({
  progressUnit: z
    .number()
    .int("Chapter/episode must be a whole number.")
    .min(1, "Chapter/episode must be at least 1.")
    .max(500, "Chapter/episode cannot exceed 500."),
  question: z
    .string()
    .trim()
    .min(4, "Checkpoint question must be at least 4 characters.")
    .max(240, "Checkpoint question must be 240 characters or fewer."),
  answers: z
    .array(
      z
        .string()
        .trim()
        .min(1, "Answer cannot be empty.")
        .max(80, "Each accepted answer must be 80 characters or fewer.")
    )
    .min(1, "Provide at least one accepted short answer.")
    .max(8, "Provide at most 8 accepted answer aliases."),
  hint: z
    .string()
    .trim()
    .max(140, "Hint must be 140 characters or fewer.")
    .nullable()
    .optional(),
});

export const ResolveCheckpointSchema = z
  .object({
    checkpointUnit: z
      .number()
      .int("Checkpoint unit must be a whole number.")
      .min(1, "Checkpoint unit must be at least 1.")
      .max(500, "Checkpoint unit cannot exceed 500."),
    targetProgress: z
      .number()
      .int("Target progress must be a whole number.")
      .min(1, "Target progress must be at least 1.")
      .max(500, "Target progress cannot exceed 500."),
    answer: z
      .string()
      .trim()
      .max(120, "Answer must be 120 characters or fewer.")
      .optional()
      .default(""),
    breakSeal: z.boolean().optional().default(false),
  })
  .refine((data) => data.targetProgress >= data.checkpointUnit, {
    message: "Target progress must be at or after the checkpoint unit.",
    path: ["targetProgress"],
  });

export const DeleteCheckpointSchema = z.object({
  progressUnit: z
    .number()
    .int("Checkpoint unit must be a whole number.")
    .min(1, "Checkpoint unit must be at least 1.")
    .max(500, "Checkpoint unit cannot exceed 500."),
});

export interface ClubSummary {
  id: string;
  inviteCode: string;
  title: string;
  authorOrCreator: string;
  mediaType: MediaType;
  unitLabel: UnitLabel;
  totalUnits: number;
  coverAccent: string;
  isSandbox: boolean;
  bookFilename?: string | null;
  bookSource?: BookSource;
  createdAt: string;
}

export interface ClubChapter {
  id: string;
  clubId: string;
  progressUnit: number;
  chapterTitle: string;
  pageLabel: string;
  proseBody: string;
  updatedBy: string;
  updatedAt: string;
}

export interface ClubListItem extends ClubSummary {
  myDisplayName: string;
  myAvatarColor: string;
  myProgress: number;
}

export interface ClubMember {
  id: string;
  userId: string;
  displayName: string;
  avatarColor: string;
  currentProgress: number;
  updatedAt: string;
}

export interface ReactionItem {
  id: string;
  clubId: string;
  authorId: string;
  authorName: string;
  progressUnit: number;
  kind: ReactionKind;
  body: string;
  highlightQuote?: string | null;
  verdict: TheoryVerdict;
  resolvedAtUnit: number | null;
  createdAt: string;
}

export interface LockedVault {
  progressUnit: number;
  lockedCount: number;
}

export interface ChapterCheckpoint {
  id: string;
  clubId: string;
  progressUnit: number;
  createdBy: string;
  createdByName: string;
  question: string;
  hint: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CheckpointPass {
  userId: string;
  progressUnit: number;
  passMode: CheckpointPassMode;
  createdAt: string;
}

export interface RlsProof {
  engine: string;
  postgresRole: "authenticated";
  policyEnforced: string;
  actingDisplayName: string;
  actingProgressGate: number;
  unlockedRowsReturnedByPostgres: number;
  lockedRowsWithheldByPostgres: number;
  futureSpoilerBytesOnWire: number;
  sealedCheckpointsActive: number;
  checkpointAnswerBytesOnWire: number;
  verifiedAt: string;
}

export interface ClubFeedResponse {
  club: ClubSummary;
  membership: ClubMember;
  members: ClubMember[];
  unlockedReactions: ReactionItem[];
  lockedVaults: LockedVault[];
  checkpoints: ChapterCheckpoint[];
  checkpointPasses: CheckpointPass[];
  chapters?: ClubChapter[];
  s3Configured?: boolean;
  rlsProof: RlsProof;
}

export function formatZodError(error: z.ZodError): string {
  const first = error.issues[0];
  if (!first) return "Invalid request payload.";
  return first.message;
}
