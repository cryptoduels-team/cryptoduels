-- Atomic removePlayer — ZREM queue + DEL player hash + optional grace period.
--
-- Replaces the previous non-atomic pipeline (ZREM → DEL player → SET grace)
-- that could leave stale PLAYER_KEY or orphaned queue entries on partial
-- failure. When a worker crashes mid-pipeline, the sorted set entry
-- disappears but the PLAYER_KEY survives — isInQueue keeps returning true
-- and the player is locked out of rejoining.
--
-- All operations execute in a single Redis script: no JS step can run
-- between them, and there is no way for a client to observe a half-applied
-- state.
--
-- KEYS[1] = queue sorted set key (e.g., "mm:queue:1:0")
-- KEYS[2] = player hash key (e.g., "mm:player:0x...")
-- KEYS[3] = grace key (e.g., "mm:grace:0x...")
-- ARGV[1] = address
-- ARGV[2] = tierId
-- ARGV[3] = gameType ("instant" for instant games, numeric string otherwise)
-- ARGV[4] = joinedAt timestamp
-- ARGV[5] = "1" if disconnect (SET grace with TTL), "0" if voluntary (no-op)
-- ARGV[6] = graceTtl (seconds, only meaningful when disconnect=1)
--
-- Returns: number of keys deleted/modified (1-2 for non-disconnect; 2-3 for
-- disconnect). The grace key is only SET on disconnect=true — on disconnect=false
-- it is NOT touched (the original pipeline-based code never DELed on voluntary leave).

local queueKey   = KEYS[1]
local playerKey  = KEYS[2]
local graceKey   = KEYS[3]
local addr       = ARGV[1]
local tierId     = ARGV[2]
local gameType   = ARGV[3]
local joinedAt   = ARGV[4]
local disconnect = tonumber(ARGV[5])
local graceTtl   = tonumber(ARGV[6])

-- Remove from the queue sorted set.
local removed = redis.call('ZREM', queueKey, addr)

-- Delete the player hash (if it exists).
removed = removed + redis.call('DEL', playerKey)

if disconnect == 1 then
  -- Grace period: save player's original position so they can restore it
  -- on reconnect within the TTL window.
  local gt = gameType == 'instant' and nil or tonumber(gameType)
  local graceData = cjson.encode({
    tierId  = tonumber(tierId),
    gameType = gt,
    joinedAt = tonumber(joinedAt),
  })
  redis.call('SETEX', graceKey, graceTtl, graceData)
  removed = removed + 1
end

return removed
