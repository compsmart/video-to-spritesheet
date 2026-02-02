import { exec } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import sharp from 'sharp';

const execAsync = promisify(exec);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Crop frames to square (center crop)
 */
export async function cropFramesToSquare(framesDir) {
  try {
    console.log('Cropping frames to square...');
    
    const frameFiles = fs.readdirSync(framesDir)
      .filter(f => f.startsWith('frame_') && f.endsWith('.png'))
      .sort();
    
    if (frameFiles.length === 0) {
      console.log('No frames to crop');
      return;
    }
    
    // Get dimensions from first frame
    const firstFramePath = path.join(framesDir, frameFiles[0]);
    const metadata = await sharp(firstFramePath).metadata();
    const width = metadata.width;
    const height = metadata.height;
    
    // Calculate square crop (center crop)
    const size = Math.min(width, height);
    const left = Math.floor((width - size) / 2);
    const top = Math.floor((height - size) / 2);
    
    console.log(`Cropping from ${width}x${height} to ${size}x${size} (offset: ${left}, ${top})`);
    
    // Crop all frames (write to temp file first, then replace)
    for (const frameFile of frameFiles) {
      const framePath = path.join(framesDir, frameFile);
      const tempPath = path.join(framesDir, 'temp_' + frameFile);
      const image = sharp(framePath);
      
      await image
        .extract({ left, top, width: size, height: size })
        .toFile(tempPath);
      
      // Replace original with cropped version
      fs.renameSync(tempPath, framePath);
      
      process.stdout.write('.');
    }
    
    console.log(`\nCropped ${frameFiles.length} frames to square`);
    
  } catch (error) {
    console.error('Error cropping frames:', error);
    throw error;
  }
}

/**
 * Extract frames from video using FFmpeg
 */
export async function extractFrames(videoPath, outputDir, fps = 12) {
  try {
    console.log(`Extracting frames from ${videoPath} at ${fps} fps...`);
    
    // Create output directory if it doesn't exist
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }
    
    // Clear existing frames
    const files = fs.readdirSync(outputDir);
    for (const file of files) {
      fs.unlinkSync(path.join(outputDir, file));
    }
    
    // FFmpeg command to extract frames
    const outputPattern = path.join(outputDir, 'frame_%04d.png');
    const command = `ffmpeg -i "${videoPath}" -vf fps=${fps} "${outputPattern}"`;
    
    console.log('Running command:', command);
    const { stdout, stderr } = await execAsync(command);
    
    if (stderr && !stderr.includes('frame=')) {
      console.log('FFmpeg output:', stderr);
    }
    
    // Count extracted frames
    const frames = fs.readdirSync(outputDir).filter(f => f.startsWith('frame_'));
    console.log(`Extracted ${frames.length} frames`);
    
    return frames.map(f => path.join(outputDir, f));
  } catch (error) {
    console.error('Error extracting frames:', error);
    throw error;
  }
}

/**
 * Remove backgrounds from frames
 * 
 * @param {string} framesDir - Directory containing input frames
 * @param {string} outputDir - Directory for output frames
 * @param {object} options - Optional settings
 * @param {string} options.method - 'ai' (rembg) or 'color' (flood fill or replace)
 * @param {string} options.bgColor - Hex color for color-based removal (e.g., '#00FF00')
 * @param {number} options.tolerance - Color tolerance 0-255 (default: 70)
 * @param {string} options.colorMode - 'flood' (edge-connected) or 'replace' (all matching)
 */
export async function removeBackgrounds(framesDir, outputDir, options = {}) {
  try {
    const method = options.method || 'ai';
    const bgColor = options.bgColor || '#00FF00';
    const tolerance = options.tolerance || 70;
    const colorMode = options.colorMode || 'flood';
    const edgeCleanup = options.edgeCleanup !== undefined ? options.edgeCleanup : 2;
    const feather = options.feather !== undefined ? options.feather : 1;
    
    console.log(`Removing backgrounds using ${method} method...`);
    if (method === 'color') {
      console.log(`  Background color: ${bgColor}, Tolerance: ${tolerance}, Mode: ${colorMode}`);
      console.log(`  Edge cleanup: ${edgeCleanup}px, Feather: ${feather}px`);
    }
    
    // Create output directory if it doesn't exist
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }
    
    // Clear existing transparent frames
    const files = fs.readdirSync(outputDir);
    for (const file of files) {
      fs.unlinkSync(path.join(outputDir, file));
    }
    
    // Get all frame files
    const frameFiles = fs.readdirSync(framesDir)
      .filter(f => f.startsWith('frame_') && f.endsWith('.png'))
      .sort();
    
    console.log(`Processing ${frameFiles.length} frames...`);
    
    if (method === 'color') {
      // Use color-based removal (flood fill or replace all)
      const pythonScript = path.join(__dirname, 'remove-bg-color.py');
      // If bgColor is "auto", let Python script auto-detect from first frame
      const colorArg = (bgColor && bgColor.toLowerCase() === 'auto') ? 'auto' : bgColor;
      // Pass color mode, edge cleanup, and feather as arguments
      const command = `python "${pythonScript}" "${framesDir}" "${outputDir}" "${colorArg}" ${tolerance} ${colorMode} ${edgeCleanup} ${feather}`;
      console.log(`Running: ${command}`);
      await execAsync(command, { maxBuffer: 10 * 1024 * 1024 });
    } else {
      // Use AI-based removal (rembg) - process concurrently in batches
      const pythonScript = path.join(__dirname, 'remove-bg.py');
      const batchSize = 8; // Process 4 frames at a time
      
      for (let i = 0; i < frameFiles.length; i += batchSize) {
        const batch = frameFiles.slice(i, i + batchSize);
        
        await Promise.all(batch.map(async (frameFile) => {
          const inputPath = path.join(framesDir, frameFile);
          const outputPath = path.join(outputDir, frameFile);
          
          const command = `python "${pythonScript}" "${inputPath}" "${outputPath}"`;
          await execAsync(command);
          process.stdout.write('.');
        }));
      }
      console.log('');
    }
    
    console.log('Background removal complete!');
    
    const transparentFrames = fs.readdirSync(outputDir)
      .filter(f => f.startsWith('frame_'))
      .map(f => path.join(outputDir, f));
    
    return transparentFrames;
  } catch (error) {
    console.error('Error removing backgrounds:', error);
    throw error;
  }
}

/**
 * Reprocess a single frame with new background removal settings
 */
export async function reprocessSingleFrame(framesDir, outputDir, frameIndex, options = {}) {
  try {
    const method = options.method || 'ai';
    const bgColor = options.bgColor || '#00FF00';
    const tolerance = options.tolerance || 70;
    const colorMode = options.colorMode || 'flood';
    const edgeCleanup = options.edgeCleanup !== undefined ? options.edgeCleanup : 2;
    const feather = options.feather !== undefined ? options.feather : 1;
    
    // Frame filename (1-indexed, padded to 4 digits)
    const frameFile = `frame_${String(frameIndex).padStart(4, '0')}.png`;
    const inputPath = path.join(framesDir, frameFile);
    const outputPath = path.join(outputDir, frameFile);
    
    if (!fs.existsSync(inputPath)) {
      throw new Error(`Frame not found: ${frameFile}`);
    }
    
    console.log(`Reprocessing ${frameFile} with ${method} method...`);
    
    if (method === 'color') {
      // Use Python script for single frame
      const pythonScript = path.join(__dirname, 'remove-bg-color-single.py');
      const command = `python "${pythonScript}" "${inputPath}" "${outputPath}" "${bgColor}" ${tolerance} ${colorMode} ${edgeCleanup} ${feather}`;
      await execAsync(command);
    } else {
      // Use AI-based removal
      const pythonScript = path.join(__dirname, 'remove-bg.py');
      const command = `python "${pythonScript}" "${inputPath}" "${outputPath}"`;
      await execAsync(command);
    }
    
    return { success: true, frame: frameFile };
  } catch (error) {
    console.error(`Error reprocessing frame ${frameIndex}:`, error);
    return { success: false, frame: `frame_${String(frameIndex).padStart(4, '0')}.png`, error: error.message };
  }
}

/**
 * Get video metadata
 */
export async function getVideoMetadata(videoPath) {
  try {
    const command = `ffprobe -v quiet -print_format json -show_format -show_streams "${videoPath}"`;
    const { stdout } = await execAsync(command);
    return JSON.parse(stdout);
  } catch (error) {
    console.error('Error getting video metadata:', error);
    return null;
  }
}

