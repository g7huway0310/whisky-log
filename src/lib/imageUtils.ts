export interface CompressedImage {
  blob: Blob;
  dataUrl: string;
  base64: string;
  mimeType: string;
  storageExt: 'webp' | 'jpg';
  width: number;
  height: number;
}

export async function compressWhiskyImage(
  file: File,
  options: { maxDim?: number; quality?: number } = {}
): Promise<CompressedImage> {
  const maxDim = options.maxDim ?? 1280;
  const quality = options.quality ?? 0.8;

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('無法讀取圖片檔案'));
      el.src = bitmapUrl;
    });

    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable');
    ctx.drawImage(img, 0, 0, width, height);

    const mimeType = 'image/jpeg';
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('圖片壓縮失敗'))),
        mimeType,
        quality
      );
    });

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('圖片編碼失敗'));
      reader.readAsDataURL(blob);
    });

    const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
    return {
      blob,
      dataUrl,
      base64,
      mimeType,
      storageExt: 'jpg',
      width,
      height,
    };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}
