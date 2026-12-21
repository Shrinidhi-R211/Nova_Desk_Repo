from pathlib import Path


def extract_text(file_path: str) -> str:
    """
    Extract text from a TXT document.
    """

    path = Path(file_path)

    if not path.exists():
        raise FileNotFoundError("Document not found")

    if path.suffix.lower() != ".txt":
        raise ValueError("Only TXT files are supported currently")

    try:
        text = path.read_text(encoding="utf-8")
    except UnicodeDecodeError as error:
        raise ValueError("Unable to read document encoding") from error

    if not text.strip():
        raise ValueError("Document is empty")

    return text