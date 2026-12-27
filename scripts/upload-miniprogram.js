const path = require('path');
const ci = require('miniprogram-ci');

const appid = process.env.WX_APPID;
const privateKeyPath = process.env.WX_PRIVATE_KEY_PATH;
const version = process.env.VERSION || require('../package.json').version;
const desc = process.env.DESC || '星光收藏馆新增200张故事卡，四套共300张，收录梁山一百零八将。卡册支持分页，卡面大小更统一，保留原有收藏、徽章和星光币。';
const robot = Number(process.env.WX_ROBOT || 1);

if (!appid || !privateKeyPath) {
  throw new Error('请设置 WX_APPID 和 WX_PRIVATE_KEY_PATH 环境变量');
}

const project = new ci.Project({
  appid,
  type: 'miniProgram',
  projectPath: path.resolve(__dirname, '..'),
  privateKeyPath: path.resolve(privateKeyPath),
  ignores: ['node_modules/**/*', '.git/**/*']
});

ci.upload({
  project,
  version,
  desc,
  robot,
  setting: {
    es6: true,
    es7: true,
    minify: true,
    codeProtect: true,
    autoPrefixWXSS: true
  },
  onProgressUpdate: console.log
}).then(() => {
  console.log('代码上传成功：' + version);
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
