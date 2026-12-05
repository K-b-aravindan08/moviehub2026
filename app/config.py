from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str = "sqlite:///./moviehub.db"
    supabase_url: str = ""
    supabase_service_role_key: str = ""
    supabase_storage_bucket: str = "movies"
    admin_email: str = "admin@moviehub.local"
    admin_password: str = "admin123"
    jwt_secret: str = "change-this-in-production"
    jwt_algorithm: str = "HS256"
    app_base_url: str = "http://localhost:8000"
    public_downloads: bool = True

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
