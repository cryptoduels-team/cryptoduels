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
-- ARGV[2] = disconnect flag ("1" = save grace period, "0" = voluntary leave)
-- ARGV[3] = tierId
-- ARGV[4] = gameType ("instant" for instant games, numeric string otherwise)
-- ARGV[5] = joinedAt timestamp
-- ARGV[6] = grace TTL in seconds (GRACE_PERIOD_SECONDS)
--
-- The ARGV order here mirrors the TypeScript call exactly. It used to differ in
-- two ways at once, and both killed the grace window in production:
--
--   1. the script read six ARGV slots while the caller passed five, so
--      `graceTtl = tonumber(ARGV[6])` was nil and SETEX errored on every
--      disconnect;
--   2. every slot after ARGV[1] was shifted, so `disconnect = tonumber(ARGV[5])`
--      read the joinedAt timestamp and could never equal 1.
--
-- A disconnecting player therefore never got a grace window and lost their FIFO
-- position. A hand-written fake implemented the TypeScript order, so no test
-- could see it; the wire tier did.
--
-- Returns: number of keys deleted/modified (1-2 for non-disconnect; 2-3 for
-- disconnect). The grace key is only SET on disconnect=true — on disconnect=false
-- it is NOT touched (the original pipeline-based code never DELed on voluntary leave).

local queueKey   = KEYS[1]
local playerKey  = KEYS[2]
local graceKey   = KEYS[3]
local addr       = ARGV[1]
local disconnect = ARGV[2]
local tierId     = ARGV[3]
local gameType   = ARGV[4]
local joinedAt   = ARGV[5]
local graceTtl   = tonumber(ARGV[6])

-- Remove from the queue sorted set.
local removed = redis.call('ZREM', queueKey, addr)

-- Delete the player hash (if it exists).
removed = removed + redis.call('DEL', playerKey)

if disconnect == '1' then
  -- Grace period: save player's original position so they can restore it
  -- on reconnect within the TTL window.
  -- Instant games have no numeric gameType. Encode JSON null explicitly:
  -- omitting the field makes the parser reject the record and the player loses
  -- the grace window (measured on a real server).
  local gt = gameType == 'instant' and cjson.null or tonumber(gameType)
  local graceData = cjson.encode({
    tierId  = tonumber(tierId),
    gameType = gt,
    joinedAt = tonumber(joinedAt),
  })
  redis.call('SETEX', graceKey, graceTtl, graceData)
  removed = removed + 1
end

return removed
