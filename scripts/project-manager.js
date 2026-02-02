import fs from 'fs';
import path from 'path';

const PROJECTS_DIR = 'projects';

// Ensure projects directory exists
if (!fs.existsSync(PROJECTS_DIR)) {
  fs.mkdirSync(PROJECTS_DIR, { recursive: true });
}

/**
 * Generate a project name from a prompt
 */
export function generateProjectName(prompt) {
  if (!prompt) return 'untitled-project';
  
  // Take first 40 chars, lowercase, replace spaces with dashes, remove special chars
  return prompt
    .toLowerCase()
    .substring(0, 40)
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || 'untitled-project';
}

/**
 * Get all project directories for a project
 */
export function getProjectPaths(projectId) {
  const projectDir = path.join(PROJECTS_DIR, projectId);
  return {
    root: projectDir,
    frames: path.join(projectDir, 'frames'),
    transparent: path.join(projectDir, 'transparent'),
    cropped: path.join(projectDir, 'cropped'),
    output: path.join(projectDir, 'output'),
    metadataFile: path.join(projectDir, 'project.json'),
  };
}

/**
 * Check if cropped frames exist for a project
 */
export function hasCroppedFrames(projectId) {
  const paths = getProjectPaths(projectId);
  if (!fs.existsSync(paths.cropped)) return false;
  
  const files = fs.readdirSync(paths.cropped).filter(f => f.startsWith('frame_') && f.endsWith('.png'));
  return files.length > 0;
}

/**
 * Get the best available frames directory (cropped if exists, else transparent)
 */
export function getBestFramesDir(projectId) {
  const paths = getProjectPaths(projectId);
  if (hasCroppedFrames(projectId)) {
    return paths.cropped;
  }
  return paths.transparent;
}

/**
 * Create project directories
 */
export function createProjectDirectories(projectId) {
  const paths = getProjectPaths(projectId);
  
  Object.values(paths).forEach(p => {
    if (!p.endsWith('.json') && !fs.existsSync(p)) {
      fs.mkdirSync(p, { recursive: true });
    }
  });
  
  return paths;
}

/**
 * Save project metadata to disk
 */
export function saveProjectMetadata(projectId, metadata) {
  const paths = getProjectPaths(projectId);
  
  // Ensure project directory exists
  if (!fs.existsSync(paths.root)) {
    fs.mkdirSync(paths.root, { recursive: true });
  }
  
  const fullMetadata = {
    ...metadata,
    id: projectId,
    updatedAt: new Date().toISOString(),
  };
  
  if (!fullMetadata.createdAt) {
    fullMetadata.createdAt = fullMetadata.updatedAt;
  }
  
  fs.writeFileSync(paths.metadataFile, JSON.stringify(fullMetadata, null, 2));
  return fullMetadata;
}

/**
 * Load project metadata from disk
 */
export function loadProjectMetadata(projectId) {
  const paths = getProjectPaths(projectId);
  
  if (!fs.existsSync(paths.metadataFile)) {
    return null;
  }
  
  try {
    const data = fs.readFileSync(paths.metadataFile, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    console.error(`Error loading project ${projectId}:`, error);
    return null;
  }
}

/**
 * List all projects with metadata
 */
export function listProjects() {
  if (!fs.existsSync(PROJECTS_DIR)) {
    return [];
  }
  
  const projects = [];
  const dirs = fs.readdirSync(PROJECTS_DIR);
  
  for (const dir of dirs) {
    const projectPath = path.join(PROJECTS_DIR, dir);
    const stat = fs.statSync(projectPath);
    
    if (stat.isDirectory()) {
      const metadata = loadProjectMetadata(dir);
      if (metadata) {
        // Add thumbnail path if first frame exists
        const paths = getProjectPaths(dir);
        const thumbnailPath = path.join(paths.frames, 'frame_0001.png');
        if (fs.existsSync(thumbnailPath)) {
          metadata.thumbnail = `/projects/${dir}/frames/frame_0001.png`;
        }
        
        // Count frames if not in metadata
        if (!metadata.frameCount && fs.existsSync(paths.frames)) {
          const frames = fs.readdirSync(paths.frames).filter(f => f.startsWith('frame_'));
          metadata.frameCount = frames.length;
        }
        
        projects.push(metadata);
      }
    }
  }
  
  // Sort by updatedAt descending (newest first)
  projects.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  
  return projects;
}

/**
 * Delete a project and all its files
 */
export function deleteProject(projectId) {
  const paths = getProjectPaths(projectId);
  
  if (!fs.existsSync(paths.root)) {
    return { success: false, error: 'Project not found' };
  }
  
  try {
    // Recursively delete project directory
    fs.rmSync(paths.root, { recursive: true, force: true });
    return { success: true };
  } catch (error) {
    console.error(`Error deleting project ${projectId}:`, error);
    return { success: false, error: error.message };
  }
}

/**
 * Check if a project exists
 */
export function projectExists(projectId) {
  const paths = getProjectPaths(projectId);
  return fs.existsSync(paths.root);
}

/**
 * Get project video path
 */
export function getProjectVideoPath(projectId) {
  const paths = getProjectPaths(projectId);
  const videoPath = path.join(paths.root, 'video.mp4');
  return fs.existsSync(videoPath) ? videoPath : null;
}

/**
 * Copy uploaded image to project directory
 */
export function copySourceImage(projectId, sourcePath, originalName) {
  const paths = getProjectPaths(projectId);
  const ext = path.extname(originalName) || '.png';
  const destPath = path.join(paths.root, `source${ext}`);
  
  fs.copyFileSync(sourcePath, destPath);
  return destPath;
}

