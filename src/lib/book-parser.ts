import JSZip from "jszip";

export interface ParsedBookChapter {
  progressUnit: number;
  chapterTitle: string;
  pageLabel: string;
  proseBody: string;
}

export interface ParsedBookResult {
  chapters: ParsedBookChapter[];
  detectedTitle?: string;
  detectedAuthor?: string;
}

const MAX_CHAPTERS = 120;
const MAX_PROSE_CHARS = 18000;

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&mdash;|&#8212;/gi, "—")
    .replace(/&ndash;|&#8211;/gi, "–")
    .replace(/&ldquo;|&#8220;/gi, "“")
    .replace(/&rdquo;|&#8221;/gi, "”")
    .replace(/&lsquo;|&#8216;/gi, "‘")
    .replace(/&rsquo;|&#8217;/gi, "’")
    .replace(/&hellip;|&#8230;/gi, "…")
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code > 31 && code < 65535
        ? String.fromCharCode(code)
        : " ";
    });
}

function stripTagsToParagraphs(html: string): {
  heading: string | null;
  prose: string;
} {
  const withoutScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<head[\s\S]*?<\/head>/gi, "");

  const headingMatch = withoutScripts.match(
    /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i
  );
  const heading = headingMatch
    ? decodeHtmlEntities(headingMatch[1].replace(/<[^>]+>/g, " "))
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 180)
    : null;

  const bodyOnly = headingMatch
    ? withoutScripts.replace(headingMatch[0], "")
    : withoutScripts;

  const normalized = bodyOnly
    .replace(/<\/(p|div|li|blockquote|h[1-6]|br)\s*>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  const decoded = decodeHtmlEntities(normalized);
  const paragraphs = decoded
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => p.length > 0);

  return {
    heading: heading && heading.length >= 2 ? heading : null,
    prose: paragraphs.join("\n\n").slice(0, MAX_PROSE_CHARS),
  };
}

function resolveZipPath(baseFilePath: string, href: string): string {
  const cleanHref = decodeURIComponent(href.split("#")[0].split("?")[0]);
  const baseParts = baseFilePath.split("/").slice(0, -1);
  for (const part of cleanHref.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      baseParts.pop();
    } else {
      baseParts.push(part);
    }
  }
  return baseParts.join("/");
}

/**
 * Parses a DRM-free .epub archive into ordered literary chapters.
 */
export async function parseEpubBuffer(
  buffer: Buffer
): Promise<ParsedBookResult> {
  const zip = await JSZip.loadAsync(buffer);
  const containerFile = zip.file("META-INF/container.xml");
  if (!containerFile) {
    throw new Error(
      "Invalid EPUB archive: missing META-INF/container.xml."
    );
  }

  const containerXml = await containerFile.async("string");
  const opfMatch = containerXml.match(/full-path\s*=\s*["']([^"']+)["']/i);
  if (!opfMatch) {
    throw new Error("Invalid EPUB archive: could not locate OPF package.");
  }

  const opfPath = opfMatch[1];
  const opfFile = zip.file(opfPath);
  if (!opfFile) {
    throw new Error("Invalid EPUB archive: OPF file not found.");
  }

  const opfXml = await opfFile.async("string");

  const titleMatch = opfXml.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i);
  const authorMatch = opfXml.match(
    /<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i
  );
  const detectedTitle = titleMatch
    ? decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, ""))
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 140)
    : undefined;
  const detectedAuthor = authorMatch
    ? decodeHtmlEntities(authorMatch[1].replace(/<[^>]+>/g, ""))
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 140)
    : undefined;

  // Build manifest id -> href map
  const manifest = new Map<string, { href: string; mediaType: string }>();
  const itemRe = /<item\b([^>]+)\/?>/gi;
  let itemMatch: RegExpExecArray | null;
  while ((itemMatch = itemRe.exec(opfXml)) !== null) {
    const attrs = itemMatch[1];
    const id = attrs.match(/\bid\s*=\s*["']([^"']+)["']/i)?.[1];
    const href = attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];
    const mediaType =
      attrs.match(/\bmedia-type\s*=\s*["']([^"']+)["']/i)?.[1] ?? "";
    if (id && href) {
      manifest.set(id, { href, mediaType });
    }
  }

  // Walk spine in reading order
  const spineHrefs: string[] = [];
  const itemRefRe = /<itemref\b([^>]+)\/?>/gi;
  let refMatch: RegExpExecArray | null;
  while ((refMatch = itemRefRe.exec(opfXml)) !== null) {
    const idref = refMatch[1].match(/\bidref\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!idref) continue;
    const entry = manifest.get(idref);
    if (
      entry &&
      (entry.mediaType.includes("html") ||
        /\.(xhtml|html|htm)$/i.test(entry.href))
    ) {
      spineHrefs.push(resolveZipPath(opfPath, entry.href));
    }
  }

  const rawChapters: Array<{ title: string; prose: string }> = [];
  for (const path of spineHrefs) {
    const file = zip.file(path);
    if (!file) continue;
    const html = await file.async("string");
    const { heading, prose } = stripTagsToParagraphs(html);
    // Skip cover / copyright / tiny front-matter pages (< 140 chars)
    if (prose.length < 140) continue;
    rawChapters.push({
      title: heading || `Chapter ${rawChapters.length + 1}`,
      prose,
    });
    if (rawChapters.length >= MAX_CHAPTERS) break;
  }

  if (rawChapters.length === 0) {
    throw new Error(
      "Could not extract readable chapter text from this EPUB file."
    );
  }

  let runningPage = 1;
  const chapters: ParsedBookChapter[] = rawChapters.map((ch, idx) => {
    const startPage = runningPage;
    const estPages = Math.max(4, Math.round(ch.prose.split(/\s+/).length / 260));
    runningPage += estPages;
    return {
      progressUnit: idx + 1,
      chapterTitle: ch.title.slice(0, 200),
      pageLabel: `Page ${startPage}`,
      proseBody: ch.prose,
    };
  });

  return { chapters, detectedTitle, detectedAuthor };
}

/**
 * Parses a plain-text (.txt) or Markdown (.md) book into clean chapters.
 */
export function parsePlainTextBook(rawText: string): ParsedBookResult {
  const normalized = rawText.replace(/\r\n/g, "\n").trim();
  if (normalized.length < 40) {
    throw new Error("Uploaded text file is too short to form a chapter.");
  }

  // Split on Markdown headings (# / ##) or "Chapter X" / "CHAPTER X" lines
  const headingLineRe =
    /^(?:#{1,2}\s+.+|(?:chapter|part|act|episode)\s+(?:\d+|[ivxlcdm]+)\b.*)$/gim;

  const matches = Array.from(normalized.matchAll(headingLineRe));
  const rawChapters: Array<{ title: string; prose: string }> = [];

  if (matches.length >= 2) {
    for (let i = 0; i < matches.length; i += 1) {
      const m = matches[i];
      const startIdx = (m.index ?? 0) + m[0].length;
      const endIdx =
        i + 1 < matches.length ? (matches[i + 1].index ?? normalized.length) : normalized.length;
      const title = m[0].replace(/^#{1,2}\s*/, "").trim();
      const body = normalized.slice(startIdx, endIdx).trim();
      if (body.length < 30) continue;
      rawChapters.push({
        title: title || `Chapter ${rawChapters.length + 1}`,
        prose: body.slice(0, MAX_PROSE_CHARS),
      });
      if (rawChapters.length >= MAX_CHAPTERS) break;
    }
  }

  // Fallback: chunk by paragraphs (~1,000 words per chapter)
  if (rawChapters.length === 0) {
    const paragraphs = normalized
      .split(/\n{2,}/)
      .map((p) => p.replace(/\s+/g, " ").trim())
      .filter(Boolean);

    let bucket: string[] = [];
    let wordCount = 0;
    for (const p of paragraphs) {
      const words = p.split(/\s+/).length;
      if (bucket.length > 0 && wordCount + words > 900) {
        rawChapters.push({
          title: `Chapter ${rawChapters.length + 1}`,
          prose: bucket.join("\n\n").slice(0, MAX_PROSE_CHARS),
        });
        bucket = [];
        wordCount = 0;
        if (rawChapters.length >= MAX_CHAPTERS) break;
      }
      bucket.push(p);
      wordCount += words;
    }
    if (bucket.length > 0 && rawChapters.length < MAX_CHAPTERS) {
      rawChapters.push({
        title: `Chapter ${rawChapters.length + 1}`,
        prose: bucket.join("\n\n").slice(0, MAX_PROSE_CHARS),
      });
    }
  }

  let runningPage = 1;
  const chapters: ParsedBookChapter[] = rawChapters.map((ch, idx) => {
    const startPage = runningPage;
    const estPages = Math.max(6, Math.round(ch.prose.split(/\s+/).length / 240));
    runningPage += estPages;
    return {
      progressUnit: idx + 1,
      chapterTitle: ch.title.slice(0, 200),
      pageLabel: `Page ${startPage}`,
      proseBody: ch.prose,
    };
  });

  return { chapters };
}
