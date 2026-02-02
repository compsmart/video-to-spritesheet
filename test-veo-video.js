/**
 * Test script for Google Gemini Veo 3.1 Video Generation
 * 
 * Based on: https://ai.google.dev/gemini-api/docs/video?example=dialogue#javascript_3
 * 
 * This script generates a 4-second video from a reference image using Veo 3.1
 */

import { GoogleGenAI } from "@google/genai";
import fs from "fs";
import path from "path";
import dotenv from "dotenv";

// Load environment variables
dotenv.config();

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

if (!GEMINI_API_KEY) {
  console.error("❌ GEMINI_API_KEY not found in .env file");
  process.exit(1);
}

console.log("🎬 Veo 3.1 Video Generation Test\n");
console.log("API Key:", GEMINI_API_KEY.substring(0, 10) + "...");

// Initialize the Google GenAI client
const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });

/**
 * Convert image file to base64 with correct format for Veo API
 */
function imageToBase64(imagePath) {
  const mimeType = imagePath.endsWith('.png') ? 'image/png' : 'image/jpeg';
  const imageBuffer = fs.readFileSync(imagePath);
  const base64Image = imageBuffer.toString('base64');
  return {
    imageBytes: base64Image,
    mimeType: mimeType
  };
}

async function generateVideo() {
  try {
    // Read the reference image
    let imagePath = path.join(process.cwd(), "reference.jpg");
    
    if (!fs.existsSync(imagePath)) {
      // Try png if jpg doesn't exist
      const pngPath = path.join(process.cwd(), "reference.png");
      if (fs.existsSync(pngPath)) {
        imagePath = pngPath;
        console.log("📷 Using reference.png");
      } else {
        console.error("❌ No reference image found (tried .jpg and .png)");
        process.exit(1);
      }
    } else {
      console.log("📷 Using reference.jpg");
    }

    // Animation prompt for waving character
    const prompt = `Animate this cute character waving hello. 
The character should wave their arm in a friendly greeting motion.
Keep the animation smooth and natural, cartoon style.
Duration: 4 seconds.`;

    console.log("\n📝 Prompt:", prompt);
    
    // Read image as base64
    console.log("\n📤 Preparing reference image...");
    const imageData = imageToBase64(imagePath);
    console.log(`✓ Image loaded (${fs.statSync(imagePath).size} bytes)`);
    
    console.log("\n⏳ Starting video generation with Veo 3.1...");
    console.log("   (This may take 11 seconds to 6 minutes)\n");

    // Start video generation with Veo 3.1 using imageBytes format
    let operation = await ai.models.generateVideos({
      model: "veo-3.1-generate-preview",
      prompt: prompt,
      image: imageData  // Uses { imageBytes, mimeType } format
    });

    console.log("✓ Video generation started");
    console.log("  Operation:", operation.name || "pending");

    // Poll the operation status until the video is ready
    let pollCount = 0;
    while (!operation.done) {
      pollCount++;
      const elapsed = pollCount * 10;
      process.stdout.write(`\r⏳ Waiting for video... ${elapsed}s elapsed`);
      
      await new Promise((resolve) => setTimeout(resolve, 10000)); // Wait 10 seconds
      
      operation = await ai.operations.getVideosOperation({
        operation: operation,
      });
    }

    console.log("\n\n✓ Video generation complete!");

    // Check if we got a video
    if (operation.response && operation.response.generatedVideos && operation.response.generatedVideos.length > 0) {
      const video = operation.response.generatedVideos[0];
      
      console.log("\n📥 Downloading video...");
      
      // Download the video
      const outputPath = path.join(process.cwd(), "temp", "veo-test-output.mp4");
      
      await ai.files.download({
        file: video.video,
        downloadPath: outputPath,
      });

      console.log(`\n🎉 Video saved to: ${outputPath}`);
      console.log("\nYou can play this video with any media player!");
    } else {
      console.log("\n⚠️  No video was generated in the response");
      console.log("Response:", JSON.stringify(operation.response, null, 2));
    }

  } catch (error) {
    console.error("\n❌ Error generating video:", error.message);
    
    if (error.message.includes("not found") || error.message.includes("404")) {
      console.log("\n💡 This might mean:");
      console.log("   - Veo 3.1 is not available in your region");
      console.log("   - Your API key doesn't have Veo access");
      console.log("   - The model name has changed");
    }
    
    if (error.message.includes("quota") || error.message.includes("limit")) {
      console.log("\n💡 You may have exceeded your API quota");
    }

    console.log("\nFull error:", error);
  }
}

// Run the test
generateVideo();
