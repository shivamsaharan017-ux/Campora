FROM python:3.12-slim

WORKDIR /app
COPY index.html styles.css app.js server.py frontend_server.py run_local.py README.md ./

ENV CAMPORA_HOST=0.0.0.0
ENV CAMPORA_PORT=8000
EXPOSE 8000

CMD ["python", "server.py"]
