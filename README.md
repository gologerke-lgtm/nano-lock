# NanoLock — Zero-Dependency Node.js Distributed Lease & Fencing Token Engine

A distributed lease manager and fencing-token storage guard in pure Node.js featuring TTL-bounded mutual exclusion, owner-verified lease renewal/release, and strictly monotonic fencing tokens to prevent split-brain writes.

## Architecture & Modules
- **Lease Manager & Fencing Guard (`lock.js`)**: `DistributedLockManager` with injectable monotonic clock and `FencedResourceStore` rejecting stale-token mutations.
- **Automated Regression Suite (`lock.test.js`)**: `node:test` verification covering lock contention, TTL expiration, lease renewal, and split-brain fencing rejection.
