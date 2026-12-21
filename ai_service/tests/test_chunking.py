import pytest
from services.chunking import chunk_text


def test_chunk_text_success():
    text = "NOVA DESK " * 100

    chunks = chunk_text(text, 100, 20)

    assert len(chunks) > 1
    assert all(len(chunk) <= 100 for chunk in chunks)


def test_chunk_overlap():
    text = "NOVA DESK " * 30

    chunks = chunk_text(text, 100, 20)

    assert chunks[0][-20:] == chunks[1][:20]


def test_empty_text():
    with pytest.raises(ValueError, match="Input text cannot be empty"):
        chunk_text("", 100, 20)


def test_invalid_chunk_size():
    with pytest.raises(ValueError, match="Chunk size must be greater than zero"):
        chunk_text("Sample text", 0, 0)


def test_negative_overlap():
    with pytest.raises(ValueError, match="Overlap cannot be negative"):
        chunk_text("Sample text", 100, -10)


def test_overlap_too_large():
    with pytest.raises(ValueError, match="Overlap must be smaller than chunk size"):
        chunk_text("Sample text", 100, 100)


def test_non_string_input():
    with pytest.raises(TypeError, match="Input must be a string"):
        chunk_text(123, 100, 20)