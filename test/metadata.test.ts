import assert from 'node:assert/strict';
import test from 'node:test';
import { buildArtworkMetadata } from '../src/metadata.js';
import { canonicalJson } from '../src/io.js';
import { normalizedFileName } from '../src/validation.js';
import type { ArtworkManifest } from '../src/model.js';

const manifest: ArtworkManifest = {
  schemaVersion: 1,
  collection: { name: 'Immutable', description: 'Collection', artist: 'Artist', externalUrl: '', twitterUrl: '', collectionImageFile: '' },
  artworks: [{
    slug: 'one', title: 'One', description: 'Description', imageFile: '$ Odd Name.PNG', edition: '1/1', artist: '',
    creationDate: '2026-07-20', contentType: 'image/png', externalUrl: '', twitterUrl: '', statement: '', license: '', copyright: '', attributes: [],
  }],
};

test('normalizes only the staged filename', () => {
  assert.equal(normalizedFileName('one', '$ Odd Name.PNG'), 'one.png');
});

test('generates OpenSea-compatible 1/1 metadata without inventing optional claims', () => {
  const metadata = buildArtworkMetadata(manifest, manifest.artworks[0]!, 'ar://image-transaction');
  assert.equal(metadata.name, 'One');
  assert.equal(metadata.edition, '1 of 1');
  assert.equal(metadata.license, undefined);
  assert.deepEqual(metadata.properties.files, [{ uri: 'ar://image-transaction', type: 'image/png' }]);
  const serialized = canonicalJson(metadata);
  assert.doesNotThrow(() => JSON.parse(serialized));
  assert.equal(serialized.includes('undefined'), false);
});
