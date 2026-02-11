// Sprite Animator Frontend - Wizard UI with Routing

// ========== State Management ==========
const state = {
  currentPage: 'home',
  currentMode: 'process', // 'process' or 'generate'
  processStep: 1,
  generateStep: 1,
  
  // File state
  selectedVideo: null,
  selectedImage: null,
  lastFrameFile: null,
  referenceFiles: [null, null, null],
  
  // Operation state
  currentOperationId: null,
  currentMetadata: null,
  
  // User ID for project access control
  userId: null,
  
  // UI state
  pixiApp: null,
  animatedSprite: null,
  selectedFrames: new Set(),
  disabledFrames: new Set(),
  totalFrames: 0,
  
  // Projects
  projects: [],
  projectToDelete: null,
  
  // API key availability
  apiKeyAvailable: true, // Assumed true until checked
};

// Local storage keys
const STORAGE_KEY = 'animatorState';
const USER_ID_KEY = 'animatorUserId';
const STATE_EXPIRY_MS = 3600000; // 1 hour

// ========== User ID Management ==========
function getUserId() {
  // Prefer fingerprint-based guest_id from AuthManager
  if (window.authManager && authManager.getGuestId()) {
    return 'guest_' + authManager.getGuestId();
  }
  let userId = localStorage.getItem(USER_ID_KEY);

  if (!userId) {
    // Generate a unique user ID
    userId = 'user_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    localStorage.setItem(USER_ID_KEY, userId);
  }

  return userId;
}

/**
 * Get guest_id for API requests (to send with fetch calls).
 */
function getGuestId() {
  return (window.authManager && authManager.getGuestId()) || null;
}

// Initialize user ID
state.userId = getUserId();

// ========== Router ==========
const Router = {
  routes: {
    '': 'home',
    '/': 'home',
    '/process': 'process',
    '/generate': 'generate',
    '/projects': 'projects',
  },
  
  init() {
    window.addEventListener('hashchange', () => this.handleRoute());
    this.handleRoute();
  },
  
  handleRoute() {
    const hash = window.location.hash.slice(1) || '/';
    const page = this.routes[hash] || 'home';
    this.navigateTo(page);
  },
  
  navigateTo(page) {
    // Redirect from generate page if API key is not available
    if (page === 'generate' && !state.apiKeyAvailable) {
      console.warn('Cannot access Generate page: API key not configured');
      window.location.hash = '#/';
      return;
    }
    
    state.currentPage = page;
    
    // Hide all pages
    document.querySelectorAll('.page').forEach(p => p.classList.add('hidden'));
    
    // Show target page
    const targetPage = document.getElementById(`page-${page}`);
    if (targetPage) {
      targetPage.classList.remove('hidden');
    }
    
    // Update nav links
    document.querySelectorAll('.nav-link').forEach(link => {
      const linkPage = link.dataset.page;
      link.classList.toggle('active', linkPage === page);
    });
    
    // Page-specific initialization
    if (page === 'projects') {
      loadProjects();
    } else if (page === 'generate') {
      checkApiKeyConfiguration();
    } else if (page === 'home') {
      loadHomeRecentProjects();
    }
    
    // Update start new button visibility
    updateStartNewButtonVisibility();
  },
  
  go(path) {
    window.location.hash = path;
  }
};

// ========== Wizard Stepper ==========
const Stepper = {
  init(page) {
    const pageEl = document.getElementById(`page-${page}`);
    if (!pageEl) return;
    
    const stepper = pageEl.querySelector('.wizard-stepper');
    if (!stepper) return;
    
    const currentStep = page === 'process' ? state.processStep : state.generateStep;
    this.updateUI(page, currentStep);
  },
  
  updateUI(page, step) {
    const pageEl = document.getElementById(`page-${page}`);
    if (!pageEl) return;
    
    const steps = pageEl.querySelectorAll('.wizard-stepper .step');
    const lines = pageEl.querySelectorAll('.wizard-stepper .step-line');
    const contents = pageEl.querySelectorAll('.wizard-step-content');
    
    steps.forEach((stepEl, index) => {
      const stepNum = index + 1;
      stepEl.classList.remove('active', 'completed');
      
      if (stepNum < step) {
        stepEl.classList.add('completed');
      } else if (stepNum === step) {
        stepEl.classList.add('active');
      }
    });
    
    lines.forEach((line, index) => {
      line.classList.toggle('completed', index < step - 1);
    });
    
    contents.forEach((content, index) => {
      content.classList.toggle('hidden', index !== step - 1);
    });
  },
  
  goTo(page, step) {
    if (page === 'process') {
      state.processStep = step;
    } else {
      state.generateStep = step;
    }
    this.updateUI(page, step);
    
    // Handle step-specific initialization when navigating
    this.initializeStep(page, step);
    
    updateStartNewButtonVisibility();
  },
  
  async initializeStep(page, step) {
    // When navigating to step 1 in process mode with an active project, enable next button
    if (page === 'process' && step === 1 && state.currentOperationId) {
      const processStep1Next = document.getElementById('process-step1-next');
      if (processStep1Next) {
        processStep1Next.disabled = false;
        console.log('Enabled step 1 next button for existing project');
      }
    }
    
    // When navigating to step 2 in process mode, reload frame review if we have frames
    if (page === 'process' && step === 2 && state.currentOperationId) {
      try {
        const response = await fetch(`api/status/${state.currentOperationId}`);
        if (response.ok) {
          const data = await response.json();
          
          // If frames are ready or project is completed, show frame review
          if (data.status === 'frames_ready' || data.status === 'completed') {
            // Get frame count - check metadata or API response
            const frameCount = data.frameCount || state.currentMetadata?.frames?.length || 0;
            const detectedBgColor = data.detectedBgColor || '#00FF00';
            
            if (frameCount > 0) {
              showFrameReview(frameCount, detectedBgColor);
            }
          }
        }
      } catch (error) {
        console.error('Error initializing step:', error);
      }
    }
  },
  
  next(page) {
    const currentStep = page === 'process' ? state.processStep : state.generateStep;
    const totalSteps = page === 'process' ? 4 : 4;
    if (currentStep < totalSteps) {
      this.goTo(page, currentStep + 1);
    }
  },
  
  back(page) {
    const currentStep = page === 'process' ? state.processStep : state.generateStep;
    if (currentStep > 1) {
      this.goTo(page, currentStep - 1);
    }
  }
};

// ========== DOM Element References ==========
const getElements = () => ({
  // Process page elements
  videoDropZone: document.getElementById('video-drop-zone'),
  videoInput: document.getElementById('video-input'),
  videoPreviewContainer: document.getElementById('video-preview-container'),
  videoPreview: document.getElementById('video-preview'),
  videoInfo: document.getElementById('video-info'),
  removeVideoBtn: document.getElementById('remove-video'),
  
  // Process step navigation
  processStep1Next: document.getElementById('process-step1-next'),
  processStep2Back: document.getElementById('process-step2-back'),
  frameReviewBack: document.getElementById('frame-review-back'),
  processStep3Back: document.getElementById('process-step3-back'),
  processStep4Back: document.getElementById('process-step4-back'),
  generateSpritesheetBtn: document.getElementById('generate-spritesheet-btn'),
  processNewVideo: document.getElementById('process-new-video'),
  
  // Process background removal (in frame review)
  colorPresets: document.querySelectorAll('#page-process .color-preset'),
  cropToSquare: document.getElementById('crop-to-square'),
  outputNameInput: document.getElementById('output-name'),
  
  // Process progress
  progressSection: document.getElementById('progress-section'),
  progressFill: document.getElementById('progress-fill'),
  progressText: document.getElementById('progress-text'),
  statusMessages: document.getElementById('status-messages'),
  cancelBtn: document.getElementById('cancel-btn'),
  
  // Frame review
  frameReviewSection: document.getElementById('frame-review-section'),
  detectedColorDisplay: document.getElementById('detected-color-display'),
  detectedColorHex: document.getElementById('detected-color-hex'),
  framePreviewGrid: document.getElementById('frame-preview-grid'),
  totalFrameCount: document.getElementById('total-frame-count'),
  reviewBgColor: document.getElementById('review-bg-color'),
  reviewBgHex: document.getElementById('review-bg-hex'),
  reviewTolerance: document.getElementById('review-tolerance'),
  reviewToleranceValue: document.getElementById('review-tolerance-value'),
  // reviewOutputName removed - output name is now in Step 4
  continueProcessingBtn: document.getElementById('continue-processing-btn'),
  
  // Canvas section
  canvasSection: document.getElementById('canvas-section'),
  canvasContainer: document.getElementById('canvas-container'),
  playPauseBtn: document.getElementById('play-pause-btn'),
  speedSlider: document.getElementById('speed-slider'),
  speedValue: document.getElementById('speed-value'),
  downloadVideoBtn: document.getElementById('download-video'),
  downloadJsonBtn: document.getElementById('download-json'),
  
  // GIF options
  toggleGifOptionsBtn: document.getElementById('toggle-gif-options'),
  gifOptionsPanel: document.getElementById('gif-options'),
  gifMaxDimension: document.getElementById('gif-max-dimension'),
  gifFps: document.getElementById('gif-fps'),
  gifColors: document.getElementById('gif-colors'),
  gifLossy: document.getElementById('gif-lossy'),
  exportGifBtn: document.getElementById('export-gif-btn'),
  gifSizeEstimate: document.getElementById('gif-size-estimate'),
  
  // Frame editor
  frameEditorSection: document.getElementById('frame-editor-section'),
  frameGrid: document.getElementById('frame-grid'),
  frameStartInput: document.getElementById('frame-start'),
  frameEndInput: document.getElementById('frame-end'),
  selectRangeBtn: document.getElementById('select-range-btn'),
  selectAllBtn: document.getElementById('select-all-btn'),
  reprocessSelectedBtn: document.getElementById('reprocess-selected-btn'),
  deselectAllBtn: document.getElementById('deselect-all-btn'),
  restoreSelectedBtn: document.getElementById('restore-selected-btn'),
  selectHalfBtn: document.getElementById('select-half-btn'),
  disableSelectedBtn: document.getElementById('disable-selected-btn'),
  enableSelectedBtn: document.getElementById('enable-selected-btn'),
  autoCropBtn: document.getElementById('auto-crop-btn'),
  undoCropBtn: document.getElementById('undo-crop-btn'),
  cropIndicator: document.getElementById('crop-indicator'),
  cropStatusText: document.getElementById('crop-status-text'),
  
  // Reprocess settings (Step 3)
  reprocessBgColor: document.getElementById('reprocess-bg-color'),
  reprocessBgHex: document.getElementById('reprocess-bg-hex'),
  reprocessTolerance: document.getElementById('reprocess-tolerance'),
  reprocessToleranceValue: document.getElementById('reprocess-tolerance-value'),
  reprocessPresets: document.querySelectorAll('.color-preset.reprocess-preset'),
  
  // Background removal progress (Step 3)
  bgRemovalProgress: document.getElementById('bg-removal-progress'),
  bgProgressFill: document.getElementById('bg-progress-fill'),
  bgProgressText: document.getElementById('bg-progress-text'),
  bgStatusMessages: document.getElementById('bg-status-messages'),
  
  // Generate page elements
  dropZone: document.getElementById('drop-zone'),
  fileInput: document.getElementById('file-input'),
  previewContainer: document.getElementById('preview-container'),
  previewImage: document.getElementById('preview-image'),
  removeImageBtn: document.getElementById('remove-image'),
  
  // Generate step navigation
  generateStep1Next: document.getElementById('generate-step1-next'),
  generateStep2Back: document.getElementById('generate-step2-back'),
  generateStep2Next: document.getElementById('generate-step2-next'),
  generateStep3Back: document.getElementById('generate-step3-back'),
  generateStep3Next: document.getElementById('generate-step3-next'),
  generateNewAnimation: document.getElementById('generate-new-animation'),
  
  // Generate animation settings
  promptInput: document.getElementById('prompt-input'),
  loopingCheckbox: document.getElementById('looping-checkbox'),
  lastFrameSection: document.getElementById('last-frame-section'),
  lastFrameDrop: document.getElementById('last-frame-drop'),
  lastFrameInput: document.getElementById('last-frame-input'),
  lastFramePreview: document.getElementById('last-frame-preview'),
  lastFrameImg: document.getElementById('last-frame-img'),
  
  // Generate background removal (separate from process)
  genBgMethodRadios: document.querySelectorAll('input[name="gen-bg-method"]'),
  genColorKeyOptions: document.getElementById('gen-color-key-options'),
  genBgColorInput: document.getElementById('gen-bg-color-input'),
  genBgColorHex: document.getElementById('gen-bg-color-hex'),
  genColorPresets: document.querySelectorAll('#page-generate .color-preset.gen-preset'),
  genBgToleranceSlider: document.getElementById('gen-bg-tolerance'),
  genToleranceValue: document.getElementById('gen-tolerance-value'),
  genCropToSquare: document.getElementById('gen-crop-to-square'),
  genOutputNameInput: document.getElementById('gen-output-name'),
  
  // API key warning
  apiKeyWarning: document.getElementById('api-key-warning'),
  apiKeyMessage: document.getElementById('api-key-message'),
  
  // Projects page
  projectsStatusFilter: document.getElementById('projects-status-filter'),
  projectsSort: document.getElementById('projects-sort'),
  refreshProjectsBtn: document.getElementById('refresh-projects-btn'),
  projectsGrid: document.getElementById('projects-grid'),
  
  // Recent projects dropdown
  recentProjectsToggle: document.getElementById('recent-projects-toggle'),
  recentProjectsMenu: document.getElementById('recent-projects-menu'),
  recentProjectsList: document.getElementById('recent-projects-list'),
  
  // Home page
  homeRecentList: document.getElementById('home-recent-list'),
  
  // Delete modal
  deleteModal: document.getElementById('delete-modal'),
  deleteProjectName: document.getElementById('delete-project-name'),
  cancelDeleteBtn: document.getElementById('cancel-delete-btn'),
  confirmDeleteBtn: document.getElementById('confirm-delete-btn'),
});

let elements = {};

// ========== Initialization ==========
function init() {
  elements = getElements();
  
  Router.init();
  setupNavigation();
  setupProcessPage();
  setupGeneratePage();
  setupProjectsPage();
  setupRecentProjectsDropdown();
  setupDeleteModal();
  setupStartNewButton();
  
  // Check API key availability and hide Generate page if not configured
  checkApiKeyAvailability();
  
  // Restore any saved state
  restoreSavedState();
  
  // Load recent projects for dropdown
  loadRecentProjectsDropdown();
}

// ========== API Key Check ==========
async function checkApiKeyAvailability() {
  try {
    const response = await fetch('api/check-api-key');
    const data = await response.json();
    
    if (!data.valid) {
      console.warn('⚠️ KIE API key not configured:', data.message);
      state.apiKeyAvailable = false;
      hideGeneratePage();
    } else {
      console.log('✓ KIE API key is configured');
      state.apiKeyAvailable = true;
    }
  } catch (error) {
    console.error('Error checking API key:', error);
    // On error, hide generate page to be safe
    state.apiKeyAvailable = false;
    hideGeneratePage();
  }
}

function hideGeneratePage() {
  // Hide navigation link to Generate page
  const generateNavLink = document.querySelector('a.nav-link[href="#/generate"]');
  if (generateNavLink) {
    generateNavLink.style.display = 'none';
    console.log('Hidden: Generate page nav link');
  }

  // Hide home page card for Generate with AI
  const generateHomeCard = document.querySelector('a.home-card[href="#/generate"]');
  if (generateHomeCard) {
    generateHomeCard.style.display = 'none';
    console.log('Hidden: Generate with AI home card');
  }

  // Center the remaining home option card
  const homeOptions = document.querySelector('.home-options');
  if (homeOptions) {
    homeOptions.classList.add('single-option');
    console.log('Centered: Process Video card on home page');
  }

  // If user somehow navigates to /generate, redirect to home
  if (window.location.hash === '#/generate') {
    window.location.hash = '#/';
  }
}

// ========== Navigation Setup ==========
function setupNavigation() {
  // Nav link clicks
  document.querySelectorAll('.nav-link').forEach(link => {
    link.addEventListener('click', (e) => {
      // Let the hash change handle navigation
    });
  });
}

// ========== Process Page Setup ==========
function setupProcessPage() {
  // Video upload
  if (elements.videoDropZone) {
    elements.videoDropZone.addEventListener('click', () => elements.videoInput?.click());
    
    elements.videoDropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      elements.videoDropZone.classList.add('drag-over');
    });
    
    elements.videoDropZone.addEventListener('dragleave', () => {
      elements.videoDropZone.classList.remove('drag-over');
    });
    
    elements.videoDropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      elements.videoDropZone.classList.remove('drag-over');
      if (e.dataTransfer.files.length > 0) {
        handleVideoSelect(e.dataTransfer.files[0]);
      }
    });
  }
  
  if (elements.videoInput) {
    elements.videoInput.addEventListener('change', (e) => {
      if (e.target.files.length > 0) {
        handleVideoSelect(e.target.files[0]);
      }
    });
  }
  
  if (elements.removeVideoBtn) {
    elements.removeVideoBtn.addEventListener('click', resetVideoUpload);
  }
  
  // Step navigation
  if (elements.processStep1Next) {
    elements.processStep1Next.addEventListener('click', async () => {
      // If we have an active project with frames, just navigate to step 2
      if (state.currentOperationId) {
        try {
          const response = await fetch(`api/status/${state.currentOperationId}`);
          if (response.ok) {
            const data = await response.json();
            
            // If project has frames (ready, removing backgrounds, or completed), just navigate
            if (data.status === 'frames_ready' || data.status === 'removing_backgrounds' || data.status === 'completed') {
              Stepper.next('process');
              return;
            }
          }
        } catch (error) {
          console.error('Error checking project status:', error);
        }
      }
      
      // Otherwise, go to step 2 and start frame extraction with new video
      Stepper.next('process');
      startVideoProcessing();
    });
  }
  
  // Step 2 back buttons (during progress and frame review)
  if (elements.processStep2Back) {
    elements.processStep2Back.addEventListener('click', () => {
      Stepper.back('process');
    });
  }
  
  if (elements.frameReviewBack) {
    elements.frameReviewBack.addEventListener('click', () => {
      Stepper.back('process');
    });
  }
  
  // Step 3 back button
  if (elements.processStep3Back) {
    elements.processStep3Back.addEventListener('click', () => {
      Stepper.back('process');
    });
  }
  
  // Step 4 back button  
  if (elements.processStep4Back) {
    elements.processStep4Back.addEventListener('click', () => {
      Stepper.back('process');
    });
  }
  
  // Generate spritesheet button (Step 3 -> Step 4)
  if (elements.generateSpritesheetBtn) {
    elements.generateSpritesheetBtn.addEventListener('click', () => {
      regenerateSpritesheet();
    });
  }
  
  if (elements.processNewVideo) {
    elements.processNewVideo.addEventListener('click', () => {
      resetProcessPage();
      Stepper.goTo('process', 1);
    });
  }
  
  // Background removal options (color presets in frame review)
  setupBackgroundRemovalOptions('process');
  
  // Progress/cancel
  if (elements.cancelBtn) {
    elements.cancelBtn.addEventListener('click', cancelOperation);
  }
  
  // Frame review
  setupFrameReview();
  
  // Canvas controls
  setupCanvasControls();
  
  // GIF options
  setupGifOptions();
  
  // Spritesheet options
  setupSpritesheetOptions();
  
  // Frame editor
  setupFrameEditor();
  
  // Crop controls
  setupCropControls();
}

// ========== Generate Page Setup ==========
function setupGeneratePage() {
  // Image upload
  if (elements.dropZone) {
    elements.dropZone.addEventListener('click', () => elements.fileInput?.click());
    
    elements.dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      elements.dropZone.classList.add('drag-over');
    });
    
    elements.dropZone.addEventListener('dragleave', () => {
      elements.dropZone.classList.remove('drag-over');
    });
    
    elements.dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      elements.dropZone.classList.remove('drag-over');
      if (e.dataTransfer.files.length > 0) {
        handleImageSelect(e.dataTransfer.files[0]);
      }
    });
  }
  
  if (elements.fileInput) {
    elements.fileInput.addEventListener('change', (e) => {
      if (e.target.files.length > 0) {
        handleImageSelect(e.target.files[0]);
      }
    });
  }
  
  if (elements.removeImageBtn) {
    elements.removeImageBtn.addEventListener('click', resetImageUpload);
  }
  
  // Step navigation
  if (elements.generateStep1Next) {
    elements.generateStep1Next.addEventListener('click', () => {
      Stepper.next('generate');
    });
  }
  
  if (elements.generateStep2Back) {
    elements.generateStep2Back.addEventListener('click', () => {
      Stepper.back('generate');
    });
  }
  
  if (elements.generateStep2Next) {
    elements.generateStep2Next.addEventListener('click', () => {
      Stepper.next('generate');
    });
  }
  
  if (elements.generateStep3Back) {
    elements.generateStep3Back.addEventListener('click', () => {
      Stepper.back('generate');
    });
  }
  
  if (elements.generateStep3Next) {
    elements.generateStep3Next.addEventListener('click', () => {
      startGeneration();
    });
  }
  
  if (elements.generateNewAnimation) {
    elements.generateNewAnimation.addEventListener('click', () => {
      resetGeneratePage();
      Stepper.goTo('generate', 1);
    });
  }
  
  // Looping checkbox
  if (elements.loopingCheckbox) {
    elements.loopingCheckbox.addEventListener('change', () => {
      if (elements.lastFrameSection) {
        elements.lastFrameSection.classList.toggle('hidden', elements.loopingCheckbox.checked);
      }
    });
  }
  
  // Last frame upload
  setupLastFrameUpload();
  
  // Reference images
  setupReferenceImages();
  
  // Background removal options for generate mode
  setupBackgroundRemovalOptions('generate');
  
  // Set default prompt
  if (elements.promptInput) {
    elements.promptInput.value = 'The character waves hello with a friendly greeting motion';
  }
}

// ========== Video Handling ==========
function handleVideoSelect(file) {
  const validTypes = ['video/mp4', 'video/webm', 'video/quicktime'];
  if (!validTypes.includes(file.type) && !file.name.match(/\.(mp4|webm|mov)$/i)) {
    alert('Please select a valid video file (MP4, WebM, or MOV)');
    return;
  }
  
  state.selectedVideo = file;
  
  const videoUrl = URL.createObjectURL(file);
  elements.videoPreview.src = videoUrl;
  
  elements.videoPreview.onloadedmetadata = () => {
    const duration = elements.videoPreview.duration.toFixed(1);
    const width = elements.videoPreview.videoWidth;
    const height = elements.videoPreview.videoHeight;
    elements.videoInfo.textContent = `${file.name} • ${width}×${height} • ${duration}s`;
  };
  
  elements.videoDropZone.classList.add('hidden');
  elements.videoPreviewContainer.classList.remove('hidden');
  
  if (elements.processStep1Next) {
    elements.processStep1Next.disabled = false;
  }
}

function resetVideoUpload() {
  if (state.selectedVideo) {
    URL.revokeObjectURL(elements.videoPreview?.src);
  }
  state.selectedVideo = null;
  
  if (elements.videoInput) elements.videoInput.value = '';
  if (elements.videoPreview) elements.videoPreview.src = '';
  if (elements.videoInfo) elements.videoInfo.textContent = '';
  if (elements.videoDropZone) elements.videoDropZone.classList.remove('hidden');
  if (elements.videoPreviewContainer) elements.videoPreviewContainer.classList.add('hidden');
  if (elements.processStep1Next) elements.processStep1Next.disabled = true;
}

function resetProcessPage() {
  resetVideoUpload();
  state.currentOperationId = null;
  state.currentMetadata = null;
  state.selectedFrames.clear();
  
  // Reset all sections to initial state
  // Step 2 sections
  if (elements.progressSection) elements.progressSection.classList.remove('hidden');
  if (elements.frameReviewSection) elements.frameReviewSection.classList.add('hidden');
  
  // Step 3 sections
  if (elements.bgRemovalProgress) elements.bgRemovalProgress.classList.remove('hidden');
  if (elements.frameEditorSection) elements.frameEditorSection.classList.add('hidden');
  
  // Step 4 sections
  if (elements.canvasSection) elements.canvasSection.classList.remove('hidden');
  
  // Clear step 2 progress
  if (elements.progressFill) elements.progressFill.style.width = '0%';
  if (elements.progressText) elements.progressText.textContent = 'Initializing...';
  if (elements.statusMessages) elements.statusMessages.innerHTML = '';
  
  // Clear step 3 progress
  if (elements.bgProgressFill) elements.bgProgressFill.style.width = '0%';
  if (elements.bgProgressText) elements.bgProgressText.textContent = 'Processing frames...';
  if (elements.bgStatusMessages) elements.bgStatusMessages.innerHTML = '';
  
  // Reset buttons
  if (elements.continueProcessingBtn) {
    elements.continueProcessingBtn.disabled = false;
    elements.continueProcessingBtn.textContent = 'Remove Backgrounds →';
  }
  if (elements.generateSpritesheetBtn) {
    elements.generateSpritesheetBtn.disabled = false;
    elements.generateSpritesheetBtn.textContent = 'Generate Sprite Sheet →';
  }
  
  clearOperationState();
}

// ========== Image Handling ==========
function handleImageSelect(file) {
  if (!file.type.match('image.*')) {
    alert('Please select an image file');
    return;
  }
  
  state.selectedImage = file;
  
  const reader = new FileReader();
  reader.onload = (e) => {
    if (elements.previewImage) {
      elements.previewImage.src = e.target.result;
    }
    if (elements.dropZone) elements.dropZone.classList.add('hidden');
    if (elements.previewContainer) elements.previewContainer.classList.remove('hidden');
    if (elements.generateStep1Next) elements.generateStep1Next.disabled = false;
  };
  reader.readAsDataURL(file);
}

function resetImageUpload() {
  state.selectedImage = null;
  
  if (elements.fileInput) elements.fileInput.value = '';
  if (elements.previewImage) elements.previewImage.src = '';
  if (elements.dropZone) elements.dropZone.classList.remove('hidden');
  if (elements.previewContainer) elements.previewContainer.classList.add('hidden');
  if (elements.generateStep1Next) elements.generateStep1Next.disabled = true;
}

function resetGeneratePage() {
  resetImageUpload();
  state.currentOperationId = null;
  state.currentMetadata = null;
  state.lastFrameFile = null;
  state.referenceFiles = [null, null, null];
  
  clearOperationState();
}

// ========== Last Frame Upload ==========
function setupLastFrameUpload() {
  if (elements.lastFrameDrop) {
    elements.lastFrameDrop.addEventListener('click', () => elements.lastFrameInput?.click());
    
    elements.lastFrameDrop.addEventListener('dragover', (e) => {
      e.preventDefault();
      elements.lastFrameDrop.style.borderColor = '#6366f1';
    });
    
    elements.lastFrameDrop.addEventListener('dragleave', () => {
      elements.lastFrameDrop.style.borderColor = '#334155';
    });
    
    elements.lastFrameDrop.addEventListener('drop', (e) => {
      e.preventDefault();
      elements.lastFrameDrop.style.borderColor = '#334155';
      if (e.dataTransfer.files.length > 0) {
        handleLastFrameSelect(e.dataTransfer.files[0]);
      }
    });
  }
  
  if (elements.lastFrameInput) {
    elements.lastFrameInput.addEventListener('change', (e) => {
      if (e.target.files.length > 0) {
        handleLastFrameSelect(e.target.files[0]);
      }
    });
  }
  
  // Remove button
  const removeLastFrameBtn = document.querySelector('.remove-btn[data-target="last-frame"]');
  if (removeLastFrameBtn) {
    removeLastFrameBtn.addEventListener('click', removeLastFrame);
  }
}

function handleLastFrameSelect(file) {
  if (!file.type.match('image.*')) {
    alert('Please select an image file');
    return;
  }
  
  state.lastFrameFile = file;
  
  const reader = new FileReader();
  reader.onload = (e) => {
    if (elements.lastFrameImg) elements.lastFrameImg.src = e.target.result;
    if (elements.lastFrameDrop) elements.lastFrameDrop.classList.add('hidden');
    if (elements.lastFramePreview) elements.lastFramePreview.classList.remove('hidden');
  };
  reader.readAsDataURL(file);
}

function removeLastFrame() {
  state.lastFrameFile = null;
  if (elements.lastFrameInput) elements.lastFrameInput.value = '';
  if (elements.lastFrameImg) elements.lastFrameImg.src = '';
  if (elements.lastFrameDrop) elements.lastFrameDrop.classList.remove('hidden');
  if (elements.lastFramePreview) elements.lastFramePreview.classList.add('hidden');
}

// ========== Reference Images ==========
function setupReferenceImages() {
  for (let i = 0; i < 3; i++) {
    const dropZone = document.getElementById(`ref-drop-${i}`);
    const input = document.querySelector(`.ref-input[data-index="${i}"]`);
    const slot = document.querySelector(`.reference-slot[data-index="${i}"]`);
    
    if (!dropZone || !input) continue;
    
    dropZone.addEventListener('click', () => input.click());
    
    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.style.borderColor = '#6366f1';
    });
    
    dropZone.addEventListener('dragleave', () => {
      dropZone.style.borderColor = '#334155';
    });
    
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.style.borderColor = '#334155';
      if (e.dataTransfer.files.length > 0) {
        handleReferenceSelect(i, e.dataTransfer.files[0]);
      }
    });
    
    input.addEventListener('change', (e) => {
      if (e.target.files.length > 0) {
        handleReferenceSelect(i, e.target.files[0]);
      }
    });
    
    // Remove button
    const removeBtn = document.querySelector(`.remove-btn[data-target="ref-${i}"]`);
    if (removeBtn) {
      removeBtn.addEventListener('click', () => removeReference(i));
    }
  }
}

function handleReferenceSelect(index, file) {
  if (!file.type.match('image.*')) {
    alert('Please select an image file');
    return;
  }
  
  state.referenceFiles[index] = file;
  
  const slot = document.querySelector(`.reference-slot[data-index="${index}"]`);
  const dropZone = slot?.querySelector('.drop-zone-small');
  const preview = slot?.querySelector('.ref-preview');
  const img = preview?.querySelector('.ref-img');
  
  const reader = new FileReader();
  reader.onload = (e) => {
    if (img) img.src = e.target.result;
    if (dropZone) dropZone.classList.add('hidden');
    if (preview) preview.classList.remove('hidden');
  };
  reader.readAsDataURL(file);
}

function removeReference(index) {
  state.referenceFiles[index] = null;
  
  const slot = document.querySelector(`.reference-slot[data-index="${index}"]`);
  const dropZone = slot?.querySelector('.drop-zone-small');
  const preview = slot?.querySelector('.ref-preview');
  const input = slot?.querySelector('.ref-input');
  const img = preview?.querySelector('.ref-img');
  const nameInput = preview?.querySelector('.ref-name');
  
  if (input) input.value = '';
  if (img) img.src = '';
  if (nameInput) nameInput.value = '';
  if (dropZone) dropZone.classList.remove('hidden');
  if (preview) preview.classList.add('hidden');
}

// ========== Background Removal Options ==========
function setupBackgroundRemovalOptions(mode) {
  const prefix = mode === 'generate' ? 'gen-' : '';
  const pageId = mode === 'generate' ? 'page-generate' : 'page-process';
  const pageEl = document.getElementById(pageId);
  if (!pageEl) return;
  
  const methodRadios = pageEl.querySelectorAll(`input[name="${prefix}bg-method"]`);
  const colorOptions = document.getElementById(`${prefix}color-key-options`);
  const colorInput = document.getElementById(`${prefix}bg-color-input`);
  const colorHex = document.getElementById(`${prefix}bg-color-hex`);
  const toleranceSlider = document.getElementById(`${prefix}bg-tolerance`);
  const toleranceValue = document.getElementById(`${prefix}tolerance-value`);
  const presets = pageEl.querySelectorAll(`.color-preset${mode === 'generate' ? '.gen-preset' : ':not(.gen-preset)'}`);
  
  // Method toggle (hidden - defaults to color key)
  methodRadios.forEach(radio => {
    radio.addEventListener('change', () => {
      // Color key options always visible since method toggle is hidden
    });
  });
  
  // Color picker sync
  if (colorInput && colorHex) {
    colorInput.addEventListener('input', () => {
      colorHex.value = colorInput.value.toUpperCase();
      updatePresetHighlight(colorInput.value, presets);
    });
    
    colorHex.addEventListener('input', () => {
      let hex = colorHex.value;
      if (!hex.startsWith('#')) hex = '#' + hex;
      if (/^#[0-9A-Fa-f]{6}$/.test(hex)) {
        colorInput.value = hex;
        updatePresetHighlight(hex, presets);
      }
    });
    
    colorHex.addEventListener('blur', () => {
      let hex = colorHex.value.toUpperCase();
      if (!hex.startsWith('#')) hex = '#' + hex;
      if (!/^#[0-9A-Fa-f]{6}$/.test(hex)) {
        hex = colorInput.value;
      }
      colorHex.value = hex;
    });
  }
  
  // Presets
  presets.forEach(preset => {
    preset.addEventListener('click', () => {
      const color = preset.dataset.color;
      if (colorInput) colorInput.value = color;
      if (colorHex) colorHex.value = color;
      updatePresetHighlight(color, presets);
    });
  });
  
  // Tolerance slider
  if (toleranceSlider && toleranceValue) {
    toleranceSlider.addEventListener('input', () => {
      toleranceValue.textContent = toleranceSlider.value;
    });
  }
}

function updatePresetHighlight(color, presets) {
  presets.forEach(preset => {
    preset.classList.toggle('active', preset.dataset.color?.toUpperCase() === color.toUpperCase());
  });
}

// ========== Video Processing ==========
async function startVideoProcessing() {
  if (!state.selectedVideo) return;

  // Check auth + credits BEFORE processing
  if (!await window.authManager.checkCreditsForAction('video_sprite', 'process_video')) {
    return; // Modal shown automatically
  }

  try {
    // We're already on step 2 - show progress section
    if (elements.progressSection) elements.progressSection.classList.remove('hidden');
    if (elements.frameReviewSection) elements.frameReviewSection.classList.add('hidden');

    addStatusMessage('Uploading video...');
    updateProgress(5, 'Uploading video...');

    const formData = new FormData();
    formData.append('video', state.selectedVideo);
    
    // We'll collect BG removal options later in the frame review step
    // For now, just extract frames with default settings
    formData.append('bgRemovalMethod', 'color'); // Default, will be overridden
    formData.append('bgColor', '#00FF00');
    formData.append('bgTolerance', '70');
    formData.append('colorMode', 'replace');
    formData.append('outputName', 'spritesheet');
    
    // Crop option (from step 2 frame review)
    const cropToSquare = elements.cropToSquare?.checked ?? true;
    formData.append('cropToSquare', cropToSquare);
    
    // Add user ID for project access control
    formData.append('userId', state.userId);
    
    const response = await fetch('api/process-video', {
      method: 'POST',
      body: formData
    });

    // Handle auth errors
    if (response.status === 401) {
      window.authManager.showLoginModal();
      throw new Error('Authentication required');
    }
    if (response.status === 402) {
      window.authManager.showCreditsModal();
      throw new Error('Insufficient credits');
    }

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Upload failed');
    }
    
    state.currentOperationId = data.operationId;
    state.currentMode = 'process';
    saveOperationState();
    updateStartNewButtonVisibility();
    
    addStatusMessage('✓ Video uploaded');
    addStatusMessage('🔄 Processing video frames...');
    
    // Show cancel button
    showCancelButton(true);
    pollStatus();
    
  } catch (error) {
    console.error('Error starting video processing:', error);
    addStatusMessage(`❌ Error: ${error.message}`);
    showCancelButton(false);
  }
}

// ========== AI Generation ==========
async function startGeneration() {
  if (!state.selectedImage) return;
  
  try {
    // Move to step 4 (preview/export)
    Stepper.next('generate');
    
    // Show progress section (in generate page step 4)
    const genProgressSection = document.getElementById('gen-progress-section');
    const genFrameReview = document.getElementById('gen-frame-review-section');
    const genCanvasSection = document.getElementById('gen-canvas-section');
    const genFrameEditor = document.getElementById('gen-frame-editor-section');
    
    if (genProgressSection) genProgressSection.classList.remove('hidden');
    if (genFrameReview) genFrameReview.classList.add('hidden');
    if (genCanvasSection) genCanvasSection.classList.add('hidden');
    if (genFrameEditor) genFrameEditor.classList.add('hidden');
    
    const genProgressFill = document.getElementById('gen-progress-fill');
    const genProgressText = document.getElementById('gen-progress-text');
    const genStatusMessages = document.getElementById('gen-status-messages');
    
    const addGenStatus = (msg) => {
      if (genStatusMessages) {
        const messageEl = document.createElement('div');
        messageEl.className = 'status-message';
        messageEl.textContent = `${new Date().toLocaleTimeString()} - ${msg}`;
        genStatusMessages.appendChild(messageEl);
        genStatusMessages.scrollTop = genStatusMessages.scrollHeight;
      }
    };
    
    const updateGenProgress = (percent, text) => {
      if (genProgressFill) genProgressFill.style.width = `${percent}%`;
      if (genProgressText) genProgressText.textContent = text;
    };
    
    addGenStatus('📤 Uploading files...');
    updateGenProgress(5, 'Uploading files...');
    
    const formData = new FormData();
    formData.append('image', state.selectedImage);
    formData.append('prompt', elements.promptInput?.value || '');
    formData.append('useLooping', elements.loopingCheckbox?.checked || false);
    
    // Duration
    const selectedDuration = document.querySelector('input[name="duration"]:checked');
    const duration = selectedDuration ? selectedDuration.value : '8';
    formData.append('videoDuration', duration);
    addGenStatus(`⏱️ Video duration: ${duration} seconds`);
    
    // Last frame
    if (!elements.loopingCheckbox?.checked && state.lastFrameFile) {
      formData.append('lastFrame', state.lastFrameFile);
    }
    
    // Reference images
    const refNames = [];
    state.referenceFiles.forEach((file, index) => {
      if (file) {
        formData.append('referenceImages', file);
        const nameInput = document.querySelector(`.reference-slot[data-index="${index}"] .ref-name`);
        refNames.push(nameInput?.value || `asset_${index + 1}`);
      }
    });
    
    if (refNames.length > 0) {
      formData.append('referenceNames', JSON.stringify(refNames));
    }
    
    // Background removal
    const bgMethod = getBgRemovalMethod('generate');
    formData.append('bgRemovalMethod', bgMethod);
    
    if (bgMethod === 'color') {
      const colorMode = getColorMode('generate');
      const genColorHex = document.getElementById('gen-bg-color-hex');
      const genTolerance = document.getElementById('gen-bg-tolerance');
      formData.append('bgColor', genColorHex?.value || '#00FF00');
      formData.append('bgTolerance', genTolerance?.value || '70');
      formData.append('colorMode', colorMode);
      addGenStatus(`🎨 Using color key (${colorMode}): ${genColorHex?.value}`);
    } else {
      addGenStatus('🤖 Using AI-powered background removal');
    }
    
    // Output name
    const genOutputName = document.getElementById('gen-output-name');
    const outputName = genOutputName?.value.trim() || 'spritesheet';
    formData.append('outputName', outputName);
    
    // Crop
    const genCrop = document.getElementById('gen-crop-to-square');
    const cropToSquare = genCrop?.checked ?? true;
    formData.append('cropToSquare', cropToSquare);
    
    // Add user ID for project access control
    formData.append('userId', state.userId);
    // Add guest_id for server-side guest tracking
    const gid = getGuestId();
    if (gid) formData.append('guest_id', gid);

    const response = await fetch('api/animate', {
      method: 'POST',
      body: formData
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Upload failed');
    }
    
    state.currentOperationId = data.operationId;
    state.currentMode = 'generate';
    saveOperationState();
    updateStartNewButtonVisibility();
    
    addGenStatus('✓ Upload complete');
    addGenStatus(`⏳ Estimated time: ${data.estimatedTime}`);
    
    // Poll status (use generate-specific handler)
    pollStatusGenerate();
    
  } catch (error) {
    console.error('Error starting generation:', error);
    const genStatusMessages = document.getElementById('gen-status-messages');
    if (genStatusMessages) {
      const messageEl = document.createElement('div');
      messageEl.className = 'status-message';
      messageEl.textContent = `${new Date().toLocaleTimeString()} - ❌ Error: ${error.message}`;
      genStatusMessages.appendChild(messageEl);
    }
  }
}

// ========== Status Polling ==========
async function pollStatus() {
  if (!state.currentOperationId) return;
  
  try {
    const response = await fetch(`api/status/${state.currentOperationId}`);
    const data = await response.json();
    
    if (!response.ok) {
      if (response.status === 404) {
        clearOperationState();
        throw new Error('Operation not found - server may have restarted');
      }
      throw new Error(data.error || 'Status check failed');
    }
    
    updateProgress(data.progress, getStatusText(data.status));

    // Update bg removal frame progress
    if (data.status === 'removing_backgrounds' && data.framesTotal > 0) {
      const progressText = `Removing backgrounds... ${data.framesProcessed} / ${data.framesTotal} frames`;
      if (elements.bgProgressText) elements.bgProgressText.textContent = progressText;
      if (elements.bgProgressFill) {
        const pct = Math.round((data.framesProcessed / data.framesTotal) * 100);
        elements.bgProgressFill.style.width = `${pct}%`;
      }
    } else if (data.status === 'generating_sprite') {
      if (elements.bgProgressText) elements.bgProgressText.textContent = 'Generating sprite sheet...';
      if (elements.bgProgressFill) elements.bgProgressFill.style.width = '95%';
    }

    if (data.status === 'frames_ready') {
      // Stay on step 2, show frame review section
      addStatusMessage('Frames extracted successfully!');
      addStatusMessage(`Detected background: ${data.detectedBgColor}`);
      
      showFrameReview(data.frameCount, data.detectedBgColor);
      showCancelButton(false);
      
    } else if (data.status === 'completed') {
      // Background removal complete - move to step 3 (frame editor)
      addStatusMessage('Background removal complete!');
      state.currentMetadata = data.metadata;
      
      // Hide bg removal progress, show frame editor
      if (elements.bgRemovalProgress) elements.bgRemovalProgress.classList.add('hidden');
      if (elements.frameEditorSection) elements.frameEditorSection.classList.remove('hidden');
      
      // Load frames into editor
      loadFrameEditor(data.frameCount || state.currentMetadata?.frames?.length || 0);
      showCancelButton(false);
      
      // Refresh projects list
      loadProjects();
      loadRecentProjectsDropdown();
      
    } else if (data.status === 'cancelled') {
      addStatusMessage('⏹️ Operation cancelled');
      clearOperationState();
      showCancelButton(false);
      loadProjects();
      
    } else if (data.status === 'error') {
      clearOperationState();
      throw new Error(data.error || 'Processing failed');
    } else {
      setTimeout(pollStatus, 1000);
    }
    
  } catch (error) {
    console.error('Error polling status:', error);
    addStatusMessage(`❌ Error: ${error.message}`);
    clearOperationState();
    showCancelButton(false);
  }
}

async function pollStatusGenerate() {
  if (!state.currentOperationId) return;
  
  const genProgressFill = document.getElementById('gen-progress-fill');
  const genProgressText = document.getElementById('gen-progress-text');
  const genStatusMessages = document.getElementById('gen-status-messages');
  
  const addGenStatus = (msg) => {
    if (genStatusMessages) {
      const messageEl = document.createElement('div');
      messageEl.className = 'status-message';
      messageEl.textContent = `${new Date().toLocaleTimeString()} - ${msg}`;
      genStatusMessages.appendChild(messageEl);
      genStatusMessages.scrollTop = genStatusMessages.scrollHeight;
    }
  };
  
  const updateGenProgress = (percent, text) => {
    if (genProgressFill) genProgressFill.style.width = `${percent}%`;
    if (genProgressText) genProgressText.textContent = text;
  };
  
  try {
    const response = await fetch(`api/status/${state.currentOperationId}`);
    const data = await response.json();
    
    if (!response.ok) {
      if (response.status === 404) {
        clearOperationState();
        throw new Error('Operation not found');
      }
      throw new Error(data.error || 'Status check failed');
    }
    
    updateGenProgress(data.progress, getStatusText(data.status));
    
    if (data.status === 'frames_ready') {
      addGenStatus('✓ Video generated! Review frames.');
      showFrameReviewGenerate(data.frameCount, data.detectedBgColor);
      
    } else if (data.status === 'completed') {
      addGenStatus('✓ Generation complete!');
      state.currentMetadata = data.metadata;
      
      const genProgressSection = document.getElementById('gen-progress-section');
      const genFrameReview = document.getElementById('gen-frame-review-section');
      const genCanvasSection = document.getElementById('gen-canvas-section');
      
      if (genProgressSection) genProgressSection.classList.add('hidden');
      if (genFrameReview) genFrameReview.classList.add('hidden');
      if (genCanvasSection) genCanvasSection.classList.remove('hidden');
      
      await displayAnimationGenerate(data.spritesheetPath, data.metadataPath);
      loadFrameEditorGenerate(data.frameCount || state.currentMetadata?.frames?.length || 0);
      clearOperationState();
      
      loadProjects();
      loadRecentProjectsDropdown();
      
    } else if (data.status === 'error') {
      clearOperationState();
      throw new Error(data.error || 'Generation failed');
    } else {
      setTimeout(pollStatusGenerate, 1000);
    }
    
  } catch (error) {
    console.error('Error polling status:', error);
    addGenStatus(`❌ Error: ${error.message}`);
    clearOperationState();
  }
}

// ========== Frame Review ==========
function setupFrameReview() {
  if (elements.reviewBgColor && elements.reviewBgHex) {
    elements.reviewBgColor.addEventListener('input', () => {
      elements.reviewBgHex.value = elements.reviewBgColor.value.toUpperCase();
    });
    
    elements.reviewBgHex.addEventListener('input', () => {
      if (/^#[0-9A-Fa-f]{6}$/.test(elements.reviewBgHex.value)) {
        elements.reviewBgColor.value = elements.reviewBgHex.value;
      }
    });
  }
  
  // Wire up color presets in the review section
  const reviewSection = document.getElementById('frame-review-section');
  if (reviewSection) {
    const presets = reviewSection.querySelectorAll('.color-preset');
    presets.forEach(preset => {
      preset.addEventListener('click', () => {
        const color = preset.dataset.color;
        if (elements.reviewBgColor) elements.reviewBgColor.value = color;
        if (elements.reviewBgHex) elements.reviewBgHex.value = color;
        presets.forEach(p => p.classList.toggle('active', p.dataset.color?.toUpperCase() === color.toUpperCase()));
      });
    });
  }

  if (elements.reviewTolerance && elements.reviewToleranceValue) {
    elements.reviewTolerance.addEventListener('input', () => {
      elements.reviewToleranceValue.textContent = elements.reviewTolerance.value;
    });
  }

  if (elements.continueProcessingBtn) {
    elements.continueProcessingBtn.addEventListener('click', continueProcessing);
  }
}

async function showFrameReview(frameCount, detectedColor) {
  if (elements.progressSection) elements.progressSection.classList.add('hidden');
  if (elements.frameReviewSection) elements.frameReviewSection.classList.remove('hidden');
  
  if (elements.detectedColorDisplay) {
    elements.detectedColorDisplay.style.backgroundColor = detectedColor;
  }
  if (elements.detectedColorHex) {
    elements.detectedColorHex.textContent = detectedColor;
  }
  if (elements.reviewBgColor) elements.reviewBgColor.value = detectedColor;
  if (elements.reviewBgHex) elements.reviewBgHex.value = detectedColor;
  
  await loadFramePreviews(frameCount);
}

async function loadFramePreviews(frameCount) {
  if (!elements.framePreviewGrid) return;
  
  elements.framePreviewGrid.innerHTML = '';
  
  try {
    const framesUrl = state.currentOperationId 
      ? `api/frames/${state.currentOperationId}?type=raw`
      : 'api/frames?type=raw';
    const response = await fetch(framesUrl);
    const data = await response.json();
    
    const framesToShow = data.frames?.slice(0, 12) || [];
    
    framesToShow.forEach((frame, index) => {
      const frameItem = document.createElement('div');
      frameItem.className = 'frame-preview-item';
      frameItem.innerHTML = `
        <img src="${frame.path}?t=${Date.now()}" alt="Frame ${index + 1}">
        <span>${index + 1}</span>
      `;
      elements.framePreviewGrid.appendChild(frameItem);
    });
    
    if (elements.totalFrameCount) {
      elements.totalFrameCount.textContent = `${frameCount} frames extracted`;
    }
    
  } catch (error) {
    console.error('Error loading frame previews:', error);
  }
}

async function continueProcessing() {
  if (elements.continueProcessingBtn) {
    elements.continueProcessingBtn.disabled = true;
    elements.continueProcessingBtn.textContent = 'Processing...';
  }
  
  try {
    const reviewBgMethod = document.querySelector('input[name="review-bg-method"]:checked')?.value || 'color';
    const reviewColorMode = document.querySelector('input[name="review-color-mode"]:checked')?.value || 'replace';
    const reviewBgColor = elements.reviewBgHex?.value || '#00FF00';
    const reviewTolerance = elements.reviewTolerance?.value || '70';
    const cropToSquare = elements.cropToSquare?.checked ?? true;
    
    // Move to step 3
    Stepper.next('process');
    
    // Show bg removal progress section
    if (elements.frameReviewSection) elements.frameReviewSection.classList.add('hidden');
    if (elements.bgRemovalProgress) elements.bgRemovalProgress.classList.remove('hidden');
    if (elements.frameEditorSection) elements.frameEditorSection.classList.add('hidden');
    
    // Update progress text
    if (elements.bgProgressText) elements.bgProgressText.textContent = 'Removing backgrounds...';
    if (elements.bgProgressFill) elements.bgProgressFill.style.width = '10%';
    
    const response = await fetch(`api/continue-processing/${state.currentOperationId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bgMethod: reviewBgMethod,
        bgColor: reviewBgColor,
        tolerance: reviewTolerance,
        colorMode: reviewColorMode,
        cropToSquare: cropToSquare,
        outputName: 'spritesheet'
      })
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Continue processing failed');
    }
    
    // Poll for completion
    pollStatus();
    
  } catch (error) {
    console.error('Error continuing processing:', error);
    addStatusMessage(`Error: ${error.message}`);
    
    if (elements.continueProcessingBtn) {
      elements.continueProcessingBtn.disabled = false;
      elements.continueProcessingBtn.textContent = 'Remove Backgrounds →';
    }
    
    // Go back to step 2
    Stepper.back('process');
  }
}

// ========== Generate Frame Review ==========
function showFrameReviewGenerate(frameCount, detectedColor) {
  const genProgressSection = document.getElementById('gen-progress-section');
  const genFrameReview = document.getElementById('gen-frame-review-section');
  
  if (genProgressSection) genProgressSection.classList.add('hidden');
  if (genFrameReview) genFrameReview.classList.remove('hidden');
  
  const genColorDisplay = document.getElementById('gen-detected-color-display');
  const genColorHex = document.getElementById('gen-detected-color-hex');
  const genReviewBgColor = document.getElementById('gen-review-bg-color');
  const genReviewBgHex = document.getElementById('gen-review-bg-hex');
  
  if (genColorDisplay) genColorDisplay.style.backgroundColor = detectedColor;
  if (genColorHex) genColorHex.textContent = detectedColor;
  if (genReviewBgColor) genReviewBgColor.value = detectedColor;
  if (genReviewBgHex) genReviewBgHex.value = detectedColor;
  
  // Load preview frames for generate mode
  loadFramePreviewsGenerate(frameCount);
  
  // Setup continue button
  const genContinueBtn = document.getElementById('gen-continue-processing-btn');
  if (genContinueBtn) {
    genContinueBtn.onclick = continueProcessingGenerate;
  }
}

async function loadFramePreviewsGenerate(frameCount) {
  const grid = document.getElementById('gen-frame-preview-grid');
  const countEl = document.getElementById('gen-total-frame-count');
  
  if (!grid) return;
  grid.innerHTML = '';
  
  try {
    const response = await fetch(`api/frames/${state.currentOperationId}?type=raw`);
    const data = await response.json();
    
    const framesToShow = data.frames?.slice(0, 12) || [];
    
    framesToShow.forEach((frame, index) => {
      const frameItem = document.createElement('div');
      frameItem.className = 'frame-preview-item';
      frameItem.innerHTML = `
        <img src="${frame.path}?t=${Date.now()}" alt="Frame ${index + 1}">
        <span>${index + 1}</span>
      `;
      grid.appendChild(frameItem);
    });
    
    if (countEl) {
      countEl.textContent = `${frameCount} frames extracted`;
    }
    
  } catch (error) {
    console.error('Error loading frame previews:', error);
  }
}

async function continueProcessingGenerate() {
  const continueBtn = document.getElementById('gen-continue-processing-btn');
  if (continueBtn) {
    continueBtn.disabled = true;
    continueBtn.textContent = '⏳ Processing...';
  }
  
  try {
    const reviewBgMethod = document.querySelector('input[name="gen-review-bg-method"]:checked')?.value || 'color';
    const reviewColorMode = document.querySelector('input[name="gen-review-color-mode"]:checked')?.value || 'replace';
    const reviewBgColor = document.getElementById('gen-review-bg-hex')?.value || '#00FF00';
    const reviewTolerance = document.getElementById('gen-review-tolerance')?.value || '70';
    const reviewOutputName = document.getElementById('gen-review-output-name')?.value || 'spritesheet';
    
    const response = await fetch(`api/continue-processing/${state.currentOperationId}`, {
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
    
    const genFrameReview = document.getElementById('gen-frame-review-section');
    const genProgressSection = document.getElementById('gen-progress-section');
    
    if (genFrameReview) genFrameReview.classList.add('hidden');
    if (genProgressSection) genProgressSection.classList.remove('hidden');
    
    pollStatusGenerate();
    
  } catch (error) {
    console.error('Error:', error);
    if (continueBtn) {
      continueBtn.disabled = false;
      continueBtn.textContent = '▶️ Continue Processing';
    }
  }
}

// ========== Animation Display ==========
async function displayAnimation(spritesheetPath, metadataPath) {
  try {
    addStatusMessage('Loading sprite sheet...');
    
    const metadataResponse = await fetch(metadataPath);
    const metadata = await metadataResponse.json();
    state.currentMetadata = metadata;
    
    if (state.pixiApp) {
      state.pixiApp.destroy(true);
    }
    
    if (elements.canvasContainer) {
      elements.canvasContainer.innerHTML = '';
    }
    
    state.pixiApp = new PIXI.Application();
    await state.pixiApp.init({
      width: Math.min(metadata.meta.frameSize.w, 800),
      height: Math.min(metadata.meta.frameSize.h, 600),
      backgroundColor: 0xf0f0f0,
      antialias: true
    });
    
    elements.canvasContainer?.appendChild(state.pixiApp.canvas);
    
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
    
    state.animatedSprite = new PIXI.AnimatedSprite(frames);
    state.animatedSprite.anchor.set(0.5);
    state.animatedSprite.x = state.pixiApp.screen.width / 2;
    state.animatedSprite.y = state.pixiApp.screen.height / 2;
    state.animatedSprite.animationSpeed = 0.2;
    state.animatedSprite.play();
    
    state.pixiApp.stage.addChild(state.animatedSprite);
    
    addStatusMessage('✓ Animation loaded!');
    
  } catch (error) {
    console.error('Error displaying animation:', error);
    addStatusMessage(`❌ Error loading animation: ${error.message}`);
  }
}

async function displayAnimationGenerate(spritesheetPath, metadataPath) {
  try {
    const metadataResponse = await fetch(metadataPath);
    const metadata = await metadataResponse.json();
    state.currentMetadata = metadata;
    
    if (state.pixiApp) {
      state.pixiApp.destroy(true);
    }
    
    const canvasContainer = document.getElementById('gen-canvas-container');
    if (canvasContainer) {
      canvasContainer.innerHTML = '';
    }
    
    state.pixiApp = new PIXI.Application();
    await state.pixiApp.init({
      width: Math.min(metadata.meta.frameSize.w, 800),
      height: Math.min(metadata.meta.frameSize.h, 600),
      backgroundColor: 0xf0f0f0,
      antialias: true
    });
    
    canvasContainer?.appendChild(state.pixiApp.canvas);
    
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
    
    state.animatedSprite = new PIXI.AnimatedSprite(frames);
    state.animatedSprite.anchor.set(0.5);
    state.animatedSprite.x = state.pixiApp.screen.width / 2;
    state.animatedSprite.y = state.pixiApp.screen.height / 2;
    state.animatedSprite.animationSpeed = 0.2;
    state.animatedSprite.play();
    
    state.pixiApp.stage.addChild(state.animatedSprite);
    
  } catch (error) {
    console.error('Error displaying animation:', error);
  }
}

// ========== Canvas Controls ==========
function setupCanvasControls() {
  if (elements.playPauseBtn) {
    elements.playPauseBtn.addEventListener('click', togglePlayPause);
  }
  
  if (elements.speedSlider) {
    elements.speedSlider.addEventListener('input', updateSpeed);
  }
  
  if (elements.downloadVideoBtn) {
    elements.downloadVideoBtn.addEventListener('click', downloadVideo);
  }
  
  if (elements.downloadJsonBtn) {
    elements.downloadJsonBtn.addEventListener('click', downloadJson);
  }
  
  // Also setup for generate page
  const genPlayPause = document.getElementById('gen-play-pause-btn');
  const genSpeedSlider = document.getElementById('gen-speed-slider');
  const genSpeedValue = document.getElementById('gen-speed-value');
  
  if (genPlayPause) {
    genPlayPause.addEventListener('click', () => {
      if (!state.animatedSprite) return;
      if (state.animatedSprite.playing) {
        state.animatedSprite.stop();
        genPlayPause.textContent = '▶️ Play';
      } else {
        state.animatedSprite.play();
        genPlayPause.textContent = '⏸️ Pause';
      }
    });
  }
  
  if (genSpeedSlider) {
    genSpeedSlider.addEventListener('input', () => {
      const speed = parseFloat(genSpeedSlider.value);
      if (genSpeedValue) genSpeedValue.textContent = `${speed.toFixed(1)}x`;
      if (state.animatedSprite) {
        state.animatedSprite.animationSpeed = speed * 0.2;
      }
    });
  }
  
  // Generate download buttons
  const genDownloadVideo = document.getElementById('gen-download-video');
  const genDownloadJson = document.getElementById('gen-download-json');
  
  if (genDownloadVideo) genDownloadVideo.addEventListener('click', downloadVideo);
  if (genDownloadJson) genDownloadJson.addEventListener('click', downloadJson);
}

function togglePlayPause() {
  if (!state.animatedSprite) return;
  
  if (state.animatedSprite.playing) {
    state.animatedSprite.stop();
    if (elements.playPauseBtn) elements.playPauseBtn.textContent = '▶️ Play';
  } else {
    state.animatedSprite.play();
    if (elements.playPauseBtn) elements.playPauseBtn.textContent = '⏸️ Pause';
  }
}

function updateSpeed() {
  const speed = parseFloat(elements.speedSlider?.value || 1);
  if (elements.speedValue) elements.speedValue.textContent = `${speed.toFixed(1)}x`;
  
  if (state.animatedSprite) {
    state.animatedSprite.animationSpeed = speed * 0.2;
  }
}

function downloadVideo() {
  if (!state.currentOperationId) return;
  
  const link = document.createElement('a');
  link.href = `projects/${state.currentOperationId}/video.mp4`;
  link.download = `animation-${state.currentOperationId}.mp4`;
  link.click();
}

function downloadJson() {
  if (!state.currentOperationId) return;
  
  const outputName = elements.outputNameInput?.value || 'spritesheet';
  const link = document.createElement('a');
  link.href = `projects/${state.currentOperationId}/output/${outputName}.json`;
  link.download = `${outputName}.json`;
  link.click();
}

// ========== GIF Options ==========
const GIF_PRESETS = {
  small: { maxDimension: 128, fps: 8, colors: 64, lossy: true },
  medium: { maxDimension: 256, fps: 10, colors: 128, lossy: true },
  large: { maxDimension: 512, fps: 12, colors: 256, lossy: false }
};

function setupGifOptions() {
  if (elements.toggleGifOptionsBtn) {
    elements.toggleGifOptionsBtn.addEventListener('click', () => {
      elements.gifOptionsPanel?.classList.toggle('hidden');
      elements.toggleGifOptionsBtn.textContent = elements.gifOptionsPanel?.classList.contains('hidden')
        ? '🎞️ Export GIF ▼'
        : '🎞️ Export GIF ▲';
    });
  }
  
  document.querySelectorAll('.preset-btn:not(.gen-gif-preset)').forEach(btn => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.preset;
      applyGifPreset(preset, 'process');
      
      document.querySelectorAll('.preset-btn:not(.gen-gif-preset)').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });
  
  if (elements.exportGifBtn) {
    elements.exportGifBtn.addEventListener('click', () => exportGif('process'));
  }
  
  // Generate page GIF options
  const genToggleGif = document.getElementById('gen-toggle-gif-options');
  const genGifOptions = document.getElementById('gen-gif-options');
  
  if (genToggleGif) {
    genToggleGif.addEventListener('click', () => {
      genGifOptions?.classList.toggle('hidden');
      genToggleGif.textContent = genGifOptions?.classList.contains('hidden')
        ? '🎞️ Export GIF ▼'
        : '🎞️ Export GIF ▲';
    });
  }
  
  document.querySelectorAll('.preset-btn.gen-gif-preset').forEach(btn => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.preset;
      applyGifPreset(preset, 'generate');
      
      document.querySelectorAll('.preset-btn.gen-gif-preset').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });
  
  const genExportGif = document.getElementById('gen-export-gif-btn');
  if (genExportGif) {
    genExportGif.addEventListener('click', () => exportGif('generate'));
  }
}

function applyGifPreset(presetName, mode) {
  const preset = GIF_PRESETS[presetName];
  if (!preset) return;
  
  const prefix = mode === 'generate' ? 'gen-' : '';
  
  const maxDim = document.getElementById(`${prefix}gif-max-dimension`);
  const fps = document.getElementById(`${prefix}gif-fps`);
  const colors = document.getElementById(`${prefix}gif-colors`);
  const lossy = document.getElementById(`${prefix}gif-lossy`);
  
  if (maxDim) maxDim.value = preset.maxDimension;
  if (fps) fps.value = preset.fps;
  if (colors) colors.value = preset.colors;
  if (lossy) lossy.checked = preset.lossy;
}

async function exportGif(mode) {
  if (!state.currentOperationId) {
    addStatusMessage('❌ No project loaded');
    return;
  }
  
  const prefix = mode === 'generate' ? 'gen-' : '';
  const exportBtn = document.getElementById(`${prefix}export-gif-btn`);
  const sizeEstimate = document.getElementById(`${prefix}gif-size-estimate`);
  
  try {
    if (exportBtn) {
      exportBtn.disabled = true;
      exportBtn.textContent = '⏳ Generating...';
    }
    if (sizeEstimate) sizeEstimate.textContent = '';
    
    const outputNameEl = mode === 'generate' 
      ? document.getElementById('gen-output-name') || document.getElementById('gen-review-output-name')
      : elements.outputNameInput;
    const outputName = outputNameEl?.value.trim() || 'animation';
    
    const maxDimension = parseInt(document.getElementById(`${prefix}gif-max-dimension`)?.value) || 0;
    const fps = parseInt(document.getElementById(`${prefix}gif-fps`)?.value) || 12;
    const colors = parseInt(document.getElementById(`${prefix}gif-colors`)?.value) || 256;
    const useLossy = document.getElementById(`${prefix}gif-lossy`)?.checked || false;
    
    addStatusMessage(`🎞️ Generating GIF (${maxDimension || 'full'}px, ${fps}fps, ${colors} colors${useLossy ? ', lossy' : ''})...`);
    
    const response = await fetch('api/generate-gif', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        operationId: state.currentOperationId,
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
    
    if (sizeEstimate) {
      sizeEstimate.textContent = data.fileSizeFormatted;
      sizeEstimate.className = 'size-estimate size-result';
    }
    
    addStatusMessage(`✓ GIF generated: ${data.fileSizeFormatted}`);
    
    const link = document.createElement('a');
    link.href = data.gifPath;
    link.download = `${outputName}.gif`;
    link.click();
    
  } catch (error) {
    console.error('Error generating GIF:', error);
    addStatusMessage(`❌ Error: ${error.message}`);
    if (sizeEstimate) sizeEstimate.textContent = '';
  } finally {
    if (exportBtn) {
      exportBtn.disabled = false;
      exportBtn.textContent = '🎞️ Generate GIF';
    }
  }
}

// ========== Spritesheet Options ==========
const SPRITESHEET_PRESETS = {
  small: { maxDimension: 512, format: 'webp', quality: 75 },
  medium: { maxDimension: 1024, format: 'webp', quality: 85 },
  full: { maxDimension: 0, format: 'png', quality: 100 }
};

function setupSpritesheetOptions() {
  // Process page spritesheet options
  const toggleSpritesheetBtn = document.getElementById('toggle-spritesheet-options');
  const spritesheetOptionsPanel = document.getElementById('spritesheet-options');
  
  if (toggleSpritesheetBtn && spritesheetOptionsPanel) {
    toggleSpritesheetBtn.addEventListener('click', (e) => {
      e.preventDefault();
      spritesheetOptionsPanel.classList.toggle('hidden');
      const isHidden = spritesheetOptionsPanel.classList.contains('hidden');
      toggleSpritesheetBtn.textContent = isHidden ? 'Export Sprite Sheet ▼' : 'Export Sprite Sheet ▲';
    });
  }
  
  // Process page preset buttons
  document.querySelectorAll('.preset-btn.spritesheet-preset').forEach(btn => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.preset;
      applySpritesheetPreset(preset, 'process');
      
      document.querySelectorAll('.preset-btn.spritesheet-preset').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });
  
  // Process page quality slider
  const qualitySlider = document.getElementById('spritesheet-quality');
  const qualityValue = document.getElementById('spritesheet-quality-value');
  if (qualitySlider && qualityValue) {
    qualitySlider.addEventListener('input', () => {
      qualityValue.textContent = qualitySlider.value;
    });
  }
  
  // Process page export button
  const exportSpritesheetBtn = document.getElementById('export-spritesheet-btn');
  if (exportSpritesheetBtn) {
    exportSpritesheetBtn.addEventListener('click', () => exportSpritesheet('process'));
  }
  
  // Generate page spritesheet options
  const genToggleSpritesheetBtn = document.getElementById('gen-toggle-spritesheet-options');
  const genSpritesheetOptionsPanel = document.getElementById('gen-spritesheet-options');
  
  if (genToggleSpritesheetBtn) {
    genToggleSpritesheetBtn.addEventListener('click', () => {
      genSpritesheetOptionsPanel?.classList.toggle('hidden');
      genToggleSpritesheetBtn.textContent = genSpritesheetOptionsPanel?.classList.contains('hidden')
        ? '🖼️ Export Sprite Sheet ▼'
        : '🖼️ Export Sprite Sheet ▲';
    });
  }
  
  // Generate page preset buttons
  document.querySelectorAll('.preset-btn.gen-spritesheet-preset').forEach(btn => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.preset;
      applySpritesheetPreset(preset, 'generate');
      
      document.querySelectorAll('.preset-btn.gen-spritesheet-preset').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });
  
  // Generate page quality slider
  const genQualitySlider = document.getElementById('gen-spritesheet-quality');
  const genQualityValue = document.getElementById('gen-spritesheet-quality-value');
  if (genQualitySlider && genQualityValue) {
    genQualitySlider.addEventListener('input', () => {
      genQualityValue.textContent = genQualitySlider.value;
    });
  }
  
  // Generate page export button
  const genExportSpritesheetBtn = document.getElementById('gen-export-spritesheet-btn');
  if (genExportSpritesheetBtn) {
    genExportSpritesheetBtn.addEventListener('click', () => exportSpritesheet('generate'));
  }
}

function applySpritesheetPreset(presetName, mode) {
  const preset = SPRITESHEET_PRESETS[presetName];
  if (!preset) return;
  
  const prefix = mode === 'generate' ? 'gen-' : '';
  
  const maxDim = document.getElementById(`${prefix}spritesheet-max-dimension`);
  const format = document.getElementById(`${prefix}spritesheet-format`);
  const quality = document.getElementById(`${prefix}spritesheet-quality`);
  const qualityValue = document.getElementById(`${prefix}spritesheet-quality-value`);
  
  if (maxDim) maxDim.value = preset.maxDimension;
  if (format) format.value = preset.format;
  if (quality) quality.value = preset.quality;
  if (qualityValue) qualityValue.textContent = preset.quality;
}

async function exportSpritesheet(mode) {
  if (!state.currentOperationId) {
    addStatusMessage('❌ No project loaded');
    return;
  }
  
  const prefix = mode === 'generate' ? 'gen-' : '';
  const exportBtn = document.getElementById(`${prefix}export-spritesheet-btn`);
  const sizeEstimate = document.getElementById(`${prefix}spritesheet-size-estimate`);
  
  try {
    if (exportBtn) {
      exportBtn.disabled = true;
      exportBtn.textContent = '⏳ Generating...';
    }
    if (sizeEstimate) sizeEstimate.textContent = '';
    
    const outputNameEl = mode === 'generate' 
      ? document.getElementById('gen-output-name') || document.getElementById('gen-review-output-name')
      : elements.outputNameInput;
    const outputName = outputNameEl?.value.trim() || 'spritesheet';
    
    const maxDimension = parseInt(document.getElementById(`${prefix}spritesheet-max-dimension`)?.value) || 0;
    const format = document.getElementById(`${prefix}spritesheet-format`)?.value || 'png';
    const quality = parseInt(document.getElementById(`${prefix}spritesheet-quality`)?.value) || 100;
    
    addStatusMessage(`🖼️ Generating ${format.toUpperCase()} spritesheet (${maxDimension || 'full'}px, quality ${quality})...`);
    
    const response = await fetch('api/generate-spritesheet-compressed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        operationId: state.currentOperationId,
        outputName,
        format,
        maxDimension,
        quality
      })
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Spritesheet generation failed');
    }
    
    if (sizeEstimate) {
      sizeEstimate.textContent = data.fileSizeFormatted;
      sizeEstimate.className = 'size-estimate size-result';
    }
    
    addStatusMessage(`✓ Spritesheet generated: ${data.fileSizeFormatted}`);
    
    const link = document.createElement('a');
    link.href = data.spritesheetPath;
    link.download = `${outputName}.${format}`;
    link.click();
    
  } catch (error) {
    console.error('Error generating spritesheet:', error);
    addStatusMessage(`❌ Error: ${error.message}`);
    if (sizeEstimate) sizeEstimate.textContent = '';
  } finally {
    if (exportBtn) {
      exportBtn.disabled = false;
      exportBtn.textContent = mode === 'generate' ? '🖼️ Download Sprite Sheet' : 'Download Sprite Sheet';
    }
  }
}

// ========== Frame Editor ==========
function setupFrameEditor() {
  if (elements.selectRangeBtn) {
    elements.selectRangeBtn.addEventListener('click', selectFrameRange);
  }
  
  if (elements.selectAllBtn) {
    elements.selectAllBtn.addEventListener('click', selectAllFrames);
  }
  
  if (elements.reprocessSelectedBtn) {
    elements.reprocessSelectedBtn.addEventListener('click', reprocessSelectedFrames);
  }
  
  if (elements.deselectAllBtn) {
    elements.deselectAllBtn.addEventListener('click', deselectAllFrames);
  }
  
  if (elements.restoreSelectedBtn) {
    elements.restoreSelectedBtn.addEventListener('click', restoreSelectedFrames);
  }
  
  if (elements.selectHalfBtn) {
    elements.selectHalfBtn.addEventListener('click', selectEveryOther);
  }
  
  if (elements.disableSelectedBtn) {
    elements.disableSelectedBtn.addEventListener('click', disableSelectedFrames);
  }
  
  if (elements.enableSelectedBtn) {
    elements.enableSelectedBtn.addEventListener('click', enableSelectedFrames);
  }
  
  if (elements.regenerateSpriteBtn) {
    elements.regenerateSpriteBtn.addEventListener('click', regenerateSpriteSheet);
  }
  
  // Reprocess settings controls
  if (elements.reprocessBgColor && elements.reprocessBgHex) {
    elements.reprocessBgColor.addEventListener('input', () => {
      elements.reprocessBgHex.value = elements.reprocessBgColor.value.toUpperCase();
    });
    
    elements.reprocessBgHex.addEventListener('input', () => {
      if (/^#[0-9A-Fa-f]{6}$/.test(elements.reprocessBgHex.value)) {
        elements.reprocessBgColor.value = elements.reprocessBgHex.value;
      }
    });
  }
  
  if (elements.reprocessTolerance && elements.reprocessToleranceValue) {
    elements.reprocessTolerance.addEventListener('input', () => {
      elements.reprocessToleranceValue.textContent = elements.reprocessTolerance.value;
    });
  }
  
  // Reprocess color presets
  elements.reprocessPresets?.forEach(preset => {
    preset.addEventListener('click', () => {
      const color = preset.dataset.color;
      if (elements.reprocessBgColor) elements.reprocessBgColor.value = color;
      if (elements.reprocessBgHex) elements.reprocessBgHex.value = color;
    });
  });
}

// Persist settings from Step 2 (Review Frames) to Step 3 (Frame Editor) reprocess controls
function persistReprocessSettings() {
  // Get values from Step 2
  const reviewBgColor = elements.reviewBgHex?.value || '#00FF00';
  const reviewTolerance = elements.reviewTolerance?.value || '70';
  
  // Set color values
  if (elements.reprocessBgColor) elements.reprocessBgColor.value = reviewBgColor;
  if (elements.reprocessBgHex) elements.reprocessBgHex.value = reviewBgColor;
  
  // Set tolerance
  if (elements.reprocessTolerance) elements.reprocessTolerance.value = reviewTolerance;
  if (elements.reprocessToleranceValue) elements.reprocessToleranceValue.textContent = reviewTolerance;
}

async function loadFrameEditor(frameCount) {
  if (elements.frameEditorSection) {
    elements.frameEditorSection.classList.remove('hidden');
  }
  
  if (elements.frameGrid) {
    elements.frameGrid.innerHTML = '';
  }
  
  state.selectedFrames.clear();
  state.disabledFrames.clear();
  
  // Persist settings from Step 2 to reprocess controls
  persistReprocessSettings();
  
  await checkCropStatus();
  
  try {
    const framesUrl = state.currentOperationId 
      ? `api/frames/${state.currentOperationId}`
      : 'api/frames';
    const response = await fetch(framesUrl);
    const data = await response.json();
    
    if (data.frames && data.frames.length > 0) {
      state.totalFrames = data.frames.length;
      
      if (elements.frameEndInput) {
        elements.frameEndInput.value = state.totalFrames;
        elements.frameEndInput.max = state.totalFrames;
      }
      if (elements.frameStartInput) {
        elements.frameStartInput.max = state.totalFrames;
      }
      
      data.frames.forEach((frame, index) => {
        const frameItem = document.createElement('div');
        frameItem.className = 'frame-item';
        frameItem.dataset.index = index + 1;
        frameItem.innerHTML = `
          <img src="${frame.path}?t=${Date.now()}" alt="Frame ${index + 1}">
          <div class="frame-number">${index + 1}</div>
        `;
        
        frameItem.addEventListener('click', () => toggleFrameSelection(frameItem, index + 1));
        elements.frameGrid?.appendChild(frameItem);
      });
    }
  } catch (error) {
    console.error('Error loading frames:', error);
  }
}

function loadFrameEditorGenerate(frameCount) {
  const frameEditor = document.getElementById('gen-frame-editor-section');
  const frameGrid = document.getElementById('gen-frame-grid');
  
  if (frameEditor) frameEditor.classList.remove('hidden');
  if (frameGrid) frameGrid.innerHTML = '';
  
  // Similar logic as loadFrameEditor but for generate page
  // Implementation would mirror the process version
}

function toggleFrameSelection(frameItem, frameIndex) {
  frameItem.classList.toggle('selected');
  
  if (state.selectedFrames.has(frameIndex)) {
    state.selectedFrames.delete(frameIndex);
  } else {
    state.selectedFrames.add(frameIndex);
  }
  
  updateSelectionButtons();
}

function updateSelectionButtons() {
  const hasSelection = state.selectedFrames.size > 0;
  if (elements.reprocessSelectedBtn) elements.reprocessSelectedBtn.disabled = !hasSelection;
  if (elements.deselectAllBtn) elements.deselectAllBtn.disabled = !hasSelection;
  if (elements.restoreSelectedBtn) elements.restoreSelectedBtn.disabled = !hasSelection;
  if (elements.disableSelectedBtn) elements.disableSelectedBtn.disabled = !hasSelection;
  if (elements.enableSelectedBtn) elements.enableSelectedBtn.disabled = !hasSelection;
}

function deselectAllFrames() {
  state.selectedFrames.clear();
  
  elements.frameGrid?.querySelectorAll('.frame-item.selected').forEach(item => {
    item.classList.remove('selected');
  });
  
  updateSelectionButtons();
}

function selectEveryOther() {
  // Clear current selection first
  state.selectedFrames.clear();
  elements.frameGrid?.querySelectorAll('.frame-item.selected').forEach(item => {
    item.classList.remove('selected');
  });
  
  // Select every other frame (1, 3, 5, 7, ...)
  for (let i = 1; i <= state.totalFrames; i += 2) {
    state.selectedFrames.add(i);
    const frameItem = elements.frameGrid?.querySelector(`[data-index="${i}"]`);
    if (frameItem) frameItem.classList.add('selected');
  }
  
  updateSelectionButtons();
}

function disableSelectedFrames() {
  if (state.selectedFrames.size === 0) return;
  
  state.selectedFrames.forEach(frameIndex => {
    state.disabledFrames.add(frameIndex);
    const frameItem = elements.frameGrid?.querySelector(`[data-index="${frameIndex}"]`);
    if (frameItem) {
      frameItem.classList.add('disabled');
      frameItem.classList.remove('selected');
    }
  });
  
  state.selectedFrames.clear();
  updateSelectionButtons();
  updateDisabledCount();
}

function enableSelectedFrames() {
  if (state.selectedFrames.size === 0) return;
  
  state.selectedFrames.forEach(frameIndex => {
    state.disabledFrames.delete(frameIndex);
    const frameItem = elements.frameGrid?.querySelector(`[data-index="${frameIndex}"]`);
    if (frameItem) {
      frameItem.classList.remove('disabled');
      frameItem.classList.remove('selected');
    }
  });
  
  state.selectedFrames.clear();
  updateSelectionButtons();
  updateDisabledCount();
}

function updateDisabledCount() {
  const enabledCount = state.totalFrames - state.disabledFrames.size;
  addStatusMessage(`Frames: ${enabledCount} enabled, ${state.disabledFrames.size} disabled`);
}

function selectFrameRange() {
  const start = parseInt(elements.frameStartInput?.value || 1);
  const end = parseInt(elements.frameEndInput?.value || state.totalFrames);
  
  if (start > end || start < 1 || end > state.totalFrames) {
    alert('Invalid frame range');
    return;
  }
  
  // Clear current selection first
  state.selectedFrames.clear();
  elements.frameGrid?.querySelectorAll('.frame-item.selected').forEach(item => {
    item.classList.remove('selected');
  });
  
  // Select frames in range
  for (let i = start; i <= end; i++) {
    state.selectedFrames.add(i);
    const frameItem = elements.frameGrid?.querySelector(`[data-index="${i}"]`);
    if (frameItem) frameItem.classList.add('selected');
  }
  
  updateSelectionButtons();
}

function selectAllFrames() {
  // Clear current selection first
  state.selectedFrames.clear();
  elements.frameGrid?.querySelectorAll('.frame-item.selected').forEach(item => {
    item.classList.remove('selected');
  });
  
  // Select all frames
  for (let i = 1; i <= state.totalFrames; i++) {
    state.selectedFrames.add(i);
    const frameItem = elements.frameGrid?.querySelector(`[data-index="${i}"]`);
    if (frameItem) frameItem.classList.add('selected');
  }
  
  updateSelectionButtons();
}

async function reprocessSelectedFrames() {
  if (state.selectedFrames.size === 0) return;
  await reprocessFrames(Array.from(state.selectedFrames));
}

async function reprocessFrames(frameIndices) {
  try {
    frameIndices.forEach(index => {
      const frameItem = elements.frameGrid?.querySelector(`[data-index="${index}"]`);
      if (frameItem) frameItem.classList.add('processing');
    });
    
    // Reprocessing always uses color key with replace all mode
    const bgMethod = 'color';
    const colorMode = 'replace';
    const bgColor = elements.reprocessBgHex?.value || '#00FF00';
    const tolerance = elements.reprocessTolerance?.value || 70;
    
    const response = await fetch('api/reprocess-frames', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        frames: frameIndices,
        bgMethod,
        colorMode,
        bgColor,
        tolerance,
        operationId: state.currentOperationId
      })
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Reprocess failed');
    }
    
    frameIndices.forEach(index => {
      const frameItem = elements.frameGrid?.querySelector(`[data-index="${index}"]`);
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
    
    frameIndices.forEach(index => {
      const frameItem = elements.frameGrid?.querySelector(`[data-index="${index}"]`);
      if (frameItem) frameItem.classList.remove('processing');
    });
  }
}

async function restoreSelectedFrames() {
  if (state.selectedFrames.size === 0) return;
  
  const frameIndices = Array.from(state.selectedFrames);
  
  try {
    frameIndices.forEach(index => {
      const frameItem = elements.frameGrid?.querySelector(`[data-index="${index}"]`);
      if (frameItem) frameItem.classList.add('processing');
    });
    
    const response = await fetch('api/restore-frames', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        frames: frameIndices,
        operationId: state.currentOperationId
      })
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Restore failed');
    }
    
    frameIndices.forEach(index => {
      const frameItem = elements.frameGrid?.querySelector(`[data-index="${index}"]`);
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
    
    frameIndices.forEach(index => {
      const frameItem = elements.frameGrid?.querySelector(`[data-index="${index}"]`);
      if (frameItem) frameItem.classList.remove('processing');
    });
  }
}

// Generate spritesheet and move to step 4
async function regenerateSpritesheet() {
  try {
    if (elements.generateSpritesheetBtn) {
      elements.generateSpritesheetBtn.disabled = true;
      elements.generateSpritesheetBtn.textContent = 'Generating...';
    }
    
    const outputName = elements.outputNameInput?.value.trim() || 'spritesheet';
    const disabledFrames = Array.from(state.disabledFrames);
    
    const response = await fetch('api/regenerate-sprite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ outputName, operationId: state.currentOperationId, disabledFrames })
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Regeneration failed');
    }
    
    // Move to step 4
    Stepper.next('process');
    
    // Show canvas section
    if (elements.canvasSection) elements.canvasSection.classList.remove('hidden');
    
    await displayAnimation(data.spritesheetPath, data.metadataPath);
    
  } catch (error) {
    console.error('Error regenerating sprite:', error);
    addStatusMessage(`Error: ${error.message}`);
  } finally {
    if (elements.generateSpritesheetBtn) {
      elements.generateSpritesheetBtn.disabled = false;
      elements.generateSpritesheetBtn.textContent = 'Generate Sprite Sheet →';
    }
  }
}

// Regenerate spritesheet (called from frame editor when user wants to regenerate)
async function regenerateSpriteSheet() {
  try {
    const outputName = elements.outputNameInput?.value.trim() || 'spritesheet';
    const disabledFrames = Array.from(state.disabledFrames);
    
    const response = await fetch('api/regenerate-sprite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ outputName, operationId: state.currentOperationId, disabledFrames })
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Regeneration failed');
    }
    
    await displayAnimation(data.spritesheetPath, data.metadataPath);
    addStatusMessage('Sprite sheet regenerated');
    
  } catch (error) {
    console.error('Error regenerating sprite:', error);
    addStatusMessage(`Error: ${error.message}`);
  }
}

// ========== Crop Controls ==========
function setupCropControls() {
  if (elements.autoCropBtn) {
    elements.autoCropBtn.addEventListener('click', autoCropFrames);
  }
  if (elements.undoCropBtn) {
    elements.undoCropBtn.addEventListener('click', undoCrop);
  }
}

async function checkCropStatus() {
  if (!state.currentOperationId) return;
  
  try {
    const response = await fetch(`api/crop-status/${state.currentOperationId}`);
    const data = await response.json();
    updateCropUI(data.hasCropped);
  } catch (error) {
    console.error('Error checking crop status:', error);
  }
}

function updateCropUI(hasCropped) {
  if (elements.cropIndicator) {
    elements.cropIndicator.textContent = hasCropped ? '●' : '○';
    elements.cropIndicator.className = 'crop-indicator ' + (hasCropped ? 'cropped' : 'not-cropped');
  }
  if (elements.cropStatusText) {
    elements.cropStatusText.textContent = hasCropped ? 'Cropped' : 'Not cropped';
  }
  if (elements.undoCropBtn) {
    elements.undoCropBtn.classList.toggle('hidden', !hasCropped);
  }
  if (elements.autoCropBtn) {
    elements.autoCropBtn.textContent = hasCropped ? '✂️ Re-Crop' : '✂️ Auto-Crop';
  }
}

async function autoCropFrames() {
  if (!state.currentOperationId) {
    addStatusMessage('❌ No project loaded');
    return;
  }
  
  try {
    if (elements.autoCropBtn) {
      elements.autoCropBtn.disabled = true;
      elements.autoCropBtn.textContent = '⏳ Cropping...';
    }
    addStatusMessage('✂️ Auto-cropping frames...');
    
    const response = await fetch('api/auto-crop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operationId: state.currentOperationId })
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Auto-crop failed');
    }
    
    if (data.cropped) {
      addStatusMessage(`✓ Frames cropped: ${data.boundingBox.width}x${data.boundingBox.height} (${data.savings}% smaller)`);
      updateCropUI(true);
      await loadFrameEditor();
    } else {
      addStatusMessage('ℹ️ No cropping needed');
    }
    
  } catch (error) {
    console.error('Error auto-cropping:', error);
    addStatusMessage(`❌ Error: ${error.message}`);
  } finally {
    if (elements.autoCropBtn) {
      elements.autoCropBtn.disabled = false;
      elements.autoCropBtn.textContent = '✂️ Auto-Crop';
    }
    await checkCropStatus();
  }
}

async function undoCrop() {
  if (!state.currentOperationId) return;
  
  try {
    if (elements.undoCropBtn) {
      elements.undoCropBtn.disabled = true;
      elements.undoCropBtn.textContent = '⏳ Undoing...';
    }
    addStatusMessage('↩️ Undoing crop...');
    
    const response = await fetch('api/undo-crop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operationId: state.currentOperationId })
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Undo crop failed');
    }
    
    addStatusMessage('✓ Crop undone');
    updateCropUI(false);
    await loadFrameEditor();
    
  } catch (error) {
    console.error('Error undoing crop:', error);
    addStatusMessage(`❌ Error: ${error.message}`);
  } finally {
    if (elements.undoCropBtn) {
      elements.undoCropBtn.disabled = false;
      elements.undoCropBtn.textContent = '↩️ Undo Crop';
    }
  }
}

// ========== Projects Page ==========
function setupProjectsPage() {
  if (elements.projectsStatusFilter) {
    elements.projectsStatusFilter.addEventListener('change', loadProjects);
  }
  
  if (elements.projectsSort) {
    elements.projectsSort.addEventListener('change', loadProjects);
  }
  
  if (elements.refreshProjectsBtn) {
    elements.refreshProjectsBtn.addEventListener('click', loadProjects);
  }
}

async function loadProjects() {
  if (!elements.projectsGrid) return;
  
  elements.projectsGrid.innerHTML = '<p class="loading-text">Loading projects...</p>';
  
  try {
    // Include user ID in request for user-specific mode
    const url = `api/projects?userId=${encodeURIComponent(state.userId)}`;
    const response = await fetch(url, {
      headers: {
        'X-User-Id': state.userId
      }
    });
    const data = await response.json();
    
    if (!data.projects || data.projects.length === 0) {
      elements.projectsGrid.innerHTML = `
        <div class="no-projects" style="grid-column: 1 / -1;">
          <p>No projects yet.</p>
          <p>Process a video or generate an animation to create your first project!</p>
        </div>
      `;
      return;
    }
    
    state.projects = data.projects;
    
    // Filter
    const statusFilter = elements.projectsStatusFilter?.value || 'all';
    let filtered = statusFilter === 'all' 
      ? data.projects 
      : data.projects.filter(p => p.status === statusFilter);
    
    // Sort
    const sortBy = elements.projectsSort?.value || 'newest';
    filtered.sort((a, b) => {
      const dateA = new Date(a.updatedAt || a.createdAt);
      const dateB = new Date(b.updatedAt || b.createdAt);
      
      if (sortBy === 'newest') return dateB - dateA;
      if (sortBy === 'oldest') return dateA - dateB;
      if (sortBy === 'name') return (a.name || '').localeCompare(b.name || '');
      return 0;
    });
    
    elements.projectsGrid.innerHTML = '';
    
    filtered.forEach(project => {
      const card = createProjectCard(project);
      elements.projectsGrid.appendChild(card);
    });
    
  } catch (error) {
    console.error('Error loading projects:', error);
    elements.projectsGrid.innerHTML = '<p class="loading-text">Error loading projects</p>';
  }
}

function createProjectCard(project) {
  const card = document.createElement('div');
  card.className = 'project-card';
  card.dataset.projectId = project.id;
  
  const timeAgo = formatTimeAgo(project.updatedAt || project.createdAt);
  
  const statusMap = {
    'completed': { text: '✓ Completed', class: 'completed' },
    'frames_ready': { text: '⏸ Ready for Review', class: 'frames_ready' },
    'processing': { text: '⏳ Processing', class: 'processing' },
    'error': { text: '❌ Error', class: 'error' }
  };
  const status = statusMap[project.status] || { text: project.status, class: '' };
  
  card.innerHTML = `
    <div class="project-card-thumb">
      ${project.thumbnail 
        ? `<img src="${project.thumbnail}" alt="Project thumbnail">`
        : '<span class="no-thumb">🎬</span>'
      }
    </div>
    <div class="project-card-body">
      <div class="project-card-name" title="${project.name || 'Untitled'}">${project.name || 'Untitled'}</div>
      <div class="project-card-meta">${project.frameCount || 0} frames • ${timeAgo}</div>
      <div class="project-card-status ${status.class}">${status.text}</div>
    </div>
    <div class="project-card-actions">
      <button class="btn-primary load-btn">Load</button>
      <button class="btn-danger delete-btn">🗑️</button>
    </div>
  `;
  
  card.querySelector('.load-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    loadProject(project.id);
  });
  
  card.querySelector('.delete-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    showDeleteModal(project);
  });
  
  card.addEventListener('click', () => loadProject(project.id));
  
  return card;
}

async function loadProject(projectId) {
  try {
    addStatusMessage('📂 Loading project...');
    
    const response = await fetch(`api/projects/${projectId}/load`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-User-Id': state.userId
      }
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Failed to load project');
    }
    
    state.currentOperationId = projectId;
    saveOperationState();
    
    const project = data.project;
    
    // Navigate to appropriate page
    Router.go('/process');
    
    // Wait for page to render
    await new Promise(resolve => setTimeout(resolve, 100));
    
    // Determine step based on project status
    let targetStep = 3;
    if (project.status === 'frames_ready') {
      targetStep = 2;
    } else if (project.status === 'completed') {
      targetStep = 3;
    } else if (project.status === 'processing') {
      targetStep = 2;
    }
    
    Stepper.goTo('process', targetStep);
    
    if (project.status === 'completed') {
      addStatusMessage(`✓ Loaded: ${project.name}`);
      state.currentMetadata = project.metadata;
      await displayAnimation(project.spritesheetPath, project.metadataPath);
      
      if (elements.progressSection) elements.progressSection.classList.add('hidden');
      if (elements.bgRemovalProgress) elements.bgRemovalProgress.classList.add('hidden');
      if (elements.frameEditorSection) elements.frameEditorSection.classList.remove('hidden');
      if (elements.canvasSection) elements.canvasSection.classList.remove('hidden');
      
      loadFrameEditor(project.frameCount || 0);
      
    } else if (project.status === 'frames_ready') {
      addStatusMessage(`✓ Loaded: ${project.name} (ready for review)`);
      showFrameReview(project.frameCount, project.detectedBgColor);
      
    } else if (project.status === 'processing') {
      addStatusMessage(`✓ Loaded: ${project.name} (still processing)`);
      pollStatus();
    }
    
  } catch (error) {
    console.error('Error loading project:', error);
    addStatusMessage(`❌ Error: ${error.message}`);
  }
}

// ========== Start New Project Button ==========
function setupStartNewButton() {
  // Get all start new project button instances
  const startNewBtns = document.querySelectorAll('.start-new-btn');
  
  startNewBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      // Confirm if user has an active project
      if (state.currentOperationId) {
        const confirmed = confirm('Start a new project? Your current progress will be saved in the Projects page, but you\'ll start fresh.');
        if (!confirmed) return;
      }
      
      // Clear state and navigate to home or process page
      clearOperationState();
      state.currentOperationId = null;
      state.currentMetadata = null;
      state.selectedFrames.clear();
      state.disabledFrames.clear();
      
      // Reset both process and generate pages
      if (state.currentMode === 'generate') {
        resetGeneratePage();
        Router.go('/generate');
        Stepper.goTo('generate', 1);
      } else {
        resetProcessPage();
        Router.go('/process');
        Stepper.goTo('process', 1);
      }
      
      updateStartNewButtonVisibility();
    });
  });
}

function updateStartNewButtonVisibility() {
  const startNewBtns = document.querySelectorAll('.start-new-btn');
  
  // Show button when:
  // 1. We're on process or generate page (not home or projects)
  // 2. We have an active operation or are past step 1
  const showButton = (
    (state.currentPage === 'process' || state.currentPage === 'generate') &&
    (state.currentOperationId || state.processStep > 1 || state.generateStep > 1)
  );
  
  startNewBtns.forEach(btn => {
    btn.classList.toggle('hidden', !showButton);
  });
}

// ========== Delete Modal ==========
function setupDeleteModal() {
  if (elements.cancelDeleteBtn) {
    elements.cancelDeleteBtn.addEventListener('click', () => {
      elements.deleteModal?.classList.add('hidden');
      state.projectToDelete = null;
    });
  }
  
  if (elements.confirmDeleteBtn) {
    elements.confirmDeleteBtn.addEventListener('click', () => {
      if (state.projectToDelete) {
        deleteProject(state.projectToDelete);
      }
    });
  }
}

function showDeleteModal(project) {
  state.projectToDelete = project.id;
  if (elements.deleteProjectName) {
    elements.deleteProjectName.textContent = `"${project.name || 'Untitled'}"`;
  }
  elements.deleteModal?.classList.remove('hidden');
}

async function deleteProject(projectId) {
  try {
    if (elements.confirmDeleteBtn) {
      elements.confirmDeleteBtn.disabled = true;
      elements.confirmDeleteBtn.textContent = 'Deleting...';
    }
    
    const url = `api/projects/${projectId}?userId=${encodeURIComponent(state.userId)}`;
    const response = await fetch(url, {
      method: 'DELETE',
      headers: {
        'X-User-Id': state.userId
      }
    });
    
    if (!response.ok) {
      throw new Error('Failed to delete project');
    }
    
    if (state.currentOperationId === projectId) {
      clearOperationState();
      state.currentOperationId = null;
    }
    
    await loadProjects();
    loadRecentProjectsDropdown();
    
    addStatusMessage('🗑️ Project deleted');
    
  } catch (error) {
    console.error('Error deleting project:', error);
    addStatusMessage(`❌ Error: ${error.message}`);
  } finally {
    elements.deleteModal?.classList.add('hidden');
    if (elements.confirmDeleteBtn) {
      elements.confirmDeleteBtn.disabled = false;
      elements.confirmDeleteBtn.textContent = 'Delete';
    }
    state.projectToDelete = null;
  }
}

// ========== Recent Projects Dropdown ==========
function setupRecentProjectsDropdown() {
  if (elements.recentProjectsToggle) {
    elements.recentProjectsToggle.addEventListener('click', () => {
      elements.recentProjectsToggle.classList.toggle('open');
      elements.recentProjectsMenu?.classList.toggle('hidden');
    });
    
    // Close on outside click
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.recent-projects-dropdown')) {
        elements.recentProjectsToggle?.classList.remove('open');
        elements.recentProjectsMenu?.classList.add('hidden');
      }
    });
  }
}

async function loadRecentProjectsDropdown() {
  if (!elements.recentProjectsList) return;
  
  try {
    const url = `api/projects?userId=${encodeURIComponent(state.userId)}`;
    const response = await fetch(url, {
      headers: {
        'X-User-Id': state.userId
      }
    });
    const data = await response.json();
    
    if (!data.projects || data.projects.length === 0) {
      elements.recentProjectsList.innerHTML = '<p class="dropdown-empty">No recent projects</p>';
      return;
    }
    
    // Get 5 most recent
    const recent = data.projects
      .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt))
      .slice(0, 5);
    
    elements.recentProjectsList.innerHTML = '';
    
    recent.forEach(project => {
      const item = document.createElement('div');
      item.className = 'dropdown-item';
      item.innerHTML = `
        <div class="dropdown-item-thumb">
          ${project.thumbnail 
            ? `<img src="${project.thumbnail}" alt="">`
            : '🎬'
          }
        </div>
        <div class="dropdown-item-info">
          <div class="dropdown-item-name">${project.name || 'Untitled'}</div>
          <div class="dropdown-item-meta">${formatTimeAgo(project.updatedAt || project.createdAt)}</div>
        </div>
      `;
      
      item.addEventListener('click', () => {
        elements.recentProjectsMenu?.classList.add('hidden');
        elements.recentProjectsToggle?.classList.remove('open');
        loadProject(project.id);
      });
      
      elements.recentProjectsList.appendChild(item);
    });
    
  } catch (error) {
    console.error('Error loading recent projects:', error);
  }
}

async function loadHomeRecentProjects() {
  if (!elements.homeRecentList) return;

  try {
    const url = `api/projects?userId=${encodeURIComponent(state.userId)}`;
    const response = await fetch(url, {
      headers: {
        'X-User-Id': state.userId
      }
    });
    const data = await response.json();

    if (!data.projects || data.projects.length === 0) {
      // No projects exist, redirect to process page to start new project
      console.log('No projects found, redirecting to process page');
      window.location.hash = '#/process';
      return;
    }
    
    const recent = data.projects
      .filter(p => p.status === 'completed')
      .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt))
      .slice(0, 3);

    if (recent.length === 0) {
      // No completed projects, redirect to process page to start new project
      console.log('No completed projects found, redirecting to process page');
      window.location.hash = '#/process';
      return;
    }
    
    elements.homeRecentList.innerHTML = '';
    
    recent.forEach(project => {
      const item = document.createElement('a');
      item.className = 'home-recent-item';
      item.href = '#';
      item.innerHTML = `
        <div class="dropdown-item-thumb">
          ${project.thumbnail 
            ? `<img src="${project.thumbnail}" alt="">`
            : '🎬'
          }
        </div>
        <div class="dropdown-item-info">
          <div class="dropdown-item-name">${project.name || 'Untitled'}</div>
          <div class="dropdown-item-meta">${project.frameCount || 0} frames • ${formatTimeAgo(project.updatedAt || project.createdAt)}</div>
        </div>
      `;
      
      item.addEventListener('click', (e) => {
        e.preventDefault();
        loadProject(project.id);
      });
      
      elements.homeRecentList.appendChild(item);
    });
    
  } catch (error) {
    console.error('Error loading home recent projects:', error);
    elements.homeRecentList.innerHTML = '<p class="dropdown-empty">Error loading projects</p>';
  }
}

// ========== API Key Check ==========
async function checkApiKeyConfiguration() {
  try {
    const response = await fetch('api/check-api-key');
    const data = await response.json();
    
    if (!data.valid) {
      showApiKeyWarning(data.message, data.error);
    } else {
      hideApiKeyWarning();
    }
  } catch (error) {
    console.error('Error checking API key:', error);
    showApiKeyWarning('Unable to verify API key configuration.', 'Connection error');
  }
}

function showApiKeyWarning(message, error) {
  if (elements.apiKeyWarning && elements.apiKeyMessage) {
    elements.apiKeyMessage.textContent = message;
    elements.apiKeyWarning.classList.remove('hidden');
    
    if (error && error.includes('not configured')) {
      elements.apiKeyWarning.classList.add('error');
    } else {
      elements.apiKeyWarning.classList.remove('error');
    }
  }
}

function hideApiKeyWarning() {
  if (elements.apiKeyWarning) {
    elements.apiKeyWarning.classList.add('hidden');
    elements.apiKeyWarning.classList.remove('error');
  }
}

// ========== Utility Functions ==========
function getBgRemovalMethod(mode) {
  const name = mode === 'generate' ? 'gen-bg-method' : 'bg-method';
  const selectedRadio = document.querySelector(`input[name="${name}"]:checked`);
  return selectedRadio ? selectedRadio.value : 'color';
}

function getColorMode(mode) {
  const name = mode === 'generate' ? 'gen-color-mode' : 'color-mode';
  const selectedRadio = document.querySelector(`input[name="${name}"]:checked`);
  return selectedRadio ? selectedRadio.value : 'replace';
}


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

function updateProgress(percent, text) {
  if (elements.progressFill) elements.progressFill.style.width = `${percent}%`;
  if (elements.progressText) elements.progressText.textContent = text;
}

function addStatusMessage(message) {
  if (!elements.statusMessages) return;
  
  const messageEl = document.createElement('div');
  messageEl.className = 'status-message';
  messageEl.textContent = `${new Date().toLocaleTimeString()} - ${message}`;
  elements.statusMessages.appendChild(messageEl);
  elements.statusMessages.scrollTop = elements.statusMessages.scrollHeight;
}

function showCancelButton(show = true) {
  if (elements.cancelBtn) {
    elements.cancelBtn.classList.toggle('hidden', !show);
    elements.cancelBtn.disabled = false;
    elements.cancelBtn.textContent = '⏹️ Cancel Processing';
  }
}

async function cancelOperation() {
  if (!state.currentOperationId) {
    addStatusMessage('⚠️ No operation to cancel');
    return;
  }
  
  try {
    if (elements.cancelBtn) {
      elements.cancelBtn.disabled = true;
      elements.cancelBtn.textContent = '⏹️ Cancelling...';
    }
    
    const response = await fetch(`api/cancel/${state.currentOperationId}`, {
      method: 'POST'
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Failed to cancel');
    }
    
    addStatusMessage('⏹️ Operation cancelled');
    clearOperationState();
    showCancelButton(false);
    loadProjects();
    
  } catch (error) {
    console.error('Error cancelling operation:', error);
    addStatusMessage(`⚠️ ${error.message}`);
    if (elements.cancelBtn) {
      elements.cancelBtn.disabled = false;
      elements.cancelBtn.textContent = '⏹️ Cancel Processing';
    }
  }
}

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

// ========== State Persistence ==========
function saveOperationState() {
  if (!state.currentOperationId) return;
  const stateToSave = {
    operationId: state.currentOperationId,
    mode: state.currentMode || 'process',
    timestamp: Date.now()
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(stateToSave));
  console.log(`💾 Saved state: ${stateToSave.operationId} (${stateToSave.mode})`);
}

function clearOperationState() {
  localStorage.removeItem(STORAGE_KEY);
}

async function restoreSavedState() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!saved) return;
  
  try {
    const savedState = JSON.parse(saved);
    
    if (Date.now() - savedState.timestamp > STATE_EXPIRY_MS) {
      clearOperationState();
      return;
    }
    
    state.currentOperationId = savedState.operationId;
    state.currentMode = savedState.mode || 'process';
    
    console.log(`🔄 Restoring saved state: ${state.currentOperationId} (${state.currentMode})`);
    
    // Check status
    const response = await fetch(`api/status/${state.currentOperationId}`);
    
    if (!response.ok) {
      console.log('❌ Project not found, clearing state');
      clearOperationState();
      return;
    }
    
    const data = await response.json();
    console.log(`📊 Project status: ${data.status}`);
    
    // Navigate to appropriate page
    Router.go(state.currentMode === 'generate' ? '/generate' : '/process');
    
    await new Promise(resolve => setTimeout(resolve, 100));
    
    // Map status to correct step for each mode
    if (data.status === 'completed') {
      // Step 4: Preview & Export (final step)
      const targetStep = 4;
      Stepper.goTo(state.currentMode === 'generate' ? 'generate' : 'process', targetStep);
      state.currentMetadata = data.metadata;
      
      if (state.currentMode === 'generate') {
        await displayAnimationGenerate(data.spritesheetPath, data.metadataPath);
        if (elements.genProgressSection) elements.genProgressSection.classList.add('hidden');
        if (elements.genCanvasSection) elements.genCanvasSection.classList.remove('hidden');
        loadFrameEditorGenerate(data.frameCount || state.currentMetadata?.frames?.length || 0);
      } else {
        await displayAnimation(data.spritesheetPath, data.metadataPath);
        if (elements.progressSection) elements.progressSection.classList.add('hidden');
        if (elements.bgRemovalProgress) elements.bgRemovalProgress.classList.add('hidden');
        if (elements.canvasSection) elements.canvasSection.classList.remove('hidden');
        loadFrameEditor(data.frameCount || state.currentMetadata?.frames?.length || 0);
      }
      
      // Keep state for this completed project so user can continue working
      updateStartNewButtonVisibility();
      // clearOperationState();
      
    } else if (data.status === 'frames_ready') {
      // Step 2 for process mode: Review Frames
      // Step 4 for generate mode: includes frame review
      const targetStep = state.currentMode === 'generate' ? 4 : 2;
      Stepper.goTo(state.currentMode === 'generate' ? 'generate' : 'process', targetStep);
      
      if (state.currentMode === 'generate') {
        showFrameReviewGenerate(data.frameCount, data.detectedBgColor);
      } else {
        showFrameReview(data.frameCount, data.detectedBgColor);
      }
      
      updateStartNewButtonVisibility();
      
    } else if (data.status === 'processing' || data.status === 'extracting_frames' || data.status === 'video_ready') {
      // Step 2: Show progress section
      const targetStep = state.currentMode === 'generate' ? 4 : 2;
      Stepper.goTo(state.currentMode === 'generate' ? 'generate' : 'process', targetStep);
      
      if (state.currentMode === 'generate') {
        addGenStatus('⏳ Resuming processing...');
        pollStatusGenerate();
      } else {
        addStatusMessage('⏳ Resuming processing...');
        pollStatus();
      }
      
      updateStartNewButtonVisibility();
      
    } else if (data.status === 'removing_backgrounds' || data.status === 'generating_sprite') {
      // Step 3: Background removal or sprite generation in progress
      const targetStep = state.currentMode === 'generate' ? 4 : 3;
      Stepper.goTo(state.currentMode === 'generate' ? 'generate' : 'process', targetStep);
      
      if (state.currentMode === 'generate') {
        if (elements.genProgressSection) elements.genProgressSection.classList.remove('hidden');
        addGenStatus('⏳ Resuming background removal...');
        pollStatusGenerate();
      } else {
        if (elements.bgRemovalProgress) elements.bgRemovalProgress.classList.remove('hidden');
        if (elements.frameEditorSection) elements.frameEditorSection.classList.add('hidden');
        addStatusMessage('⏳ Resuming background removal...');
        pollStatus();
      }
      
      updateStartNewButtonVisibility();
    }
    
  } catch (error) {
    console.error('Error restoring state:', error);
    clearOperationState();
  }
}

// ========== Initialize ==========
document.addEventListener('DOMContentLoaded', init);
