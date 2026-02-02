import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

/**
 * Generate sprite sheet from frame images
 */
export async function generateSpriteSheet(framesDir, outputPath, columns = 8) {
  try {
    console.log('Generating sprite sheet...');
    
    // Get all frame files
    const frameFiles = fs.readdirSync(framesDir)
      .filter(f => f.startsWith('frame_') && f.endsWith('.png'))
      .sort()
      .map(f => path.join(framesDir, f));
    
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

