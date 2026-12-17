FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
# Runs as an unprivileged user, not root.
RUN useradd --system --create-home app
COPY . .
USER app
EXPOSE 8000
# PORT comes from the host (Render sets it); 8000 for docker compose. No Server header in responses.
CMD exec uvicorn main:app --host 0.0.0.0 --port "${PORT:-8000}" --no-server-header
