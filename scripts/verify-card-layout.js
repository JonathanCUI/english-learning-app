// Optional local smoke test: render WeChat-compiled markup against real album
// data and CSS at phone/tablet sizes. This is not a WeChat device emulator.
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const { pathToFileURL, fileURLToPath } = require('url');
const mini = path.resolve(__dirname, '../miniprogram');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'card-layout-'));
const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const compiler = process.env.WX_WCC || 'D:/Program Files (x86)/Tencent/微信web开发者工具/resources/app.asar.unpacked/node_modules/wcc-exec/wcc.exe';
const page = './cards-journey/pages/album/index';
const ctx = { window: {}, console };
const source = execFileSync(compiler, [page + '.wxml'], { encoding:'utf8', cwd:mini, windowsHide:true });
vm.runInNewContext(source, ctx);
const render = ctx.$gwx(page + '.wxml');
let model;
global.Page = config => { model = config; };
require(path.join(mini, page));
global.wx = { getStorageSync: () => ({coins: 3200, cardIds:['journey-01','journey-03','journey-05','journey-07','journey-20']}) };
model.route = page.slice(2);
model.setData = change => Object.assign(model.data, change);
model.onLoad();
model.onShow();

function html(node) {
  if (typeof node !== 'object') return String(node).replace(/&/g,'&amp;').replace(/</g,'&lt;');
  const {tag, attr = {}, children = []} = node;
  const el = { 'wx-button':'button', 'wx-text':'span', 'wx-image':'img' }[tag] || 'div';
  const attrs = ' class="' + (attr.class || '') + '" style="' + (attr.style || '') + '"';
  if (el === 'img') return '<img' + attrs + ' src="' + pathToFileURL(mini + attr.src).href + '">';
  return '<' + el + attrs + '>' + children.map(html).join('') + '</' + el + '>';
}
const css = fs.readFileSync(path.join(mini,page+'.wxss'),'utf8').replace(/\bimage\b/g,'img').replace(/\btext\s*\{/g,'span {');
const documents = [];
function capture() {
  const root = render(model.data);
  const file = path.join(temp, documents.length + '.html');
  const markup = html(root);
  if (!markup.includes('星光币')) throw Error('卡册渲染失败');
  fs.writeFileSync(file, '<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#fff8e8;color:#193a4a;font-family:Microsoft YaHei}*{animation:none!important;transition:none!important}button{display:block;font-family:inherit}' + css + '</style>' + markup);
  documents.push(pathToFileURL(file).href);
}
capture();
model.askDraw();
capture();
model.closePanel();
model.openCard({currentTarget:{dataset:{id:'journey-20'}}});
capture();
model.flipCard();
capture();
model.data.selected = require('../miniprogram/data/card-sets').flatMap(s => s.cards)
  .sort((a,b) => b.story.length - a.story.length)[0];
capture();
// All four pages share the verified template. Render every spread, including
// three-digit numbers, and collect the actual image paths emitted by WCC.
model.closePanel();
// The filtered list has a partial last row. It must use the same tracks as
// a full page, even when only a single card is available.
model.filterCards({ currentTarget: { dataset: { filter: 'owned' } } });
capture();
model.refresh({ coins: 3200, cardIds: ['journey-49'] });
model.onArtError({ currentTarget: { dataset: { id: 'journey-49' } } });
model.onArtError({ currentTarget: { dataset: { id: 'journey-49' } } });
capture();
model.filterCards({ currentTarget: { dataset: { filter: 'all' } } });
model.data.missingArt = {};
const portraits = new Set();
for (const series of require('../miniprogram/data/card-sets')) {
  model.route = 'cards-' + series.id + '/pages/album/index';
  model.onLoad();
  model.onShow();
  for (let index = 0; index < model.data.ranges.length; index++) {
    model.changePage({ currentTarget: { dataset: { page: index } } });
    const markup = html(render(model.data));
    for (const [, url] of markup.matchAll(/<img [^>]*src="([^"]+)"/g)) portraits.add(url);
    capture();
  }
}
if (portraits.size !== 300) throw Error('WXML 生成的本地图片路径数量异常：' + portraits.size);

async function test(pages, preview, urls) {
  const failures = [];
  const screens = preview ? [[375,730]] : [[320,568],[375,812],[430,932],[768,1024],[1024,768],[844,390],[1366,1024]];
  for (const [w,h] of screens) pages.forEach((source, index) => {
    if (preview && index >= 4) return;
    const frame = document.createElement('iframe');
    frame.width = w;
    frame.height = h;
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    doc.open();
    doc.write(source);
    doc.close();
    const content = doc.querySelector(['.grid','.sheet','.front','.back','.back'][index] || '.grid');
    if (!content || !content.clientWidth || doc.body.scrollWidth > w + 1) failures.push([w,index,'page']);
    const grid = doc.querySelector('.grid');
    const columns = w >= 600 ? 5 : 3;
    const gap = parseFloat(doc.defaultView.getComputedStyle(grid).columnGap);
    const slot = (grid.getBoundingClientRect().width - (columns - 1) * gap) / columns;
    const tiles = grid.querySelectorAll('.tile');
    if (!tiles.length || !Number.isFinite(slot)) failures.push([w,index,'empty grid']);
    for (const [n, tile] of tiles.entries()) {
      const box = tile.querySelector('.frame').getBoundingClientRect();
      const art = tile.querySelector('.art').getBoundingClientRect();
      const pic = tile.querySelector('.art img, .tile-back').getBoundingClientRect();
      const same = (a,b) => Math.abs(a - b) < 0.5;
      if (!same(box.width, slot) || !same(art.width, slot - 6) || !same(art.height, art.width * 1.25)
          || !same(pic.width, art.width) || !same(pic.height, art.height)
          || !same(pic.left, art.left) || !same(pic.top, art.top)
          || !same(box.top, tiles[n - n % columns].getBoundingClientRect().top)) {
        failures.push([w,index,n,'card size',slot,box.width,art.width,art.height,pic.width,pic.height]);
        break;
      }
    }
    for (const el of doc.querySelectorAll('.tab,.range,.caption,.balance,.back,.nameplate,.percent,.wallet,.actions,.viewer-actions,.sheet')) {
      if (el.scrollWidth > el.clientWidth+1 || (el.matches('.back,.nameplate') && el.scrollHeight > el.clientHeight+1)) {
        failures.push([w,index,el.className,el.clientHeight,el.scrollHeight,el.textContent]);
      }
    }
    if (!preview) frame.remove();
  });
  if (!preview) {
    await Promise.all(urls.map(src => new Promise(resolve => {
      const image = new Image();
      image.onerror = () => { failures.push(['load', src]); resolve(); };
      image.onload = () => {
        if (!image.naturalWidth || !image.naturalHeight) failures.push(['dimensions', src]);
        resolve();
      };
      image.src = src;
    })));
    document.body.textContent = failures.length ? JSON.stringify(failures) : 'PASS';
  }
}
const input = documents.map(url => fs.readFileSync(fileURLToPath(url), 'utf8'));
const args = ['--headless','--disable-gpu','--no-first-run','--user-data-dir='+path.join(temp,'profile'),'--hide-scrollbars'];
const out = path.resolve(__dirname, '../output/card-atlases');
fs.mkdirSync(out, {recursive:true});
for (const preview of [false,true]) {
  const file = path.join(temp, 'test.html');
  fs.writeFileSync(file, '<!doctype html><meta charset="utf-8"><style>body{margin:0;display:flex;gap:8px;background:#142532}iframe{border:0}</style><body><script>(' + test.toString() + ')(' + JSON.stringify(input) + ',' + preview + ',' + JSON.stringify([...portraits]) + ')</script>');
  const mode = preview ? ['--window-size=1524,730','--screenshot='+path.join(out,'album-300.png')] : ['--virtual-time-budget=10000','--dump-dom'];
  const result = execFileSync(chrome,[...args,...mode,pathToFileURL(file).href],{encoding:'utf8',windowsHide:true,timeout:30000});
  if (!preview && !result.includes('<body>PASS</body>')) throw Error(result.slice(0,1000));
}
console.log('300 张本地图加载、等宽等高卡面、已收藏与缺图占位、三位数编号、概率和翻面 7 种屏幕布局检查通过');
