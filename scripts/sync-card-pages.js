// WeChat cannot reference templates in another subpackage. Maintain one
// album page in cards-journey and sync it alongside the existing unit pages.
const fs = require('fs');
const path = require('path');
const mini = path.join(__dirname, '../miniprogram');
const check = process.argv.includes('--check');
for (const { root } of require('../miniprogram/app.json').subpackages) {
  const album = root.startsWith('cards-');
  if (root === 'cards-journey' || (!album && !root.startsWith('audio-g'))) continue;
  const page = album ? 'pages/album' : 'pages/index';
  const source = path.join(mini, album ? 'cards-journey' : '', page);
  const dest = path.join(mini, root, page);
  if (!check) fs.mkdirSync(dest, { recursive: true });
  for (const ext of album ? ['js', 'json', 'wxml', 'wxss'] : ['wxml', 'wxss']) {
    const name = 'index.' + ext;
    const from = path.join(source, name);
    const to = path.join(dest, name);
    if (!check) fs.copyFileSync(from, to);
    else if (fs.readFileSync(from, 'utf8').replace(/\r/g, '') !== fs.readFileSync(to, 'utf8').replace(/\r/g, '')) {
      throw Error('请运行 node scripts/sync-card-pages.js 同步 ' + to);
    }
  }
}
