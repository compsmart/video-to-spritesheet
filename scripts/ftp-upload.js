/**
 * FTP Upload Module
 * 
 * Uploads files to FTP server for public access by KIE.ai API
 */

import { Client } from 'basic-ftp';
import path from 'path';
import fs from 'fs';

// FTP Configuration
const FTP_CONFIG = {
  host: '195.110.58.140',  // ftp.compsmart.co.uk
  port: 21,
  user: 'compsmart',
  password: 'Bfoster15!dr',
  uploadDir: '/home/compsmart/ftp/uploads',
  publicUrl: 'http://ftp.compsmart.co.uk'
};

/**
 * Upload a file to FTP server
 * 
 * @param {string} localPath - Local file path
 * @param {string} [remoteName] - Optional remote filename (defaults to local filename)
 * @returns {Promise<{success: boolean, url?: string, error?: string}>}
 */
export async function uploadToFtp(localPath, remoteName = null) {
  const client = new Client();
  client.ftp.verbose = false;  // Set to true for debugging
  
  try {
    // Use provided name or generate unique name
    const filename = remoteName || `${Date.now()}-${path.basename(localPath)}`;
    const remotePath = `${FTP_CONFIG.uploadDir}/${filename}`;
    
    console.log(`📤 Uploading to FTP: ${path.basename(localPath)} -> ${filename}`);
    
    // Connect to FTP server
    await client.access({
      host: FTP_CONFIG.host,
      port: FTP_CONFIG.port,
      user: FTP_CONFIG.user,
      password: FTP_CONFIG.password,
      secure: false  // Standard FTP (not FTPS)
    });
    
    // Upload file
    await client.uploadFrom(localPath, remotePath);
    
    // Build public URL
    const publicUrl = `${FTP_CONFIG.publicUrl}/${filename}`;
    
    console.log(`✓ Uploaded: ${publicUrl}`);
    
    return {
      success: true,
      url: publicUrl,
      filename: filename
    };
    
  } catch (error) {
    console.error('❌ FTP upload error:', error.message);
    return {
      success: false,
      error: error.message
    };
  } finally {
    client.close();
  }
}

/**
 * Upload multiple files to FTP server
 * 
 * @param {Array<{path: string, name?: string}>} files - Array of files to upload
 * @returns {Promise<Array<{success: boolean, url?: string, originalPath: string}>>}
 */
export async function uploadMultipleToFtp(files) {
  const results = [];
  
  for (const file of files) {
    const result = await uploadToFtp(file.path, file.name);
    results.push({
      ...result,
      originalPath: file.path
    });
  }
  
  return results;
}

/**
 * Delete a file from FTP server
 * 
 * @param {string} filename - Filename to delete
 * @returns {Promise<{success: boolean, error?: string}>}
 */
export async function deleteFromFtp(filename) {
  const client = new Client();
  
  try {
    await client.access({
      host: FTP_CONFIG.host,
      port: FTP_CONFIG.port,
      user: FTP_CONFIG.user,
      password: FTP_CONFIG.password,
      secure: false
    });
    
    const remotePath = `${FTP_CONFIG.uploadDir}/${filename}`;
    await client.remove(remotePath);
    
    console.log(`🗑️ Deleted from FTP: ${filename}`);
    
    return { success: true };
    
  } catch (error) {
    console.error('❌ FTP delete error:', error.message);
    return {
      success: false,
      error: error.message
    };
  } finally {
    client.close();
  }
}

export default {
  uploadToFtp,
  uploadMultipleToFtp,
  deleteFromFtp,
  FTP_CONFIG
};

