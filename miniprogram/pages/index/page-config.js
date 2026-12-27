const vocabulary = require('../../data/vocabulary.js');
const { enrichWords } = require('../../data/atlas.js');
const shopCatalog = require('../../data/shop.js');
const cardSets = require('../../data/card-sets.js');
const game = require('../../utils/game.js');
const speech = require('../../utils/speech.js');
const records = require('../../utils/perfect-records.js');
const progress = require('../../utils/activity-progress.js');
const { loadEconomy, saveEconomy } = require('../../utils/economy.js');

const STORAGE = {
  errors: 'englishErrorBook',
  pendingView: 'starlightPendingMainView',
  activityLaunch: 'starlightActivityLaunch'
};

const GRADE_LABELS = { grade1: '一年级', grade2: '二年级', grade3: '三年级' };
const SEMESTERS = ['上学期', '下学期'];
const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function exitWarning(mode) {
  return '返回后，这次“' + progress.labels[mode] + '”的进度会清空，下次要从头开始。';
}

function audioRoot(grade, semester, unit) {
  const gradeNumber = String(grade).replace('grade', '');
  const semesterNumber = semester === '下学期' ? '2' : '1';
  const unitNumber = unit === 'welcome' ? '0' : String(unit || 'unit1').replace('unit', '');
  return 'audio-g' + gradeNumber + 's' + semesterNumber + 'u' + unitNumber;
}

function currentRoute() {
  const pages = getCurrentPages();
  return pages.length ? pages[pages.length - 1].route : '';
}

function isAudioPage() {
  return currentRoute().indexOf('audio-g') === 0;
}

function activityUrl(activity, grade, semester, unit) {
  return '/' + audioRoot(grade, semester, unit) + '/pages/index/index?activity=' + encodeURIComponent(activity)
    + '&grade=' + encodeURIComponent(grade)
    + '&semester=' + encodeURIComponent(semester)
    + '&unit=' + encodeURIComponent(unit);
}

function decoded(value) {
  const text = String(value || '');
  try {
    return decodeURIComponent(text);
  } catch (error) {
    return text;
  }
}

function normalizedSelection(grade, semester, unit) {
  const cleanGrade = GRADE_LABELS[grade] ? grade : '';
  const gradeWords = vocabulary[cleanGrade];
  const cleanSemester = gradeWords && gradeWords[decoded(semester)] ? decoded(semester) : '';
  const semesterWords = gradeWords && gradeWords[cleanSemester];
  const cleanUnit = semesterWords && Array.isArray(semesterWords[unit]) ? String(unit) : '';
  return { grade: cleanGrade, semester: cleanSemester, unit: cleanUnit };
}

function shareSelection(data) {
  return normalizedSelection(data.selectedGrade, data.selectedSemester, data.selectedUnit);
}

function shareQuery(data) {
  const selection = shareSelection(data);
  if (!selection.grade || !selection.semester || !selection.unit) return '';
  return '?grade=' + encodeURIComponent(selection.grade)
    + '&semester=' + encodeURIComponent(selection.semester)
    + '&unit=' + encodeURIComponent(selection.unit);
}

function shareTitle(data) {
  const selection = shareSelection(data);
  if (!selection.grade || !selection.semester || !selection.unit) return '星光英语小助手｜每天学会一个新单词';
  return '和我一起学英语｜' + GRADE_LABELS[selection.grade] + ' · ' + selection.semester + ' · ' + (selection.unit === 'welcome' ? 'Welcome' : selection.unit.replace('unit', 'Unit '));
}

function createPageConfig() {
  return {
  data: {
    view: 'home',
    grades: [
      { value: 'grade1', label: '一年级', icon: '🌱' },
      { value: 'grade2', label: '二年级', icon: '🚀' },
      { value: 'grade3', label: '三年级', icon: '🌟' }
    ],
    semesters: SEMESTERS,
    units: ['unit1', 'unit2', 'unit3', 'unit4', 'unit5', 'unit6'],
    unitLabels: { welcome: 'Welcome', unit1: 'Unit 1', unit2: 'Unit 2', unit3: 'Unit 3', unit4: 'Unit 4', unit5: 'Unit 5', unit6: 'Unit 6' },
    selectedGrade: '',
    selectedSemester: '',
    selectedUnit: '',
    selectionLabel: '请先选择年级、学期和单元',
    currentWords: [],
    currentWord: {},
    currentWordIndex: 0,
    wordImageFailed: false,
    showDetails: false,
    coins: 0,
    purchasedItems: [],
    purchasePending: false,
    errorBook: {},
    errorEntries: [],
    errorCount: 0,
    quizQuestions: [],
    quizRecordLabel: '全对最快：暂无纪录',
    spellingRecordLabel: '全对最快：暂无纪录',
    quizIndex: 0,
    quizScore: 0,
    quizPrompt: '',
    quizInstruction: '',
    quizOptions: [],
    answerLocked: false,
    answerStatus: '',
    spellingWords: [],
    spellingIndex: 0,
    spellingScore: 0,
    spellingOptions: [],
    errorPracticeWords: [],
    errorPracticeIndex: 0,
    errorPracticeScore: 0,
    completionTitle: '',
    completionScore: '',
    completionMessage: '',
    shopFilters: [
      { value: 'all', label: '全部' },
      { value: 'learning', label: '学习用品' },
      { value: 'fun', label: '趣味玩具' },
      { value: 'gear', label: '智能设备' },
      { value: 'collection', label: '收藏奖励' }
    ],
    shopCategory: 'all',
    albumCount: 0,
    albumTotal: cardSets.reduce((total, series) => total + series.cards.length, 0),
    shopItems: [],
    shopProgress: '已收藏 0 / 20'
  },

  onLoad(options) {
    this._audioPage = isAudioPage();
    const storedLaunch = this._audioPage ? (wx.getStorageSync(STORAGE.activityLaunch) || {}) : {};
    const launchOptions = Object.assign({}, options || {}, storedLaunch);
    wx.removeStorageSync(STORAGE.activityLaunch);
    const economy = loadEconomy();
    const coins = economy.coins;
    const purchasedItems = economy.purchasedItems;
    const errorBook = wx.getStorageSync(STORAGE.errors) || {};
    const selection = normalizedSelection(launchOptions.grade, launchOptions.semester, launchOptions.unit);
    const selectedGrade = selection.grade;
    const selectedSemester = selection.semester;
    const selectedUnit = selection.unit;
    this.setData({ coins, purchasedItems, errorBook, selectedGrade, selectedSemester, selectedUnit }, () => {
      this.refreshErrorEntries();
      this.refreshShop('all');
      this.refreshWords(() => {
        // A fresh launch (including a restored audio route) must ask first.
        // An internal navigation following confirmation must not ask again.
        if (!storedLaunch.activity) {
          const saved = progress.read();
          if (saved) return this.offerResume(saved);
          if (!this._audioPage) return;
        }
        if (storedLaunch.resume) {
          const saved = progress.read();
          if (saved) return this.resumeActivity(saved);
          return this.returnHome();
        }
        if (launchOptions.activity && !this.data.currentWords.length) {
          wx.showModal({
            title: '选择信息失效',
            content: '请返回首页，重新选择年级、学期和单元。',
            showCancel: false,
            confirmText: '返回选择',
            success: () => {
              if (isAudioPage()) wx.navigateBack({ delta: 1 });
            }
          });
          return;
        }
        if (launchOptions.activity === 'learning') this.beginLearning();
        else if (launchOptions.activity === 'quiz') this.beginQuiz();
        else if (launchOptions.activity === 'spelling') this.beginSpelling();
        else if (launchOptions.activity === 'errorPractice') this.returnHome();
      });
    });
  },

  onShow() {
    // Returning to an existing home page via the native Back button is an
    // intentional exit. Unloading a page alone can also mean process eviction.
    if (this._openedActivity) {
      this._openedActivity = false;
      progress.clear();
      // Native Back from error practice must also land on the unit picker.
      if (this.data.view === 'errors') this.setData({ view: 'home' });
    }
    this.refreshRecordLabels();
    const economy = loadEconomy();
    const errorBook = wx.getStorageSync(STORAGE.errors) || {};
    this.setData({
      coins: economy.coins,
      purchasedItems: economy.purchasedItems,
      errorBook
    }, () => {
      this.refreshErrorEntries();
      this.refreshShop(this.data.shopCategory);
      const pendingView = wx.getStorageSync(STORAGE.pendingView);
      if (!this._audioPage && (pendingView === 'shop' || pendingView === 'home')) {
        wx.removeStorageSync(STORAGE.pendingView);
        this.setData({ view: pendingView });
      }
    });
    if (this._paused && !this._prompting) {
      const saved = progress.read();
      if (saved) this.offerResume(saved);
      else this.returnHome();
    }
  },

  onHide() {
    if (this._leaving || this._paused || !progress.labels[this.data.view]) return;
    speech.stop();
    if (this._feedback && this._feedback.last) {
      this.advanceQuestion();
      return;
    }
    // The exit dialog already saved the time when it opened. Its callbacks
    // must not discard a session that was resumed after backgrounding.
    if (!this._exitPrompt) progress.save(this.data, this._timedRun);
    this._exitPrompt = null;
    this._paused = true;
    this._feedback = null;
  },

  onUnload() {
    this.setBackGuard(false);
    this._exitPrompt = null;
    this._leaving = true;
    this._feedback = null;
    this._timedRun = null;
    speech.stop();
  },

  onShareAppMessage() {
    return {
      title: shareTitle(this.data),
      path: '/pages/index/index' + shareQuery(this.data),
      imageUrl: '/assets/branding/avatar-144.png'
    };
  },

  onShareTimeline() {
    return {
      title: shareTitle(this.data),
      query: shareQuery(this.data).replace(/^\?/, ''),
      imageUrl: '/assets/branding/avatar-144.png'
    };
  },

  selectGrade(event) {
    const selectedGrade = event.currentTarget.dataset.value;
    const semesters = Object.keys(vocabulary[selectedGrade] || {});
    const selectedSemester = semesters.includes(this.data.selectedSemester) ? this.data.selectedSemester : '';
    this.setData({ selectedGrade, selectedSemester, selectedUnit: '' }, () => this.refreshWords());
  },

  selectSemester(event) {
    const selectedSemester = event.currentTarget.dataset.value;
    this.setData({ selectedSemester }, () => this.refreshWords());
  },

  selectUnit(event) {
    const selectedUnit = event.currentTarget.dataset.value;
    this.setData({ selectedUnit }, () => this.refreshWords());
  },

  refreshWords(afterRefresh) {
    const selection = normalizedSelection(this.data.selectedGrade, this.data.selectedSemester, this.data.selectedUnit);
    const availableSemesters = Object.keys(vocabulary[selection.grade] || {});
    const availableUnits = Object.keys((vocabulary[selection.grade] || {})[selection.semester] || {});
    this.setData({
      selectedGrade: selection.grade, selectedSemester: selection.semester, selectedUnit: selection.unit,
      semesters: availableSemesters.length ? availableSemesters : SEMESTERS,
      units: availableUnits.length ? availableUnits : ['unit1', 'unit2', 'unit3', 'unit4', 'unit5', 'unit6']
    });
    const { selectedGrade, selectedSemester, selectedUnit } = this.data;
    const gradeWords = vocabulary[selectedGrade];
    const semesterWords = gradeWords && gradeWords[selectedSemester];
    const source = semesterWords && semesterWords[selectedUnit];
    this.refreshRecordLabels();
    if (!selectedGrade || !selectedSemester || !selectedUnit || !Array.isArray(source)) {
      const selection = normalizedSelection(selectedGrade, selectedSemester, selectedUnit);
      this.setData({
        selectedGrade: selection.grade,
        selectedSemester: selection.semester,
        selectedUnit: selection.unit,
        currentWords: [],
        selectionLabel: '请先选择年级、学期和单元'
      }, typeof afterRefresh === 'function' ? afterRefresh : undefined);
      speech.setScope('', '', '');
      return;
    }
    const currentWords = enrichWords(source, selectedGrade, selectedSemester, selectedUnit);
    const unitNumber = selectedUnit.replace('unit', '');
    this.setData({
      currentWords,
      selectionLabel: GRADE_LABELS[selectedGrade] + ' · ' + selectedSemester + ' · ' + (selectedUnit === 'welcome' ? 'Welcome' : 'Unit ' + unitNumber)
    }, typeof afterRefresh === 'function' ? afterRefresh : undefined);
    speech.setScope(selectedGrade, selectedSemester, selectedUnit);
  },

  offerResume(saved) {
    if (this._prompting || this._leaving) return;
    this._paused = true;
    this._prompting = true;
    const unit = GRADE_LABELS[saved.grade] + ' · ' + saved.semester + ' · ' + this.data.unitLabels[saved.unit];
    const item = saved.mode === 'learning' ? '个单词' : '题';
    wx.showModal({
      title: '上次的' + progress.labels[saved.mode] + '还没完成',
      content: unit + '\n一共 ' + saved.order.length + ' ' + item + '，要从第 ' + (saved.index + 1) + ' ' + item + '继续吗？',
      confirmText: '继续练习',
      cancelText: '回到首页',
      success: (result) => {
        this._prompting = false;
        if (this._leaving) return;
        if (result.confirm) this.resumeActivity(saved);
        else this.returnHome();
      },
      fail: () => {
        this._prompting = false;
        if (this._leaving) return;
        if (this._audioPage) this.resumeActivity(saved);
        else {
          this._paused = false;
          wx.showToast({ title: '进度已保存，请重新进入', icon: 'none' });
        }
      }
    });
  },

  resumeActivity(saved) {
    const { mode, grade, semester, unit, index, score, order, options } = saved;
    this._paused = false;
    if (currentRoute().indexOf(audioRoot(grade, semester, unit) + '/') !== 0) {
      this.navigateActivity(mode, saved, true);
      return;
    }
    if (this.data.selectedGrade !== grade || this.data.selectedSemester !== semester ||
        this.data.selectedUnit !== unit || !this.data.currentWords.length) {
      this.setData({ selectedGrade: grade, selectedSemester: semester, selectedUnit: unit });
      this.refreshWords();
    }
    const words = this.data.currentWords;
    this.setBackGuard(true, mode);
    if (mode === 'learning') {
      this.setData({ view: mode, currentWordIndex: words.findIndex(word => word.english === order[index]) });
      this.showLearningWord(saved.showDetails === true);
      return;
    }
    if (mode === 'errorPractice') {
      this.setData({ view: mode, errorPracticeWords: saved.entries, errorPracticeIndex: index, errorPracticeScore: score });
      this.renderErrorPractice(options);
      return;
    }
    const ordered = order.map(english => words.find(word => word.english === english));
    this.beginTimedRun(mode, order.length);
    this._timedRun.startedAt -= saved.elapsed;
    if (mode === 'quiz') {
      const quizQuestions = ordered.map((word, i) => ({
        id: i + '-' + word.english, word, direction: saved.directions[i]
      }));
      this.setData({ view: mode, quizQuestions, quizIndex: index, quizScore: score });
      this.renderQuiz(options);
    } else {
      this.setData({ view: mode, spellingWords: ordered, spellingIndex: index, spellingScore: score });
      this.renderSpelling(options);
    }
  },

  navigateActivity(activity, selection, resume = false) {
    const { grade, semester, unit } = selection;
    const redirect = this._audioPage;
    if (redirect) {
      this.setBackGuard(false);
      this._leaving = true;
    } else this._openedActivity = true;
    wx.setStorageSync(STORAGE.activityLaunch, { activity, grade, semester, unit, resume });
    const navigation = {
      url: activityUrl(activity, grade, semester, unit),
      fail: () => {
        wx.removeStorageSync(STORAGE.activityLaunch);
        this._openedActivity = false;
        this._leaving = false;
        if (redirect && progress.labels[this.data.view]) this.setBackGuard(true, this.data.view);
        if (resume) {
          const saved = progress.read();
          if (saved) return this.offerResume(saved);
        }
        wx.showToast({ title: '加载失败，请再试一次', icon: 'none' });
      }
    };
    if (redirect) wx.redirectTo(navigation);
    else wx.navigateTo(navigation);
  },

  leaveActivity(view) {
    this.setBackGuard(false);
    this._exitPrompt = null;
    progress.clear();
    this._paused = false;
    this._leaving = true;
    this._feedback = null;
    this._timedRun = null;
    speech.stop();
    wx.setStorageSync(STORAGE.pendingView, view);
    if (getCurrentPages().length > 1) wx.navigateBack({ delta: 1 });
    else wx.reLaunch({ url: '/pages/index/index' });
  },

  // The WeChat navigation bar doesn't dispatch our WXML tap handler.
  setBackGuard(enabled, mode) {
    if (!this._audioPage || typeof wx.enableAlertBeforeUnload !== 'function' ||
        typeof wx.disableAlertBeforeUnload !== 'function') return;
    if (enabled) {
      this._backGuard = true;
      wx.enableAlertBeforeUnload({ message: exitWarning(mode) + '确定返回首页吗？' });
    } else if (this._backGuard) {
      this._backGuard = false;
      wx.disableAlertBeforeUnload({});
    }
  },

  goHome() {
    if (this._exitPrompt || this._prompting || this._paused || this._leaving) return;
    const mode = this.data.view;
    if (!progress.labels[mode] || (this._feedback && this._feedback.last)) return this.returnHome();

    const prompt = { openedAt: Date.now() };
    this._exitPrompt = prompt;
    progress.save(this.data, this._timedRun);
    const resolve = (confirmed) => {
      if (this._exitPrompt !== prompt || this._leaving) return;
      this._exitPrompt = null;
      if (confirmed) return this.returnHome();
      if (this._timedRun) this._timedRun.startedAt += Math.max(0, Date.now() - prompt.openedAt);
      if (this._feedback && this._feedback.ready) this.advanceQuestion();
    };
    wx.showModal({
      title: '确定要返回首页吗？',
      content: exitWarning(mode),
      cancelText: '继续学习',
      confirmText: '放弃进度',
      confirmColor: '#c44332',
      success: (result) => resolve(result.confirm === true),
      fail: () => resolve(false)
    });
  },

  returnHome() {
    if (isAudioPage()) {
      this.leaveActivity('home');
      return;
    }
    if (this._paused || progress.labels[this.data.view]) progress.clear();
    this._paused = false;
    this._feedback = null;
    this._timedRun = null;
    speech.stop();
    this.setData({ view: 'home', answerLocked: false, answerStatus: '' });
    this.refreshErrorEntries();
  },

  enterAudioActivity(activity) {
    const { selectedGrade, selectedSemester, selectedUnit } = this.data;
    const gradeWords = vocabulary[selectedGrade];
    const semesterWords = gradeWords && gradeWords[selectedSemester];
    const source = semesterWords && semesterWords[selectedUnit];
    if (!Array.isArray(source) || !source.length) {
      wx.showModal({
        title: '还没选完哦',
        content: '请先选择年级、学期和单元，再开始学习。',
        showCancel: false,
        confirmText: '去选择'
      });
      return true;
    }
    if (currentRoute().indexOf(audioRoot(selectedGrade, selectedSemester, selectedUnit) + '/') === 0) return false;
    this.navigateActivity(activity, shareSelection(this.data));
    return true;
  },

  openLearning() {
    if (this.enterAudioActivity('learning')) return;
    this.beginLearning();
  },

  beginLearning() {
    this.setBackGuard(true, 'learning');
    this.setData({ view: 'learning', currentWordIndex: 0 });
    this.showLearningWord();
  },

  showLearningWord(showDetails = false) {
    const currentWord = this.data.currentWords[this.data.currentWordIndex] || {};
    this.setData({ currentWord, showDetails, wordImageFailed: false });
    progress.save(this.data);
  },

  handleWordImageError(event) {
    const detail = event && event.detail ? event.detail : {};
    console.warn('单词图片加载失败', this.data.currentWord.visualSrc || '', detail.errMsg || '');
    this.setData({ wordImageFailed: true });
  },

  previousWord() {
    const length = this.data.currentWords.length;
    const currentWordIndex = (this.data.currentWordIndex - 1 + length) % length;
    this.setData({ currentWordIndex });
    this.showLearningWord();
  },

  nextWord() {
    const length = this.data.currentWords.length;
    const currentWordIndex = (this.data.currentWordIndex + 1) % length;
    this.setData({ currentWordIndex });
    this.showLearningWord();
  },

  toggleDetails() {
    const showDetails = !this.data.showDetails;
    this.setData({ showDetails });
    progress.save(this.data);
    if (showDetails) speech.speak(this.data.currentWord.chinese, 'zh_CN', 'meaning-zh');
  },

  pronounceCurrent() {
    speech.speak(this.data.currentWord.english, 'en_US', 'word-en');
  },

  pronounceExample() {
    if (this.data.currentWord.example) speech.speak(this.data.currentWord.example, 'en_US', 'example-en');
  },

  startQuiz() {
    if (this.enterAudioActivity('quiz')) return;
    this.beginQuiz();
  },

  beginQuiz() {
    this.setBackGuard(true, 'quiz');
    const quizQuestions = game.buildQuiz(this.data.currentWords);
    this.beginTimedRun('quiz', quizQuestions.length);
    this.setData({
      view: 'quiz',
      quizQuestions,
      quizIndex: 0,
      quizScore: 0,
      answerLocked: false,
      answerStatus: ''
    });
    this.renderQuiz();
  },

  renderQuiz(savedOptions) {
    const question = this.data.quizQuestions[this.data.quizIndex];
    if (!question) {
      this.finishActivity('测验完成', this.data.quizScore, this.data.quizQuestions.length);
      return;
    }
    const quizPrompt = question.direction === 'en-zh' ? question.word.english : question.word.chinese;
    const quizInstruction = question.direction === 'en-zh' ? '请选择正确的中文意思' : '请选择正确的英文单词';
    const quizOptions = savedOptions || game.quizOptions(this.data.currentWords, question.word, question.direction, 4);
    this.setData({
      currentWord: question.word,
      quizPrompt,
      quizInstruction,
      quizOptions,
      answerLocked: false,
      answerStatus: '',
      wordImageFailed: false
    });
    progress.save(this.data, this._timedRun);
  },

  chooseQuizOption(event) {
    if (this.data.answerLocked || this._paused || this._leaving) return;
    const run = this._timedRun;
    if (run && this.data.quizIndex === this.data.quizQuestions.length - 1) run.endedAt = Date.now();
    const selectedText = event.currentTarget.dataset.text;
    const question = this.data.quizQuestions[this.data.quizIndex];
    const answer = question.direction === 'en-zh' ? question.word.chinese : question.word.english;
    const correct = selectedText === answer;
    const quizOptions = this.data.quizOptions.map((option) => Object.assign({}, option, {
      state: option.text === answer ? 'correct' : (option.text === selectedText ? 'wrong' : '')
    }));
    const quizScore = this.data.quizScore + (correct ? 1 : 0);
    this.setData({
      answerLocked: true,
      quizOptions,
      quizScore,
      answerStatus: (correct ? '答对啦！+1 星光币 · ' : '记住哦：') + question.word.english + ' · ' + question.word.chinese
    });
    if (correct) this.addCoins(1);
    else this.addError(question.word, '中英文测验');
    return this.playFeedback(question.word);
  },

  startSpelling() {
    if (this.enterAudioActivity('spelling')) return;
    this.beginSpelling();
  },

  beginSpelling() {
    this.setBackGuard(true, 'spelling');
    // Every word in the selected unit should be reviewed, including units with more than ten words.
    const spellingWords = game.shuffle(this.data.currentWords);
    this.beginTimedRun('spelling', spellingWords.length);
    this.setData({
      view: 'spelling',
      spellingWords,
      spellingIndex: 0,
      spellingScore: 0,
      answerLocked: false,
      answerStatus: ''
    });
    this.renderSpelling();
  },

  renderSpelling(savedOptions) {
    const currentWord = this.data.spellingWords[this.data.spellingIndex];
    if (!currentWord) {
      this.finishActivity('拼写练习完成', this.data.spellingScore, this.data.spellingWords.length);
      return;
    }
    this.setData({
      currentWord,
      spellingOptions: savedOptions || game.spellingOptions(currentWord.english, 4),
      answerLocked: false,
      answerStatus: '',
      wordImageFailed: false
    });
    progress.save(this.data, this._timedRun);
  },

  chooseSpellingOption(event) {
    if (this.data.answerLocked || this._paused || this._leaving) return;
    const run = this._timedRun;
    if (run && this.data.spellingIndex === this.data.spellingWords.length - 1) run.endedAt = Date.now();
    const selectedText = event.currentTarget.dataset.text;
    const word = this.data.currentWord;
    const correct = selectedText === word.english;
    const spellingOptions = this.data.spellingOptions.map((option) => Object.assign({}, option, {
      state: option.text === word.english ? 'correct' : (option.text === selectedText ? 'wrong' : '')
    }));
    const spellingScore = this.data.spellingScore + (correct ? 1 : 0);
    this.setData({
      answerLocked: true,
      spellingOptions,
      spellingScore,
      answerStatus: (correct ? '拼对啦！+1 星光币 · ' : '正确拼写是：') + word.english + ' · ' + word.chinese
    });
    if (correct) this.addCoins(1);
    else this.addError(word, '拼写练习', selectedText);
    return this.playFeedback(word);
  },

  skipSpelling() {
    if (this.data.answerLocked || this._paused || this._leaving) return;
    const word = this.data.currentWord;
    this.addError(word, '拼写练习', '跳过');
    this.setData({ spellingIndex: this.data.spellingIndex + 1 });
    this.renderSpelling();
  },

  pronounceSpelling() {
    speech.speak(this.data.currentWord.english, 'en_US', 'word-en');
  },

  chooseSpellingLikeOption(event) {
    return this.data.view === 'spelling'
      ? this.chooseSpellingOption(event)
      : this.chooseErrorPracticeOption(event);
  },

  async playFeedback(word) {
    const mode = this.data.view;
    const total = (mode === 'quiz' ? this.data.quizQuestions : this.data[mode + 'Words']).length;
    const next = this.data[mode + 'Index'] + 1;
    const feedback = { mode, next, last: next === total };
    this._feedback = feedback;
    // Commit the answer before audio starts. A suspended page may never get
    // the audio callback, or that callback may arrive after a new run starts.
    if (feedback.last) {
      this.setBackGuard(false);
      progress.clear();
      this.settleRecord(this.data[mode + 'Score'], total);
    } else {
      progress.save(this.data, this._timedRun);
    }
    await speech.speakPair(word);
    await wait(450);
    if (this._feedback !== feedback) return;
    // Never move to the next question (or audio package) under the dialog.
    if (this._exitPrompt) feedback.ready = true;
    else this.advanceQuestion();
  },

  advanceQuestion() {
    const { mode, next } = this._feedback;
    this._feedback = null;
    this.setData({ [mode + 'Index']: next });
    if (mode === 'quiz') this.renderQuiz();
    else if (mode === 'spelling') this.renderSpelling();
    else this.renderErrorPractice();
  },

  beginTimedRun(mode, total) {
    const { selectedGrade, selectedSemester, selectedUnit } = this.data;
    this._timedRun = {
      key: selectedGrade && selectedSemester && selectedUnit ? records.key(selectedGrade, selectedSemester, selectedUnit, mode) : '',
      mode, total, startedAt: Date.now(), done: false
    };
  },

  refreshRecordLabels() {
    const { selectedGrade: grade, selectedSemester: semester, selectedUnit: unit } = this.data;
    const words = ((vocabulary[grade] || {})[semester] || {})[unit] || [];
    const saved = loadEconomy().perfectRecords;
    const label = (mode) => {
      const record = saved[records.key(grade, semester, unit, mode)];
      return !words.length ? '选好单元查看纪录' : records.valid(record, words.length) ? '全对最快：' + records.format(record.ms) : '全对最快：暂无纪录';
    };
    this.setData({ quizRecordLabel: label('quiz'), spellingRecordLabel: label('spelling') });
  },

  settleRecord(score, total) {
    let recordMessage = '';
    if (this._timedRun && this._timedRun.mode === this.data.view) {
      if (this._timedRun.done) return this._timedRun.message;
      const economy = loadEconomy();
      const result = records.settle(economy.perfectRecords, this._timedRun, score, total, Date.now());
      if (result) {
        recordMessage = result.message;
        if (result.changed) {
          try {
            const saved = saveEconomy(economy.coins + result.reward, economy.purchasedItems, result.records);
            this.setData({ coins: saved.coins, purchasedItems: saved.purchasedItems });
            this.refreshRecordLabels();
          } catch (error) {
            recordMessage = '纪录保存失败，请检查设备存储空间。';
          }
        }
      }
      this._timedRun.message = recordMessage;
    }
    return recordMessage;
  },

  finishActivity(title, score, total) {
    this.setBackGuard(false);
    progress.clear();
    const recordMessage = this.settleRecord(score, total);
    const percentage = total ? Math.round((score / total) * 100) : 0;
    this.setData({
      view: 'complete',
      completionTitle: title,
      completionScore: score + ' / ' + total,
      completionMessage: recordMessage || (percentage >= 80 ? '太棒了，继续保持！' : percentage >= 60 ? '进步很明显，再练一次吧！' : '每一次练习都在积累星光！'),
      answerLocked: false,
      answerStatus: ''
    });
  },

  addCoins(amount) {
    const reward = Math.max(0, Math.floor(Number(amount) || 0));
    if (!reward) return false;
    const economy = loadEconomy();
    try {
      const saved = saveEconomy(economy.coins + reward, economy.purchasedItems);
      this.setData({ coins: saved.coins, purchasedItems: saved.purchasedItems });
      return true;
    } catch (error) {
      console.error('星光币保存失败', error);
      wx.showToast({ title: '星光币保存失败，请重试', icon: 'none' });
      return false;
    }
  },

  errorKey(word) {
    return [this.data.selectedGrade, this.data.selectedSemester, this.data.selectedUnit, word.english].join('|');
  },

  addError(word, mode, wrongAnswer) {
    const errorBook = Object.assign({}, this.data.errorBook);
    const key = this.errorKey(word);
    const previous = errorBook[key] || {};
    errorBook[key] = {
      key,
      word,
      grade: this.data.selectedGrade,
      semester: this.data.selectedSemester,
      unit: this.data.selectedUnit,
      mode,
      wrongAnswer: wrongAnswer || '',
      count: (previous.count || 0) + 1
    };
    this.setData({ errorBook });
    wx.setStorageSync(STORAGE.errors, errorBook);
    this.refreshErrorEntries();
  },

  refreshErrorEntries() {
    const errorEntries = Object.keys(this.data.errorBook).map((key) => {
      const entry = this.data.errorBook[key];
      const semester = (vocabulary[entry.grade] || {})[entry.semester] || {};
      const words = semester[entry.unit] || [];
      const current = enrichWords(words, entry.grade, entry.semester, entry.unit)
        .find((word) => entry.word && word.english === entry.word.english);
      return current ? Object.assign({}, entry, { word: current }) : entry;
    });
    this.setData({ errorEntries, errorCount: errorEntries.length });
  },

  openErrorBook() {
    this.refreshErrorEntries();
    this.setData({ view: 'errors' });
  },

  clearAllErrors() {
    wx.showModal({
      title: '清空错题本？',
      content: '清空后不能恢复，确定要继续吗？',
      success: (result) => {
        if (!result.confirm) return;
        this.setData({ errorBook: {}, errorEntries: [], errorCount: 0 });
        wx.setStorageSync(STORAGE.errors, {});
      }
    });
  },

  startErrorPractice() {
    if (!this.data.errorEntries.length) return;
    const entries = game.shuffle(this.data.errorEntries);
    if (progress.startErrors(entries)) this.navigateActivity('errorPractice', entries[0], true);
  },

  renderErrorPractice(savedOptions) {
    const entry = this.data.errorPracticeWords[this.data.errorPracticeIndex];
    if (!entry) {
      this.finishActivity('错题复习完成', this.data.errorPracticeScore, this.data.errorPracticeWords.length);
      return;
    }
    if (entry.grade !== this.data.selectedGrade || entry.semester !== this.data.selectedSemester || entry.unit !== this.data.selectedUnit) {
      this.navigateActivity('errorPractice', entry, true);
      return;
    }
    speech.setScope(entry.grade, entry.semester, entry.unit);
    const currentWord = this.data.currentWords.find(word => word.english === entry.english);
    this.setData({
      currentWord,
      spellingOptions: savedOptions || game.spellingOptions(currentWord.english, 4),
      answerLocked: false,
      answerStatus: '',
      wordImageFailed: false
    });
    progress.save(this.data);
  },

  chooseErrorPracticeOption(event) {
    if (this.data.answerLocked || this._paused || this._leaving) return;
    const entry = this.data.errorPracticeWords[this.data.errorPracticeIndex];
    const word = this.data.currentWord;
    const selectedText = event.currentTarget.dataset.text;
    const correct = selectedText === word.english;
    const spellingOptions = this.data.spellingOptions.map((option) => Object.assign({}, option, {
      state: option.text === word.english ? 'correct' : (option.text === selectedText ? 'wrong' : '')
    }));
    const errorPracticeScore = this.data.errorPracticeScore + (correct ? 1 : 0);
    this.setData({
      answerLocked: true,
      spellingOptions,
      errorPracticeScore,
      answerStatus: (correct ? '已经记住啦！ ' : '再看一遍：') + word.english + ' · ' + word.chinese
    });
    if (correct) {
      const errorBook = Object.assign({}, this.data.errorBook);
      delete errorBook[entry.key];
      this.setData({ errorBook });
      wx.setStorageSync(STORAGE.errors, errorBook);
      this.addCoins(3);
    }
    return this.playFeedback(word);
  },

  openShop() {
    if (isAudioPage()) {
      this.leaveActivity('shop');
      return;
    }
    const economy = loadEconomy();
    this.setData({
      coins: economy.coins,
      purchasedItems: economy.purchasedItems,
      view: 'shop'
    }, () => this.refreshShop(this.data.shopCategory));
  },

  setShopCategory(event) {
    this.refreshShop(event.currentTarget.dataset.value);
  },

  openAlbum() {
    if (this._openingAlbum) return;
    this._openingAlbum = true;
    wx.navigateTo({
      url: '/cards-journey/pages/album/index',
      fail: () => wx.showToast({ title: '卡册加载失败，请再试一次', icon: 'none' }),
      complete: () => { this._openingAlbum = false; }
    });
  },

  refreshShop(category) {
    const shopCategory = category || 'all';
    const purchasedItems = this.data.purchasedItems;
    const shopItems = shopCatalog
      .filter((item) => shopCategory === 'all' || item.category === shopCategory)
      .map((item) => Object.assign({}, item, {
        purchased: purchasedItems.indexOf(item.name) >= 0,
        affordable: this.data.coins >= item.price
      }));
    const owned = new Set(loadEconomy().cardIds);
    const albumCount = cardSets.reduce((n, series) => n + series.cards.filter(card => owned.has(card.id)).length, 0);
    this.setData({
      albumCount,
      shopCategory,
      shopItems,
      shopProgress: '已收藏 ' + purchasedItems.length + ' / ' + shopCatalog.length
    });
  },

  purchaseShopItem(event) {
    const name = event.currentTarget.dataset.name;
    const item = shopCatalog.find((candidate) => candidate.name === name);
    if (!item || this.data.purchasePending) return;
    const economy = loadEconomy();
    if (economy.purchasedItems.indexOf(name) >= 0) {
      wx.showToast({ title: '已经收藏过啦', icon: 'none' });
      return;
    }
    if (economy.coins < item.price) {
      wx.showToast({ title: '星光金币还不够哦', icon: 'none' });
      return;
    }
    this.setData({ purchasePending: true });
    wx.showModal({
      title: '兑换 ' + item.name,
      content: '需要 ' + item.price + ' 枚星光金币，确定兑换吗？',
      success: (result) => {
        if (!result.confirm) return;
        const latest = loadEconomy();
        if (latest.purchasedItems.indexOf(name) >= 0) return;
        if (latest.coins < item.price) {
          wx.showToast({ title: '星光金币还不够哦', icon: 'none' });
          return;
        }
        try {
          const saved = saveEconomy(latest.coins - item.price, latest.purchasedItems.concat(name));
          this.setData({ coins: saved.coins, purchasedItems: saved.purchasedItems }, () => {
            this.refreshShop(this.data.shopCategory);
          });
          wx.showToast({ title: '收藏成功', icon: 'success' });
        } catch (error) {
          console.error('商品收藏保存失败', error);
          wx.showToast({ title: '收藏失败，请重试', icon: 'none' });
        }
      },
      complete: () => this.setData({ purchasePending: false })
    });
  }
  };
}

module.exports = createPageConfig;
