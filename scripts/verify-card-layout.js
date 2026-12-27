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

function test(pages, preview) {
  const failures = [];
  const screens = preview ? [[375,730]] : [[320,568],[375,812],[430,932],[768,1024],[1024,768],[844,390],[1366,1024]];
  for (const [w,h] of screens) pages.forEach((source, index) => {
    if (preview && index === 4) return;
    const frame = document.createElement('iframe');
    frame.width = w;
    frame.height = h;
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    doc.open();
    doc.write(source);
    doc.close();
    const content = doc.querySelector(['.grid','.sheet','.front','.back','.back'][index]);
    if (!content || !content.clientWidth || doc.body.scrollWidth > w + 1) failures.push([w,index,'page']);
    for (const el of doc.querySelectorAll('.tab,.caption,.balance,.back,.nameplate,.percent,.wallet,.actions,.viewer-actions,.sheet')) {
      if (el.scrollWidth > el.clientWidth+1 || (el.matches('.back,.nameplate') && el.scrollHeight > el.clientHeight+1)) {
        failures.push([w,index,el.className,el.clientHeight,el.scrollHeight,el.textContent]);
      }
    }
    if (!preview) frame.remove();
  });
  if (!preview) document.body.textContent = failures.length ? JSON.stringify(failures) : 'PASS';
}
const input = documents.map(url => fs.readFileSync(fileURLToPath(url), 'utf8'));
const args = ['--headless','--disable-gpu','--no-first-run','--user-data-dir='+path.join(temp,'profile'),'--hide-scrollbars'];
const out = path.resolve(__dirname, '../output/card-atlases');
fs.mkdirSync(out, {recursive:true});
for (const preview of [false,true]) {
  const file = path.join(temp, 'test.html');
  fs.writeFileSync(file, '<!doctype html><meta charset="utf-8"><style>body{margin:0;display:flex;gap:8px;background:#142532}iframe{border:0}</style><body><script>(' + test.toString() + ')(' + JSON.stringify(input) + ',' + preview + ')</script>');
  const mode = preview ? ['--window-size=1524,730','--screenshot='+path.join(out,'album.png')] : ['--dump-dom'];
  const result = execFileSync(chrome,[...args,...mode,pathToFileURL(file).href],{encoding:'utf8',windowsHide:true,timeout:30000});
  if (!preview && !result.includes('<body>PASS</body>')) throw Error(result.slice(0,1000));
}
console.log('图鉴、概率、翻面和最长故事 7 种屏幕布局检查通过');
