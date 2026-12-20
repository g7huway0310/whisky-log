import { createClient, hasSupabaseConfig } from '@/lib/supabase/client';
import type { CompressedImage } from '@/lib/imageUtils';

export interface UploadedPhoto {
  url: string;
  path: string;
}

export async function uploadWhiskyPhoto(
  userId: string,
  img: CompressedImage,
  prefix = ''
): Promise<UploadedPhoto> {
  if (!hasSupabaseConfig() || userId === 'demo') {
    return { url: img.dataUrl, path: '' };
  }

  const supabase = createClient();
  const filePrefix = prefix ? `${prefix}-` : '';
  const fileName = `${userId}/${filePrefix}${crypto.randomUUID()}.${img.storageExt}`;

  const { error } = await supabase.storage
    .from('whisky-photos')
    .upload(fileName, img.blob, {
      contentType: img.mimeType,
      cacheControl: '31536000',
      upsert: false,
    });

  if (error) throw error;

  const { data } = supabase.storage.from('whisky-photos').getPublicUrl(fileName);
  return { url: data.publicUrl, path: fileName };
}

export async function deleteWhiskyPhotos(paths: string[]): Promise<void> {
  const clean = paths.filter(Boolean);
  if (!clean.length || !hasSupabaseConfig()) return;
  const supabase = createClient();
  await supabase.storage.from('whisky-photos').remove(clean);
}
