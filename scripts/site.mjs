// Copies the built library into docs, which GitHub Pages serves as the demo page.
import { copyFile } from 'node:fs/promises';

await copyFile(new URL('../dist/index.js', import.meta.url), new URL('../docs/index.js', import.meta.url));
