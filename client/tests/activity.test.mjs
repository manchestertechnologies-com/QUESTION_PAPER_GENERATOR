import test from 'node:test';
import assert from 'node:assert/strict';
import { isIdle, IDLE_AFTER } from '../src/utils/activity.js';

test('a page is idle only after nobody has used it for the whole limit', () => {
    assert.equal(isIdle(1000, 1000), false);
    assert.equal(isIdle(1000, 1000 + IDLE_AFTER - 1), false);
    assert.equal(isIdle(1000, 1000 + IDLE_AFTER), true);
});
test('the idle limit is shorter than the 15 minutes after which the free server sleeps', () => {
    assert.ok(IDLE_AFTER < 15 * 60 * 1000);
});
