"""
Background removal script using rembg
"""
import sys
from rembg import remove
from PIL import Image

def remove_background(input_path, output_path):
    """Remove background from image"""
    try:
        # Open input image
        input_image = Image.open(input_path)
        
        # Remove background
        output_image = remove(input_image)
        
        # Save output image
        output_image.save(output_path)
        
        return True
    except Exception as e:
        print(f"Error: {e}", file=sys.stderr)
        return False

if __name__ == "__main__":
    if len(sys.argv) != 3:
        print("Usage: python remove-bg.py <input_path> <output_path>")
        sys.exit(1)
    
    input_path = sys.argv[1]
    output_path = sys.argv[2]
    
    success = remove_background(input_path, output_path)
    sys.exit(0 if success else 1)

