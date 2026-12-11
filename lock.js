class DistributedLockManager {
  constructor({ now = () => Date.now() } = {}) {
    this.now = now;
    this.leases = new Map(); // resource -> { owner, expiresAt, fencingToken }
    this.nextToken = 0;
  }

  acquire(resource, owner, ttlMs = 5000) {
    const currentMs = this.now();
    const existing = this.leases.get(resource);

    if (existing && existing.expiresAt > currentMs) {
      if (existing.owner === owner) {
        existing.expiresAt = currentMs + ttlMs;
        return { acquired: true, fencingToken: existing.fencingToken, expiresAt: existing.expiresAt };
      }
      return { acquired: false, holder: existing.owner, retryAfterMs: existing.expiresAt - currentMs };
    }

    this.nextToken += 1;
    const lease = {
      owner,
      expiresAt: currentMs + ttlMs,
      fencingToken: this.nextToken,
    };
    this.leases.set(resource, lease);
    return { acquired: true, fencingToken: lease.fencingToken, expiresAt: lease.expiresAt };
  }

  renew(resource, owner, ttlMs = 5000) {
    const currentMs = this.now();
    const existing = this.leases.get(resource);
    if (!existing || existing.expiresAt <= currentMs || existing.owner !== owner) {
      return { renewed: false };
    }
    existing.expiresAt = currentMs + ttlMs;
    return { renewed: true, fencingToken: existing.fencingToken, expiresAt: existing.expiresAt };
  }

  release(resource, owner) {
    const currentMs = this.now();
    const existing = this.leases.get(resource);
    if (!existing || existing.expiresAt <= currentMs || existing.owner !== owner) {
      return false;
    }
    this.leases.delete(resource);
    return true;
  }
}

class FencedResourceStore {
  constructor() {
    this.data = new Map(); // resource -> { value, lastToken }
  }

  write(resource, value, fencingToken) {
    const prev = this.data.get(resource);
    if (prev && fencingToken < prev.lastToken) {
      throw new Error(
        `Stale fencing token ${fencingToken} rejected for "${resource}" (latest is ${prev.lastToken})`
      );
    }
    this.data.set(resource, { value, lastToken: fencingToken });
    return true;
  }
}

if (require.main === module) {
  let clock = 1000;
  const locks = new DistributedLockManager({ now: () => clock });
  const storage = new FencedResourceStore();

  const lease1 = locks.acquire("db:primary", "worker-1", 2000);
  console.log("Worker-1 acquired lease:", lease1);

  // Worker-1 pauses (GC stall) past TTL; Worker-2 acquires higher fencing token
  clock += 2500;
  const lease2 = locks.acquire("db:primary", "worker-2", 2000);
  console.log("Worker-2 acquired lease after TTL:", lease2);

  storage.write("db:primary", "state-from-worker-2", lease2.fencingToken);

  try {
    storage.write("db:primary", "stale-state-from-worker-1", lease1.fencingToken);
  } catch (err) {
    console.log("Storage prevented split-brain write:", err.message);
  }
}

module.exports = { DistributedLockManager, FencedResourceStore };
