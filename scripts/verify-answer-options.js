const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const equivalence = require('../miniprogram/utils/answer-equivalence.js');
const game = require('../miniprogram/utils/game.js');
const vocabulary = require('../miniprogram/data/vocabulary.js');
const tts = require('./generate-baidu-tts.js');

module.exports = function verifyAnswerOptions() {
  const audio = require('../miniprogram/data/audio.js');
  const noClip = fs.readFileSync(path.join(__dirname, '../assets/no-word.mp3'));
  for (const scope of Object.values(audio)) {
    const src = scope['word-en'].no;
    if (src) assert.ok(fs.readFileSync(path.join(__dirname, '../miniprogram', src)).equals(noClip), 'no 必须使用已试听的单词录音');
  }
  const styles = fs.readFileSync(path.join(__dirname, '../miniprogram/pages/index/index.wxss'), 'utf8');
  for (const pack of require('../miniprogram/app.json').subpackages) {
    if (!/^audio-g\d+s\d+u\d+$/.test(pack.root)) continue;
    const file = path.join(__dirname, '../miniprogram', pack.root, 'pages/index/index.wxss');
    assert.strictEqual(fs.readFileSync(file, 'utf8').replace(/\r/g, ''), styles.replace(/\r/g, ''), pack.root + ' 样式未同步');
  }
  [['everyone', 'everybody'], ['every one', 'everybody'], ['dad', 'daddy'], ['mother', 'mum'],
    ['grandmother', 'grandma'], ["let's", 'let us'], ['I', 'me'], ['am', 'is']].forEach(([a, b]) => {
    assert.ok(equivalence.equivalent({ english: a }, { english: b }), a + '/' + b);
  });
  assert.ok(equivalence.equivalent({ english: 'x', chinese: '小孩，儿童' }, { english: 'y', chinese: '儿童；小孩（复数）' }));
  assert.ok(!equivalence.equivalent({ english: 'he', chinese: '他' }, { english: 'she', chinese: '她' }));
  assert.strictEqual(tts.synthesisText({ kind: 'word-en', text: 'no' }), 'no!');
  assert.strictEqual(tts.synthesisText({ kind: 'word-en', text: 'No.' }), 'No!');
  assert.strictEqual(tts.synthesisText({ kind: 'word-en', text: 'am' }), 'am!');
  assert.strictEqual(tts.synthesisText({ kind: 'word-en', text: 'in' }), 'in!');
  assert.strictEqual(tts.synthesisText({ kind: 'word-en', text: 'meet' }), 'meet.');
  assert.strictEqual(tts.synthesisText({ kind: 'example-en', text: 'No, thank you.' }), 'No, thank you.');
  assert.strictEqual(tts.synthesisText({ kind: 'meaning-zh', text: '不，不行' }), '不，不行');

  const html = fs.readFileSync(path.join(__dirname, '../Final_English_Learning_App.html'), 'utf8');
  const context = vm.createContext({ AnswerEquivalence: equivalence, currentGrade: '', currentSemester: '', currentUnit: '' });
  const begin = html.indexOf('function generateOptionsForWord(');
  vm.runInContext(html.slice(begin, html.indexOf('function displayQuizQuestion()', begin)), context);
  let checked = 0;
  for (const semesters of Object.values(vocabulary)) for (const units of Object.values(semesters)) for (const words of Object.values(units)) {
    context.getCurrentWords = () => words;
    for (const target of words) for (const direction of ['en-zh', 'zh-en']) {
      const field = direction === 'en-zh' ? 'chinese' : 'english';
      for (let attempt = 0; attempt < 5; attempt++) {
        const choices = [game.quizOptions(words, target, direction, 4), context.generateOptionsForWord(target, field)];
        choices.forEach(options => {
          assert.strictEqual(options.length, 4, '选项数量异常：' + target.english);
          const families = [['dad', 'father', 'daddy'], ['mom', 'mum', 'mother', 'mummy'], ['everyone', 'everybody']];
          for (const group of families) assert.ok(options.filter(o => group.includes(o.text)).length <= 1);
          assert.strictEqual(options.filter(item => item.text === target[field]).length, 1);
          assert.strictEqual(new Set(options.map(item => item.text)).size, options.length);
          options.filter(item => item.text !== target[field]).forEach(item => {
            const candidates = words.filter(word => word[field] === item.text);
            assert.ok(candidates.length && candidates.every(word => !equivalence.equivalent(word, target)), '同义答案混入：' + target.english + '/' + item.text);
          });
        });
      }
      checked++;
    }
  }
  const synonymsOnly = [{ english: 'everyone', chinese: '人人' }, { english: 'everybody', chinese: '每个人' }];
  assert.strictEqual(game.quizOptions(synonymsOnly, synonymsOnly[0], 'zh-en', 4).length, 1, '没有安全干扰项时不能硬凑同义词');
  for (const word of ['a', 'an', 'everyone', 'everybody', 'every day', 'let us']) {
    for (let i = 0; i < 20; i++) {
      const options = game.spellingOptions(word, 4);
      assert.strictEqual(options.length, 4);
      assert.ok(options.filter(option => option.text !== word).every(option => !equivalence.equivalent({ english: word }, { english: option.text })));
    }
  }
  console.log('两端同义答案排除检查通过：' + checked + ' 个词条方向；缩写误读规则检查通过');
};
