import uuid
from pathlib import Path
from urllib.parse import urlparse

import httpx


UPLOAD_DIR = Path(__file__).resolve().parent.parent / "documents" / "uploads"

MAX_FILE_SIZE = 10 * 1024 * 1024  # 10 MB

ALLOWED_TYPES = {
    ".txt": "text/plain",
    ".pdf": "application/pdf",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
}


def download_document(
    file_url: str,
    file_name: str,
    mime_type: str
) -> str:

    if not file_url or not file_name or not mime_type:
        raise ValueError("File URL, file name and MIME type are required")

    # Validate file extension
    extension = Path(file_name).suffix.lower()

    if extension not in ALLOWED_TYPES:
        raise ValueError("Unsupported file format")

    # Validate MIME type
    if mime_type != ALLOWED_TYPES[extension]:
        raise ValueError("File extension and MIME type do not match")

    # Validate Supabase HTTPS URL
    parsed_url = urlparse(file_url)

    if (
        parsed_url.scheme != "https"
        or not parsed_url.hostname
        or not parsed_url.hostname.endswith(".supabase.co")
        or parsed_url.username
        or parsed_url.password
        or parsed_url.port not in (None, 443)
    ):
        raise ValueError("Only valid HTTPS Supabase URLs are allowed")

    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

    # Generate a safe temporary filename
    temporary_path = UPLOAD_DIR / f"{uuid.uuid4().hex}{extension}"

    try:
        total_size = 0

        with httpx.Client(
            timeout=30.0,
            follow_redirects=False
        ) as client:

            with client.stream("GET", file_url) as response:

                response.raise_for_status()

                content_type = response.headers.get(
                    "content-type", ""
                ).split(";")[0].strip().lower()

                if content_type and content_type not in (
                    mime_type,
                    "application/octet-stream"
                ):
                    raise ValueError("Downloaded file MIME type is invalid")

                with open(temporary_path, "wb") as file:

                    for chunk in response.iter_bytes():

                        total_size += len(chunk)

                        if total_size > MAX_FILE_SIZE:
                            raise ValueError(
                                "File exceeds the maximum size limit of 10 MB"
                            )

                        file.write(chunk)

        if total_size == 0:
            raise ValueError("Downloaded file is empty")

        return str(temporary_path)

    except Exception:
        temporary_path.unlink(missing_ok=True)
        raise