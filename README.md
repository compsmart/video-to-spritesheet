# Sprite Animator

An AI-powered sprite animation pipeline that converts images or videos into transparent sprite sheets for game development and animation projects. Features advanced background removal, frame editing, and multiple export formats.

<a href="https://www.youtube.com/watch?v=3Xfr41zAqy4" target="_blank">
  <img src="https://img.youtube.com/vi/3Xfr41zAqy4/maxresdefault.jpg" alt="Sprite Animator Demo Video" width="500">
</a>

[Watch on YouTube →](https://www.youtube.com/watch?v=3Xfr41zAqy4)

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Technical Architecture](#technical-architecture)
- [Installation](#installation)
- [Configuration](#configuration)
- [Usage](#usage)
- [Workflow Explained](#workflow-explained)
- [Output Formats](#output-formats)
- [API Reference](#api-reference)
- [Project Management](#project-management)
- [Troubleshooting](#troubleshooting)

---

## Overview

Sprite Animator is a complete pipeline for creating transparent sprite sheets from images and videos. It combines AI video generation (via KIE.ai Veo 3.1), intelligent background removal, frame editing, and sprite sheet generation into a single streamlined workflow.

**Primary Use Cases:**
- Generate animated sprites from static images using AI
- Process existing animation videos into sprite sheets
- Create looping animations with customizable parameters
- Produce game-ready assets with transparent backgrounds

---

## Features

### AI Video Generation
- **Image-to-video animation** using KIE.ai Veo 3.1 API
- **Text-to-video** generation with custom prompts
- **Looping animations** with first and last frame support
- **Reference images** for consistent asset styling
- Multiple video durations (4s, 6s, 8s)
- Vertical (9:16) and landscape (16:9) aspect ratios
- Demo mode for testing without API costs

### Frame Processing
- **Automatic frame extraction** from videos at configurable FPS
- **Square cropping** to remove letterboxing
- **Auto-crop** to eliminate empty space around sprites
- **Frame-by-frame editor** for precise control
- **Individual frame reprocessing** with custom settings
- Frame selection/exclusion for sprite sheets

### Background Removal
- **AI-based removal** using rembg (U2-Net model)
- **Color-based removal** with adjustable tolerance
- **Flood fill mode** for edge-connected regions
- **Replace mode** for color matching throughout the image
- **Auto-detection** of background colors
- **Edge cleanup** and feathering options
- Frame-by-frame customization

### Export Options
- **PNG sprite sheets** with transparency
- **WebP sprite sheets** with quality control
- **Animated GIFs** with transparency and compression
- **JSON metadata** for game engines
- **Individual frames** (raw, transparent, or cropped)
- Configurable sprite sheet columns and dimensions

### Project Management
- **Save and resume** projects at any point
- **Project history** with thumbnails and metadata
- **Batch operations** across frames
- **Project export** and cleanup tools

---

## Technical Architecture

### Backend Stack
- **Node.js** (v18+) with Express.js server
- **FFmpeg** for video processing and frame extraction
- **Python 3.8+** for background removal scripts
- **Sharp** for image manipulation and sprite sheet generation
- **Multer** for file upload handling

### Frontend Stack
- **Vanilla JavaScript** with modern ES6+ features
- **HTML5 Canvas** for frame preview
- **CSS Grid** for responsive layouts
- **Fetch API** for asynchronous communication

### AI Services
- **KIE.ai Veo 3.1 API** for video generation
- **rembg** (U2-Net) for AI background removal
- **Basic-FTP** for image hosting (required by KIE.ai)

### Project Structure
```
sprite-animator/
├── server.js                 # Main Express server
├── public/                   # Frontend files
│   ├── index.html           # Main UI
│   ├── animator.js          # Frontend logic
│   └── styles.css           # Styling
├── scripts/                  # Processing modules
│   ├── kie-video.js         # KIE.ai API integration
│   ├── process-video.js     # Frame extraction
│   ├── generate-spritesheet.js # Sprite generation
│   ├── auto-crop.js         # Auto-cropping logic
│   ├── project-manager.js   # Project persistence
│   ├── remove-bg.py         # AI background removal
│   ├── remove-bg-color.py   # Color-based removal
│   └── detect-bg-color.py   # Background detection
├── projects/                 # Project storage
├── uploads/                  # Temporary uploads
├── output/                   # Generated files
└── temp/                     # Temporary processing
```

---

## Installation

### Prerequisites

You need the following installed on your system:

1. **Node.js 18 or higher**
   - Download from [nodejs.org](https://nodejs.org/)
   - Verify: `node --version`

2. **Python 3.8 or higher**
   - Download from [python.org](https://www.python.org/)
   - Verify: `python --version`

3. **FFmpeg**
   - **Windows:**
     - Via Chocolatey: `choco install ffmpeg`
     - Manual: Download from [gyan.dev/ffmpeg](https://www.gyan.dev/ffmpeg/builds/), extract to `C:\ffmpeg`, add `C:\ffmpeg\bin` to PATH
   - **macOS:**
     - Via Homebrew: `brew install ffmpeg`
   - **Linux:**
     - Ubuntu/Debian: `sudo apt update && sudo apt install ffmpeg`
     - Fedora: `sudo dnf install ffmpeg`
   - Verify: `ffmpeg -version`

### Step-by-Step Installation

#### 1. Clone or Download the Repository

```bash
cd your-projects-directory
# If using git:
git clone <repository-url> sprite-animator
cd sprite-animator
```

#### 2. Install Node.js Dependencies

```bash
npm install
```

**Key Dependencies:**
- `express` (v4.18.2) - Web server framework
- `multer` (v1.4.5) - File upload handling
- `sharp` (v0.33.1) - Image processing and sprite generation
- `@google/genai` (v1.34.0) - Google Gemini integration (future use)
- `basic-ftp` (v5.1.0) - FTP upload for image hosting
- `dotenv` (v16.3.1) - Environment configuration
- `cors` (v2.8.5) - Cross-origin resource sharing
- `gifsicle` (v7.0.1) - GIF optimization
- `node-fetch` (v3.3.2) - HTTP requests

#### 3. Install Python Dependencies

```bash
pip install -r requirements.txt
```

**Key Dependencies:**
- `rembg` (v2.0.57) - AI-powered background removal using U2-Net deep learning model
- `Pillow` (v10.2.0) - Python Imaging Library for image manipulation
- `numpy` (v1.26.3) - Numerical computing for image data processing

**Note:** First run of `rembg` will download ~176MB AI model to your home directory.

#### 4. Create Configuration File

Create a `.env` file in the project root:

```bash
# KIE.ai Veo 3.1 API Key
# Get your API key from https://kie.ai/
KIE_API_KEY=your_api_key_here

# Server Configuration
PORT=3000
```

**Getting a KIE.ai API Key:**
1. Visit [kie.ai](https://kie.ai/)
2. Sign up or log in
3. Navigate to API settings
4. Generate a new API key
5. Copy the key to your `.env` file

**Note:** The application works in demo mode without an API key, but cannot generate AI videos.

#### 5. Start the Server

```bash
npm start
```

You should see:
```
🚀 Sprite Animator Server running on http://localhost:3000
📁 Upload directory: C:\path\to\uploads
📁 Output directory: C:\path\to\output
✓ KIE.ai API key configured
✓ FTP upload enabled for public image access
```

#### 6. Open the Application

Open your browser and navigate to:
```
http://localhost:3000
```

---

## Configuration

### Environment Variables

All configuration is managed through the `.env` file:

| Variable | Description | Default | Required |
|----------|-------------|---------|----------|
| `KIE_API_KEY` | KIE.ai Veo 3.1 API key for video generation | None | No (demo mode available) |
| `PORT` | Server port | 3000 | No |

### FTP Configuration

If you need to configure FTP upload for custom hosting (required for KIE.ai to access your images):

Edit `scripts/ftp-upload.js` with your FTP credentials:
```javascript
const FTP_CONFIG = {
  host: 'your-ftp-host.com',
  user: 'your-username',
  password: 'your-password',
  secure: false
};
```

---

## Usage

### Method 1: Generate Video from Image (AI-Powered)

1. Navigate to **Generate Video** tab
2. Upload a reference image (PNG/JPEG, max 20MB)
3. Enter an animation prompt (e.g., "Character walking forward smoothly")
4. Configure options:
   - **Video Duration:** 4s, 6s, or 8s
   - **Looping:** Enable for seamless loops
   - **Background Removal:** AI or Color-based
   - **Crop to Square:** Remove letterboxing
5. Click **Generate Animation**
6. Wait for processing (30-60 seconds)
7. Review extracted frames
8. Continue to background removal and sprite generation

### Method 2: Process Existing Video

1. Navigate to **Process Video** tab
2. Upload a video file (MP4/WebM/MOV, max 500MB)
3. Configure background removal settings:
   - **Method:** AI or Color-based
   - **Color:** Hex color code or auto-detect
   - **Tolerance:** 0-255 (default: 70)
   - **Mode:** Flood (edges) or Replace (all)
4. Click **Start Processing**
5. Review frames in editor
6. Adjust individual frames as needed
7. Export sprite sheet

### Frame Editor Features

After frame extraction, you enter the **Frame Editor** where you can:

**Preview Controls:**
- Play/pause animation preview
- Adjust playback speed (1-30 FPS)
- Step through frames individually
- Zoom in/out on frames

**Frame Operations:**
- **Reprocess:** Re-run background removal on selected frames
- **Restore:** Revert frames to original
- **Exclude:** Remove frames from final sprite sheet
- **Auto-crop:** Trim empty space around sprites

**Background Adjustment:**
- Change removal method per frame
- Adjust color tolerance
- Modify edge cleanup
- Apply feathering

### Export Options

Once frames are processed, you have multiple export options:

#### 1. PNG Sprite Sheet
- **Standard Quality:** Full resolution with PNG compression
- **Compressed:** Adjustable quality and dimensions
- **Format:** Transparent PNG
- **Includes:** JSON metadata with frame coordinates

#### 2. WebP Sprite Sheet
- **Quality Control:** 1-100 quality setting
- **Smaller File Size:** Typically 25-35% smaller than PNG
- **Includes:** JSON metadata

#### 3. Animated GIF
- **Frame Rate:** Configurable FPS
- **Color Palette:** 2-256 colors
- **Dimension Scaling:** Reduce size for smaller files
- **Lossy Compression:** Optional gifsicle optimization
- **Transparency:** Preserved from frames

#### 4. Individual Frames
- Download all frames as separate PNG files
- Choose raw, transparent, or cropped versions
- Useful for manual editing or other tools

---

## Workflow Explained

### Complete Processing Pipeline

```
Input (Image/Video)
    ↓
[1] Video Generation (if image) / Upload (if video)
    ↓
[2] Frame Extraction (FFmpeg @ 12 FPS)
    ↓
[3] Square Cropping (optional, removes letterbox)
    ↓
[4] Background Detection (auto-detect color)
    ↓
[PAUSE] → User reviews frames
    ↓
[5] Background Removal (AI or Color-based)
    ↓
[6] Frame Editor (manual adjustments)
    ↓
[7] Auto-crop (remove empty space)
    ↓
[8] Sprite Sheet Generation
    ↓
Output (PNG/WebP/GIF + JSON)
```

### Phase 1: Video to Frames

**AI Video Generation (Optional):**
- Upload image to FTP for public access
- Submit to KIE.ai Veo 3.1 API with prompt
- Poll for completion (typically 30-60s)
- Download generated video

**Frame Extraction:**
- Use FFmpeg to extract frames at 12 FPS
- Default: 24 frames for 2-second animation
- Frames saved as `frame_0001.png`, `frame_0002.png`, etc.

**Square Cropping:**
- Analyze first frame dimensions
- Calculate center crop to square aspect ratio
- Apply to all frames (removes black bars)

**Background Detection:**
- Analyze edges of first frame
- Identify dominant color in corners
- Return hex color for user review

### Phase 2: Background Removal

**AI-Based Method (rembg):**
- Uses U2-Net deep learning model
- Processes each frame independently
- Best for complex backgrounds
- Slower but more accurate
- No configuration needed

**Color-Based Method:**
- **Flood Fill Mode:** Removes edge-connected pixels matching color
- **Replace Mode:** Removes all pixels matching color (anywhere)
- **Tolerance:** Color similarity threshold (0-255)
- **Edge Cleanup:** Removes stray pixels near edges
- **Feathering:** Softens edges for smooth transitions
- Much faster than AI
- Best for solid color backgrounds (green screen, etc.)

### Phase 3: Frame Editing

**Auto-Crop:**
- Analyzes all frames to find combined bounding box
- Identifies minimum rectangle containing all sprites
- Removes empty transparent space
- Reduces final sprite sheet size by 20-80%

**Manual Adjustments:**
- Reprocess individual frames with different settings
- Restore frames to original
- Exclude problematic frames
- Preview changes in real-time

### Phase 4: Export

**Sprite Sheet Generation:**
- Combines frames into grid layout (default: 8 columns)
- Calculates optimal rows based on frame count
- Uses Sharp library for high-quality compositing
- Generates JSON with frame coordinates

**JSON Metadata Format:**
```json
{
  "frames": [
    {
      "frame": 0,
      "x": 0,
      "y": 0,
      "width": 128,
      "height": 128
    }
  ],
  "meta": {
    "image": "spritesheet.png",
    "format": "RGBA8888",
    "size": { "w": 1024, "h": 256 },
    "frameCount": 24,
    "columns": 8,
    "rows": 3,
    "frameSize": { "w": 128, "h": 128 }
  }
}
```

---

## Output Formats

### Sprite Sheets

**PNG Format:**
- **Extension:** `.png`
- **Transparency:** Full alpha channel support
- **Quality:** Lossless compression
- **Use Case:** Maximum quality, game engines
- **Typical Size:** 50-500 KB for 24 frames

**WebP Format:**
- **Extension:** `.webp`
- **Transparency:** Full alpha channel support
- **Quality:** Adjustable 1-100
- **Compression:** Lossy or lossless
- **Use Case:** Web applications, smaller files
- **Typical Size:** 25-75% smaller than PNG

**Compression Options:**
- **Max Dimension:** Scale down to fit within pixel limit
- **Quality:** 1-100 (higher = better quality, larger file)
- **Frame Exclusion:** Remove frames from final output

### Animated GIF

**Configuration:**
- **Frame Rate:** 1-30 FPS (default: 12)
- **Color Palette:** 2-256 colors (default: 256)
- **Max Dimension:** Scale to fit (0 = original)
- **Lossy Compression:** Optional gifsicle optimization

**Transparency:**
- Alpha threshold: 128 (pixels above = opaque, below = transparent)
- Palette reserves 1 color slot for transparency
- Maintains smooth edges

**Optimization:**
- FFmpeg generates palette from actual frames
- Gifsicle applies lossy compression (level 80)
- Typical size reduction: 30-60% with lossy mode

### JSON Metadata

Includes complete information for game engines:

**Frame Data:**
- X/Y position in sprite sheet
- Width and height (consistent across frames)
- Frame index

**Metadata:**
- Image filename
- Format (RGBA8888, WEBP)
- Total dimensions
- Frame count and grid layout
- Individual frame size
- Scale factor (if compressed)
- Compression settings (if applicable)

**Compatible With:**
- Phaser.js
- PixiJS
- Unity (with adapter)
- Godot (with import)
- Custom engines

---

## API Reference

### Animation Endpoints

#### POST `/api/animate`
Start AI video generation from image.

**Request:**
- `Content-Type: multipart/form-data`
- `image`: File (PNG/JPEG, max 20MB)
- `prompt`: String (animation description)
- `videoDuration`: Number (4, 6, or 8)
- `useLooping`: Boolean (enable seamless loop)
- `bgRemovalMethod`: String ("ai" or "color")
- `bgColor`: String (hex color, e.g., "#00FF00")
- `bgTolerance`: Number (0-255)
- `colorMode`: String ("flood" or "replace")
- `outputName`: String (default: "spritesheet")
- `cropToSquare`: Boolean (default: true)

**Response:**
```json
{
  "success": true,
  "operationId": "1234567890",
  "message": "Video generation started",
  "estimatedTime": "30-60 seconds"
}
```

#### POST `/api/process-video`
Process existing video into sprites.

**Request:**
- `Content-Type: multipart/form-data`
- `video`: File (MP4/WebM/MOV, max 500MB)
- `bgRemovalMethod`: String
- `bgColor`: String
- `bgTolerance`: Number
- `colorMode`: String
- `outputName`: String
- `cropToSquare`: Boolean

**Response:**
```json
{
  "success": true,
  "operationId": "1234567890",
  "message": "Video processing started",
  "estimatedTime": "10-30 seconds"
}
```

#### GET `/api/status/:operationId`
Check processing status.

**Response:**
```json
{
  "operationId": "1234567890",
  "name": "walking",
  "status": "frames_ready",
  "progress": 50,
  "frameCount": 24,
  "detectedBgColor": "#00FF00"
}
```

**Status Values:**
- `processing` - Initial upload
- `uploading_images` - Uploading to FTP
- `generating_video` - AI generation in progress
- `video_ready` - Video downloaded
- `extracting_frames` - FFmpeg extraction
- `frames_ready` - Ready for user review
- `removing_backgrounds` - Background removal
- `generating_sprite` - Creating sprite sheet
- `completed` - Done
- `error` - Failed
- `cancelled` - User cancelled

### Frame Management Endpoints

#### GET `/api/frames/:projectId`
Get list of frames for project.

**Query Parameters:**
- `type`: "raw" | "transparent" | "cropped" (default: best available)

**Response:**
```json
{
  "frames": [
    {
      "index": 1,
      "filename": "frame_0001.png",
      "path": "/projects/123/transparent/frame_0001.png"
    }
  ],
  "type": "transparent",
  "count": 24
}
```

#### POST `/api/reprocess-frames`
Reprocess specific frames with new settings.

**Request:**
```json
{
  "operationId": "1234567890",
  "frames": [1, 5, 10],
  "bgMethod": "color",
  "bgColor": "#00FF00",
  "tolerance": 70,
  "colorMode": "flood"
}
```

**Response:**
```json
{
  "success": true,
  "processed": 3,
  "results": [
    { "frame": 1, "success": true },
    { "frame": 5, "success": true },
    { "frame": 10, "success": true }
  ]
}
```

#### POST `/api/restore-frames`
Restore frames to original.

**Request:**
```json
{
  "operationId": "1234567890",
  "frames": [1, 2, 3]
}
```

#### POST `/api/auto-crop`
Auto-crop frames to remove empty space.

**Request:**
```json
{
  "operationId": "1234567890"
}
```

**Response:**
```json
{
  "success": true,
  "cropped": true,
  "frameCount": 24,
  "boundingBox": {
    "left": 10,
    "top": 20,
    "width": 256,
    "height": 256
  },
  "savings": "45.2"
}
```

#### POST `/api/undo-crop`
Delete cropped frames and revert.

### Export Endpoints

#### POST `/api/regenerate-sprite`
Generate sprite sheet from current frames.

**Request:**
```json
{
  "operationId": "1234567890",
  "outputName": "character-walk",
  "disabledFrames": [1, 24]
}
```

**Response:**
```json
{
  "success": true,
  "spritesheetPath": "/projects/123/output/character-walk.png",
  "metadataPath": "/projects/123/output/character-walk.json",
  "metadata": { /* frame data */ }
}
```

#### POST `/api/generate-gif`
Generate animated GIF.

**Request:**
```json
{
  "operationId": "1234567890",
  "outputName": "animation",
  "fps": 12,
  "maxDimension": 512,
  "colors": 256,
  "useLossy": true
}
```

**Response:**
```json
{
  "success": true,
  "gifPath": "/projects/123/output/animation.gif",
  "fileSize": 152400,
  "fileSizeFormatted": "148.8 KB",
  "frameCount": 24,
  "settings": {
    "fps": 12,
    "maxDimension": 512,
    "colors": 256,
    "useLossy": true
  }
}
```

#### POST `/api/generate-spritesheet-compressed`
Generate compressed sprite sheet.

**Request:**
```json
{
  "operationId": "1234567890",
  "outputName": "spritesheet",
  "format": "webp",
  "maxDimension": 1024,
  "quality": 90,
  "disabledFrames": []
}
```

### Project Management Endpoints

#### GET `/api/projects`
List all projects.

**Response:**
```json
{
  "projects": [
    {
      "id": "1234567890",
      "name": "walking",
      "status": "completed",
      "created": "2024-01-15T10:30:00.000Z",
      "frameCount": 24
    }
  ]
}
```

#### GET `/api/projects/:projectId`
Get project details.

#### DELETE `/api/projects/:projectId`
Delete project and all files.

#### POST `/api/projects/:projectId/load`
Load project into editor.

---

## Project Management

### Project Structure

Each project is stored in `projects/:projectId/`:
```
projects/1234567890/
├── project.json         # Metadata
├── source.png           # Original image
├── video.mp4           # Generated/uploaded video
├── frames/             # Extracted frames (raw)
│   ├── frame_0001.png
│   ├── frame_0002.png
│   └── ...
├── transparent/        # Background removed
│   ├── frame_0001.png
│   └── ...
├── cropped/           # Auto-cropped (if used)
│   ├── frame_0001.png
│   └── ...
└── output/            # Final exports
    ├── spritesheet.png
    ├── spritesheet.json
    ├── animation.gif
    └── ...
```

### Project Metadata

`project.json` contains:
```json
{
  "name": "walking",
  "status": "completed",
  "prompt": "Character walking forward",
  "sourceImage": "character.png",
  "outputName": "spritesheet",
  "frameCount": 24,
  "detectedBgColor": "#00FF00",
  "bgRemovalOptions": {
    "method": "color",
    "bgColor": "#00FF00",
    "tolerance": 70,
    "colorMode": "flood"
  },
  "created": "2024-01-15T10:30:00.000Z",
  "updated": "2024-01-15T10:32:00.000Z"
}
```

### Saving and Loading

**Automatic Saving:**
- Projects save automatically at each stage
- Resume from any point (frames ready, completed, etc.)
- Recent projects appear in dropdown

**Manual Operations:**
- Load project from Projects page
- Delete projects to free space
- Export entire project folder

---

## Troubleshooting

### FFmpeg Not Found

**Error:** `Command failed: ffmpeg`

**Solution:**
- Verify FFmpeg is installed: `ffmpeg -version`
- Add FFmpeg to system PATH
- Restart terminal/command prompt
- Restart Node.js server

### Python Packages Not Found

**Error:** `ModuleNotFoundError: No module named 'rembg'`

**Solution:**
```bash
pip install -r requirements.txt
```
- Check Python version: `python --version` (need 3.8+)
- Use virtual environment if needed
- On Windows, try `py -m pip install -r requirements.txt`

### rembg Downloading Model

**First Run:**
- rembg downloads ~176MB U2-Net model
- Location: `~/.u2net/u2net.onnx` (Linux/Mac) or `C:\Users\<you>\.u2net\` (Windows)
- Only happens once
- Subsequent runs are fast

### KIE.ai API Errors

**Error:** `KIE API error: Invalid API key`

**Solution:**
- Check `.env` file exists
- Verify `KIE_API_KEY` is correct
- No extra spaces or quotes
- Restart server after changing `.env`

**Error:** `Video generation timeout`

**Solution:**
- KIE.ai typically takes 30-60 seconds
- Complex prompts may take longer
- Check KIE.ai dashboard for API status
- Try simpler prompt or shorter video

### Port Already in Use

**Error:** `EADDRINUSE: address already in use :::3000`

**Solution:**
- Change PORT in `.env` file
- Or kill process using port 3000:
  - Windows: `netstat -ano | findstr :3000` then `taskkill /PID <pid> /F`
  - Linux/Mac: `lsof -i :3000` then `kill <pid>`

### Out of Memory

**Error:** `JavaScript heap out of memory`

**Solution:**
- Reduce video resolution/length
- Process fewer frames concurrently
- Increase Node.js memory:
  ```bash
  node --max-old-space-size=4096 server.js
  ```

### Background Removal Too Slow

**Issue:** AI background removal taking too long

**Solution:**
- Use color-based removal instead (much faster)
- Reduce frame count (lower FPS or shorter video)
- Process frames in smaller batches
- First run downloads AI model (wait for it to complete)

### Frames Look Wrong

**Issue:** Background not fully removed or artifacts

**Solution:**
- Try different background removal method
- Adjust tolerance (color-based method)
- Use flood vs replace mode
- Reprocess individual problematic frames
- Use AI method for complex backgrounds

### Sprite Sheet Too Large

**Issue:** PNG file is too big

**Solution:**
- Use compressed sprite sheet with quality control
- Try WebP format (25-75% smaller)
- Reduce max dimension
- Auto-crop to remove empty space
- Exclude unnecessary frames
- Use GIF format for animations

---

## Advanced Tips

### Optimal Settings for Different Use Cases

**Game Sprites (High Quality):**
- Format: PNG sprite sheet
- Background: AI removal
- FPS: 12
- Crop: Enable auto-crop
- Output: Full resolution

**Web Animations:**
- Format: WebP sprite sheet or GIF
- Quality: 85-90
- Max Dimension: 512-1024
- Compression: Enable

**Pixel Art:**
- Background: Color-based (exact match)
- Tolerance: 0-10
- Crop: Enable square crop
- Frames: Fewer frames for crisp animation

**Character Sprites:**
- Duration: 4-6 seconds
- FPS: 12
- Looping: Enable
- Background: Solid color with flood fill

### Performance Optimization

**Faster Processing:**
- Use color-based background removal (10x faster than AI)
- Reduce video duration (fewer frames)
- Process at 8 FPS instead of 12
- Use veo3_fast model for video generation

**Smaller File Sizes:**
- WebP format with quality 85
- Auto-crop frames
- GIF with 128 colors + lossy compression
- Reduce max dimension to 512px

**Best Quality:**
- AI background removal
- PNG format
- Full resolution
- veo3 model (not veo3_fast)

---

## Credits

**Built With:**
- [KIE.ai Veo 3.1](https://kie.ai/) - AI video generation
- [rembg](https://github.com/danielgatis/rembg) - Background removal
- [FFmpeg](https://ffmpeg.org/) - Video processing
- [Sharp](https://sharp.pixelplumbing.com/) - Image manipulation
- [Express.js](https://expressjs.com/) - Web server
- [gifsicle](https://www.lcdf.org/gifsicle/) - GIF optimization

---

## License

MIT License - See LICENSE file for details

---

## Support

For issues, questions, or contributions, please visit the project repository or contact the maintainer.
