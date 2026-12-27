const assert = require('assert');
const createPage = require('../miniprogram/pages/index/page-config.js');
const speech = require('../miniprogram/utils/speech.js');
const progress = require('../miniprogram/utils/activity-progress.js');

module.exports = async function verifyActivityProgress() {
  const original = { wx: global.wx, pages: global.getCurrentPages, now: Date.now,
    timeout: global.setTimeout, speak: speech.speak, pair: speech.speakPair };
  const storage = {};
  const copy = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  const unit = { grade: 'grade1', semester: '上学期', unit: 'unit1' };
  const event = text => ({ currentTarget: { dataset: { text } } });
  const callbacks = [];
  const flush = () => { while (callbacks.length) callbacks.shift()(); };
  let pages, modal, nativeWarning, time = 10000;
  const current = () => pages[pages.length - 1];
  function load(route, query) {
    const page = createPage();
    page.route = route;
    page.setData = (updates, callback) => {
      Object.assign(page.data, updates);
      if (callback) callbacks.push(callback);
    };
    pages.push(page);
    page.onLoad(query);
    page.onShow();
    flush();
    return page;
  }
  function restart(selection = {}) {
    // Simulate a process kill: no onHide/onUnload callbacks, only storage survives.
    pages = [];
    modal = null;
    nativeWarning = '';
    return load('pages/index/index', selection);
  }
  function navigate({ url }, redirect) {
    assert.ok(!nativeWarning, '进入音频分包或切换单元时不应重复确认');
    if (redirect) pages.pop().onUnload();
    else current().onHide();
    const [route, query] = url.slice(1).split('?');
    load(route, Object.fromEntries(new URLSearchParams(query)));
  }
  function decide(confirm, description) {
    assert.ok(modal && (modal.title + modal.content).includes(description), '缺少进度提示：' + description);
    const prompt = modal;
    modal = null;
    prompt.success({ confirm, cancel: !confirm });
    flush();
    assert.ok(!modal, '确认后不应再次弹窗');
    return current();
  }
  function answerQuiz(page) {
    const q = page.data.quizQuestions[page.data.quizIndex];
    return page.chooseQuizOption(event(q.direction === 'en-zh' ? q.word.chinese : q.word.english));
  }
  function cancelExit(page, mode) {
    const before = copy(page.data);
    assert.ok(nativeWarning.includes(mode), '原生返回缺少确认：' + mode);
    page.goHome();
    page.goHome();
    assert.strictEqual(modal.confirmText, '放弃进度');
    assert.strictEqual(modal.cancelText, '继续学习');
    assert.ok(modal.content.includes('清空'));
    assert.ok(progress.read());
    time += 12000;
    assert.strictEqual(decide(false, mode), page);
    assert.deepStrictEqual(page.data, before, '取消后原题、选项和分数应保持不变');
    assert.ok(nativeWarning.includes(mode));
  }
  global.wx = {
    getStorageSync: key => copy(storage[key]),
    setStorageSync: (key, value) => { storage[key] = copy(value); },
    removeStorageSync: key => { delete storage[key]; },
    showModal(prompt) { assert.ok(!modal, '重复提示'); modal = prompt; },
    enableAlertBeforeUnload({ message }) { nativeWarning = message; },
    disableAlertBeforeUnload() { nativeWarning = ''; },
    navigateTo: options => navigate(options, false),
    redirectTo: options => navigate(options, true),
    reLaunch() { current().onUnload(); restart(); },
    navigateBack() {
      assert.ok(!nativeWarning, '已确认的返回不应再次触发原生弹窗');
      pages.pop().onUnload();
      current().onShow();
      flush();
    }
  };
  global.getCurrentPages = () => pages;
  Date.now = () => time;
  global.setTimeout = fn => queueMicrotask(fn);
  speech.speak = speech.speakPair = async () => true;

  try {
    restart({ grade: 'grade3', semester: '上学期', unit: 'welcome' }).openLearning();
    current().nextWord();
    current().nextWord();
    current().toggleDetails();
    const word = current().data.currentWord;
    restart();
    let page = decide(true, '第 3 个单词');
    assert.strictEqual(page.route, 'audio-g3s1u0/pages/index/index');
    assert.deepStrictEqual(page.data.currentWord, word);
    assert.strictEqual(page.data.showDetails, true);
    cancelExit(page, '单词学习');
    page.goHome();
    modal.fail();
    modal = null;
    assert.strictEqual(current(), page);
    assert.ok(progress.read().showDetails, '弹窗失败不能当作已确认');
    page.previousWord();
    page.onHide();
    page.onShow();
    page.onShow();
    page = decide(false, '第 2 个单词');
    assert.strictEqual(page.data.view, 'home');
    assert.strictEqual(progress.read(), null);
    restart(unit).startQuiz();
    page = current();
    const questions = copy(page.data.quizQuestions);
    const options = copy(page.data.quizOptions);
    time += 2000;
    cancelExit(page, '中英测验');
    assert.strictEqual(time - page._timedRun.startedAt, 2000, '误触返回的弹窗等待时间不计入答题耗时');
    page.onHide();
    time += 3600000;
    page.onShow();
    time += 4000;
    decide(true, '中英测验');
    assert.deepStrictEqual(page.data.quizOptions, options);
    assert.strictEqual(time - page._timedRun.startedAt, 2000);
    time += 1000;
    const feedback = answerQuiz(page);
    page.onHide();
    time += 60000;
    page.onShow();
    decide(true, '第 2 题');
    await feedback;
    assert.strictEqual(page.data.quizIndex, 1, '过期语音回调不能跳题');
    const second = copy(page.data.quizOptions);
    restart();
    time += 60000;
    page = decide(true, '中英测验');
    assert.deepStrictEqual(page.data.quizQuestions, questions);
    assert.deepStrictEqual(page.data.quizOptions, second);
    assert.strictEqual(page.data.quizScore, 1);
    assert.strictEqual(page.data.coins, 1);
    assert.strictEqual(time - page._timedRun.startedAt, 3000);
    const key = page._timedRun.key;
    const total = questions.length;
    storage.starlightEconomyV1.perfectRecords[key] = { total, ms: 60000 };
    for (let i = 1; i < total; i++) {
      time += 1000;
      const answer = answerQuiz(page);
      if (i === total - 1) {
        assert.strictEqual(progress.read(), null, '末题朗读时已经结算');
        page.onHide();
        page.onShow();
      }
      await answer;
    }
    assert.strictEqual(page.data.view, 'complete');
    assert.ok(!nativeWarning);
    assert.strictEqual(page.data.coins, total + 50);
    assert.strictEqual(storage.starlightEconomyV1.perfectRecords[key].ms, (total + 2) * 1000);
    assert.ok(!modal);
    page.goHome();
    assert.ok(!modal && current().data.view === 'home', '完成后返回不再提示');

    restart(unit).startSpelling();
    assert.ok(!modal, '已完成的任务不得弹窗');
    page = current();
    const spellingWords = copy(page.data.spellingWords);
    page.skipSpelling();
    const skipped = page.data.spellingOptions;
    page.onUnload();
    pages = [];
    load(page.route, {}); // A cold audio page need not have its original query.
    page = decide(true, '拼写选择');
    assert.deepStrictEqual(page.data.spellingWords, spellingWords);
    assert.deepStrictEqual(page.data.spellingOptions, skipped);
    assert.strictEqual(page.data.spellingIndex, 1);
    assert.strictEqual(page.data.errorCount, 1);
    const before = page.data.coins;
    const pending = page.chooseSpellingOption(event(page.data.currentWord.english));
    assert.strictEqual(progress.read().index, 2, '无需等待朗读或 onHide 就已保存');
    page.onUnload();
    restart();
    page = decide(true, '第 3 题');
    assert.strictEqual(page.data.spellingScore, 1);
    assert.strictEqual(page.data.coins, before + 1);
    await pending;
    cancelExit(page, '拼写选择');
    page.goHome();
    assert.ok(progress.read(), '确认放弃前应保留进度');
    decide(true, '拼写选择');
    assert.strictEqual(progress.read(), null);
    restart(unit).openLearning();
    assert.ok(nativeWarning.includes('单词学习'));
    pages.pop().onUnload(); // WeChat native Back, after the user confirms.
    current().onShow();
    flush();
    assert.strictEqual(current().data.view, 'home');
    assert.ok(!nativeWarning);
    assert.strictEqual(progress.read(), null, '主动返回首页不留旧任务');

    // Three distinct units guarantee a redirect, irrespective of shuffle.
    for (const number of [2, 3]) {
      page = restart({ ...unit, unit: 'unit' + number });
      page.addError(page.data.currentWords[0], '拼写练习', 'wrong');
    }
    page.openErrorBook();
    page.startErrorPractice();
    page = current();
    const errors = copy(page.data.errorPracticeWords);
    assert.strictEqual(errors.length, 3);
    const coins = page.data.coins;
    cancelExit(page, '错题复习');
    const first = page.chooseErrorPracticeOption(event(page.data.currentWord.english));
    page.onHide();
    page.onShow();
    page = decide(true, '错题复习');
    await first;
    assert.deepStrictEqual(page.data.errorPracticeWords, errors);
    assert.strictEqual(page.data.currentWord.english, errors[1].english);
    assert.strictEqual(page.data.selectedUnit, errors[1].unit);
    assert.strictEqual(page.data.errorPracticeScore, 1);
    assert.strictEqual(page.data.coins, coins + 3);
    assert.strictEqual(page.data.errorCount, 2);
    const secondError = page.chooseErrorPracticeOption(event(page.data.currentWord.english));
    page.goHome();
    await secondError;
    assert.strictEqual(current(), page, '确认中不得自动切换错题分包');
    decide(false, '错题复习');
    assert.strictEqual(current().data.selectedUnit, errors[2].unit);
    const remainingOptions = copy(current().data.spellingOptions);
    restart();
    page = decide(true, '第 3 题');
    assert.strictEqual(page.data.errorPracticeScore, 2);
    assert.deepStrictEqual(page.data.spellingOptions, remainingOptions);
    await page.chooseErrorPracticeOption(event(page.data.currentWord.english));
    assert.strictEqual(page.data.completionScore, '3 / 3');
    assert.strictEqual(page.data.coins, coins + 9);
    assert.strictEqual(progress.read(), null);
    assert.deepStrictEqual(storage.englishErrorBook, {});

    restart(unit).startQuiz();
    await current().chooseQuizOption(event('wrong'));
    restart();
    page = decide(false, '中英测验');
    assert.strictEqual(page.data.view, 'home');
    assert.strictEqual(page.data.errorCount, 1);
    assert.strictEqual(page.data.coins, coins + 9);
    page.openErrorBook();
    page.startErrorPractice();
    current().onHide();
    current().onShow();
    page = decide(false, '错题复习');
    assert.strictEqual(page.data.view, 'home', '取消复习后应回到首页而非错题本');
    assert.strictEqual(page.data.errorCount, 1);
    page.openErrorBook();
    page.startErrorPractice();
    assert.ok(nativeWarning.includes('错题复习'));
    pages.pop().onUnload();
    current().onShow();
    flush();
    assert.strictEqual(current().data.view, 'home', '原生返回也要回到首页');
    page = restart(unit);
    page.startQuiz();
    const quiz = current();
    quiz.goHome();
    const stale = modal;
    modal = null;
    quiz.onHide();
    quiz.onShow();
    decide(true, '中英测验');
    stale.success({ confirm: true });
    assert.strictEqual(current(), quiz, '失效的返回弹窗不能清除恢复后的进度');
    const speechPending = answerQuiz(quiz);
    quiz.goHome();
    decide(true, '中英测验');
    await speechPending;
    assert.strictEqual(current(), page);
    assert.strictEqual(page.data.view, 'home');
    assert.strictEqual(page.data.selectedUnit, unit.unit);
    assert.strictEqual(page.data.coins, coins + 10);
    assert.strictEqual(progress.read(), null, '放弃后旧朗读回调不能重新存档');
    page.openErrorBook();
    page.goHome();
    assert.ok(!modal && page.data.view === 'home');
    restart(unit).startQuiz();
    storage.starlightActivityProgressV1.order[0] = 'invalid textbook entry';
    restart();
    assert.ok(!modal, '不兼容的存档不应弹窗');
    assert.strictEqual(progress.read(), null);
  } finally {
    global.wx = original.wx;
    global.getCurrentPages = original.pages;
    Date.now = original.now;
    global.setTimeout = original.timeout;
    speech.speak = original.speak;
    speech.speakPair = original.pair;
  }
  console.log('学习进度、重启续练、返回确认、计时及奖励检查通过');
};
