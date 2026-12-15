/**
 * Compresses an uploaded image File into a bounded JPEG data URL on the client
 * so vision APIs receive fast, low-bandwidth payloads on rural connections.
 */
export async function compressImageFile(
  file: File,
  maxDimension = 1024,
  quality = 0.78
): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new window.Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to decode image'));
      image.src = objectUrl;
    });

    const scale = Math.min(
      1,
      maxDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
    );
    const targetWidth = Math.max(
      1,
      Math.round((img.naturalWidth || maxDimension) * scale)
    );
    const targetHeight = Math.max(
      1,
      Math.round((img.naturalHeight || maxDimension) * scale)
    );

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (dataUrl.length > 450_000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.6);
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
