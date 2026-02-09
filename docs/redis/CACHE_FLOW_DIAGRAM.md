# Redis Cache System - Complete Data & Control Flow

## Table of Contents

1. [System Architecture Overview](#system-architecture-overview)
2. [Cache Hit Flow (Fast Path)](#cache-hit-flow-fast-path)
3. [Cache Miss Flow (Slow Path)](#cache-miss-flow-slow-path)
4. [Two-Tier Caching Mechanism](#two-tier-caching-mechanism)
5. [Security Layer Flow](#security-layer-flow)
6. [Circuit Breaker Mechanism](#circuit-breaker-mechanism)
7. [Invalidation Flow](#invalidation-flow)
8. [Complete Request Lifecycle](#complete-request-lifecycle)

---

## System Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────────┐
│                          CLIENT REQUEST                                  │
└────────────────────────────────┬────────────────────────────────────────┘
                                 │
                                 ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                        DJANGO VIEW LAYER                                 │
│  ┌─────────────────────────────────────────────────────────────────┐   │
│  │  API Endpoint (e.g., /api/shows/123/episodes/)                  │   │
│  │  - Decorated with @cache_api_response                           │   │
│  │  - TTL: 600s (10 minutes)                                      │   │
│  └──────────────────────────┬──────────────────────────────────────┘   │
└─────────────────────────────┼────────────────────────────────────────────┘
                              │
                              ▼
              ┌───────────────────────────────┐
              │   TIER 1: API CACHE CHECK     │
              │   (cache_api_response)        │
              └───────┬───────────────┬───────┘
                      │               │
                HIT   │               │  MISS
                      │               │
                      ▼               ▼
              ┌───────────┐   ┌─────────────────────────┐
              │  RETURN   │   │  Execute View Logic     │
              │  CACHED   │   │                         │
              │  RESPONSE │   │  ┌─────────────────────┐│
              │  (5ms)    │   │  │ Service Layer Call  ││
              └───────────┘   │  │ (e.g., get_episodes)││
                              │  └──────────┬──────────┘│
                              └─────────────┼───────────┘
                                           │
                                           ▼
                          ┌────────────────────────────────┐
                          │  TIER 2: SERVICE CACHE CHECK   │
                          │  (BaseCacheService)            │
                          └──────┬──────────────┬──────────┘
                                 │              │
                           HIT   │              │  MISS
                                 │              │
                                 ▼              ▼
                         ┌───────────┐  ┌──────────────┐
                         │  RETURN   │  │  Query DB    │
                         │  CACHED   │  │  Serialize   │
                         │  DATA     │  │  Cache Data  │
                         │  (20ms)   │  │  Return      │
                         └───────────┘  │  (200-500ms) │
                                       └──────────────┘

┌─────────────────────────────────────────────────────────────────────────┐
│                      REDIS (Central State Store)                         │
│  ┌────────────────┐ ┌─────────────────┐ ┌──────────────────────────┐  │
│  │ Cache Data     │ │ Circuit Breaker │ │ Rate Limit Counters      │  │
│  │ - Episodes     │ │ State           │ │ - Per user/operation     │  │
│  │ - Balances     │ │ - Failure count │ │ - Audit logs             │  │
│  │ - Metadata     │ │ - Last failure  │ │                          │  │
│  └────────────────┘ └─────────────────┘ └──────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────┐
│                      POSTGRESQL (Source of Truth)                        │
│  Shows, Episodes, Users, CoinAccounts, CoinTransactions                 │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Cache Hit Flow (Fast Path)

### TIER 1: API Response Cache Hit (5ms)

```
REQUEST
   │
   ▼
┌──────────────────────────────────────────────────────┐
│ 1. @cache_api_response Decorator Intercepts          │
│    - Before view executes                            │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 2. Build Cache Key                                   │
│    Format: prod:api:endpoint:/shows/123/:v2          │
│    - Include request path                            │
│    - Hash query params (MD5, usedforsecurity=False)  │
│    - Include user_id if user-specific                │
│    - Sign key with HMAC if enabled                   │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 3. Check Circuit Breaker                             │
│    - Query: circuit_breaker:redis_cache:state        │
│    - If OPEN: Skip cache, return None (fail fast)    │
│    - If CLOSED/HALF_OPEN: Continue                   │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 4. Check Rate Limit (if enabled)                     │
│    - Query: ratelimit:cache_op:user_123              │
│    - Increment counter                               │
│    - If > threshold: Raise RateLimitExceeded         │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 5. Redis GET Operation                               │
│    cache.get('prod:api:endpoint:/shows/123/:v2')     │
│    Latency: 2-3ms                                    │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼ (HIT)
┌──────────────────────────────────────────────────────┐
│ 6. Deserialize Response                              │
│    - JSON decode (django-redis handles this)         │
│    - No encryption needed (API responses)            │
│    Latency: 1-2ms                                    │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 7. Return Cached Response                            │
│    - Status: 200 OK                                  │
│    - Body: Full JSON response                        │
│    - Headers: Content-Type, Cache-Control            │
│    TOTAL TIME: ~5ms (100x faster than DB)            │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
            RESPONSE TO CLIENT
```

### TIER 2: Service Layer Cache Hit (20ms)

```
VIEW EXECUTION
   │ (TIER 1 miss)
   ▼
┌──────────────────────────────────────────────────────┐
│ 1. Service Method Call                               │
│    content_cache.get_show_episodes(show_id=123)      │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 2. Build Cache Key                                   │
│    Format: prod:contents:show:123:episodes:v2        │
│    - Service: contents                               │
│    - Entity: show                                    │
│    - ID: 123                                         │
│    - Action: episodes                                │
│    - Version: v2                                     │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 3. Check Circuit Breaker (same as TIER 1)           │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 4. Redis GET Operation                               │
│    cache.get('prod:contents:show:123:episodes:v2')   │
│    Latency: 2-3ms                                    │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼ (HIT)
┌──────────────────────────────────────────────────────┐
│ 5. Decompress (if compressed)                        │
│    - Check if data is zlib compressed               │
│    - Decompress if needed                            │
│    Latency: 1-2ms (if compressed)                    │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 6. Deserialize + Validate                            │
│    - JSON decode                                     │
│    - DRF serializer validation (EpisodeListSerializer)│
│    Latency: 3-5ms                                    │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 7. Return to View                                    │
│    - List of episode dicts                           │
│    TOTAL TIME: ~20ms (10x faster than DB)            │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
    VIEW COMPLETES (serializes response)
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 8. Cache Response in TIER 1                          │
│    - Store full HTTP response                        │
│    - TTL: 600s                                       │
│    - Next request will be 5ms (TIER 1 hit)           │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
            RESPONSE TO CLIENT
```

---

## Cache Miss Flow (Slow Path)

### Complete Miss (Both Tiers) - Database Query Required

```
REQUEST
   │
   ▼
┌──────────────────────────────────────────────────────┐
│ 1. TIER 1 Cache Check → MISS                         │
│    - Key not found in Redis                          │
│    - Proceed to execute view logic                   │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 2. View Calls Service Layer                          │
│    episodes = content_cache.get_show_episodes(123)   │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 3. TIER 2 Cache Check → MISS                         │
│    - Key not found in Redis                          │
│    - Need to query database                          │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 4. Database Query                                    │
│    episodes = Episode.objects.filter(               │
│        show_id=123,                                  │
│        is_active=True                                │
│    ).select_related('show').order_by('episode_number')│
│    Latency: 50-200ms (depending on complexity)       │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 5. Serialize Data (DRF)                              │
│    serializer = EpisodeListSerializer(               │
│        episodes, many=True                           │
│    )                                                 │
│    data = serializer.data                            │
│    Latency: 20-50ms (100 episodes)                   │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 6. Prepare Data for Caching                          │
│    - JSON encode                                     │
│    - Compress if > 1KB (zlib level 6)                │
│    - Encryption NOT needed (not sensitive)           │
│    Latency: 5-10ms                                   │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 7. Store in TIER 2 Cache                             │
│    cache.set(                                        │
│        'prod:contents:show:123:episodes:v2',         │
│        compressed_data,                              │
│        timeout=1800  # 30 minutes                    │
│    )                                                 │
│    Latency: 3-5ms                                    │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 8. Return Data to View                               │
│    TOTAL TIME (steps 4-7): 100-300ms                 │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 9. View Completes Response                           │
│    - Build REST response                             │
│    - Add pagination, metadata                        │
│    Latency: 10-20ms                                  │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 10. Store in TIER 1 Cache                            │
│     cache.set(                                       │
│         'prod:api:endpoint:/shows/123/episodes/',    │
│         full_response,                               │
│         timeout=600  # 10 minutes                    │
│     )                                                │
│     Latency: 3-5ms                                   │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 11. Response to Client                               │
│     TOTAL TIME: 150-400ms                            │
│                                                      │
│     Next request flow:                               │
│     - Within 10 min: TIER 1 hit (5ms)                │
│     - After 10 min, within 30 min: TIER 2 hit (20ms) │
│     - After 30 min: Full cache miss again            │
└──────────────────────────────────────────────────────┘
```

---

## Two-Tier Caching Mechanism

### How Tiers Work Together

```
┌─────────────────────────────────────────────────────────────┐
│                    REQUEST TIMELINE                          │
└─────────────────────────────────────────────────────────────┘

TIME: T0 (First request - cold cache)
├─ TIER 1: MISS (no API cache)
├─ TIER 2: MISS (no service cache)
├─ Database query: 200ms
└─ Response: 200ms total
   ├─ Cache in TIER 2 (TTL: 1800s)
   └─ Cache in TIER 1 (TTL: 600s)

TIME: T0 + 30s (Second request)
├─ TIER 1: HIT ✓
└─ Response: 5ms total (40x faster!)

TIME: T0 + 700s (TIER 1 expired, but TIER 2 still valid)
├─ TIER 1: MISS (expired after 600s)
├─ TIER 2: HIT ✓
├─ View execution: 20ms
└─ Response: 25ms total
   └─ Cache in TIER 1 again (fresh 600s TTL)

TIME: T0 + 1900s (Both tiers expired)
├─ TIER 1: MISS (expired)
├─ TIER 2: MISS (expired after 1800s)
├─ Database query: 200ms
└─ Response: 200ms total
   ├─ Cache in TIER 2 (fresh 1800s TTL)
   └─ Cache in TIER 1 (fresh 600s TTL)
```

### Why Two Tiers?

```
╔════════════════════════════════════════════════════════════╗
║  TIER 1: API Response Cache (600s)                         ║
╠════════════════════════════════════════════════════════════╣
║  Advantages:                                               ║
║  ✓ Fastest possible (5ms)                                  ║
║  ✓ Zero CPU usage (no view execution)                      ║
║  ✓ Perfect for popular endpoints                           ║
║                                                            ║
║  Disadvantages:                                            ║
║  ✗ Cache entire response (less flexible)                   ║
║  ✗ Can't reuse across different endpoints                  ║
║  ✗ Invalidation must clear whole response                  ║
╚════════════════════════════════════════════════════════════╝
                               ↓
╔════════════════════════════════════════════════════════════╗
║  TIER 2: Service Layer Cache (1800s)                       ║
╠════════════════════════════════════════════════════════════╣
║  Advantages:                                               ║
║  ✓ Reusable across endpoints                               ║
║  ✓ Granular invalidation (per entity)                      ║
║  ✓ Composable (combine multiple cached datasets)           ║
║  ✓ Longer TTL (less frequent DB queries)                   ║
║                                                            ║
║  Disadvantages:                                            ║
║  ✗ Slower than TIER 1 (20ms vs 5ms)                        ║
║  ✗ Still executes view logic                               ║
╚════════════════════════════════════════════════════════════╝
```

---

## Security Layer Flow

### Encrypted Cache (User Balance Example)

```
CACHE WRITE (Storing encrypted data)
   │
   ▼
┌──────────────────────────────────────────────────────┐
│ 1. Service Gets Data from DB                         │
│    balance = CoinAccount.objects.get(user_id=123)    │
│    balance_data = {                                  │
│        'user_id': 123,                               │
│        'balance': Decimal('150.00')                  │
│    }                                                 │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 2. Serialize with DRF                                │
│    serializer = UserCoinBalanceSerializer(           │
│        balance_data                                  │
│    )                                                 │
│    json_data = serializer.data  # Validated         │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 3. JSON Encode                                       │
│    plaintext = json.dumps(json_data)                 │
│    # {"user_id": 123, "balance": "150.00", ...}      │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 4. Encrypt (if enable_encryption=True)               │
│    encryption = CacheEncryption()                    │
│    encrypted_data = encryption.encrypt(              │
│        plaintext.encode()                            │
│    )                                                 │
│    # Result: gAAAAABl_base64_encrypted_data...       │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 5. Build Signed Key                                  │
│    key = 'prod:coins:user:123:balance:v2'            │
│    if enable_signing:                                │
│        signature = hmac(key, secret_key)[:16]        │
│        signed_key = f'{key}:{signature}'             │
│    # Result: prod:coins:user:123:balance:v2:a3f8b2c9 │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 6. Log Audit Trail (if enable_audit=True)            │
│    CacheAuditLogger.log_sensitive_access(            │
│        operation='write',                            │
│        cache_key='prod:coins:user:<hashed>:...',     │
│        user_id=123,                                  │
│        success=True                                  │
│    )                                                 │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 7. Store in Redis                                    │
│    cache.set(                                        │
│        signed_key,                                   │
│        encrypted_data,                               │
│        timeout=600                                   │
│    )                                                 │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
         ┌─────────────────┐
         │  REDIS STORAGE  │
         │  Key: ...a3f8b2c9│
         │  Val: gAAAAABl..│
         └─────────────────┘

CACHE READ (Retrieving encrypted data)
   │
   ▼
┌──────────────────────────────────────────────────────┐
│ 1. Build Signed Key                                  │
│    key = 'prod:coins:user:123:balance:v2'            │
│    signed_key = f'{key}:{signature}'                 │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 2. Check Rate Limit                                  │
│    rate_limiter.check_rate_limit(                    │
│        identifier='user_123',                        │
│        operation='balance_check'                     │
│    )                                                 │
│    # Raises exception if > 100 req/60s               │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 3. Get from Redis                                    │
│    encrypted_data = cache.get(signed_key)            │
│    # Returns: gAAAAABl_base64_encrypted_data...      │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼ (HIT)
┌──────────────────────────────────────────────────────┐
│ 4. Decrypt                                           │
│    encryption = CacheEncryption()                    │
│    plaintext = encryption.decrypt(encrypted_data)    │
│    # Result: {"user_id": 123, "balance": "150.00"}   │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 5. JSON Decode + Validate                            │
│    data = json.loads(plaintext)                      │
│    serializer = UserCoinBalanceSerializer(data=data) │
│    serializer.is_valid(raise_exception=True)         │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 6. Log Audit Trail                                   │
│    CacheAuditLogger.log_sensitive_access(            │
│        operation='read',                             │
│        success=True                                  │
│    )                                                 │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
            RETURN DATA
```

---

## Circuit Breaker Mechanism

### State Machine

```
┌────────────────────────────────────────────────────────┐
│                    CLOSED (Normal)                      │
│  ┌──────────────────────────────────────────────────┐ │
│  │ Redis: circuit_breaker:redis_cache:state=closed  │ │
│  │ Redis: circuit_breaker:redis_cache:failures=0    │ │
│  └──────────────────────────────────────────────────┘ │
│                                                        │
│  Behavior:                                             │
│  - All cache operations proceed normally              │
│  - Record success → reset failure count to 0          │
│  - Record failure → increment failure count           │
└────────────────────┬───────────────────────────────────┘
                     │
                     │ failure_count >= 5
                     │
                     ▼
┌────────────────────────────────────────────────────────┐
│                    OPEN (Failing)                       │
│  ┌──────────────────────────────────────────────────┐ │
│  │ Redis: circuit_breaker:redis_cache:state=open    │ │
│  │ Redis: circuit_breaker:redis_cache:failures=5    │ │
│  │ Redis: circuit_breaker:redis_cache:last_failure  │ │
│  │        =1738840320 (unix timestamp)               │ │
│  └──────────────────────────────────────────────────┘ │
│                                                        │
│  Behavior:                                             │
│  - Immediately return None (fail fast)                │
│  - No Redis operations attempted                      │
│  - Use database fallback                              │
│  - Check if timeout passed (60s)                      │
└────────────────────┬───────────────────────────────────┘
                     │
                     │ 60 seconds elapsed
                     │
                     ▼
┌────────────────────────────────────────────────────────┐
│                 HALF_OPEN (Testing)                     │
│  ┌──────────────────────────────────────────────────┐ │
│  │ Redis: circuit_breaker:redis_cache:state=        │ │
│  │        half_open                                  │ │
│  │ Redis: circuit_breaker:redis_cache:half_open_    │ │
│  │        calls=0                                    │ │
│  └──────────────────────────────────────────────────┘ │
│                                                        │
│  Behavior:                                             │
│  - Allow limited test requests (3 max)                │
│  - If success → transition to CLOSED                  │
│  - If failure → transition back to OPEN               │
└────────────────────┬───────────┬───────────────────────┘
                     │           │
           Success   │           │  Failure
                     │           │
                     ▼           ▼
               ┌─────────┐  ┌──────┐
               │ CLOSED  │  │ OPEN │
               └─────────┘  └──────┘
```

### Request Flow with Circuit Breaker

```
REQUEST
   │
   ▼
┌──────────────────────────────────────────────────────┐
│ 1. Check Circuit Breaker State                       │
│    breaker = get_circuit_breaker("redis_cache")      │
│    state = cache.get('circuit_breaker:redis_cache:state')│
└────────────────┬─────────────────────────────────────┘
                 │
        ┌────────┴────────┐
        │                 │
   STATE=OPEN        STATE=CLOSED
        │                 │
        ▼                 ▼
    ┌───────┐      ┌──────────────┐
    │ SKIP  │      │ ATTEMPT      │
    │ CACHE │      │ CACHE        │
    │       │      │ OPERATION    │
    │ USE   │      └──────┬───────┘
    │ DB    │             │
    │ (FAST │      ┌──────┴───────┐
    │ FAIL) │      │              │
    └───┬───┘   SUCCESS        FAILURE
        │         │              │
        │         ▼              ▼
        │   ┌──────────┐   ┌───────────┐
        │   │ RECORD   │   │ RECORD    │
        │   │ SUCCESS  │   │ FAILURE   │
        │   │ failures=│   │ failures++│
        │   │ 0        │   │           │
        │   └──────────┘   └─────┬─────┘
        │                        │
        │                  failures >= 5?
        │                        │
        │                        ▼
        │                  ┌───────────┐
        │                  │ OPEN      │
        │                  │ CIRCUIT   │
        │                  └───────────┘
        │
        └──────────┬───────────────┘
                   │
                   ▼
              RETURN RESPONSE
```

### Multi-Worker Circuit Breaker (Gunicorn)

```
┌────────────────────────────────────────────────────────────┐
│                    GUNICORN MASTER                          │
└────────────────────────────────────────────────────────────┘
                           │
        ┌──────────────────┼──────────────────┐
        │                  │                  │
        ▼                  ▼                  ▼
┌────────────┐     ┌────────────┐     ┌────────────┐
│ Worker 1   │     │ Worker 2   │     │ Worker 3   │
│ PID: 1234  │     │ PID: 1235  │     │ PID: 1236  │
└─────┬──────┘     └─────┬──────┘     └─────┬──────┘
      │                  │                  │
      │ Request causes   │                  │
      │ Redis timeout    │                  │
      │                  │                  │
      ▼                  │                  │
┌──────────────────┐     │                  │
│ Worker 1:        │     │                  │
│ Record failure   │     │                  │
│ via Redis        │     │                  │
└────┬─────────────┘     │                  │
     │                   │                  │
     │ INCR circuit_breaker:redis_cache:failures  │
     │                   │                  │
     └─────────────────► ▼ ◄───────────────┘
              ┌──────────────────┐
              │  REDIS           │
              │  failures = 1    │
              └──────────────────┘
                       │
                       │
     ┌─────────────────┼─────────────────┐
     │                 │                 │
     ▼                 ▼                 ▼
  Worker 1          Worker 2          Worker 3
  fails again       fails             fails
     │                 │                 │
     └─────────────────┴─────────────────┘
                       │
                       ▼
              ┌──────────────────┐
              │  REDIS           │
              │  failures = 5    │
              │  state = OPEN    │
              └──────────────────┘
                       │
     ┌─────────────────┼─────────────────┐
     │                 │                 │
     ▼                 ▼                 ▼
  Worker 1          Worker 2          Worker 3
  Next request      Next request      Next request
  reads state       reads state       reads state
  = OPEN            = OPEN            = OPEN
     │                 │                 │
     └─────► All workers now fail fast ◄┘
             (shared state works!)
```

**Key Insight**: Without Redis-backed state, each worker would have independent failure counts (Worker 1: 2 failures, Worker 2: 1 failure, Worker 3: 0 failures), and the circuit would never open properly!

---

## Invalidation Flow

### Signal-Based Invalidation

```
MODEL CHANGE (e.g., Episode.save())
   │
   ▼
┌──────────────────────────────────────────────────────┐
│ 1. Django Signal Fired                               │
│    post_save.send(                                   │
│        sender=Episode,                               │
│        instance=episode_obj,                         │
│        created=False                                 │
│    )                                                 │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 2. Signal Handler Receives                           │
│    @receiver(post_save, sender=Episode)              │
│    def invalidate_episode_caches(sender, instance, **)│
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 3. Determine Invalidation Scope                      │
│    - Show ID: episode.show_id                        │
│    - Need to clear: show episodes list               │
│    - If created: also clear metadata (count changed) │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 4. Call Service Invalidation                         │
│    content_cache.invalidate_show_episodes(           │
│        show_id=episode.show_id                       │
│    )                                                 │
│    if created:                                       │
│        content_cache.invalidate_show_metadata(       │
│            show_id=episode.show_id                   │
│        )                                             │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 5. Build Invalidation Keys                           │
│    keys_to_delete = [                                │
│        'prod:contents:show:123:episodes:v2',         │
│        # Could also use pattern:                     │
│        # 'prod:contents:show:123:*'                  │
│    ]                                                 │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 6. Delete from Redis                                 │
│    for key in keys_to_delete:                        │
│        cache.delete(key)                             │
│    # OR pattern-based:                               │
│    # cache.delete_pattern('prod:contents:show:123:*')│
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 7. TIER 1 Auto-Invalidation                          │
│    - API response caches will naturally expire       │
│    - Or use delete_pattern for immediate clearing:   │
│      'prod:api:endpoint:/shows/123/*'                │
└────────────────┬─────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────┐
│ 8. Next Request Behavior                             │
│    - TIER 1: MISS (cleared)                          │
│    - TIER 2: MISS (cleared)                          │
│    - Queries fresh data from DB                      │
│    - Repopulates both cache tiers                    │
└──────────────────────────────────────────────────────┘
```

### Invalidation Cascade Example

```
User purchases Episode (CoinTransaction created)
   │
   ├─► Signal: post_save(CoinTransaction)
   │   └─► invalidate_user_balance(user_id)
   │       └─► DELETE: prod:coins:user:123:balance:v2
   │       └─► DELETE: prod:coins:user:123:transactions:v2
   │
   └─► Signal: post_save(UserEpisodeUnlock)
       └─► invalidate_user_progress(user_id, episode_id)
           └─► DELETE: prod:user:123:progress:*
           └─► DELETE: prod:api:endpoint:/user/progress/:*

Result:
  - User balance cache cleared (fresh on next request)
  - Transaction history cleared (shows new purchase)
  - Progress cache cleared (new unlocked episode)
  - API responses cleared (all user-specific endpoints)
```

---

## Complete Request Lifecycle

### Example: GET /api/shows/123/episodes/

```
T=0ms: REQUEST ARRIVES
│
├─► Django routing → ShowEpisodesView
│
▼
T=1ms: @cache_api_response decorator intercepts
│
├─► Build key: prod:api:endpoint:/shows/123/episodes/:v2
├─► Check circuit breaker: CLOSED ✓
├─► Check rate limit: 45/100 ✓
│
▼
T=3ms: Redis GET (TIER 1)
│
├─► cache.get('prod:api:endpoint:/shows/123/episodes/:v2')
│   └─► Result: MISS (first request)
│
▼
T=3ms: Execute View Logic
│
├─► get_object_or_404(Show, id=123)  [DB: 10ms]
├─► content_cache.get_show_episodes(show_id=123)
│   │
│   ├─► Build key: prod:contents:show:123:episodes:v2
│   ├─► Check circuit breaker: CLOSED ✓
│   ├─► Redis GET (TIER 2)
│   │   └─► Result: MISS (first request)
│   │
│   ├─► Database query [50ms]:
│   │   Episode.objects.filter(show_id=123, is_active=True)
│   │
│   ├─► Serialize with EpisodeListSerializer [30ms]
│   │
│   ├─► Compress data (zlib level 6) [5ms]
│   │   └─► 45KB → 13KB (71% reduction)
│   │
│   └─► Redis SET [3ms]:
│       cache.set(key, compressed_data, timeout=1800)
│
├─► Build REST response [10ms]
│
▼
T=111ms: Cache TIER 1 Response
│
├─► Redis SET [3ms]:
│   cache.set(
│       'prod:api:endpoint:/shows/123/episodes/:v2',
│       full_response,
│       timeout=600
│   )
│
▼
T=114ms: RETURN RESPONSE
└─► Status: 200 OK
    Body: {"count": 24, "results": [...]}
    Time: 114ms

═══════════════════════════════════════════════════════════

T=120s: SECOND REQUEST (TIER 1 cached)
│
▼
T=1ms: @cache_api_response decorator
│
├─► Build key: prod:api:endpoint:/shows/123/episodes/:v2
├─► Check circuit breaker: CLOSED ✓
│
▼
T=3ms: Redis GET (TIER 1)
│
├─► cache.get('prod:api:endpoint:/shows/123/episodes/:v2')
│   └─► Result: HIT ✓
│
├─► Deserialize JSON [1ms]
│
▼
T=5ms: RETURN RESPONSE
└─► Status: 200 OK (from cache)
    Time: 5ms (23x faster!)

═══════════════════════════════════════════════════════════

T=650s: THIRD REQUEST (TIER 1 expired, TIER 2 still valid)
│
▼
T=1ms: @cache_api_response decorator
│
├─► Redis GET (TIER 1): MISS (expired at T=600s)
│
▼
T=3ms: Execute View (TIER 1 miss)
│
├─► content_cache.get_show_episodes(123)
│   ├─► Redis GET (TIER 2): HIT ✓ [2ms]
│   ├─► Decompress [2ms]
│   ├─► Deserialize + validate [5ms]
│   └─► Return data [9ms total]
│
├─► Build REST response [10ms]
│
├─► Cache TIER 1 [3ms]:
│   └─► Fresh 600s TTL starts
│
▼
T=25ms: RETURN RESPONSE
└─► Status: 200 OK
    Time: 25ms (5x faster than DB, 5x slower than TIER 1)

═══════════════════════════════════════════════════════════

T=2000s: FOURTH REQUEST (Both tiers expired)
│
├─► Back to full cache miss flow
├─► Query database: 100ms
├─► Repopulate TIER 2: 1800s TTL
├─► Populate TIER 1: 600s TTL
└─► Return: 114ms
```

---

## Performance Characteristics Summary

```
╔══════════════════════════════════════════════════════════╗
║               LATENCY COMPARISON                          ║
╠══════════════════════════════════════════════════════════╣
║  Cache HIT (TIER 1):        5ms     [100x faster]        ║
║  Cache HIT (TIER 2):        20ms    [10x faster]         ║
║  Cache MISS (DB):           200ms   [baseline]           ║
╠══════════════════════════════════════════════════════════╣
║  With 85% cache hit rate:                                ║
║    - 80% requests: TIER 1 (5ms)                          ║
║    - 5% requests: TIER 2 (20ms)                          ║
║    - 15% requests: DB (200ms)                            ║
║    = Average: ~20ms response time                        ║
╚══════════════════════════════════════════════════════════╝

╔══════════════════════════════════════════════════════════╗
║            DATABASE LOAD REDUCTION                        ║
╠══════════════════════════════════════════════════════════╣
║  Without cache: 1000 req/s = 1000 DB queries/s           ║
║  With cache:    1000 req/s = 150 DB queries/s            ║
║                                                          ║
║  Load reduction: 85%                                     ║
║  Queries saved: 850/s                                    ║
╚══════════════════════════════════════════════════════════╝
```

---

## Key Takeaways

1. **Two tiers work together** - TIER 1 for speed, TIER 2 for flexibility
2. **Circuit breaker prevents cascades** - Fail fast when Redis is down
3. **Redis stores shared state** - Works across multiple Gunicorn workers
4. **Security layers are optional** - Enable encryption/signing/auditing per service
5. **Signal-based invalidation is automatic** - Model changes trigger cache clearing
6. **Compression saves memory** - 60-80% reduction for JSON data
7. **Rate limiting prevents abuse** - 100 req/60s default, shared across workers
8. **Graceful degradation** - Falls back to database if cache unavailable

---
