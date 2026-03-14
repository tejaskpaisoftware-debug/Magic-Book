# Use Python 3.10 as the base image
FROM python:3.10-slim

# Set the working directory in the container
WORKDIR /app

# Install system dependencies for OpenCV and InsightFace
RUN apt-get update && apt-get install -y \
    libgl1-mesa-glx \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

# Copy the requirements file into the container
COPY requirements.txt .

# Install the Python dependencies
RUN pip install --no-cache-dir -r requirements.txt

# Copy the rest of the application code into the container
COPY . .

# Ensure the models directory exists and the model file is placed correctly
# (Assuming it's copied with the rest of the application or downloaded here)
# If downloading:
# RUN mkdir -p models && curl -L https://some-url/inswapper_128.onnx -o models/inswapper_128.onnx

# Create necessary directories
RUN mkdir -p generated_images generated_pdfs generated_audio uploads/faces

# Expose the port the app runs on
EXPOSE 8000

# Command to run the application using Gunicorn and Uvicorn workers
CMD ["gunicorn", "-k", "uvicorn.workers.UvicornWorker", "--bind", "0.0.0.0:8000", "app.main:app", "--timeout", "300"]
