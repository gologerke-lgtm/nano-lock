const test = require("node:test");
const assert = require("node:assert/strict");
const { DistributedLockManager, FencedResourceStore } = require("./lock");

test("DistributedLockManager enforces mutual exclusion, TTL expiration, and monotonic fencing tokens", () => {
  let t = 0;
  const lm = new DistributedLockManager({ now: () => t });

  const a = lm.acquire("job:batch", "node-a", 1000);
  assert.equal(a.acquired, true);
  assert.equal(a.fencingToken, 1);

  // Contended while active
  const bDenied = lm.acquire("job:batch", "node-b", 1000);
  assert.equal(bDenied.acquired, false);
  assert.equal(bDenied.retryAfterMs, 1000);

  // Renew extends lease without changing token
  t += 500;
  assert.equal(lm.renew("job:batch", "node-a", 1000).renewed, true);

  // After TTL expires, node-b acquires token #2
  t += 1000;
  const bWon = lm.acquire("job:batch", "node-b", 1000);
  assert.equal(bWon.acquired, true);
  assert.equal(bWon.fencingToken, 2);

  const store = new FencedResourceStore();
  store.write("job:batch", "v2", bWon.fencingToken);
  assert.throws(() => store.write("job:batch", "v1", a.fencingToken), /Stale fencing token/);
});
