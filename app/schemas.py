from pydantic import BaseModel


class LoginRequest(BaseModel):
    email: str
    password: str


class MovieUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    release_year: int | None = None
    duration: str | None = None
    genre: str | None = None
    language: str | None = None
    quality: str | None = None
    cast: str | None = None
    director: str | None = None
    tags: str | None = None
    poster_url: str | None = None
    download_enabled: bool | None = None


class DirectUploadRequest(BaseModel):
    filename: str
    content_type: str = "video/octet-stream"
    folder: str = "original"


class DirectMovieCreate(BaseModel):
    title: str
    original_object: str
    original_filename: str
    original_extension: str
    file_size: int
    description: str = ""
    release_year: int = 0
    duration: str = ""
    genre: str = ""
    language: str = "English"
    quality: str = "HD"
    cast: str = ""
    director: str = ""
    tags: str = ""
    poster_url: str = ""
    download_enabled: bool = True
