# Use Node.js as the base image
FROM node:18-slim

# Install Python 3 and Pip for InsightFace scripts
RUN apt-get update && apt-get install -y \
    python3 \
    python3-pip \
    libgl1-mesa-glx \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

# Set the working directory
WORKDIR /app

# Copy Node.js dependencies
COPY package*.json ./
RUN npm install --production

# Install Python dependencies for scripts
RUN pip3 install --no-cache-dir insightface onnxruntime-silicon opencv-python-headless pymupdf Pillow numpy==1.23.5 --break-system-packages || \
    pip3 install --no-cache-dir insightface onnxruntime opencv-python-headless pymupdf Pillow numpy==1.23.5 --break-system-packages

# Copy the application code
COPY . .

# Create necessary directories for job storage
RUN mkdir -p server/uploads server/templates server/output

# Manually create the insightface model directory if needed
RUN mkdir -p /root/.insightface/models/

# If possible, the user should provide the inswapper_128.onnx model
# It will be looked for in /root/.insightface/models/inswapper_128.onnx
# We can copy it from the backend if it exists there during the build context or download it.
# RUN cp /app/backend/models/inswapper_128.onnx /root/.insightface/models/ 

# Expose the port
EXPOSE 5001

# Start the server
CMD ["node", "server.js"]
