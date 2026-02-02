# Video Storage Information

## Output Video Location

The generated video is stored in the `temp/` directory:

**Path**: `temp/video-{operationId}.mp4`

### Example from your last run:
- **Video**: `temp/video-1766963856051.mp4`
- **Web URL**: http://localhost:3000/temp/video-1766963856051.mp4

## All Output Files

### 1. Temporary Files (temp/)
- `video-{operationId}.mp4` - The generated/compiled video
- `frames/frame_*.png` - Extracted frames from video (24 frames)
- `transparent/frame_*.png` - Frames with background removed

### 2. Final Output (output/)
- `spritesheet-{operationId}.png` - Final sprite sheet (8192x3072)
- `spritesheet-{operationId}.json` - Frame metadata for game engines

### 3. Uploads (uploads/)
- `reference-{timestamp}-{random}.png` - Your uploaded images

## How to Access the Video

### Option 1: Direct file access
Open the file in your file explorer:
```
C:\projects\experiments\animator\temp\video-1766963856051.mp4
```

### Option 2: Web browser
While the server is running, visit:
```
http://localhost:3000/temp/video-1766963856051.mp4
```

### Option 3: Check the operation response
The video path is stored in the operation object and logged to the console.

## Video Format

- **Codec**: H.264 (libx264)
- **Pixel Format**: yuv420p
- **Frame Rate**: 12 FPS
- **Quality**: CRF 23 (good quality)
- **Duration**: 2 seconds (24 frames at 12 FPS)

## Note

The `temp/` directory is for intermediate processing files. These files are reused for each new generation, so they will be overwritten. If you want to keep a specific video, copy it to a different location.

