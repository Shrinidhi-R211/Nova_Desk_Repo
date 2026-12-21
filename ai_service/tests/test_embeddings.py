import pytest
from types import SimpleNamespace

from services import embeddings


# Test successful embedding generation
def test_generate_embedding_success(monkeypatch):

    monkeypatch.setattr(embeddings, "API_KEY", "test-api-key")

    expected_values = [0.1, 0.2, 0.3]

    response = SimpleNamespace(
        embeddings=[
            SimpleNamespace(values=expected_values)
        ]
    )

    fake_client = SimpleNamespace(
        models=SimpleNamespace(
            embed_content=lambda **kwargs: response
        )
    )

    monkeypatch.setattr(
        embeddings.genai,
        "Client",
        lambda api_key: fake_client
    )

    result = embeddings.generate_embedding("Hello NOVA DESK")

    assert result == expected_values


# Test empty text
def test_generate_embedding_empty_text():

    with pytest.raises(ValueError):
        embeddings.generate_embedding("")


# Test whitespace text
def test_generate_embedding_whitespace():

    with pytest.raises(ValueError):
        embeddings.generate_embedding("   ")


# Test non-string input
def test_generate_embedding_invalid_input():

    with pytest.raises(TypeError):
        embeddings.generate_embedding(123)


# Test missing API key
def test_generate_embedding_missing_api_key(monkeypatch):

    monkeypatch.setattr(embeddings, "API_KEY", None)

    with pytest.raises(ValueError):
        embeddings.generate_embedding("Hello NOVA DESK")


# Test Gemini API failure
def test_generate_embedding_api_failure(monkeypatch):

    monkeypatch.setattr(embeddings, "API_KEY", "test-api-key")

    def mock_embed_content(**kwargs):
        raise RuntimeError("Gemini API failed")

    fake_client = SimpleNamespace(
        models=SimpleNamespace(
            embed_content=mock_embed_content
        )
    )

    monkeypatch.setattr(
        embeddings.genai,
        "Client",
        lambda api_key: fake_client
    )

    with pytest.raises(RuntimeError):
        embeddings.generate_embedding("Hello NOVA DESK")