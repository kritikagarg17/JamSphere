FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
# Runs as an unprivileged user, not root.
RUN useradd --system --create-home app
COPY . .
USER app
EXPOSE 5000
# Render's free instances have 512 MB: one worker with two threads fits; the 60 s timeout covers a cold start.
# PORT comes from the host (Render sets it); 5000 for docker compose.
CMD exec gunicorn --bind "0.0.0.0:${PORT:-5000}" --workers 1 --threads 2 --timeout 60 app:app
