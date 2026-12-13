"""HTTP adapters for AI providers. API keys stay server-side and are never logged."""

from __future__ import annotations

import base64
import time

import httpx

from app.ai.providers.base import AIProviderError, AIResult, ImagePart, Transcript

TRANSCRIBE_MAX_BYTES = 25 * 1024 * 1024  # OpenAI audio API upload limit


def _raise_for_status(r: httpx.Response) -> None:
    if r.status_code in (408, 409, 429, 500, 502, 503, 504, 529):
        raise AIProviderError(f"AI provider temporarily unavailable (HTTP {r.status_code})", retryable=True)
    if r.status_code >= 400:
        try:
            detail = r.json().get("error", {})
            msg = detail.get("message") if isinstance(detail, dict) else str(detail)
        except ValueError:
            msg = r.text[:200]
        raise AIProviderError(f"AI provider rejected the request (HTTP {r.status_code}): {str(msg)[:300]}")


def _post(url: str, headers: dict, body: dict | None, timeout: float, *, files: dict | None = None, data: dict | None = None) -> tuple[dict, int]:
    start = time.monotonic()
    try:
        if files is not None:
            r = httpx.post(url, headers=headers, files=files, data=data, timeout=timeout)
        else:
            r = httpx.post(url, headers=headers, json=body, timeout=timeout)
    except httpx.TimeoutException:
        raise AIProviderError("AI provider timed out", retryable=True) from None
    except httpx.HTTPError as exc:
        raise AIProviderError(f"AI provider unreachable: {type(exc).__name__}", retryable=True) from None
    latency = int((time.monotonic() - start) * 1000)
    _raise_for_status(r)
    try:
        return r.json(), latency
    except ValueError:
        raise AIProviderError("AI provider returned invalid JSON", retryable=True) from None


def _b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


class AnthropicAdapter:
    key = "anthropic"

    def __init__(self, api_key: str, base_url: str | None = None):
        self.api_key = api_key
        self.base_url = (base_url or "https://api.anthropic.com").rstrip("/")

    def complete(self, *, model: str, system: str, user: str, max_tokens: int, temperature: float, timeout: float,
                 images: list[ImagePart] | None = None, json_mode: bool = False) -> AIResult:
        content: list[dict] | str = user
        if images:
            content = [{"type": "image", "source": {"type": "base64", "media_type": im.mime_type, "data": _b64(im.data)}} for im in images]
            content.append({"type": "text", "text": user})
        data, latency = _post(
            f"{self.base_url}/v1/messages",
            {"x-api-key": self.api_key, "anthropic-version": "2023-06-01", "content-type": "application/json"},
            {"model": model, "max_tokens": max_tokens, "temperature": temperature, "system": system, "messages": [{"role": "user", "content": content}]},
            timeout,
        )
        text = "".join(b.get("text", "") for b in data.get("content", []) if b.get("type") == "text")
        usage = data.get("usage", {})
        return AIResult(text=text, input_tokens=int(usage.get("input_tokens", 0)), output_tokens=int(usage.get("output_tokens", 0)), model=data.get("model", model),
                        latency_ms=latency, truncated=data.get("stop_reason") == "max_tokens")

    def transcribe(self, *, data: bytes, filename: str, language: str | None, timeout: float) -> Transcript:
        raise AIProviderError("Audio transcription is not available with this provider (use OpenAI)")


class OpenAICompatibleAdapter:
    """OpenAI Chat Completions API and compatible servers (set base_url for compatible ones)."""

    def __init__(self, api_key: str, base_url: str | None = None, key: str = "openai"):
        self.api_key = api_key
        self.key = key
        self.base_url = (base_url or "https://api.openai.com/v1").rstrip("/")

    def complete(self, *, model: str, system: str, user: str, max_tokens: int, temperature: float, timeout: float,
                 images: list[ImagePart] | None = None, json_mode: bool = False) -> AIResult:
        content: list[dict] | str = user
        if images:
            content = [{"type": "text", "text": user}]
            content += [{"type": "image_url", "image_url": {"url": f"data:{im.mime_type};base64,{_b64(im.data)}"}} for im in images]
        body: dict = {"model": model, "messages": [{"role": "system", "content": system}, {"role": "user", "content": content}]}
        if self.key == "openai":
            body["max_completion_tokens"] = max_tokens  # reasoning models reject max_tokens/temperature
            if json_mode:
                body["response_format"] = {"type": "json_object"}
        else:
            body["max_tokens"] = max_tokens
            body["temperature"] = temperature
        data, latency = _post(f"{self.base_url}/chat/completions", {"Authorization": f"Bearer {self.api_key}"}, body, timeout)
        choices = data.get("choices") or [{}]
        text = (choices[0].get("message") or {}).get("content") or ""
        usage = data.get("usage", {})
        return AIResult(text=text, input_tokens=int(usage.get("prompt_tokens", 0)), output_tokens=int(usage.get("completion_tokens", 0)), model=data.get("model", model),
                        latency_ms=latency, truncated=choices[0].get("finish_reason") == "length")

    def transcribe(self, *, data: bytes, filename: str, language: str | None, timeout: float) -> Transcript:
        """Speech-to-text with timestamps (OpenAI Audio API, whisper-1 / verbose_json)."""
        if len(data) > TRANSCRIBE_MAX_BYTES:
            raise AIProviderError("Audio/video file is larger than 25 MB and cannot be transcribed automatically")
        form = {"model": "whisper-1", "response_format": "verbose_json"}
        if language in ("uz", "ru", "en"):
            form["language"] = language
        out, latency = _post(f"{self.base_url}/audio/transcriptions", {"Authorization": f"Bearer {self.api_key}"}, None, timeout,
                             files={"file": (filename, data)}, data=form)
        segs = [{"start": float(s.get("start", 0)), "end": float(s.get("end", 0)), "text": str(s.get("text", "")).strip()} for s in out.get("segments") or []]
        return Transcript(text=str(out.get("text", "")), segments=segs, model="whisper-1", latency_ms=latency)


def build_adapter(key: str, api_key: str, base_url: str | None):
    if key == "anthropic":
        return AnthropicAdapter(api_key, base_url)
    if key in ("openai", "openai_compatible"):
        return OpenAICompatibleAdapter(api_key, base_url, key=key)
    raise AIProviderError(f"Unsupported AI provider: {key}")
