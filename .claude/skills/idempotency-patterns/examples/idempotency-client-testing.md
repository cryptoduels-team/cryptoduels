# Idempotency Examples — Client, Cleanup & Testing

> **Nota CryptoDuels (2026-05-01)**: Los ejemplos aquí están en Python (FastAPI/SQLAlchemy/Kafka) como referencia conceptual. El stack del proyecto es TypeScript (worker en Node con `ioredis` + `ws`, frontend Next.js + viem). Al portar código: ver `SKILL.md` para los patterns ya adaptados al stack TS (Redis SETNX con `ioredis`, WS dedup con correlationId, viem 2.x `nonceManager`).

## Client-Side Retry with Idempotency

```python
import httpx
import uuid
from tenacity import retry, stop_after_attempt, wait_exponential


class IdempotentClient:
    """HTTP client with automatic idempotency key handling."""

    def __init__(self, base_url: str):
        self.client = httpx.AsyncClient(base_url=base_url)

    @retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=0.5, min=0.5, max=10),
        reraise=True,
    )
    async def post_idempotent(
        self,
        path: str,
        json: dict,
        idempotency_key: str | None = None,
    ) -> httpx.Response:
        """
        POST with idempotency key.

        Args:
            path: API endpoint path
            json: Request body
            idempotency_key: Optional key (auto-generated if not provided)

        Returns:
            Response from server (may be replayed)
        """
        key = idempotency_key or str(uuid.uuid4())

        response = await self.client.post(
            path,
            json=json,
            headers={"Idempotency-Key": key},
        )

        # Don't retry client errors (4xx)
        if 400 <= response.status_code < 500:
            response.raise_for_status()

        return response

    async def create_payment(self, amount: int, currency: str) -> dict:
        """Create payment with idempotency protection."""
        # Use deterministic key based on content
        key = hashlib.sha256(
            f"payment:{amount}:{currency}:{datetime.now().date()}".encode()
        ).hexdigest()

        response = await self.post_idempotent(
            "/api/payments",
            json={"amount": amount, "currency": currency},
            idempotency_key=key,
        )

        return response.json()


# Usage
async def main():
    client = IdempotentClient("https://api.example.com")

    # Safe to retry - same key prevents duplicate
    payment = await client.create_payment(amount=1000, currency="USD")

    # Check if it was a replay
    if payment.get("_replayed"):
        print("Payment was already processed")
    else:
        print(f"New payment created: {payment['id']}")
```

## Cleanup Job for Expired Records

```python
import asyncio
from datetime import UTC, datetime, timedelta


async def cleanup_expired_idempotency_records(
    db: AsyncSession,
    retention_days: int = 7,
    batch_size: int = 1000,
):
    """
    Delete expired idempotency records in batches.

    Run this as a scheduled job (e.g., daily).
    """
    cutoff = datetime.now(UTC) - timedelta(days=retention_days)
    total_deleted = 0

    while True:
        # Delete in batches to avoid long locks
        result = await db.execute(
            text("""
                DELETE FROM idempotency_records
                WHERE id IN (
                    SELECT id FROM idempotency_records
                    WHERE expires_at < :cutoff
                    LIMIT :batch_size
                )
            """),
            {"cutoff": cutoff, "batch_size": batch_size},
        )
        await db.commit()

        deleted = result.rowcount
        total_deleted += deleted

        if deleted < batch_size:
            break

        # Small delay to reduce database load
        await asyncio.sleep(0.1)

    return total_deleted


# Redis cleanup (handled by TTL, but can force cleanup)
async def cleanup_redis_idempotency_keys(redis_client, pattern: str = "idem:*"):
    """Scan and delete expired keys (if TTL not working)."""
    cursor = 0
    deleted = 0

    while True:
        cursor, keys = await redis_client.scan(cursor, match=pattern, count=100)

        for key in keys:
            ttl = await redis_client.ttl(key)
            if ttl == -1:  # No TTL set
                await redis_client.delete(key)
                deleted += 1

        if cursor == 0:
            break

    return deleted
```

## Testing Idempotency

```python
import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_idempotent_request_returns_same_response():
    """Same idempotency key returns cached response."""
    async with AsyncClient(app=app, base_url="http://test") as client:
        idempotency_key = str(uuid.uuid4())

        # First request
        response1 = await client.post(
            "/api/orders",
            json={"product": "widget", "quantity": 1},
            headers={"Idempotency-Key": idempotency_key},
        )
        assert response1.status_code == 201
        order_id = response1.json()["order_id"]

        # Second request with same key
        response2 = await client.post(
            "/api/orders",
            json={"product": "widget", "quantity": 1},
            headers={"Idempotency-Key": idempotency_key},
        )
        assert response2.status_code == 201
        assert response2.json()["order_id"] == order_id
        assert response2.headers.get("Idempotent-Replayed") == "true"


@pytest.mark.asyncio
async def test_different_keys_process_independently():
    """Different idempotency keys process as separate requests."""
    async with AsyncClient(app=app, base_url="http://test") as client:
        response1 = await client.post(
            "/api/orders",
            json={"product": "widget", "quantity": 1},
            headers={"Idempotency-Key": str(uuid.uuid4())},
        )
        response2 = await client.post(
            "/api/orders",
            json={"product": "widget", "quantity": 1},
            headers={"Idempotency-Key": str(uuid.uuid4())},
        )

        assert response1.json()["order_id"] != response2.json()["order_id"]


@pytest.mark.asyncio
async def test_mismatched_body_rejected():
    """Reusing key with different body is rejected."""
    async with AsyncClient(app=app, base_url="http://test") as client:
        idempotency_key = str(uuid.uuid4())

        await client.post(
            "/api/orders",
            json={"product": "widget", "quantity": 1},
            headers={"Idempotency-Key": idempotency_key},
        )

        response = await client.post(
            "/api/orders",
            json={"product": "gadget", "quantity": 2},  # Different body!
            headers={"Idempotency-Key": idempotency_key},
        )

        assert response.status_code == 422
        assert "different request body" in response.json()["detail"]
```
