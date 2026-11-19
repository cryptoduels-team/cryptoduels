/** GCRA Lua script for the rate-limit gateway.
 *
 * Own module so the script is addressable by name (the unit test pins the
 * PEXPIRE contract on this source) and rate-limit-gateway.ts stays under
 * the 400-LoC file-size gate.
 */

export const GCRA_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local period = tonumber(ARGV[3])  -- gcraPeriodMs(): ceil(windowMs/limit), in ms
local theta = tonumber(ARGV[4])   -- windowMs

local last_t = tonumber(redis.call('HGET', key, 't'))
local counter = tonumber(redis.call('HGET', key, 'c'))

if last_t == nil then
  -- First request: initialise (counter=0 so first request adds period, leaving
  -- limit-1 slots)
  last_t = now
  counter = 0
else
  -- Drift counter back by elapsed time; a full idle window returns the
  -- bucket to FULL (counter 0), never to period (which would cost the
  -- caller one slot after every idle period).
  local dt = now - last_t
  if dt < 0 then dt = 0 end
  counter = counter - dt
  if counter < 0 then counter = 0 end
  last_t = now
end

-- Check if this request is allowed
-- GCRA: allowed only if the next request would still fit within theta
local allowed = 0
local remaining = 0
local retryAfterMs = 0

if counter + period <= theta then
  counter = counter + period
  allowed = 1
end

if counter > theta then
  remaining = 0
  retryAfterMs = math.floor(now + (counter - theta))
else
  remaining = math.floor((theta - counter) / period)
  if remaining > limit then
    remaining = limit
  end
  retryAfterMs = math.floor(now + period)
end

-- Store state
redis.call('HSET', key, 't', tostring(last_t))
redis.call('HSET', key, 'c', tostring(counter))

-- Expire the counter with the GCRA window (REDIS-KEYSPACE.md §3.5: TTL =
-- window). Refreshed atomically on every call; after a full idle window the
-- counter has decayed to 0, so an expired key behaves exactly like fresh
-- initial state.
redis.call('PEXPIRE', key, theta)

return {allowed, remaining, tostring(retryAfterMs)}
`;
