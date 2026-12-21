import type { WhiskyScanItem } from '@/types/whisky';

const DB_NAME = 'whiskylog-scan-cache';
const STORE_NAME = 'batch-drafts';
const DB_VERSION = 2;

export interface WhiskyBatchDraftEntry {
  id: string;
  frontBlob: Blob;
  frontName: string;
  backBlob?: Blob;
  backName?: string;
  drankAt: string;
  dateSource: 'exif' | 'manual';
  drankLat: number | null;
  drankLng: number | null;
  status: 'ready' | 'success' | 'failed' | 'saved';
  selected: boolean;
  result?: WhiskyScanItem;
  error?: string;
  uploadedPhotos?: string[];
  uploadedPaths?: string[];
}

function openDraftDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('bottle-results')) db.createObjectStore('bottle-results');
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Unable to open batch draft database'));
  });
}

export async function loadWhiskyBatchDraft(userId: string): Promise<WhiskyBatchDraftEntry[]> {
  const db = await openDraftDb();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(userId);
      request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result as WhiskyBatchDraftEntry[] : []);
      request.onerror = () => reject(request.error || new Error('Unable to restore batch draft'));
    });
  } finally {
    db.close();
  }
}

export async function saveWhiskyBatchDraft(userId: string, entries: WhiskyBatchDraftEntry[]): Promise<void> {
  const db = await openDraftDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const store = db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME);
      const request = entries.length ? store.put(entries, userId) : store.delete(userId);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error || new Error('Unable to save batch draft'));
    });
  } finally {
    db.close();
  }
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Unable to read saved photo'));
    reader.readAsDataURL(blob);
  });
}
