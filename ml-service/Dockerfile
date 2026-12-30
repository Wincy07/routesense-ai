FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir numpy pandas starlette uvicorn
COPY . .
RUN python train.py
EXPOSE 8000
CMD ["python", "-u", "app.py"]
