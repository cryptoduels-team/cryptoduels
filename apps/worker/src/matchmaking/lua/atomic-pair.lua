-- Atomic pair extraction + per-player cleanup + duel metadata write, with
-- dynamic rating window selection (lichess-pool-study §5).
--
-- Selection inside the window (the ONLY change to pairing logic):
--   widen = min(WIDEN_CAP, waitSec × WIDEN_RATE)
-- where waitSec is the ANCHOR's (oldest member's) time in the queue. The
-- window lives strictly inside this one queue key — one ZSET = one
-- tier+game, so the escrow boundary (stake) cannot be crossed by
-- construction. The ZSET score stays the FIFO-ordered joinedAt; the rating
-- is read from the player hash (HGET rating; missing → 1500 fallback,
-- "no history yet"), never from the score.
--   WIDEN_CAP = 0 → kill switch: the window check is skipped entirely and
--   selection is today's pure-FIFO ZPOPMIN-2, observably identical.
--   Otherwise: pop the anchor (ZPOPMIN 1), widen, then scan up to K oldest
--   candidates (ZRANGE 0 K-1 WITHSCORES) for the first rating within the
--   window — the anchor's wait drives the window, never the newcomer's
--   (lichess min(missBonus(a), missBonus(b))). Special caps (lichess §5.4):
--   anchor rating < 1000 → widen ≤ 100; anchor with ≥ 2 queue:timeout in the
--   24 h counter key → widen ≤ 150. If no candidate fits, the anchor is
--   re-added with its original score and the script returns empty — the same
--   pattern as the 1-member case (safe to call every tick).
--
-- Pops the two entries from the queue sorted set, atomically marks both as
-- "in duel", deletes their per-player metadata hash, and writes the
-- partner/tier/gameType into each player's duel hash. ALL operations run in
-- a single Redis script execution: no other client can interleave between
-- them, eliminating the Lua+JS-pipeline split that caused the production
-- desync (PLAYER_KEY surviving a sorted-set pop because the non-atomic
-- post-pop pipeline failed; see bugfix/atomic-pair-atomicity). Note: Redis
-- Lua does NOT roll back on mid-script errors (e.g. OOM after a ZPOPMIN
-- succeeds) — same guarantee as atomicAddPlayer / atomicClearDuel in this
-- module. The candidate scan (≤ K ZSCORE-free HGETs + one ZRANGE + one ZREM)
-- runs in the same execution, so a concurrent tick or worker instance can
-- never observe or steal a half-selected pair.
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
-- ARGV[8] = now in ms (the sweep score base and the waitSec reference)
-- ARGV[9] = widen rate in rating points per second of anchor wait
-- ARGV[10] = widen cap in rating points (0 = kill switch → pure FIFO)
-- ARGV[11] = candidate batch K (max members scanned per attempt)
-- ARGV[12] = timeout counter key prefix (24 h bad-behavior counter)
--
-- Returns: [addr1, score1, addr2, score2, widen, anchorRating, mateRating]
-- (the last three are pairing telemetry — 0 on the kill-switch path) or an
-- empty array.
--
-- Note on dynamic keys: PLAYER_KEY, DUEL_KEY and the timeout counter are
-- derived from ARGV (prefix concatenated with the popped address). This
-- mirrors the existing pattern in ATOMIC_CLEAR_DUEL_LUA and is acceptable
-- on single-node Redis (Railway). Redis Cluster would require KEYS
-- declarations for slot routing — out of scope here (the project runs
-- single-node).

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
local widenRate  = tonumber(ARGV[9]) or 0
local widenCap   = tonumber(ARGV[10]) or 0
local batchK     = tonumber(ARGV[11]) or 32
local timeoutPfx = ARGV[12]

if batchK < 1 then
  batchK = 1
end

-- v1 constants — lichess-pool-study §5.4 (patterns and numbers described
-- there; no lila code is copied).
local RATING_FALLBACK      = 1500 -- missing rating = no history yet
local LOW_RATING_THRESHOLD = 1000 -- anchors below ELO-1000 get a narrow cap
local LOW_RATING_CAP       = 100
local BAD_BEHAVIOR_MIN     = 2    -- queue:timeout hits in the 24 h window
local BAD_BEHAVIOR_CAP     = 150

local function ratingOf(addr)
  local r = tonumber(redis.call('HGET', playerPfx .. addr, 'rating'))
  return r or RATING_FALLBACK
end

local pair
local telemetry = { 0, 0, 0 }

if widenCap == 0 then
  -- Kill switch: byte-for-byte today's pure-FIFO selection.
  pair = redis.call('ZPOPMIN', queueKey, 2)
  if #pair < 4 then
    if #pair == 2 then
      redis.call('ZADD', queueKey, pair[2], pair[1])
    end
    return {}
  end
else
  local anchor = redis.call('ZPOPMIN', queueKey, 1)
  if #anchor < 2 then
    return {}
  end
  local anchorAddr   = anchor[1]
  local anchorScore  = tonumber(anchor[2])
  local anchorRating = ratingOf(anchorAddr)

  local waitSec = (nowMs - anchorScore) / 1000
  if waitSec < 0 then
    waitSec = 0
  end
  local widen = math.min(widenCap, waitSec * widenRate)
  if anchorRating < LOW_RATING_THRESHOLD then
    widen = math.min(widen, LOW_RATING_CAP)
  end
  local timeouts = tonumber(redis.call('GET', timeoutPfx .. anchorAddr)) or 0
  if timeouts >= BAD_BEHAVIOR_MIN then
    widen = math.min(widen, BAD_BEHAVIOR_CAP)
  end

  -- The anchor is already popped, so ZRANGE returns the members still
  -- waiting, oldest first. The window NEVER leaves this ZSET: the
  -- candidates are literally the members of this one key (tier+game).
  local candidates = redis.call('ZRANGE', queueKey, 0, batchK - 1, 'WITHSCORES')
  for i = 1, #candidates, 2 do
    local mateAddr = candidates[i]
    local mateRating = ratingOf(mateAddr)
    if math.abs(mateRating - anchorRating) <= widen then
      redis.call('ZREM', queueKey, mateAddr)
      pair = { anchorAddr, tostring(anchorScore), mateAddr, candidates[i + 1] }
      telemetry = { widen, anchorRating, mateRating }
      break
    end
  end
  if not pair then
    -- Nobody in the window: re-enqueue the anchor at its original score.
    redis.call('ZADD', queueKey, anchorScore, anchorAddr)
    return {}
  end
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
-- Scores are ascending in `pair` on both selection paths (the anchor is the
-- oldest member), so addr1 waited longer: that ordering is the FIFO tiebreak
-- and it is free here.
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

return { pair[1], pair[2], pair[3], pair[4], telemetry[1], telemetry[2], telemetry[3] }
