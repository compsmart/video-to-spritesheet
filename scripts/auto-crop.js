import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

/**
 * Find the bounding box that contains all non-transparent pixels across all frames
 */
export async function findCombinedBoundingBox(framesDir, padding = 2) {
  const frameFiles = fs.readdirSync(framesDir)
    .filter(f => f.startsWith('frame_') && f.endsWith('.png'))
    .sort();
  
  if (frameFiles.length === 0) {
    throw new Error('No frames found');
  }
  
  let minX = Infinity, minY = Infinity;
  let maxX = 0, maxY = 0;
  let width = 0, height = 0;
  
  console.log(`  Analyzing ${frameFiles.length} frames for bounding box...`);
  
  for (const file of frameFiles) {
    const framePath = path.join(framesDir, file);
    const image = sharp(framePath);
    const metadata = await image.metadata();
    
    width = metadata.width;
    height = metadata.height;
    
    // Get raw pixel data
    const { data, info } = await image
      .raw()
      .toBuffer({ resolveWithObject: true });
    
    const channels = info.channels;
    
    // Find bounds for this frame (looking at alpha channel)
    for (let y = 0; y < info.height; y++) {
      for (let x = 0; x < info.width; x++) {
        const idx = (y * info.width + x) * channels;
        const alpha = channels === 4 ? data[idx + 3] : 255;
        
        if (alpha > 10) { // Non-transparent pixel
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
        }
      }
    }
    
    process.stdout.write('.');
  }
  console.log('');
  
  // Handle case where all frames are fully transparent
  if (minX === Infinity) {
    return { left: 0, top: 0, width, height, cropped: false };
  }
  
  // Add padding
  minX = Math.max(0, minX - padding);
  minY = Math.max(0, minY - padding);
  maxX = Math.min(width - 1, maxX + padding);
  maxY = Math.min(height - 1, maxY + padding);
  
  const cropWidth = maxX - minX + 1;
  const cropHeight = maxY - minY + 1;
  
  // Check if cropping would actually save space
  const cropped = cropWidth < width || cropHeight < height;
  
  return {
    left: minX,
    top: minY,
    width: cropWidth,
    height: cropHeight,
    originalWidth: width,
    originalHeight: height,
    cropped
  };
}

/**
 * Crop all frames to the specified bounding box
 */
export async function cropFrames(framesDir, outputDir, boundingBox) {
  const { left, top, width, height } = boundingBox;
  
  // Ensure output directory exists
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }
  
  const frameFiles = fs.readdirSync(framesDir)
    .filter(f => f.startsWith('frame_') && f.endsWith('.png'))
    .sort();
  
  console.log(`  Cropping ${frameFiles.length} frames to ${width}x${height}...`);
  
  for (const file of frameFiles) {
    const inputPath = path.join(framesDir, file);
    const outputPath = path.join(outputDir, file);
    
    await sharp(inputPath)
      .extract({ left, top, width, height })
      .toFile(outputPath);
    
    process.stdout.write('.');
  }
  console.log('');
  
  return frameFiles.length;
}

/**
 * Auto-crop frames: find bounding box and crop all frames
 */
export async function autoCropFrames(transparentDir, croppedDir) {
  console.log('\n✂️ Auto-cropping frames...');
  console.log(`  Source: ${transparentDir}`);
  console.log(`  Output: ${croppedDir}`);
  
  // Find the combined bounding box
  const boundingBox = await findCombinedBoundingBox(transparentDir);
  
  if (!boundingBox.cropped) {
    console.log('  No cropping needed - content fills the frame');
    return {
      success: true,
      cropped: false,
      message: 'No cropping needed',
      boundingBox
    };
  }
  
  console.log(`  Original: ${boundingBox.originalWidth}x${boundingBox.originalHeight}`);
  console.log(`  Cropped: ${boundingBox.width}x${boundingBox.height}`);
  console.log(`  Offset: (${boundingBox.left}, ${boundingBox.top})`);
  
  const savings = (1 - (boundingBox.width * boundingBox.height) / 
    (boundingBox.originalWidth * boundingBox.originalHeight)) * 100;
  console.log(`  Size reduction: ${savings.toFixed(1)}%`);
  
  // Crop all frames
  const frameCount = await cropFrames(transparentDir, croppedDir, boundingBox);
  
  console.log(`  ✓ Cropped ${frameCount} frames`);
  
  return {
    success: true,
    cropped: true,
    frameCount,
    boundingBox,
    savings: savings.toFixed(1)
  };
}

/**
 * Delete cropped frames directory
 */
export function deleteCroppedFrames(croppedDir) {
  if (fs.existsSync(croppedDir)) {
    fs.rmSync(croppedDir, { recursive: true, force: true });
    return true;
  }
  return false;
}

