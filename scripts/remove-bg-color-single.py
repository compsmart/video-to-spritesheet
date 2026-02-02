#!/usr/bin/env python3
"""
Single frame background removal for reprocessing.
Supports both flood fill and replace all modes.

Usage: python remove-bg-color-single.py <input_file> <output_file> <hex_color> <tolerance> [mode]
  - hex_color: Background color in hex format (e.g., #00FF00 for green) or 'auto'
  - tolerance: Color matching tolerance 0-255
  - mode: 'flood' (default) or 'replace'
"""

import sys
import os
from PIL import Image
import numpy as np
from collections import deque

def hex_to_rgb(hex_color):
    """Convert hex color string to RGB tuple."""
    hex_color = hex_color.lstrip('#')
    return tuple(int(hex_color[i:i+2], 16) for i in (0, 2, 4))

def color_distance(c1, c2):
    """Calculate Euclidean distance between two RGB colors."""
    return np.sqrt(sum((int(a) - int(b)) ** 2 for a, b in zip(c1, c2)))

def is_black_pixel(pixel_rgb):
    """Check if a pixel is black (handles uint8 overflow safely)."""
    return int(pixel_rgb[0]) + int(pixel_rgb[1]) + int(pixel_rgb[2]) < 30

def auto_detect_bg_color(img_array):
    """Auto-detect background color from image edges."""
    height, width = img_array.shape[:2]
    
    # Sample from corners
    corner_pixels = [
        tuple(img_array[0, 0][:3]),
        tuple(img_array[0, width-1][:3]),
        tuple(img_array[height-1, 0][:3]),
        tuple(img_array[height-1, width-1][:3]),
    ]
    
    # Sample from edges
    edge_pixels = []
    sample_count = 20
    
    for i in range(sample_count):
        x = int((width / sample_count) * i)
        y = int((height / sample_count) * i)
        edge_pixels.append(tuple(img_array[0, x][:3]))
        edge_pixels.append(tuple(img_array[height-1, x][:3]))
        edge_pixels.append(tuple(img_array[y, 0][:3]))
        edge_pixels.append(tuple(img_array[y, width-1][:3]))
    
    all_pixels = corner_pixels * 3 + edge_pixels
    
    # Filter out black pixels
    non_black_pixels = [p for p in all_pixels if sum(p) > 50]
    
    if not non_black_pixels:
        return (0, 255, 0)  # Default green
    
    # Group similar colors
    color_counts = {}
    for pixel in non_black_pixels:
        r = round(pixel[0] / 8) * 8
        g = round(pixel[1] / 8) * 8
        b = round(pixel[2] / 8) * 8
        key = (r, g, b)
        color_counts[key] = color_counts.get(key, 0) + 1
    
    most_common = max(color_counts.items(), key=lambda x: x[1])
    return most_common[0]

def flood_fill_black_edges(img_array):
    """Remove black letterboxing from edges."""
    height, width = img_array.shape[:2]
    mask = np.zeros((height, width), dtype=bool)
    visited = np.zeros((height, width), dtype=bool)
    queue = deque()
    
    # Add all edge pixels
    for x in range(width):
        queue.append((0, x))
        queue.append((height - 1, x))
    for y in range(height):
        queue.append((y, 0))
        queue.append((y, width - 1))
    
    while queue:
        y, x = queue.popleft()
        
        if y < 0 or y >= height or x < 0 or x >= width:
            continue
        if visited[y, x]:
            continue
        
        visited[y, x] = True
        pixel = img_array[y, x]
        pixel_rgb = pixel[:3] if len(pixel) == 4 else pixel
        is_black = is_black_pixel(pixel_rgb)
        
        if is_black:
            mask[y, x] = True
            for dy, dx in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
                ny, nx = y + dy, x + dx
                if 0 <= ny < height and 0 <= nx < width and not visited[ny, nx]:
                    neighbor_pixel = img_array[ny, nx]
                    neighbor_rgb = neighbor_pixel[:3] if len(neighbor_pixel) == 4 else neighbor_pixel
                    if is_black_pixel(neighbor_rgb):
                        queue.append((ny, nx))
    
    return mask

def flood_fill_background(img_array, target_color, tolerance, exclude_mask):
    """Flood fill background color from edges."""
    height, width = img_array.shape[:2]
    mask = np.zeros((height, width), dtype=bool)
    visited = np.zeros((height, width), dtype=bool)
    queue = deque()
    
    edge_tolerance = max(5, tolerance * 0.5)
    
    # Add edge pixels that match background
    for x in range(width):
        for y_pos in [0, height - 1]:
            pixel = img_array[y_pos, x]
            pixel_rgb = pixel[:3] if len(pixel) == 4 else pixel
            is_black = is_black_pixel(pixel_rgb)
            if color_distance(pixel_rgb, target_color) <= edge_tolerance and not is_black and not exclude_mask[y_pos, x]:
                queue.append((y_pos, x))
    
    for y in range(height):
        for x_pos in [0, width - 1]:
            pixel = img_array[y, x_pos]
            pixel_rgb = pixel[:3] if len(pixel) == 4 else pixel
            is_black = is_black_pixel(pixel_rgb)
            if color_distance(pixel_rgb, target_color) <= edge_tolerance and not is_black and not exclude_mask[y, x_pos]:
                queue.append((y, x_pos))
    
    while queue:
        y, x = queue.popleft()
        
        if y < 0 or y >= height or x < 0 or x >= width:
            continue
        if visited[y, x] or exclude_mask[y, x]:
            continue
        
        visited[y, x] = True
        pixel = img_array[y, x]
        pixel_rgb = pixel[:3] if len(pixel) == 4 else pixel
        is_black = is_black_pixel(pixel_rgb)
        
        if color_distance(pixel_rgb, target_color) <= tolerance and not is_black:
            mask[y, x] = True
            
            for dy, dx in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
                ny, nx = y + dy, x + dx
                if 0 <= ny < height and 0 <= nx < width and not visited[ny, nx] and not exclude_mask[ny, nx]:
                    neighbor_pixel = img_array[ny, nx]
                    neighbor_rgb = neighbor_pixel[:3] if len(neighbor_pixel) == 4 else neighbor_pixel
                    neighbor_is_black = is_black_pixel(neighbor_rgb)
                    if color_distance(neighbor_rgb, target_color) <= tolerance and not neighbor_is_black:
                        queue.append((ny, nx))
    
    return mask

def replace_all_matching(img_array, target_color, tolerance):
    """Replace ALL pixels matching the target color (no flood fill)."""
    height, width = img_array.shape[:2]
    mask = np.zeros((height, width), dtype=bool)
    
    for y in range(height):
        for x in range(width):
            pixel = img_array[y, x]
            pixel_rgb = pixel[:3] if len(pixel) == 4 else pixel
            
            if color_distance(pixel_rgb, target_color) <= tolerance:
                mask[y, x] = True
    
    return mask

def dilate_mask(mask, iterations=1):
    """Expand the mask to catch anti-aliased edges."""
    try:
        from scipy import ndimage
        return ndimage.binary_dilation(mask, iterations=iterations)
    except ImportError:
        return mask

def remove_green_fringe(img_array, mask, bg_color, tolerance):
    """Remove green-tinted fringe pixels near the mask edge."""
    try:
        from scipy import ndimage
        height, width = img_array.shape[:2]
        
        # Find fringe area (pixels near mask but not masked)
        fringe_area = ndimage.binary_dilation(mask, iterations=3) & ~mask
        
        for y in range(height):
            for x in range(width):
                if fringe_area[y, x]:
                    pixel = img_array[y, x]
                    r, g, b = int(pixel[0]), int(pixel[1]), int(pixel[2])
                    
                    # Detect green-tinted pixels
                    is_greenish = g > r and g > b
                    dist_to_bg = color_distance(pixel[:3], bg_color)
                    
                    if is_greenish and dist_to_bg < tolerance * 2:
                        mask[y, x] = True
        
        return mask
    except ImportError:
        return mask

def feather_edges(img_array, mask, feather_radius=1):
    """
    Apply feathering to smooth the edges between transparent and opaque areas.
    Creates a gradual alpha transition instead of hard edges.
    """
    try:
        from scipy import ndimage
        
        height, width = img_array.shape[:2]
        
        # Find the edge region (pixels near the boundary)
        eroded = ndimage.binary_erosion(mask, iterations=feather_radius)
        dilated = ndimage.binary_dilation(mask, iterations=feather_radius)
        
        # Edge region is between eroded and dilated
        edge_region = dilated & ~eroded
        
        # Calculate distance from the mask edge for feathering
        dist_from_opaque = ndimage.distance_transform_edt(mask)
        
        # Apply feathering to edge pixels
        for y in range(height):
            for x in range(width):
                if edge_region[y, x] and mask[y, x]:
                    dist = dist_from_opaque[y, x]
                    
                    if dist <= feather_radius:
                        # Smooth falloff using smoothstep
                        t = dist / feather_radius
                        alpha_factor = t * t * (3 - 2 * t)
                        
                        current_alpha = img_array[y, x, 3]
                        new_alpha = int(current_alpha * (1 - alpha_factor))
                        img_array[y, x, 3] = new_alpha
        
        return img_array
    except ImportError:
        return img_array

def remove_background(input_path, output_path, bg_color, tolerance, mode='flood', edge_cleanup=2, feather=1):
    """Remove background from a single image."""
    try:
        img = Image.open(input_path).convert('RGBA')
        img_array = np.array(img)
        
        if mode == 'replace':
            mask = replace_all_matching(img_array, bg_color, tolerance)
        else:
            # Two-pass flood fill
            black_mask = flood_fill_black_edges(img_array)
            bg_mask = flood_fill_background(img_array, bg_color, tolerance, black_mask)
            mask = black_mask | bg_mask
        
        # Edge cleanup: expand mask and remove fringe
        if edge_cleanup > 0:
            mask = dilate_mask(mask, iterations=edge_cleanup)
            mask = remove_green_fringe(img_array, mask, bg_color, tolerance)
        
        img_array[mask, 3] = 0
        
        # Apply feathering to smooth the edges
        if feather > 0:
            img_array = feather_edges(img_array, mask, feather_radius=feather)
        
        result = Image.fromarray(img_array)
        result.save(output_path, 'PNG')
        
        return True
    except Exception as e:
        print(f"Error: {e}", file=sys.stderr)
        return False

def main():
    if len(sys.argv) < 5:
        print("Usage: python remove-bg-color-single.py <input_file> <output_file> <hex_color> <tolerance> [mode] [edge_cleanup] [feather]")
        sys.exit(1)
    
    input_file = sys.argv[1]
    output_file = sys.argv[2]
    hex_color = sys.argv[3]
    tolerance = int(sys.argv[4])
    mode = sys.argv[5] if len(sys.argv) > 5 else "flood"
    edge_cleanup = int(sys.argv[6]) if len(sys.argv) > 6 else 2
    feather = int(sys.argv[7]) if len(sys.argv) > 7 else 1
    
    # Auto-detect color if requested
    if hex_color.lower() == "auto":
        img = Image.open(input_file).convert('RGBA')
        img_array = np.array(img)
        bg_color = auto_detect_bg_color(img_array)
        print(f"Auto-detected: #{bg_color[0]:02X}{bg_color[1]:02X}{bg_color[2]:02X}")
    else:
        bg_color = hex_to_rgb(hex_color)
    
    if remove_background(input_file, output_file, bg_color, tolerance, mode, edge_cleanup, feather):
        print(f"Processed: {os.path.basename(input_file)}")
    else:
        print(f"Failed: {os.path.basename(input_file)}")
        sys.exit(1)

if __name__ == "__main__":
    main()

