export type ConfirmationArgs = Record<string, string | boolean>;

function stringArg(args: ConfirmationArgs, name: string): string | undefined {
  const value = args[name];
  return typeof value === 'string' ? value : undefined;
}

export function assertMainnetConfirmation(
  args: ConfirmationArgs,
  phrase: string,
  estimateName: string,
  liveEstimate: string,
): void {
  if (args['confirm-mainnet'] !== true) throw new Error('Mainnet requires --confirm-mainnet');
  if (stringArg(args, 'confirmation-phrase') !== phrase) {
    throw new Error(`Mainnet requires --confirmation-phrase "${phrase}"`);
  }

  const acceptedText = stringArg(args, estimateName);
  if (!acceptedText || !/^\d+$/.test(acceptedText)) {
    throw new Error(`Mainnet requires --${estimateName} with a maximum accepted integer amount`);
  }
  if (!/^\d+$/.test(liveEstimate)) throw new Error('Live mainnet estimate is not a valid integer amount');

  const acceptedMaximum = BigInt(acceptedText);
  const current = BigInt(liveEstimate);
  if (current > acceptedMaximum) {
    throw new Error(
      `Live estimate ${liveEstimate} exceeds accepted maximum; rerun the dry run and pass --${estimateName} with a new limit`,
    );
  }
}
