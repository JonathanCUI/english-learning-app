// Render WXSS with rpx converted to CSS pixels. This is a browser layout check, not a device emulator.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'english-layout-'));
const css = fs.readFileSync(path.join(__dirname, '../miniprogram/pages/index/index.wxss'), 'utf8');
const words = Object.values(require('../miniprogram/data/vocabulary.js')).flatMap(s => Object.values(s).flatMap(u => Object.values(u).flat()));
const samples = ['english', 'chinese', 'example', 'pronunciation'].flatMap(k =>
  [...new Set(words.map(w => w[k]))].sort((a,b) => b.length - a.length).slice(0, 6));
const cases = [[320,568],[390,844],[844,390],[768,1024],[1024,768],[1366,1024],[1024,1366]];
const html = '<body><script>const cases=' + JSON.stringify(cases) + ';const css=' + JSON.stringify(css) +
  ';const samples=' + JSON.stringify(samples) + ';(' + function check() {
    const failures = [];
    for (const [width,height] of cases) {
      const frame = document.createElement('iframe');
      frame.width = width;
      frame.height = height;
      document.body.appendChild(frame);
      const doc = frame.contentDocument;
      const style = doc.createElement('style');
      style.textContent = 'body{margin:0}button{width:184px;overflow:hidden;white-space:nowrap}' +
        css.replace(/([\d.]+)rpx/g, (_, n) => (Number(n)*width/750)+'px');
      doc.head.appendChild(style);
      doc.body.innerHTML = '<div class="screen activity-screen"><div class="answer-grid">' +
        samples.map((word,i) => '<button class="answer-option '+(i%2?'spelling-option':'')+'"><span class="option-letter">A</span><span class="option-word">'+word+'</span></button>').join('') +
        '</div><div class="learning-card">'+samples.map(w => '<div class="word-main">'+w+'</div>').join('')+'</div></div>';
      for (const el of doc.querySelectorAll('.option-word,.answer-option,.word-main')) {
        if (el.scrollWidth > el.clientWidth+1 || el.scrollHeight > el.clientHeight+1 || !el.clientWidth) failures.push([width,el.className,el.textContent,el.scrollWidth,el.clientWidth,el.scrollHeight,el.clientHeight,frame.contentWindow.getComputedStyle(el.parentElement).display]);
      }
      frame.remove();
    }
    document.body.textContent = failures.length ? JSON.stringify(failures) : 'PASS';
  }.toString() + ')();</script>';
const file = path.join(temp, 'layout.html');
fs.writeFileSync(file, html);
const result = execFileSync(chrome, ['--headless','--disable-gpu','--no-first-run','--user-data-dir='+path.join(temp,'profile'),'--dump-dom',require('url').pathToFileURL(file).href], {encoding:'utf8', timeout:30000, windowsHide:true});
if (!result.includes('<body>PASS</body>')) throw Error(result.slice(0,500));
console.log('Layout passed', cases);
