import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  createPublicClient,
  encodeAbiParameters,
  encodeDeployData,
  http,
  isAddress,
  parseAbi,
  type Address,
  type Abi,
  type Hex,
} from 'viem';
import { mainnet, sepolia } from 'viem/chains';
import { loadMintManifest, MINT_MANIFEST_PATH, PROJECT_ROOT, writeJsonAtomic } from './io.js';
import type { Network } from './model.js';

export const immutableAbi = parseAbi([
  'function mint(address to, string metadataURI, bytes32 artworkHash) returns (uint256)',
  'function owner() view returns (address)',
  'function nextTokenId() view returns (uint256)',
  'function tokenIdForArtworkHash(bytes32 artworkHash) view returns (uint256)',
  'function tokenURI(uint256 tokenId) view returns (string)',
  'function ownerOf(uint256 tokenId) view returns (address)',
  'function contractURI() view returns (string)',
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function supportsInterface(bytes4 interfaceId) view returns (bool)',
]);

export interface EthereumCost {
  gas: bigint;
  gasPrice: bigint;
  estimatedMaximumWei: bigint;
  balanceWei: bigint;
}

export function rpcUrl(network: Network): string {
  const value = network === 'sepolia' ? process.env.ETHEREUM_SEPOLIA_RPC_URL : process.env.ETHEREUM_MAINNET_RPC_URL;
  if (!value) throw new Error(`${network === 'sepolia' ? 'ETHEREUM_SEPOLIA_RPC_URL' : 'ETHEREUM_MAINNET_RPC_URL'} is required`);
  return value;
}

function client(network: Network) {
  return createPublicClient({ chain: network === 'sepolia' ? sepolia : mainnet, transport: http(rpcUrl(network)) });
}

function requireAddress(value: string, label: string): Address {
  if (!isAddress(value)) throw new Error(`${label} is not a valid Ethereum address`);
  return value;
}

async function artifact(): Promise<{ abi: Abi; bytecode: { object: Hex } }> {
  return JSON.parse(await readFile(resolve(PROJECT_ROOT, 'out', 'Immutable.sol', 'Immutable.json'), 'utf8')) as {
    abi: Abi;
    bytecode: { object: Hex };
  };
}

async function priced(network: Network, account: Address, gas: bigint): Promise<EthereumCost> {
  const rpc = client(network);
  const [gasPrice, balanceWei] = await Promise.all([rpc.getGasPrice(), rpc.getBalance({ address: account })]);
  return { gas, gasPrice, balanceWei, estimatedMaximumWei: gas * gasPrice * 120n / 100n };
}

export async function estimateDeployment(
  network: Network,
  owner: string,
  symbol: string,
  collectionMetadataUri: string,
): Promise<EthereumCost> {
  const account = requireAddress(owner, 'owner');
  const compiled = await artifact();
  const data = encodeDeployData({
    abi: compiled.abi,
    bytecode: compiled.bytecode.object,
    args: [symbol, collectionMetadataUri, account],
  });
  const gas = await client(network).estimateGas({ account, data });
  return priced(network, account, gas);
}

export async function estimateMint(
  network: Network,
  contractAddress: string,
  owner: string,
  recipient: string,
  metadataUri: string,
  artworkSha256: string,
): Promise<EthereumCost & { expectedTokenId: bigint }> {
  const contract = requireAddress(contractAddress, 'contract address');
  const account = requireAddress(owner, 'owner');
  const to = requireAddress(recipient, 'recipient');
  const hash = `0x${artworkSha256}` as Hex;
  const rpc = client(network);
  const [onchainOwner, existingTokenId, expectedTokenId] = await Promise.all([
    rpc.readContract({ address: contract, abi: immutableAbi, functionName: 'owner' }),
    rpc.readContract({ address: contract, abi: immutableAbi, functionName: 'tokenIdForArtworkHash', args: [hash] }),
    rpc.readContract({ address: contract, abi: immutableAbi, functionName: 'nextTokenId' }),
  ]);
  if (onchainOwner.toLowerCase() !== account.toLowerCase()) throw new Error(`Configured owner does not own ${contract}`);
  if (existingTokenId !== 0n) throw new Error(`Artwork hash is already minted as token ${existingTokenId}`);
  const gas = await rpc.estimateContractGas({ address: contract, abi: immutableAbi, functionName: 'mint', args: [to, metadataUri, hash], account });
  return { ...(await priced(network, account, gas)), expectedTokenId };
}

function forgePath(): string {
  return process.platform === 'win32'
    ? resolve(PROJECT_ROOT, '.tools', 'foundry', 'forge.exe')
    : 'forge';
}

async function runForge(
  script: string,
  network: Network,
  owner: string,
  execute: boolean,
  signer: 'ledger' | 'keystore' | 'none',
  accountName: string | undefined,
  extraEnv: NodeJS.ProcessEnv,
): Promise<void> {
  const args = ['script', script, '--rpc-url', rpcUrl(network), '--sender', owner, '-vvv'];
  if (execute) {
    args.push('--broadcast');
    if (signer === 'ledger') args.push('--ledger');
    else if (signer === 'keystore' && accountName) args.push('--account', accountName);
    else throw new Error('Execution requires --signer ledger or --signer keystore with --account');
  }
  await new Promise<void>((accept, reject) => {
    const child = spawn(forgePath(), args, { cwd: PROJECT_ROOT, env: { ...process.env, ...extraEnv }, stdio: 'inherit', shell: false });
    child.once('error', reject);
    child.once('exit', (code) => code === 0 ? accept() : reject(new Error(`forge exited with code ${code}`)));
  });
}

async function latestBroadcast(scriptName: string, network: Network): Promise<Record<string, unknown>> {
  const chainId = network === 'sepolia' ? '11155111' : '1';
  return JSON.parse(await readFile(resolve(PROJECT_ROOT, 'broadcast', scriptName, chainId, 'run-latest.json'), 'utf8')) as Record<string, unknown>;
}

export async function runDeployment(
  network: Network,
  owner: string,
  symbol: string,
  collectionMetadataUri: string,
  signer: 'ledger' | 'keystore' | 'none',
  accountName?: string,
): Promise<void> {
  await runForge('script/DeployImmutable.s.sol:DeployImmutable', network, owner, true, signer, accountName, {
    IMMUTABLE_SYMBOL: symbol,
    COLLECTION_METADATA_URI: collectionMetadataUri,
    INITIAL_OWNER: owner,
  });
  const broadcast = await latestBroadcast('DeployImmutable.s.sol', network);
  const transactions = broadcast.transactions as Array<Record<string, unknown>>;
  const creation = transactions.find((item) => typeof item.contractAddress === 'string');
  if (!creation) throw new Error('Could not locate deployed contract in Foundry broadcast output');
  const address = requireAddress(String(creation.contractAddress), 'deployed contract');
  const tx = String(creation.hash);
  const rpc = client(network);
  const [name, actualSymbol, actualOwner, uri, royalties] = await Promise.all([
    rpc.readContract({ address, abi: immutableAbi, functionName: 'name' }),
    rpc.readContract({ address, abi: immutableAbi, functionName: 'symbol' }),
    rpc.readContract({ address, abi: immutableAbi, functionName: 'owner' }),
    rpc.readContract({ address, abi: immutableAbi, functionName: 'contractURI' }),
    rpc.readContract({ address, abi: immutableAbi, functionName: 'supportsInterface', args: ['0x2a55205a'] }),
  ]);
  if (name !== 'Immutable' || actualSymbol !== symbol || actualOwner.toLowerCase() !== owner.toLowerCase() || uri !== collectionMetadataUri || royalties) {
    throw new Error('Post-deployment contract verification failed');
  }
  const manifest = await loadMintManifest();
  manifest.contracts.push({ network, address, transactionId: tx, owner, symbol, collectionMetadataUri, deployedAt: new Date().toISOString() });
  await writeJsonAtomic(MINT_MANIFEST_PATH, manifest);
}

export async function runContractTests(): Promise<void> {
  await new Promise<void>((accept, reject) => {
    const child = spawn(forgePath(), ['test', '-vvv'], { cwd: PROJECT_ROOT, stdio: 'inherit', shell: false });
    child.once('error', reject);
    child.once('exit', (code) => code === 0 ? accept() : reject(new Error(`forge test exited with code ${code}`)));
  });
}

export async function verifyContractSource(
  network: Network,
  contractAddress: string,
  symbol: string,
  collectionMetadataUri: string,
  owner: string,
): Promise<void> {
  const apiKey = process.env.ETHERSCAN_API_KEY;
  if (!apiKey) throw new Error('ETHERSCAN_API_KEY is required for source verification');
  const constructorArgs = encodeAbiParameters(
    [{ type: 'string' }, { type: 'string' }, { type: 'address' }],
    [symbol, collectionMetadataUri, requireAddress(owner, 'owner')],
  );
  const args = [
    'verify-contract', requireAddress(contractAddress, 'contract address'),
    'contracts/Immutable.sol:Immutable', '--chain-id', network === 'sepolia' ? '11155111' : '1',
    '--etherscan-api-key', apiKey, '--constructor-args', constructorArgs, '--watch',
  ];
  await new Promise<void>((accept, reject) => {
    const child = spawn(forgePath(), args, { cwd: PROJECT_ROOT, stdio: 'inherit', shell: false });
    child.once('error', reject);
    child.once('exit', (code) => code === 0 ? accept() : reject(new Error(`forge verify-contract exited with code ${code}`)));
  });
}

export async function runMint(
  network: Network,
  contractAddress: string,
  owner: string,
  recipient: string,
  slug: string,
  metadataUri: string,
  artworkSha256: string,
  signer: 'ledger' | 'keystore' | 'none',
  accountName?: string,
): Promise<void> {
  await runForge('script/MintImmutable.s.sol:MintImmutable', network, owner, true, signer, accountName, {
    IMMUTABLE_CONTRACT: contractAddress,
    MINT_RECIPIENT: recipient,
    TOKEN_METADATA_URI: metadataUri,
    ARTWORK_SHA256: `0x${artworkSha256}`,
  });
  const broadcast = await latestBroadcast('MintImmutable.s.sol', network);
  const transactions = broadcast.transactions as Array<Record<string, unknown>>;
  const call = transactions.find((item) => String(item.transactionType).toUpperCase() === 'CALL') ?? transactions[0];
  if (!call) throw new Error('Could not locate mint transaction in Foundry broadcast output');
  const address = requireAddress(contractAddress, 'contract address');
  const hash = `0x${artworkSha256}` as Hex;
  const rpc = client(network);
  const tokenId = await rpc.readContract({ address, abi: immutableAbi, functionName: 'tokenIdForArtworkHash', args: [hash] });
  const [actualUri, tokenOwner, contractOwner] = await Promise.all([
    rpc.readContract({ address, abi: immutableAbi, functionName: 'tokenURI', args: [tokenId] }),
    rpc.readContract({ address, abi: immutableAbi, functionName: 'ownerOf', args: [tokenId] }),
    rpc.readContract({ address, abi: immutableAbi, functionName: 'owner' }),
  ]);
  if (tokenId === 0n || actualUri !== metadataUri || tokenOwner.toLowerCase() !== recipient.toLowerCase() || contractOwner.toLowerCase() !== owner.toLowerCase()) {
    throw new Error('Post-mint verification failed');
  }
  const manifest = await loadMintManifest();
  manifest.mints.push({
    slug, artworkSha256, metadataUri, contractAddress: address,
    tokenId: tokenId.toString(), transactionId: String(call.hash), network, mintedAt: new Date().toISOString(),
  });
  await writeJsonAtomic(MINT_MANIFEST_PATH, manifest);
}
