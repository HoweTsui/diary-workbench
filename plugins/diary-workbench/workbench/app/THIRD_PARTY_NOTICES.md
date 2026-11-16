# Amicro activity heatmap

`src/MonoActivityHeatmap.jsx` adapts the 20-week, seven-day square grid and blue accent of [MonoActivityHeatmap](https://github.com/Subhan-code/Amicro--Micro-transitions-/blob/main/src/components/mono-charts/MonoActivityHeatmap.tsx).

Changes: light-only design tokens, real diary illustration data instead of random demo data, accurate month/date labels, keyboard-accessible buttons, selected-date navigation, no Tailwind/Motion runtime dependency.

MIT License

Copyright (c) 2026 SYED  SUBHAN UDDIN

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

Existing reader and diary/graph carriers retain their own notices in their original directories and read-only build copies.

## Shared image runtime

The workbench provisions Pillow 12.3.0 and pillow-heif 1.8.1 into a private, shared Python environment using platform binary wheels. Their own license notices and bundled codec notices remain in those installed distributions. Sources: https://python-pillow.org/ and https://github.com/bigcat88/pillow_heif . The existing heic-convert/libheif-js worker is retained as an independent HEIF decode fallback.
