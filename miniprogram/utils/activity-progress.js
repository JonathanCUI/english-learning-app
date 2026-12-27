const vocabulary = require('../data/vocabulary.js');
const { makeOptions } = require('./game.js');

const KEY = 'starlightActivityProgressV1';
const labels = { learning: '单词学习', quiz: '中英测验', spelling: '拼写选择', errorPractice: '错题复习' };

function clear() {
  try {
    wx.removeStorageSync(KEY);
  } catch (error) {
    console.warn('清除学习进度失败', error);
  }
}

function write(snapshot) {
  try {
    wx.setStorageSync(KEY, snapshot);
    return true;
  } catch (error) {
    console.warn('保存学习进度失败', error);
    // Never offer an older, already rewarded question as the next one.
    clear();
    wx.showToast({ title: '进度未保存，请检查存储空间', icon: 'none' });
    return false;
  }
}

function startErrors(entries) {
  return write({ mode: 'errorPractice', order: entries.map(entry => entry.key), index: 0, score: 0 });
}

// Store identifiers, not the vocabulary, atlas styles, coins or the error book.
// While feedback plays the visible question has already been scored.
function save(data, run) {
  const mode = data.view;
  if (!labels[mode] || !data.selectedUnit) return;
  const snapshot = {
    mode, grade: data.selectedGrade, semester: data.selectedSemester, unit: data.selectedUnit
  };
  if (mode === 'learning') {
    snapshot.order = data.currentWords.map(word => word.english);
    snapshot.index = data.currentWordIndex;
    snapshot.showDetails = data.showDetails;
  } else {
    snapshot.index = data[mode + 'Index'] + (data.answerLocked ? 1 : 0);
    snapshot.score = data[mode + 'Score'];
    if (mode === 'errorPractice') {
      snapshot.order = data.errorPracticeWords.map(entry => entry.key);
    } else {
      snapshot.elapsed = Math.max(0, Date.now() - run.startedAt);
      if (mode === 'quiz') {
        snapshot.order = data.quizQuestions.map(question => question.word.english);
        snapshot.directions = data.quizQuestions.map(question => question.direction);
      } else {
        snapshot.order = data.spellingWords.map(word => word.english);
      }
    }
    if (!data.answerLocked) {
      const options = mode === 'quiz' ? data.quizOptions : data.spellingOptions;
      snapshot.choices = options.map(option => option.text);
    }
  }
  write(snapshot);
}

function unitWords({ grade, semester, unit }) {
  const words = ((vocabulary[grade] || {})[semester] || {})[unit];
  return Array.isArray(words) ? words : [];
}

function errorEntry(key) {
  const [grade, semester, unit, english] = key.split('|');
  const entry = { key, grade, semester, unit, english };
  return unitWords(entry).some(word => word.english === english) ? entry : null;
}

// Check against the installed textbook, including after an app update.
function validate(saved) {
  const { mode, index, score, order, directions, elapsed, choices } = saved;
  if (!Object.keys(labels).includes(mode) || !Array.isArray(order) ||
      !Number.isInteger(index) || index < 0 || index >= order.length ||
      !order.every(key => typeof key === 'string') || new Set(order).size !== order.length) return null;
  if (mode !== 'learning' && (!Number.isInteger(score) || score < 0 || score > index)) return null;

  let answer;
  if (mode === 'errorPractice') {
    const entries = order.map(errorEntry);
    if (entries.some(entry => !entry)) return null;
    const current = entries[index];
    Object.assign(saved, { entries, grade: current.grade, semester: current.semester, unit: current.unit });
    answer = current.english;
  } else {
    const words = unitWords(saved);
    if (words.length !== order.length || !words.every(word => order.includes(word.english))) return null;
    if (mode === 'learning') return saved;
    if (!Number.isFinite(elapsed) || elapsed < 0) return null;
    answer = order[index];
    if (mode === 'quiz') {
      if (!Array.isArray(directions) || directions.length !== order.length ||
          !directions.every(direction => direction === 'en-zh' || direction === 'zh-en')) return null;
      if (directions[index] === 'en-zh') answer = words.find(word => word.english === answer).chinese;
    }
  }
  if (Array.isArray(choices) && choices.length === 4 && new Set(choices).size === 4 &&
      choices.every(text => typeof text === 'string' && text) && choices.includes(answer)) {
    saved.options = makeOptions(choices);
  }
  return saved;
}

function read() {
  try {
    const saved = wx.getStorageSync(KEY);
    if (!saved) return null;
    const valid = validate(saved);
    if (valid) return valid;
    clear();
  } catch (error) {
    console.warn('读取学习进度失败', error);
  }
  return null;
}

module.exports = { labels, save, read, clear, startErrors };
