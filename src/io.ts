import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { artworkManifestSchema, type ArtworkManifest, type MintManifest, type StorageManifest } from './model.js';

export const PROJECT_ROOT = resolve(import.meta.dirname, '..');
export const DEFAULT_ARTWORK_ROOT = 'C:\\Users\\Nate Beier\\Documents\\Projects\\immutable collection pictures';
export const MANIFEST_PATH = resolve(PROJECT_ROOT, 'artworks.json');
export const MINT_MANIFEST_PATH = resolve(PROJECT_ROOT, 'mint-manifest.json');
export const STORAGE_MANIFEST_PATH = resolve(PROJECT_ROOT, 'storage-manifest.json');

export async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, 'utf8')) as unknown;
}

export async function loadArtworkManifest(path = MANIFEST_PATH): Promise<ArtworkManifest> {
  return artworkManifestSchema.parse(await readJson(path));
}

export async function loadMintManifest(): Promise<MintManifest> {
  return (await readJson(MINT_MANIFEST_PATH)) as MintManifest;
}

export async function loadStorageManifest(): Promise<StorageManifest> {
  return (await readJson(STORAGE_MANIFEST_PATH)) as StorageManifest;
}

export async function writeJsonAtomic(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}.tmp`;
  await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  await rename(temp, path);
}

export function sha256(data: Uint8Array | string): string {
  return createHash('sha256').update(data).digest('hex');
}

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`)
      .join(',')}}`;
  }
  if (value === undefined) return 'null';
  return JSON.stringify(value);
}
