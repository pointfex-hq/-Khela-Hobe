import { NextRequest } from 'next/server';
import sharp from 'sharp';
import { verifySession } from '@/lib/auth';
import { fail, handleRouteError, ok } from '@/lib/http';
import { isS3Configured, uploadBufferToS3 } from '@/lib/s3';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

async function compressImageBuffer(
  inputBuffer: Buffer,
  contentType: string,
  folder: string,
  originalName: string
): Promise<{ buffer: Buffer; contentType: string; originalName: string }> {
  if (contentType === 'image/gif') {
    return { buffer: inputBuffer, contentType, originalName };
  }

  try {
    const isAvatar = folder === 'avatars' || folder === 'sports-icons';
    const maxDim = isAvatar ? 720 : 1600;
    const optimized = await sharp(inputBuffer)
      .rotate()
      .resize({
        width: maxDim,
        height: maxDim,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toBuffer();

    if (optimized.length > 0 && optimized.length < inputBuffer.length) {
      const baseName = (originalName || 'upload').replace(/\.[^.]+$/, '');
      return {
        buffer: optimized,
        contentType: 'image/webp',
        originalName: `${baseName}.webp`,
      };
    }
  } catch {
    // Fall back to original buffer if sharp cannot decode this variant
  }

  return { buffer: inputBuffer, contentType, originalName };
}

export async function POST(request: NextRequest) {
  try {
    const session = await verifySession(request);
    if (!session) {
      return fail('UNAUTHORIZED', 'Authentication required to upload files', 401);
    }

    if (!isS3Configured()) {
      return fail(
        'S3_NOT_CONFIGURED',
        'Image upload storage (Supabase Storage S3 / AWS S3) is not configured on the server yet.',
        503
      );
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return fail(
        'PAYLOAD_TOO_LARGE',
        'Image upload failed or exceeded size limit. Please upload an image below 5 MB.',
        413
      );
    }

    const fileEntry = formData.get('file');
    const folderEntry = formData.get('folder');
    const folder = typeof folderEntry === 'string' && folderEntry.trim() ? folderEntry.trim() : 'general';

    if (!fileEntry || typeof fileEntry === 'string') {
      return fail('BAD_REQUEST', 'Image file is required in "file" form field', 400);
    }

    const contentType = fileEntry.type || 'image/jpeg';
    if (!ALLOWED_MIME_TYPES.has(contentType)) {
      return fail(
        'VALIDATION_ERROR',
        'Unsupported file format. Allowed: JPEG, PNG, WebP, GIF.',
        422,
        [{ field: 'file', message: 'Unsupported image type' }]
      );
    }

    if (fileEntry.size > MAX_UPLOAD_BYTES) {
      return fail(
        'VALIDATION_ERROR',
        'Please upload an image smaller than 5 MB.',
        422,
        [{ field: 'file', message: 'File exceeds 5 MB limit' }]
      );
    }

    const arrayBuffer = await fileEntry.arrayBuffer();
    const rawBuffer = Buffer.from(arrayBuffer);
    const processed = await compressImageBuffer(
      rawBuffer,
      contentType,
      folder,
      fileEntry.name || 'image.jpg'
    );

    const result = await uploadBufferToS3({
      buffer: processed.buffer,
      contentType: processed.contentType,
      folder,
      originalName: processed.originalName,
    });

    return ok(
      {
        ...result,
        originalBytes: rawBuffer.length,
        storedBytes: processed.buffer.length,
      },
      201
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
