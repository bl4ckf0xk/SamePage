import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import crypto from "node:crypto";

let cachedS3: S3Client | null = null;

export function isS3BookStorageConfigured(): boolean {
  return Boolean(process.env.BUCKET_NAME && process.env.BUCKET_NAME.trim());
}

function getS3Client(): S3Client {
  if (!cachedS3) {
    cachedS3 = new S3Client({
      region:
        process.env.BUCKET_REGION ||
        process.env.AWS_REGION ||
        "us-east-1",
    });
  }
  return cachedS3;
}

export interface BookArchiveResult {
  storedInS3: boolean;
  s3Key: string | null;
  bucketName: string | null;
}

/**
 * Archives an uploaded DRM-free book (.epub, .txt, .md) in the connected Amazon S3 bucket
 * via Amplify Gen 3's passwordless `s3` integration (`BUCKET_NAME`, `BUCKET_REGION`).
 * Falls back cleanly when S3 is not yet connected locally so chapter parsing still succeeds.
 */
export async function archiveUploadedBookInS3(params: {
  clubId: string;
  extension: "epub" | "txt" | "md";
  contentType: string;
  buffer: Buffer;
}): Promise<BookArchiveResult> {
  const bucket = process.env.BUCKET_NAME?.trim();
  if (!bucket) {
    return {
      storedInS3: false,
      s3Key: null,
      bucketName: null,
    };
  }

  const key = `clubs/${params.clubId}/books/${crypto.randomUUID()}.${params.extension}`;
  const s3 = getS3Client();

  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: params.buffer,
      ContentType: params.contentType,
    })
  );

  return {
    storedInS3: true,
    s3Key: key,
    bucketName: bucket,
  };
}
