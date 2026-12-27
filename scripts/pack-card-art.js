// From output/card-atlases/{journey1,...}.png, 5 columns by 2 rows.
// The source sheets are optional: the shipping JPEGs are versioned.
const path = require('path');
const fs = require('fs');
const Jimp = require('jimp');
const sets = require('../miniprogram/data/card-sets.js');
const sourceDir = path.join(__dirname, '../output/card-atlases');
const mini = path.join(__dirname, '../miniprogram');
const jpeg = (image, quality) => image.quality(quality).getBufferAsync(Jimp.MIME_JPEG);

async function pack() {
  const proof = new Jimp(1400, 1750);
  let count = 0;
  for (const series of sets) {
    const dest = path.join(mini, 'cards-' + series.id, 'art');
    fs.mkdirSync(dest, { recursive: true });
    let bytes = 0;
    let atlas;
    for (const card of series.cards) {
      const offset = (card.number - 1) % 10;
      if (offset === 0) atlas = await Jimp.read(path.join(sourceDir, series.id + Math.ceil(card.number / 10) + '.png'));
      const x = Math.round((offset % 5 + 0.5) * atlas.bitmap.width / 5);
      const y = Math.round((Math.floor(offset / 5) + 0.5) * atlas.bitmap.height / 2);
      // Small safety inset for subpixel edges shared with adjacent portraits.
      const portrait = atlas.clone().crop(x - 172, y - 215, 344, 430);
      const budget = series.cards.length === 30 ? 62000 : 83000;
      let data;
      for (let q = 88; q >= 55; q -= 3) {
        data = await jpeg(portrait, q);
        if (data.length <= budget) break;
      }
      bytes += data.length;
      const filename = String(card.number).padStart(2, '0') + '.jpg';
      fs.writeFileSync(path.join(dest, filename), data);
      const thumb = await Jimp.read(data);
      proof.blit(thumb.resize(140, 175), count % 10 * 140, Math.floor(count / 10) * 175);
      if (card.id === 'journey-20' || card.id === 'myth-18') {
        fs.writeFileSync(path.join(mini, 'assets/shop', card.id + '.jpg'), await jpeg(thumb.resize(88, 110), 70));
      }
      count++;
    }
    console.log(series.id, bytes);
  }
  fs.writeFileSync(path.join(sourceDir, 'preview.jpg'), await jpeg(proof, 90));
}

pack().catch(error => { console.error(error); process.exitCode = 1; });
