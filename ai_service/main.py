import os
import secrets

from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException, Depends
from pydantic import BaseModel
from services.rag_pipeline import (
    index_document_from_url,
    remove_document,
    answer_question
)

load_dotenv()

# Create FastAPI application
app = FastAPI(
    title="NOVA DESK AI Service",
    description="AI-powered document question answering service",
    version="1.0.0"
)

# Document indexing request model
class IndexDocumentRequest(BaseModel):
    document_id: str
    file_url: str
    file_name: str
    mime_type: str

# AI question request model
class AskRequest(BaseModel):
    question: str
    document_ids: list[str]

# API key authentication
def verify_api_key(
    api_key: str = Header(default=None, alias="X-AI-Service-Key")
):
    expected_key = os.getenv("AI_SERVICE_KEY")

    if not expected_key:
        raise HTTPException(
            status_code=503,
            detail="AI service authentication is not configured"
        )

    if not api_key or not secrets.compare_digest(api_key, expected_key):
        raise HTTPException(
            status_code=401,
            detail="Invalid or missing API key"
        )

    return True


# Root endpoint - authentication required
@app.get("/", dependencies=[Depends(verify_api_key)])
def home():
    return {
        "message": "Welcome to NOVA DESK AI Service"
    }


# Health check - no authentication required
@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "service": "NOVA DESK AI Service"
    }

# Document indexing endpoint
@app.post("/documents/index", dependencies=[Depends(verify_api_key)])
def index_document(request: IndexDocumentRequest):

    try:
        result = index_document_from_url(
            document_id=request.document_id,
            file_url=request.file_url,
            file_name=request.file_name,
            mime_type=request.mime_type
        )

        return result

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail={
                "status": "error",
                "message": str(error)
            }
        )

# Document deletion endpoint
@app.delete(
    "/documents/{document_id}",
    dependencies=[Depends(verify_api_key)]
)
def delete_document_endpoint(document_id: str):

    try:
        result = remove_document(document_id)
        return result

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail={
                "status": "error",
                "message": str(error)
            }
        )

    except Exception:
        raise HTTPException(
            status_code=500,
            detail={
                "status": "error",
                "message": "Unable to delete document"
            }
        )

# AI question-answering endpoint
@app.post("/ask", dependencies=[Depends(verify_api_key)])
def ask_question_endpoint(request: AskRequest):

    try:
        if not request.question.strip():
            raise HTTPException(
                status_code=400,
                detail={
                    "status": "error",
                    "message": "Question cannot be empty"
                }
            )

        result = answer_question(
            question=request.question,
            document_ids=request.document_ids
        )

        return result

    except HTTPException:
        raise

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail={
                "status": "error",
                "message": str(error)
            }
        )

    except Exception:
        raise HTTPException(
            status_code=500,
            detail={
                "status": "error",
                "message": "Unable to generate an answer"
            }
        )
