/**
 * Google Gemini Veo 3.1 Video Generation Module
 * 
 * Based on: https://ai.google.dev/gemini-api/docs/video
 * 
 * Supports:
 * - Text-to-video generation
 * - First/Last frame specification (for looping animations)
 * - Reference images (for assets/objects in the video)
 */

import { GoogleGenAI } from "@google/genai";
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Get mime type from file extension
 */
function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const mimeTypes = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp'
  };
  return mimeTypes[ext] || 'image/jpeg';
}

/**
 * Convert image file to base64 format for Veo API
 * Returns { imageBytes, mimeType } format that Veo expects
 */
function imageToBase64Data(imagePath, displayName) {
  console.log(`📤 Preparing image: ${displayName || path.basename(imagePath)}`);
  
  const mimeType = getMimeType(imagePath);
  const imageBuffer = fs.readFileSync(imagePath);
  const base64Image = imageBuffer.toString('base64');
  
  console.log(`✓ Image loaded: ${path.basename(imagePath)} (${imageBuffer.length} bytes)`);
  
  return {
    imageBytes: base64Image,
    mimeType: mimeType
  };
}

/**
 * Generate video with advanced options
 * 
 * @param {object} options - Generation options
 * @param {string} options.prompt - Animation prompt
 * @param {string} options.apiKey - Google API key
 * @param {string} [options.firstFrame] - Path to first frame image
 * @param {string} [options.lastFrame] - Path to last frame image  
 * @param {Array<{path: string, name: string}>} [options.referenceImages] - Reference images for assets
 * @param {number} [options.videoDuration] - Video duration in seconds (4, 6, or 8)
 * @returns {Promise<{success: boolean, operation?: object, ai?: object, error?: string}>}
 */
export async function generateVideoAdvanced(options) {
  const { prompt, apiKey, firstFrame, lastFrame, referenceImages, videoDuration } = options;
  
  try {
    console.log('🎬 Starting Veo 3.1 video generation (advanced mode)...');
    console.log('📝 Prompt:', prompt);
    console.log('⏱️ Duration:', videoDuration || 8, 'seconds');
    
    // Initialize the Google GenAI client
    const ai = new GoogleGenAI({ apiKey });
    
    // Build generation config with video duration
    const config = {
      videoDuration: `${videoDuration || 8}s`  // Format: "4s", "6s", or "8s"
    };
    
    // Handle reference images (up to 3 assets)
    if (referenceImages && referenceImages.length > 0) {
      console.log(`\n📷 Processing ${referenceImages.length} reference image(s)...`);
      
      const refs = [];
      for (const ref of referenceImages.slice(0, 3)) { // Max 3 reference images
        const imageData = imageToBase64Data(ref.path, ref.name);
        refs.push({
          image: imageData,
          referenceType: "asset"
        });
      }
      config.referenceImages = refs;
    }
    
    // Handle last frame for interpolation/looping
    if (lastFrame && fs.existsSync(lastFrame)) {
      console.log('\n🔚 Preparing last frame for looping animation...');
      const lastFrameData = imageToBase64Data(lastFrame, 'last_frame');
      config.lastFrame = lastFrameData;
    }
    
    // Build generation parameters
    const genParams = {
      model: "veo-3.1-generate-preview",
      prompt: prompt,
    };
    
    // Handle first frame (main image)
    if (firstFrame && fs.existsSync(firstFrame)) {
      console.log('\n🔜 Preparing first frame (character reference)...');
      const firstFrameData = imageToBase64Data(firstFrame, 'first_frame');
      genParams.image = firstFrameData;
    }
    
    // Add config (always has at least videoDuration)
    genParams.config = config;
    
    console.log('\n⏳ Calling Veo 3.1 API (this may take 11 seconds to 6 minutes)...');
    
    // Start video generation
    let operation = await ai.models.generateVideos(genParams);

    console.log('✓ Video generation started');
    console.log('  Operation:', operation.name || 'pending');

    return {
      success: true,
      operationId: operation.name,
      operation: operation,
      ai: ai
    };
    
  } catch (error) {
    console.error('❌ Error initiating video generation:', error.message);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Simple text-to-video generation (backward compatible)
 */
export async function generateVideoFromImage(imagePath, prompt, apiKey) {
  return generateVideoAdvanced({
    prompt,
    apiKey,
    firstFrame: imagePath
  });
}

/**
 * Poll for video generation completion
 */
export async function pollVideoGeneration(operation, ai, onProgress) {
  try {
    let pollCount = 0;
    const maxPolls = 360; // 6 minutes max (10s intervals)
    
    while (!operation.done && pollCount < maxPolls) {
      pollCount++;
      const elapsed = pollCount * 10;
      
      if (onProgress) {
        onProgress(elapsed, pollCount);
      }
      
      await new Promise((resolve) => setTimeout(resolve, 10000));
      
      operation = await ai.operations.getVideosOperation({
        operation: operation,
      });
    }

    if (operation.done) {
      console.log('\n✓ Video generation complete!');
      
      if (operation.response?.generatedVideos?.length > 0) {
        return {
          done: true,
          video: operation.response.generatedVideos[0].video,
          response: operation.response
        };
      } else {
        return {
          done: true,
          error: 'No video in response'
        };
      }
    } else {
      return {
        done: false,
        error: 'Timeout waiting for video generation'
      };
    }
    
  } catch (error) {
    console.error('❌ Error polling video status:', error.message);
    return {
      done: false,
      error: error.message
    };
  }
}

/**
 * Download generated video
 */
export async function downloadVideo(ai, video, outputPath) {
  try {
    console.log('📥 Downloading video...');
    
    await ai.files.download({
      file: video,
      downloadPath: outputPath,
    });

    console.log(`✓ Video downloaded to: ${outputPath}`);
    return outputPath;
    
  } catch (error) {
    console.error('❌ Error downloading video:', error.message);
    throw error;
  }
}

/**
 * Full video generation pipeline with advanced options
 */
export async function generateAndDownloadVideo(imagePath, prompt, apiKey, outputPath, onProgress, advancedOptions = {}) {
  try {
    // Build options
    const options = {
      prompt,
      apiKey,
      firstFrame: imagePath,
      ...advancedOptions
    };
    
    // Step 1: Start generation
    const initResult = await generateVideoAdvanced(options);
    
    if (!initResult.success) {
      return { success: false, error: initResult.error };
    }
    
    // Step 2: Poll for completion
    const pollResult = await pollVideoGeneration(initResult.operation, initResult.ai, onProgress);
    
    if (!pollResult.done || pollResult.error) {
      return { success: false, error: pollResult.error || 'Video generation failed' };
    }
    
    // Step 3: Download video
    await downloadVideo(initResult.ai, pollResult.video, outputPath);
    
    return {
      success: true,
      videoPath: outputPath
    };
    
  } catch (error) {
    console.error('❌ Video generation pipeline error:', error.message);
    return {
      success: false,
      error: error.message
    };
  }
}

// For backward compatibility
export async function checkVideoStatus(operationId, apiKey) {
  return { done: true, operationId, videoUrl: null };
}
