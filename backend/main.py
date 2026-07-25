"""
FastAPI backend for the Algerian Darija TTS dataset builder.

Endpoints:
  POST /api/process   - upload a .parquet file, run the full pipeline,
                         returns a job_id + summary breakdown immediately.
  GET  /api/download/{job_id} - download the resulting zip for a finished job.
  GET  /api/health     - basic health check.

Jobs are kept in-memory (single-process, fine for a lightweight internal tool).
Each job's zip bytes are held in memory until downloaded or the process restarts.
"""

import uuid
import logging
import tempfile
from pathlib import Path

import pyarrow
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response

from processor import build_dataset_zip

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("tts_api")

app = FastAPI(title="Darija TTS Dataset Builder")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # lightweight internal tool; tighten if deployed publicly
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory job store: job_id -> {"zip_bytes": bytes, "summary": dict}
_JOBS: dict[str, dict] = {}

MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024  # 2 GB safety ceiling


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.post("/api/process")
async def process_parquet(file: UploadFile = File(...)):
    if not file.filename.lower().endswith(".parquet"):
        raise HTTPException(status_code=400, detail="Please upload a .parquet file.")

    # Stream upload to a temp file rather than holding it all in memory twice.
    with tempfile.NamedTemporaryFile(suffix=".parquet", delete=False) as tmp:
        tmp_path = Path(tmp.name)
        size = 0
        while chunk := await file.read(1024 * 1024):
            size += len(chunk)
            if size > MAX_UPLOAD_BYTES:
                tmp_path.unlink(missing_ok=True)
                raise HTTPException(status_code=413, detail="File too large.")
            tmp.write(chunk)

    try:
        zip_bytes, summary = build_dataset_zip(str(tmp_path))
    except pyarrow.lib.ArrowInvalid:
        # Corrupted file or not actually a parquet file -> 400, user-fixable.
        # Must be caught before ValueError, since ArrowInvalid subclasses it.
        raise HTTPException(
            status_code=400,
            detail="This file couldn't be read as a parquet file. It may be corrupted or in the wrong format.",
        )
    except ValueError as exc:
        # Schema validation errors -> 400, user-fixable
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        logger.exception("Processing failed")
        raise HTTPException(status_code=500, detail=f"Processing failed: {exc}")
    finally:
        tmp_path.unlink(missing_ok=True)

    job_id = str(uuid.uuid4())
    _JOBS[job_id] = {"zip_bytes": zip_bytes, "summary": summary.to_dict()}

    return {"job_id": job_id, "summary": summary.to_dict()}


@app.get("/api/download/{job_id}")
def download_zip(job_id: str):
    job = _JOBS.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found or already expired.")

    return Response(
        content=job["zip_bytes"],
        media_type="application/zip",
        headers={
            "Content-Disposition": 'attachment; filename="darija_tts_dataset.zip"',
        },
    )
