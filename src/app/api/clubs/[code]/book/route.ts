import { NextRequest, NextResponse } from "next/server";
import {
  fetchClubFeed,
  invalidateClubCache,
  isDatabaseUnavailableError,
  resolveClubActorContext,
} from "@/lib/club-service";
import {
  parseEpubBuffer,
  parsePlainTextBook,
  type ParsedBookChapter,
} from "@/lib/book-parser";
import { archiveUploadedBookInS3 } from "@/lib/book-storage";
import { THE_GLASS_LIGHTHOUSE_MANUSCRIPT } from "@/lib/sandbox-manuscripts";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // Safe under Amplify Gen 3's 6 MB compute body cap

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const resolved = await resolveClubActorContext(request, code);
    if (!resolved.ok) {
      return NextResponse.json(
        { error: resolved.error },
        { status: resolved.status }
      );
    }

    const { client, user, club, membership } = resolved;
    const contentType = request.headers.get("content-type") || "";

    let parsedChapters: ParsedBookChapter[] = [];
    let bookFilename: string | null = null;
    let bookS3Key: string | null = null;
    let bookSource: "S3_UPLOAD" | "POSTGRES_ONLY" | "SAMPLE" = "POSTGRES_ONLY";
    let storedInS3 = false;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json(
          { error: "Select a DRM-free .epub, .txt, or .md book file." },
          { status: 400 }
        );
      }

      if (file.size === 0) {
        return NextResponse.json(
          { error: "Uploaded file is empty." },
          { status: 400 }
        );
      }

      if (file.size > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          {
            error:
              "File exceeds the 5 MB direct upload limit. Trim embedded images or upload a lighter EPUB/TXT.",
          },
          { status: 413 }
        );
      }

      const lowerName = file.name.toLowerCase();
      const ext: "epub" | "txt" | "md" | null = lowerName.endsWith(".epub")
        ? "epub"
        : lowerName.endsWith(".md")
          ? "md"
          : lowerName.endsWith(".txt")
            ? "txt"
            : null;

      if (!ext) {
        return NextResponse.json(
          {
            error:
              "Unsupported format. Upload a DRM-free .epub, .txt, or .md book.",
          },
          { status: 400 }
        );
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      bookFilename = file.name.slice(0, 140);

      // 1. Parse chapters cleanly
      const parsed =
        ext === "epub"
          ? await parseEpubBuffer(buffer)
          : parsePlainTextBook(buffer.toString("utf8"));

      parsedChapters = parsed.chapters;

      // 2. Archive original book file in Amazon S3 (if BUCKET_NAME is connected via Amplify Gen 3 s3 integration)
      const archive = await archiveUploadedBookInS3({
        clubId: club.id,
        extension: ext,
        contentType:
          file.type ||
          (ext === "epub" ? "application/epub+zip" : "text/plain; charset=utf-8"),
        buffer,
      });

      storedInS3 = archive.storedInS3;
      bookS3Key = archive.s3Key;
      bookSource = archive.storedInS3 ? "S3_UPLOAD" : "POSTGRES_ONLY";
    } else {
      const body = (await request.json().catch(() => ({}))) as {
        action?: string;
        progressUnit?: number;
        chapterTitle?: string;
        proseBody?: string;
      };

      if (body.action === "load_sample") {
        parsedChapters = THE_GLASS_LIGHTHOUSE_MANUSCRIPT.map((ch) => ({
          progressUnit: ch.progressUnit,
          chapterTitle: ch.chapterTitle,
          pageLabel: ch.pageLabel,
          proseBody: ch.paragraphs.join("\n\n"),
        }));
        bookFilename = "the-glass-lighthouse.epub";
        bookSource = "SAMPLE";
      } else if (body.action === "save_chapter") {
        const unit = Number(body.progressUnit);
        const title = String(body.chapterTitle ?? "").trim().slice(0, 200);
        const prose = String(body.proseBody ?? "").trim().slice(0, 18000);
        if (!Number.isInteger(unit) || unit < 1 || unit > club.total_units) {
          return NextResponse.json(
            { error: "Invalid chapter number." },
            { status: 400 }
          );
        }
        if (prose.length < 20) {
          return NextResponse.json(
            { error: "Enter at least 20 characters for the chapter passage." },
            { status: 400 }
          );
        }
        parsedChapters = [
          {
            progressUnit: unit,
            chapterTitle: title || `${club.unit_label} ${unit}`,
            pageLabel: `Page ${Math.max(1, (unit - 1) * 16 + 1)}`,
            proseBody: prose,
          },
        ];
      } else {
        return NextResponse.json(
          { error: "Unsupported book upload action." },
          { status: 400 }
        );
      }
    }

    // 3. Upsert parsed chapters into public.club_chapters under PostgreSQL 17 RLS
    const rows = parsedChapters.map((ch) => ({
      club_id: club.id,
      progress_unit: ch.progressUnit,
      chapter_title: ch.chapterTitle,
      page_label: ch.pageLabel,
      prose_body: ch.proseBody,
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    }));

    const { error: upsertError } = await client
      .from("club_chapters")
      .upsert(rows, { onConflict: "club_id,progress_unit" });

    if (upsertError) {
      if (isDatabaseUnavailableError(upsertError)) {
        return NextResponse.json(
          {
            error:
              "Database is waking up from idle. Please retry in a few seconds.",
            code: "DB_UNAVAILABLE",
          },
          { status: 503 }
        );
      }
      const msg = upsertError.message || "Failed to save book chapters.";
      const isMissingTable =
        upsertError.code === "42P01" ||
        upsertError.code === "PGRST205" ||
        msg.includes("club_chapters");
      return NextResponse.json(
        {
          error: isMissingTable
            ? "Database migration for club_chapters is not applied yet. Apply the latest migration first."
            : msg,
        },
        { status: isMissingTable ? 501 : 500 }
      );
    }

    // 4. Best-effort update of club metadata if this user is the club creator and uploaded a full book
    if (
      bookFilename &&
      club.created_by === user.id &&
      parsedChapters.length > 1
    ) {
      const nextTotal = Math.max(club.total_units, parsedChapters.length);
      const { error: clubUpdateErr } = await client
        .from("clubs")
        .update({
          total_units: nextTotal,
          book_filename: bookFilename,
          book_s3_key: bookS3Key,
          book_source: bookSource,
        })
        .eq("id", club.id);

      if (!clubUpdateErr) {
        club.total_units = nextTotal;
        club.book_filename = bookFilename;
        club.book_s3_key = bookS3Key;
        club.book_source = bookSource;
      }
    }

    invalidateClubCache();
    const feed = await fetchClubFeed(client, club, membership);

    return NextResponse.json(
      {
        uploadedChapters: parsedChapters.length,
        storedInS3,
        s3Key: bookS3Key,
        bookFilename,
        feed,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[POST /api/clubs/[code]/book]", err);
    const unavailable = isDatabaseUnavailableError(err);
    return NextResponse.json(
      {
        error: unavailable
          ? "Database is waking up from idle. Please retry in a few seconds."
          : err instanceof Error
            ? err.message
            : "Failed to process book upload.",
      },
      { status: unavailable ? 503 : 500 }
    );
  }
}
