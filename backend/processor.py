"""
Core processing logic for the Algerian Darija TTS dataset builder.

Pipeline:
  1. Load parquet -> DataFrame
  2. Filter by duration (2.0s - 15.0s inclusive)
  3. Split into clean / expressive based on expression tags in transcript_text
  4. Decode embedded audio bytes -> 22050Hz mono 16-bit PCM .wav files
  5. Write LJSpeech-format metadata CSVs
  6. Package everything into a single zip with /clean and /expressive folders
"""

import io
import re
import zipfile
import logging
from pathlib import Path
from dataclasses import dataclass, field

import numpy as np
import pandas as pd
import soundfile as sf
from pydub import AudioSegment

logger = logging.getLogger("tts_processor")

# Expression tags that mark "expressive" (non-neutral) speech.
EXPRESSION_TAGS = [
    "<laugh>", "<cry>", "<weep>", "<sob>", "<scream>", "<shout>",
    "<whisper>", "<sigh>", "<gasp>", "<groan>", "<moan>", "<pause>",
    "<hes>", "<stutter>", "<breath>", "<sniff>", "<cough>", "<throat_clear>",
]

# Pre-compiled regex: matches any of the tags, case-insensitive.
_TAG_PATTERN = re.compile(
    "|".join(re.escape(tag) for tag in EXPRESSION_TAGS),
    flags=re.IGNORECASE,
)

MIN_DURATION_SEC = 2.0
MAX_DURATION_SEC = 15.0
TARGET_SAMPLE_RATE = 22050  # 22050 or 24000 per spec; 22050 chosen as default (LJSpeech/F5-TTS convention)


@dataclass
class ProcessingSummary:
    total_rows: int = 0
    discarded_duration: int = 0
    clean_count: int = 0
    expressive_count: int = 0
    audio_decode_failures: int = 0
    failed_chunk_ids: list = field(default_factory=list)

    def to_dict(self):
        return {
            "total_processed": self.total_rows,
            "discarded_duration": self.discarded_duration,
            "clean_count": self.clean_count,
            "expressive_count": self.expressive_count,
            "audio_decode_failures": self.audio_decode_failures,
            "failed_chunk_ids": self.failed_chunk_ids[:20],  # cap to avoid huge payloads
        }


def clean_transcript(text: str) -> str:
    """Collapse excessive whitespace, strip leading/trailing space."""
    if not isinstance(text, str):
        return ""
    return re.sub(r"\s+", " ", text).strip()


def has_expression_tag(text: str) -> bool:
    if not isinstance(text, str):
        return False
    return bool(_TAG_PATTERN.search(text))


def load_and_filter(parquet_path: str) -> tuple[pd.DataFrame, ProcessingSummary]:
    """Load the parquet file and apply duration pre-filtering."""
    df = pd.read_parquet(parquet_path)

    required_cols = {"chunk_id", "audio", "transcript_text", "duration", "original_video_id"}
    missing = required_cols - set(df.columns)
    if missing:
        raise ValueError(f"Parquet file is missing required columns: {sorted(missing)}")

    summary = ProcessingSummary()
    summary.total_rows = len(df)

    # Coerce duration to numeric; anything unparseable is treated as out-of-range (dropped).
    df["duration"] = pd.to_numeric(df["duration"], errors="coerce")

    mask = (df["duration"] >= MIN_DURATION_SEC) & (df["duration"] <= MAX_DURATION_SEC)
    filtered = df.loc[mask].copy()

    summary.discarded_duration = summary.total_rows - len(filtered)

    return filtered, summary


def split_clean_expressive(df: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Split a duration-filtered DataFrame into (clean, expressive) DataFrames."""
    tagged_mask = df["transcript_text"].apply(has_expression_tag)
    expressive_df = df.loc[tagged_mask].copy()
    clean_df = df.loc[~tagged_mask].copy()
    return clean_df, expressive_df


def _extract_audio_bytes(audio_value) -> bytes | None:
    """
    The `audio` column holds a dict-like structure with raw bytes
    (HuggingFace `Audio` feature convention: {'bytes': b'...', 'path': '...'}).
    Handles dict, numpy/py-arrow struct-as-dict, or raw bytes directly.
    """
    if audio_value is None:
        return None
    if isinstance(audio_value, bytes):
        return audio_value
    if isinstance(audio_value, dict):
        b = audio_value.get("bytes")
        if isinstance(b, bytes):
            return b
    # pyarrow sometimes deserializes structs as numpy void / other mapping-likes
    try:
        b = audio_value["bytes"]
        if isinstance(b, bytes):
            return b
    except (TypeError, KeyError, IndexError):
        pass
    return None


def decode_audio_to_wav_bytes(raw_bytes: bytes) -> bytes:
    """
    Decode arbitrary compressed/raw audio bytes (mp3/wav/flac/ogg/etc. as stored
    in the HF dataset) into a standardized WAV: target sample rate, mono, 16-bit PCM.
    Tries soundfile first (fast, no ffmpeg dependency for wav/flac/ogg), falls back
    to pydub (needs ffmpeg) for formats soundfile can't handle (e.g. mp3).
    """
    # First attempt: soundfile directly from bytes buffer.
    try:
        data, sr = sf.read(io.BytesIO(raw_bytes), always_2d=False)
        segment = _numpy_to_audiosegment(data, sr)
    except Exception:
        # Fallback: pydub (handles mp3 and other compressed formats via ffmpeg)
        segment = AudioSegment.from_file(io.BytesIO(raw_bytes))

    segment = segment.set_frame_rate(TARGET_SAMPLE_RATE).set_channels(1).set_sample_width(2)

    out_buffer = io.BytesIO()
    segment.export(out_buffer, format="wav")
    return out_buffer.getvalue()


def _numpy_to_audiosegment(data: np.ndarray, sample_rate: int) -> AudioSegment:
    """Convert a numpy array (as returned by soundfile) into a pydub AudioSegment."""
    if data.dtype != np.int16:
        # Normalize float [-1, 1] (or other int types) to int16 PCM.
        if np.issubdtype(data.dtype, np.floating):
            data = np.clip(data, -1.0, 1.0)
            data = (data * 32767).astype(np.int16)
        else:
            data = data.astype(np.int16)

    channels = 1 if data.ndim == 1 else data.shape[1]
    return AudioSegment(
        data.tobytes(),
        frame_rate=sample_rate,
        sample_width=2,
        channels=channels,
    )


def process_subset(
    df: pd.DataFrame,
    zip_file: zipfile.ZipFile,
    folder_name: str,
    summary: ProcessingSummary,
) -> int:
    """
    For one subset (clean or expressive): decode each row's audio, write the .wav
    directly into the zip under `folder_name/`, and build the metadata CSV lines.
    Returns the count of successfully written rows.
    """
    metadata_lines = []
    success_count = 0

    for row in df.itertuples(index=False):
        chunk_id = getattr(row, "chunk_id")
        transcript = clean_transcript(getattr(row, "transcript_text"))
        audio_value = getattr(row, "audio")

        raw_bytes = _extract_audio_bytes(audio_value)
        if raw_bytes is None:
            summary.audio_decode_failures += 1
            summary.failed_chunk_ids.append(str(chunk_id))
            logger.warning("No audio bytes found for chunk_id=%s", chunk_id)
            continue

        try:
            wav_bytes = decode_audio_to_wav_bytes(raw_bytes)
        except Exception as exc:
            summary.audio_decode_failures += 1
            summary.failed_chunk_ids.append(str(chunk_id))
            logger.warning("Failed to decode audio for chunk_id=%s: %s", chunk_id, exc)
            continue

        wav_filename = f"{chunk_id}.wav"
        zip_file.writestr(f"{folder_name}/{wav_filename}", wav_bytes)
        metadata_lines.append(f"{wav_filename}|{transcript}")
        success_count += 1

    metadata_csv = "\n".join(metadata_lines) + ("\n" if metadata_lines else "")
    zip_file.writestr(f"{folder_name}/metadata_{folder_name}.csv", metadata_csv)

    return success_count


def build_dataset_zip(parquet_path: str) -> tuple[bytes, ProcessingSummary]:
    """
    Full pipeline entry point. Returns (zip_bytes, summary).
    """
    filtered_df, summary = load_and_filter(parquet_path)
    clean_df, expressive_df = split_clean_expressive(filtered_df)

    zip_buffer = io.BytesIO()
    with zipfile.ZipFile(zip_buffer, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        summary.clean_count = process_subset(clean_df, zf, "clean", summary)
        summary.expressive_count = process_subset(expressive_df, zf, "expressive", summary)

    zip_buffer.seek(0)
    return zip_buffer.getvalue(), summary
