import chromadb
from pathlib import Path


# ChromaDB persistent storage directory
DB_PATH = Path(__file__).resolve().parent.parent / "chroma_db"


# Create persistent ChromaDB client
client = chromadb.PersistentClient(
    path=str(DB_PATH)
)


# Create or access document collection
collection = client.get_or_create_collection(
    name="nova_desk_documents",
    metadata={"description": "NOVA DESK document embeddings"}
)


def get_collection():
    """
    Return the ChromaDB collection.
    """
    return collection


def store_chunks(
    document_id: str,
    file_name: str,
    chunks: list[str],
    embeddings: list[list[float]]
):
    """
    Store document chunks and embeddings in ChromaDB.
    Replace existing chunks when the same document is indexed again.
    """

    if not isinstance(document_id, str) or not document_id.strip():
        raise ValueError("Document ID cannot be empty")

    if not isinstance(file_name, str) or not file_name.strip():
        raise ValueError("File name cannot be empty")

    if not chunks:
        raise ValueError("Chunks cannot be empty")

    if len(chunks) != len(embeddings):
        raise ValueError("Chunks and embeddings count must match")

    if any(not isinstance(chunk, str) or not chunk.strip() for chunk in chunks):
        raise ValueError("Chunks must contain non-empty strings")

    if any(not embedding for embedding in embeddings):
        raise ValueError("Embeddings cannot be empty")

    # Remove old chunks belonging to this document
    collection.delete(
        where={"document_id": document_id}
    )

    # Generate unique IDs for chunks
    ids = [
        f"{document_id}_{index}"
        for index in range(len(chunks))
    ]

    # Store document metadata
    metadatas = [
        {
            "document_id": document_id,
            "file_name": file_name,
            "chunk_index": index
        }
        for index in range(len(chunks))
    ]

    # Store new chunks and embeddings
    collection.upsert(
        ids=ids,
        documents=chunks,
        embeddings=embeddings,
        metadatas=metadatas
    )

    return len(chunks)


def search_similar_chunks(
    query_embedding: list[float],
    document_ids: list[str],
    n_results: int = 3
):
    """
    Search for relevant chunks only within permitted document IDs.
    An empty document ID list returns no results.
    """

    if not query_embedding:
        raise ValueError("Query embedding cannot be empty")

    if n_results <= 0:
        raise ValueError("Number of results must be greater than zero")

    if not isinstance(document_ids, list):
        raise TypeError("Document IDs must be a list")

    if not document_ids:
        return []

    if any(not isinstance(doc_id, str) or not doc_id.strip() for doc_id in document_ids):
        raise ValueError("Document IDs must contain non-empty strings")

    # Search only inside permitted documents
    results = collection.query(
        query_embeddings=[query_embedding],
        n_results=n_results,
        where={
            "document_id": {
                "$in": document_ids
            }
        },
        include=["documents", "metadatas", "distances"]
    )

    search_results = []

    if not results["ids"] or not results["ids"][0]:
        return []

    for index in range(len(results["ids"][0])):
        metadata = results["metadatas"][0][index]

        search_results.append({
            "id": results["ids"][0][index],
            "text": results["documents"][0][index],
            "document_id": metadata["document_id"],
            "file_name": metadata["file_name"],
            "distance": results["distances"][0][index]
        })

    return search_results


def delete_document(document_id: str):
    """
    Delete all chunks belonging to a document.
    """

    if not isinstance(document_id, str) or not document_id.strip():
        raise ValueError("Document ID cannot be empty")

    # Delete all chunks associated with this document
    collection.delete(
        where={"document_id": document_id}
    )

    return {
        "document_id": document_id,
        "status": "success"
    }