"""128px store icon for a VS Code extension."""
import sys
from PIL import Image, ImageDraw, ImageFont

STYLE = {"llm-price-lens": ("$", (124, 196, 255), (11, 13, 18)), "dep-vuln-lens": ("!", (47, 158, 68), (255, 255, 255))}
out, name = sys.argv[1], sys.argv[2]
glyph, bg, fg = STYLE[name]
img = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
d.rounded_rectangle([0, 0, 127, 127], radius=26, fill=bg + (255,))
try:
    font = ImageFont.truetype("arialbd.ttf", 92)
except OSError:
    font = ImageFont.load_default()
b = d.textbbox((0, 0), glyph, font=font)
d.text(((128 - (b[2] - b[0])) / 2 - b[0], (128 - (b[3] - b[1])) / 2 - b[1]), glyph, font=font, fill=fg + (255,))
img.save(out)
