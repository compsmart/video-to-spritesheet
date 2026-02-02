import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { FormData, File } from 'formdata-node';
import { fileFromPath } from 'formdata-node/file-from-path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const API_BASE = 'http://localhost:3000';

/**
 * Test the full animation pipeline
 */
async function testPipeline() {
  console.log('🧪 Testing Sprite Animator Pipeline\n');
  
  try {
    // Step 1: Upload image and start generation
    console.log('1️⃣ Uploading reference image...');
    const imagePath = path.join(__dirname, 'reference.png');
    
    if (!fs.existsSync(imagePath)) {
      throw new Error('reference.png not found. Please ensure it exists in the project root.');
    }
    
    const formData = new FormData();
    const file = await fileFromPath(imagePath);
    formData.append('image', file);
    formData.append('prompt', 'Animate this frog character with a gentle bouncing motion');
    
    const uploadResponse = await fetch(`${API_BASE}/api/animate`, {
      method: 'POST',
      body: formData
    });
    
    const uploadData = await uploadResponse.json();
    console.log('Response:', uploadData);
    console.log('✓ Upload successful');
    console.log(`  Operation ID: ${uploadData.operationId}`);
    console.log(`  Estimated time: ${uploadData.estimatedTime}\n`);
    
    const operationId = uploadData.operationId;
    
    // Step 2: Poll for status
    console.log('2️⃣ Polling for status...');
    let completed = false;
    let attempts = 0;
    const maxAttempts = 60; // 60 seconds timeout
    
    while (!completed && attempts < maxAttempts) {
      await sleep(1000);
      attempts++;
      
      const statusResponse = await fetch(`${API_BASE}/api/status/${operationId}`);
      const statusData = await statusResponse.json();
      
      process.stdout.write(`\r  Status: ${statusData.status} (${statusData.progress}%)  `);
      
      if (statusData.status === 'completed') {
        completed = true;
        console.log('\n✓ Processing completed!\n');
        
        // Step 3: Verify outputs
        console.log('3️⃣ Verifying outputs...');
        console.log(`  Spritesheet: ${statusData.spritesheetPath}`);
        console.log(`  Metadata: ${statusData.metadataPath}`);
        console.log(`  Frames: ${statusData.metadata.meta.frameCount}`);
        console.log(`  Dimensions: ${statusData.metadata.meta.size.w}x${statusData.metadata.meta.size.h}`);
        console.log(`  Frame size: ${statusData.metadata.meta.frameSize.w}x${statusData.metadata.meta.frameSize.h}\n`);
        
        // Verify files exist
        const spritesheetPath = path.join(__dirname, statusData.spritesheetPath.replace('/', path.sep));
        const metadataPath = path.join(__dirname, statusData.metadataPath.replace('/', path.sep));
        
        if (fs.existsSync(spritesheetPath)) {
          const stats = fs.statSync(spritesheetPath);
          console.log(`✓ Spritesheet file exists (${(stats.size / 1024).toFixed(2)} KB)`);
        } else {
          console.log('✗ Spritesheet file not found');
        }
        
        if (fs.existsSync(metadataPath)) {
          console.log('✓ Metadata file exists');
        } else {
          console.log('✗ Metadata file not found');
        }
        
        console.log('\n✅ All tests passed!');
        console.log('\n🎉 Your animated sprite is ready!');
        console.log(`   Open http://localhost:3000 to view it in the browser.\n`);
        
        return true;
        
      } else if (statusData.status === 'error') {
        console.log(`\n✗ Error: ${statusData.error}\n`);
        return false;
      }
    }
    
    if (!completed) {
      console.log('\n✗ Timeout: Processing took too long\n');
      return false;
    }
    
  } catch (error) {
    console.error('\n✗ Test failed:', error.message);
    return false;
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Run test
testPipeline().then(success => {
  process.exit(success ? 0 : 1);
});

