import pytest

from services.file_download import download_document


def test_missing_download_details():
    with pytest.raises(ValueError, match="required"):
        download_document("", "sample.txt", "text/plain")


def test_unsupported_file_format():
    with pytest.raises(ValueError, match="Unsupported file format"):
        download_document(
            "https://example.supabase.co/sample.xlsx",
            "sample.xlsx",
            "application/octet-stream"
        )


def test_invalid_mime_type():
    with pytest.raises(ValueError, match="do not match"):
        download_document(
            "https://example.supabase.co/sample.pdf",
            "sample.pdf",
            "text/plain"
        )


def test_non_https_url():
    with pytest.raises(ValueError, match="valid HTTPS Supabase URLs"):
        download_document(
            "http://example.supabase.co/sample.txt",
            "sample.txt",
            "text/plain"
        )


def test_non_supabase_url():
    with pytest.raises(ValueError, match="valid HTTPS Supabase URLs"):
        download_document(
            "https://example.com/sample.txt",
            "sample.txt",
            "text/plain"
        )


def test_invalid_supabase_hostname():
    with pytest.raises(ValueError, match="valid HTTPS Supabase URLs"):
        download_document(
            "https://supabase.co/sample.txt",
            "sample.txt",
            "text/plain"
        )