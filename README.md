# Sprite Animator

Automated sprite animation pipeline using Google Gemini Veo 3.1 API.

## Features

- Image-to-video animation using Google Gemini Veo 3.1
- Automatic frame extraction with FFmpeg
- Background removal for transparent sprites
- Sprite sheet generation with JSON metadata
- PixiJS canvas display with playback controls

## Prerequisites

- Node.js 18+ 
- Python 3.8+
- FFmpeg installed and in PATH

## Setup

1. Install Node.js dependencies:
```bash
npm install
```

2. Install Python dependencies:
```bash
pip install -r requirements.txt
```

3. Create `.env` file with your Google Gemini API key:
```bash
cp .env.example .env
# Edit .env and add your GEMINI_API_KEY
```

4. Start the server:
```bash
npm start
```

5. Open http://localhost:3000 in your browser

## Usage

1. Upload a reference image
2. (Optional) Customize the animation prompt
3. Click "Generate Animation"
4. Wait for video generation (11s - 6 minutes)
5. Frames are automatically extracted and processed
6. View animated sprite on canvas
7. Download sprite sheet and JSON

## API Endpoints

- `POST /api/animate` - Start animation generation
- `GET /api/status/:operationId` - Check generation status
- `POST /api/process/:videoId` - Process video into sprites

## Cost

Google Gemini Veo 3.1 charges per second of generated video. Check [pricing](https://ai.google.dev/pricing) for current rates.

