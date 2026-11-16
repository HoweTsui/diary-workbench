import { promises as fs } from 'node:fs';
import heicConvert from 'heic-convert';

// Private temporary paths are supplied by imagePreview; originals are untouched.
const [, , input, output] = process.argv;
if (!input || !output) throw Error('HEIF worker requires temporary input and output paths.');
const bytes = await fs.readFile(input);
await fs.writeFile(output, await heicConvert({ buffer: bytes, format: 'PNG' }));
