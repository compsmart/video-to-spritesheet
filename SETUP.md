# Setup Instructions

## Prerequisites Installation

### 1. Node.js
Already installed ✓

### 2. Python Dependencies
```bash
pip install rembg Pillow numpy
```
✓ Installed

### 3. FFmpeg (Required for video processing)

**Windows:**

Option A - Using Chocolatey (recommended):
```bash
choco install ffmpeg
```

Option B - Manual installation:
1. Download FFmpeg from https://www.gyan.dev/ffmpeg/builds/
2. Extract to C:\ffmpeg
3. Add C:\ffmpeg\bin to your System PATH
4. Restart terminal

**macOS:**
```bash
brew install ffmpeg
```

**Linux:**
```bash
sudo apt update
sudo apt install ffmpeg
```

### 4. Google Gemini API Key

1. Go to https://ai.google.dev/
2. Sign in with your Google account
3. Create an API key
4. Add it to your `.env` file:
```
GEMINI_API_KEY=your_api_key_here
```

## Running the Application

1. Start the server:
```bash
npm start
```

2. Open your browser to http://localhost:3000

3. Upload your reference image (e.g., reference.png)

4. Click "Generate Animation"

5. Wait for processing (30-60 seconds in demo mode)

6. View your animated sprite on the canvas!

## Demo Mode

Currently, the application runs in demo mode which:
- Simulates video generation (doesn't call actual Gemini Veo API)
- Creates frames by duplicating the reference image
- This allows testing the pipeline without API costs

To use the real Gemini Veo API:
1. Add your GEMINI_API_KEY to .env
2. Uncomment the actual API calls in server.js
3. The video generation will take 11s - 6 minutes

## Troubleshooting

**FFmpeg not found:**
- Install FFmpeg following the instructions above
- Make sure it's in your PATH
- Restart your terminal

**Python packages not found:**
- Activate your Python virtual environment if using one
- Install with: `pip install -r requirements.txt`

**Port already in use:**
- Change PORT in .env file
- Or kill the process using port 3000

**Background removal slow:**
- This is normal - rembg downloads AI models on first run
- Subsequent runs will be faster

