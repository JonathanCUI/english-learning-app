// Spoken aliases only: never change the word shown to learners or audio lookup keys.
(function (root) {
  function englishSpeechText(text) {
    return String(text || '').replace(/\b(Mrs|Mr|Ms)\b\.?/g, function (_, title) {
      return { Ms: 'miz', Mr: 'mister', Mrs: 'missus' }[title];
    });
  }
  // A dot can turn isolated words into abbreviations (notably No. -> number).
  englishSpeechText.synthesisText = function (task) {
    const text = task.kind === 'meaning-zh' ? task.text : englishSpeechText(task.text);
    if (task.kind !== 'word-en') return text;
    if (/^(no|am|pm|in|st|dr|jr|sr|vs)\.?$/i.test(text.trim())) return text.trim().replace(/\.$/, '') + '!';
    return /[.!?]$/.test(text) ? text : text + '.';
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = englishSpeechText;
  else root.englishSpeechText = englishSpeechText;
})(typeof globalThis !== 'undefined' ? globalThis : this);
