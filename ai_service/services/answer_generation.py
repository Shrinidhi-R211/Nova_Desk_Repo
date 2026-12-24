from google import genai
from dotenv import load_dotenv
import os


# Load environment variables
load_dotenv()

# Get Gemini API key
API_KEY = os.getenv("GEMINI_API_KEY")

# Create Gemini client
client = genai.Client(api_key=API_KEY)


def generate_answer(question: str, context: str) -> str:
    """
    Generate an answer using retrieved document context.
    """

    if not question.strip():
        raise ValueError("Question cannot be empty")

    if not context.strip():
        return "I don't have enough information to answer this question."

    prompt = f"""
    You are NOVA DESK AI Assistant.

    Answer the user's question using ONLY the
    information provided in the context.

    If the answer is not available in the context,
    say that you don't have enough information.

    Context:
    {context}

    Question:
    {question}

    Provide a clear and simple answer.
    """

    response = client.models.generate_content(
        model="gemini-3.5-flash-lite",
        contents=prompt
    )

    if not response.text:
        raise ValueError("Gemini returned an empty response")

    return response.text.strip()