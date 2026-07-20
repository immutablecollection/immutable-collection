import type { Artwork, ArtworkManifest } from './model.js';

export function buildArtworkMetadata(manifest: ArtworkManifest, artwork: Artwork, imageUri: string, mintDate?: string) {
  const artist = artwork.artist.trim() || manifest.collection.artist.trim();
  const attributes = [
    { trait_type: 'Edition', value: '1 of 1' },
    { trait_type: 'Artist', value: artist },
    { trait_type: 'Collection', value: 'Immutable' },
    ...(artwork.creationDate ? [{ trait_type: 'Creation Date', value: artwork.creationDate }] : []),
    ...(mintDate ? [{ trait_type: 'Mint Date', value: mintDate }] : []),
    ...artwork.attributes,
  ];
  return {
    name: artwork.title,
    description: artwork.description,
    image: imageUri,
    external_url: artwork.externalUrl || manifest.collection.externalUrl || undefined,
    attributes,
    properties: {
      files: [{ uri: imageUri, type: artwork.contentType }],
    },
    collection: 'Immutable',
    edition: '1 of 1',
    artist,
    creation_date: artwork.creationDate || undefined,
    statement: artwork.statement || undefined,
    license: artwork.license || undefined,
    copyright: artwork.copyright || undefined,
    social_url: artwork.twitterUrl || manifest.collection.twitterUrl || undefined,
  };
}

export function buildCollectionMetadata(manifest: ArtworkManifest, imageUri?: string) {
  return {
    name: 'Immutable',
    description: manifest.collection.description,
    image: imageUri,
    external_link: manifest.collection.externalUrl || undefined,
    artist: manifest.collection.artist,
    social_url: manifest.collection.twitterUrl || undefined,
  };
}
