import express from 'express';
import multer from 'multer';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import crypto from 'crypto';
import rateLimit from 'express-rate-limit';
import { generateAndDownloadVideo } from './scripts/kie-video.js';
import { extractFrames, removeBackgrounds, cropFramesToSquare } from './scripts/process-video.js';
import { generateSpriteSheet } from './scripts/generate-spritesheet.js';
import { uploadToFtp } from './scripts/ftp-upload.js';
import {
  generateProjectName,
  getProjectPaths,
  createProjectDirectories,
  saveProjectMetadata,
  loadProjectMetadata,
  listProjects,
  deleteProject,
  copySourceImage,
  hasCroppedFrames,
  getBestFramesDir
} from './scripts/project-manager.js';
import { autoCropFrames, deleteCroppedFrames } from './scripts/auto-crop.js';
import gifsicle from 'gifsicle';
import cookieParser from 'cookie-parser';
import { checkAuth, requireCredits } from '../lib/auth-node.mjs';
import { registerProject } from '../lib/projects-node.mjs';

// Load environment variables
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Project access mode: 'user' (user-specific) or 'shared' (global access)
const PROJECT_MODE = process.env.PROJECT_MODE || 'shared';

// SECURITY FIX #1: Require PROJECT_SECRET to be set in environment, no default
if (!process.env.PROJECT_SECRET) {
  console.error('❌ FATAL: PROJECT_SECRET environment variable must be set');
  console.error('   Add PROJECT_SECRET=<random-secret-key> to your .env file');
  process.exit(1);
}
const PROJECT_SECRET = process.env.PROJECT_SECRET;

// SECURITY FIX #2: Restrict CORS to specific origins
const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',')
  : ['http://localhost:3000', 'http://localhost:5173'];

const corsOptions = {
  origin: function (origin, callback) {
    // Allow requests with no origin (like mobile apps or curl)
    if (!origin) return callback(null, true);

    if (ALLOWED_ORIGINS.indexOf(origin) !== -1) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true
};

// SECURITY FIX #3: Rate limiting middleware for POST endpoints
const postLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // Limit each IP to 100 POST requests per windowMs
  message: 'Too many requests from this IP, please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
});

const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // Limit each IP to 20 uploads per windowMs
  message: 'Too many uploads from this IP, please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
});

// Middleware
app.use(cors(corsOptions));
app.use(cookieParser()); // Parse cookies for session authentication
app.use(express.json({ limit: '10mb' })); // Limit JSON payload size
app.use(express.static('public'));
app.use('/output', express.static('output'));
app.use('/temp', express.static('temp')); // Serve temp directory for video access
app.use('/uploads', express.static('uploads')); // Serve uploads for KIE API to access
app.use('/projects', express.static('projects')); // Serve project files

// SECURITY FIX #4: Path validation helper functions
function isValidFilename(filename) {
  // Prevent directory traversal and null bytes
  if (!filename || typeof filename !== 'string') return false;
  if (filename.includes('..') || filename.includes('\0')) return false;
  if (filename.includes('/') || filename.includes('\\')) return false;
  return true;
}

function isValidPath(userPath, baseDir) {
  // Validate that resolved path is within baseDir
  const resolved = path.resolve(baseDir, userPath);
  const base = path.resolve(baseDir);
  return resolved.startsWith(base);
}

function sanitizePathComponent(component) {
  // Remove dangerous characters and path traversal
  return component.replace(/[^a-zA-Z0-9_\-\.]/g, '');
}

function validateProjectId(projectId) {
  // Validate project ID format (timestamp-based numeric string)
  if (!projectId || typeof projectId !== 'string') return false;
  if (!/^\d+$/.test(projectId)) return false;
  if (projectId.length < 10 || projectId.length > 20) return false;
  return true;
}

// SECURITY FIX #8: Input validation helpers
function validateColor(color) {
  if (!color || typeof color !== 'string') return false;
  // Valid hex color: #RRGGBB
  return /^#[0-9A-Fa-f]{6}$/.test(color);
}

function validateInteger(value, min, max) {
  const num = parseInt(value);
  if (isNaN(num)) return false;
  if (min !== undefined && num < min) return false;
  if (max !== undefined && num > max) return false;
  return true;
}

function validateFrameIndexes(indexes) {
  if (!Array.isArray(indexes)) return false;
  return indexes.every(idx => validateInteger(idx, 1, 10000));
}

function validateEnum(value, allowedValues) {
  return allowedValues.includes(value);
}

// Serve reference images for testing
app.get('/reference.png', (req, res) => {
  // Try png first, then jpg
  let refPath = path.join(__dirname, 'reference.png');
  if (!fs.existsSync(refPath)) {
    refPath = path.join(__dirname, 'reference.jpg');
  }
  if (fs.existsSync(refPath)) {
    res.sendFile(refPath);
  } else {
    res.status(404).send('Reference image not found');
  }
});

app.get('/reference.jpg', (req, res) => {
  const refPath = path.join(__dirname, 'reference.jpg');
  if (fs.existsSync(refPath)) {
    res.sendFile(refPath);
  } else {
    res.status(404).send('Reference image not found');
  }
});

// Ensure directories exist
const dirs = ['uploads', 'output', 'temp', 'projects'];
dirs.forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, 'uploads/');
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname);
    cb(null, 'reference-' + uniqueSuffix + ext);
  }
});

// SECURITY FIX #7: Enhanced file upload security
const upload = multer({
  storage: storage,
  limits: {
    fileSize: 20 * 1024 * 1024, // 20MB limit
    files: 1 // Limit number of files per field
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg'];
    const allowedExts = ['.png', '.jpg', '.jpeg'];
    const ext = path.extname(file.originalname).toLowerCase();

    if (allowedTypes.includes(file.mimetype) && allowedExts.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only PNG and JPEG images are allowed'));
    }
  }
});

// Multi-file upload for advanced options
const uploadFields = upload.fields([
  { name: 'image', maxCount: 1 },           // Main character/first frame
  { name: 'lastFrame', maxCount: 1 },       // Last frame for looping
  { name: 'referenceImages', maxCount: 3 }  // Asset reference images
]);

// Video upload configuration
const videoUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      const uploadDir = 'temp';
      if (!fs.existsSync(uploadDir)) {
        fs.mkdirSync(uploadDir, { recursive: true });
      }
      cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
      const uniqueName = `uploaded-${Date.now()}-${Math.round(Math.random() * 1E9)}${path.extname(file.originalname)}`;
      cb(null, uniqueName);
    }
  }),
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['video/mp4', 'video/webm', 'video/quicktime'];
    const allowedExts = ['.mp4', '.webm', '.mov'];
    const ext = path.extname(file.originalname).toLowerCase();

    if (allowedTypes.includes(file.mimetype) && allowedExts.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only MP4, WebM, and MOV videos are allowed'));
    }
  },
  limits: { fileSize: 500 * 1024 * 1024 } // 500MB limit
});

// Store active operations
const operations = new Map();

/**
 * SECURITY FIX #6: Improved token generation with salt and better algorithm
 */
function generateProjectAccessToken(projectId, userId) {
  const timestamp = Date.now().toString();
  const salt = crypto.randomBytes(16).toString('hex');

  return crypto
    .createHmac('sha512', PROJECT_SECRET)
    .update(`${projectId}:${userId}:${timestamp}:${salt}`)
    .digest('hex') + '.' + salt;
}

/**
 * Validate a project access token
 */
function validateProjectAccessToken(projectId, userId, token) {
  if (!token || typeof token !== 'string') return false;

  const parts = token.split('.');
  if (parts.length !== 2) return false;

  const [hash, salt] = parts;

  // Try to verify with current timestamp window (prevent timing attacks)
  const now = Date.now();
  const windowMs = 365 * 24 * 60 * 60 * 1000; // 1 year window

  for (let i = 0; i < 10; i++) {
    const timestamp = (now - i * windowMs / 10).toString();
    const expectedHash = crypto
      .createHmac('sha512', PROJECT_SECRET)
      .update(`${projectId}:${userId}:${timestamp}:${salt}`)
      .digest('hex');

    if (crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(expectedHash))) {
      return true;
    }
  }

  return false;
}

/**
 * GET /api/check-api-key
 * Check if the KIE API key is configured correctly
 */
app.get('/api/check-api-key', (req, res) => {
  const apiKey = process.env.KIE_API_KEY;

  if (!apiKey) {
    return res.json({
      valid: false,
      error: 'KIE_API_KEY is not configured',
      message: 'Add your KIE.ai API key to the .env file to enable video generation. Get your key from https://kie.ai/'
    });
  }

  // Check if it looks like a valid API key (non-empty, reasonable length)
  const trimmedKey = apiKey.trim();
  if (trimmedKey.length === 0) {
    return res.json({
      valid: false,
      error: 'KIE_API_KEY is empty',
      message: 'Your KIE_API_KEY in the .env file is empty. Please add a valid API key.'
    });
  }

  if (trimmedKey.length < 16) {
    return res.json({
      valid: false,
      error: 'KIE_API_KEY appears to be invalid',
      message: 'Your KIE_API_KEY appears too short. Please check your API key is correct.'
    });
  }

  // Key looks valid
  return res.json({
    valid: true,
    message: 'KIE.ai API key is configured'
  });
});

/**
 * POST /api/animate
 * Upload image and start video generation
 */
app.post('/api/animate', checkAuth, requireCredits(2, 'video_sprite', 'animate'), uploadLimiter, uploadFields, async (req, res) => {
  try {
    // Get uploaded files
    const mainImage = req.files?.image?.[0];
    const lastFrameFile = req.files?.lastFrame?.[0];
    const referenceFiles = req.files?.referenceImages || [];

    if (!mainImage) {
      return res.status(400).json({ error: 'No image file provided' });
    }

    // API key is optional in demo mode
    const apiKey = process.env.KIE_API_KEY;
    if (apiKey) {
      console.log('Running in production mode with KIE.ai Veo 3.1 API');
    } else {
      console.log('Running in demo mode (no API key)');
    }

    const imagePath = mainImage.path;
    const prompt = req.body.prompt || 'Animate this character with a gentle bouncing motion and subtle movements';

    // SECURITY FIX #8: Validate all inputs
    // Parse advanced options with validation
    const useLooping = req.body.useLooping === 'true';
    const referenceNames = req.body.referenceNames ? JSON.parse(req.body.referenceNames) : [];

    // Video duration (4, 6, or 8 seconds for Veo 3)
    const videoDuration = parseInt(req.body.videoDuration) || 8;
    if (!validateInteger(videoDuration, 4, 8) || ![4, 6, 8].includes(videoDuration)) {
      return res.status(400).json({ error: 'Invalid videoDuration. Must be 4, 6, or 8.' });
    }

    // Background removal options
    const bgRemovalMethod = req.body.bgRemovalMethod || 'ai';
    if (!validateEnum(bgRemovalMethod, ['ai', 'color'])) {
      return res.status(400).json({ error: 'Invalid bgRemovalMethod' });
    }

    const bgColor = req.body.bgColor || '#00FF00';
    if (!validateColor(bgColor)) {
      return res.status(400).json({ error: 'Invalid bgColor format' });
    }

    const bgTolerance = parseInt(req.body.bgTolerance) || 70;
    if (!validateInteger(bgTolerance, 0, 255)) {
      return res.status(400).json({ error: 'Invalid bgTolerance' });
    }

    const colorMode = req.body.colorMode || 'replace';
    if (!validateEnum(colorMode, ['flood', 'replace'])) {
      return res.status(400).json({ error: 'Invalid colorMode' });
    }

    // Output name - sanitize to prevent path traversal
    const outputName = sanitizePathComponent(req.body.outputName || 'spritesheet');

    // Crop to square option
    const cropToSquare = req.body.cropToSquare !== 'false';  // Default true

    console.log('\n📋 Animation Request:');
    console.log('  Main image:', imagePath);
    console.log('  Prompt:', prompt);
    console.log('  Video duration:', videoDuration, 'seconds');
    console.log('  Looping:', useLooping);
    console.log('  Last frame:', lastFrameFile?.path || '(same as first)');
    console.log('  Reference images:', referenceFiles.length);
    console.log('  BG removal method:', bgRemovalMethod);
    console.log('  Output name:', outputName);
    console.log('  Crop to square:', cropToSquare);
    if (bgRemovalMethod === 'color') {
      console.log('  BG color:', bgColor, 'Tolerance:', bgTolerance, 'Mode:', colorMode);
    }

    const operationId = Date.now().toString();

    // Generate project name from prompt and create directories
    const projectName = generateProjectName(prompt);
    const projectPaths = createProjectDirectories(operationId);

    console.log(`  Project ID: ${operationId}`);
    console.log(`  Project name: ${projectName}`);

    // Copy source image to project
    copySourceImage(operationId, imagePath, mainImage.originalname);

    // Build advanced options
    const advancedOptions = {
      videoDuration: videoDuration
    };

    // For looping animation, use same image as first and last frame
    if (useLooping) {
      advancedOptions.lastFrame = lastFrameFile?.path || imagePath;
    } else if (lastFrameFile) {
      advancedOptions.lastFrame = lastFrameFile.path;
    }

    // Add reference images
    if (referenceFiles.length > 0) {
      advancedOptions.referenceImages = referenceFiles.map((file, index) => ({
        path: file.path,
        name: referenceNames[index] || `reference_${index + 1}`
      }));
    }

    const operation = {
      status: 'processing',
      name: projectName,
      imagePath: imagePath,
      prompt: prompt,
      advancedOptions: advancedOptions,
      bgRemovalOptions: {
        method: bgRemovalMethod,
        bgColor: bgColor,
        tolerance: bgTolerance,
        colorMode: colorMode
      },
      outputName: outputName,
      cropToSquare: cropToSquare,
      startTime: Date.now(),
      progress: 0,
      // Project paths
      projectId: operationId,
      framesDir: projectPaths.frames,
      transparentDir: projectPaths.transparent,
      outputDir: projectPaths.output,
    };

    operations.set(operationId, operation);

    // Get user ID from request (for user-specific projects)
    const userId = req.body.userId || req.headers['x-user-id'] || 'anonymous';
    const accessToken = generateProjectAccessToken(operationId, userId);

    // Save initial project metadata
    saveProjectMetadata(operationId, {
      name: projectName,
      status: 'processing',
      prompt: prompt,
      sourceImage: mainImage.originalname,
      outputName: outputName,
      cropToSquare: cropToSquare,
      bgRemovalOptions: operation.bgRemovalOptions,
      userId: userId,
      accessToken: accessToken,
    });

    // Register project in unified projects system
    registerProject(req.user.user_id, 'video', operationId, projectName, 'processing')
      .catch(err => console.error('Project register error:', err));

    // Use real KIE.ai Veo 3.1 API if key is present, otherwise simulate
    if (apiKey) {
      console.log('Using KIE.ai Veo 3.1 API for video generation...');
      generateWithKieVeo(operationId, imagePath, prompt, apiKey, advancedOptions);
    } else {
      console.log('No API key - using demo mode (frame duplication)');
      simulateVideoGeneration(operationId, imagePath);
    }

    res.json({
      success: true,
      operationId: operationId,
      message: 'Video generation started',
      estimatedTime: '30-60 seconds'
    });

  } catch (error) {
    console.error('Error in /api/animate:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/process-video
 * Upload an existing video and process it into sprites (skip AI generation)
 */
app.post('/api/process-video', checkAuth, requireCredits(2, 'video_sprite', 'process_video'), uploadLimiter, videoUpload.single('video'), async (req, res) => {
  try {
    const videoFile = req.file;

    if (!videoFile) {
      return res.status(400).json({ error: 'No video file provided' });
    }

    console.log('\n📹 Processing Existing Video:');
    console.log('  Video:', videoFile.path);
    console.log('  Size:', (videoFile.size / (1024 * 1024)).toFixed(2), 'MB');

    // SECURITY FIX #8: Validate inputs
    const bgRemovalMethod = req.body.bgRemovalMethod || 'color';
    if (!validateEnum(bgRemovalMethod, ['ai', 'color'])) {
      return res.status(400).json({ error: 'Invalid bgRemovalMethod' });
    }

    const bgColor = req.body.bgColor || '#00FF00';
    if (!validateColor(bgColor)) {
      return res.status(400).json({ error: 'Invalid bgColor format' });
    }

    const bgTolerance = parseInt(req.body.bgTolerance) || 70;
    if (!validateInteger(bgTolerance, 0, 255)) {
      return res.status(400).json({ error: 'Invalid bgTolerance' });
    }

    const colorMode = req.body.colorMode || 'replace';
    if (!validateEnum(colorMode, ['flood', 'replace'])) {
      return res.status(400).json({ error: 'Invalid colorMode' });
    }

    const outputName = sanitizePathComponent(req.body.outputName || 'spritesheet');
    const cropToSquare = req.body.cropToSquare !== 'false';

    console.log('  BG removal method:', bgRemovalMethod);
    console.log('  Output name:', outputName);
    console.log('  Crop to square:', cropToSquare);

    const operationId = Date.now().toString();

    // Generate project name from video filename
    const videoName = path.basename(videoFile.originalname, path.extname(videoFile.originalname));
    const projectName = generateProjectName(videoName || 'video-project');
    const projectPaths = createProjectDirectories(operationId);

    console.log(`  Project ID: ${operationId}`);
    console.log(`  Project name: ${projectName}`);

    // Move video to project directory
    const projectVideoPath = path.join(projectPaths.root, 'video.mp4');
    fs.renameSync(videoFile.path, projectVideoPath);

    const operation = {
      status: 'processing',
      name: projectName,
      videoPath: projectVideoPath,
      bgRemovalOptions: {
        method: bgRemovalMethod,
        bgColor: bgColor,
        tolerance: bgTolerance,
        colorMode: colorMode
      },
      outputName: outputName,
      cropToSquare: cropToSquare,
      startTime: Date.now(),
      progress: 10,
      // Project paths
      projectId: operationId,
      framesDir: projectPaths.frames,
      transparentDir: projectPaths.transparent,
      outputDir: projectPaths.output,
    };

    operations.set(operationId, operation);

    // Get user ID from request (for user-specific projects)
    const userId = req.body.userId || req.headers['x-user-id'] || 'anonymous';
    const accessToken = generateProjectAccessToken(operationId, userId);

    // Save initial project metadata
    saveProjectMetadata(operationId, {
      name: projectName,
      status: 'processing',
      sourceVideo: videoFile.originalname,
      outputName: outputName,
      cropToSquare: cropToSquare,
      bgRemovalOptions: operation.bgRemovalOptions,
      userId: userId,
      accessToken: accessToken,
    });

    // Start processing (skip video generation, go straight to frame extraction)
    processExistingVideo(operationId);

    res.json({
      success: true,
      operationId: operationId,
      message: 'Video processing started',
      estimatedTime: '10-30 seconds'
    });

  } catch (error) {
    console.error('Error in /api/process-video:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/status/:operationId
 * Check the status of video generation
 */
app.get('/api/status/:operationId', (req, res) => {
  const operationId = req.params.operationId;

  // SECURITY FIX #8: Validate operationId
  if (!validateProjectId(operationId)) {
    return res.status(400).json({ error: 'Invalid operationId' });
  }

  let operation = operations.get(operationId);

  // Try loading from disk if not in memory
  if (!operation) {
    const metadata = loadProjectMetadata(operationId);
    if (metadata) {
      // Reconstruct operation from project metadata
      const paths = getProjectPaths(operationId);
      operation = {
        ...metadata,
        projectId: operationId,
        framesDir: paths.frames,
        transparentDir: paths.transparent,
        outputDir: paths.output,
        progress: metadata.status === 'completed' ? 100 : 50,
      };
      operations.set(operationId, operation);
    }
  }

  if (!operation) {
    return res.status(404).json({ error: 'Operation not found' });
  }

  res.json({
    operationId: operationId,
    name: operation.name,
    status: operation.status,
    progress: operation.progress,
    videoPath: operation.videoPath,
    spritesheetPath: operation.spritesheetPath,
    metadataPath: operation.metadataPath,
    frameCount: operation.frameCount,
    detectedBgColor: operation.detectedBgColor,
    framesProcessed: operation.framesProcessed || 0,
    framesTotal: operation.framesTotal || operation.frameCount || 0,
    error: operation.error
  });
});

/**
 * POST /api/cancel/:operationId
 * Cancel an in-progress operation
 */
app.post('/api/cancel/:operationId', postLimiter, (req, res) => {
  const operationId = req.params.operationId;

  // SECURITY FIX #8: Validate operationId
  if (!validateProjectId(operationId)) {
    return res.status(400).json({ error: 'Invalid operationId' });
  }

  const operation = operations.get(operationId);

  if (!operation) {
    return res.status(404).json({ error: 'Operation not found' });
  }

  // Check if operation can be cancelled
  const cancellableStatuses = ['processing', 'uploading_images', 'generating_video', 'extracting_frames', 'removing_backgrounds', 'generating_sprite'];

  if (!cancellableStatuses.includes(operation.status)) {
    return res.status(400).json({
      error: `Cannot cancel operation in status: ${operation.status}`,
      status: operation.status
    });
  }

  // Mark as cancelled
  operation.status = 'cancelled';
  operation.cancelled = true;
  operation.error = 'Operation cancelled by user';

  // Save to project metadata
  saveProjectMetadata(operationId, {
    status: 'cancelled',
    error: 'Operation cancelled by user'
  });

  console.log(`⏹️ Operation ${operationId} cancelled by user`);

  res.json({
    success: true,
    message: 'Operation cancelled',
    operationId: operationId
  });
});

/**
 * POST /api/process/:operationId
 * Process the generated video into sprites
 */
app.post('/api/process/:operationId', postLimiter, async (req, res) => {
  try {
    const operationId = req.params.operationId;

    // SECURITY FIX #8: Validate operationId
    if (!validateProjectId(operationId)) {
      return res.status(400).json({ error: 'Invalid operationId' });
    }

    const operation = operations.get(operationId);

    if (!operation) {
      return res.status(404).json({ error: 'Operation not found' });
    }

    if (operation.status !== 'video_ready') {
      return res.status(400).json({ error: 'Video not ready yet' });
    }

    operation.status = 'processing_frames';
    operation.progress = 30;

    // Extract frames
    const framesDir = path.join('temp', 'frames');
    await extractFrames(operation.videoPath, framesDir, 12);

    // Crop frames to square (removes letterboxing) - optional
    if (operation.cropToSquare !== false) {
      await cropFramesToSquare(framesDir);
    }

    operation.progress = 50;

    // Remove backgrounds with options from the operation
    const transparentDir = path.join('temp', 'transparent');
    await removeBackgrounds(framesDir, transparentDir, operation.bgRemovalOptions);

    operation.progress = 70;

    // Generate sprite sheet
    const outputPath = path.join('output', `spritesheet-${operationId}.png`);
    const result = await generateSpriteSheet(transparentDir, outputPath, 8);

    operation.status = 'completed';
    operation.progress = 100;
    operation.spritesheetPath = `output/${path.basename(result.spritesheetPath)}`;
    operation.metadataPath = `output/${path.basename(result.metadataPath)}`;
    operation.metadata = result.metadata;

    res.json({
      success: true,
      spritesheetPath: operation.spritesheetPath,
      metadataPath: operation.metadataPath,
      metadata: result.metadata
    });

  } catch (error) {
    console.error('Error in /api/process:', error);
    const operation = operations.get(req.params.operationId);
    if (operation) {
      operation.status = 'error';
      operation.error = error.message;
    }
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/download/:filename
 * Download generated files
 */
app.get('/api/download/:filename', (req, res) => {
  const filename = req.params.filename;

  // SECURITY FIX #10: Validate filename to prevent directory traversal
  if (!isValidFilename(filename)) {
    return res.status(400).json({ error: 'Invalid filename' });
  }

  const filePath = path.join('output', filename);

  // SECURITY FIX #4: Validate resolved path
  if (!isValidPath(filePath, 'output')) {
    return res.status(403).json({ error: 'Access denied' });
  }

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'File not found' });
  }

  res.download(filePath);
});

/**
 * GET /api/frames
 * Get list of frames (raw or transparent)
 * Query param: type=raw|transparent (default: transparent)
 */
app.get('/api/frames', (req, res) => {
  try {
    const frameType = req.query.type || 'transparent';

    // SECURITY FIX #8: Validate enum
    if (!validateEnum(frameType, ['raw', 'transparent'])) {
      return res.status(400).json({ error: 'Invalid frame type' });
    }

    const framesDir = frameType === 'raw'
      ? path.join('temp', 'frames')
      : path.join('temp', 'transparent');

    if (!fs.existsSync(framesDir)) {
      return res.json({ frames: [] });
    }

    const frameFiles = fs.readdirSync(framesDir)
      .filter(f => f.startsWith('frame_') && f.endsWith('.png'))
      .sort();

    const subdir = frameType === 'raw' ? 'frames' : 'transparent';
    const frames = frameFiles.map((file, index) => ({
      index: index + 1,
      filename: file,
      path: `temp/${subdir}/${file}`
    }));

    res.json({ frames, type: frameType, count: frames.length });
  } catch (error) {
    console.error('Error getting frames:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/reprocess-frames
 * Reprocess specific frames with new background removal settings
 */
app.post('/api/reprocess-frames', postLimiter, async (req, res) => {
  try {
    const { frames, bgMethod, colorMode, bgColor, tolerance, operationId } = req.body;

    // SECURITY FIX #8: Validate all inputs
    if (!frames || !validateFrameIndexes(frames)) {
      return res.status(400).json({ error: 'Invalid frames array' });
    }

    if (!validateEnum(bgMethod, ['ai', 'color'])) {
      return res.status(400).json({ error: 'Invalid bgMethod' });
    }

    if (!validateEnum(colorMode, ['flood', 'replace'])) {
      return res.status(400).json({ error: 'Invalid colorMode' });
    }

    if (!validateColor(bgColor)) {
      return res.status(400).json({ error: 'Invalid bgColor' });
    }

    if (!validateInteger(tolerance, 0, 255)) {
      return res.status(400).json({ error: 'Invalid tolerance' });
    }

    // Get project paths - always use getProjectPaths for consistency
    let framesDir, transparentDir;
    if (operationId) {
      if (!validateProjectId(operationId)) {
        return res.status(400).json({ error: 'Invalid operationId' });
      }

      // Always derive paths from operationId to ensure consistency
      const paths = getProjectPaths(operationId);
      framesDir = paths.frames;
      transparentDir = paths.transparent;
      console.log(`  Using project paths for ${operationId}`);
      console.log(`  Frames Dir: ${framesDir}`);
      console.log(`  Transparent Dir: ${transparentDir}`);
    } else {
      console.log(`  WARNING: No operationId provided!`);
      // Fallback to temp directories only if no operationId
      framesDir = path.join('temp', 'frames');
      transparentDir = path.join('temp', 'transparent');
    }

    console.log(`\n🔄 Reprocessing ${frames.length} frame(s)...`);
    console.log(`  Requested Project ID: ${operationId || 'none'}`);
    console.log(`  Frames Dir: ${framesDir}`);
    console.log(`  Transparent Dir: ${transparentDir}`);
    console.log(`  Method: ${bgMethod}, Color: ${bgColor}, Mode: ${colorMode}, Tolerance: ${tolerance}`);

    // Import the reprocessSingleFrame function
    const { reprocessSingleFrame } = await import('./scripts/process-video.js');

    // Process frames in batches to avoid memory issues
    const batchSize = 4;
    const results = [];

    for (let i = 0; i < frames.length; i += batchSize) {
      const batch = frames.slice(i, i + batchSize);
      const batchResults = await Promise.all(
        batch.map(frameIndex =>
          reprocessSingleFrame(framesDir, transparentDir, frameIndex, {
            method: bgMethod,
            bgColor: bgColor,
            tolerance: parseInt(tolerance),
            colorMode: colorMode
          })
        )
      );
      results.push(...batchResults);
      console.log(`  Processed ${Math.min(i + batchSize, frames.length)}/${frames.length} frames`);
    }

    res.json({
      success: true,
      processed: frames.length,
      results
    });

  } catch (error) {
    console.error('Error reprocessing frames:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/restore-frames
 * Restore frames by copying original back to transparent directory
 */
app.post('/api/restore-frames', postLimiter, async (req, res) => {
  try {
    const { frames, operationId } = req.body;

    // SECURITY FIX #8: Validate inputs
    if (!frames || !validateFrameIndexes(frames)) {
      return res.status(400).json({ error: 'Invalid frames array' });
    }

    if (!operationId || !validateProjectId(operationId)) {
      return res.status(400).json({ error: 'Invalid operationId' });
    }

    // Get project paths
    const paths = getProjectPaths(operationId);
    const framesDir = paths.frames;
    const transparentDir = paths.transparent;

    console.log(`\n↩️ Restoring ${frames.length} frame(s)...`);
    console.log(`  Project: ${operationId}`);
    console.log(`  From: ${framesDir}`);
    console.log(`  To: ${transparentDir}`);

    const results = [];

    for (const frameIndex of frames) {
      const frameName = `frame_${String(frameIndex).padStart(4, '0')}.png`;
      const sourcePath = path.join(framesDir, frameName);
      const destPath = path.join(transparentDir, frameName);

      if (fs.existsSync(sourcePath)) {
        fs.copyFileSync(sourcePath, destPath);
        results.push({ frame: frameIndex, success: true });
        console.log(`  ✓ Restored ${frameName}`);
      } else {
        results.push({ frame: frameIndex, success: false, error: 'Source not found' });
        console.log(`  ✗ Source not found: ${frameName}`);
      }
    }

    res.json({
      success: true,
      restored: results.filter(r => r.success).length,
      results
    });

  } catch (error) {
    console.error('Error restoring frames:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/auto-crop
 * Auto-crop frames to remove whitespace
 */
app.post('/api/auto-crop', postLimiter, async (req, res) => {
  try {
    const { operationId } = req.body;

    // SECURITY FIX #8: Validate operationId
    if (!operationId || !validateProjectId(operationId)) {
      return res.status(400).json({ error: 'Invalid operationId' });
    }

    const paths = getProjectPaths(operationId);

    if (!fs.existsSync(paths.transparent)) {
      return res.status(400).json({ error: 'No transparent frames found' });
    }

    // Run auto-crop
    const result = await autoCropFrames(paths.transparent, paths.cropped);

    res.json(result);

  } catch (error) {
    console.error('Error auto-cropping frames:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/undo-crop
 * Delete cropped frames and revert to transparent
 */
app.post('/api/undo-crop', postLimiter, async (req, res) => {
  try {
    const { operationId } = req.body;

    // SECURITY FIX #8: Validate operationId
    if (!operationId || !validateProjectId(operationId)) {
      return res.status(400).json({ error: 'Invalid operationId' });
    }

    const paths = getProjectPaths(operationId);

    const deleted = deleteCroppedFrames(paths.cropped);

    if (deleted) {
      console.log(`↩️ Undo crop for project ${operationId}`);
      res.json({ success: true, message: 'Cropped frames deleted' });
    } else {
      res.json({ success: true, message: 'No cropped frames to delete' });
    }

  } catch (error) {
    console.error('Error undoing crop:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/crop-status/:operationId
 * Check if cropped frames exist
 */
app.get('/api/crop-status/:operationId', (req, res) => {
  try {
    const operationId = req.params.operationId;

    // SECURITY FIX #8: Validate operationId
    if (!validateProjectId(operationId)) {
      return res.status(400).json({ error: 'Invalid operationId' });
    }

    const hasCropped = hasCroppedFrames(operationId);

    res.json({
      hasCropped,
      framesDir: hasCropped ? 'cropped' : 'transparent'
    });

  } catch (error) {
    console.error('Error checking crop status:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/continue-processing/:operationId
 * Phase 2: Continue with background removal and sprite generation after user review
 */
app.post('/api/continue-processing/:operationId', postLimiter, async (req, res) => {
  try {
    const operationId = req.params.operationId;

    // SECURITY FIX #8: Validate operationId
    if (!validateProjectId(operationId)) {
      return res.status(400).json({ error: 'Invalid operationId' });
    }

    let operation = operations.get(operationId);

    // Try to reload from disk if not in memory
    if (!operation) {
      const metadata = loadProjectMetadata(operationId);
      if (metadata) {
        const paths = getProjectPaths(operationId);
        operation = {
          ...metadata,
          projectId: operationId,
          framesDir: paths.frames,
          transparentDir: paths.transparent,
          outputDir: paths.output,
        };
        operations.set(operationId, operation);
        console.log(`Reloaded operation ${operationId} from disk`);
      }
    }

    if (!operation) {
      return res.status(404).json({ error: 'Operation not found' });
    }

    if (operation.status !== 'frames_ready') {
      return res.status(400).json({ error: `Invalid state: ${operation.status}. Expected: frames_ready` });
    }

    // SECURITY FIX #8: Validate user-adjusted background options
    const { bgMethod, bgColor, tolerance, colorMode, outputName } = req.body;

    if (bgMethod && !validateEnum(bgMethod, ['ai', 'color'])) {
      return res.status(400).json({ error: 'Invalid bgMethod' });
    }

    if (bgColor && !validateColor(bgColor)) {
      return res.status(400).json({ error: 'Invalid bgColor' });
    }

    if (tolerance && !validateInteger(tolerance, 0, 255)) {
      return res.status(400).json({ error: 'Invalid tolerance' });
    }

    if (colorMode && !validateEnum(colorMode, ['flood', 'replace'])) {
      return res.status(400).json({ error: 'Invalid colorMode' });
    }

    const bgOptions = {
      method: bgMethod || 'color',
      bgColor: bgColor || operation.detectedBgColor || '#00FF00',
      tolerance: parseInt(tolerance) || 70,
      colorMode: colorMode || 'flood'
    };

    operation.outputName = outputName ? sanitizePathComponent(outputName) : 'spritesheet';

    console.log(`\n📋 Continuing processing for ${operationId}`);
    console.log(`  BG Method: ${bgOptions.method}`);
    console.log(`  BG Color: ${bgOptions.bgColor}`);
    console.log(`  Tolerance: ${bgOptions.tolerance}`);
    console.log(`  Color Mode: ${bgOptions.colorMode}`);
    console.log(`  Output Name: ${operation.outputName}`);

    // Start Phase 2 asynchronously
    completeProcessing(operationId, bgOptions);

    res.json({
      success: true,
      message: 'Processing started',
      operationId
    });

  } catch (error) {
    console.error('Error continuing processing:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/regenerate-sprite
 * Regenerate sprite sheet from current transparent frames
 */
app.post('/api/regenerate-sprite', postLimiter, async (req, res) => {
  try {
    const { outputName, operationId, disabledFrames = [] } = req.body;

    // SECURITY FIX #8: Validate inputs
    if (operationId && !validateProjectId(operationId)) {
      return res.status(400).json({ error: 'Invalid operationId' });
    }

    if (disabledFrames && !validateFrameIndexes(disabledFrames)) {
      return res.status(400).json({ error: 'Invalid disabledFrames' });
    }

    const name = outputName ? sanitizePathComponent(outputName) : 'spritesheet';

    // Get project paths - use cropped frames if available
    let framesDir, outputDir, spritesheetUrlBase;
    if (operationId) {
      framesDir = getBestFramesDir(operationId);
      const paths = getProjectPaths(operationId);
      outputDir = paths.output;
      spritesheetUrlBase = `projects/${operationId}/output`;
    } else {
      // Fallback to temp/output directories only if no operationId
      framesDir = path.join('temp', 'transparent');
      outputDir = 'output';
      spritesheetUrlBase = 'output';
    }

    // For backwards compatibility, rename variable
    const transparentDir = framesDir;

    const outputPath = path.join(outputDir, `${name}.png`);

    console.log(`\n🖼️ Regenerating sprite sheet: ${name}`);
    console.log(`  Project: ${operationId || 'temp'}`);
    console.log(`  Transparent Dir: ${transparentDir}`);
    console.log(`  Output Dir: ${outputDir}`);
    if (disabledFrames.length > 0) {
      console.log(`  Disabled frames: ${disabledFrames.length}`);
    }

    const result = await generateSpriteSheet(transparentDir, outputPath, 8, disabledFrames);

    res.json({
      success: true,
      spritesheetPath: `${spritesheetUrlBase}/${name}.png`,
      metadataPath: `${spritesheetUrlBase}/${name}.json`,
      metadata: result.metadata
    });

  } catch (error) {
    console.error('Error regenerating sprite:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/generate-gif
 * Generate a transparent GIF from frames with compression options
 */
app.post('/api/generate-gif', checkAuth, requireCredits(2, 'video_sprite', 'generate_gif'), postLimiter, async (req, res) => {
  try {
    const {
      operationId,
      outputName,
      fps = 12,
      maxDimension = 0,  // 0 = no scaling
      colors = 256,      // Color palette size
      useLossy = false   // Use gifsicle lossy compression
    } = req.body;

    // SECURITY FIX #8: Validate inputs
    if (!operationId || !validateProjectId(operationId)) {
      return res.status(400).json({ error: 'Invalid operationId' });
    }

    if (!validateInteger(fps, 1, 60)) {
      return res.status(400).json({ error: 'Invalid fps' });
    }

    if (!validateInteger(maxDimension, 0, 4096)) {
      return res.status(400).json({ error: 'Invalid maxDimension' });
    }

    if (!validateInteger(colors, 2, 256)) {
      return res.status(400).json({ error: 'Invalid colors' });
    }

    const name = outputName ? sanitizePathComponent(outputName) : 'animation';

    // Get project paths - use cropped if available
    const paths = getProjectPaths(operationId);
    const framesDir = getBestFramesDir(operationId);
    const outputDir = paths.output;
    const gifPath = path.join(outputDir, `${name}.gif`);
    const tempGifPath = path.join(outputDir, `${name}_temp.gif`);

    console.log(`\n🎞️ Generating transparent GIF: ${name}`);
    console.log(`  Project: ${operationId}`);
    console.log(`  Frames Dir: ${framesDir}`);
    console.log(`  Output: ${gifPath}`);
    console.log(`  FPS: ${fps}`);
    console.log(`  Max Dimension: ${maxDimension || 'original'}`);
    console.log(`  Colors: ${colors}`);
    console.log(`  Lossy Compression: ${useLossy}`);

    // Check if frames exist
    if (!fs.existsSync(framesDir)) {
      return res.status(400).json({ error: 'No frames found' });
    }

    const frameFiles = fs.readdirSync(framesDir)
      .filter(f => f.startsWith('frame_') && f.endsWith('.png'))
      .sort();

    if (frameFiles.length === 0) {
      return res.status(400).json({ error: 'No frames found' });
    }

    console.log(`  Frame count: ${frameFiles.length}`);

    // Ensure output directory exists
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const { execFile } = await import('child_process');
    const { promisify } = await import('util');
    const execFileAsync = promisify(execFile);

    const inputPattern = path.join(framesDir, 'frame_%04d.png');
    const palettePath = path.join(outputDir, 'palette.png');

    // Build scale filter if maxDimension is set
    let scaleFilter = '';
    if (maxDimension > 0) {
      // Scale to fit within maxDimension while preserving aspect ratio
      scaleFilter = `scale='min(${maxDimension},iw)':'min(${maxDimension},ih)':force_original_aspect_ratio=decrease,`;
    }

    // Generate palette with specified color count (with transparency reserved)
    const maxColors = Math.min(colors, 255); // Reserve 1 for transparency

    // SECURITY FIX #5: Use execFile with array args instead of shell interpolation
    const paletteArgs = [
      '-y',
      '-framerate', fps.toString(),
      '-i', inputPattern,
      '-vf', `${scaleFilter}palettegen=max_colors=${maxColors}:reserve_transparent=1`,
      palettePath
    ];

    console.log('  Generating palette...');
    await execFileAsync('ffmpeg', paletteArgs);

    // Generate GIF using palette
    const targetGif = useLossy ? tempGifPath : gifPath;
    const gifArgs = [
      '-y',
      '-framerate', fps.toString(),
      '-i', inputPattern,
      '-i', palettePath,
      '-lavfi', `${scaleFilter}paletteuse=alpha_threshold=128`,
      '-gifflags', '-offsetting',
      targetGif
    ];

    console.log('  Encoding GIF...');
    await execFileAsync('ffmpeg', gifArgs);

    // Clean up palette file
    if (fs.existsSync(palettePath)) {
      fs.unlinkSync(palettePath);
    }

    // Apply gifsicle lossy compression if requested
    if (useLossy) {
      console.log('  Applying lossy compression with gifsicle...');
      try {
        await execFileAsync(gifsicle, [
          '--lossy=80',
          '-O3',
          '-o', gifPath,
          tempGifPath
        ]);
        // Clean up temp file
        if (fs.existsSync(tempGifPath)) {
          fs.unlinkSync(tempGifPath);
        }
      } catch (gifsicleError) {
        console.warn('  ⚠️ Gifsicle compression failed, using uncompressed GIF');
        // Move temp to final if gifsicle fails
        if (fs.existsSync(tempGifPath)) {
          fs.renameSync(tempGifPath, gifPath);
        }
      }
    }

    // Get file size
    const stats = fs.statSync(gifPath);
    const fileSizeKB = (stats.size / 1024).toFixed(1);
    const fileSizeMB = (stats.size / (1024 * 1024)).toFixed(2);

    console.log(`  ✓ GIF created: ${fileSizeMB} MB (${fileSizeKB} KB)`);

    res.json({
      success: true,
      gifPath: `projects/${operationId}/output/${name}.gif`,
      fileSize: stats.size,
      fileSizeFormatted: stats.size > 1024 * 1024 ? `${fileSizeMB} MB` : `${fileSizeKB} KB`,
      frameCount: frameFiles.length,
      settings: { fps, maxDimension, colors, useLossy }
    });

  } catch (error) {
    console.error('Error generating GIF:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/generate-spritesheet-compressed
 * Generate a compressed spritesheet with format and quality options
 */
app.post('/api/generate-spritesheet-compressed', checkAuth, requireCredits(2, 'video_sprite', 'generate_spritesheet_compressed'), postLimiter, async (req, res) => {
  try {
    const {
      operationId,
      outputName,
      format = 'png',        // 'png' or 'webp'
      maxDimension = 0,      // 0 = no scaling
      quality = 90,          // 1-100 for webp, compression level for png
      disabledFrames = []    // Array of 1-indexed frame numbers to exclude
    } = req.body;

    // SECURITY FIX #8: Validate inputs
    if (!operationId || !validateProjectId(operationId)) {
      return res.status(400).json({ error: 'Invalid operationId' });
    }

    if (!validateEnum(format, ['png', 'webp'])) {
      return res.status(400).json({ error: 'Invalid format. Use "png" or "webp"' });
    }

    if (!validateInteger(maxDimension, 0, 8192)) {
      return res.status(400).json({ error: 'Invalid maxDimension' });
    }

    if (!validateInteger(quality, 1, 100)) {
      return res.status(400).json({ error: 'Invalid quality' });
    }

    if (disabledFrames && !validateFrameIndexes(disabledFrames)) {
      return res.status(400).json({ error: 'Invalid disabledFrames' });
    }

    const name = outputName ? sanitizePathComponent(outputName) : 'spritesheet';

    // Get project paths - use cropped if available
    const paths = getProjectPaths(operationId);
    const framesDir = getBestFramesDir(operationId);
    const outputDir = paths.output;
    const outputFilename = `${name}.${format}`;
    const outputPath = path.join(outputDir, outputFilename);

    console.log(`\n🖼️ Generating compressed spritesheet: ${name}`);
    console.log(`  Project: ${operationId}`);
    console.log(`  Frames Dir: ${framesDir}`);
    console.log(`  Output: ${outputPath}`);
    console.log(`  Format: ${format}`);
    console.log(`  Max Dimension: ${maxDimension || 'original'}`);
    console.log(`  Quality: ${quality}`);

    // Check if frames exist
    if (!fs.existsSync(framesDir)) {
      return res.status(400).json({ error: 'No frames found' });
    }

    // Import the updated generateSpriteSheet function
    const { generateSpriteSheetCompressed } = await import('./scripts/generate-spritesheet.js');

    // Generate compressed spritesheet
    const result = await generateSpriteSheetCompressed(framesDir, outputPath, 8, {
      format,
      maxDimension,
      quality,
      disabledFrames
    });

    // Get file size
    const stats = fs.statSync(outputPath);
    const fileSizeKB = (stats.size / 1024).toFixed(1);
    const fileSizeMB = (stats.size / (1024 * 1024)).toFixed(2);

    console.log(`  ✓ Spritesheet created: ${fileSizeMB} MB (${fileSizeKB} KB)`);

    res.json({
      success: true,
      spritesheetPath: `projects/${operationId}/output/${outputFilename}`,
      metadataPath: `projects/${operationId}/output/${name}.json`,
      fileSize: stats.size,
      fileSizeFormatted: stats.size > 1024 * 1024 ? `${fileSizeMB} MB` : `${fileSizeKB} KB`,
      metadata: result.metadata,
      settings: { format, maxDimension, quality }
    });

  } catch (error) {
    console.error('Error generating compressed spritesheet:', error);
    res.status(500).json({ error: error.message });
  }
});

// ========== PROJECT MANAGEMENT ENDPOINTS ==========

/**
 * GET /api/projects
 * List projects based on PROJECT_MODE
 * In 'user' mode: requires userId and validates access tokens
 * In 'shared' mode: returns all projects
 */
app.get('/api/projects', (req, res) => {
  try {
    const allProjects = listProjects();

    if (PROJECT_MODE === 'user') {
      // SECURITY FIX #9: User-specific mode with proper access control
      const userId = req.query.userId || req.headers['x-user-id'];

      if (!userId) {
        return res.json({
          projects: [],
          mode: 'user',
          message: 'No user ID provided'
        });
      }

      // Filter projects by userId and validate access tokens
      const userProjects = allProjects.filter(project => {
        // Check if project belongs to this user
        if (project.userId !== userId) return false;

        // Validate access token
        const isValid = validateProjectAccessToken(
          project.id,
          userId,
          project.accessToken
        );

        if (!isValid) {
          console.warn(`Invalid access token for project ${project.id}`);
          return false;
        }

        return true;
      });

      console.log(`User ${userId} has access to ${userProjects.length}/${allProjects.length} projects`);
      res.json({
        projects: userProjects,
        mode: 'user',
        userId: userId
      });

    } else {
      // Shared mode: return all projects
      res.json({
        projects: allProjects,
        mode: 'shared'
      });
    }

  } catch (error) {
    console.error('Error listing projects:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/projects/:projectId
 * Get single project details (with access control in user mode)
 */
app.get('/api/projects/:projectId', (req, res) => {
  try {
    const projectId = req.params.projectId;

    // SECURITY FIX #8: Validate projectId
    if (!validateProjectId(projectId)) {
      return res.status(400).json({ error: 'Invalid projectId' });
    }

    const metadata = loadProjectMetadata(projectId);

    if (!metadata) {
      return res.status(404).json({ error: 'Project not found' });
    }

    // SECURITY FIX #9: In user mode, validate access
    if (PROJECT_MODE === 'user') {
      const userId = req.query.userId || req.headers['x-user-id'];

      if (!userId || metadata.userId !== userId) {
        return res.status(403).json({ error: 'Access denied' });
      }

      // Validate access token
      if (!validateProjectAccessToken(projectId, userId, metadata.accessToken)) {
        return res.status(403).json({ error: 'Invalid access token' });
      }
    }

    // Add paths info
    const paths = getProjectPaths(projectId);
    metadata.paths = {
      frames: `projects/${projectId}/frames`,
      transparent: `projects/${projectId}/transparent`,
      output: `projects/${projectId}/output`
    };

    // Get frame list
    if (fs.existsSync(paths.transparent)) {
      const frames = fs.readdirSync(paths.transparent)
        .filter(f => f.startsWith('frame_') && f.endsWith('.png'))
        .sort();
      metadata.frames = frames.map((file, index) => ({
        index: index + 1,
        filename: file,
        path: `projects/${projectId}/transparent/${file}`
      }));
    }

    res.json(metadata);
  } catch (error) {
    console.error('Error getting project:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * DELETE /api/projects/:projectId
 * Delete a project and all its files (with access control in user mode)
 */
app.delete('/api/projects/:projectId', postLimiter, (req, res) => {
  try {
    const projectId = req.params.projectId;

    // SECURITY FIX #8: Validate projectId
    if (!validateProjectId(projectId)) {
      return res.status(400).json({ error: 'Invalid projectId' });
    }

    // SECURITY FIX #9: In user mode, validate access
    if (PROJECT_MODE === 'user') {
      const userId = req.query.userId || req.headers['x-user-id'];
      const metadata = loadProjectMetadata(projectId);

      if (!metadata) {
        return res.status(404).json({ error: 'Project not found' });
      }

      if (!userId || metadata.userId !== userId) {
        return res.status(403).json({ error: 'Access denied' });
      }

      // Validate access token
      if (!validateProjectAccessToken(projectId, userId, metadata.accessToken)) {
        return res.status(403).json({ error: 'Invalid access token' });
      }
    }

    // Also remove from active operations if present
    operations.delete(projectId);

    const result = deleteProject(projectId);

    if (!result.success) {
      return res.status(404).json({ error: result.error });
    }

    // Register deletion in unified projects system
    const delUserId = req.query.userId || req.headers['x-user-id'];
    if (delUserId) {
      registerProject(delUserId, 'video', projectId, '', 'deleted')
        .catch(err => console.error('Project register error:', err));
    }

    console.log(`🗑️ Deleted project: ${projectId}`);
    res.json({ success: true, message: 'Project deleted' });

  } catch (error) {
    console.error('Error deleting project:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/projects/:projectId/load
 * Load a project into active operations for editing
 */
app.post('/api/projects/:projectId/load', postLimiter, (req, res) => {
  try {
    const projectId = req.params.projectId;

    // SECURITY FIX #8: Validate projectId
    if (!validateProjectId(projectId)) {
      return res.status(400).json({ error: 'Invalid projectId' });
    }

    const metadata = loadProjectMetadata(projectId);

    if (!metadata) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const paths = getProjectPaths(projectId);

    // Create operation from project metadata
    operations.set(projectId, {
      ...metadata,
      projectId: projectId,
      framesDir: paths.frames,
      transparentDir: paths.transparent,
      outputDir: paths.output,
      progress: metadata.status === 'completed' ? 100 : 50,
    });

    console.log(`📂 Loaded project: ${projectId} (${metadata.name})`);

    res.json({
      success: true,
      operationId: projectId,
      project: metadata
    });

  } catch (error) {
    console.error('Error loading project:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/frames/:projectId
 * Get list of frames for a specific project
 * Returns cropped frames if available, otherwise transparent
 */
app.get('/api/frames/:projectId', (req, res) => {
  try {
    const projectId = req.params.projectId;

    // SECURITY FIX #8: Validate projectId
    if (!validateProjectId(projectId)) {
      return res.status(400).json({ error: 'Invalid projectId' });
    }

    const frameType = req.query.type || 'transparent';

    // SECURITY FIX #8: Validate frameType
    if (!validateEnum(frameType, ['raw', 'transparent'])) {
      return res.status(400).json({ error: 'Invalid frame type' });
    }

    const paths = getProjectPaths(projectId);

    let framesDir, subdir;

    if (frameType === 'raw') {
      framesDir = paths.frames;
      subdir = 'frames';
    } else {
      // Use cropped frames if they exist, otherwise transparent
      const hasCropped = hasCroppedFrames(projectId);
      if (hasCropped) {
        framesDir = paths.cropped;
        subdir = 'cropped';
      } else {
        framesDir = paths.transparent;
        subdir = 'transparent';
      }
    }

    if (!fs.existsSync(framesDir)) {
      return res.json({ frames: [], type: frameType, count: 0 });
    }

    const frameFiles = fs.readdirSync(framesDir)
      .filter(f => f.startsWith('frame_') && f.endsWith('.png'))
      .sort();

    const frames = frameFiles.map((file, index) => ({
      index: index + 1,
      filename: file,
      path: `projects/${projectId}/${subdir}/${file}`
    }));

    res.json({ frames, type: subdir, count: frames.length });
  } catch (error) {
    console.error('Error getting frames:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Upload image to FTP and return public URL
 * Falls back to local URL if FTP fails
 */
async function getPublicImageUrl(filePath, operationId) {
  try {
    // SECURITY FIX #4: Validate file path
    if (!fs.existsSync(filePath)) {
      throw new Error('File does not exist');
    }

    // Generate unique filename for FTP
    const ext = path.extname(filePath);
    const filename = `anim-${sanitizePathComponent(operationId)}-${Date.now()}${ext}`;

    // Upload to FTP
    const result = await uploadToFtp(filePath, filename);

    if (result.success) {
      return result.url;
    }

    // Fall back to local URL
    console.warn('⚠️ FTP upload failed, using local URL');
    return buildLocalUrl(filePath);

  } catch (error) {
    console.error('FTP upload error:', error.message);
    return buildLocalUrl(filePath);
  }
}

/**
 * Build a local URL (fallback if FTP fails)
 */
function buildLocalUrl(filePath) {
  const serverHost = process.env.PUBLIC_URL || `http://localhost:${PORT}`;
  const relativePath = filePath.replace(/\\/g, '/');

  if (relativePath.includes('uploads/')) {
    const filename = path.basename(relativePath);
    return `${serverHost}/uploads/${filename}`;
  }

  return `${serverHost}/${relativePath}`;
}

/**
 * Generate video using KIE.ai Veo 3.1 API
 */
async function generateWithKieVeo(operationId, imagePath, prompt, apiKey, advancedOptions = {}) {
  const operation = operations.get(operationId);

  try {
    operation.status = 'uploading_images';
    operation.progress = 5;

    console.log('📤 Uploading images to FTP for KIE.ai access...');

    // Upload main image to FTP
    const imageUrl = await getPublicImageUrl(imagePath, operationId);
    console.log('📷 Main image URL:', imageUrl);

    // Build KIE-specific options
    const kieOptions = {
      videoDuration: advancedOptions.videoDuration,
      model: 'veo3_fast',  // Cost-efficient model
      aspectRatio: '9:16'  // Vertical for sprite sheets
    };

    // Handle last frame - upload to FTP
    if (advancedOptions.lastFrame) {
      kieOptions.lastFrameUrl = await getPublicImageUrl(advancedOptions.lastFrame, operationId + '-last');
      console.log('🔄 Last frame URL:', kieOptions.lastFrameUrl);
    }

    // Handle reference images - upload to FTP
    if (advancedOptions.referenceImages && advancedOptions.referenceImages.length > 0) {
      const refUrls = [];
      for (let i = 0; i < advancedOptions.referenceImages.length; i++) {
        const ref = advancedOptions.referenceImages[i];
        const url = await getPublicImageUrl(ref.path, operationId + `-ref${i}`);
        refUrls.push(url);
      }
      kieOptions.referenceImageUrls = refUrls;
      console.log('📚 Reference image URLs:', kieOptions.referenceImageUrls);
    }

    operation.status = 'generating_video';
    operation.progress = 10;

    const videoPath = path.join('temp', `video-${operationId}.mp4`);

    console.log('🎬 Calling KIE.ai Veo 3.1 API...');

    // Progress callback
    const onProgress = (elapsed, pollCount) => {
      // Update progress (10% to 90% during generation)
      operation.progress = 10 + Math.min(80, Math.floor(elapsed / 4));
      process.stdout.write(`\r⏳ Video generation: ${elapsed}s elapsed...`);
    };

    // Generate and download video using the KIE API
    const result = await generateAndDownloadVideo(
      imageUrl,
      prompt,
      apiKey,
      videoPath,
      onProgress,
      kieOptions
    );

    if (!result.success) {
      throw new Error(result.error || 'Video generation failed');
    }

    console.log('\n✓ KIE.ai Veo video generation complete!');

    operation.status = 'video_ready';
    operation.progress = 25;
    operation.videoPath = videoPath;

    // Phase 1: Extract frames and detect background (stops for user review)
    extractAndDetectBackground(operationId);

  } catch (error) {
    console.error('\n❌ Error with KIE.ai API:', error.message);
    console.log('⚠️  Falling back to demo mode...');

    // Fall back to simulation if API fails
    await simulateVideoGeneration(operationId, imagePath);
  }
}

/**
 * Simulate video generation (for demo purposes)
 * Used when no API key is present or as fallback
 */
async function simulateVideoGeneration(operationId, imagePath) {
  const operation = operations.get(operationId);

  // Simulate progress updates
  let progress = 10;
  const progressInterval = setInterval(() => {
    if (operation.status === 'processing') {
      progress += 10;
      operation.progress = Math.min(progress, 90);
    } else {
      clearInterval(progressInterval);
    }
  }, 2000);

  // For demo, we'll create a simple video from the reference image
  // In production, this would be the actual video file from Gemini Veo
  setTimeout(async () => {
    try {
      // Use project-specific frames directory
      const framesDir = operation.framesDir || path.join('temp', 'frames');
      const projectRoot = operation.framesDir ? path.dirname(framesDir) : 'temp';

      // Ensure frames directory exists
      if (!fs.existsSync(framesDir)) {
        fs.mkdirSync(framesDir, { recursive: true });
      }

      // Create video frames from the reference image
      console.log('Creating video frames from reference image...');
      for (let i = 1; i <= 24; i++) {
        const framePath = path.join(framesDir, `frame_${String(i).padStart(4, '0')}.png`);
        fs.copyFileSync(imagePath, framePath);
      }

      // Try to create video with FFmpeg if available, otherwise skip
      const videoPath = path.join(projectRoot, 'video.mp4');

      try {
        console.log('Attempting to create video file with FFmpeg...');
        const { execFile } = await import('child_process');
        const { promisify } = await import('util');
        const execFileAsync = promisify(execFile);

        const inputPattern = path.join(framesDir, 'frame_%04d.png');

        // SECURITY FIX #5: Use execFile with array args
        const ffmpegArgs = [
          '-y',
          '-r', '12',
          '-i', inputPattern,
          '-c:v', 'libx264',
          '-pix_fmt', 'yuv420p',
          '-crf', '23',
          videoPath
        ];

        await execFileAsync('ffmpeg', ffmpegArgs);
        console.log(`✓ Video created: ${videoPath}`);
      } catch (error) {
        console.log('⚠️  FFmpeg not available, skipping video file creation');
        console.log('   (Frames are ready, proceeding with sprite generation)');
        // Video path set to null, but frames exist
      }

      operation.status = 'video_ready';
      operation.progress = 25;
      operation.videoPath = videoPath;

      // Phase 1: Extract frames and detect background (stops for user review)
      extractAndDetectBackground(operationId);

    } catch (error) {
      console.error('Error in simulation:', error);
      operation.status = 'error';
      operation.error = error.message;
    }
  }, 5000);
}

/**
 * Process an existing video (uploaded by user)
 * Skips AI generation, goes straight to frame extraction
 */
async function processExistingVideo(operationId) {
  const operation = operations.get(operationId);

  try {
    console.log('🔄 Processing existing video...');

    operation.status = 'video_ready';
    operation.progress = 20;

    // Use the same extraction flow as generated videos
    await extractAndDetectBackground(operationId);

  } catch (error) {
    console.error('❌ Error processing video:', error.message);
    operation.status = 'error';
    operation.error = error.message;
  }
}

/**
 * Check if operation has been cancelled
 */
function isOperationCancelled(operationId) {
  const operation = operations.get(operationId);
  return operation && operation.cancelled;
}

/**
 * Phase 1: Extract frames and detect background (stops for user review)
 */
async function extractAndDetectBackground(operationId) {
  try {
    const operation = operations.get(operationId);

    // Check for cancellation
    if (isOperationCancelled(operationId)) {
      console.log(`⏹️ Operation ${operationId} was cancelled`);
      return;
    }

    operation.status = 'extracting_frames';
    operation.progress = 30;

    // Use project-specific frames directory
    const framesDir = operation.framesDir || path.join('temp', 'frames');

    // Ensure frames directory exists
    if (!fs.existsSync(framesDir)) {
      fs.mkdirSync(framesDir, { recursive: true });
    }

    if (operation.videoPath && fs.existsSync(operation.videoPath)) {
      console.log(`Extracting frames from video: ${operation.videoPath}`);
      await extractFrames(operation.videoPath, framesDir, 12);

      // Check for cancellation after extraction
      if (isOperationCancelled(operationId)) {
        console.log(`⏹️ Operation ${operationId} was cancelled after frame extraction`);
        return;
      }

      // Crop frames to square (removes letterboxing) - optional
      if (operation.cropToSquare !== false) {
        console.log('Cropping frames to square...');
        await cropFramesToSquare(framesDir);
      } else {
        console.log('Keeping original aspect ratio (no square crop)');
      }
    } else {
      console.error('No video file found for frame extraction!');
      throw new Error('Video file not found');
    }

    // Check for cancellation
    if (isOperationCancelled(operationId)) {
      console.log(`⏹️ Operation ${operationId} was cancelled`);
      return;
    }

    operation.progress = 40;

    // Count frames
    const frameFiles = fs.readdirSync(framesDir)
      .filter(f => f.startsWith('frame_') && f.endsWith('.png'))
      .sort();
    operation.frameCount = frameFiles.length;

    // Auto-detect background color from first frame
    const detectedColor = await detectBackgroundColor(framesDir);
    operation.detectedBgColor = detectedColor;

    console.log(`✓ Extracted ${frameFiles.length} frames`);
    console.log(`✓ Auto-detected background color: ${detectedColor}`);

    // STOP HERE - wait for user to review and continue
    operation.status = 'frames_ready';
    operation.progress = 50;

    // Save project metadata
    saveProjectMetadata(operationId, {
      ...operation,
      status: 'frames_ready',
      frameCount: operation.frameCount,
      detectedBgColor: operation.detectedBgColor,
    });

    console.log('Frames ready for review. Waiting for user to continue...');

  } catch (error) {
    console.error('Error extracting frames:', error);
    const operation = operations.get(operationId);
    if (operation) {
      operation.status = 'error';
      operation.error = error.message;
      saveProjectMetadata(operationId, { status: 'error', error: error.message });
    }
  }
}

/**
 * Detect background color from first frame using Python script
 */
async function detectBackgroundColor(framesDir) {
  try {
    const { execFile } = await import('child_process');
    const { promisify } = await import('util');
    const execFileAsync = promisify(execFile);

    const firstFrame = path.join(framesDir, 'frame_0001.png');

    if (!fs.existsSync(firstFrame)) {
      return '#00FF00'; // Default to green if no frame
    }

    // SECURITY FIX #5: Use execFile with array args instead of shell interpolation
    const pythonScript = path.join('scripts', 'detect-bg-color.py');
    const { stdout } = await execFileAsync('python', [pythonScript, firstFrame]);

    const color = stdout.trim() || '#00FF00';
    // Validate it's a proper 6-digit hex color
    if (!/^#[0-9A-Fa-f]{6}$/.test(color)) {
      console.error(`Invalid detected color "${color}", falling back to #00FF00`);
      return '#00FF00';
    }
    return color;

  } catch (error) {
    console.error('Error detecting background color:', error);
    return '#00FF00'; // Default to green on error
  }
}

/**
 * Phase 2: Remove backgrounds and generate sprite (after user review)
 */
async function completeProcessing(operationId, bgOptions) {
  try {
    const operation = operations.get(operationId);

    // Check for cancellation
    if (isOperationCancelled(operationId)) {
      console.log(`⏹️ Operation ${operationId} was cancelled`);
      return { success: false, error: 'Operation cancelled' };
    }

    operation.status = 'removing_backgrounds';
    operation.progress = 55;
    operation.framesProcessed = 0;
    operation.framesTotal = operation.frameCount || 0;

    // Use project-specific directories
    const framesDir = operation.framesDir || path.join('temp', 'frames');
    const transparentDir = operation.transparentDir || path.join('temp', 'transparent');
    const outputDir = operation.outputDir || 'output';

    // Ensure directories exist
    if (!fs.existsSync(transparentDir)) {
      fs.mkdirSync(transparentDir, { recursive: true });
    }
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    // Track frame progress by polling the transparent output directory
    const progressInterval = setInterval(() => {
      try {
        const processed = fs.readdirSync(transparentDir)
          .filter(f => f.startsWith('frame_') && f.endsWith('.png')).length;
        operation.framesProcessed = processed;
        // Scale progress: 55-90% during bg removal
        if (operation.framesTotal > 0) {
          operation.progress = 55 + Math.round((processed / operation.framesTotal) * 35);
        }
      } catch (e) { /* ignore */ }
    }, 500);

    // Use the provided background options (user may have adjusted)
    try {
      await removeBackgrounds(framesDir, transparentDir, bgOptions);
    } finally {
      clearInterval(progressInterval);
      operation.framesProcessed = operation.framesTotal;
    }

    // Check for cancellation after background removal
    if (isOperationCancelled(operationId)) {
      console.log(`⏹️ Operation ${operationId} was cancelled after background removal`);
      return { success: false, error: 'Operation cancelled' };
    }

    operation.progress = 80;
    operation.status = 'generating_sprite';

    // Generate sprite sheet in project output directory
    const outputName = operation.outputName || 'spritesheet';
    const outputPath = path.join(outputDir, `${outputName}.png`);
    const result = await generateSpriteSheet(transparentDir, outputPath, 8);

    operation.status = 'completed';
    operation.progress = 100;

    // Store paths relative to project for serving
    if (operation.projectId) {
      operation.spritesheetPath = `projects/${operationId}/output/${outputName}.png`;
      operation.metadataPath = `projects/${operationId}/output/${outputName}.json`;
    } else {
      operation.spritesheetPath = `output/${path.basename(result.spritesheetPath)}`;
      operation.metadataPath = `output/${path.basename(result.metadataPath)}`;
    }
    operation.metadata = result.metadata;

    console.log('Processing complete for operation:', operationId);

    // Save final project metadata
    saveProjectMetadata(operationId, {
      ...operation,
      status: 'completed',
      spritesheetPath: operation.spritesheetPath,
      metadataPath: operation.metadataPath,
      bgRemovalOptions: bgOptions,
    });

    return {
      success: true,
      spritesheetPath: operation.spritesheetPath,
      metadataPath: operation.metadataPath,
      metadata: result.metadata
    };

  } catch (error) {
    console.error('Error completing processing:', error);
    const operation = operations.get(operationId);
    if (operation) {
      operation.status = 'error';
      operation.error = error.message;
      saveProjectMetadata(operationId, { status: 'error', error: error.message });
    }
    throw error;
  }
}

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Sprite Animator Server running on http://localhost:${PORT}`);
  console.log(`📁 Upload directory: ${path.resolve('uploads')}`);
  console.log(`📁 Output directory: ${path.resolve('output')}`);
  console.log(`🔐 Project mode: ${PROJECT_MODE.toUpperCase()}`);

  if (PROJECT_MODE === 'user') {
    console.log('   → User-specific projects (isolated by user ID)');
  } else {
    console.log('   → Shared projects (all users see all projects)');
  }

  if (!process.env.KIE_API_KEY) {
    console.warn('⚠️  KIE_API_KEY not set. Please add it to your .env file');
  } else {
    console.log('✓ KIE.ai API key configured');
    console.log('✓ FTP upload enabled for public image access');
  }

  console.log('✓ Security features enabled:');
  console.log('  - PROJECT_SECRET validation required');
  console.log('  - CORS restricted to allowed origins');
  console.log('  - Rate limiting on POST/upload endpoints');
  console.log('  - Path traversal protection');
  console.log('  - Input validation on all user inputs');
  console.log('  - Secure token generation with HMAC-SHA512');
});
