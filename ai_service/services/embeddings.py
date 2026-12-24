import os

from dotenv import load_dotenv
from google import genai
from google.genai import types


# Load environment variables from .env
load_dotenv()

# Get Gemini API key
API_KEY = os.getenv("GEMINI_API_KEY")


def generate_embedding(
    text: str,
    task_type: str = "RETRIEVAL_DOCUMENT"
) -> list[float]:
    """
    Convert text into a numerical embedding using Gemini.
    """

    # Validate input
    if not isinstance(text, str):
        raise TypeError("Input must be a string")

    if not text.strip():
        raise ValueError("Input text cannot be empty")

    # Check API key
    if not API_KEY:
        raise ValueError("GEMINI_API_KEY is not configured")

    # Create Gemini client
    client = genai.Client(api_key=API_KEY)

    # Generate embedding
    response = client.models.embed_content(
        model="gemini-embedding-001",
        contents=text,
        config=types.EmbedContentConfig(
            task_type=task_type,
            output_dimensionality=768
        )
    )

    # Return embedding values
    return response.embeddings[0].values