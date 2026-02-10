#!/usr/bin/env python3
"""
Detect the most common background color from image edges.
Usage: python detect-bg-color.py <image_path>
Output: Hex color code (e.g., #00FF00)
"""

import sys
import os
from PIL import Image
import numpy as np

def detect_bg_color(image_path):
    """Detect background color by sampling edge pixels."""
    try:
        img = Image.open(image_path).convert('RGBA')
        arr = np.array(img)
        height, width = arr.shape[:2]
        
        # Sample corners
        corners = [
            tuple(arr[0, 0][:3]),
            tuple(arr[0, width-1][:3]),
            tuple(arr[height-1, 0][:3]),
            tuple(arr[height-1, width-1][:3]),
        ]
        
        # Sample edges
        edges = []
        sample_count = 20
        for i in range(sample_count):
            x = int((width / sample_count) * i)
            y = int((height / sample_count) * i)
            edges.append(tuple(arr[0, x][:3]))
            edges.append(tuple(arr[height-1, x][:3]))
            edges.append(tuple(arr[y, 0][:3]))
            edges.append(tuple(arr[y, width-1][:3]))
        
        # Combine all sampled pixels, weight corners higher
        all_pixels = corners * 3 + edges
        
        # Filter out black pixels (letterboxing)
        non_black = [p for p in all_pixels if int(p[0]) + int(p[1]) + int(p[2]) > 50]
        
        if not non_black:
            print('#00FF00')  # Default to green
            return
        
        # Group similar colors (quantize to reduce noise)
        color_counts = {}
        for p in non_black:
            r = min(round(p[0] / 8) * 8, 255)
            g = min(round(p[1] / 8) * 8, 255)
            b = min(round(p[2] / 8) * 8, 255)
            key = (r, g, b)
            color_counts[key] = color_counts.get(key, 0) + 1
        
        # Find most common color
        most_common = max(color_counts.items(), key=lambda x: x[1])
        r, g, b = most_common[0]
        print(f'#{r:02X}{g:02X}{b:02X}')
        
    except Exception as e:
        print('#00FF00', file=sys.stderr)  # Default to green on error
        sys.exit(1)

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python detect-bg-color.py <image_path>")
        sys.exit(1)
    
    image_path = sys.argv[1]
    if not os.path.exists(image_path):
        print('#00FF00')  # Default if file not found
        sys.exit(1)
    
    detect_bg_color(image_path)

