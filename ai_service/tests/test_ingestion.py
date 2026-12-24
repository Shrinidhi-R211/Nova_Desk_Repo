import pytest
from docx import Document
from reportlab.pdfgen import canvas

from services.ingestion import extract_text


def test_extract_valid_txt(tmp_path):
    file = tmp_path / "sample.txt"
    file.write_text("NOVA DESK document testing", encoding="utf-8")

    result = extract_text(str(file))

    assert result == "NOVA DESK document testing"


def test_extract_valid_pdf(tmp_path):
    file = tmp_path / "sample.pdf"

    pdf = canvas.Canvas(str(file))
    pdf.drawString(100, 750, "NOVA DESK PDF testing")
    pdf.save()

    result = extract_text(str(file))

    assert "NOVA DESK PDF testing" in result


def test_extract_valid_docx(tmp_path):
    file = tmp_path / "sample.docx"

    document = Document()
    document.add_paragraph("NOVA DESK DOCX testing")
    document.save(str(file))

    result = extract_text(str(file))

    assert "NOVA DESK DOCX testing" in result


def test_missing_file():
    with pytest.raises(FileNotFoundError):
        extract_text("missing.txt")


def test_unsupported_file(tmp_path):
    file = tmp_path / "sample.xlsx"
    file.write_text("Dummy content", encoding="utf-8")

    with pytest.raises(ValueError, match="Unsupported file format"):
        extract_text(str(file))


def test_empty_file(tmp_path):
    file = tmp_path / "empty.txt"
    file.write_text("", encoding="utf-8")

    with pytest.raises(ValueError, match="Document is empty"):
        extract_text(str(file))


def test_invalid_encoding(tmp_path):
    file = tmp_path / "invalid.txt"
    file.write_bytes(bytes([0xFF, 0xFE, 0xFA]))

    with pytest.raises(ValueError, match="Unable to read document encoding"):
        extract_text(str(file))


def test_encrypted_pdf(tmp_path):
    file = tmp_path / "encrypted.pdf"

    pdf = canvas.Canvas(str(file))
    pdf.drawString(100, 750, "Encrypted PDF testing")
    pdf.save()

    from pypdf import PdfReader, PdfWriter

    reader = PdfReader(str(file))
    writer = PdfWriter()
    writer.append_pages_from_reader(reader)
    writer.encrypt("test123")

    encrypted_file = tmp_path / "encrypted_output.pdf"

    with open(encrypted_file, "wb") as output:
        writer.write(output)

    with pytest.raises(ValueError, match="Encrypted PDF files are not supported"):
        extract_text(str(encrypted_file))
