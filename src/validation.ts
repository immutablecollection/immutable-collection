import { copyFile, mkdir, readFile, stat } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { fileTypeFromFile } from 'file-type';
import { imageSize } from 'image-size';
import { canonicalJson, loadArtworkManifest, sha256, writeJsonAtomic } from './io.js';
import type { ValidationItem, ValidationReport } from './model.js';

export function normalizedFileName(slug: string, source: string): string {
  return `${slug}${extname(source).toLowerCase()}`;
}

function validOptionalUrl(value: string, field: string, errors: string[]): void {
  if (!value) return;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') errors.push(`${field} must use https`);
  } catch {
    errors.push(`${field} is not a valid URL`);
  }
}

export async function validate(manifestPath: string, artworkRoot: string): Promise<ValidationReport> {
  const manifest = await loadArtworkManifest(manifestPath);
  const errors: string[] = [];
  const warnings: string[] = [];
  const items: ValidationItem[] = [];
  const slugs = new Set<string>();
  const hashes = new Map<string, string>();

  if (!manifest.collection.artist.trim()) errors.push('collection.artist is required');
  if (!manifest.collection.description.trim()) warnings.push('collection.description is blank');
  validOptionalUrl(manifest.collection.externalUrl, 'collection.externalUrl', errors);
  validOptionalUrl(manifest.collection.twitterUrl, 'collection.twitterUrl', errors);

  for (const artwork of manifest.artworks) {
    const itemErrors: string[] = [];
    const itemWarnings: string[] = [];
    const fullPath = resolve(artworkRoot, artwork.imageFile);
    const item: ValidationItem = {
      slug: artwork.slug,
      path: fullPath,
      normalizedFileName: normalizedFileName(artwork.slug, artwork.imageFile),
      errors: itemErrors,
      warnings: itemWarnings,
    };

    if (slugs.has(artwork.slug)) itemErrors.push('duplicate slug');
    slugs.add(artwork.slug);
    if (!artwork.title.trim()) itemErrors.push('title is required');
    if (!artwork.description.trim()) itemErrors.push('description is required');
    if (!artwork.artist.trim() && !manifest.collection.artist.trim()) itemErrors.push('artist is required');
    if (artwork.creationDate && !/^\d{4}-\d{2}-\d{2}$/.test(artwork.creationDate)) itemErrors.push('creationDate must be YYYY-MM-DD or blank');
    validOptionalUrl(artwork.externalUrl, 'externalUrl', itemErrors);
    validOptionalUrl(artwork.twitterUrl, 'twitterUrl', itemErrors);

    try {
      const info = await stat(fullPath);
      if (!info.isFile()) throw new Error('not a file');
      const bytes = await readFile(fullPath);
      const detected = await fileTypeFromFile(fullPath);
      const dimensions = imageSize(bytes);
      item.sha256 = sha256(bytes);
      item.bytes = info.size;
      item.width = dimensions.width;
      item.height = dimensions.height;
      if (detected?.mime) item.detectedContentType = detected.mime;
      if (!detected || detected.mime !== artwork.contentType) {
        itemErrors.push(`declared contentType ${artwork.contentType} does not match detected ${detected?.mime ?? 'unknown'}`);
      }
      const prior = hashes.get(item.sha256);
      if (prior) itemErrors.push(`duplicate file content; same SHA-256 as ${prior}`);
      else hashes.set(item.sha256, artwork.slug);
      if (info.size > 8 * 1024 * 1024) itemWarnings.push('file exceeds 8 MiB; review storage cost and marketplace preview performance');
    } catch (error) {
      itemErrors.push(`cannot read valid image: ${error instanceof Error ? error.message : String(error)}`);
    }
    items.push(item);
  }

  let collectionImage: ValidationItem | undefined;
  if (manifest.collection.collectionImageFile) {
    const fullPath = resolve(artworkRoot, manifest.collection.collectionImageFile);
    collectionImage = { slug: 'collection-image', path: fullPath, normalizedFileName: normalizedFileName('collection-image', fullPath), errors: [], warnings: [] };
    try {
      const info = await stat(fullPath);
      const bytes = await readFile(fullPath);
      const detected = await fileTypeFromFile(fullPath);
      const dimensions = imageSize(bytes);
      collectionImage.sha256 = sha256(bytes);
      collectionImage.bytes = info.size;
      collectionImage.width = dimensions.width;
      collectionImage.height = dimensions.height;
      if (detected?.mime) collectionImage.detectedContentType = detected.mime;
      if (!detected || !['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(detected.mime)) collectionImage.errors.push('unsupported collection image content type');
    } catch (error) {
      collectionImage.errors.push(`cannot read valid collection image: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const fingerprint = sha256(canonicalJson({ manifest, files: [...items, ...(collectionImage ? [collectionImage] : [])].map(({ slug, sha256: hash }) => ({ slug, hash })) }));
  return {
    valid: errors.length === 0 && items.every((item) => item.errors.length === 0) && (!collectionImage || collectionImage.errors.length === 0),
    fingerprint,
    checkedAt: new Date().toISOString(),
    manifestPath,
    artworkRoot,
    errors,
    warnings,
    items,
    ...(collectionImage ? { collectionImage } : {}),
  };
}

export async function stageValidated(report: ValidationReport, outputRoot: string): Promise<void> {
  if (!report.valid) throw new Error('Validation must succeed before staging');
  await mkdir(outputRoot, { recursive: true });
  for (const item of report.items) await copyFile(item.path, resolve(outputRoot, item.normalizedFileName));
  if (report.collectionImage) await copyFile(report.collectionImage.path, resolve(outputRoot, report.collectionImage.normalizedFileName));
  await writeJsonAtomic(resolve(outputRoot, 'staging-manifest.json'), report);
}
