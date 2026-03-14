# 📖 Magic Book — AI-Powered Personalized Children's Storybook Generator

Magic Book is a full-stack web application that creates **personalized AI-generated children's storybooks**. Parents can either generate a brand-new story from scratch using AI, or pick a pre-designed story template and personalize it by embedding their child's face into the illustrations. The final output is a downloadable **PDF storybook** with custom images and text.

---

## 🏗️ Project Architecture

The project is divided into **3 independent services** that work together:

```
Magic Book/
├── backend/        → Python (FastAPI) — Core API, AI Story/Image generation, MongoDB
├── ai-engine/      → Node.js (Express) — PDF template processing & local face-swap pipeline
├── frontend/       → Next.js (React + TypeScript + Tailwind CSS) — User Interface
└── .venv/          → Shared Python virtual environment (optional)
```

### How They Connect

```
┌─────────────────────────────────────────────────────────────────┐
│                        FRONTEND (Next.js)                       │
│                     http://localhost:3000                        │
│                                                                 │
│   Home → Upload → Generate → Book Reader → Library → Games      │
│   Personalized Flow: Template → Upload Face → Processing        │
└────────────────┬───────────────────────┬────────────────────────┘
                 │ API Calls             │ API Calls
                 ▼                       ▼
┌────────────────────────┐   ┌───────────────────────────────────┐
│   BACKEND (FastAPI)    │   │     AI-ENGINE (Express.js)        │
│  http://localhost:8000 │   │    http://localhost:5001           │
│                        │   │                                   │
│  • Story Generation    │   │  • PDF Template Upload/Processing │
│    (Google Gemini AI)  │   │  • Face-Swap via local Python     │
│  • AI Image Generation │   │    (InsightFace + inswapper)      │
│    (NVIDIA API)        │   │  • Personalized PDF Rebuild       │
│  • Face Swap (FAL API) │   │    (pdf-lib)                      │
│  • PDF Generation      │   │                                   │
│    (ReportLab)         │   │  Calls Python scripts internally: │
│  • Audio Narration     │   │  scripts/face_swap.py             │
│    (edge-tts)          │   │  scripts/pdf_to_images.py         │
│  • MongoDB Database    │   │                                   │
└────────┬───────────────┘   └───────────────────────────────────┘
         │
         ▼
┌──────────────────┐
│  MongoDB Atlas   │
│  (Cloud DB)      │
│  DB: ai_kids_books│
└──────────────────┘
```

---

## ✨ Features

### 1. AI Story Generation (From Scratch)
- User enters a **title**, selects a **theme**, chooses a **language** (English / Hindi / Hinglish), and optionally uploads a reference image
- User can customize their hero: **name**, **outfit**, and **special power**
- **Google Gemini AI** generates an 11-page children's story (1 cover + 10 story pages) with detailed image prompts
- **NVIDIA API** generates unique illustrations for each page based on the AI image prompts
- Creates a downloadable **PDF storybook** via ReportLab

### 2. Personalized Storybook (Template-Based)
- 8 pre-designed story templates:
  - 🚀 Space Adventures
  - 🌳 Jungle Explorer
  - 🐬 Ocean Explorer
  - 🦖 Prehistoric Pal
  - 🦸 Superhero Academy
  - 🏰 Enchanted Kingdom
  - 🎪 Circus
  - 🌈 Rainbow Dreamland
- Each template has 6 pre-made pages with illustrations and `[HERO]` text placeholders
- User uploads their child's photo → **face is swapped** onto every illustration using **InsightFace** (local, CPU-based)
- Text personalizes automatically by replacing `[HERO]` with the child's name
- Generates a downloadable personalized PDF

### 3. Face-Swap Engine (Two Methods)
- **Local InsightFace** (via backend `image_service.py`): Free, runs on CPU using `buffalo_l` model + `inswapper_128.onnx`
- **FAL Cloud API** (via `face_swap_service.py`): Cloud-based face-swap for the `/face-swap` endpoint

### 4. AI-Engine — PDF Template Pipeline
- Upload any PDF storybook template → automatically extracts all pages as images
- Face-swap every illustration page with the child's photo using local Python scripts
- Rebuild the personalized PDF with swapped illustrations using `pdf-lib`

### 5. Interactive Book Reader
- Beautiful flip-book style reader with page navigation
- Background music and animated star effects
- Quest map showing story locations

### 6. Book Library
- View all previously generated books
- Delete old books
- Quick access to PDF download

### 7. Mini-Games Section
- 🎮 **Catcher** — Catch falling objects game
- 🍔 **Munch** — Food-themed game
- 🔮 **Orb Pop** — Pop the orbs game
- 🃏 **Pairs** — Memory card matching game
- 🔢 **Sequencer** — Number/pattern sequencing game
- 🎨 **Stickers** — Sticker decoration game

### 8. Audio Narration
- Auto-generates voice narration for each story page using **edge-tts**
- Supports English, Hindi, and Hinglish voices

---

## 🛠️ Tech Stack

| Component      | Technology                                    |
|----------------|-----------------------------------------------|
| **Frontend**   | Next.js 14, React 18, TypeScript, Tailwind CSS 4, Framer Motion |
| **Backend**    | Python 3.10+, FastAPI, Uvicorn                |
| **AI-Engine**  | Node.js 18+, Express.js, Sharp, pdf-lib       |
| **Database**   | MongoDB Atlas (cloud) via PyMongo / Motor     |
| **AI - Story** | Google Gemini AI (`gemini-flash-latest`)       |
| **AI - Images**| NVIDIA API (image generation)                 |
| **Face Swap**  | InsightFace + inswapper (local, CPU), FAL API (cloud) |
| **PDF**        | ReportLab (backend), pdf-lib (ai-engine)      |
| **Audio**      | edge-tts (Microsoft Neural TTS)               |

---

## 📋 Prerequisites — What You Need on Your Laptop

Before running this project, make sure you have the following installed:

### Required Software

| Software       | Version  | Download Link                                 |
|----------------|----------|-----------------------------------------------|
| **Node.js**    | 18+      | https://nodejs.org/                           |
| **Python**     | 3.10+    | https://www.python.org/downloads/             |
| **Git**        | Latest   | https://git-scm.com/downloads                 |
| **pip**        | Latest   | Comes with Python                             |

### Required API Keys

You will need to obtain these API keys and add them to the `.env` files:

| API Key            | Where to Get                                      | Used For              |
|--------------------|---------------------------------------------------|-----------------------|
| `GEMINI_API_KEY`   | https://aistudio.google.com/app/apikey            | Story generation      |
| `NVIDIA_API_KEY`   | https://build.nvidia.com/                         | Image generation      |
| `FAL_KEY`          | https://fal.ai/                                   | Cloud face-swap       |
| `REPLICATE_API_TOKEN` | https://replicate.com/                         | AI model access       |
| `MONGO_URI`        | https://cloud.mongodb.com/ (Create free cluster)  | Database              |

### Required AI Model (For Local Face-Swap)

Download the InsightFace model file and place it correctly:

1. Download `inswapper_128.onnx` from [InsightFace releases](https://github.com/deepinsight/insightface/releases)
2. Place it in `backend/models/` directory
3. The `buffalo_l` model will auto-download on first run via InsightFace

### Python Libraries That Need Special Attention

These libraries require additional system dependencies:

- **OpenCV** (`cv2`): Installed via `pip install opencv-python`
- **InsightFace**: Installed via `pip install insightface`
- **ONNX Runtime**: Installed via `pip install onnxruntime`

---

## 🚀 How to Set Up & Run — Step by Step

### Step 1: Clone or Copy the Project

```bash
# If you have the project as a zip, extract it
# If using Git:
git clone <repository-url>
cd "Magic Book"
```

---

### Step 2: Set Up the Backend (Python/FastAPI)

```bash
# Navigate to backend folder
cd backend

# Create a Python virtual environment
python -m venv venv

# Activate the virtual environment
# On Windows (PowerShell):
.\venv\Scripts\Activate.ps1
# On Windows (CMD):
.\venv\Scripts\activate.bat
# On Mac/Linux:
source venv/bin/activate

# Install all Python dependencies
pip install -r requirements.txt

# Additional dependencies (if not in requirements.txt)
pip install insightface onnxruntime opencv-python edge-tts
```

#### Configure Backend Environment Variables

Create/Edit the `.env` file in the `backend/` folder:

```env
GEMINI_API_KEY = your_gemini_api_key_here
NVIDIA_API_KEY = your_nvidia_api_key_here
MONGO_URI = your_mongodb_connection_string_here
FAL_KEY = your_fal_api_key_here
```

---

### Step 3: Set Up the AI-Engine (Node.js/Express)

```bash
# Navigate to ai-engine folder (from project root)
cd ai-engine

# Install Node.js dependencies
npm install
```

#### Configure AI-Engine Environment Variables

Create/Edit the `.env` file in the `ai-engine/` folder:

```env
PORT=5001
REPLICATE_API_TOKEN=your_replicate_api_token_here
OPENAI_API_KEY=your_openai_api_key_here

# Folders (keep as default)
UPLOAD_DIR=./server/uploads
TEMPLATE_DIR=./server/templates
OUTPUT_DIR=./server/output
```

#### Python Dependencies for AI-Engine Scripts

The AI-Engine calls Python scripts internally (`scripts/face_swap.py` and `scripts/pdf_to_images.py`). These scripts need Python packages:

```bash
# Make sure Python is accessible from the ai-engine directory
pip install insightface onnxruntime opencv-python pymupdf Pillow
```

---

### Step 4: Set Up the Frontend (Next.js)

```bash
# Navigate to frontend folder (from project root)
cd frontend

# Install Node.js dependencies
npm install
```

No `.env` file is required for the frontend. It connects to:
- Backend at `http://localhost:8000`
- AI-Engine at `http://localhost:5001`

---

## ▶️ Starting All Servers

You need **3 separate terminal windows** — one for each service.

### Terminal 1 — Start Backend (Port 8000)

```bash
cd backend
.\venv\Scripts\Activate.ps1      # Windows PowerShell
# source venv/bin/activate       # Mac/Linux

python -m uvicorn app.main:app --reload
```

✅ You should see: `AI Kids Book Backend Running 🚀`
📍 URL: **http://localhost:8000**

---

### Terminal 2 — Start AI-Engine (Port 5001)

```bash
cd ai-engine
npm run dev
```

✅ You should see: `PERSONALIZED STORYBOOK SERVER v1.0` banner
📍 URL: **http://localhost:5001**

---

### Terminal 3 — Start Frontend (Port 3000)

```bash
cd frontend
npm run dev
```

✅ You should see: `Ready` message from Next.js
📍 URL: **http://localhost:3000**

---

## 🌐 Access the Application

Once all 3 servers are running, open your browser and go to:

### **http://localhost:3000**

---

## 📂 Project File Structure (Detailed)

```
Magic Book/
│
├── backend/                         # Python FastAPI Backend
│   ├── app/
│   │   ├── main.py                  # FastAPI app entry point, CORS, routes
│   │   ├── config.py                # Environment variable loader
│   │   ├── book.py                  # Book model
│   │   ├── routes/
│   │   │   ├── upload.py            # POST /upload-photo — Upload photo + create order
│   │   │   ├── story.py             # POST /generate-story/:id — Generate AI story
│   │   │   ├── generate_book.py     # POST /generate-book/:id — Full book pipeline
│   │   │   ├── pdf.py               # POST /generate-pdf/:id, GET /download-pdf/:id
│   │   │   ├── book.py              # GET /book/:id, GET /books, DELETE /book/:id
│   │   │   ├── personalized_book.py # Personalized book flow (templates, orders)
│   │   │   └── face_swap.py         # POST /face-swap — Cloud face-swap endpoint
│   │   ├── services/
│   │   │   ├── db.py                # MongoDB connection (ai_kids_books database)
│   │   │   ├── story_service.py     # Gemini AI story & image prompt generation
│   │   │   ├── image_service.py     # NVIDIA image generation + InsightFace face-swap
│   │   │   ├── pdf_service.py       # PDF generation with ReportLab
│   │   │   ├── audio_service.py     # edge-tts narration (English/Hindi/Hinglish)
│   │   │   ├── template_service.py  # 8 pre-designed story templates
│   │   │   ├── order_service.py     # Order management (create, generate, PDF pipeline)
│   │   │   ├── personalized_service.py  # Personalized book generation pipeline
│   │   │   ├── face_swap_service.py # FAL.ai cloud face-swap service
│   │   │   ├── face_embedding.py    # Face embedding utilities
│   │   │   ├── identity_service.py  # Identity management
│   │   │   └── storage_service.py   # File storage utilities
│   │   ├── static/                  # Static assets
│   │   └── utils/                   # Utility functions
│   ├── models/                      # AI model files (inswapper_128.onnx)
│   ├── generated_images/            # AI-generated images output
│   ├── generated_pdfs/              # Generated PDF files output
│   ├── generated_audio/             # Generated audio narration files
│   ├── uploads/                     # User uploaded files (photos)
│   ├── requirements.txt             # Python dependencies
│   ├── generate_defaults.py         # Script to generate default template images
│   └── .env                         # Environment variables (API keys)
│
├── ai-engine/                       # Node.js Express AI Engine
│   ├── server.js                    # Express server — all API endpoints
│   ├── services/
│   │   ├── faceService.js           # Local InsightFace face-swap via Python scripts
│   │   └── pdfService.js            # PDF processing (extract, rebuild)
│   ├── scripts/
│   │   ├── face_swap.py             # Python script for InsightFace face-swap
│   │   └── pdf_to_images.py         # Python script for PDF → images extraction
│   ├── server/
│   │   ├── templates/               # Uploaded PDF templates storage
│   │   ├── uploads/                 # Uploaded child photos
│   │   └── output/                  # Generated personalized PDFs
│   ├── test.html                    # AI-Engine test/admin UI
│   ├── package.json                 # Node.js dependencies
│   └── .env                         # Environment variables
│
├── frontend/                        # Next.js Frontend
│   ├── app/
│   │   ├── page.tsx                 # Home page (hero, feature cards)
│   │   ├── layout.tsx               # Root layout (Navbar, background music, stars)
│   │   ├── globals.css              # Global CSS styles
│   │   ├── upload/page.tsx          # Upload page (title, theme, hero, image)
│   │   ├── generate/[orderId]/page.tsx  # Book generation progress page
│   │   ├── book/[orderId]/page.tsx  # Book reader (flip-book view)
│   │   ├── library/page.tsx         # All books library page
│   │   ├── download/[orderId]/page.tsx  # PDF download page
│   │   ├── personalized/
│   │   │   ├── page.tsx             # Template selection page
│   │   │   ├── preview/[templateId]/page.tsx   # Template preview page
│   │   │   ├── upload/[templateId]/page.tsx    # Face photo upload page
│   │   │   ├── processing/[orderId]/page.tsx   # Generation progress page
│   │   │   └── success/[orderId]/page.tsx      # Success / download page
│   │   ├── ai-engine/page.tsx       # AI-Engine test page
│   │   ├── games/
│   │   │   ├── page.tsx             # Games hub
│   │   │   ├── catcher/page.tsx     # Catcher game
│   │   │   ├── munch/page.tsx       # Munch game
│   │   │   ├── orb-pop/page.tsx     # Orb Pop game
│   │   │   ├── pairs/page.tsx       # Memory Pairs game
│   │   │   ├── sequencer/page.tsx   # Sequencer game
│   │   │   └── stickers/page.tsx    # Stickers game
│   │   ├── components/
│   │   │   ├── Navbar.tsx           # Navigation bar
│   │   │   ├── BookReader.tsx       # Book reader component
│   │   │   ├── BackgroundMusic.tsx  # Background music player
│   │   │   └── FlashScreen.tsx      # Splash/loading screen
│   │   └── utils/
│   │       └── faceSwapApi.ts       # Face-swap API helper
│   ├── lib/
│   │   └── api.ts                   # API base URL config
│   ├── public/
│   │   ├── defaults/                # Default template images
│   │   ├── music/                   # Background music files
│   │   └── sounds/                  # Sound effects
│   ├── package.json                 # Node.js dependencies
│   └── tsconfig.json                # TypeScript configuration
│
└── .venv/                           # Shared Python virtual environment (optional)
```

---

## 🔧 Troubleshooting

| Problem | Solution |
|---------|----------|
| `uvicorn: command not found` | Make sure the virtual environment is activated: `.\venv\Scripts\Activate.ps1` |
| `ModuleNotFoundError: No module named 'pymongo'` | Run `pip install -r requirements.txt` inside the backend venv |
| `ECONNREFUSED` on frontend | Make sure Backend (port 8000) and AI-Engine (port 5001) are running |
| `No face detected` error | Upload a clear, front-facing photo with good lighting |
| MongoDB connection error | Check your `MONGO_URI` in `.env` — make sure your IP is whitelisted in MongoDB Atlas |
| `inswapper_128.onnx not found` | Download the model and place it in `backend/models/` |
| Python not found in AI-Engine | Install Python 3.10+ and make sure `python` or `py` is in your system PATH |
| Port already in use | Kill the process using that port, or change the port in `.env` |

---

## 📧 Support

If you face any issues setting up the project, check the following:

1. All 3 terminals are running without errors
2. All API keys in `.env` files are valid and not expired
3. MongoDB Atlas cluster is active and IP is whitelisted
4. Node.js and Python versions meet the minimum requirements

---

**Made with ❤️ by Magic Book Team**
#   M a g i c - B o o k  
 