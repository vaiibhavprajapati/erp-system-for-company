import time
from collections import defaultdict, deque
from typing import Deque, Dict
from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse

from app.core.config import get_settings

settings = get_settings()


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Sliding-window rate limiter using Redis if available, falling back to process memory."""

    def __init__(self, app, requests_per_minute: int = settings.RATE_LIMIT_PER_MINUTE):
        super().__init__(app)
        self.rpm = requests_per_minute
        self._memory_windows: Dict[str, Deque[float]] = defaultdict(deque)
        self._redis = None
        try:
            import redis
            client = redis.Redis.from_url(settings.REDIS_URL, socket_connect_timeout=0.3, socket_timeout=0.3)
            client.ping()
            self._redis = client
        except Exception:
            self._redis = None

    async def dispatch(self, request: Request, call_next) -> Response:
        if request.url.path in ("/health", "/docs", "/openapi.json"):
            return await call_next(request)

        client_ip = request.client.host if request.client else "unknown"
        key = f"rl:{client_ip}"
        now = time.time()

        allowed = True
        remaining = self.rpm

        if self._redis is not None:
            try:
                pipe = self._redis.pipeline()
                window_start = now - 60.0
                pipe.zremrangebyscore(key, 0, window_start)
                pipe.zadd(key, {f"{now}": now})
                pipe.zcard(key)
                pipe.expire(key, 60)
                _, _, count, _ = pipe.execute()
                remaining = max(0, self.rpm - int(count))
                if int(count) > self.rpm:
                    allowed = False
            except Exception:
                self._redis = None

        if self._redis is None:
            dq = self._memory_windows[key]
            while dq and dq[0] < now - 60.0:
                dq.popleft()
            dq.append(now)
            remaining = max(0, self.rpm - len(dq))
            if len(dq) > self.rpm:
                allowed = False

        if not allowed:
            return JSONResponse(
                status_code=429,
                content={"detail": "Rate limit exceeded. Please retry after a short pause."},
                headers={"Retry-After": "60"},
            )

        response = await call_next(request)
        response.headers["X-RateLimit-Limit"] = str(self.rpm)
        response.headers["X-RateLimit-Remaining"] = str(remaining)
        return response
