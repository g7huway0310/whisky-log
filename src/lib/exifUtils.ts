import exifr from 'exifr';

export interface PhotoExifMeta {
  takenAtIso: string | null;
  lat: number | null;
  lng: number | null;
}

export async function extractPhotoExif(file: File): Promise<PhotoExifMeta> {
  try {
    const parsed = (await exifr.parse(file, {
      gps: true,
      pick: ['DateTimeOriginal', 'CreateDate', 'latitude', 'longitude'],
    })) as {
      DateTimeOriginal?: Date | string;
      CreateDate?: Date | string;
      latitude?: number;
      longitude?: number;
    } | null;

    const rawDate = parsed?.DateTimeOriginal || parsed?.CreateDate || null;
    let takenAtIso: string | null = null;
    if (rawDate instanceof Date && Number.isFinite(rawDate.getTime())) {
      takenAtIso = rawDate.toISOString();
    } else if (typeof rawDate === 'string') {
      const dt = new Date(rawDate);
      if (Number.isFinite(dt.getTime())) takenAtIso = dt.toISOString();
    }

    const lat = typeof parsed?.latitude === 'number' && Number.isFinite(parsed.latitude)
      ? parsed.latitude
      : null;
    const lng = typeof parsed?.longitude === 'number' && Number.isFinite(parsed.longitude)
      ? parsed.longitude
      : null;

    return { takenAtIso, lat, lng };
  } catch {
    return { takenAtIso: null, lat: null, lng: null };
  }
}
