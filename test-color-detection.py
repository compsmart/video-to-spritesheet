#!/usr/bin/env python3
"""
Test script to analyze edge colors in video frames
"""

import os
import sys
from PIL import Image
import numpy as np
from collections import Counter

def get_edge_colors(image_path, sample_count=20):
    """Get colors from edges of an image."""
    img = Image.open(image_path).convert('RGB')
    img_array = np.array(img)
    height, width = img_array.shape[:2]
    
    edge_pixels = []
    
    # Sample from all 4 edges
    for i in range(sample_count):
        # Top edge
        x = int((width / sample_count) * i)
        edge_pixels.append(tuple(img_array[0, x]))
        
        # Bottom edge
        edge_pixels.append(tuple(img_array[height-1, x]))
        
        # Left edge
        y = int((height / sample_count) * i)
        edge_pixels.append(tuple(img_array[y, 0]))
        
        # Right edge
        edge_pixels.append(tuple(img_array[y, width-1]))
    
    # Add corners (weighted more)
    corners = [
        tuple(img_array[0, 0]),
        tuple(img_array[0, width-1]),
        tuple(img_array[height-1, 0]),
        tuple(img_array[height-1, width-1]),
    ]
    edge_pixels.extend(corners * 3)  # Weight corners
    
    return edge_pixels

def rgb_to_hex(rgb):
    """Convert RGB tuple to hex string."""
    return '#{:02X}{:02X}{:02X}'.format(*rgb)

def analyze_frame(image_path):
    """Analyze a single frame and return dominant edge color."""
    edge_pixels = get_edge_colors(image_path)
    
    # Round colors to nearest 8 for grouping
    rounded = []
    for r, g, b in edge_pixels:
        rounded.append((
            min(round(r / 8) * 8, 255),
            min(round(g / 8) * 8, 255),
            min(round(b / 8) * 8, 255)
        ))
    
    # Count occurrences
    color_counts = Counter(rounded)
    
    # Get most common
    most_common = color_counts.most_common(5)
    
    return most_common, edge_pixels

def main():
    frames_dir = sys.argv[1] if len(sys.argv) > 1 else 'temp/frames'
    
    if not os.path.exists(frames_dir):
        print(f"Directory not found: {frames_dir}")
        return
    
    # Get all frame files
    frames = sorted([f for f in os.listdir(frames_dir) if f.endswith('.png')])
    
    if not frames:
        print(f"No PNG files found in {frames_dir}")
        return
    
    print(f"Analyzing {len(frames)} frames in {frames_dir}\n")
    print("=" * 60)
    
    # Analyze first, middle, and last frames
    sample_frames = [frames[0]]
    if len(frames) > 2:
        sample_frames.append(frames[len(frames)//2])
    if len(frames) > 1:
        sample_frames.append(frames[-1])
    
    all_colors = []
    
    for frame_name in sample_frames:
        frame_path = os.path.join(frames_dir, frame_name)
        most_common, edge_pixels = analyze_frame(frame_path)
        all_colors.extend(edge_pixels)
        
        print(f"\n[Frame] {frame_name}")
        print("-" * 40)
        print("Top 5 edge colors (rounded to nearest 8):")
        for i, (color, count) in enumerate(most_common):
            hex_color = rgb_to_hex(color)
            pct = (count / len(edge_pixels)) * 100
            print(f"  {i+1}. {hex_color} - RGB{color} - {count} samples ({pct:.1f}%)")
    
    # Overall analysis
    print("\n" + "=" * 60)
    print("OVERALL ANALYSIS (all sampled frames)")
    print("=" * 60)
    
    # Round all colors
    rounded_all = []
    for r, g, b in all_colors:
        rounded_all.append((
            min(round(r / 8) * 8, 255),
            min(round(g / 8) * 8, 255),
            min(round(b / 8) * 8, 255)
        ))
    
    overall_counts = Counter(rounded_all)
    print("\nTop 5 overall edge colors:")
    for i, (color, count) in enumerate(overall_counts.most_common(5)):
        hex_color = rgb_to_hex(color)
        pct = (count / len(rounded_all)) * 100
        print(f"  {i+1}. {hex_color} - RGB{color} - {count} samples ({pct:.1f}%)")
    
    # Recommendation
    top_color = overall_counts.most_common(1)[0][0]
    top_hex = rgb_to_hex(top_color)
    print(f"\n>>> RECOMMENDED BACKGROUND COLOR: {top_hex}")
    print(f"   RGB: {top_color}")
    
    # Check specific colors
    print("\n" + "-" * 40)
    print("Checking specific colors:")
    
    check_colors = [
        ('#D9DDDF', (217, 221, 223)),
        ('#D8D8E0', (216, 216, 224)),
        ('#FFFFFF', (255, 255, 255)),
        ('#00FF00', (0, 255, 0)),
    ]
    
    for hex_name, rgb in check_colors:
        # Count similar colors (within tolerance of 16)
        similar_count = 0
        for pixel in all_colors:
            dist = np.sqrt(sum((a - b) ** 2 for a, b in zip(pixel, rgb)))
            if dist < 30:  # tolerance
                similar_count += 1
        pct = (similar_count / len(all_colors)) * 100
        print(f"  {hex_name}: {similar_count} matches ({pct:.1f}%)")

if __name__ == "__main__":
    main()

