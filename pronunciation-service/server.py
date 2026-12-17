"""Local OpenPronounce HTTP service (Azure Pronunciation Assessment compatible).

Runs OpenPronounce on CUDA GPU (RTX 4060 / any NVIDIA GPU) or CPU and returns
word-level timestamps, IPA phoneme scores, and overall fluency/prosody scores
in the exact schema consumed by the IELTS Speaking AI Grader Next.js app.

Supports:
- FastAPI lifespan GPU preloading so the first grading request is warm (~0.5s).
- Text-guided IPA alignment when an external Whisper transcript (+ optional
  segments) is provided, skipping OpenPronounce's internal Wav2Vec2 ASR model.
- Automatic fallback to free-speech mode when no transcript is supplied.
"""

from __future__ import annotations

import json
import logging
import os
import tempfile
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from openpronounce import audio, free, g2p, phones, scorer, speech
from openpronounce.device import get_device
from openpronounce.languages import get_language

logging.basicConfig(level=logging.INFO, format="[OpenPronounce] %(levelname)s: %(message)s")
logger = logging.getLogger(__name__)

TICKS_PER_SECOND = 10_000_000
SAMPLING_RATE = 16_000


def preload_models() -> None:
    """Preload phone recognizer + scorers into CUDA/CPU memory on startup."""
    if os.environ.get("OPENPRONOUNCE_SKIP_PRELOAD") in ("1", "true", "yes"):
        return
    t0 = time.perf_counter()
    device = get_device()
    logger.info("Preloading OpenPronounce phone model on %s...", device)
    phones._load_model()
    scorer.load_scorer("en", "free_scorer")
    scorer.load_scorer("en")
    if os.environ.get("OPENPRONOUNCE_PRELOAD_ASR") in ("1", "true", "yes"):
        logger.info("Preloading internal Wav2Vec2 ASR model...")
        speech._load_models()
    logger.info("Preload complete in %.2fs", time.perf_counter() - t0)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        preload_models()
    except Exception:
        logger.exception("Model preload failed; models will load lazily on first request.")
    yield


app = FastAPI(
    title="Local OpenPronounce Pronunciation Service",
    version="1.1.0",
    lifespan=lifespan,
)


def _prob_error_to_score(error_prob: float) -> int:
    """Convert OpenPronounce error probability (0..1, higher = worse) to 0..100 score."""
    clamped = max(0.0, min(1.0, float(error_prob)))
    return int(round((1.0 - clamped) * 100))


def _sec_to_ticks(seconds: float) -> int:
    return max(0, int(round(float(seconds) * TICKS_PER_SECOND)))


def _build_segment_payload(
    seg_transcript: str,
    offset_sec: float,
    result: tuple[dict[str, Any], dict[str, Any]],
    lang_code: str,
    has_free_model: bool,
) -> tuple[dict[str, Any] | None, list[dict[str, Any]]]:
    features, report = result
    seg_scores = scorer.score(features, lang_code, "free_scorer") if has_free_model else None

    words_payload: list[dict[str, Any]] = []
    for word_item in report.get("words", []):
        word_start_sec = float(word_item.get("start", 0.0)) + offset_sec
        word_end_sec = float(word_item.get("end", word_item.get("start", 0.0))) + offset_sec
        word_offset = _sec_to_ticks(word_start_sec)
        word_duration = max(0, _sec_to_ticks(word_end_sec) - word_offset)

        word_score = _prob_error_to_score(word_item.get("confidence", 0.0))
        if word_item.get("missing"):
            error_type = "Omission"
        elif word_item.get("mispronounced"):
            error_type = "Mispronunciation"
        else:
            error_type = "None"

        phonemes_payload: list[dict[str, Any]] = []
        for ph in word_item.get("phones", []):
            expected_ph = str(ph.get("expected") or "")
            heard_ph = str(ph.get("heard") or "")
            ph_score = _prob_error_to_score(ph.get("confidence", 0.0))
            ph_start_sec = float(ph.get("start", 0.0)) + offset_sec
            ph_end_sec = float(ph.get("end", ph.get("start", 0.0))) + offset_sec
            ph_offset = _sec_to_ticks(ph_start_sec)
            ph_duration = max(0, _sec_to_ticks(ph_end_sec) - ph_offset)

            ph_entry: dict[str, Any] = {
                "Phoneme": expected_ph,
                "Offset": ph_offset,
                "Duration": ph_duration,
                "PronunciationAssessment": {
                    "AccuracyScore": ph_score,
                },
            }
            if heard_ph and heard_ph != expected_ph:
                ph_entry["NBestPhonemes"] = [{"Phoneme": heard_ph}]
            elif not heard_ph and ph_score < 75:
                ph_entry["NBestPhonemes"] = [{"Phoneme": "∅"}]
            phonemes_payload.append(ph_entry)

        words_payload.append(
            {
                "Word": str(word_item.get("word") or ""),
                "Offset": word_offset,
                "Duration": word_duration,
                "PronunciationAssessment": {
                    "AccuracyScore": word_score,
                    "ErrorType": error_type,
                },
                "Phonemes": phonemes_payload,
            }
        )

    if not words_payload and not seg_scores:
        return None, []

    avg_word_acc = (
        round(
            sum(w["PronunciationAssessment"]["AccuracyScore"] for w in words_payload) / len(words_payload),
            1,
        )
        if words_payload
        else None
    )
    pa_summary = {
        "AccuracyScore": round(float(seg_scores["accuracy"]), 1) if seg_scores else avg_word_acc,
        "FluencyScore": round(float(seg_scores["fluency"]), 1) if seg_scores else None,
        "ProsodyScore": round(float(seg_scores["prosodic"]), 1) if seg_scores else None,
        "CompletenessScore": 100.0,
        "PronScore": round(float(seg_scores["total"]), 1) if seg_scores else avg_word_acc,
    }

    segment = {
        "DisplayText": seg_transcript,
        "NBest": [
            {
                "Display": seg_transcript,
                "PronunciationAssessment": pa_summary,
                "Words": words_payload,
            }
        ],
    }
    return segment, words_payload


def _finalize_response(
    raw_segments: list[dict[str, Any]],
    all_words: list[dict[str, Any]],
    transcript_parts: list[str],
    mode: str,
) -> dict[str, Any]:
    pause_gaps_ms: list[float] = []
    for i in range(1, len(all_words)):
        prev_end = int(all_words[i - 1]["Offset"]) + int(all_words[i - 1]["Duration"])
        gap_ms = (int(all_words[i]["Offset"]) - prev_end) / 10_000.0
        if gap_ms >= 0:
            pause_gaps_ms.append(round(gap_ms, 2))

    transcript = " ".join(part.strip() for part in transcript_parts if part.strip()).strip()
    return {
        "engine": "openpronounce",
        "mode": mode,
        "device": str(get_device()),
        "transcript": transcript,
        "pauseGapsMs": pause_gaps_ms,
        "raw": raw_segments,
    }


def _assess_waveform(
    waveform: np.ndarray,
    lang: str = "en",
    transcript: str | None = None,
    segments: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    lang_code = get_language(lang).code
    waveform = np.asarray(waveform, dtype=np.float32)
    has_free_model = scorer.load_scorer(lang_code, "free_scorer") is not None

    # Text-guided mode: use Whisper transcript/segments directly and skip internal Wav2Vec2 ASR
    clean_external = (transcript or "").strip()
    if clean_external:
        raw_segments: list[dict[str, Any]] = []
        transcript_parts: list[str] = []
        all_words: list[dict[str, Any]] = []

        valid_segments: list[tuple[int, int, str]] = []
        total_samples = len(waveform)
        if segments:
            for seg in segments:
                seg_text = " ".join(g2p.words_of(str(seg.get("text") or "")))
                if not seg_text:
                    continue
                start_s = max(0.0, float(seg.get("start", 0.0)))
                end_s = max(start_s, float(seg.get("end", total_samples / SAMPLING_RATE)))
                s_idx = min(total_samples, int(round(start_s * SAMPLING_RATE)))
                e_idx = min(total_samples, int(round(end_s * SAMPLING_RATE)))
                if e_idx - s_idx >= int(0.15 * SAMPLING_RATE):
                    valid_segments.append((s_idx, e_idx, seg_text))

        if not valid_segments:
            normalized_full = " ".join(g2p.words_of(clean_external))
            if normalized_full and total_samples >= int(0.15 * SAMPLING_RATE):
                valid_segments.append((0, total_samples, normalized_full))

        for s_idx, e_idx, seg_text in valid_segments:
            piece = waveform[s_idx:e_idx]
            offset_sec = s_idx / SAMPLING_RATE
            transcript_parts.append(seg_text)
            recognition = phones.recognize_phones(piece, SAMPLING_RATE, lang=lang_code)
            result = free.segment_features(piece, seg_text, recognition, lang_code, SAMPLING_RATE)
            if result is None:
                continue
            seg_payload, words_payload = _build_segment_payload(
                seg_text, offset_sec, result, lang_code, has_free_model
            )
            if seg_payload:
                raw_segments.append(seg_payload)
                all_words.extend(words_payload)

        if raw_segments:
            return _finalize_response(raw_segments, all_words, transcript_parts, mode="guided")

    # Fallback free-speech mode (internal Wav2Vec2 ASR + phone recognizer)
    raw_segments = []
    transcript_parts = []
    all_words = []

    for start_sample, end_sample, seg_transcript, result in free.segment_results(
        waveform, sampling_rate=SAMPLING_RATE, lang=lang_code
    ):
        offset_sec = start_sample / SAMPLING_RATE
        if seg_transcript:
            transcript_parts.append(seg_transcript)
        if result is None:
            continue
        seg_payload, words_payload = _build_segment_payload(
            seg_transcript, offset_sec, result, lang_code, has_free_model
        )
        if seg_payload:
            raw_segments.append(seg_payload)
            all_words.extend(words_payload)

    return _finalize_response(raw_segments, all_words, transcript_parts, mode="free")


@app.get("/health")
def health() -> dict[str, str]:
    return {
        "status": "ok",
        "engine": "openpronounce",
        "device": str(get_device()),
    }


@app.post("/assess")
async def assess_audio(
    file: UploadFile = File(...),
    lang: str = Form("en"),
    transcript: str | None = Form(None),
    segments_json: str | None = Form(None),
) -> dict[str, Any]:
    suffix = Path(file.filename or "audio.wav").suffix or ".wav"
    tmp_path: str | None = None
    parsed_segments: list[dict[str, Any]] | None = None
    if segments_json:
        try:
            loaded = json.loads(segments_json)
            if isinstance(loaded, list):
                parsed_segments = [item for item in loaded if isinstance(item, dict)]
        except json.JSONDecodeError:
            parsed_segments = None

    try:
        data = await file.read()
        if not data:
            raise HTTPException(status_code=400, detail="Empty audio file.")
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            tmp.write(data)
            tmp_path = tmp.name
        waveform = audio.load(tmp_path)
        return _assess_waveform(
            waveform,
            lang=lang,
            transcript=transcript,
            segments=parsed_segments,
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("OpenPronounce assessment failed")
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    finally:
        if tmp_path:
            try:
                os.remove(tmp_path)
            except OSError:
                pass


if __name__ == "__main__":
    import uvicorn

    host = os.environ.get("PRONUNCIATION_HOST", "127.0.0.1")
    port = int(os.environ.get("PRONUNCIATION_PORT", "8000"))
    uvicorn.run(app, host=host, port=port)
