/**
 * Smart in-memory TTL cache with hit/miss telemetry.
 * Directly implements the SWOT Strength: "Smart Caching: Cuts API calls and adds fallback resilience".
 */

class SmartCache {
  constructor(defaultTtlSec = 300) {
    this.defaultTtlMs = defaultTtlSec * 1000;
    this.store = new Map();
    this.stats = { hits: 0, misses: 0, fallbackServes: 0 };
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) {
      this.stats.misses += 1;
      return null;
    }
    if (Date.now() > entry.expiresAt) {
      return null;
    }
    this.stats.hits += 1;
    return entry.value;
  }

  getStale(key) {
    const entry = this.store.get(key);
    if (!entry) return null;
    this.stats.fallbackServes += 1;
    return entry.value;
  }

  set(key, value, ttlSec = null) {
    const ttlMs = (ttlSec != null ? ttlSec : this.defaultTtlMs / 1000) * 1000;
    this.store.set(key, {
      value,
      storedAt: Date.now(),
      expiresAt: Date.now() + ttlMs,
    });
  }

  getStats() {
    const total = this.stats.hits + this.stats.misses;
    return {
      entries: this.store.size,
      hits: this.stats.hits,
      misses: this.stats.misses,
      fallbackServes: this.stats.fallbackServes,
      hitRatePct: total > 0 ? Math.round((this.stats.hits / total) * 100) : 0,
    };
  }
}

const ttl = Number(process.env.CACHE_TTL_SECONDS || 300);
module.exports = new SmartCache(ttl);
