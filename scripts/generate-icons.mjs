// Gera os ícones PNG do PWA a partir de public/favicon.svg, sem depender da internet.
// Uso: node scripts/generate-icons.mjs
import sharp from 'sharp';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const svg = await readFile(new URL('../public/favicon.svg', import.meta.url));
const targets = [
  ['pwa-192x192.png', 192],
  ['pwa-512x512.png', 512],
  ['maskable-512x512.png', 512], // a bola fica dentro da área segura central
  ['apple-touch-icon.png', 180],
];
for (const [name, size] of targets) {
  await sharp(svg, { density: 300 }).resize(size, size).png().toFile(fileURLToPath(new URL(`../public/${name}`, import.meta.url)));
  console.log('gerado', name);
}
