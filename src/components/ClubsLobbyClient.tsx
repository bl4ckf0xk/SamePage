"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  Gamepad2,
  KeyRound,
  Loader2,
  LogIn,
  Plus,
  RefreshCw,
  Sparkles,
  Tv,
  Users,
  X,
} from "lucide-react";
import {
  MEDIA_TYPES,
  UNIT_LABELS,
  type ClubListItem,
  type MediaType,
  type UnitLabel,
} from "@/lib/validation";
import { fetchWithWakeup } from "@/lib/fetch-with-wakeup";

const COVER_ACCENTS = [
  { hex: "#D97706", label: "Amber" },
  { hex: "#059669", label: "Emerald" },
  { hex: "#2563EB", label: "Cobalt" },
  { hex: "#B91C1C", label: "Crimson" },
  { hex: "#7C3AED", label: "Plum" },
  { hex: "#0F766E", label: "Teal" },
] as const;

const AVATAR_COLORS = [
  "#D97706",
  "#2563EB",
  "#059669",
  "#B91C1C",
  "#7C3AED",
  "#0F766E",
] as const;

function getMediaMeta(mediaType: MediaType) {
  switch (mediaType) {
    case "SHOW":
      return { label: "Show", icon: Tv };
    case "ANIME":
      return { label: "Anime", icon: Sparkles };
    case "GAME":
      return { label: "Game", icon: Gamepad2 };
    case "BOOK":
    default:
      return { label: "Book", icon: BookOpen };
  }
}

function suggestUnitLabel(mediaType: MediaType): UnitLabel {
  switch (mediaType) {
    case "SHOW":
    case "ANIME":
      return "Episode";
    case "GAME":
      return "Act";
    case "BOOK":
    default:
      return "Chapter";
  }
}

export function ClubsLobbyClient() {
  const router = useRouter();
  const [clubs, setClubs] = useState<ClubListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [wakingMessage, setWakingMessage] = useState<string | null>(null);
  const [unauthorized, setUnauthorized] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [defaultDisplayName, setDefaultDisplayName] = useState("");

  // Join by invite code state
  const [joinCode, setJoinCode] = useState("");
  const [joinDisplayName, setJoinDisplayName] = useState("");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  // Create Club Modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [title, setTitle] = useState("");
  const [authorOrCreator, setAuthorOrCreator] = useState("");
  const [mediaType, setMediaType] = useState<MediaType>("BOOK");
  const [unitLabel, setUnitLabel] = useState<UnitLabel>("Chapter");
  const [totalUnits, setTotalUnits] = useState(20);
  const [initialProgress, setInitialProgress] = useState(1);
  const [coverAccent, setCoverAccent] = useState<string>("#D97706");
  const [displayName, setDisplayName] = useState("");
  const [avatarColor, setAvatarColor] = useState<string>("#2563EB");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const fetchClubsData = useCallback(
    async (onWakingUp?: (attempt: number, max: number) => void) => {
      const [clubsRes, meRes] = await Promise.all([
        fetchWithWakeup("/api/clubs", { cache: "no-store", onWakingUp }),
        fetchWithWakeup("/api/auth/me", { cache: "no-store", onWakingUp }),
      ]);

    let suggested = "";
    if (meRes.ok) {
      const meData = (await meRes.json().catch(() => ({}))) as {
        user?: { name?: string | null; email?: string | null } | null;
      };
      suggested =
        meData.user?.name?.trim() || meData.user?.email?.split("@")[0] || "";
    }

    if (clubsRes.status === 401) {
      return {
        unauthorized: true,
        suggested,
        clubs: [] as ClubListItem[],
        error: null,
      };
    }

    const data = (await clubsRes.json().catch(() => ({}))) as {
      clubs?: ClubListItem[];
      error?: string;
    };

    if (!clubsRes.ok) {
      throw new Error(data.error || "Unable to load your clubs.");
    }

    return {
      unauthorized: false,
      suggested,
      clubs: data.clubs ?? [],
      error: null,
    };
  }, []);

  const loadClubs = useCallback(async () => {
    setLoading(true);
    setError(null);
    setUnauthorized(false);
    try {
      const result = await fetchClubsData((attempt, max) =>
        setWakingMessage(
          `Waking up your reading room… retrying automatically (${attempt}/${max})`
        )
      );
      setWakingMessage(null);
      if (result.suggested) {
        setDefaultDisplayName(result.suggested);
        setDisplayName((prev) => prev || result.suggested);
        setJoinDisplayName((prev) => prev || result.suggested);
      }
      setUnauthorized(result.unauthorized);
      setClubs(result.clubs);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load your clubs."
      );
    } finally {
      setLoading(false);
    }
  }, [fetchClubsData]);

  useEffect(() => {
    let active = true;
    fetchClubsData()
      .then((result) => {
        if (!active) return;
        if (result.suggested) {
          setDefaultDisplayName(result.suggested);
          setDisplayName((prev) => prev || result.suggested);
          setJoinDisplayName((prev) => prev || result.suggested);
        }
        setUnauthorized(result.unauthorized);
        setClubs(result.clubs);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Unable to load your clubs."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchClubsData]);

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleJoinClub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (joining) return;
    setJoinError(null);

    const normalizedCode = joinCode.trim().toUpperCase();
    const trimmedName = (joinDisplayName || defaultDisplayName).trim();

    if (!/^[A-Z0-9]{4,8}$/.test(normalizedCode)) {
      setJoinError("Enter a valid 4–8 character invite code.");
      return;
    }
    if (!trimmedName) {
      setJoinError("Enter a display name for this club.");
      return;
    }

    setJoining(true);
    try {
      const res = await fetchWithWakeup("/api/clubs/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          inviteCode: normalizedCode,
          displayName: trimmedName,
          avatarColor,
        }),
        onWakingUp: (attempt, max) =>
          setWakingMessage(
            `Waking up the Free Tier PostgreSQL 17 database from idle… retrying (${attempt}/${max})`
          ),
      });
      setWakingMessage(null);
      const data = (await res.json().catch(() => ({}))) as {
        inviteCode?: string;
        error?: string;
      };
      if (!res.ok) {
        setJoinError(data.error || "Unable to join club.");
        return;
      }

      router.push(`/club/${data.inviteCode || normalizedCode}`);
    } catch (err) {
      setJoinError(
        err instanceof Error ? err.message : "Network error while joining."
      );
    } finally {
      setJoining(false);
    }
  };

  const handleCreateClub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreateError(null);

    const trimmedTitle = title.trim();
    const trimmedName = (displayName || defaultDisplayName).trim();

    if (!trimmedTitle) {
      setCreateError("Please enter a title for your club.");
      return;
    }
    if (!trimmedName) {
      setCreateError("Please enter your display name.");
      return;
    }
    if (totalUnits < 1 || totalUnits > 500) {
      setCreateError("Total units must be between 1 and 500.");
      return;
    }
    if (initialProgress < 0 || initialProgress > totalUnits) {
      setCreateError(`Starting progress cannot exceed ${totalUnits}.`);
      return;
    }

    setCreating(true);
    try {
      const res = await fetchWithWakeup("/api/clubs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: trimmedTitle,
          authorOrCreator: authorOrCreator.trim(),
          mediaType,
          unitLabel,
          totalUnits: Number(totalUnits),
          initialProgress: Number(initialProgress),
          coverAccent,
          displayName: trimmedName,
          avatarColor,
        }),
        onWakingUp: (attempt, max) =>
          setWakingMessage(
            `Waking up the Free Tier PostgreSQL 17 database from idle… retrying (${attempt}/${max})`
          ),
      });
      setWakingMessage(null);
      const data = (await res.json().catch(() => ({}))) as {
        club?: { inviteCode: string };
        error?: string;
      };

      if (!res.ok || !data.club?.inviteCode) {
        setCreateError(data.error || "Failed to create club.");
        return;
      }

      setShowCreateModal(false);
      router.push(`/club/${data.club.inviteCode}`);
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : "Network error while creating club."
      );
    } finally {
      setCreating(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <div className="mb-6 h-16 animate-pulse rounded-2xl bg-[#FFFDF9] border border-[#E7E0D6]" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-44 animate-pulse rounded-2xl border border-[#E7E0D6] bg-[#FFFDF9]"
            />
          ))}
        </div>
      </main>
    );
  }

  if (unauthorized) {
    return (
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-[#E7E0D6] bg-[#FFFDF9] p-6 text-center shadow-xs sm:p-8">
          <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[#FEF3C7] text-[#92400E]">
            <Users className="h-6 w-6" />
          </span>
          <h1 className="font-serif text-2xl font-semibold text-[#1C1917] sm:text-3xl">
            Private Spoiler-Free Clubs
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#57534E]">
            Create a free SamePage account to start clubs for books, shows,
            anime, or games—and invite friends with a 6-character code. Every
            note is guarded by PostgreSQL 17 Row-Level Security.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
            <Link
              href="/login?next=/clubs"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1C1917] px-5 py-2.5 text-sm font-semibold text-[#FAF7F2] shadow-xs transition-colors hover:bg-[#D97706]"
            >
              <LogIn className="h-4 w-4" />
              <span>Sign In / Create Account</span>
            </Link>
            <Link
              href="/"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#E7E0D6] bg-[#FAF7F2] px-5 py-2.5 text-sm font-semibold text-[#1C1917] transition-colors hover:border-[#D97706]"
            >
              <span>Try Live Sandbox</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
      {/* Header */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight text-[#1C1917]">
            My Clubs
          </h1>
          <p className="mt-1 text-sm text-[#57534E]">
            Your private spoiler-free reading, watch, and playthrough rooms.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setCreateError(null);
            setShowCreateModal(true);
          }}
          data-testid="open-create-club-btn"
          className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-[#1C1917] px-4 text-sm font-semibold text-[#FAF7F2] transition-colors hover:bg-[#C2670A] sm:min-h-[40px]"
        >
          <Plus className="h-4 w-4" />
          <span>Start a New Club</span>
        </button>
      </div>

      {/* Free-Tier Cold-Start Wakeup Banner */}
      {wakingMessage && !error && (
        <div className="mb-5 flex items-center gap-2.5 rounded-xl border border-[#D97706]/35 bg-[#FEF3C7] px-4 py-3 text-sm text-[#92400E]">
          <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-[#D97706]" />
          <span>{wakingMessage}</span>
        </div>
      )}

      {/* Error banner */}
      {error && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#B91C1C]/30 bg-[#FEE2E2] px-4 py-3 text-sm text-[#991B1B]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadClubs()}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#991B1B] px-3 py-1 text-xs font-semibold text-white hover:bg-[#7F1D1D]"
          >
            <RefreshCw className="h-3 w-3" />
            Retry
          </button>
        </div>
      )}

      {/* Join by Invite Code Bar */}
      <section className="mb-6 rounded-[14px] border border-[#E8E1D7] bg-[#FFFDF9] p-4 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
        <form
          onSubmit={(e) => void handleJoinClub(e)}
          className="flex flex-col gap-3 md:flex-row md:items-end"
        >
          <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="join-code-input"
                className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#1C1917]"
              >
                <KeyRound className="h-3.5 w-3.5 text-[#C2670A]" />
                <span>Join with Invite Code</span>
              </label>
              <input
                id="join-code-input"
                type="text"
                maxLength={8}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="e.g. K9P4M2"
                className="min-h-[44px] w-full rounded-[10px] border border-[#E8E1D7] bg-[#FAF7F2]/70 px-3.5 font-mono text-sm font-semibold uppercase tracking-wider text-[#1C1917] placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-[#8A8178] focus:border-[#C2670A] focus:bg-[#FFFDF9] focus:outline-none sm:min-h-[40px]"
              />
            </div>

            <div>
              <label
                htmlFor="join-name-input"
                className="mb-1 block text-xs font-semibold text-[#1C1917]"
              >
                Your Display Name
              </label>
              <input
                id="join-name-input"
                type="text"
                maxLength={60}
                value={joinDisplayName}
                onChange={(e) => setJoinDisplayName(e.target.value)}
                placeholder="How friends see you"
                className="min-h-[44px] w-full rounded-[10px] border border-[#E8E1D7] bg-[#FAF7F2]/70 px-3.5 text-sm text-[#1C1917] placeholder:text-[#8A8178] focus:border-[#C2670A] focus:bg-[#FFFDF9] focus:outline-none sm:min-h-[40px]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={joining}
            data-testid="join-club-submit-btn"
            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-[#C2670A]/35 bg-[#FEF3C7] px-5 text-sm font-semibold text-[#92400E] transition-colors hover:border-[#C2670A] disabled:opacity-60 sm:min-h-[40px]"
          >
            {joining ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowRight className="h-4 w-4" />
            )}
            <span>{joining ? "Joining…" : "Join Club"}</span>
          </button>
        </form>

        {joinError && (
          <p className="mt-2.5 rounded-lg bg-[#FEE2E2] px-3 py-1.5 text-xs font-medium text-[#991B1B]">
            {joinError}
          </p>
        )}
      </section>

      {/* Club Cards Grid / Empty State */}
      {clubs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D6CCC0] bg-[#FFFDF9]/80 px-6 py-12 text-center">
          <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[#FAF7F2] text-[#D97706] ring-1 ring-[#E7E0D6]">
            <BookOpen className="h-6 w-6" />
          </span>
          <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
            No clubs yet — start your first chapter
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[#57534E]">
            Create a club for the book, show, anime, or game you&apos;re into,
            or paste a friend&apos;s 6-character invite code above.
          </p>
          <button
            type="button"
            onClick={() => {
              setCreateError(null);
              setShowCreateModal(true);
            }}
            className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#1C1917] px-5 py-2.5 text-sm font-semibold text-[#FAF7F2] transition-colors hover:bg-[#D97706]"
          >
            <Plus className="h-4 w-4" />
            <span>Start a New Club</span>
          </button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {clubs.map((club) => {
            const media = getMediaMeta(club.mediaType);
            const MediaIcon = media.icon;
            const pct =
              club.totalUnits > 0
                ? Math.min(
                    100,
                    Math.round((club.myProgress / club.totalUnits) * 100)
                  )
                : 0;
            const shortUnit =
              club.unitLabel === "Chapter"
                ? "Ch."
                : club.unitLabel === "Episode"
                  ? "Ep."
                  : club.unitLabel;

            return (
              <article
                key={club.id}
                className="group flex flex-col overflow-hidden rounded-[14px] border border-[#E8E1D7] bg-[#FFFDF9] shadow-[0_1px_2px_rgba(28,25,23,0.03)] transition-all hover:border-[#D6CCC0] hover:shadow-[0_6px_20px_-6px_rgba(28,25,23,0.08)]"
              >
                <div
                  className="h-1.5 w-full"
                  style={{ backgroundColor: club.coverAccent }}
                />
                <div className="flex flex-1 flex-col p-4">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[#8A8178]">
                      <MediaIcon className="h-3 w-3" />
                      {media.label}
                    </span>

                    <button
                      type="button"
                      onClick={() => void handleCopyCode(club.inviteCode)}
                      title="Copy invite code"
                      className="inline-flex min-h-[28px] cursor-pointer items-center gap-1 rounded-md border border-[#E8E1D7] bg-[#FAF7F2] px-2 font-mono text-[11px] font-semibold text-[#1C1917] transition-colors hover:border-[#C2670A]/40 hover:bg-[#FEF3C7] hover:text-[#92400E]"
                    >
                      <span>{club.inviteCode}</span>
                      {copiedCode === club.inviteCode ? (
                        <Check className="h-3 w-3 text-[#059669]" />
                      ) : (
                        <Copy className="h-3 w-3 text-[#8A8178]" />
                      )}
                    </button>
                  </div>

                  <h2 className="font-serif text-xl font-semibold leading-snug text-[#1C1917]">
                    {club.title}
                  </h2>
                  {club.authorOrCreator && (
                    <p className="mt-0.5 text-xs text-[#57534E]">
                      by {club.authorOrCreator}
                    </p>
                  )}

                  {/* Progress meter */}
                  <div className="mt-4 border-t border-[#E8E1D7] pt-3">
                    <div className="mb-1.5 flex items-center justify-between font-mono text-[11px]">
                      <span className="text-[#8A8178]">
                        {club.myDisplayName || "You"}
                      </span>
                      <span className="font-semibold text-[#1C1917]">
                        {shortUnit} {club.myProgress} / {club.totalUnits} ({pct}
                        %)
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E8E1D7]">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: club.coverAccent,
                        }}
                      />
                    </div>
                  </div>

                  <Link
                    href={`/club/${club.inviteCode}`}
                    className="mt-4 inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-[10px] bg-[#1C1917] px-4 text-xs font-semibold text-[#FAF7F2] transition-colors group-hover:bg-[#C2670A] sm:min-h-[36px]"
                  >
                    <span>Open Club Room</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create Club Modal */}
      {showCreateModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-club-heading"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/60 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E7E0D6] bg-[#FFFDF9] p-5 shadow-xl sm:p-6">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2
                  id="create-club-heading"
                  className="font-serif text-2xl font-semibold text-[#1C1917]"
                >
                  Start a New Club
                </h2>
                <p className="text-xs text-[#57534E]">
                  Invite friends with a 6-character code. Everyone stays locked
                  to their own progress.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="Close modal"
                className="cursor-pointer rounded-lg p-1.5 text-[#57534E] hover:bg-[#FAF7F2] hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleCreateClub(e)}
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="club-title"
                  className="mb-1 block text-xs font-semibold text-[#1C1917]"
                >
                  Title *
                </label>
                <input
                  id="club-title"
                  type="text"
                  required
                  maxLength={140}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Midnight Clockwork"
                  className="w-full rounded-xl border border-[#E7E0D6] bg-[#FAF7F2]/60 px-3.5 py-2 text-sm text-[#1C1917] focus:border-[#D97706] focus:bg-[#FFFDF9] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="club-author"
                  className="mb-1 block text-xs font-semibold text-[#1C1917]"
                >
                  Author / Creator
                </label>
                <input
                  id="club-author"
                  type="text"
                  maxLength={140}
                  value={authorOrCreator}
                  onChange={(e) => setAuthorOrCreator(e.target.value)}
                  placeholder="e.g. Clara Vance"
                  className="w-full rounded-xl border border-[#E7E0D6] bg-[#FAF7F2]/60 px-3.5 py-2 text-sm text-[#1C1917] focus:border-[#D97706] focus:bg-[#FFFDF9] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="club-media"
                    className="mb-1 block text-xs font-semibold text-[#1C1917]"
                  >
                    Media Type
                  </label>
                  <select
                    id="club-media"
                    value={mediaType}
                    onChange={(e) => {
                      const next = e.target.value as MediaType;
                      setMediaType(next);
                      setUnitLabel(suggestUnitLabel(next));
                    }}
                    className="w-full rounded-xl border border-[#E7E0D6] bg-[#FAF7F2]/60 px-3 py-2 text-sm text-[#1C1917] focus:border-[#D97706] focus:outline-none"
                  >
                    {MEDIA_TYPES.map((mt) => (
                      <option key={mt} value={mt}>
                        {mt.charAt(0) + mt.slice(1).toLowerCase()}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="club-unit"
                    className="mb-1 block text-xs font-semibold text-[#1C1917]"
                  >
                    Unit Label
                  </label>
                  <select
                    id="club-unit"
                    value={unitLabel}
                    onChange={(e) => setUnitLabel(e.target.value as UnitLabel)}
                    className="w-full rounded-xl border border-[#E7E0D6] bg-[#FAF7F2]/60 px-3 py-2 text-sm text-[#1C1917] focus:border-[#D97706] focus:outline-none"
                  >
                    {UNIT_LABELS.map((ul) => (
                      <option key={ul} value={ul}>
                        {ul}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="club-total"
                    className="mb-1 block text-xs font-semibold text-[#1C1917]"
                  >
                    Total {unitLabel}s (1–500)
                  </label>
                  <input
                    id="club-total"
                    type="number"
                    min={1}
                    max={500}
                    required
                    value={totalUnits}
                    onChange={(e) => {
                      const val = Math.max(1, Number(e.target.value) || 1);
                      setTotalUnits(val);
                      setInitialProgress((prev) => Math.min(prev, val));
                    }}
                    className="w-full rounded-xl border border-[#E7E0D6] bg-[#FAF7F2]/60 px-3 py-2 font-mono text-sm text-[#1C1917] focus:border-[#D97706] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="club-start"
                    className="mb-1 block text-xs font-semibold text-[#1C1917]"
                  >
                    Starting {unitLabel}
                  </label>
                  <input
                    id="club-start"
                    type="number"
                    min={1}
                    max={totalUnits}
                    required
                    value={initialProgress}
                    onChange={(e) =>
                      setInitialProgress(
                        Math.max(1, Math.min(totalUnits, Number(e.target.value) || 1))
                      )
                    }
                    className="w-full rounded-xl border border-[#E7E0D6] bg-[#FAF7F2]/60 px-3 py-2 font-mono text-sm text-[#1C1917] focus:border-[#D97706] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-semibold text-[#1C1917]">
                  Cover Accent
                </span>
                <div className="flex flex-wrap gap-2">
                  {COVER_ACCENTS.map((swatch) => (
                    <button
                      key={swatch.hex}
                      type="button"
                      title={swatch.label}
                      onClick={() => setCoverAccent(swatch.hex)}
                      className={`h-8 w-8 cursor-pointer rounded-full border-2 transition-transform hover:scale-105 ${
                        coverAccent === swatch.hex
                          ? "border-[#1C1917] ring-2 ring-[#FEF3C7]"
                          : "border-transparent"
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    />
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="club-display-name"
                    className="mb-1 block text-xs font-semibold text-[#1C1917]"
                  >
                    Your Display Name *
                  </label>
                  <input
                    id="club-display-name"
                    type="text"
                    required
                    maxLength={60}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Elena"
                    className="w-full rounded-xl border border-[#E7E0D6] bg-[#FAF7F2]/60 px-3.5 py-2 text-sm text-[#1C1917] focus:border-[#D97706] focus:outline-none"
                  />
                </div>

                <div>
                  <span className="mb-1.5 block text-xs font-semibold text-[#1C1917]">
                    Avatar Color
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {AVATAR_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setAvatarColor(hex)}
                        className={`h-7 w-7 cursor-pointer rounded-full border-2 transition-transform hover:scale-105 ${
                          avatarColor === hex
                            ? "border-[#1C1917]"
                            : "border-transparent"
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {createError && (
                <p className="rounded-lg bg-[#FEE2E2] px-3 py-2 text-xs font-medium text-[#991B1B]">
                  {createError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-[#E7E0D6] pt-4">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="cursor-pointer rounded-xl border border-[#E7E0D6] bg-[#FAF7F2] px-4 py-2 text-xs font-semibold text-[#1C1917] hover:bg-[#E7E0D6]/50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  data-testid="create-club-submit-btn"
                  className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#1C1917] px-5 py-2 text-xs font-semibold text-[#FAF7F2] transition-colors hover:bg-[#D97706] disabled:opacity-60"
                >
                  {creating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  <span>{creating ? "Creating…" : "Create Club"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
