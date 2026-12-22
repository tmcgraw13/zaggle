"""Rebuilds every character GIF. Run with `make characters` (needs Pillow)."""
import draw, draw2, draw3, draw4, draw5  # noqa: F401  (each one draws its characters when imported)

print("Character GIFs written to", draw.os.path.normpath(draw.OUT))
