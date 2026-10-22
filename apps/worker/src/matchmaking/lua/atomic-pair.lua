-- Atomic pair extraction + per-player cleanup + duel metadata write.
--
-- Pops the two oldest entries from the queue sorted set (lowest score =
-- earliest joinedAt timestamp), atomically marks both as "in duel", deletes
-- their per-player metadata hash, and writes the partner/tier/gameType into
-- each player's duel hash. ALL operations run in a single Redis script
-- execution: no other client can interleave between them, eliminating the
-- Lua+JS-pipeline split that caused the production desync (PLAYER_KEY
-- surviving a sorted-set pop because the non-atomic post-pop pipeline failed;
-- see bugfix/atomic-pair-atomicity). Note: Redis Lua does NOT roll back on
-- mid-script errors (e.g. OOM after a ZPOPMIN succeeds) — same guarantee as
-- atomicAddPlayer / atomicClearDuel in this module.
--
-- If fewer than 2 entries exist, the (single) popped entry is re-added and
-- the script returns an empty array — safe to call repeatedly.
--
-- KEYS[1] = queue sorted set key (e.g., "mm:queue:1:0")
-- KEYS[2] = inDuel set key (e.g., "mm:induel")
-- ARGV[1] = tierId (stringified number)
-- ARGV[2] = gameType (stringified — "instant" sentinel for undefined, else numeric string)
-- ARGV[3] = playerKey prefix (e.g., "mm:player:")
-- ARGV[4] = duelKey prefix (e.g., "mm:duel:")
-- ARGV[5] = pendingKey prefix (e.g., "mm:pending:") — the commit proposal
-- ARGV[6] = pending TTL in ms
-- ARGV[7] = pending sweep sorted set key (e.g., "mm:pending:sweep")
-- ARGV[8] = now in ms (the sweep score base)
--
-- Returns: [addr1, score1, addr2, score2] or empty array.
--
-- Note on dynamic keys: PLAYER_KEY and DUEL_KEY are derived from ARGV (prefix
-- concatenated with the popped address). This mirrors the existing pattern in
-- ATOMIC_CLEAR_DUEL_LUA and is acceptable on single-node Redis (Railway).
-- Redis Cluster would require KEYS declarations for slot routing — out of
-- scope here (the project runs single-node).

local queueKey   = KEYS[1]
local induelKey  = KEYS[2]
local tierId     = ARGV[1]
local gameType   = ARGV[2]
local playerPfx  = ARGV[3]
local duelPfx    = ARGV[4]
local pendingPfx = ARGV[5]
local pendingTtl = tonumber(ARGV[6])
local sweepKey   = ARGV[7]
local nowMs      = tonumber(ARGV[8])

local pair = redis.call('ZPOPMIN', queueKey, 2)

if #pair < 4 then
  if #pair == 2 then
    redis.call('ZADD', queueKey, pair[2], pair[1])
  end
  return {}
end

local addr1 = pair[1]
local addr2 = pair[3]

redis.call('SADD', induelKey, addr1, addr2)
redis.call('DEL', playerPfx .. addr1)
redis.call('DEL', playerPfx .. addr2)
redis.call('HSET', duelPfx .. addr1, 'partner', addr2, 'tierId', tierId, 'gameType', gameType)
redis.call('HSET', duelPfx .. addr2, 'partner', addr1, 'tierId', tierId, 'gameType', gameType)

-- Commit proposal, written in the same atomic step as the extraction. A player
-- can therefore never be popped from the queue without a proposal, and can
-- never hold two: the pop already guarantees they left exactly one queue.
-- ZPOPMIN returns the lowest scores first, so addr1 waited longer: that
-- ordering is the FIFO tiebreak and it is free here.
redis.call('HSET', pendingPfx .. addr1, 'partner', addr2, 'tierId', tierId, 'gameType', gameType, 'role', 'creator', 'roleSince', pair[2])
redis.call('PEXPIRE', pendingPfx .. addr1, pendingTtl)
redis.call('HSET', pendingPfx .. addr2, 'partner', addr1, 'tierId', tierId, 'gameType', gameType, 'role', 'joiner', 'roleSince', pair[4])
redis.call('PEXPIRE', pendingPfx .. addr2, pendingTtl)

-- Sweep index: the TTL alone would erase the proposal and leave the player
-- marked in-duel with no duel. This entry survives exactly as long as the
-- proposal and lets a sweeper undo the pairing in one pass, restoring the FIFO
-- position stored as roleSince.
local expiresAt = nowMs + pendingTtl
redis.call('ZADD', sweepKey, expiresAt, addr1 .. ':' .. addr2 .. ':' .. tierId .. ':' .. gameType .. ':' .. pair[2] .. ':' .. pair[4])

return pair
