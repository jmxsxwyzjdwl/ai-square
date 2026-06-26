const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const root = path.resolve(__dirname, '..');
const svgPath = path.join(root, 'icons', 'icon.svg');
const svg = fs.readFileSync(svgPath);

const sizes = [16, 48, 128];

(async () => {
  for (const size of sizes) {
    const out = path.join(root, 'icons', `icon${size}.png`);
    await sharp(svg, { density: Math.max(72, size * 4) })
      .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toFile(out);
    console.log('wrote', out);
  }
})();
