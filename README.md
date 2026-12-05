# MovieHub

MovieHub is a production-oriented FastAPI video library with a responsive cinematic frontend, PostgreSQL/Supabase database support, Supabase Storage, administrator authentication, direct cloud uploads, range-friendly signed playback URLs, resume watching, and FFmpeg conversion.

## Features

- Cloud object storage for original movies and posters
- MP4, MKV, AVI, MOV, WMV, FLV, WebM, MPEG, MPG, M4V, 3GP, TS, VOB, OGV, ASF, and MXF upload support
- Original file preservation
- Administrator login and dashboard
- Movie metadata editing and deletion
- Search and filtering
- Dedicated details and playback pages
- Continue Watching and watch-position resume
- FFmpeg conversion to H.264/AAC MP4
- PWA manifest and service worker
- Responsive cinema-style interface

## Supabase setup

1. Create a Supabase project.
2. In SQL settings, note the PostgreSQL connection URL. Set it as `DATABASE_URL`.
3. In Storage, create a public or signed-access bucket named `movies`.
4. Copy your Supabase project URL and service-role key. The service-role key must only exist on the backend.
5. Copy `.env.example` to `.env` and fill in every value.
6. Generate a strong JWT secret and administrator password.

For public posters and signed video playback, the bucket can remain private because the API returns signed URLs for video playback and the public poster URL only if the bucket/policy permits public reads. The backend service role performs uploads and deletions.

## Local development

```bash
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
python generate_assets.py
uvicorn app.main:app --reload --port 8000
```

Open `http://localhost:8000`.

## Docker

```bash
docker build -t moviehub .
docker run --env-file .env -p 8000:10000 moviehub
```

The Docker image includes FFmpeg and starts the FastAPI server.

## Render deployment

1. Push this project to GitHub.
2. In Render, create a Blueprint from `render.yaml` (configured for the Free web-service plan).
3. Enter the Supabase database URL, Supabase URL, service-role key, and administrator credentials.
4. Deploy. Render builds the Docker image and gives the application a public HTTPS URL. Free services can sleep when idle and take time to wake; use a paid instance for consistently available production service.
5. Set `APP_BASE_URL` to the Render public URL.

## Database

The application creates tables automatically on startup. For production, use the Supabase PostgreSQL `DATABASE_URL` in the standard SQLAlchemy format:

```text
postgresql+psycopg://postgres:PASSWORD@HOST:5432/postgres
```

## Conversion

After an incompatible movie is uploaded, open the administrator Library and select **Convert**. The backend downloads the original temporarily, runs FFmpeg, uploads the H.264/AAC MP4, and updates the movie record. The original remains preserved.

For long-running production conversion jobs, deploy `worker/convert_worker.py` or a queue worker (Celery/Arq/Cloud Run Job) and call the same conversion workflow. Do not enable public write access or place the service-role key in frontend code.

## Security

- Administrator passwords are hashed with PBKDF2-SHA256.
- API mutations require a signed JWT and administrator account.
- Supabase credentials remain server-side.
- Uploads validate extensions and uploaded content is stored under generated object names.
- Use HTTPS and strong environment secrets in production.
