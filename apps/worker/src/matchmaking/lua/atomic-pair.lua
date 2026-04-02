-- Atomic pair extraction from a Redis sorted set.
--
-- Pops the two oldest entries (lowest score = earliest joinedAt timestamp)
-- and atomically marks both as "in duel" in a separate set.
--
-- If fewer than 2 entries exist, nothing is modified (safe to call repeatedly).
--
-- KEYS[1] = queue sorted set key (e.g., "mm:queue:1:0")
-- KEYS[2] = inDuel set key (e.g., "mm:induel")
--
-- Returns: [addr1, score1, addr2, score2] or empty array

local pair = redis.call('ZPOPMIN', KEYS[1], 2)

if #pair < 4 then
  -- Fewer than 2 entries — re-add the single entry if popped
  if #pair == 2 then
    redis.call('ZADD', KEYS[1], pair[2], pair[1])
  end
  return {}
end

-- Mark both players as in-duel atomically
redis.call('SADD', KEYS[2], pair[1], pair[3])

return pair
