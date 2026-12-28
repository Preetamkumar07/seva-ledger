FROM python:3.12-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends gcc libc6-dev && rm -rf /var/lib/apt/lists/*

COPY c_modules /app/c_modules
RUN gcc -O2 -Wall -Wextra -std=c99 -fPIC -shared /app/c_modules/fefo/fefo.c -o /app/c_modules/fefo/libfefo.so

COPY backend/requirements.txt /app/backend/requirements.txt
RUN pip install --no-cache-dir -r /app/backend/requirements.txt psycopg[binary]>=3.2.0

COPY backend /app/backend
WORKDIR /app/backend

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
