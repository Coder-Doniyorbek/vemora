"""Public photos: remove hidden data (GPS position, phone model), fix rotation, make them small for the web."""

from __future__ import annotations

from io import BytesIO

from PIL import Image, ImageOps, UnidentifiedImageError

from app.core.errors import AppError

MAX_SIDE = 1600
MAX_PIXELS = 60_000_000


def web_photo(data: bytes, filename: str) -> tuple[bytes, str]:
    try:
        with Image.open(BytesIO(data)) as im:
            if im.width * im.height > MAX_PIXELS:
                raise AppError("The image is too large; use a smaller one", code="UPLOAD_CONTENT_REJECTED")
            im = ImageOps.exif_transpose(im)
            im = im.convert("RGBA" if im.mode in ("RGBA", "LA", "PA") or "transparency" in im.info else "RGB")
            im.thumbnail((MAX_SIDE, MAX_SIDE))
            out = BytesIO()
            im.save(out, "WEBP", quality=82)  # exif / xmp are not passed on, so they are gone
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError, Image.DecompressionBombError):
        raise AppError("The image could not be read", code="UPLOAD_CONTENT_REJECTED") from None
    return out.getvalue(), (filename.rsplit(".", 1)[0] or "image") + ".webp"
