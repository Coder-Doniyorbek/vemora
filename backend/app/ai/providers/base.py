from __future__ import annotations

from dataclasses import dataclass, field
from typing import Protocol


@dataclass
class AIResult:
    text: str
    input_tokens: int
    output_tokens: int
    model: str
    latency_ms: int
    truncated: bool = False  # the model stopped because it hit max_tokens


@dataclass(frozen=True)
class ImagePart:
    """An image passed to a vision-capable model (customer input, never platform data)."""

    mime_type: str
    data: bytes
    name: str = ""


@dataclass
class Transcript:
    text: str
    segments: list[dict] = field(default_factory=list)  # [{"start": float, "end": float, "text": str}]
    model: str = ""
    latency_ms: int = 0


class AIProviderError(Exception):
    def __init__(self, message: str, *, retryable: bool = False):
        super().__init__(message)
        self.retryable = retryable


class ProviderAdapter(Protocol):
    key: str

    def complete(self, *, model: str, system: str, user: str, max_tokens: int, temperature: float, timeout: float,
                 images: list[ImagePart] | None = None, json_mode: bool = False) -> AIResult: ...
