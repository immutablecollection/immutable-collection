import { readFile } from 'node:fs/promises';
import Arweave from 'arweave';
import type { JWKInterface } from 'arweave/node/lib/wallet.js';
import { buildArtworkMetadata, buildCollectionMetadata } from './metadata.js';
import { canonicalJson, loadArtworkManifest, loadStorageManifest, sha256, writeJsonAtomic, STORAGE_MANIFEST_PATH } from './io.js';
import type { ValidationReport } from './model.js';

const arweave = Arweave.init({ host: 'arweave.net', port: 443, protocol: 'https', timeout: 60_000, logging: false });
const PLACEHOLDER_URI = `ar://${'x'.repeat(43)}`;

export interface StorageEstimate {
  estimatedWinston: bigint;
  walletAddress: string | null;
  walletBalanceWinston: bigint | null;
}

async function priceFor(byteCount: number): Promise<bigint> {
  return BigInt(await arweave.transactions.getPrice(byteCount));
}

async function loadJwk(walletPath: string): Promise<JWKInterface> {
  const value = JSON.parse(await readFile(walletPath, 'utf8')) as unknown;
  if (!value || typeof value !== 'object') throw new Error('Arweave wallet must be a JWK JSON object');
  const jwk = value as Record<string, string>;
  for (const field of ['kty', 'n', 'e', 'd', 'p', 'q', 'dp', 'dq', 'qi']) {
    if (typeof jwk[field] !== 'string' || !jwk[field]) throw new Error(`Arweave JWK is missing ${field}`);
  }
  return jwk as unknown as JWKInterface;
}

export async function estimateStorage(
  report: ValidationReport,
  selectedSlugs: string[],
  walletPath?: string,
): Promise<StorageEstimate> {
  const manifest = await loadArtworkManifest(report.manifestPath);
  let estimatedWinston = 0n;
  const selected = manifest.artworks.filter((artwork) => selectedSlugs.includes(artwork.slug));
  for (const artwork of selected) {
    const item = report.items.find((candidate) => candidate.slug === artwork.slug)!;
    estimatedWinston += await priceFor(item.bytes ?? 0);
    const metadataBytes = Buffer.byteLength(canonicalJson(buildArtworkMetadata(manifest, artwork, PLACEHOLDER_URI)));
    estimatedWinston += await priceFor(metadataBytes);
  }
  if (manifest.collection.collectionImageFile) {
    const image = report.collectionImage;
    if (image?.bytes) estimatedWinston += await priceFor(image.bytes);
  }
  estimatedWinston += await priceFor(Buffer.byteLength(canonicalJson(buildCollectionMetadata(manifest, PLACEHOLDER_URI))));

  if (!walletPath) return { estimatedWinston, walletAddress: null, walletBalanceWinston: null };
  const jwk = await loadJwk(walletPath);
  const walletAddress = await arweave.wallets.jwkToAddress(jwk);
  const walletBalanceWinston = BigInt(await arweave.wallets.getBalance(walletAddress));
  return { estimatedWinston, walletAddress, walletBalanceWinston };
}

async function uploadBytes(
  bytes: Uint8Array,
  contentType: string,
  contentSha256: string,
  jwk: JWKInterface,
): Promise<{ transactionId: string; uri: string }> {
  const transaction = await arweave.createTransaction({ data: bytes }, jwk);
  transaction.addTag('Content-Type', contentType);
  transaction.addTag('App-Name', 'Immutable');
  transaction.addTag('Content-SHA256', contentSha256);
  await arweave.transactions.sign(transaction, jwk);
  const uploader = await arweave.transactions.getUploader(transaction);
  while (!uploader.isComplete) {
    await uploader.uploadChunk();
    console.log(`Arweave ${transaction.id}: ${uploader.pctComplete}%`);
  }
  return { transactionId: transaction.id, uri: `ar://${transaction.id}` };
}

export async function uploadToArweave(
  report: ValidationReport,
  selectedSlugs: string[],
  walletPath: string,
): Promise<void> {
  if (!report.valid) throw new Error('Validation must succeed before permanent upload');
  const manifest = await loadArtworkManifest(report.manifestPath);
  const storage = await loadStorageManifest();
  const jwk = await loadJwk(walletPath);

  if (!storage.collection) {
    let imageUri: string | undefined;
    let imageTransactionId: string | null = null;
    if (manifest.collection.collectionImageFile) {
      const item = report.collectionImage;
      if (!item?.sha256) throw new Error('Collection image must be one of the validated artwork files');
      const image = await uploadBytes(await readFile(item.path), item.detectedContentType!, item.sha256, jwk);
      imageUri = image.uri;
      imageTransactionId = image.transactionId;
    }
    const metadata = buildCollectionMetadata(manifest, imageUri);
    const metadataJson = canonicalJson(metadata);
    const uploaded = await uploadBytes(Buffer.from(metadataJson), 'application/json', sha256(metadataJson), jwk);
    storage.collection = {
      imageUri: imageUri ?? null,
      imageTransactionId,
      metadataUri: uploaded.uri,
      metadataTransactionId: uploaded.transactionId,
      metadataSha256: sha256(metadataJson),
      uploadedAt: new Date().toISOString(),
    };
    await writeJsonAtomic(STORAGE_MANIFEST_PATH, storage);
  }

  for (const artwork of manifest.artworks.filter((item) => selectedSlugs.includes(item.slug))) {
    const validated = report.items.find((item) => item.slug === artwork.slug)!;
    if (!validated.sha256) throw new Error(`No validated hash for ${artwork.slug}`);
    const existing = storage.artworks.find((item) => item.artworkSha256 === validated.sha256);
    if (existing) {
      console.log(`SKIP ${artwork.slug}: artwork hash already uploaded as ${existing.imageUri}`);
      continue;
    }
    const image = await uploadBytes(await readFile(validated.path), artwork.contentType, validated.sha256, jwk);
    const metadata = buildArtworkMetadata(manifest, artwork, image.uri);
    const metadataJson = canonicalJson(metadata);
    const metadataUpload = await uploadBytes(Buffer.from(metadataJson), 'application/json', sha256(metadataJson), jwk);
    storage.artworks.push({
      slug: artwork.slug,
      artworkSha256: validated.sha256,
      imageUri: image.uri,
      imageTransactionId: image.transactionId,
      metadataSha256: sha256(metadataJson),
      metadataUri: metadataUpload.uri,
      metadataTransactionId: metadataUpload.transactionId,
      contentType: artwork.contentType,
      uploadedAt: new Date().toISOString(),
    });
    await writeJsonAtomic(STORAGE_MANIFEST_PATH, storage);
  }
}
