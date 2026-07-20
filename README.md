# Immutable Collection

The public source and deployment record for **Immutable**, a deliberately small collection of 1/1 digital artifacts on Ethereum. The project uses OpenZeppelin, Foundry, TypeScript, permanent Arweave storage, and OpenSea-compatible metadata.

- Verified contract: [`0x779139d78982903904B39037AEc58d4E6E3Fba74`](https://etherscan.io/address/0x779139d78982903904B39037AEc58d4E6E3Fba74#code)
- Artist: [Immutable Collection](https://x.com/immutablecollec)
- Network: Ethereum mainnet
- Token standard: ERC-721
- Creator royalties: none

The six selected artworks, collection logo, and metadata were permanently uploaded to Arweave on 2026-07-20 and are recorded in `storage-manifest.json`. The tested contract and six tokens were deployed and minted on Sepolia. The verified Ethereum mainnet contract was deployed on 2026-07-20 at `0x779139d78982903904b39037aec58d4e6e3fba74`, and the six mainnet tokens were minted to the Ledger owner as token IDs 1 through 6. Every future write operation defaults to dry-run.

## Install

Use Node 22 LTS, npm, Git, and PowerShell on Windows.

```powershell
git clone https://github.com/immutablecollection/immutable-collection.git
cd immutable-collection
npm install
npm run setup:foundry
Copy-Item .env.example .env
```

The setup script downloads pinned Foundry v1.7.1 binaries, verifies the official Windows archive SHA-256, and clones `forge-std` into ignored `.tools/`. Versions are recorded in `tool-versions.json`.

Put only RPC endpoints and Etherscan configuration in `.env`. Never place an Ethereum private key, seed phrase, keystore password, or Arweave JWK there.

## Complete metadata

Edit `artworks.json`. Required fields currently left blank are:

- `collection.artist`
- Every artwork's `title`
- Every artwork's `description`
- Per-artwork `artist` only when it differs from the collection artist

Optional fields include creation date (`YYYY-MM-DD`), HTTPS project/X URLs, statement, attributes, license, copyright, collection description, and `collectionImageFile`. No royalty setting exists.

The contract symbol is separate and must be selected before deployment. It must be 2–10 uppercase letters or digits and is permanent.

## Validate, stage, and test

```powershell
npm run validate
npm run stage
npm run test:all
```

Validation checks schema, required text, URL forms, image magic bytes, declared content types, dimensions, SHA-256 duplicates, filenames, and large-file warnings. Staging creates normalized ignored image copies and canonical JSON previews in `generated-metadata/` without altering originals. Preview JSON uses an explicit 43-character placeholder `ar://` image URI; permanent upload replaces it with the real image transaction ID.

Tests cover owner-only minting, sequential token IDs, permanent URIs, duplicate hashes, invalid inputs, two-step ownership transfer, and explicit lack of ERC-2981 support.

## Permanent Arweave storage

Create or obtain a dedicated funded Arweave JWK outside this project. It is an unencrypted private key: never commit, upload, log, email, or paste it into chat.

Dry-run an exact selection:

```powershell
npm run upload -- --artworks 100000000,burrito --arweave-wallet 'D:\secure\immutable-arweave.json'
```

After reviewing the permanent storage plan, repeat it with the printed winston estimate:

```powershell
npm run upload -- --artworks 100000000,burrito --arweave-wallet 'D:\secure\immutable-arweave.json' --execute --confirm-mainnet --confirmation-phrase 'UPLOAD IMMUTABLE TO ARWEAVE' --accept-estimated-cost-winston PRINTED_VALUE
```

The tool uploads original bytes unchanged, then generated JSON; it records transaction IDs, `ar://` URIs, hashes, and timestamps in `storage-manifest.json`. A recorded hash is skipped rather than uploaded again.

## Ethereum wallet setup

Never pass a private key on the command line.

For Sepolia, import an encrypted Foundry keystore interactively:

```powershell
.\.tools\foundry\cast.exe wallet import immutable-sepolia --interactive
```

For mainnet, use a Ledger and confirm its displayed address matches `--owner`. The owner needs enough ETH for deployment/mints. Recipient may be the same hardware wallet.

Set RPC URLs in `.env`:

```dotenv
ETHEREUM_SEPOLIA_RPC_URL=https://...
ETHEREUM_MAINNET_RPC_URL=https://...
ETHERSCAN_API_KEY=...
```

## Sepolia deployment

Permanent collection metadata must already be recorded. Dry-run:

```powershell
npm run deploy:sepolia -- --owner 0xOWNER --symbol IMMT
```

Execute only after the matching dry run:

```powershell
npm run deploy:sepolia -- --owner 0xOWNER --symbol IMMT --execute --signer keystore --account immutable-sepolia
```

The command runs contract tests, validates assets, estimates gas through Sepolia RPC, checks balance, prints the final constructor plan, and records the verified contract address/transaction in `mint-manifest.json`.

Submit and watch Etherscan source verification:

```powershell
npm run verify:sepolia
```

## Sepolia minting

```powershell
npm run mint:sepolia -- --artworks 100000000,burrito --owner 0xOWNER --recipient 0xRECIPIENT
npm run mint:sepolia -- --artworks 100000000,burrito --owner 0xOWNER --recipient 0xRECIPIENT --execute --signer keystore --account immutable-sepolia
```

Before signing, the tool re-reads contract ownership, next token ID, and on-chain artwork-hash mapping; estimates each call; checks total balance; and prints exact slugs, hashes, immutable metadata URIs, expected IDs, recipient, and maximum estimated wei. Each confirmed mint is verified on-chain and recorded immediately.

## Ethereum mainnet guards

Deployment dry-run:

```powershell
npm run deploy:mainnet -- --owner 0xHARDWARE_WALLET --symbol IMMT
```

Deployment execution requires the matching dry run and an explicit maximum accepted cost:

```powershell
npm run deploy:mainnet -- --owner 0xHARDWARE_WALLET --symbol IMMT --execute --signer ledger --confirm-mainnet --confirmation-phrase 'DEPLOY IMMUTABLE ON ETHEREUM MAINNET' --accept-estimated-cost-wei MAXIMUM_ACCEPTED_WEI
```

Mint dry-run and execution:

```powershell
npm run mint:mainnet -- --artworks 100000000 --owner 0xHARDWARE_WALLET --recipient 0xHARDWARE_WALLET
npm run mint:mainnet -- --artworks 100000000 --owner 0xHARDWARE_WALLET --recipient 0xHARDWARE_WALLET --execute --signer ledger --confirm-mainnet --confirmation-phrase 'MINT IMMUTABLE ON ETHEREUM MAINNET' --accept-estimated-cost-wei MAXIMUM_ACCEPTED_WEI
```

Gas price and balance may change between runs. Execution stops if the live estimate exceeds the explicit maximum, while the dry-run receipt proves that the immutable inputs, exact artwork set, expected token IDs, recipient, hashes, URIs, and validation fingerprint match.

## Verification and OpenSea

After deployment:

1. Verify the exact source and compiler settings on Etherscan.
2. Confirm name `Immutable`, chosen symbol, owner, `contractURI`, and `supportsInterface(0x2a55205a) == false`.
3. After each mint, confirm `ownerOf`, `tokenURI`, and `tokenIdForArtworkHash` on Etherscan.
4. Retrieve every `ar://` object through more than one gateway and compare SHA-256 values.
5. Configure the indexed collection page on OpenSea through the owner wallet and leave creator earnings at zero.
6. List items through OpenSea; this repository never handles buyer funds.

For mainnet source verification after deployment, run `npm run verify:mainnet`.

## Troubleshooting

- Validation failures are intentional blockers; complete the reported human-authored fields.
- `forge` errors: run `npm run setup:foundry` and `npm run test:contracts`.
- RPC rate limits: use a dedicated provider and never blindly resubmit an uncertain transaction.
- Arweave upload interruption: inspect `storage-manifest.json` and transaction status before retrying.
- Existing artwork hash: stop and verify the recorded/on-chain token. The contract itself rejects duplicates.
- Plan mismatch: rerun dry-run with the same inputs. Never edit `.state` receipts.
- OpenSea delay: confirm the Ethereum transaction and Arweave data first; marketplace indexing is not canonical.

## Security status

Run before any mainnet action:

```powershell
npm audit --omit=dev
npm run test:all
```

Any unresolved high/critical dependency finding or failed test blocks mainnet readiness. Recompile and compare the verified bytecode after dependency upgrades.
