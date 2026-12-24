from pathlib import Path

from pypdf import PdfReader
from docx import Document


def extract_text(file_path: str) -> str:
    """
    Extract text from TXT, PDF and DOCX documents.
    """

    path = Path(file_path)

    # Check whether file exists
    if not path.exists():
        raise FileNotFoundError("Document not found")

    # Extract TXT content
    if path.suffix.lower() == ".txt":

        try:
            text = path.read_text(encoding="utf-8")
        except UnicodeDecodeError as error:
            raise ValueError("Unable to read document encoding") from error

    # Extract PDF content
    elif path.suffix.lower() == ".pdf":

        try:
            reader = PdfReader(str(path))

            if reader.is_encrypted:
                raise ValueError("Encrypted PDF files are not supported")

            text = "\n".join(
                page.extract_text() or ""
                for page in reader.pages
            )

        except ValueError:
            raise
        except Exception as error:
            raise ValueError("Unable to read PDF document") from error

    # Extract DOCX content
    elif path.suffix.lower() == ".docx":

        try:
            document = Document(str(path))

            paragraphs = [
                paragraph.text
                for paragraph in document.paragraphs
            ]

            # Extract text from tables
            for table in document.tables:
                for row in table.rows:
                    for cell in row.cells:
                        paragraphs.append(cell.text)

            text = "\n".join(paragraphs)

        except Exception as error:
            raise ValueError("Unable to read DOCX document") from error

    else:
        raise ValueError(
            "Unsupported file format. Only TXT, PDF and DOCX are supported"
        )

    # Check whether extracted text is empty
    if not text.strip():
        raise ValueError("Document is empty or contains no extractable text")

    return text