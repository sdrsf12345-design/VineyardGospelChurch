import { createRequire } from 'node:module';

const require = createRequire('/Applications/Qoder.app/Contents/Resources/app.asar.unpacked/node_modules/');
const sharp = require('sharp');

const SRC = 'web/assets/src/emblem.png';
const OUT = 'web/assets/icons';
const BG = { r: 255, g: 255, b: 255, alpha: 1 };

const targets = [
  ['icon-192.png', 192, 0.86],
  ['icon-512.png', 512, 0.86],
  ['icon-maskable-512.png', 512, 0.66],
  ['apple-touch-icon.png', 180, 0.84],
  ['favicon-32.png', 32, 0.9],
];

for (const [name, size, inset] of targets) {
  const canvas = sharp({ create: { width: size, height: size, channels: 4, background: BG } });
  const mark = await sharp(SRC).resize(Math.max(1, Math.round(size * inset)), Math.max(1, Math.round(size * inset)), { fit: 'inside' }).png().toBuffer();
  await canvas.composite([{ input: mark, gravity: 'centre' }]).png().toFile(`${OUT}/${name}`);
}

await sharp(SRC).resize(534, 534, { fit: 'inside' }).flatten({ background: '#ffffff' }).jpeg({ quality: 82 })
  .toFile('web/assets/emblem.jpg');

console.log('icons written');
