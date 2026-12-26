"""Render an SVG into a multi-size favicon.ico (needs rsvg-convert).

Usage: python3 tools/build_favicon.py in.svg out.ico
"""
import struct
import subprocess
import sys

SIZES = (16, 32, 48, 256)

src, out = sys.argv[1:3]
pngs = [
    subprocess.run(["rsvg-convert", "-w", str(s), "-h", str(s), src],
                   check=True, capture_output=True).stdout
    for s in SIZES
]
header = struct.pack("<HHH", 0, 1, len(SIZES))
offset = len(header) + 16 * len(SIZES)
for size, png in zip(SIZES, pngs):
    # A size byte of 0 means 256
    header += struct.pack("<BBBBHHII", size % 256, size % 256, 0, 0, 1, 32, len(png), offset)
    offset += len(png)
with open(out, "wb") as f:
    f.write(header + b"".join(pngs))
