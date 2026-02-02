import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

/**
 * Generate sprite sheet from frame images
 * @param {string} framesDir - Directory containing frame images
 * @param {string} outputPath - Output file path
 * @param {number} columns - Number of columns in sprite sheet
 * @param {number[]} disabledFrames - Array of 1-indexed frame numbers to exclude
 */
export async function generateSpriteSheet(framesDir, outputPath, columns = 8, disabledFrames = []) {
  try {
    console.log('Generating sprite sheet...');
    
    // Get all frame files
    let frameFiles = fs.readdirSync(framesDir)
      .filter(f => f.startsWith('frame_') && f.endsWith('.png'))
      .sort()
      .map(f => path.join(framesDir, f));
    
    // Filter out disabled frames (disabledFrames uses 1-indexed frame numbers)
    if (disabledFrames && disabledFrames.length > 0) {
      const disabledSet = new Set(disabledFrames.map(n => n - 1)); // Convert to 0-indexed
      frameFiles = frameFiles.filter((_, index) => !disabledSet.has(index));
      console.log(`  Excluded ${disabledFrames.length} disabled frames`);
    }
    
    if (frameFiles.length === 0) {
      throw new Error('No frames found in directory');
    }
    
    console.log(`Processing ${frameFiles.length} frames into sprite sheet...`);
    
    // Get dimensions of first frame
    const firstFrame = await sharp(frameFiles[0]).metadata();
    const frameWidth = firstFrame.width;
    const frameHeight = firstFrame.height;
    
    // Calculate sprite sheet dimensions
    const rows = Math.ceil(frameFiles.length / columns);
    const sheetWidth = frameWidth * columns;
    const sheetHeight = frameHeight * rows;
    
    console.log(`Sprite sheet dimensions: ${sheetWidth}x${sheetHeight} (${columns} columns x ${rows} rows)`);
    
    // Create a blank sprite sheet
    const spriteSheet = sharp({
      create: {
        width: sheetWidth,
        height: sheetHeight,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 }
      }
    });
    
    // Prepare composite operations for all frames
    const compositeOperations = [];
    const frameData = [];
    
    for (let i = 0; i < frameFiles.length; i++) {
      const col = i % columns;
      const row = Math.floor(i / columns);
      const x = col * frameWidth;
      const y = row * frameHeight;
      
      compositeOperations.push({
        input: frameFiles[i],
        top: y,
        left: x
      });
      
      frameData.push({
        frame: i,
        x: x,
        y: y,
        width: frameWidth,
        height: frameHeight
      });
    }
    
    // Composite all frames onto the sprite sheet
    await spriteSheet
      .composite(compositeOperations)
      .png()
      .toFile(outputPath);
    
    console.log(`Sprite sheet saved to: ${outputPath}`);
    
    // Generate JSON metadata
    const metadata = {
      frames: frameData,
      meta: {
        image: path.basename(outputPath),
        format: 'RGBA8888',
        size: { w: sheetWidth, h: sheetHeight },
        scale: 1,
        frameCount: frameFiles.length,
        columns: columns,
        rows: rows,
        frameSize: { w: frameWidth, h: frameHeight }
      }
    };
    
    const jsonPath = outputPath.replace('.png', '.json');
    fs.writeFileSync(jsonPath, JSON.stringify(metadata, null, 2));
    console.log(`Metadata saved to: ${jsonPath}`);
    
    return {
      spritesheetPath: outputPath,
      metadataPath: jsonPath,
      metadata: metadata
    };
    
  } catch (error) {
    console.error('Error generating sprite sheet:', error);
    throw error;
  }
}

/**
 * Generate compressed sprite sheet with format and quality options
 * @param {string} framesDir - Directory containing frame images
 * @param {string} outputPath - Output file path (extension determines format if not specified)
 * @param {number} columns - Number of columns in sprite sheet
 * @param {object} options - Compression options
 * @param {string} options.format - 'png' or 'webp'
 * @param {number} options.maxDimension - Max width/height (0 = original size)
 * @param {number} options.quality - Quality 1-100 (for webp) or compression level 0-9 (for png)
 * @param {number[]} options.disabledFrames - Array of 1-indexed frame numbers to exclude
 */
export async function generateSpriteSheetCompressed(framesDir, outputPath, columns = 8, options = {}) {
  try {
    const {
      format = 'png',
      maxDimension = 0,
      quality = 90,
      disabledFrames = []
    } = options;
    
    console.log('Generating compressed sprite sheet...');
    console.log(`  Format: ${format}, Max Dimension: ${maxDimension || 'original'}, Quality: ${quality}`);
    
    // Get all frame files
    let frameFiles = fs.readdirSync(framesDir)
      .filter(f => f.startsWith('frame_') && f.endsWith('.png'))
      .sort()
      .map(f => path.join(framesDir, f));
    
    // Filter out disabled frames (disabledFrames uses 1-indexed frame numbers)
    if (disabledFrames && disabledFrames.length > 0) {
      const disabledSet = new Set(disabledFrames.map(n => n - 1)); // Convert to 0-indexed
      frameFiles = frameFiles.filter((_, index) => !disabledSet.has(index));
      console.log(`  Excluded ${disabledFrames.length} disabled frames`);
    }
    
    if (frameFiles.length === 0) {
      throw new Error('No frames found in directory');
    }
    
    console.log(`Processing ${frameFiles.length} frames into sprite sheet...`);
    
    // Get dimensions of first frame
    const firstFrame = await sharp(frameFiles[0]).metadata();
    let frameWidth = firstFrame.width;
    let frameHeight = firstFrame.height;
    
    // Calculate scale factor if maxDimension is set
    let scaleFactor = 1;
    if (maxDimension > 0) {
      const maxFrameDim = Math.max(frameWidth, frameHeight);
      if (maxFrameDim > maxDimension) {
        scaleFactor = maxDimension / maxFrameDim;
        frameWidth = Math.round(frameWidth * scaleFactor);
        frameHeight = Math.round(frameHeight * scaleFactor);
        console.log(`  Scaling frames by ${(scaleFactor * 100).toFixed(1)}% to ${frameWidth}x${frameHeight}`);
      }
    }
    
    // Calculate sprite sheet dimensions
    const rows = Math.ceil(frameFiles.length / columns);
    const sheetWidth = frameWidth * columns;
    const sheetHeight = frameHeight * rows;
    
    console.log(`  Sprite sheet dimensions: ${sheetWidth}x${sheetHeight} (${columns} columns x ${rows} rows)`);
    
    // Prepare composite operations - resize frames if needed
    const compositeOperations = [];
    const frameData = [];
    
    for (let i = 0; i < frameFiles.length; i++) {
      const col = i % columns;
      const row = Math.floor(i / columns);
      const x = col * frameWidth;
      const y = row * frameHeight;
      
      let inputBuffer;
      if (scaleFactor < 1) {
        // Resize frame before compositing
        inputBuffer = await sharp(frameFiles[i])
          .resize(frameWidth, frameHeight, { fit: 'fill' })
          .toBuffer();
      } else {
        inputBuffer = frameFiles[i];
      }
      
      compositeOperations.push({
        input: inputBuffer,
        top: y,
        left: x
      });
      
      frameData.push({
        frame: i,
        x: x,
        y: y,
        width: frameWidth,
        height: frameHeight
      });
    }
    
    // Create a blank sprite sheet
    let spriteSheet = sharp({
      create: {
        width: sheetWidth,
        height: sheetHeight,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 }
      }
    });
    
    // Composite all frames onto the sprite sheet
    spriteSheet = spriteSheet.composite(compositeOperations);
    
    // Apply format-specific compression
    if (format === 'webp') {
      await spriteSheet
        .webp({ 
          quality: quality,
          alphaQuality: quality,
          lossless: quality >= 100
        })
        .toFile(outputPath);
    } else {
      // PNG compression - quality maps to compression level (0-9)
      // Higher quality = lower compression level for better quality
      const compressionLevel = Math.round(9 - (quality / 100 * 9));
      await spriteSheet
        .png({ 
          compressionLevel: compressionLevel,
          palette: quality < 100  // Use palette for smaller files when not max quality
        })
        .toFile(outputPath);
    }
    
    console.log(`  Sprite sheet saved to: ${outputPath}`);
    
    // Generate JSON metadata
    const metadata = {
      frames: frameData,
      meta: {
        image: path.basename(outputPath),
        format: format === 'webp' ? 'WEBP' : 'RGBA8888',
        size: { w: sheetWidth, h: sheetHeight },
        scale: scaleFactor,
        frameCount: frameFiles.length,
        columns: columns,
        rows: rows,
        frameSize: { w: frameWidth, h: frameHeight },
        compression: { format, quality, maxDimension }
      }
    };
    
    // Save JSON with same base name but .json extension
    const baseName = path.basename(outputPath, path.extname(outputPath));
    const jsonPath = path.join(path.dirname(outputPath), `${baseName}.json`);
    fs.writeFileSync(jsonPath, JSON.stringify(metadata, null, 2));
    console.log(`  Metadata saved to: ${jsonPath}`);
    
    return {
      spritesheetPath: outputPath,
      metadataPath: jsonPath,
      metadata: metadata
    };
    
  } catch (error) {
    console.error('Error generating compressed sprite sheet:', error);
    throw error;
  }
}

/**
 * Optimize sprite sheet size if needed
 */
export async function optimizeSpriteSheet(inputPath, outputPath, maxWidth = 2048) {
  try {
    const metadata = await sharp(inputPath).metadata();
    
    if (metadata.width > maxWidth) {
      const scaleFactor = maxWidth / metadata.width;
      await sharp(inputPath)
        .resize(Math.floor(metadata.width * scaleFactor))
        .png({ quality: 90 })
        .toFile(outputPath);
      
      console.log(`Optimized sprite sheet to ${maxWidth}px width`);
      return scaleFactor;
    }
    
    return 1;
  } catch (error) {
    console.error('Error optimizing sprite sheet:', error);
    throw error;
  }
}

