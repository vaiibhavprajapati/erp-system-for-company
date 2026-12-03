import os
import uuid
from pathlib import Path
from typing import Optional

from app.core.config import get_settings

settings = get_settings()


class StorageService:
    """S3-compatible object storage with local disk fallback for dev/testing."""

    def __init__(self):
        self.backend = settings.STORAGE_BACKEND
        self.local_root = Path(settings.LOCAL_STORAGE_DIR).resolve()
        self.local_root.mkdir(parents=True, exist_ok=True)
        self._s3 = None
        if self.backend == "s3":
            try:
                import boto3
                self._s3 = boto3.client(
                    "s3",
                    endpoint_url=settings.S3_ENDPOINT_URL,
                    aws_access_key_id=settings.S3_ACCESS_KEY,
                    aws_secret_access_key=settings.S3_SECRET_KEY,
                    region_name=settings.S3_REGION,
                )
            except Exception:
                self._s3 = None

    def save_bytes(self, company_id: int, filename: str, data: bytes, content_type: str = "application/octet-stream") -> str:
        safe_name = os.path.basename(filename).replace(" ", "_")
        object_key = f"tenants/{company_id}/{uuid.uuid4().hex}_{safe_name}"

        if self._s3 is not None:
            try:
                self._s3.put_object(
                    Bucket=settings.S3_BUCKET_NAME,
                    Key=object_key,
                    Body=data,
                    ContentType=content_type,
                )
                return object_key
            except Exception:
                pass

        target = self.local_root / object_key
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        return object_key

    def read_bytes(self, object_key: str) -> Optional[bytes]:
        if self._s3 is not None:
            try:
                resp = self._s3.get_object(Bucket=settings.S3_BUCKET_NAME, Key=object_key)
                return resp["Body"].read()
            except Exception:
                pass

        target = (self.local_root / object_key).resolve()
        if not str(target).startswith(str(self.local_root)):
            raise ValueError("Path traversal blocked")
        if target.exists():
            return target.read_bytes()
        return None


storage_service = StorageService()
