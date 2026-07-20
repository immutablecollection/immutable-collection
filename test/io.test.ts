import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalJson, sha256 } from '../src/io.js';

test('canonical JSON is independent of object key insertion order', () => {
  assert.equal(canonicalJson({ b: 2, a: 1 }), canonicalJson({ a: 1, b: 2 }));
});

test('SHA-256 is deterministic', () => {
  assert.equal(sha256('immutable'), '3e58bada6a180c0d7f817bdae51fba96a461575b309bfbc17a6918d20c6617c7');
});
