from pathlib import Path

from services.ingestion import extract_text
from services.chunking import chunk_text
from services.embeddings import generate_embedding
from services.vector_store import (
    store_chunks,
    search_similar_chunks,
    delete_document
)
from services.answer_generation import generate_answer
from services.file_download import download_document


def process_document(
    file_path: str,
    document_id: str,
    file_name: str
):
    """
    Process a document and store its chunks in ChromaDB.
    """
def index_document_from_url(
    document_id: str,
    file_url: str,
    file_name: str,
    mime_type: str
):
    """
    Download a document, process it, store its embeddings,
    and delete the temporary file.
    """

    temporary_file = None

    try:
        # Download document from Supabase
        temporary_file = download_document(
            file_url=file_url,
            file_name=file_name,
            mime_type=mime_type
        )

        # Process and store document in ChromaDB
        result = process_document(
            file_path=temporary_file,
            document_id=document_id,
            file_name=file_name
        )

        return result

    finally:
        # Delete temporary file after processing
        if temporary_file:
            Path(temporary_file).unlink(missing_ok=True)

    # Step 1: Extract document text
    text = extract_text(file_path)

    # Step 2: Split text into chunks
    chunks = chunk_text(text)

    # Step 3: Generate document embeddings
    embeddings = [
        generate_embedding(chunk)
        for chunk in chunks
    ]

    # Step 4: Store chunks using MongoDB document ID
    stored_count = store_chunks(
        document_id,
        file_name,
        chunks,
        embeddings
    )

    return {
        "document_id": document_id,
        "status": "success",
        "chunks": stored_count
    }


def retrieve_documents(
    question: str,
    document_ids: list[str],
    n_results: int = 3
):
    """
    Retrieve relevant chunks only from permitted documents.
    """

    if not question.strip():
        raise ValueError("Question cannot be empty")

    if not document_ids:
        return []

    # Generate query embedding
    query_embedding = generate_embedding(
        question,
        task_type="RETRIEVAL_QUERY"
    )

    # Search only permitted documents
    results = search_similar_chunks(
        query_embedding,
        document_ids,
        n_results
    )

    return results


def answer_question(
    question: str,
    document_ids: list[str],
    n_results: int = 3
):
    """
    Generate an AI answer using only permitted documents.
    """

    # Retrieve relevant document chunks
    results = retrieve_documents(
        question,
        document_ids,
        n_results
    )

    # No documents or matching results
    if not results:
        return {
            "question": question,
            "answer": "I don't have enough information to answer this question.",
            "sources": [],
            "status": "no_answer"
        }

    # Prepare context
    context = "\n\n".join(
        result["text"] for result in results
    )

    # Generate grounded answer
    answer = generate_answer(
        question,
        context
    )

    # Collect unique document sources
    sources = []
    seen_document_ids = set()

    for result in results:
        document_id = result["document_id"]

        if document_id not in seen_document_ids:
            sources.append({
                "document_id": document_id,
                "file_name": result["file_name"]
            })
            seen_document_ids.add(document_id)

    return {
        "question": question,
        "answer": answer,
        "sources": sources,
        "status": "success"
    }


def remove_document(document_id: str):
    """
    Remove all chunks belonging to a document.
    """

    return delete_document(document_id)
