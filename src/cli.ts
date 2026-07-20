import 'dotenv/config';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { z } from 'zod';
import { estimateStorage, uploadToArweave } from './arweave-storage.js';
import { estimateDeployment, estimateMint, runContractTests, runDeployment, runMint, verifyContractSource } from './ethereum.js';
import {
  DEFAULT_ARTWORK_ROOT, MANIFEST_PATH, PROJECT_ROOT, canonicalJson, loadArtworkManifest,
  loadMintManifest, loadStorageManifest, readJson, sha256, writeJsonAtomic,
} from './io.js';
import { buildArtworkMetadata, buildCollectionMetadata } from './metadata.js';
import { assertMainnetConfirmation } from './mainnet-confirmation.js';
import type { Network, ValidationReport } from './model.js';
import { stageValidated, validate } from './validation.js';

type Args = Record<string, string | boolean>;
type SignerKind = 'ledger' | 'keystore' | 'none';

function parseArgs(values: string[]): { command: string; args: Args } {
  const [command = 'help', ...rest] = values;
  const args: Args = {};
  for (let index = 0; index < rest.length; index += 1) {
    const token = rest[index]!;
    if (!token.startsWith('--')) throw new Error(`Unexpected argument: ${token}`);
    const key = token.slice(2);
    const next = rest[index + 1];
    if (next && !next.startsWith('--')) { args[key] = next; index += 1; }
    else args[key] = true;
  }
  return { command, args };
}

function stringArg(args: Args, name: string): string | undefined {
  const value = args[name];
  return typeof value === 'string' ? value : undefined;
}

function requiredArg(args: Args, name: string): string {
  const value = stringArg(args, name);
  if (!value) throw new Error(`--${name} is required`);
  return value;
}

function networkArg(args: Args): Network {
  return z.enum(['sepolia', 'mainnet']).parse(requiredArg(args, 'network'));
}

function signerArg(args: Args): SignerKind {
  return z.enum(['ledger', 'keystore', 'none']).parse(stringArg(args, 'signer') ?? 'none');
}

function selectedSlugs(args: Args, allSlugs: string[], requireExplicit = true): string[] {
  const raw = stringArg(args, 'artworks');
  if (requireExplicit && !raw) throw new Error('--artworks must name the exact comma-separated slugs');
  const selected = raw ? raw.split(',').map((item) => item.trim()).filter(Boolean) : allSlugs;
  if (!selected.length) throw new Error('No artworks selected');
  for (const slug of selected) if (!allSlugs.includes(slug)) throw new Error(`Unknown artwork slug: ${slug}`);
  return [...new Set(selected)];
}

async function runValidation(args: Args): Promise<ValidationReport> {
  const report = await validate(
    resolve(stringArg(args, 'manifest') ?? MANIFEST_PATH),
    resolve(stringArg(args, 'artwork-root') ?? DEFAULT_ARTWORK_ROOT),
  );
  await writeJsonAtomic(resolve(PROJECT_ROOT, '.state', 'validation.json'), report);
  console.log(`Validation: ${report.valid ? 'PASS' : 'FAIL'} (${report.items.length} artworks)`);
  for (const error of report.errors) console.error(`ERROR: ${error}`);
  for (const warning of report.warnings) console.warn(`WARN: ${warning}`);
  for (const item of report.items) {
    for (const error of item.errors) console.error(`ERROR [${item.slug}]: ${error}`);
    for (const warning of item.warnings) console.warn(`WARN [${item.slug}]: ${warning}`);
  }
  return report;
}

async function writeMetadataPreview(report: ValidationReport): Promise<void> {
  const manifest = await loadArtworkManifest(report.manifestPath);
  const output = resolve(PROJECT_ROOT, 'generated-metadata');
  const placeholderUri = `ar://${'x'.repeat(43)}`;
  await mkdir(output, { recursive: true });
  const files: Array<{ slug: string; file: string; sha256: string }> = [];

  const collectionJson = canonicalJson(buildCollectionMetadata(
    manifest,
    manifest.collection.collectionImageFile ? placeholderUri : undefined,
  ));
  await writeFile(resolve(output, 'collection.json'), `${collectionJson}\n`, 'utf8');
  files.push({ slug: 'collection', file: 'collection.json', sha256: sha256(collectionJson) });

  for (const artwork of manifest.artworks) {
    const metadataJson = canonicalJson(buildArtworkMetadata(manifest, artwork, placeholderUri));
    const file = `${artwork.slug}.json`;
    await writeFile(resolve(output, file), `${metadataJson}\n`, 'utf8');
    files.push({ slug: artwork.slug, file, sha256: sha256(metadataJson) });
  }

  await writeJsonAtomic(resolve(output, 'preview-manifest.json'), {
    schemaVersion: 1,
    validationFingerprint: report.fingerprint,
    placeholderImageUri: placeholderUri,
    note: 'Preview only. Permanent upload replaces placeholder image URIs with real Arweave transaction IDs.',
    files,
  });
}

function mainnetConfirmation(args: Args, phrase: string, estimateName: string, estimate: string): void {
  assertMainnetConfirmation(args, phrase, estimateName, estimate);
}

async function matchingReceipt(path: string, planHash: string): Promise<void> {
  const receipt = await readJson(path) as Record<string, unknown>;
  if (receipt.successful !== true || receipt.planHash !== planHash) throw new Error('A successful matching dry run is required');
}

async function uploadCommand(args: Args): Promise<void> {
  const report = await runValidation(args);
  if (!report.valid) throw new Error('Permanent upload stopped because validation failed');
  const manifest = await loadArtworkManifest(report.manifestPath);
  const slugs = selectedSlugs(args, manifest.artworks.map((item) => item.slug));
  const walletPath = requiredArg(args, 'arweave-wallet');
  const estimate = await estimateStorage(report, slugs, walletPath);
  if (estimate.walletBalanceWinston !== null && estimate.walletBalanceWinston < estimate.estimatedWinston) {
    throw new Error(`Arweave balance ${estimate.walletBalanceWinston} winston is below estimated cost ${estimate.estimatedWinston}`);
  }
  const plan = {
    action: 'permanent-arweave-upload', slugs, validationFingerprint: report.fingerprint,
    walletAddress: estimate.walletAddress, walletBalanceWinston: estimate.walletBalanceWinston?.toString() ?? null,
    estimatedMaximumWinston: estimate.estimatedWinston.toString(),
  };
  const planHash = sha256(canonicalJson({ action: plan.action, slugs, validationFingerprint: report.fingerprint, walletAddress: estimate.walletAddress }));
  console.log(`FINAL PERMANENT STORAGE PLAN\n${JSON.stringify({ ...plan, planHash }, null, 2)}`);
  const receiptPath = resolve(PROJECT_ROOT, '.state', 'storage-dry-run.json');
  if (args.execute !== true) {
    await writeJsonAtomic(receiptPath, { ...plan, planHash, successful: true, createdAt: new Date().toISOString() });
    console.log('DRY RUN ONLY: Arweave is permanent; no upload was submitted.');
    return;
  }
  mainnetConfirmation(args, 'UPLOAD IMMUTABLE TO ARWEAVE', 'accept-estimated-cost-winston', estimate.estimatedWinston.toString());
  await matchingReceipt(receiptPath, planHash);
  await uploadToArweave(report, slugs, walletPath);
}

async function deployCommand(args: Args): Promise<void> {
  const network = networkArg(args);
  const report = await runValidation(args);
  if (!report.valid) throw new Error('Deployment stopped because validation failed');
  const storage = await loadStorageManifest();
  if (!storage.collection) throw new Error('Upload collection metadata to Arweave before deployment');
  const owner = requiredArg(args, 'owner');
  const symbol = requiredArg(args, 'symbol');
  if (!/^[A-Z0-9]{2,10}$/.test(symbol)) throw new Error('Symbol must be 2-10 uppercase letters or digits');
  const existing = (await loadMintManifest()).contracts.find((item) => item.network === network);
  if (existing) throw new Error(`A contract is already recorded on ${network}: ${existing.address}`);
  await runContractTests();
  const cost = await estimateDeployment(network, owner, symbol, storage.collection.metadataUri);
  if (cost.balanceWei < cost.estimatedMaximumWei) throw new Error('Owner wallet does not have enough ETH for the estimated deployment');
  const plan = {
    action: 'deploy', network, name: 'Immutable', symbol, owner,
    collectionMetadataUri: storage.collection.metadataUri, royaltyInterface: false,
    gas: cost.gas.toString(), gasPriceWei: cost.gasPrice.toString(),
    balanceWei: cost.balanceWei.toString(), estimatedMaximumWei: cost.estimatedMaximumWei.toString(),
    validationFingerprint: report.fingerprint,
  };
  const planHash = sha256(canonicalJson({
    action: plan.action, network, name: plan.name, symbol, owner,
    collectionMetadataUri: storage.collection.metadataUri, royaltyInterface: false,
    validationFingerprint: report.fingerprint,
  }));
  console.log(`FINAL DEPLOYMENT PLAN\n${JSON.stringify({ ...plan, planHash }, null, 2)}`);
  const receiptPath = resolve(PROJECT_ROOT, '.state', `deploy-dry-run-${network}.json`);
  if (args.execute !== true) {
    await writeJsonAtomic(receiptPath, { ...plan, planHash, successful: true, createdAt: new Date().toISOString() });
    console.log('DRY RUN ONLY: no contract deployed.');
    return;
  }
  if (network === 'mainnet') {
    mainnetConfirmation(args, 'DEPLOY IMMUTABLE ON ETHEREUM MAINNET', 'accept-estimated-cost-wei', cost.estimatedMaximumWei.toString());
  }
  await matchingReceipt(receiptPath, planHash);
  await runDeployment(network, owner, symbol, storage.collection.metadataUri, signerArg(args), stringArg(args, 'account'));
}

async function mintCommand(args: Args): Promise<void> {
  const network = networkArg(args);
  const report = await runValidation(args);
  if (!report.valid) throw new Error('Mint stopped because validation failed');
  const manifest = await loadArtworkManifest(report.manifestPath);
  const slugs = selectedSlugs(args, manifest.artworks.map((item) => item.slug));
  const storage = await loadStorageManifest();
  const mintManifest = await loadMintManifest();
  const contract = mintManifest.contracts.find((item) => item.network === network);
  if (!contract) throw new Error(`Deploy and record the ${network} contract before minting`);
  const owner = requiredArg(args, 'owner');
  const recipient = requiredArg(args, 'recipient');
  const records = slugs.map((slug) => {
    const item = storage.artworks.find((candidate) => candidate.slug === slug);
    if (!item) throw new Error(`Upload ${slug} to Arweave before minting`);
    if (mintManifest.mints.some((mint) => mint.network === network && mint.artworkSha256 === item.artworkSha256)) {
      throw new Error(`${slug} is already recorded as minted on ${network}`);
    }
    return item;
  });
  const estimates = [];
  for (const item of records) estimates.push(await estimateMint(network, contract.address, owner, recipient, item.metadataUri, item.artworkSha256));
  const totalMaximumWei = estimates.reduce((sum, item) => sum + item.estimatedMaximumWei, 0n);
  const balanceWei = estimates[0]!.balanceWei;
  if (balanceWei < totalMaximumWei) throw new Error('Owner wallet does not have enough ETH for the complete mint plan');
  const firstTokenId = estimates[0]!.expectedTokenId;
  const plan = {
    action: 'mint', network, contractAddress: contract.address, owner, recipient,
    artworks: records.map((item, index) => ({ slug: item.slug, artworkSha256: item.artworkSha256, metadataUri: item.metadataUri, expectedTokenId: (firstTokenId + BigInt(index)).toString() })),
    balanceWei: balanceWei.toString(), estimatedMaximumWei: totalMaximumWei.toString(), validationFingerprint: report.fingerprint,
  };
  const planHash = sha256(canonicalJson({
    action: plan.action, network, contractAddress: contract.address, owner, recipient,
    artworks: plan.artworks, validationFingerprint: report.fingerprint,
  }));
  console.log(`FINAL MINT PLAN\n${JSON.stringify({ ...plan, planHash }, null, 2)}`);
  const receiptPath = resolve(PROJECT_ROOT, '.state', `mint-dry-run-${network}.json`);
  if (args.execute !== true) {
    await writeJsonAtomic(receiptPath, { ...plan, planHash, successful: true, createdAt: new Date().toISOString() });
    console.log('DRY RUN ONLY: no mint transaction submitted.');
    return;
  }
  if (network === 'mainnet') mainnetConfirmation(args, 'MINT IMMUTABLE ON ETHEREUM MAINNET', 'accept-estimated-cost-wei', totalMaximumWei.toString());
  await matchingReceipt(receiptPath, planHash);
  const signer = signerArg(args);
  const account = stringArg(args, 'account');
  for (const item of records) await runMint(network, contract.address, owner, recipient, item.slug, item.metadataUri, item.artworkSha256, signer, account);
}

async function verifyCommand(args: Args): Promise<void> {
  const network = networkArg(args);
  const contract = (await loadMintManifest()).contracts.find((item) => item.network === network);
  if (!contract) throw new Error(`No recorded ${network} contract to verify`);
  await verifyContractSource(network, contract.address, contract.symbol, contract.collectionMetadataUri, contract.owner);
}

async function main(): Promise<void> {
  await mkdir(resolve(PROJECT_ROOT, '.state'), { recursive: true });
  const { command, args } = parseArgs(process.argv.slice(2));
  if (command === 'audit' || command === 'validate') {
    const report = await runValidation(args);
    if (!report.valid) process.exitCode = 1;
  } else if (command === 'stage') {
    const report = await runValidation(args);
    await stageValidated(report, resolve(PROJECT_ROOT, 'staging', 'artworks'));
    await writeMetadataPreview(report);
    console.log('Normalized copies and metadata previews staged; originals were not changed.');
  } else if (command === 'upload') await uploadCommand(args);
  else if (command === 'deploy') await deployCommand(args);
  else if (command === 'mint') await mintCommand(args);
  else if (command === 'verify') await verifyCommand(args);
  else console.log('Commands: validate | stage | upload | deploy | mint | verify --network sepolia|mainnet');
}

main().catch((error: unknown) => {
  console.error(`STOPPED: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
