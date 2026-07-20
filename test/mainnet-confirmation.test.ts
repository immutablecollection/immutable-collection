import assert from 'node:assert/strict';
import test from 'node:test';
import { assertMainnetConfirmation } from '../src/mainnet-confirmation.js';

const phrase = 'DEPLOY IMMUTABLE ON ETHEREUM MAINNET';
const estimateName = 'accept-estimated-cost-wei';

function args(maximum: string): Record<string, string | boolean> {
  return {
    'confirm-mainnet': true,
    'confirmation-phrase': phrase,
    [estimateName]: maximum,
  };
}

test('accepts a live estimate at or below the explicitly accepted maximum', () => {
  assert.doesNotThrow(() => assertMainnetConfirmation(args('400'), phrase, estimateName, '400'));
  assert.doesNotThrow(() => assertMainnetConfirmation(args('400'), phrase, estimateName, '399'));
});

test('rejects a live estimate above the explicitly accepted maximum', () => {
  assert.throws(
    () => assertMainnetConfirmation(args('400'), phrase, estimateName, '401'),
    /exceeds accepted maximum/,
  );
});

test('rejects missing authorization, wrong phrases, and malformed limits', () => {
  assert.throws(() => assertMainnetConfirmation({}, phrase, estimateName, '1'), /--confirm-mainnet/);
  assert.throws(
    () => assertMainnetConfirmation({ ...args('1'), 'confirmation-phrase': 'wrong' }, phrase, estimateName, '1'),
    /--confirmation-phrase/,
  );
  assert.throws(() => assertMainnetConfirmation(args('1.5'), phrase, estimateName, '1'), /integer amount/);
});
