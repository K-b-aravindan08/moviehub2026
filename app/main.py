import asyncio
import mimetypes
import os
import shutil
import subprocess
from pathlib import Path
from typing import Optional

import httpx
from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from .auth import create_token, get_current_admin, hash_password, verify_password
from .config import settings
from .database import SessionLocal, engine, get_db
from .models import Base, Movie, User, WatchHistory
from .schemas import DirectMovieCreate, DirectUploadRequest, LoginRequest, MovieUpdate
from .storage import delete_object, public_url, signed_url, signed_upload_url, storage_object, upload_object


Base.metadata.create_all(bind=engine)

app = FastAPI(title="MovieHub API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

ROOT = Path(__file__).resolve().parent.parent
STATIC = ROOT / "static"
WORK_DIR = ROOT / "worker" / "tmp"


@app.on_event("startup")
def ensure_admin():
    db = SessionLocal()
    try:
        user = db.scalar(select(User).where(User.email == settings.admin_email.lower()))
        if not user:
            db.add(User(email=settings.admin_email.lower(), password_hash=hash_password(settings.admin_password), is_admin=True))
            db.commit()
    finally:
        db.close()


def movie_dict(movie: Movie, db: Session):
    return {
        "id": movie.id,
        "title": movie.title,
        "description": movie.description,
        "poster_url": movie.poster_url,
        "backdrop_url": movie.backdrop_url,
        "release_year": movie.release_year,
        "duration": movie.duration,
        "genre": movie.genre,
        "language": movie.language,
        "quality": movie.quality,
        "cast": movie.cast,
        "director": movie.director,
        "tags": movie.tags,
        "download_enabled": movie.download_enabled,
        "conversion_status": movie.conversion_status,
        "original_filename": movie.original_filename,
        "original_extension": movie.original_extension,
        "file_size": movie.file_size,
        "views": movie.views,
        "created_at": movie.created_at.isoformat() if movie.created_at else None,
    }


@app.post("/api/auth/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == payload.email.lower()))
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    return {"access_token": create_token(user.id), "token_type": "bearer", "email": user.email}


@app.post("/api/admin/seed")
def reset_seed_message():
    raise HTTPException(status_code=403, detail="Use ADMIN_EMAIL and ADMIN_PASSWORD environment variables")


@app.get("/api/movies")
def list_movies(
    q: str = "",
    genre: str = "",
    language: str = "",
    year: str = "",
    quality: str = "",
    sort: str = "newest",
    page: int = 1,
    limit: int = 24,
    db: Session = Depends(get_db),
):
    query = select(Movie)
    if q:
        pattern = f"%{q}%"
        query = query.where(or_(Movie.title.ilike(pattern), Movie.description.ilike(pattern),
                                Movie.cast.ilike(pattern), Movie.director.ilike(pattern), Movie.tags.ilike(pattern)))
    if genre:
        query = query.where(Movie.genre.ilike(f"%{genre}%"))
    if language:
        query = query.where(Movie.language.ilike(f"%{language}%"))
    if year:
        query = query.where(Movie.release_year == int(year))
    if quality:
        query = query.where(Movie.quality == quality)
    if sort == "title":
        query = query.order_by(Movie.title.asc())
    elif sort == "popular":
        query = query.order_by(Movie.views.desc())
    else:
        query = query.order_by(Movie.created_at.desc())
    page = max(1, page)
    limit = min(100, max(1, limit))
    movies = db.scalars(query.offset((page - 1) * limit).limit(limit)).all()
    total = db.query(Movie).count()
    return {"items": [movie_dict(movie, db) for movie in movies], "page": page, "limit": limit, "total": total}


@app.get("/api/movies/{movie_id}")
def get_movie(movie_id: int, db: Session = Depends(get_db)):
    movie = db.get(Movie, movie_id)
    if not movie:
        raise HTTPException(status_code=404, detail="Movie not found")
    movie.views += 1
    db.commit()
    return movie_dict(movie, db)


@app.patch("/api/admin/movies/{movie_id}")
def update_movie(movie_id: int, payload: MovieUpdate, db: Session = Depends(get_db),
                 _admin=Depends(get_current_admin)):
    movie = db.get(Movie, movie_id)
    if not movie:
        raise HTTPException(status_code=404, detail="Movie not found")
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(movie, key, value)
    db.commit()
    db.refresh(movie)
    return movie_dict(movie, db)


@app.delete("/api/admin/movies/{movie_id}")
async def delete_movie(movie_id: int, db: Session = Depends(get_db),
                       _admin=Depends(get_current_admin)):
    movie = db.get(Movie, movie_id)
    if not movie:
        raise HTTPException(status_code=404, detail="Movie not found")
    await delete_object(movie.original_object)
    await delete_object(movie.playback_object)
    db.delete(movie)
    db.commit()
    return {"deleted": True}


VIDEO_EXTENSIONS = {".mp4", ".mkv", ".avi", ".mov", ".wmv", ".flv", ".webm", ".mpeg", ".mpg", ".m4v",
                    ".3gp", ".ts", ".vob", ".ogv", ".asf", ".mxf"}
POSTER_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".avif"}


@app.post("/api/admin/movies")
async def create_movie(
    title: str = Form(...),
    description: str = Form(""),
    release_year: int = Form(0),
    duration: str = Form(""),
    genre: str = Form(""),
    language: str = Form("English"),
    quality: str = Form("HD"),
    cast: str = Form(""),
    director: str = Form(""),
    tags: str = Form(""),
    download_enabled: bool = Form(True),
    movie_file: UploadFile = File(...),
    poster_file: UploadFile | None = File(None),
    db: Session = Depends(get_db),
    _admin=Depends(get_current_admin),
):
    filename = movie_file.filename or "movie"
    extension = Path(filename).suffix.lower()
    if extension not in VIDEO_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"Unsupported video extension: {extension}")

    video_bytes = await movie_file.read()
    if not video_bytes:
        raise HTTPException(status_code=400, detail="Movie file is empty")

    video_object = storage_object("original", filename)
    try:
        await upload_object(video_object, video_bytes, movie_file.content_type or mimetypes.guess_type(filename)[0] or "video/octet-stream")
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Cloud upload failed: {exc}")

    poster_url = ""
    if poster_file and poster_file.filename:
        poster_ext = Path(poster_file.filename).suffix.lower()
        if poster_ext not in POSTER_EXTENSIONS:
            raise HTTPException(status_code=400, detail="Poster must be JPG, PNG, WEBP, or AVIF")
        poster_bytes = await poster_file.read()
        poster_object = storage_object("posters", poster_file.filename)
        await upload_object(poster_object, poster_bytes, poster_file.content_type or "image/jpeg")
        poster_url = public_url(poster_object)

    playable_extensions = {".mp4", ".webm", ".m4v"}
    compatible = extension in playable_extensions
    movie = Movie(
        title=title,
        description=description,
        poster_url=poster_url,
        backdrop_url=poster_url,
        original_object=video_object,
        playback_object=video_object if compatible else "",
        original_filename=filename,
        original_extension=extension,
        file_size=len(video_bytes),
        release_year=release_year,
        duration=duration,
        genre=genre,
        language=language,
        quality=quality,
        cast=cast,
        director=director,
        tags=tags,
        download_enabled=download_enabled,
        conversion_status="ready" if compatible else "needs_conversion",
    )
    db.add(movie)
    db.commit()
    db.refresh(movie)
    return movie_dict(movie, db)


@app.post("/api/admin/upload-signature")
async def create_upload_signature(payload: DirectUploadRequest, _admin=Depends(get_current_admin)):
    if not payload.filename:
        raise HTTPException(status_code=400, detail="Filename is required")
    folder = "posters" if payload.folder == "posters" else "original"
    extension = Path(payload.filename).suffix.lower()
    if folder == "original":
        if extension not in VIDEO_EXTENSIONS:
            raise HTTPException(status_code=400, detail=f"Unsupported video extension: {extension}")
    elif extension not in POSTER_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Poster must be JPG, PNG, WEBP, or AVIF")
    object_name = storage_object(folder, payload.filename)
    try:
        upload_url = await signed_upload_url(object_name)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Could not create upload URL: {exc}")
    return {"object": object_name, "upload_url": upload_url, "extension": extension,
            "public_url": public_url(object_name) if folder == "posters" else ""}


@app.post("/api/admin/movies/from-storage")
def create_movie_from_storage(payload: DirectMovieCreate, db: Session = Depends(get_db),
                              _admin=Depends(get_current_admin)):
    extension = payload.original_extension.lower()
    if extension not in VIDEO_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Unsupported video extension")
    compatible = extension in {".mp4", ".webm", ".m4v"}
    movie = Movie(
        title=payload.title,
        description=payload.description,
        poster_url=payload.poster_url,
        backdrop_url=payload.poster_url,
        original_object=payload.original_object,
        playback_object=payload.original_object if compatible else "",
        original_filename=payload.original_filename,
        original_extension=extension,
        file_size=payload.file_size,
        release_year=payload.release_year,
        duration=payload.duration,
        genre=payload.genre,
        language=payload.language,
        quality=payload.quality,
        cast=payload.cast,
        director=payload.director,
        tags=payload.tags,
        download_enabled=payload.download_enabled,
        conversion_status="ready" if compatible else "needs_conversion",
    )
    db.add(movie)
    db.commit()
    db.refresh(movie)
    return movie_dict(movie, db)


@app.post("/api/admin/movies/{movie_id}/convert")
async def start_conversion(movie_id: int, db: Session = Depends(get_db),
                           _admin=Depends(get_current_admin)):
    movie = db.get(Movie, movie_id)
    if not movie:
        raise HTTPException(status_code=404, detail="Movie not found")
    movie.conversion_status = "queued"
    db.commit()
    asyncio.create_task(convert_movie(movie_id))
    return {"status": "queued", "movie_id": movie_id}


async def convert_movie(movie_id: int):
    db = SessionLocal()
    try:
        movie = db.get(Movie, movie_id)
        if not movie:
            return
        movie.conversion_status = "processing"
        db.commit()
        signed = await signed_url(movie.original_object, 3600)
        WORK_DIR.mkdir(parents=True, exist_ok=True)
        input_path = WORK_DIR / f"{movie_id}-input{movie.original_extension}"
        output_path = WORK_DIR / f"{movie_id}-playback.mp4"
        async with httpx.AsyncClient(follow_redirects=True, timeout=None) as client:
            async with client.stream("GET", signed) as response:
                response.raise_for_status()
                with input_path.open("wb") as handle:
                    async for chunk in response.aiter_bytes(1024 * 1024):
                        handle.write(chunk)
        subprocess.run([
            "ffmpeg", "-y", "-i", str(input_path),
            "-map", "0:v:0", "-map", "0:a?", "-c:v", "libx264",
            "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart",
            str(output_path),
        ], check=True, capture_output=True)
        playback_object = storage_object("playback", f"{movie_id}.mp4")
        await upload_object(playback_object, output_path.read_bytes(), "video/mp4")
        movie.playback_object = playback_object
        movie.conversion_status = "ready"
        db.commit()
    except Exception:
        if movie_id:
            movie = db.get(Movie, movie_id)
            if movie:
                movie.conversion_status = "failed"
                db.commit()
    finally:
        db.close()
        input_path = WORK_DIR / f"{movie_id}-input"
        for candidate in WORK_DIR.glob(f"{movie_id}-*"):
            candidate.unlink(missing_ok=True)


@app.get("/api/movies/{movie_id}/playback")
async def playback(movie_id: int, db: Session = Depends(get_db)):
    movie = db.get(Movie, movie_id)
    if not movie:
        raise HTTPException(status_code=404, detail="Movie not found")
    object_name = movie.playback_object or movie.original_object
    if not object_name:
        raise HTTPException(status_code=404, detail="Video file missing")
    return {"url": await signed_url(object_name, 3600)}


@app.get("/api/movies/{movie_id}/download")
async def download_original(movie_id: int, db: Session = Depends(get_db)):
    movie = db.get(Movie, movie_id)
    if not movie or not movie.download_enabled:
        raise HTTPException(status_code=404, detail="Download is not available")
    if not movie.original_object:
        raise HTTPException(status_code=404, detail="Original file missing")
    from fastapi.responses import RedirectResponse
    return RedirectResponse(await signed_url(movie.original_object, 3600), status_code=307)


@app.post("/api/watch")
def save_watch(movie_id: int, position: float, duration: float, session_key: str,
               db: Session = Depends(get_db)):
    row = db.scalar(select(WatchHistory).where(WatchHistory.movie_id == movie_id,
                                               WatchHistory.session_key == session_key))
    if not row:
        row = WatchHistory(movie_id=movie_id, session_key=session_key)
        db.add(row)
    row.position = position
    row.duration = duration
    db.commit()
    return {"saved": True}


@app.get("/api/watch/{session_key}")
def get_watch(session_key: str, db: Session = Depends(get_db)):
    rows = db.scalars(select(WatchHistory).where(WatchHistory.session_key == session_key).order_by(WatchHistory.updated_at.desc())).all()
    result = []
    for row in rows:
        movie = db.get(Movie, row.movie_id)
        if movie:
            item = movie_dict(movie, db)
            item["position"] = row.position
            item["duration"] = row.duration
            result.append(item)
    return result


@app.get("/api/admin/stats")
def stats(db: Session = Depends(get_db), _admin=Depends(get_current_admin)):
    from sqlalchemy import func
    total_movies = db.query(func.count(Movie.id)).scalar() or 0
    storage_bytes = db.query(func.coalesce(func.sum(Movie.file_size), 0)).scalar() or 0
    recent = db.scalars(select(Movie).order_by(Movie.created_at.desc()).limit(5)).all()
    return {
        "total_movies": total_movies,
        "storage_bytes": int(storage_bytes),
        "recent": [movie_dict(movie, db) for movie in recent],
    }


if STATIC.exists():
    app.mount("/", StaticFiles(directory=STATIC, html=True), name="static")
