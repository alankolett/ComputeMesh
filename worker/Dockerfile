FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY tasks.py worker_node.py ./
COPY tests ./tests

# Security: run worker isolated as non-root user
RUN useradd --create-home --shell /bin/bash workeruser && chown -R workeruser:workeruser /app
USER workeruser

CMD ["python", "worker_node.py"]
