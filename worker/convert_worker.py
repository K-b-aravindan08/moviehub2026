"""Standalone conversion worker.

Run on a persistent worker host with FFmpeg and the MovieHub environment:
python worker/convert_worker.py
"""
from app.main import convert_movie
import asyncio


async def main():
    print("MovieHub FFmpeg worker is ready. Use POST /api/admin/movies/{id}/convert.")


if __name__ == "__main__":
    asyncio.run(main())
