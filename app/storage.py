import mimetypes
import re
import uuid
from pathlib import Path

import httpx

from .config import settings


def storage_headers():
    return {
        "apikey": settings.supabase_service_role_key,
        "Authorization": f"Bearer {settings.supabase_service_role_key}",
    }


def safe_name(filename: str) -> str:
    name = re.sub(r"[^A-Za-z0-9._-]+", "-", Path(filename).name).strip("-")
    return name or "file"


def storage_object(folder: str, filename: str) -> str:
    clean = safe_name(filename)
    return f"{folder}/{uuid.uuid4().hex}-{clean}"


async def upload_object(object_name: str, content: bytes, content_type: str):
    if not settings.supabase_url or not settings.supabase_service_role_key:
        raise RuntimeError("Supabase Storage is not configured")
    url = f"{settings.supabase_url.rstrip('/')}/storage/v1/object/{settings.supabase_storage_bucket}/{object_name}"
    headers = storage_headers() | {"Content-Type": content_type or "application/octet-stream", "x-upsert": "true"}
    async with httpx.AsyncClient(timeout=300) as client:
        response = await client.post(url, headers=headers, content=content)
        response.raise_for_status()


async def delete_object(object_name: str):
    if not object_name:
        return
    if not settings.supabase_url or not settings.supabase_service_role_key:
        return
    url = f"{settings.supabase_url.rstrip('/')}/storage/v1/object/{settings.supabase_storage_bucket}"
    async with httpx.AsyncClient(timeout=60) as client:
        await client.delete(url, headers=storage_headers(), json={"prefixes": [object_name]})


async def signed_url(object_name: str, expires: int = 3600) -> str:
    if not settings.supabase_url or not settings.supabase_service_role_key:
        raise RuntimeError("Supabase Storage is not configured")
    url = f"{settings.supabase_url.rstrip('/')}/storage/v1/object/sign/{settings.supabase_storage_bucket}/{object_name}"
    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.post(url, headers=storage_headers(), json={"expiresIn": expires})
        response.raise_for_status()
        signed = response.json().get("signedURL") or response.json().get("signedUrl")
        if not signed:
            raise RuntimeError("Storage provider did not return a signed URL")
    return f"{settings.supabase_url.rstrip('/')}/storage/v1{signed}"


async def signed_upload_url(object_name: str) -> str:
    if not settings.supabase_url or not settings.supabase_service_role_key:
        raise RuntimeError("Supabase Storage is not configured")
    url = f"{settings.supabase_url.rstrip('/')}/storage/v1/object/upload/sign/{settings.supabase_storage_bucket}/{object_name}"
    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.post(url, headers=storage_headers(), json={})
        response.raise_for_status()
        data = response.json()
    signed = data.get("signedURL") or data.get("signedUrl")
    if not signed:
        raise RuntimeError("Storage provider did not return a signed upload URL")
    if signed.startswith("http"):
        return signed
    if signed.startswith("/"):
        return f"{settings.supabase_url.rstrip('/')}/storage/v1{signed}"
    return f"{settings.supabase_url.rstrip('/')}/storage/v1/object/upload/sign/{signed}"


def public_url(object_name: str) -> str:
    if not settings.supabase_url:
        return ""
    return f"{settings.supabase_url.rstrip('/')}/storage/v1/object/public/{settings.supabase_storage_bucket}/{object_name}"
