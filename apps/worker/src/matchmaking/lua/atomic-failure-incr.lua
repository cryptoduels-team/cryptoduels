-- Atomic failure increment with sliding-window TTL.
--
-- Fixes F2: INCR + EXPIRE in one round-trip, preventing crash windows
-- where a TTL-less counter could permanently disable the bot.
--
-- KEYS[1] = failure counter key
-- ARGV[1] = maxFailures (integer threshold)
-- ARGV[2] = ttlSeconds (integer — TTL re-issued on every increment)
--
-- Returns: [count, disabled]
--   count  = failure count after INCR
--   disabled = 1 if count >= maxFailures, 0 otherwise

local count = redis.call('INCR', KEYS[1])
redis.call('EXPIRE', KEYS[1], tonumber(ARGV[2]))
local disabled = count >= tonumber(ARGV[1]) and 1 or 0
return {count, disabled}