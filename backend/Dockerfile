# Backend container for the AV Empty-Region Analyzer.
# Includes ffmpeg/ffprobe, which the analysis pipeline shells out to.
FROM python:3.12-slim

# ffmpeg provides both ffmpeg and ffprobe binaries on PATH.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

# Hosts (Render/Railway/Fly) inject $PORT; default to 8000 for local runs.
ENV PORT=8000
EXPOSE 8000
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT}"]
