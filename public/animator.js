// Sprite Animator Frontend with Advanced Options

let selectedFile = null;
let selectedVideo = null;
let lastFrameFile = null;
let referenceFiles = [null, null, null];
let currentOperationId = null;
let pixiApp = null;
let animatedSprite = null;
let currentMetadata = null;
let currentMode = 'process'; // 'generate' or 'process'

// Local storage key for persisting state
const STORAGE_KEY = 'animatorState';
const STATE_EXPIRY_MS = 3600000; // 1 hour

// Save operation state to localStorage
function saveOperationState() {
  if (!currentOperationId) return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    operationId: currentOperationId,
    mode: currentMode,
    timestamp: Date.now()
  }));
}

// Clear saved operation state
function clearOperationState() {
  localStorage.removeItem(STORAGE_KEY);
}

// Restore saved state on page load
async function restoreSavedState() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!saved) return;
  
  try {
    const state = JSON.parse(saved);
    
    // Check if state is too old (1 hour expiry)
    if (Date.now() - state.timestamp > STATE_EXPIRY_MS) {
      clearOperationState();
      return;
    }
    
    currentOperationId = state.operationId;
    currentMode = state.mode;
    
    // Update UI mode toggle
    const modeRadio = document.querySelector(`input[name="mode"][value="${currentMode}"]`);
    if (modeRadio) {
      modeRadio.checked = true;
      modeRadio.dispatchEvent(new Event('change'));
    }
    
    // Show progress section and disable button
    progressSection.classList.remove('hidden');
    generateBtn.disabled = true;
    generateBtn.innerHTML = '⏳ Resuming...';
    
    addStatusMessage('🔄 Restoring previous session...');
    
    // Fetch current status from server
    const response = await fetch(`/api/status/${currentOperationId}`);
    
    if (!response.ok) {
      // Operation not found (server restarted or expired)
      addStatusMessage('⚠️ Previous session expired or server restarted');
      clearOperationState();
      enableGenerateButton();
      return;
    }
    
    const data = await response.json();
    
    // Handle based on status
    if (data.status === 'completed') {
      addStatusMessage('✓ Restoring completed animation...');
      currentMetadata = data.metadata;
      await displayAnimation(data.spritesheetPath, data.metadataPath);
      canvasSection.classList.remove('hidden');
      loadFrameEditor(data.frameCount || currentMetadata?.frames?.length || 0);
      clearOperationState();
      enableGenerateButton();
    } else if (data.status === 'frames_ready') {
      addStatusMessage('✓ Restoring frame review...');
      if (data.detectedBgColor) {
        bgColorInput.value = data.detectedBgColor;
        bgColorHex.value = data.detectedBgColor;
        updatePresetHighlight(data.detectedBgColor);
      }
      showFrameReview(data.frameCount, data.detectedBgColor);
      enableGenerateButton();
    } else if (data.status === 'error') {
      addStatusMessage(`❌ Previous operation failed: ${data.error || 'Unknown error'}`);
      clearOperationState();
      enableGenerateButton();
    } else {
      // Still processing - resume polling
      addStatusMessage('⏳ Resuming video processing...');
      updateProgress(data.progress, getStatusText(data.status));
      pollStatus();
    }
    
  } catch (error) {
    console.error('Error restoring state:', error);
    clearOperationState();
    enableGenerateButton();
  }
}

// DOM Elements
const dropZone = document.getElementById('drop-zone');
const fileInput = document.getElementById('file-input');
const previewContainer = document.getElementById('preview-container');
const previewImage = document.getElementById('preview-image');
const removeImageBtn = document.getElementById('remove-image');
const promptInput = document.getElementById('prompt-input');
const generateBtn = document.getElementById('generate-btn');
const loopingCheckbox = document.getElementById('looping-checkbox');

const lastFrameSection = document.getElementById('last-frame-section');
const lastFrameDrop = document.getElementById('last-frame-drop');
const lastFrameInput = document.getElementById('last-frame-input');
const lastFramePreview = document.getElementById('last-frame-preview');
const lastFrameImg = document.getElementById('last-frame-img');

// Background removal elements
const bgMethodRadios = document.querySelectorAll('input[name="bg-method"]');
const colorKeyOptions = document.getElementById('color-key-options');
const colorModeRadios = document.querySelectorAll('input[name="color-mode"]');
const bgColorInput = document.getElementById('bg-color-input');
const bgColorHex = document.getElementById('bg-color-hex');
const colorPresets = document.querySelectorAll('.color-preset');
const bgToleranceSlider = document.getElementById('bg-tolerance');
const toleranceValue = document.getElementById('tolerance-value');
const outputNameInput = document.getElementById('output-name');

const uploadSection = document.getElementById('upload-section');
const videoUploadSection = document.getElementById('video-upload-section');
const advancedSection = document.getElementById('advanced-section');
const progressSection = document.getElementById('progress-section');
const canvasSection = document.getElementById('canvas-section');
const frameEditorSection = document.getElementById('frame-editor-section');
const frameReviewSection = document.getElementById('frame-review-section');

// Video upload elements
const videoDropZone = document.getElementById('video-drop-zone');
const videoInput = document.getElementById('video-input');
const videoPreviewContainer = document.getElementById('video-preview-container');
const videoPreview = document.getElementById('video-preview');
const videoInfo = document.getElementById('video-info');
const removeVideoBtn = document.getElementById('remove-video');

// Frame editor elements
const frameGrid = document.getElementById('frame-grid');
const frameStartInput = document.getElementById('frame-start');
const frameEndInput = document.getElementById('frame-end');
const reprocessRangeBtn = document.getElementById('reprocess-range-btn');
const reprocessSelectedBtn = document.getElementById('reprocess-selected-btn');
const deselectAllBtn = document.getElementById('deselect-all-btn');
const restoreSelectedBtn = document.getElementById('restore-selected-btn');
const regenerateSpriteBtn = document.getElementById('regenerate-sprite-btn');

let selectedFrames = new Set();
let totalFrames = 0;

const progressFill = document.getElementById('progress-fill');
const progressText = document.getElementById('progress-text');
const statusMessages = document.getElementById('status-messages');
const cancelBtn = document.getElementById('cancel-btn');

const canvasContainer = document.getElementById('canvas-container');
const playPauseBtn = document.getElementById('play-pause-btn');
const speedSlider = document.getElementById('speed-slider');
const speedValue = document.getElementById('speed-value');
const downloadVideoBtn = document.getElementById('download-video');
const downloadSpritesheetBtn = document.getElementById('download-spritesheet');
const downloadJsonBtn = document.getElementById('download-json');
const downloadGifBtn = document.getElementById('download-gif');

// GIF options elements
const toggleGifOptionsBtn = document.getElementById('toggle-gif-options');
const gifOptionsPanel = document.getElementById('gif-options');
const gifMaxDimension = document.getElementById('gif-max-dimension');
const gifFps = document.getElementById('gif-fps');
const gifColors = document.getElementById('gif-colors');
const gifLossy = document.getElementById('gif-lossy');
const exportGifBtn = document.getElementById('export-gif-btn');
const gifSizeEstimate = document.getElementById('gif-size-estimate');

// Auto-crop elements
const autoCropBtn = document.getElementById('auto-crop-btn');
const undoCropBtn = document.getElementById('undo-crop-btn');
const cropIndicator = document.getElementById('crop-indicator');
const cropStatusText = document.getElementById('crop-status-text');

// Project history elements
const projectsHeader = document.getElementById('projects-header');
const projectsContent = document.getElementById('projects-content');
const projectsList = document.getElementById('projects-list');
const refreshProjectsBtn = document.getElementById('refresh-projects-btn');
const deleteModal = document.getElementById('delete-modal');
const deleteProjectName = document.getElementById('delete-project-name');
const cancelDeleteBtn = document.getElementById('cancel-delete-btn');
const confirmDeleteBtn = document.getElementById('confirm-delete-btn');

let projectToDelete = null;

// API key warning elements
const apiKeyWarning = document.getElementById('api-key-warning');
const apiKeyMessage = document.getElementById('api-key-message');

// Initialize
function init() {
  setupModeToggle();
  setupDragAndDrop();
  setupVideoUpload();
  setupEventListeners();
  setupReferenceImages();
  setupBackgroundRemoval();
  setupReviewSection();
  setupProjectHistory();
  setupGifOptions();
  setupCropControls();
  setDefaultPrompt();
  
  // Apply default mode UI state (process mode is default)
  applyModeUI();
  
  // Load projects list
  loadProjects();
  
  // Restore any saved state from previous session
  restoreSavedState();
}

// Apply UI state based on current mode
function applyModeUI() {
  if (currentMode === 'generate') {
    uploadSection.classList.remove('hidden');
    videoUploadSection.classList.add('hidden');
    document.getElementById('settings-title').textContent = '3. Animation Settings';
    document.querySelectorAll('.generation-only').forEach(el => el.classList.remove('hidden'));
    generateBtn.innerHTML = '🎬 Generate Animation';
    generateBtn.disabled = !selectedFile;
    checkApiKeyConfiguration();
  } else {
    uploadSection.classList.add('hidden');
    videoUploadSection.classList.remove('hidden');
    document.getElementById('settings-title').textContent = '3. Processing Settings';
    document.querySelectorAll('.generation-only').forEach(el => el.classList.add('hidden'));
    generateBtn.innerHTML = '🔄 Process Video';
    generateBtn.disabled = !selectedVideo;
    hideApiKeyWarning();
  }
}

// Setup mode toggle (Generate vs Process)
function setupModeToggle() {
  const modeOptions = document.querySelectorAll('.mode-option');
  const modeRadios = document.querySelectorAll('input[name="mode"]');
  
  modeRadios.forEach(radio => {
    radio.addEventListener('change', () => {
      currentMode = radio.value;
      
      // Update active state on labels
      modeOptions.forEach(opt => {
        opt.classList.toggle('active', opt.dataset.mode === currentMode);
      });
      
      // Show/hide appropriate sections
      if (currentMode === 'generate') {
        uploadSection.classList.remove('hidden');
        videoUploadSection.classList.add('hidden');
        document.getElementById('settings-title').textContent = '3. Animation Settings';
        
        // Show generation-only options
        document.querySelectorAll('.generation-only').forEach(el => el.classList.remove('hidden'));
        
        // Update button text
        generateBtn.innerHTML = '🎬 Generate Animation';
        
        // Update generate button state
        generateBtn.disabled = !selectedFile;
        
        // Check API key configuration when switching to generate mode
        checkApiKeyConfiguration();
      } else {
        uploadSection.classList.add('hidden');
        videoUploadSection.classList.remove('hidden');
        document.getElementById('settings-title').textContent = '3. Processing Settings';
        
        // Hide generation-only options (prompt, duration, looping, references)
        document.querySelectorAll('.generation-only').forEach(el => el.classList.add('hidden'));
        
        // Update button text
        generateBtn.innerHTML = '🔄 Process Video';
        
        // Update generate button state
        generateBtn.disabled = !selectedVideo;
        
        // Hide API key warning when in process mode (doesn't need API)
        hideApiKeyWarning();
      }
    });
  });
  
  // Mark generation-only sections
  document.querySelector('.prompt-section')?.classList.add('generation-only');
  document.querySelector('.option-group:has(#looping-checkbox)')?.parentElement?.querySelectorAll('.option-group').forEach((el, i) => {
    if (i < 4) el.classList.add('generation-only'); // First 4 option groups are for generation
  });
}

// Check if the KIE API key is configured correctly
async function checkApiKeyConfiguration() {
  try {
    const response = await fetch('/api/check-api-key');
    const data = await response.json();
    
    if (!data.valid) {
      showApiKeyWarning(data.message, data.error);
    } else {
      hideApiKeyWarning();
    }
  } catch (error) {
    console.error('Error checking API key:', error);
    showApiKeyWarning('Unable to verify API key configuration. The server may not be running.', 'Connection error');
  }
}

// Show API key warning banner
function showApiKeyWarning(message, error) {
  if (apiKeyWarning && apiKeyMessage) {
    apiKeyMessage.textContent = message;
    apiKeyWarning.classList.remove('hidden');
    
    // Add error class for more severe issues
    if (error && error.includes('not configured')) {
      apiKeyWarning.classList.add('error');
    } else {
      apiKeyWarning.classList.remove('error');
    }
  }
}

// Hide API key warning banner
function hideApiKeyWarning() {
  if (apiKeyWarning) {
    apiKeyWarning.classList.add('hidden');
    apiKeyWarning.classList.remove('error');
  }
}

// Setup video upload
function setupVideoUpload() {
  if (!videoDropZone || !videoInput) return;
  
  videoDropZone.addEventListener('click', () => videoInput.click());
  
  videoDropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    videoDropZone.classList.add('drag-over');
  });
  
  videoDropZone.addEventListener('dragleave', () => {
    videoDropZone.classList.remove('drag-over');
  });
  
  videoDropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    videoDropZone.classList.remove('drag-over');
    if (e.dataTransfer.files.length > 0) {
      handleVideoSelect(e.dataTransfer.files[0]);
    }
  });
  
  videoInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
      handleVideoSelect(e.target.files[0]);
    }
  });
  
  if (removeVideoBtn) {
    removeVideoBtn.addEventListener('click', resetVideoUpload);
  }
}

// Handle video file selection
function handleVideoSelect(file) {
  const validTypes = ['video/mp4', 'video/webm', 'video/quicktime'];
  if (!validTypes.includes(file.type) && !file.name.match(/\.(mp4|webm|mov)$/i)) {
    alert('Please select a valid video file (MP4, WebM, or MOV)');
    return;
  }
  
  selectedVideo = file;
  
  // Create object URL for preview
  const videoUrl = URL.createObjectURL(file);
  videoPreview.src = videoUrl;
  
  // Get video info when metadata loads
  videoPreview.onloadedmetadata = () => {
    const duration = videoPreview.duration.toFixed(1);
    const width = videoPreview.videoWidth;
    const height = videoPreview.videoHeight;
    videoInfo.textContent = `${file.name} • ${width}×${height} • ${duration}s`;
  };
  
  videoDropZone.classList.add('hidden');
  videoPreviewContainer.classList.remove('hidden');
  generateBtn.disabled = false;
}

// Reset video upload
function resetVideoUpload() {
  if (selectedVideo) {
    URL.revokeObjectURL(videoPreview.src);
  }
  selectedVideo = null;
  videoInput.value = '';
  videoPreview.src = '';
  videoInfo.textContent = '';
  videoDropZone.classList.remove('hidden');
  videoPreviewContainer.classList.add('hidden');
  generateBtn.disabled = true;
}

// Setup review section event listeners
function setupReviewSection() {
  const reviewBgColor = document.getElementById('review-bg-color');
  const reviewBgHex = document.getElementById('review-bg-hex');
  const reviewTolerance = document.getElementById('review-tolerance');
  const reviewToleranceValue = document.getElementById('review-tolerance-value');
  
  if (reviewBgColor && reviewBgHex) {
    reviewBgColor.addEventListener('input', () => {
      reviewBgHex.value = reviewBgColor.value.toUpperCase();
    });
    
    reviewBgHex.addEventListener('input', () => {
      if (/^#[0-9A-Fa-f]{6}$/.test(reviewBgHex.value)) {
        reviewBgColor.value = reviewBgHex.value;
      }
    });
  }
  
  if (reviewTolerance && reviewToleranceValue) {
    reviewTolerance.addEventListener('input', () => {
      reviewToleranceValue.textContent = reviewTolerance.value;
    });
  }
}

// Setup drag and drop for main image
function setupDragAndDrop() {
  dropZone.addEventListener('click', () => fileInput.click());
  
  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('drag-over');
  });
  
  dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('drag-over');
  });
  
  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    if (e.dataTransfer.files.length > 0) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  });
  
  fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
      handleFileSelect(e.target.files[0]);
    }
  });

  // Last frame drop zone
  lastFrameDrop.addEventListener('click', () => lastFrameInput.click());
  lastFrameDrop.addEventListener('dragover', (e) => {
    e.preventDefault();
    lastFrameDrop.style.borderColor = '#667eea';
  });
  lastFrameDrop.addEventListener('dragleave', () => {
    lastFrameDrop.style.borderColor = '#ccc';
  });
  lastFrameDrop.addEventListener('drop', (e) => {
    e.preventDefault();
    lastFrameDrop.style.borderColor = '#ccc';
    if (e.dataTransfer.files.length > 0) {
      handleLastFrameSelect(e.dataTransfer.files[0]);
    }
  });
  lastFrameInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
      handleLastFrameSelect(e.target.files[0]);
    }
  });
}

// Setup reference images
function setupReferenceImages() {
  for (let i = 0; i < 3; i++) {
    const dropZone = document.getElementById(`ref-drop-${i}`);
    const input = document.querySelector(`.ref-input[data-index="${i}"]`);
    const slot = document.querySelector(`.reference-slot[data-index="${i}"]`);
    
    dropZone.addEventListener('click', () => input.click());
    
    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.style.borderColor = '#667eea';
    });
    
    dropZone.addEventListener('dragleave', () => {
      dropZone.style.borderColor = '#ccc';
    });
    
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.style.borderColor = '#ccc';
      if (e.dataTransfer.files.length > 0) {
        handleReferenceSelect(i, e.dataTransfer.files[0]);
      }
    });
    
    input.addEventListener('change', (e) => {
      if (e.target.files.length > 0) {
        handleReferenceSelect(i, e.target.files[0]);
      }
    });
  }
}

// Setup event listeners
function setupEventListeners() {
  removeImageBtn.addEventListener('click', resetUpload);
  generateBtn.addEventListener('click', startGeneration);
  
  // Cancel button
  if (cancelBtn) {
    cancelBtn.addEventListener('click', cancelOperation);
  }
  
  // Looping toggle
  loopingCheckbox.addEventListener('change', () => {
    lastFrameSection.classList.toggle('hidden', loopingCheckbox.checked);
  });
  
  // Remove buttons
  document.querySelectorAll('.remove-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.target;
      if (target === 'last-frame') {
        removeLastFrame();
      } else if (target.startsWith('ref-')) {
        const index = parseInt(target.split('-')[1]);
        removeReference(index);
      }
    });
  });
  
  playPauseBtn.addEventListener('click', togglePlayPause);
  speedSlider.addEventListener('input', updateSpeed);
  
  downloadVideoBtn.addEventListener('click', downloadVideo);
  downloadSpritesheetBtn.addEventListener('click', downloadSpritesheet);
  downloadJsonBtn.addEventListener('click', downloadJson);
  if (downloadGifBtn) downloadGifBtn.addEventListener('click', downloadGif);
}

// Set default prompt
function setDefaultPrompt() {
  promptInput.value = 'The character waves hello with a friendly greeting motion';
}

// Setup background removal options
function setupBackgroundRemoval() {
  // Toggle between AI and color methods
  bgMethodRadios.forEach(radio => {
    radio.addEventListener('change', () => {
      const isColorMethod = radio.value === 'color' && radio.checked;
      colorKeyOptions.classList.toggle('hidden', !isColorMethod);
      
      // Toggle color picker mode on preview image
      previewContainer.classList.toggle('color-picker-mode', isColorMethod);
    });
  });
  
  // Sync color picker with hex input
  bgColorInput.addEventListener('input', () => {
    bgColorHex.value = bgColorInput.value.toUpperCase();
    updatePresetHighlight(bgColorInput.value);
  });
  
  bgColorHex.addEventListener('input', () => {
    // Validate hex format
    let hex = bgColorHex.value;
    if (!hex.startsWith('#')) hex = '#' + hex;
    if (/^#[0-9A-Fa-f]{6}$/.test(hex)) {
      bgColorInput.value = hex;
      updatePresetHighlight(hex);
    }
  });
  
  bgColorHex.addEventListener('blur', () => {
    // Format on blur
    let hex = bgColorHex.value.toUpperCase();
    if (!hex.startsWith('#')) hex = '#' + hex;
    if (!/^#[0-9A-Fa-f]{6}$/.test(hex)) {
      hex = bgColorInput.value; // Reset to color picker value
    }
    bgColorHex.value = hex;
  });
  
  // Color presets
  colorPresets.forEach(preset => {
    preset.addEventListener('click', () => {
      const color = preset.dataset.color;
      bgColorInput.value = color;
      bgColorHex.value = color;
      updatePresetHighlight(color);
    });
  });
  
  // Tolerance slider
  bgToleranceSlider.addEventListener('input', () => {
    toleranceValue.textContent = bgToleranceSlider.value;
  });
  
  // Click on preview image to pick color
  previewImage.addEventListener('click', (e) => {
    if (!previewContainer.classList.contains('color-picker-mode')) return;
    
    pickColorFromImage(e);
  });
}

// Update preset button highlight
function updatePresetHighlight(color) {
  colorPresets.forEach(preset => {
    preset.classList.toggle('active', preset.dataset.color.toUpperCase() === color.toUpperCase());
  });
}

// Pick color from image
function pickColorFromImage(event) {
  const img = event.target;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  ctx.drawImage(img, 0, 0);
  
  // Calculate click position relative to image
  const rect = img.getBoundingClientRect();
  const scaleX = img.naturalWidth / rect.width;
  const scaleY = img.naturalHeight / rect.height;
  const x = Math.floor((event.clientX - rect.left) * scaleX);
  const y = Math.floor((event.clientY - rect.top) * scaleY);
  
  // Get pixel color
  const pixel = ctx.getImageData(x, y, 1, 1).data;
  const hex = '#' + 
    pixel[0].toString(16).padStart(2, '0') +
    pixel[1].toString(16).padStart(2, '0') +
    pixel[2].toString(16).padStart(2, '0');
  
  bgColorInput.value = hex.toUpperCase();
  bgColorHex.value = hex.toUpperCase();
  updatePresetHighlight(hex);
  
  addStatusMessage(`🎨 Picked background color: ${hex.toUpperCase()}`);
}

// Get current background removal method
function getBgRemovalMethod() {
  const selectedRadio = document.querySelector('input[name="bg-method"]:checked');
  return selectedRadio ? selectedRadio.value : 'ai';
}

function getColorMode() {
  const selectedRadio = document.querySelector('input[name="color-mode"]:checked');
  return selectedRadio ? selectedRadio.value : 'flood';
}

// Handle main file selection
function handleFileSelect(file) {
  if (!file.type.match('image.*')) {
    alert('Please select an image file');
    return;
  }
  
  selectedFile = file;
  
  const reader = new FileReader();
  reader.onload = (e) => {
    previewImage.src = e.target.result;
    dropZone.classList.add('hidden');
    previewContainer.classList.remove('hidden');
    generateBtn.disabled = false;
    
    // Auto-detect background color from edges
    autoDetectBackgroundColor(e.target.result);
  };
  reader.readAsDataURL(file);
}

// Auto-detect background color by sampling edge pixels
function autoDetectBackgroundColor(imageSrc) {
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.width = img.width;
    canvas.height = img.height;
    ctx.drawImage(img, 0, 0);
    
    // Sample pixels from all four edges
    const edgePixels = [];
    const sampleCount = 20; // Sample 20 points per edge
    
    // Top edge
    for (let i = 0; i < sampleCount; i++) {
      const x = Math.floor((img.width / sampleCount) * i);
      edgePixels.push(ctx.getImageData(x, 0, 1, 1).data);
    }
    
    // Bottom edge
    for (let i = 0; i < sampleCount; i++) {
      const x = Math.floor((img.width / sampleCount) * i);
      edgePixels.push(ctx.getImageData(x, img.height - 1, 1, 1).data);
    }
    
    // Left edge
    for (let i = 0; i < sampleCount; i++) {
      const y = Math.floor((img.height / sampleCount) * i);
      edgePixels.push(ctx.getImageData(0, y, 1, 1).data);
    }
    
    // Right edge
    for (let i = 0; i < sampleCount; i++) {
      const y = Math.floor((img.height / sampleCount) * i);
      edgePixels.push(ctx.getImageData(img.width - 1, y, 1, 1).data);
    }
    
    // Also sample corners (most likely to be pure background)
    const corners = [
      ctx.getImageData(0, 0, 1, 1).data,
      ctx.getImageData(img.width - 1, 0, 1, 1).data,
      ctx.getImageData(0, img.height - 1, 1, 1).data,
      ctx.getImageData(img.width - 1, img.height - 1, 1, 1).data,
    ];
    edgePixels.push(...corners, ...corners, ...corners); // Weight corners more
    
    // Find the most common color (simple clustering)
    // IMPORTANT: Ignore very dark colors (likely letterboxing from Veo)
    const colorCounts = {};
    const nonBlackPixels = [];
    
    edgePixels.forEach(pixel => {
      // Round to nearest 8 to group similar colors
      const r = Math.round(pixel[0] / 8) * 8;
      const g = Math.round(pixel[1] / 8) * 8;
      const b = Math.round(pixel[2] / 8) * 8;
      
      // Skip very dark colors (likely letterboxing)
      const brightness = (r + g + b) / 3;
      if (brightness < 30) {
        return; // Skip black/near-black pixels
      }
      
      nonBlackPixels.push([r, g, b]);
      const key = `${r},${g},${b}`;
      colorCounts[key] = (colorCounts[key] || 0) + 1;
    });
    
    // Find the most common non-black color
    let maxCount = 0;
    let dominantColor = [0, 255, 0]; // Default green
    for (const [key, count] of Object.entries(colorCounts)) {
      if (count > maxCount) {
        maxCount = count;
        dominantColor = key.split(',').map(Number);
      }
    }
    
    // If no non-black colors found, check the center area instead
    if (Object.keys(colorCounts).length === 0) {
      // Sample from center edges (avoiding letterbox)
      const margin = Math.floor(Math.min(img.width, img.height) * 0.15);
      const centerPixels = [
        ctx.getImageData(margin, margin, 1, 1).data,
        ctx.getImageData(img.width - margin, margin, 1, 1).data,
        ctx.getImageData(margin, img.height - margin, 1, 1).data,
        ctx.getImageData(img.width - margin, img.height - margin, 1, 1).data,
      ];
      
      // Average them
      let avgR = 0, avgG = 0, avgB = 0;
      centerPixels.forEach(p => {
        avgR += p[0];
        avgG += p[1];
        avgB += p[2];
      });
      dominantColor = [
        Math.round(avgR / centerPixels.length),
        Math.round(avgG / centerPixels.length),
        Math.round(avgB / centerPixels.length)
      ];
    }
    
    // Convert to hex
    const hex = '#' + 
      dominantColor[0].toString(16).padStart(2, '0') +
      dominantColor[1].toString(16).padStart(2, '0') +
      dominantColor[2].toString(16).padStart(2, '0');
    
    // Update the color inputs
    bgColorInput.value = hex.toUpperCase();
    bgColorHex.value = hex.toUpperCase();
    updatePresetHighlight(hex);
    
    // Show a message about detected color
    console.log(`Auto-detected background color: ${hex.toUpperCase()}`);
    
    // If it's close to a known screen color, suggest using color key method
    const isGreenScreen = isCloseToColor(dominantColor, [0, 255, 0], 50);
    const isBlueScreen = isCloseToColor(dominantColor, [0, 0, 255], 50);
    const isWhite = isCloseToColor(dominantColor, [255, 255, 255], 30);
    const isBlack = isCloseToColor(dominantColor, [0, 0, 0], 30);
    const isGrey = dominantColor[0] > 180 && dominantColor[1] > 180 && dominantColor[2] > 180;
    
    if (isGreenScreen || isBlueScreen || isWhite || isGrey) {
      // Auto-select color key method for solid backgrounds
      const colorRadio = document.querySelector('input[name="bg-method"][value="color"]');
      if (colorRadio) {
        colorRadio.checked = true;
        colorKeyOptions.classList.remove('hidden');
        previewContainer.classList.add('color-picker-mode');
      }
    }
  };
  img.src = imageSrc;
}

// Check if a color is close to a target color
function isCloseToColor(color, target, threshold) {
  const distance = Math.sqrt(
    Math.pow(color[0] - target[0], 2) +
    Math.pow(color[1] - target[1], 2) +
    Math.pow(color[2] - target[2], 2)
  );
  return distance < threshold;
}

// Handle last frame selection
function handleLastFrameSelect(file) {
  if (!file.type.match('image.*')) {
    alert('Please select an image file');
    return;
  }
  
  lastFrameFile = file;
  
  const reader = new FileReader();
  reader.onload = (e) => {
    lastFrameImg.src = e.target.result;
    lastFrameDrop.classList.add('hidden');
    lastFramePreview.classList.remove('hidden');
  };
  reader.readAsDataURL(file);
}

// Handle reference image selection
function handleReferenceSelect(index, file) {
  if (!file.type.match('image.*')) {
    alert('Please select an image file');
    return;
  }
  
  referenceFiles[index] = file;
  
  const slot = document.querySelector(`.reference-slot[data-index="${index}"]`);
  const dropZone = slot.querySelector('.drop-zone-small');
  const preview = slot.querySelector('.ref-preview');
  const img = preview.querySelector('.ref-img');
  
  const reader = new FileReader();
  reader.onload = (e) => {
    img.src = e.target.result;
    dropZone.classList.add('hidden');
    preview.classList.remove('hidden');
  };
  reader.readAsDataURL(file);
}

// Reset upload
function resetUpload() {
  selectedFile = null;
  fileInput.value = '';
  previewImage.src = '';
  dropZone.classList.remove('hidden');
  previewContainer.classList.add('hidden');
  generateBtn.disabled = true;
}

// Remove last frame
function removeLastFrame() {
  lastFrameFile = null;
  lastFrameInput.value = '';
  lastFrameImg.src = '';
  lastFrameDrop.classList.remove('hidden');
  lastFramePreview.classList.add('hidden');
}

// Remove reference
function removeReference(index) {
  referenceFiles[index] = null;
  
  const slot = document.querySelector(`.reference-slot[data-index="${index}"]`);
  const dropZone = slot.querySelector('.drop-zone-small');
  const preview = slot.querySelector('.ref-preview');
  const input = slot.querySelector('.ref-input');
  const img = preview.querySelector('.ref-img');
  const nameInput = preview.querySelector('.ref-name');
  
  input.value = '';
  img.src = '';
  nameInput.value = '';
  dropZone.classList.remove('hidden');
  preview.classList.add('hidden');
}

// Start generation or video processing
async function startGeneration() {
  // Check which mode we're in
  if (currentMode === 'process') {
    return startVideoProcessing();
  }
  
  if (!selectedFile) return;
  
  try {
    generateBtn.disabled = true;
    progressSection.classList.remove('hidden');
    
    addStatusMessage('📤 Uploading files...');
    updateProgress(5, 'Uploading files...');
    
    const formData = new FormData();
    formData.append('image', selectedFile);
    formData.append('prompt', promptInput.value);
    formData.append('useLooping', loopingCheckbox.checked);
    
    // Add video duration
    const selectedDuration = document.querySelector('input[name="duration"]:checked');
    const duration = selectedDuration ? selectedDuration.value : '8';
    formData.append('videoDuration', duration);
    addStatusMessage(`⏱️ Video duration: ${duration} seconds`);
    
    // Add last frame if not looping and custom frame provided
    if (!loopingCheckbox.checked && lastFrameFile) {
      formData.append('lastFrame', lastFrameFile);
    }
    
    // Add reference images
    const refNames = [];
    referenceFiles.forEach((file, index) => {
      if (file) {
        formData.append('referenceImages', file);
        const nameInput = document.querySelector(`.reference-slot[data-index="${index}"] .ref-name`);
        refNames.push(nameInput?.value || `asset_${index + 1}`);
      }
    });
    
    if (refNames.length > 0) {
      formData.append('referenceNames', JSON.stringify(refNames));
    }
    
    // Add background removal options
    const bgMethod = getBgRemovalMethod();
    formData.append('bgRemovalMethod', bgMethod);
    
    if (bgMethod === 'color') {
      const colorMode = getColorMode();
      formData.append('bgColor', bgColorHex.value);
      formData.append('bgTolerance', bgToleranceSlider.value);
      formData.append('colorMode', colorMode);
      addStatusMessage(`🎨 Using color key (${colorMode}): ${bgColorHex.value} (tolerance: ${bgToleranceSlider.value})`);
    } else {
      addStatusMessage('🤖 Using AI-powered background removal');
    }
    
    // Add output name
    const outputName = outputNameInput.value.trim() || 'spritesheet';
    formData.append('outputName', outputName);
    addStatusMessage(`📁 Output name: ${outputName}`)
    
    // Add crop to square option
    const cropToSquare = document.getElementById('crop-to-square')?.checked ?? true;
    formData.append('cropToSquare', cropToSquare);
    if (!cropToSquare) {
      addStatusMessage('📐 Keeping original aspect ratio (no square crop)');
    }
    
    const response = await fetch('/api/animate', {
      method: 'POST',
      body: formData
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Upload failed');
    }
    
    currentOperationId = data.operationId;
    
    // Save state to localStorage for page refresh recovery
    saveOperationState();
    
    addStatusMessage('✓ Upload complete');
    addStatusMessage(`⏳ Estimated time: ${data.estimatedTime}`);
    
    if (loopingCheckbox.checked) {
      addStatusMessage('🔄 Looping mode enabled (same start/end frame)');
    }
    
    const refCount = referenceFiles.filter(f => f).length;
    if (refCount > 0) {
      addStatusMessage(`🎨 ${refCount} reference image(s) included`);
    }
    
    // Show cancel button and start polling
    showCancelButton(true);
    pollStatus();
    
  } catch (error) {
    console.error('Error starting generation:', error);
    addStatusMessage(`❌ Error: ${error.message}`);
    generateBtn.disabled = false;
    generateBtn.innerHTML = currentMode === 'process' ? '🔄 Process Video' : '🎬 Generate Animation';
    showCancelButton(false);
  }
}

// Start video processing (Process Existing Video mode)
async function startVideoProcessing() {
  if (!selectedVideo) return;
  
  try {
    generateBtn.disabled = true;
    progressSection.classList.remove('hidden');
    
    addStatusMessage('📤 Uploading video...');
    updateProgress(5, 'Uploading video...');
    
    const formData = new FormData();
    formData.append('video', selectedVideo);
    
    // Add background removal options
    const bgMethod = getBgRemovalMethod();
    formData.append('bgRemovalMethod', bgMethod);
    
    if (bgMethod === 'color') {
      const colorMode = getColorMode();
      formData.append('bgColor', bgColorHex.value);
      formData.append('bgTolerance', bgToleranceSlider.value);
      formData.append('colorMode', colorMode);
      addStatusMessage(`🎨 Using color key (${colorMode}): ${bgColorHex.value} (tolerance: ${bgToleranceSlider.value})`);
    } else {
      addStatusMessage('🤖 Using AI-powered background removal');
    }
    
    // Add output name
    const outputName = outputNameInput.value.trim() || 'spritesheet';
    formData.append('outputName', outputName);
    addStatusMessage(`📁 Output name: ${outputName}`);
    
    // Add crop to square option
    const cropToSquare = document.getElementById('crop-to-square')?.checked ?? true;
    formData.append('cropToSquare', cropToSquare);
    if (!cropToSquare) {
      addStatusMessage('📐 Keeping original aspect ratio (no square crop)');
    }
    
    const response = await fetch('/api/process-video', {
      method: 'POST',
      body: formData
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Upload failed');
    }
    
    currentOperationId = data.operationId;
    
    // Save state to localStorage for page refresh recovery
    saveOperationState();
    
    addStatusMessage('✓ Video uploaded');
    addStatusMessage('🔄 Processing video frames...');
    
    // Show cancel button and start polling
    showCancelButton(true);
    pollStatus();

  } catch (error) {
    console.error('Error starting video processing:', error);
    addStatusMessage(`❌ Error: ${error.message}`);
    generateBtn.disabled = false;
    generateBtn.innerHTML = '🔄 Process Video';
    showCancelButton(false);
  }
}

// Poll status
async function pollStatus() {
  if (!currentOperationId) return;
  
  try {
    const response = await fetch(`/api/status/${currentOperationId}`);
    const data = await response.json();
    
    if (!response.ok) {
      // Handle 404 - operation not found (server restarted)
      if (response.status === 404) {
        clearOperationState();
        throw new Error('Operation not found - server may have restarted');
      }
      throw new Error(data.error || 'Status check failed');
    }
    
    updateProgress(data.progress, getStatusText(data.status));
    
    if (data.status === 'frames_ready') {
      // Phase 1 complete - show frames for user review
      addStatusMessage('✓ Video processed! Review the detected background color.');
      addStatusMessage(`🎨 Detected background: ${data.detectedBgColor}`);
      
      // Update the background color picker with detected color
      if (data.detectedBgColor) {
        bgColorInput.value = data.detectedBgColor;
        bgColorHex.value = data.detectedBgColor;
        updatePresetHighlight(data.detectedBgColor);
      }
      
      // Show frame review section
      showFrameReview(data.frameCount, data.detectedBgColor);
      
      // Re-enable generate button for retry
      enableGenerateButton();
      
    } else if (data.status === 'completed') {
      addStatusMessage('✓ Processing complete!');
      currentMetadata = data.metadata;
      await displayAnimation(data.spritesheetPath, data.metadataPath);
      canvasSection.classList.remove('hidden');
      
      // Show frame editor and load frames
      loadFrameEditor(data.frameCount || currentMetadata?.frames?.length || 0);
      
      // Clear saved state - operation complete
      clearOperationState();
      
      // Re-enable generate button for new processing
      enableGenerateButton();
      
    } else if (data.status === 'cancelled') {
      // Operation was cancelled
      addStatusMessage('⏹️ Operation cancelled');
      clearOperationState();
      enableGenerateButton();
      loadProjects(); // Refresh project list
      
    } else if (data.status === 'error') {
      // Clear saved state on error
      clearOperationState();
      throw new Error(data.error || 'Processing failed');
    } else {
      // Continue polling
      setTimeout(pollStatus, 1000);
    }
    
  } catch (error) {
    console.error('Error polling status:', error);
    addStatusMessage(`❌ Error: ${error.message}`);
    
    // Clear state on error
    clearOperationState();
    
    // Re-enable generate button on error
    enableGenerateButton();
  }
}

// Re-enable the generate/process button
function enableGenerateButton() {
  generateBtn.disabled = false;
  generateBtn.innerHTML = currentMode === 'process' ? '🔄 Process Video' : '🎬 Generate Animation';
  
  // Hide cancel button when done
  if (cancelBtn) {
    cancelBtn.classList.add('hidden');
  }
}

// Show/hide cancel button
function showCancelButton(show = true) {
  if (cancelBtn) {
    cancelBtn.classList.toggle('hidden', !show);
    cancelBtn.disabled = false;
    cancelBtn.textContent = '⏹️ Cancel Processing';
  }
}

// Cancel the current operation
async function cancelOperation() {
  if (!currentOperationId) {
    addStatusMessage('⚠️ No operation to cancel');
    return;
  }
  
  try {
    cancelBtn.disabled = true;
    cancelBtn.textContent = '⏹️ Cancelling...';
    
    const response = await fetch(`/api/cancel/${currentOperationId}`, {
      method: 'POST'
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Failed to cancel');
    }
    
    addStatusMessage('⏹️ Operation cancelled');
    clearOperationState();
    enableGenerateButton();
    
    // Refresh projects list to show updated status
    loadProjects();
    
  } catch (error) {
    console.error('Error cancelling operation:', error);
    addStatusMessage(`⚠️ ${error.message}`);
    cancelBtn.disabled = false;
    cancelBtn.textContent = '⏹️ Cancel Processing';
  }
}

// Get status text
function getStatusText(status) {
  const statusTexts = {
    'processing': 'Initializing...',
    'uploading_images': '📤 Uploading images...',
    'generating_video': '🎬 Generating video with Veo 3.1...',
    'video_ready': 'Video ready, extracting frames...',
    'extracting_frames': '🖼️ Extracting frames...',
    'processing_frames': '🖼️ Processing frames...',
    'removing_backgrounds': '🎨 Removing backgrounds...',
    'generating_sprite': '🖼️ Generating sprite sheet...',
    'frames_ready': '⏸️ Ready for review',
    'completed': '✅ Complete!',
    'cancelled': '⏹️ Cancelled',
    'error': '❌ Error'
  };
  return statusTexts[status] || status;
}

// Update progress
function updateProgress(percent, text) {
  progressFill.style.width = `${percent}%`;
  progressText.textContent = text;
}

// Add status message
function addStatusMessage(message) {
  const messageEl = document.createElement('div');
  messageEl.className = 'status-message';
  messageEl.textContent = `${new Date().toLocaleTimeString()} - ${message}`;
  statusMessages.appendChild(messageEl);
  statusMessages.scrollTop = statusMessages.scrollHeight;
}

// Display animation with PixiJS
async function displayAnimation(spritesheetPath, metadataPath) {
  try {
    addStatusMessage('Loading sprite sheet...');
    
    const metadataResponse = await fetch(metadataPath);
    const metadata = await metadataResponse.json();
    currentMetadata = metadata;
    
    if (pixiApp) {
      pixiApp.destroy(true);
    }
    
    canvasContainer.innerHTML = '';
    
    pixiApp = new PIXI.Application();
    await pixiApp.init({
      width: Math.min(metadata.meta.frameSize.w, 800),
      height: Math.min(metadata.meta.frameSize.h, 600),
      backgroundColor: 0xf0f0f0,
      antialias: true
    });
    
    canvasContainer.appendChild(pixiApp.canvas);
    
    const texture = await PIXI.Assets.load(spritesheetPath);
    
    const frames = [];
    for (const frameData of metadata.frames) {
      const rect = new PIXI.Rectangle(
        frameData.x,
        frameData.y,
        frameData.width,
        frameData.height
      );
      frames.push(new PIXI.Texture({
        source: texture.source,
        frame: rect
      }));
    }
    
    animatedSprite = new PIXI.AnimatedSprite(frames);
    animatedSprite.anchor.set(0.5);
    animatedSprite.x = pixiApp.screen.width / 2;
    animatedSprite.y = pixiApp.screen.height / 2;
    animatedSprite.animationSpeed = 0.2;
    animatedSprite.play();
    
    pixiApp.stage.addChild(animatedSprite);
    
    addStatusMessage('✓ Animation loaded!');
    
  } catch (error) {
    console.error('Error displaying animation:', error);
    addStatusMessage(`❌ Error loading animation: ${error.message}`);
  }
}

// Toggle play/pause
function togglePlayPause() {
  if (!animatedSprite) return;
  
  if (animatedSprite.playing) {
    animatedSprite.stop();
    playPauseBtn.textContent = '▶️ Play';
  } else {
    animatedSprite.play();
    playPauseBtn.textContent = '⏸️ Pause';
  }
}

// Update speed
function updateSpeed() {
  const speed = parseFloat(speedSlider.value);
  speedValue.textContent = `${speed.toFixed(1)}x`;
  
  if (animatedSprite) {
    animatedSprite.animationSpeed = speed * 0.2;
  }
}

// Download video
function downloadVideo() {
  if (!currentOperationId) return;
  
  const link = document.createElement('a');
  link.href = `/temp/video-${currentOperationId}.mp4`;
  link.download = `animation-${currentOperationId}.mp4`;
  link.click();
}

// Download spritesheet
function downloadSpritesheet() {
  if (!currentOperationId) return;
  
  const link = document.createElement('a');
  link.href = `/output/spritesheet-${currentOperationId}.png`;
  link.download = `spritesheet-${currentOperationId}.png`;
  link.click();
}

// Download JSON
function downloadJson() {
  if (!currentOperationId) return;
  
  const link = document.createElement('a');
  link.href = `/output/spritesheet-${currentOperationId}.json`;
  link.download = `spritesheet-${currentOperationId}.json`;
  link.click();
}

// ========== GIF Export Functions ==========

// GIF Presets
const GIF_PRESETS = {
  small: { maxDimension: 128, fps: 8, colors: 64, lossy: true },
  medium: { maxDimension: 256, fps: 10, colors: 128, lossy: true },
  large: { maxDimension: 512, fps: 12, colors: 256, lossy: false }
};

// Setup GIF options panel
function setupGifOptions() {
  // Toggle GIF options panel
  if (toggleGifOptionsBtn) {
    toggleGifOptionsBtn.addEventListener('click', () => {
      gifOptionsPanel.classList.toggle('hidden');
      toggleGifOptionsBtn.textContent = gifOptionsPanel.classList.contains('hidden') 
        ? '🎞️ Export GIF ▼' 
        : '🎞️ Export GIF ▲';
    });
  }
  
  // Preset buttons
  document.querySelectorAll('.preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.preset;
      applyGifPreset(preset);
      
      // Update active state
      document.querySelectorAll('.preset-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });
  
  // Export button
  if (exportGifBtn) {
    exportGifBtn.addEventListener('click', exportGif);
  }
  
  // Keep old button for backwards compatibility (now hidden but still functional)
  if (downloadGifBtn) {
    downloadGifBtn.addEventListener('click', () => {
      // Use the new export with default settings
      exportGif();
    });
  }
}

// Apply GIF preset
function applyGifPreset(presetName) {
  const preset = GIF_PRESETS[presetName];
  if (!preset) return;
  
  if (gifMaxDimension) gifMaxDimension.value = preset.maxDimension;
  if (gifFps) gifFps.value = preset.fps;
  if (gifColors) gifColors.value = preset.colors;
  if (gifLossy) gifLossy.checked = preset.lossy;
}

// Export GIF with options
async function exportGif() {
  if (!currentOperationId) {
    addStatusMessage('❌ No project loaded');
    return;
  }
  
  try {
    if (exportGifBtn) {
      exportGifBtn.disabled = true;
      exportGifBtn.textContent = '⏳ Generating...';
    }
    if (gifSizeEstimate) gifSizeEstimate.textContent = '';
    
    const outputName = outputNameInput?.value.trim() || 'animation';
    const maxDimension = parseInt(gifMaxDimension?.value) || 0;
    const fps = parseInt(gifFps?.value) || 12;
    const colors = parseInt(gifColors?.value) || 256;
    const useLossy = gifLossy?.checked || false;
    
    addStatusMessage(`🎞️ Generating GIF (${maxDimension || 'full'}px, ${fps}fps, ${colors} colors${useLossy ? ', lossy' : ''})...`);
    
    const response = await fetch('/api/generate-gif', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        operationId: currentOperationId,
        outputName,
        fps,
        maxDimension,
        colors,
        useLossy
      })
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'GIF generation failed');
    }
    
    // Show file size
    if (gifSizeEstimate) {
      gifSizeEstimate.textContent = data.fileSizeFormatted;
      gifSizeEstimate.className = 'size-estimate size-result';
    }
    
    addStatusMessage(`✓ GIF generated: ${data.fileSizeFormatted}`);
    
    // Download the GIF
    const link = document.createElement('a');
    link.href = data.gifPath;
    link.download = `${outputName}.gif`;
    link.click();
    
  } catch (error) {
    console.error('Error generating GIF:', error);
    addStatusMessage(`❌ Error: ${error.message}`);
    if (gifSizeEstimate) gifSizeEstimate.textContent = '';
  } finally {
    if (exportGifBtn) {
      exportGifBtn.disabled = false;
      exportGifBtn.textContent = '🎞️ Generate GIF';
    }
  }
}

// Legacy function for backward compatibility
async function downloadGif() {
  await exportGif();
}

// ========== Auto-Crop Functions ==========

// Setup crop controls
function setupCropControls() {
  if (autoCropBtn) {
    autoCropBtn.addEventListener('click', autoCropFrames);
  }
  if (undoCropBtn) {
    undoCropBtn.addEventListener('click', undoCrop);
  }
}

// Check crop status and update UI
async function checkCropStatus() {
  if (!currentOperationId) return;
  
  try {
    const response = await fetch(`/api/crop-status/${currentOperationId}`);
    const data = await response.json();
    
    updateCropUI(data.hasCropped);
  } catch (error) {
    console.error('Error checking crop status:', error);
  }
}

// Update crop UI based on status
function updateCropUI(hasCropped) {
  if (cropIndicator) {
    cropIndicator.textContent = hasCropped ? '●' : '○';
    cropIndicator.className = 'crop-indicator ' + (hasCropped ? 'cropped' : 'not-cropped');
  }
  if (cropStatusText) {
    cropStatusText.textContent = hasCropped ? 'Cropped' : 'Not cropped';
  }
  if (undoCropBtn) {
    undoCropBtn.classList.toggle('hidden', !hasCropped);
  }
  if (autoCropBtn) {
    autoCropBtn.textContent = hasCropped ? '✂️ Re-Crop' : '✂️ Auto-Crop';
  }
}

// Auto-crop frames
async function autoCropFrames() {
  if (!currentOperationId) {
    addStatusMessage('❌ No project loaded');
    return;
  }
  
  try {
    autoCropBtn.disabled = true;
    autoCropBtn.textContent = '⏳ Cropping...';
    addStatusMessage('✂️ Auto-cropping frames...');
    
    const response = await fetch('/api/auto-crop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operationId: currentOperationId })
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Auto-crop failed');
    }
    
    if (data.cropped) {
      addStatusMessage(`✓ Frames cropped: ${data.boundingBox.width}x${data.boundingBox.height} (${data.savings}% smaller)`);
      updateCropUI(true);
      
      // Reload frame editor to show cropped frames
      await loadFrameEditor();
    } else {
      addStatusMessage('ℹ️ No cropping needed - content already fills the frame');
    }
    
  } catch (error) {
    console.error('Error auto-cropping:', error);
    addStatusMessage(`❌ Error: ${error.message}`);
  } finally {
    autoCropBtn.disabled = false;
    autoCropBtn.textContent = '✂️ Auto-Crop';
    await checkCropStatus();
  }
}

// Undo crop
async function undoCrop() {
  if (!currentOperationId) return;
  
  try {
    undoCropBtn.disabled = true;
    undoCropBtn.textContent = '⏳ Undoing...';
    addStatusMessage('↩️ Undoing crop...');
    
    const response = await fetch('/api/undo-crop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operationId: currentOperationId })
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Undo crop failed');
    }
    
    addStatusMessage('✓ Crop undone - using original frame dimensions');
    updateCropUI(false);
    
    // Reload frame editor to show uncropped frames
    await loadFrameEditor();
    
  } catch (error) {
    console.error('Error undoing crop:', error);
    addStatusMessage(`❌ Error: ${error.message}`);
  } finally {
    undoCropBtn.disabled = false;
    undoCropBtn.textContent = '↩️ Undo Crop';
  }
}

// ========== Frame Review Functions (Phase 1 complete) ==========

// Show frame review section after video processing
async function showFrameReview(frameCount, detectedColor) {
  // Hide progress, show review section
  progressSection.classList.add('hidden');
  frameReviewSection.classList.remove('hidden');
  
  // Update detected color display
  const detectedColorDisplay = document.getElementById('detected-color-display');
  if (detectedColorDisplay) {
    detectedColorDisplay.style.backgroundColor = detectedColor;
    detectedColorDisplay.title = detectedColor;
  }
  
  const detectedColorHex = document.getElementById('detected-color-hex');
  if (detectedColorHex) {
    detectedColorHex.textContent = detectedColor;
  }
  
  // Update inputs with detected color
  const reviewBgColor = document.getElementById('review-bg-color');
  const reviewBgHex = document.getElementById('review-bg-hex');
  if (reviewBgColor) reviewBgColor.value = detectedColor;
  if (reviewBgHex) reviewBgHex.value = detectedColor;
  
  // Load frame previews
  await loadFramePreviews(frameCount);
  
  // Setup continue button
  const continueBtn = document.getElementById('continue-processing-btn');
  if (continueBtn) {
    continueBtn.disabled = false;
    continueBtn.onclick = continueProcessing;
  }
}

// Load frame previews for review (raw frames, not transparent)
async function loadFramePreviews(frameCount) {
  const previewGrid = document.getElementById('frame-preview-grid');
  if (!previewGrid) return;
  
  previewGrid.innerHTML = '';
  
  try {
    // Use raw frames for review (before background removal)
    const framesUrl = currentOperationId 
      ? `/api/frames/${currentOperationId}?type=raw`
      : '/api/frames?type=raw';
    const response = await fetch(framesUrl);
    const data = await response.json();
    
    // Show first 12 frames as preview
    const framesToShow = data.frames?.slice(0, 12) || [];
    
    framesToShow.forEach((frame, index) => {
      const frameItem = document.createElement('div');
      frameItem.className = 'frame-preview-item';
      frameItem.innerHTML = `
        <img src="${frame.path}?t=${Date.now()}" alt="Frame ${index + 1}">
        <span>${index + 1}</span>
      `;
      previewGrid.appendChild(frameItem);
    });
    
    // Show total count
    const frameCountDisplay = document.getElementById('total-frame-count');
    if (frameCountDisplay) {
      frameCountDisplay.textContent = `${frameCount} frames extracted`;
    }
    
  } catch (error) {
    console.error('Error loading frame previews:', error);
  }
}

// Continue processing after user review
async function continueProcessing() {
  const continueBtn = document.getElementById('continue-processing-btn');
  if (continueBtn) {
    continueBtn.disabled = true;
    continueBtn.textContent = '⏳ Processing...';
  }
  
  try {
    // Get user's background removal settings
    const reviewBgMethod = document.querySelector('input[name="review-bg-method"]:checked')?.value || 'color';
    const reviewColorMode = document.querySelector('input[name="review-color-mode"]:checked')?.value || 'flood';
    const reviewBgColor = document.getElementById('review-bg-hex')?.value || '#00FF00';
    const reviewTolerance = document.getElementById('review-tolerance')?.value || '30';
    const reviewOutputName = document.getElementById('review-output-name')?.value || 'spritesheet';
    
    addStatusMessage(`🎨 Using background color: ${reviewBgColor}`);
    addStatusMessage(`📋 Method: ${reviewBgMethod}, Mode: ${reviewColorMode}, Tolerance: ${reviewTolerance}`);
    
    const response = await fetch(`/api/continue-processing/${currentOperationId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bgMethod: reviewBgMethod,
        bgColor: reviewBgColor,
        tolerance: reviewTolerance,
        colorMode: reviewColorMode,
        outputName: reviewOutputName
      })
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Continue processing failed');
    }
    
    // Hide review, show progress again
    frameReviewSection.classList.add('hidden');
    progressSection.classList.remove('hidden');
    
    // Resume polling
    pollStatus();
    
  } catch (error) {
    console.error('Error continuing processing:', error);
    addStatusMessage(`❌ Error: ${error.message}`);
    
    // Clear state on error
    clearOperationState();
    
    if (continueBtn) {
      continueBtn.disabled = false;
      continueBtn.textContent = '▶️ Continue Processing';
    }
    
    // Also re-enable main generate button
    enableGenerateButton();
  }
}

// ========== Frame Editor Functions ==========

// Load frame editor with transparent frames
async function loadFrameEditor(frameCount) {
  frameEditorSection.classList.remove('hidden');
  frameGrid.innerHTML = '';
  selectedFrames.clear();
  
  // Check crop status first
  await checkCropStatus();
  
  try {
    // Fetch frame list from server (use project-specific endpoint if available)
    // The server will return cropped frames if they exist
    const framesUrl = currentOperationId 
      ? `/api/frames/${currentOperationId}`
      : '/api/frames';
    const response = await fetch(framesUrl);
    const data = await response.json();
    
    if (data.frames && data.frames.length > 0) {
      totalFrames = data.frames.length;
      frameEndInput.value = totalFrames;
      frameEndInput.max = totalFrames;
      frameStartInput.max = totalFrames;
      
      data.frames.forEach((frame, index) => {
        const frameItem = document.createElement('div');
        frameItem.className = 'frame-item';
        frameItem.dataset.index = index + 1;
        frameItem.innerHTML = `
          <img src="${frame.path}?t=${Date.now()}" alt="Frame ${index + 1}">
          <div class="frame-number">${index + 1}</div>
        `;
        
        frameItem.addEventListener('click', () => toggleFrameSelection(frameItem, index + 1));
        frameGrid.appendChild(frameItem);
      });
    }
  } catch (error) {
    console.error('Error loading frames:', error);
  }
  
  // Setup frame editor event listeners
  setupFrameEditorListeners();
}

// Toggle frame selection
function toggleFrameSelection(frameItem, frameIndex) {
  frameItem.classList.toggle('selected');
  
  if (selectedFrames.has(frameIndex)) {
    selectedFrames.delete(frameIndex);
  } else {
    selectedFrames.add(frameIndex);
  }
  
  const hasSelection = selectedFrames.size > 0;
  reprocessSelectedBtn.disabled = !hasSelection;
  if (deselectAllBtn) deselectAllBtn.disabled = !hasSelection;
  if (restoreSelectedBtn) restoreSelectedBtn.disabled = !hasSelection;
}

// Setup frame editor event listeners
function setupFrameEditorListeners() {
  reprocessRangeBtn.addEventListener('click', reprocessFrameRange);
  reprocessSelectedBtn.addEventListener('click', reprocessSelectedFrames);
  if (deselectAllBtn) deselectAllBtn.addEventListener('click', deselectAllFrames);
  if (restoreSelectedBtn) restoreSelectedBtn.addEventListener('click', restoreSelectedFrames);
  regenerateSpriteBtn.addEventListener('click', regenerateSpriteSheet);
}

// Deselect all frames
function deselectAllFrames() {
  selectedFrames.clear();
  
  // Remove selected class from all frame items
  frameGrid.querySelectorAll('.frame-item.selected').forEach(item => {
    item.classList.remove('selected');
  });
  
  // Disable buttons
  reprocessSelectedBtn.disabled = true;
  if (deselectAllBtn) deselectAllBtn.disabled = true;
  if (restoreSelectedBtn) restoreSelectedBtn.disabled = true;
}

// Restore selected frames (copy original back to transparent)
async function restoreSelectedFrames() {
  if (selectedFrames.size === 0) return;
  
  const frameIndices = Array.from(selectedFrames);
  
  try {
    // Mark frames as processing
    frameIndices.forEach(index => {
      const frameItem = frameGrid.querySelector(`[data-index="${index}"]`);
      if (frameItem) frameItem.classList.add('processing');
    });
    
    const response = await fetch('/api/restore-frames', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        frames: frameIndices,
        operationId: currentOperationId
      })
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Restore failed');
    }
    
    // Refresh frame images
    frameIndices.forEach(index => {
      const frameItem = frameGrid.querySelector(`[data-index="${index}"]`);
      if (frameItem) {
        frameItem.classList.remove('processing');
        const img = frameItem.querySelector('img');
        if (img) img.src = `${img.src.split('?')[0]}?t=${Date.now()}`;
      }
    });
    
    addStatusMessage(`↩️ Restored ${frameIndices.length} frame(s) to original`);
    
  } catch (error) {
    console.error('Error restoring frames:', error);
    addStatusMessage(`❌ Error: ${error.message}`);
    
    // Remove processing state
    frameIndices.forEach(index => {
      const frameItem = frameGrid.querySelector(`[data-index="${index}"]`);
      if (frameItem) frameItem.classList.remove('processing');
    });
  }
}

// Reprocess frame range
async function reprocessFrameRange() {
  const start = parseInt(frameStartInput.value);
  const end = parseInt(frameEndInput.value);
  
  if (start > end || start < 1 || end > totalFrames) {
    alert('Invalid frame range');
    return;
  }
  
  const frames = [];
  for (let i = start; i <= end; i++) {
    frames.push(i);
  }
  
  await reprocessFrames(frames);
}

// Reprocess selected frames
async function reprocessSelectedFrames() {
  if (selectedFrames.size === 0) return;
  await reprocessFrames(Array.from(selectedFrames));
}

// Reprocess specific frames
async function reprocessFrames(frameIndices) {
  try {
    // Mark frames as processing
    frameIndices.forEach(index => {
      const frameItem = frameGrid.querySelector(`[data-index="${index}"]`);
      if (frameItem) frameItem.classList.add('processing');
    });
    
    // Get current background removal settings
    const bgMethod = getBgRemovalMethod();
    const colorMode = getColorMode();
    const bgColor = bgColorHex.value;
    const tolerance = bgToleranceSlider.value;
    
    const response = await fetch('/api/reprocess-frames', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        frames: frameIndices,
        bgMethod,
        colorMode,
        bgColor,
        tolerance,
        operationId: currentOperationId
      })
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Reprocess failed');
    }
    
    // Refresh frame images
    frameIndices.forEach(index => {
      const frameItem = frameGrid.querySelector(`[data-index="${index}"]`);
      if (frameItem) {
        frameItem.classList.remove('processing');
        const img = frameItem.querySelector('img');
        if (img) img.src = `${img.src.split('?')[0]}?t=${Date.now()}`;
      }
    });
    
    addStatusMessage(`✓ Reprocessed ${frameIndices.length} frame(s)`);
    
  } catch (error) {
    console.error('Error reprocessing frames:', error);
    addStatusMessage(`❌ Error: ${error.message}`);
    
    // Remove processing state
    frameIndices.forEach(index => {
      const frameItem = frameGrid.querySelector(`[data-index="${index}"]`);
      if (frameItem) frameItem.classList.remove('processing');
    });
  }
}

// Regenerate sprite sheet
async function regenerateSpriteSheet() {
  try {
    regenerateSpriteBtn.disabled = true;
    regenerateSpriteBtn.textContent = '⏳ Generating...';
    
    const outputName = outputNameInput.value.trim() || 'spritesheet';
    
    const response = await fetch('/api/regenerate-sprite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ outputName, operationId: currentOperationId })
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Regeneration failed');
    }
    
    // Reload animation with new sprite sheet
    await displayAnimation(data.spritesheetPath, data.metadataPath);
    addStatusMessage('✓ Sprite sheet regenerated');
    
  } catch (error) {
    console.error('Error regenerating sprite:', error);
    addStatusMessage(`❌ Error: ${error.message}`);
  } finally {
    regenerateSpriteBtn.disabled = false;
    regenerateSpriteBtn.textContent = '🖼️ Regenerate Sprite Sheet';
  }
}

// ========== Project History Functions ==========

// Setup project history event listeners
function setupProjectHistory() {
  // Collapsible header
  if (projectsHeader) {
    projectsHeader.addEventListener('click', (e) => {
      if (e.target.id === 'refresh-projects-btn') return;
      projectsContent.classList.toggle('collapsed');
      projectsHeader.classList.toggle('collapsed');
    });
  }
  
  // Refresh button
  if (refreshProjectsBtn) {
    refreshProjectsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      loadProjects();
    });
  }
  
  // Delete modal buttons
  if (cancelDeleteBtn) {
    cancelDeleteBtn.addEventListener('click', () => {
      deleteModal.classList.add('hidden');
      projectToDelete = null;
    });
  }
  
  if (confirmDeleteBtn) {
    confirmDeleteBtn.addEventListener('click', () => {
      if (projectToDelete) {
        deleteProject(projectToDelete);
      }
    });
  }
}

// Load and display projects list
async function loadProjects() {
  if (!projectsList) return;
  
  projectsList.innerHTML = '<p class="loading-text">Loading projects...</p>';
  
  try {
    const response = await fetch('/api/projects');
    const data = await response.json();
    
    if (!data.projects || data.projects.length === 0) {
      projectsList.innerHTML = '<p class="no-projects">No projects yet. Generate or process a video to create your first project!</p>';
      return;
    }
    
    projectsList.innerHTML = '';
    
    data.projects.forEach(project => {
      const card = createProjectCard(project);
      projectsList.appendChild(card);
    });
    
  } catch (error) {
    console.error('Error loading projects:', error);
    projectsList.innerHTML = '<p class="loading-text">Error loading projects</p>';
  }
}

// Create a project card element
function createProjectCard(project) {
  const card = document.createElement('div');
  card.className = 'project-card';
  card.dataset.projectId = project.id;
  
  // Format time ago
  const timeAgo = formatTimeAgo(project.updatedAt || project.createdAt);
  
  // Status text and class
  const statusMap = {
    'completed': { text: '✓ Completed', class: 'completed' },
    'frames_ready': { text: '⏸ Ready for Review', class: 'frames_ready' },
    'processing': { text: '⏳ Processing', class: 'processing' },
    'extracting_frames': { text: '⏳ Extracting...', class: 'processing' },
    'removing_backgrounds': { text: '⏳ Removing BG...', class: 'processing' },
    'generating_sprite': { text: '⏳ Generating...', class: 'processing' },
    'cancelled': { text: '⏹️ Cancelled', class: 'cancelled' },
    'error': { text: '❌ Error', class: 'error' }
  };
  const status = statusMap[project.status] || { text: project.status, class: '' };
  
  card.innerHTML = `
    <div class="project-thumbnail">
      ${project.thumbnail 
        ? `<img src="${project.thumbnail}" alt="Project thumbnail">`
        : '<div class="no-thumb">🎬</div>'
      }
    </div>
    <div class="project-info">
      <div class="project-name" title="${project.name || 'Untitled'}">${project.name || 'Untitled'}</div>
      <div class="project-meta">
        <span>${project.frameCount || 0} frames</span>
        <span>${timeAgo}</span>
      </div>
      <div class="project-status ${status.class}">
        ${project.status === 'processing' ? '<span class="spinner"></span>' : ''}
        ${status.text}
      </div>
    </div>
    <div class="project-actions">
      <button class="btn-primary load-project-btn" data-project-id="${project.id}">Load</button>
      <button class="btn-secondary delete-project-btn" data-project-id="${project.id}">🗑️</button>
    </div>
  `;
  
  // Add event listeners
  card.querySelector('.load-project-btn').addEventListener('click', () => loadProject(project.id));
  card.querySelector('.delete-project-btn').addEventListener('click', () => showDeleteModal(project));
  
  return card;
}

// Format time ago string
function formatTimeAgo(dateString) {
  if (!dateString) return '';
  
  const date = new Date(dateString);
  const now = new Date();
  const seconds = Math.floor((now - date) / 1000);
  
  if (seconds < 60) return 'Just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} hr ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)} days ago`;
  
  return date.toLocaleDateString();
}

// Show delete confirmation modal
function showDeleteModal(project) {
  projectToDelete = project.id;
  deleteProjectName.textContent = `"${project.name || 'Untitled'}"`;
  deleteModal.classList.remove('hidden');
}

// Delete a project
async function deleteProject(projectId) {
  try {
    confirmDeleteBtn.disabled = true;
    confirmDeleteBtn.textContent = 'Deleting...';
    
    const response = await fetch(`/api/projects/${projectId}`, {
      method: 'DELETE'
    });
    
    if (!response.ok) {
      throw new Error('Failed to delete project');
    }
    
    // Clear current operation if it's the deleted project
    if (currentOperationId === projectId) {
      clearOperationState();
      currentOperationId = null;
    }
    
    // Refresh projects list
    await loadProjects();
    
    addStatusMessage(`🗑️ Project deleted`);
    
  } catch (error) {
    console.error('Error deleting project:', error);
    addStatusMessage(`❌ Error: ${error.message}`);
  } finally {
    deleteModal.classList.add('hidden');
    confirmDeleteBtn.disabled = false;
    confirmDeleteBtn.textContent = 'Delete';
    projectToDelete = null;
  }
}

// Load a project into the editor
async function loadProject(projectId) {
  try {
    addStatusMessage(`📂 Loading project...`);
    
    const response = await fetch(`/api/projects/${projectId}/load`, {
      method: 'POST'
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Failed to load project');
    }
    
    // Set as current operation
    currentOperationId = projectId;
    saveOperationState();
    
    const project = data.project;
    
    // Show progress section
    progressSection.classList.remove('hidden');
    
    // Handle based on status
    if (project.status === 'completed') {
      addStatusMessage(`✓ Loaded: ${project.name}`);
      currentMetadata = project.metadata;
      await displayAnimation(project.spritesheetPath, project.metadataPath);
      canvasSection.classList.remove('hidden');
      loadFrameEditor(project.frameCount || 0);
      enableGenerateButton();
    } else if (project.status === 'frames_ready') {
      addStatusMessage(`✓ Loaded: ${project.name} (ready for review)`);
      if (project.detectedBgColor) {
        bgColorInput.value = project.detectedBgColor;
        bgColorHex.value = project.detectedBgColor;
        updatePresetHighlight(project.detectedBgColor);
      }
      showFrameReview(project.frameCount, project.detectedBgColor);
      enableGenerateButton();
    } else if (project.status === 'processing') {
      addStatusMessage(`✓ Loaded: ${project.name} (still processing)`);
      updateProgress(project.progress || 50, 'Processing...');
      pollStatus();
    } else if (project.status === 'error') {
      addStatusMessage(`⚠️ Project has error: ${project.error || 'Unknown'}`);
      enableGenerateButton();
    }
    
  } catch (error) {
    console.error('Error loading project:', error);
    addStatusMessage(`❌ Error: ${error.message}`);
  }
}

// Initialize on page load
init();
