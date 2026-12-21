from services.ingestion import extract_text


def test_extract_valid_txt(tmp_path):
    file = tmp_path / "sample.txt"
    file.write_text("NOVA DESK document testing", encoding="utf-8")

    result = extract_text(str(file))

    assert result == "NOVA DESK document testing"


def test_missing_file():
    try:
        extract_text("missing.txt")
        assert False, "Expected FileNotFoundError"
    except FileNotFoundError:
        pass


def test_unsupported_file(tmp_path):
    file = tmp_path / "sample.pdf"
    file.write_text("Dummy PDF content")

    try:
        extract_text(str(file))
        assert False, "Expected ValueError"
    except ValueError as error:
        assert str(error) == "Only TXT files are supported currently"


def test_empty_file(tmp_path):
    file = tmp_path / "empty.txt"
    file.write_text("", encoding="utf-8")

    try:
        extract_text(str(file))
        assert False, "Expected ValueError"
    except ValueError as error:
        assert str(error) == "Document is empty"


def test_invalid_encoding(tmp_path):
    file = tmp_path / "invalid.txt"
    file.write_bytes(bytes([0xFF, 0xFE, 0xFA]))

    try:
        extract_text(str(file))
        assert False, "Expected ValueError"
    except ValueError as error:
        assert str(error) == "Unable to read document encoding"