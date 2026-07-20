# Immutable: Ethereum architecture and asset audit

Architecture date: 2026-07-20. The six selected artworks, collection logo, and metadata were permanently uploaded to Arweave and verified on 2026-07-20. The contract and six tokens were tested on Sepolia. The source-verified Ethereum mainnet contract was deployed on 2026-07-20 at `0x779139d78982903904b39037aec58d4e6e3fba74`, and the six mainnet tokens were minted to the Ledger owner as token IDs 1 through 6.

## Asset audit

The originals remain unchanged in `C:\Users\Nate Beier\Documents\Projects\immutable collection pictures`. The initial audit found eight valid, hash-distinct artwork images; metadata was added separately after the audit.

| Original | Type | Dimensions | Bytes | SHA-256 |
|---|---:|---:|---:|---|
| `$100000000.png` | PNG | 1254×1254 | 744,611 | `427d19aa89355913e15dc628beace7afa30120944c7d6264459ba71c02f21c27` |
| `burrito 2.jpg` | JPEG | 481×637 | 74,990 | `50e2ff93b2f8772229bc12dde86e04e109d722a16b24496e62c116e27fd7b2cf` |
| `burrito.png` | PNG | 1299×1211 | 2,397,675 | `99a0f997388f0c78fc5e076db02ebb2ca5cc4beec9993283d711a2dd1bc1d351` |
| `butt 2.png` | PNG | 2816×1536 | 9,086,558 | `cdbced7c9837035e937e1293fd0e766170488221a0c865e2a3038f9ad7337eb5` |
| `butt.png` | PNG | 2816×1536 | 10,395,056 | `2cfcb22df690c33db858622b07d4db5a281b424c1e158999ff73e05fe6644eae` |
| `chicken.png` | PNG | 1448×1086 | 2,458,602 | `c02386c2df73651943dc7c10e3bc988c1d05192b616d7c638c15a3af933476db` |
| `hair.png` | PNG | 1335×1178 | 2,034,553 | `b9b18e4a9ac9da9c400e26ef0e0f2c49446661eb5b41af2d4d100fea1442f991` |
| `poop.png` | PNG | 2816×1536 | 9,629,108 | `67dd3af42e0d8d15125418cec4a8e77f6f86f568f785717a289ce1124f6c1303` |

The source directory now also contains the collection logo and `butt 3.png`. `butt 3.png` is byte-for-byte identical to `butt 2.png` and is excluded. The active six-piece manifest contains `$100000000`, `Burrito`, `Burrito #2`, `Hair`, `Poop`, and `Butt #2`; `Butt`, `Chicken`, and `Butt #3` will not be uploaded or minted in this phase. Source files remain untouched so excluded works may be considered later.

The active PNGs above 8 MiB are valid but cost more to store and may render more slowly through gateways. No tool recompresses an original. Required titles, descriptions, artist identity, collection description, logo, X link, symbol, and intended Ledger owner address have now been selected. Optional dates, statements, licensing, copyright, and additional links remain intentionally blank.

## Final recommendation

Use one custom, non-upgradeable Ethereum ERC-721 contract, indexed and traded through OpenSea. Build it from OpenZeppelin Contracts 5.x, test with Foundry, store media and metadata on Arweave, deploy to Sepolia first, and sign mainnet actions with a hardware wallet.

This is more expensive than Solana or Base, but it provides the Ethereum-mainnet provenance and OpenSea compatibility now selected. Ethereum gas is variable; every contract deployment and mint consumes gas even if the transaction ultimately fails. [Ethereum gas documentation](https://ethereum.org/developers/docs/gas/)

## Contract

[`contracts/Immutable.sol`](contracts/Immutable.sol) has only:

- OpenZeppelin `ERC721URIStorage` for standard ERC-721 transfers and one URI per work.
- OpenZeppelin `Ownable2Step` for owner-only minting and safer authority transfer.
- Sequential token IDs beginning at 1.
- `mint(to, metadataURI, artworkHash)` as a collection-specific convenience function.
- A fixed `contractURI()` for OpenSea collection metadata.
- A SHA-256-to-token mapping that rejects a repeated declared artwork hash.

It deliberately has no proxy, upgrade hook, public mint, payable function, sale logic, withdrawal, enumeration, pause, burn extension, reveal, randomness, token gate, staking, royalty interface, or metadata setter.

The contract name is permanently `Immutable`. Symbol, collection metadata URI, and initial owner are constructor inputs. Each token URI is written only inside `mint`; no externally callable function can change it. The collection URI is stored at construction and has no setter. Existing works are immutable, while the owner may mint new works later.

OpenZeppelin documents `ERC721URIStorage` as its per-token metadata implementation and `Ownable2Step` as requiring the new owner to accept an ownership transfer. [OpenZeppelin ERC-721](https://docs.openzeppelin.com/contracts/5.x/api/token/erc721), [access control](https://docs.openzeppelin.com/contracts/5.x/access-control).

## Zero royalties

There is no ERC-2981 or ERC721-C code and no royalty field in generated metadata. `supportsInterface(0x2a55205a)` is tested to return false.

This avoids royalty restrictions and does not imply future royalties. Adding on-chain royalties later would require a different contract; OpenSea-level settings are marketplace policy, not a change to this contract. ERC-2981 itself only communicates voluntary royalty information and does not universally transfer funds. [ERC-2981](https://eips.ethereum.org/EIPS/eip-2981)

## Storage

The workflow uploads each original image and its generated JSON as separate Arweave transactions using the official `arweave` JavaScript client. The contract stores each `ar://metadata-transaction-id`; JSON in turn stores `ar://image-transaction-id`.

Arweave charges an upfront protocol fee based on stored volume and funds a storage endowment. The protocol is designed for durable replicated storage, while gateways provide retrieval and may individually disappear or filter content. Keep transaction IDs, original files, and hashes locally so data can be fetched through another gateway and independently verified. [Arweave protocol](https://docs.arweave.org/developers/development/protocol), [gateway distinction](https://docs.arweave.org/developers/development/motivation).

Arweave upload is permanent and has no Ethereum testnet equivalent. The command therefore always requires a successful dry run, exact artwork list, typed permanent-upload phrase, explicit execution flag, local JWK path, balance check, and accepted winston estimate.

## OpenSea compatibility

OpenSea reads standard ERC-721 `tokenURI()` metadata and supports `ar://` image and metadata paths. It also reads `contractURI()` for collection-level metadata. No marketplace function belongs in the NFT contract. [OpenSea metadata](https://docs.opensea.io/docs/metadata-standards), [contract metadata](https://docs.opensea.io/docs/contract-level-metadata).

After deployment, verify source on Etherscan, verify owner/name/symbol/URIs and lack of ERC-2981 support, then configure the collection page through the owner wallet. Listing and offers use OpenSea/Seaport and do not send buyer funds through this repository.

## Authority and signing

- Local development: Foundry/Anvil test accounts only.
- Sepolia: an encrypted Foundry keystore imported with `cast wallet import`.
- Ethereum mainnet: Ledger hardware wallet preferred.
- Arweave: a separate JWK file passed by path, never environment variable or chat.

Foundry recommends encrypted keystores for testnets and hardware wallets for mainnet. [Foundry key-management guidance](https://www.getfoundry.sh/tutorials/best-practices)

Do not renounce contract ownership while future additions are desired. A transfer should use the inherited two-step process and be verified from the receiving hardware wallet.

## Deployment sequence

1. Complete and validate `artworks.json`.
2. Finalize the immutable contract symbol, collection metadata, and owner address.
3. Dry-run and execute permanent Arweave uploads.
4. Compile and run all Solidity and TypeScript tests.
5. Dry-run, deploy, and verify the contract on Sepolia.
6. Dry-run and mint the six selected pieces on Sepolia; inspect URIs, hashes, ownership, wallet rendering, and OpenSea testnet indexing where available.
7. Re-audit dependencies and contract bytecode.
8. Dry-run Ethereum-mainnet deployment and accept its current maximum cost.
9. Deploy with a hardware wallet and verify source.
10. Dry-run each exact mainnet mint set, then sign. Stop on any mismatch.
