import { z } from 'zod';

const attributeSchema = z.object({
  trait_type: z.string().min(1),
  value: z.union([z.string(), z.number()]),
});

const artworkSchema = z.object({
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  title: z.string(),
  description: z.string(),
  imageFile: z.string().min(1),
  edition: z.literal('1/1'),
  artist: z.string(),
  creationDate: z.string(),
  contentType: z.enum(['image/png', 'image/jpeg', 'image/gif', 'image/webp']),
  externalUrl: z.string(),
  twitterUrl: z.string(),
  statement: z.string(),
  license: z.string(),
  copyright: z.string(),
  attributes: z.array(attributeSchema),
});

export const artworkManifestSchema = z.object({
  schemaVersion: z.literal(1),
  collection: z.object({
    name: z.literal('Immutable'),
    description: z.string(),
    artist: z.string(),
    externalUrl: z.string(),
    twitterUrl: z.string(),
    collectionImageFile: z.string(),
  }),
  artworks: z.array(artworkSchema),
});

export type ArtworkManifest = z.infer<typeof artworkManifestSchema>;
export type Artwork = ArtworkManifest['artworks'][number];
export type Network = 'sepolia' | 'mainnet';

export interface StorageRecord {
  slug: string;
  artworkSha256: string;
  imageUri: string;
  imageTransactionId: string;
  metadataSha256: string;
  metadataUri: string;
  metadataTransactionId: string;
  contentType: string;
  uploadedAt: string;
}

export interface StorageManifest {
  schemaVersion: 1;
  collection: null | {
    imageUri: string | null;
    imageTransactionId: string | null;
    metadataUri: string;
    metadataTransactionId: string;
    metadataSha256: string;
    uploadedAt: string;
  };
  artworks: StorageRecord[];
}

export interface MintManifest {
  schemaVersion: 1;
  contracts: Array<{
    network: Network;
    address: string;
    transactionId: string;
    owner: string;
    symbol: string;
    collectionMetadataUri: string;
    deployedAt: string;
  }>;
  mints: Array<{
    slug: string;
    artworkSha256: string;
    metadataUri: string;
    contractAddress: string;
    tokenId: string;
    transactionId: string;
    network: Network;
    mintedAt: string;
  }>;
}

export interface ValidationItem {
  slug: string;
  path: string;
  sha256?: string;
  bytes?: number;
  width?: number;
  height?: number;
  detectedContentType?: string;
  normalizedFileName: string;
  errors: string[];
  warnings: string[];
}

export interface ValidationReport {
  valid: boolean;
  fingerprint: string;
  checkedAt: string;
  manifestPath: string;
  artworkRoot: string;
  errors: string[];
  warnings: string[];
  items: ValidationItem[];
  collectionImage?: ValidationItem;
}
