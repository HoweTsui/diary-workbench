"""Run the canonical builder with the workbench's shared image runtime."""
import runpy
import sys
from pathlib import Path

try:
    import pillow_heif
    pillow_heif.register_heif_opener()
except ImportError:
    pass  # Legacy PNG/JPEG documents still work without a HEIF input.

if __name__ == '__main__':
    script = Path(sys.argv[1]).resolve()
    sys.argv = [str(script), *sys.argv[2:]]
    sys.path.insert(0, str(script.parent))
    runpy.run_path(str(script), run_name='__main__')
