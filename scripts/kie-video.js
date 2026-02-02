/**
 * KIE.ai Veo 3.1 Video Generation Module
 * 
 * Based on: https://docs.kie.ai/veo3-api/generate-veo-3-video
 * 
 * Supports:
 * - Text-to-video generation
 * - First/Last frame specification (for looping animations)
 * - Reference images (for assets/objects in the video)
 * - Both veo3 (quality) and veo3_fast (cost-efficient) models
 */

import fetch from 'node-fetch';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const KIE_API_BASE = 'https://api.kie.ai/api/v1';

/**
 * Generate video with advanced options via KIE.ai API
 * 
 * @param {object} options - Generation options
 * @param {string} options.prompt - Animation prompt
 * @param {string} options.apiKey - KIE API key
 * @param {string} [options.firstFrameUrl] - URL to first frame image
 * @param {string} [options.lastFrameUrl] - URL to last frame image  
 * @param {Array<string>} [options.referenceImageUrls] - URLs to reference images (max 3)
 * @param {number} [options.videoDuration] - Video duration (ignored by KIE - they generate 8s videos)
 * @param {string} [options.model] - 'veo3' (quality) or 'veo3_fast' (cost-efficient)
 * @param {string} [options.aspectRatio] - '16:9', '9:16', or 'Auto'
 * @returns {Promise<{success: boolean, taskId?: string, error?: string}>}
 */
export async function generateVideoAdvanced(options) {
  const { 
    prompt, 
    apiKey, 
    firstFrameUrl, 
    lastFrameUrl, 
    referenceImageUrls = [],
    model = 'veo3_fast',
    aspectRatio = '9:16'  // Default to vertical for sprite sheets
  } = options;
  
  try {
    console.log('🎬 Starting KIE.ai Veo 3.1 video generation...');
    console.log('📝 Prompt:', prompt);
    console.log('🎯 Model:', model);
    console.log('📐 Aspect Ratio:', aspectRatio);
    
    // Determine generation type and prepare image URLs
    let generationType = 'TEXT_2_VIDEO';
    let imageUrls = [];
    
    if (firstFrameUrl && lastFrameUrl) {
      // First and last frame for looping animation
      generationType = 'FIRST_AND_LAST_FRAMES_2_VIDEO';
      imageUrls = [firstFrameUrl, lastFrameUrl];
      console.log('🔄 Mode: First and Last Frame (looping)');
    } else if (firstFrameUrl) {
      // Single image to video
      generationType = 'FIRST_AND_LAST_FRAMES_2_VIDEO';
      imageUrls = [firstFrameUrl];
      console.log('🖼️ Mode: Image to Video');
    } else if (referenceImageUrls.length > 0) {
      // Reference images for assets (only supports veo3_fast and 16:9)
      generationType = 'REFERENCE_2_VIDEO';
      imageUrls = referenceImageUrls.slice(0, 3); // Max 3 reference images
      console.log('📚 Mode: Reference Images');
    } else {
      console.log('✏️ Mode: Text to Video');
    }
    
    // Build request body
    const requestBody = {
      prompt,
      model: model,
      aspectRatio: aspectRatio,
      enableTranslation: true
    };
    
    if (imageUrls.length > 0) {
      requestBody.imageUrls = imageUrls;
      requestBody.generationType = generationType;
    }
    
    console.log('\n⏳ Sending request to KIE.ai API...');
    
    const response = await fetch(`${KIE_API_BASE}/veo/generate`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(requestBody)
    });
    
    const result = await response.json();
    
    if (result.code !== 200) {
      throw new Error(`KIE API error: ${result.msg || 'Unknown error'}`);
    }
    
    const taskId = result.data.taskId;
    console.log('✓ Video generation started');
    console.log('  Task ID:', taskId);
    
    return {
      success: true,
      taskId: taskId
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
 * Poll for video generation completion
 * 
 * @param {string} taskId - The task ID from generateVideoAdvanced
 * @param {string} apiKey - KIE API key
 * @param {function} onProgress - Progress callback (elapsed seconds, attempt number)
 * @returns {Promise<{done: boolean, videoUrl?: string, error?: string}>}
 */
export async function pollVideoGeneration(taskId, apiKey, onProgress) {
  try {
    let pollCount = 0;
    const maxPolls = 120; // 10 minutes max (5s intervals)
    const pollInterval = 5000; // 5 seconds
    
    while (pollCount < maxPolls) {
      pollCount++;
      const elapsed = pollCount * 5;
      
      if (onProgress) {
        onProgress(elapsed, pollCount);
      }
      
      // Wait before polling
      await new Promise(resolve => setTimeout(resolve, pollInterval));
      
      const response = await fetch(`${KIE_API_BASE}/veo/task/${taskId}`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${apiKey}`
        }
      });
      
      const result = await response.json();
      
      if (result.code !== 200) {
        // Check if it's just not ready yet
        if (result.code === 400 || result.msg?.includes('processing')) {
          console.log(`⏳ Video still processing... (${elapsed}s elapsed)`);
          continue;
        }
        throw new Error(`KIE API polling error: ${result.msg || 'Unknown error'}`);
      }
      
      const data = result.data;
      const status = data?.status?.toLowerCase();
      
      if (status === 'completed' || status === 'success' || status === 'done') {
        console.log('\n✓ Video generation complete!');
        return {
          done: true,
          videoUrl: data.videoUrl || data.video_url || data.url
        };
      } else if (status === 'failed' || status === 'error') {
        throw new Error(`Video generation failed: ${data.error || data.message || 'Unknown error'}`);
      }
      
      console.log(`⏳ Video generation in progress... (${elapsed}s elapsed, status: ${status || 'pending'})`);
    }
    
    return {
      done: false,
      error: 'Timeout waiting for video generation'
    };
    
  } catch (error) {
    console.error('❌ Error polling video status:', error.message);
    return {
      done: false,
      error: error.message
    };
  }
}

/**
 * Download video from URL
 * 
 * @param {string} videoUrl - URL of the generated video
 * @param {string} outputPath - Local path to save the video
 * @returns {Promise<string>} - Path to downloaded video
 */
export async function downloadVideo(videoUrl, outputPath) {
  try {
    console.log('📥 Downloading video...');
    console.log('  URL:', videoUrl);
    
    const response = await fetch(videoUrl);
    
    if (!response.ok) {
      throw new Error(`Failed to download video: ${response.status} ${response.statusText}`);
    }
    
    const buffer = await response.buffer();
    fs.writeFileSync(outputPath, buffer);
    
    console.log(`✓ Video downloaded to: ${outputPath}`);
    return outputPath;
    
  } catch (error) {
    console.error('❌ Error downloading video:', error.message);
    throw error;
  }
}

/**
 * Simple text-to-video or image-to-video generation (backward compatible)
 */
export async function generateVideoFromImage(imageUrl, prompt, apiKey) {
  return generateVideoAdvanced({
    prompt,
    apiKey,
    firstFrameUrl: imageUrl
  });
}

/**
 * Full video generation pipeline with advanced options
 * 
 * @param {string} imageUrl - URL to the main image (or null for text-to-video)
 * @param {string} prompt - Animation prompt
 * @param {string} apiKey - KIE API key
 * @param {string} outputPath - Path to save the video
 * @param {function} onProgress - Progress callback
 * @param {object} advancedOptions - Additional options
 * @returns {Promise<{success: boolean, videoPath?: string, error?: string}>}
 */
export async function generateAndDownloadVideo(imageUrl, prompt, apiKey, outputPath, onProgress, advancedOptions = {}) {
  try {
    // Build options
    const options = {
      prompt,
      apiKey,
      firstFrameUrl: imageUrl,
      ...advancedOptions
    };
    
    // Step 1: Start generation
    const initResult = await generateVideoAdvanced(options);
    
    if (!initResult.success) {
      return { success: false, error: initResult.error };
    }
    
    // Step 2: Poll for completion
    const pollResult = await pollVideoGeneration(initResult.taskId, apiKey, onProgress);
    
    if (!pollResult.done || pollResult.error) {
      return { success: false, error: pollResult.error || 'Video generation failed' };
    }
    
    // Step 3: Download video
    await downloadVideo(pollResult.videoUrl, outputPath);
    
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
export async function checkVideoStatus(taskId, apiKey) {
  const result = await pollVideoGeneration(taskId, apiKey, null);
  return { done: result.done, taskId, videoUrl: result.videoUrl };
}



