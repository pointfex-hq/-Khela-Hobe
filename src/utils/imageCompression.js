/**
 * Client-side image compression using Canvas before uploading to backend/S3.
 * Reduces large photos (e.g. 4-10 MB) to lightweight WebP/JPEG (< 500 KB)
 * while enforcing a strict 5 MB maximum upload payload.
 */

const MAX_POST_COMPRESS_BYTES = 4.5 * 1024 * 1024;
const MAX_RAW_BYTES = 15 * 1024 * 1024;

export async function compressImageForUpload(file, folder = 'general') {
  if (!file || !(file instanceof File)) {
    throw new Error('Please select a valid image file.');
  }

  if (file.size > MAX_RAW_BYTES) {
    throw new Error('Image is too large (over 15 MB). Please choose a smaller image.');
  }

  // Skip animated GIFs or non-image files
  if (file.type === 'image/gif' || !file.type.startsWith('image/')) {
    if (file.size > MAX_POST_COMPRESS_BYTES) {
      throw new Error('Please upload a file smaller than 5 MB.');
    }
    return file;
  }

  // Small files (< 350 KB) can upload as-is
  if (file.size <= 350 * 1024) {
    return file;
  }

  const isAvatar = folder === 'avatars' || folder === 'sports-icons';
  const maxDim = isAvatar ? 720 : 1600;

  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.readAsDataURL(file);
    });

    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Invalid image format.'));
      image.src = dataUrl;
    });

    let { width, height } = img;
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return file;
    }
    ctx.drawImage(img, 0, 0, width, height);

    const outputType = 'image/webp';
    let quality = 0.82;
    let blob = await new Promise((resolve) => canvas.toBlob(resolve, outputType, quality));

    if (!blob) {
      blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
    }

    if (blob && blob.size > MAX_POST_COMPRESS_BYTES) {
      quality = 0.65;
      blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    }

    if (blob && blob.size < file.size) {
      const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
      const baseName = (file.name || 'image').replace(/\.[^.]+$/, '');
      const compressedFile = new File([blob], `${baseName}.${ext}`, {
        type: blob.type,
        lastModified: Date.now(),
      });
      if (compressedFile.size > MAX_POST_COMPRESS_BYTES) {
        throw new Error('Image exceeds 5 MB even after compression. Please upload a smaller image.');
      }
      return compressedFile;
    }
  } catch (err) {
    if (err?.message?.includes('5 MB')) {
      throw err;
    }
    // Fall back to raw file if within limit
  }

  if (file.size > MAX_POST_COMPRESS_BYTES) {
    throw new Error('Please upload an image smaller than 5 MB.');
  }

  return file;
}
