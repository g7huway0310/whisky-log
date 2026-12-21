import type { WhiskyScanItem } from '@/types/whisky';

const DB_NAME = 'whiskylog-scan-cache';
const STORE_NAME = 'bottle-results';
const DB_VERSION = 2;

function openCache(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      if (!db.objectStoreNames.contains('batch-drafts')) db.createObjectStore('batch-drafts');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Unable to open scan cache'));
  });
}

export async function hashWhiskyBottle(front: Blob, back?: Blob): Promise<string> {
  const parts = [new Uint8Array(await front.arrayBuffer()), new Uint8Array([0]), ...(back ? [new Uint8Array(await back.arrayBuffer())] : [])];
  const size = parts.reduce((total, part) => total + part.byteLength, 0);
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.byteLength; }
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
}

export async function getCachedWhiskyScan(key: string): Promise<WhiskyScanItem | null> {
  const db = await openCache();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(key);
      request.onsuccess = () => resolve((request.result as WhiskyScanItem | undefined) ?? null);
      request.onerror = () => reject(request.error || new Error('Unable to read scan cache'));
    });
  } finally { db.close(); }
}

export async function setCachedWhiskyScan(key: string, item: WhiskyScanItem): Promise<void> {
  const db = await openCache();
  try {
    await new Promise<void>((resolve, reject) => {
      const request = db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).put(item, key);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error || new Error('Unable to write scan cache'));
    });
  } finally { db.close(); }
}
