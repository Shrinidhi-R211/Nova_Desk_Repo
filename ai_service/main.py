from fastapi import FastAPI

# Create FastAPI application
app = FastAPI(
    title="NOVA DESK AI Service",
    description="AI-powered document question answering service",
    version="1.0.0"
)


# Root endpoint
@app.get("/")
def home():
    return {
        "message": "Welcome to NOVA DESK AI Service"
    }


# Health check endpoint
@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "service": "NOVA DESK AI Service"
    }