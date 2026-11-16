import test from 'node:test';
import assert from 'node:assert/strict';
import { generationStep } from '../src/jobs.mjs';

test('progress reflects four real stages; corrections repeat drawing, not a fictitious extra step', () => {
  for (const [phase, step] of [['preparing', 1], ['drawing', 2], ['correcting', 2], ['composing', 3], ['reviewing', 4]]) {
    assert.equal(generationStep({ status: 'running', phase }), step);
  }
  assert.equal(generationStep({ status: 'validating' }), 4);
  for (const job of [null, { status: 'waiting' }, { status: 'failed' }, { status: 'running', phase: 'reconnecting' }, { status: 'running', message: 'Reconnecting... 5/5' }]) assert.equal(generationStep(job), null);
});
