#!/usr/bin/env python3
"""
Background removal using flood fill from edges.
Removes background color only where it's connected to the image boundary,
preserving the same color inside the character.

Usage: python remove-bg-color.py <input_dir> <output_dir> [hex_color] [tolerance]
  - hex_color: Background color in hex format (e.g., #00FF00 for green)
  - tolerance: Color matching tolerance 0-255 (default: 30)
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

def rgb_to_hex(rgb):
    """Convert RGB tuple to hex string."""
    return '#{:02X}{:02X}{:02X}'.format(*rgb)

def auto_detect_bg_color(img_array):
    """
    Auto-detect background color from image edges.
    Ignores black letterboxing from Veo.
    Focuses on corners and edge centers for more reliable detection.
    """
    height, width = img_array.shape[:2]
    
    # Sample from corners first (most likely to be pure background)
    corner_pixels = [
        tuple(img_array[0, 0][:3]),  # Top-left
        tuple(img_array[0, width-1][:3]),  # Top-right
        tuple(img_array[height-1, 0][:3]),  # Bottom-left
        tuple(img_array[height-1, width-1][:3]),  # Bottom-right
    ]
    
    # Sample from edge centers (avoiding character which is usually centered)
    edge_pixels = []
    sample_count = 20
    
    # Top edge center (avoid left/right 25% where character might be)
    left_margin = width // 4
    right_margin = width - width // 4
    for i in range(sample_count):
        x = left_margin + int(((right_margin - left_margin) / sample_count) * i)
        edge_pixels.append(tuple(img_array[0, x][:3]))
    
    # Bottom edge center
    for i in range(sample_count):
        x = left_margin + int(((right_margin - left_margin) / sample_count) * i)
        edge_pixels.append(tuple(img_array[height-1, x][:3]))
    
    # Left edge center (avoid top/bottom 25%)
    top_margin = height // 4
    bottom_margin = height - height // 4
    for i in range(sample_count):
        y = top_margin + int(((bottom_margin - top_margin) / sample_count) * i)
        edge_pixels.append(tuple(img_array[y, 0][:3]))
    
    # Right edge center
    for i in range(sample_count):
        y = top_margin + int(((bottom_margin - top_margin) / sample_count) * i)
        edge_pixels.append(tuple(img_array[y, width-1][:3]))
    
    # Combine corners (weighted more) and edge centers
    all_pixels = corner_pixels * 3 + edge_pixels  # Corners weighted 3x
    
    # Filter out black pixels (letterboxing)
    non_black_pixels = [p for p in all_pixels if sum(p) > 50]
    
    if not non_black_pixels:
        # If all edge pixels are black, sample from center
        cx, cy = width // 2, height // 2
        return tuple(img_array[cy, cx][:3])
    
    # Group similar colors (round to nearest 8 for tighter grouping)
    color_counts = {}
    for pixel in non_black_pixels:
        # Round to nearest 8 to group similar colors
        r = min(round(pixel[0] / 8) * 8, 255)
        g = min(round(pixel[1] / 8) * 8, 255)
        b = min(round(pixel[2] / 8) * 8, 255)
        key = (r, g, b)
        color_counts[key] = color_counts.get(key, 0) + 1
    
    # Return most common non-black color
    most_common = max(color_counts.items(), key=lambda x: x[1])
    return most_common[0]

def color_distance(c1, c2):
    """Calculate Euclidean distance between two RGB colors."""
    return np.sqrt(sum((int(a) - int(b)) ** 2 for a, b in zip(c1, c2)))

def is_black_pixel(pixel_rgb):
    """Check if a pixel is black (handles uint8 overflow safely)."""
    return int(pixel_rgb[0]) + int(pixel_rgb[1]) + int(pixel_rgb[2]) < 30

def flood_fill_black_edges(img_array):
    """
    First pass: Remove black letterboxing from edges only.
    Returns a mask where True = black pixels on edges to be removed.
    """
    height, width = img_array.shape[:2]
    mask = np.zeros((height, width), dtype=bool)
    visited = np.zeros((height, width), dtype=bool)
    queue = deque()
    
    # Add all edge pixels to queue
    for x in range(width):
        queue.append((0, x))  # Top edge
        queue.append((height - 1, x))  # Bottom edge
    for y in range(height):
        queue.append((y, 0))  # Left edge
        queue.append((y, width - 1))  # Right edge
    
    # BFS flood fill for black pixels only
    while queue:
        y, x = queue.popleft()
        
        if y < 0 or y >= height or x < 0 or x >= width:
            continue
        if visited[y, x]:
            continue
        
        visited[y, x] = True
        
        # Get pixel color
        pixel = img_array[y, x]
        pixel_rgb = pixel[:3] if len(pixel) == 4 else pixel
        
        # Check if this pixel is black
        is_black = is_black_pixel(pixel_rgb)
        
        if is_black:
            mask[y, x] = True
            
            # Continue flood fill through black pixels
            for dy, dx in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
                ny, nx = y + dy, x + dx
                if 0 <= ny < height and 0 <= nx < width and not visited[ny, nx]:
                    neighbor_pixel = img_array[ny, nx]
                    neighbor_rgb = neighbor_pixel[:3] if len(neighbor_pixel) == 4 else neighbor_pixel
                    neighbor_is_black = is_black_pixel(neighbor_rgb)
                    if neighbor_is_black:
                        queue.append((ny, nx))
    
    return mask

def flood_fill_background_color(img_array, target_color, tolerance, exclude_mask):
    """
    Second pass: Remove background color from edges.
    The exclude_mask (from black removal) and black pixels act as barriers.
    Returns a mask where True = background pixels to be removed.
    """
    height, width = img_array.shape[:2]
    mask = np.zeros((height, width), dtype=bool)
    visited = np.zeros((height, width), dtype=bool)
    queue = deque()
    
    # Use a stricter tolerance for edge pixels
    edge_tolerance = max(5, tolerance * 0.5)
    
    # Add edge pixels that match background color (but not black or already excluded)
    for x in range(width):
        # Top edge
        pixel = img_array[0, x]
        pixel_rgb = pixel[:3] if len(pixel) == 4 else pixel
        is_black = is_black_pixel(pixel_rgb)
        matches_target = color_distance(pixel_rgb, target_color) <= edge_tolerance
        if matches_target and not is_black and not exclude_mask[0, x]:
            queue.append((0, x))
        
        # Bottom edge
        pixel = img_array[height - 1, x]
        pixel_rgb = pixel[:3] if len(pixel) == 4 else pixel
        is_black = is_black_pixel(pixel_rgb)
        matches_target = color_distance(pixel_rgb, target_color) <= edge_tolerance
        if matches_target and not is_black and not exclude_mask[height - 1, x]:
            queue.append((height - 1, x))
    
    for y in range(height):
        # Left edge
        pixel = img_array[y, 0]
        pixel_rgb = pixel[:3] if len(pixel) == 4 else pixel
        is_black = is_black_pixel(pixel_rgb)
        matches_target = color_distance(pixel_rgb, target_color) <= edge_tolerance
        if matches_target and not is_black and not exclude_mask[y, 0]:
            queue.append((y, 0))
        
        # Right edge
        pixel = img_array[y, width - 1]
        pixel_rgb = pixel[:3] if len(pixel) == 4 else pixel
        is_black = is_black_pixel(pixel_rgb)
        matches_target = color_distance(pixel_rgb, target_color) <= edge_tolerance
        if matches_target and not is_black and not exclude_mask[y, width - 1]:
            queue.append((y, width - 1))
    
    # BFS flood fill for background color
    while queue:
        y, x = queue.popleft()
        
        if y < 0 or y >= height or x < 0 or x >= width:
            continue
        if visited[y, x]:
            continue
        if exclude_mask[y, x]:  # Skip pixels already marked for removal (black edges)
            continue
        
        visited[y, x] = True
        
        # Get pixel color
        pixel = img_array[y, x]
        pixel_rgb = pixel[:3] if len(pixel) == 4 else pixel
        
        # Check if this pixel is black (character outline - acts as barrier)
        is_black = is_black_pixel(pixel_rgb)
        
        # Check if this pixel matches the target color within tolerance
        matches_target = color_distance(pixel_rgb, target_color) <= tolerance
        
        # Remove if matches background color (but not black)
        if matches_target and not is_black:
            mask[y, x] = True
            
            # Add neighboring pixels to queue
            # Black pixels won't match, so flood fill stops at character outline
            for dy, dx in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
                ny, nx = y + dy, x + dx
                if 0 <= ny < height and 0 <= nx < width and not visited[ny, nx] and not exclude_mask[ny, nx]:
                    neighbor_pixel = img_array[ny, nx]
                    neighbor_rgb = neighbor_pixel[:3] if len(neighbor_pixel) == 4 else neighbor_pixel
                    neighbor_is_black = is_black_pixel(neighbor_rgb)
                    neighbor_matches = color_distance(neighbor_rgb, target_color) <= tolerance
                    
                    # Only add if matches background color (black stops the flood fill)
                    if neighbor_matches and not neighbor_is_black:
                        queue.append((ny, nx))
    
    return mask

def flood_fill_from_edges(img_array, target_color, tolerance, also_remove_black=True):
    """
    Two-pass flood fill:
    1. First pass: Remove black letterboxing from edges (if any remain after cropping)
    2. Second pass: Remove background color (black outline acts as barrier)
    Returns a combined mask where True = pixels to be removed.
    """
    # First pass: Remove black edges (in case some remain after cropping)
    black_mask = np.zeros((img_array.shape[0], img_array.shape[1]), dtype=bool)
    if also_remove_black:
        black_mask = flood_fill_black_edges(img_array)
    
    # Second pass: Remove background color (black pixels act as barrier)
    bg_mask = flood_fill_background_color(img_array, target_color, tolerance, black_mask)
    
    # Combine masks
    combined_mask = black_mask | bg_mask
    
    return combined_mask

def replace_all_matching(img_array, target_color, tolerance):
    """
    Replace ALL pixels matching the target color (no flood fill).
    Fast but will remove matching colors inside character too.
    Use only when character has distinctly different colors from background.
    """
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
    """
    Expand the mask by a few pixels to catch anti-aliased edges.
    This removes the green fringe around characters.
    """
    from scipy import ndimage
    
    # Dilate the mask (expand transparent area)
    dilated = ndimage.binary_dilation(mask, iterations=iterations)
    return dilated

def remove_green_fringe(img_array, mask, bg_color, fringe_tolerance=60):
    """
    Remove green-tinted fringe pixels near the mask edge.
    These are anti-aliased pixels that blend green with character colors.
    """
    height, width = img_array.shape[:2]
    
    # Find edge pixels (pixels adjacent to masked pixels but not masked themselves)
    from scipy import ndimage
    
    # Dilate mask to find potential fringe area
    fringe_area = ndimage.binary_dilation(mask, iterations=3) & ~mask
    
    # Check each pixel in fringe area
    for y in range(height):
        for x in range(width):
            if fringe_area[y, x]:
                pixel = img_array[y, x]
                pixel_rgb = pixel[:3]
                
                # Check if pixel has significant green component (green fringe)
                r, g, b = int(pixel_rgb[0]), int(pixel_rgb[1]), int(pixel_rgb[2])
                
                # Detect green-tinted pixels:
                # Green channel is dominant and pixel is somewhat close to bg color
                is_greenish = g > r and g > b
                dist_to_bg = color_distance(pixel_rgb, bg_color)
                
                if is_greenish and dist_to_bg < fringe_tolerance * 2:
                    mask[y, x] = True
    
    return mask

def feather_edges(img_array, mask, feather_radius=2):
    """
    Apply feathering to smooth the edges between transparent and opaque areas.
    Creates a gradual alpha transition instead of hard edges.
    """
    from scipy import ndimage
    
    height, width = img_array.shape[:2]
    
    # Find the edge region (pixels near the boundary)
    # Erode the mask to find interior, dilate to find exterior
    eroded = ndimage.binary_erosion(mask, iterations=feather_radius)
    dilated = ndimage.binary_dilation(mask, iterations=feather_radius)
    
    # Edge region is between eroded and dilated
    edge_region = dilated & ~eroded
    
    # Calculate distance from the mask edge for feathering
    # Use distance transform from the inverted mask (distance to nearest opaque pixel)
    dist_from_opaque = ndimage.distance_transform_edt(mask)
    
    # Apply feathering to edge pixels
    for y in range(height):
        for x in range(width):
            if edge_region[y, x] and mask[y, x]:
                # Calculate alpha based on distance from edge
                dist = dist_from_opaque[y, x]
                
                if dist <= feather_radius:
                    # Smooth falloff using cosine interpolation
                    t = dist / feather_radius
                    # Use smooth step for nicer transition
                    alpha_factor = t * t * (3 - 2 * t)  # Smoothstep
                    
                    # Apply to alpha channel
                    current_alpha = img_array[y, x, 3]
                    new_alpha = int(current_alpha * (1 - alpha_factor))
                    img_array[y, x, 3] = new_alpha
    
    return img_array

def remove_background(input_path, output_path, bg_color, tolerance, mode='flood', edge_cleanup=2, feather=1):
    """Remove background from a single image.
    
    Args:
        mode: 'flood' for edge-connected flood fill, 'replace' for all matching pixels
        edge_cleanup: pixels to expand mask to catch anti-aliased edges (0 to disable)
        feather: pixels to feather/smooth edges (default: 1, 0 to disable)
    """
    try:
        # Open image and convert to RGBA
        img = Image.open(input_path).convert('RGBA')
        img_array = np.array(img)
        
        if mode == 'replace':
            # Replace all matching pixels (faster, but may affect interior)
            mask = replace_all_matching(img_array, bg_color, tolerance)
        else:
            # Two-pass flood fill: first black edges, then background color
            mask = flood_fill_from_edges(img_array, bg_color, tolerance)
        
        # Edge cleanup: expand mask to catch anti-aliased fringe pixels
        if edge_cleanup > 0:
            try:
                # First, dilate the mask slightly
                mask = dilate_mask(mask, iterations=edge_cleanup)
                
                # Also remove green-tinted fringe pixels
                mask = remove_green_fringe(img_array, mask, bg_color, tolerance)
            except ImportError:
                # scipy not available, skip edge cleanup
                pass
        
        # Apply mask - set alpha to 0 for background pixels
        img_array[mask, 3] = 0
        
        # Apply feathering to smooth the edges
        if feather > 0:
            try:
                img_array = feather_edges(img_array, mask, feather_radius=feather)
            except ImportError:
                # scipy not available, skip feathering
                pass
        
        # Save result
        result = Image.fromarray(img_array)
        result.save(output_path, 'PNG')
        
        return True
    except Exception as e:
        print(f"Error processing {input_path}: {e}", file=sys.stderr)
        return False

def process_frame(args):
    """Process a single frame (for multiprocessing)."""
    input_path, output_path, bg_color, tolerance, mode, edge_cleanup, feather = args
    success = remove_background(input_path, output_path, bg_color, tolerance, mode, edge_cleanup, feather)
    return '.' if success else 'x'

def main():
    if len(sys.argv) < 3:
        print("Usage: python remove-bg-color.py <input_dir> <output_dir> [hex_color|auto] [tolerance] [mode] [edge_cleanup] [feather]")
        print("  mode: 'flood' (default) or 'replace'")
        print("  edge_cleanup: pixels to expand mask for anti-aliasing (default: 2, 0 to disable)")
        print("  feather: pixels to smooth edges (default: 1, 0 to disable)")
        sys.exit(1)
    
    input_dir = sys.argv[1]
    output_dir = sys.argv[2]
    
    # Default to green screen color, or "auto" for auto-detection
    hex_color = sys.argv[3] if len(sys.argv) > 3 else "auto"
    tolerance = int(sys.argv[4]) if len(sys.argv) > 4 else 30  # Default tolerance: 30
    mode = sys.argv[5] if len(sys.argv) > 5 else "flood"  # 'flood' or 'replace'
    edge_cleanup = int(sys.argv[6]) if len(sys.argv) > 6 else 2  # Pixels to expand mask
    feather = int(sys.argv[7]) if len(sys.argv) > 7 else 1  # Pixels to feather edges
    
    # Create output directory if it doesn't exist
    if not os.path.exists(output_dir):
        os.makedirs(output_dir)
    
    # Get all image files
    files = sorted([f for f in os.listdir(input_dir) if f.lower().endswith(('.png', '.jpg', '.jpeg'))])
    
    if not files:
        print(f"No image files found in {input_dir}")
        sys.exit(1)
    
    # Auto-detect background color from first frame if requested
    if hex_color.lower() == "auto":
        first_frame = os.path.join(input_dir, files[0])
        img = Image.open(first_frame).convert('RGBA')
        img_array = np.array(img)
        bg_color = auto_detect_bg_color(img_array)
        hex_color = rgb_to_hex(bg_color)
        print(f"Auto-detected background color: {hex_color} -> RGB{bg_color}")
    else:
        # Convert hex to RGB
        bg_color = hex_to_rgb(hex_color)
        print(f"Background color: {hex_color} -> RGB{bg_color}")
    
    print(f"Tolerance: {tolerance}")
    print(f"Mode: {mode}")
    print(f"Edge cleanup: {edge_cleanup} pixels")
    print(f"Feather: {feather} pixels")
    print(f"Processing {len(files)} files...")
    
    # Prepare arguments for each frame
    args_list = []
    for filename in files:
        input_path = os.path.join(input_dir, filename)
        output_filename = os.path.splitext(filename)[0] + '.png'
        output_path = os.path.join(output_dir, output_filename)
        args_list.append((input_path, output_path, bg_color, tolerance, mode, edge_cleanup, feather))
    
    # Use multiprocessing for concurrent processing
    from multiprocessing import Pool, cpu_count
    
    num_workers = min(cpu_count(), 4)  # Use up to 4 workers to avoid memory issues
    
    with Pool(num_workers) as pool:
        results = pool.map(process_frame, args_list)
    
    for r in results:
        print(r, end='', flush=True)
    
    print(f"\nDone! Processed {len(files)} files using {num_workers} workers.")

if __name__ == "__main__":
    main()

