import uvicorn
from app.config import load_settings

if __name__ == "__main__":
    settings = load_settings()
    uvicorn.run("app.main:app", host=settings.ai_service_host, port=settings.ai_service_port,
                access_log=False)

