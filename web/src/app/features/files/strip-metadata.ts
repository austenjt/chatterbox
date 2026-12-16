import { MAX_FILE_BYTES } from './file-format';

/**
 * Phone photos often carry where they were taken. Redrawing a JPEG drops that and all other metadata,
 * with the photo turned the right way up. Anything that cannot be redrawn is sent as it is.
 */
export async function stripJpegMetadata(file: File): Promise<Blob> {
  if (!/^image\/jpe?g$/.test(file.type) || typeof createImageBitmap === 'undefined') return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
    bitmap.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.92));
    return blob && blob.size <= MAX_FILE_BYTES ? blob : file;
  } catch {
    return file;
  }
}
