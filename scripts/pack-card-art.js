// Optional rebuild from the local, high-resolution sheets. The app only ships
// the numbered JPEGs, so a clean checkout never needs the PNGs to run.
const path = require('path');
const fs = require('fs');
const sharp = require('sharp');
const jpeg = require('jpeg-js');
const sets = require('../miniprogram/data/card-sets.js');
const sourceDir = path.join(__dirname, '../output/card-atlases');
const mini = path.join(__dirname, '../miniprogram');

// Rows are read left to right, then top to bottom. The last two irregular
// sheets still have two equal rows; never use the portrait ID modulo ten.
const layouts = {
  journey:  [5, 5, 5, 5, 5, 5],
  kingdoms: [5, 5, 5, 5, 5, 5, 6],
  marsh:    [5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 4],
  myth:     [5, 5, 5, 5, 5, 5]
};

async function compress(image, width, limit) {
  const resized = image.resize(width, width * 5 / 4, { fit: 'cover' });
  let result;
  for (let low = 35, high = 90; low <= high;) {
    const quality = Math.floor((low + high) / 2);
    const bytes = await resized.clone().jpeg({
      mozjpeg: true, quality, chromaSubsampling: '4:2:0', progressive: false
    }).toBuffer();
    if (bytes.length <= limit) {
      result = bytes;
      low = quality + 1;
    } else high = quality - 1;
  }
  if (!result) throw Error('无法在画质下限内压缩这张卡，请检查原图');
  // Independent full decodes, not just a JPEG header check.
  const check = jpeg.decode(result, { useTArray: true, tolerantDecoding: false });
  if (check.width !== width || check.height !== width * 5 / 4) throw Error('卡图尺寸异常');
  await sharp(result, { failOn: 'warning' }).raw().toBuffer();
  return result;
}

async function pack() {
  const output = new Map();
  const proof = [];
  for (const series of sets) {
    const { id, cards } = series;
    const dir = path.join(mini, 'cards-' + id, 'art');
    const width = id === 'marsh' ? 256 : 304;
    const budget = (id === 'marsh' ? 17 : 23) * 1024;
    let cursor = 0;
    let total = 0;
    for (const [index, cols] of layouts[id].entries()) {
      const key = id + (index + 1);
      const { data, info } = await sharp(path.join(sourceDir, key + '.png'))
        .removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
      const cellWidth = info.width / cols;
      const cellHeight = info.height / 2;
      // Inset each edge and preserve 4:5 without stretching the characters.
      const unit = Math.floor(Math.min((cellWidth - 8) / 4, (cellHeight - 10) / 5));
      for (let pos = 0; pos < cols * 2; pos++) {
        const card = cards[cursor++];
        const left = Math.round((pos % cols + 0.5) * cellWidth - 2 * unit);
        const top = Math.round((Math.floor(pos / cols) + 0.5) * cellHeight - 2.5 * unit);
        const image = sharp(data, { raw: info }).extract({ left, top, width: 4 * unit, height: 5 * unit });
        const bytes = await compress(image, width, budget);
        total += bytes.length;
        output.set(path.join(dir, card.numberText + '.jpg'), bytes);
        const thumb = await sharp(bytes).resize(112, 140).png().toBuffer();
        const n = proof.length;
        proof.push({ input: thumb, left: (n % 15) * 112, top: Math.floor(n / 15) * 140 });
      }
    }
    if (cursor !== cards.length) throw Error(id + ' 图集与卡片数量不一致');
    console.log(series.title, cursor + ' 张，JPEG 合计 ' + (total / 1048576).toFixed(3) + ' MB');
  }
  // Do not touch any installed portrait if a sheet is missing or invalid.
  if (output.size !== 300) throw Error('卡图总数错误');
  for (const [file, bytes] of output) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, bytes);
  }
  await sharp({ create: { width: 15 * 112, height: Math.ceil(proof.length / 15) * 140, channels: 3, background: '#fff' } })
    .composite(proof).jpeg({ quality: 93 }).toFile(path.join(sourceDir, 'preview-300.jpg'));
}

pack().catch(error => { console.error(error); process.exitCode = 1; });
