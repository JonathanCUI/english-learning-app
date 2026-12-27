// Conservative exclusions: without a sentence, these alternatives may also be valid.
(function (root) {
  const normalize = text => String(text || '').toLowerCase().replace(/[’‘]/g, "'").replace(/[\s.!?]/g, '');
  const groups = [
    ['everyone', 'everybody', 'every one', 'every body'],
    ['dad', 'father', 'daddy'], ['mum', 'mom', 'mother', 'mummy', 'mommy'],
    ['grandpa', 'grandfather'], ['grandma', 'grandmother'],
    ['hi', 'hello'], ['bye', 'goodbye'], ["let's", 'let us'],
    ['be', 'am', 'is', 'are'], ['I', 'me'], ['we', 'us'], ['they', 'them'],
    ['a', 'an', 'one'], ['kid', 'child', 'children'], ['foot', 'feet'],
    ['all around', 'everywhere'], ['many', 'lots of'], ['small', 'little'],
    ['look', 'look at', 'see'], ['paint', 'draw', 'painting'],
    ['picture', 'photo', 'painting'], ['cap', 'hat'], ['desk', 'table'],
    ['bag', 'schoolbag'], ['home', 'house'], ['sit', 'sit down'], ['stand', 'stand up'],
    ['nice', 'good', 'great', 'cool'], ['no', 'not'], ['yes', 'right', 'OK'],
    ['and', 'with'], ['everyone', 'everybody', 'all'], ['around', 'all around', 'everywhere'],
    ['come', 'come on', 'come back'], ['clean', 'tidy'], ['family', 'home'],
    ['big', 'large'], ['his', 'he'], ['her', 'she'], ['do', 'make'],
    ['good', 'well'], ['here', 'here you are'], ['very', 'so']
  ].map(group => group.map(normalize));
  function meanings(text) {
    return String(text || '').replace(/[（(][^）)]*[）)]/g, '').split(/[，,；;、]/)
      .map(value => value.replace(/[\s。.!！?？…]/g, '')).filter(Boolean);
  }
  function equivalent(a, b) {
    const left = normalize(a.english), right = normalize(b.english);
    if (left === right || groups.some(group => group.includes(left) && group.includes(right))) return true;
    const other = meanings(b.chinese);
    return meanings(a.chinese).some(meaning => other.includes(meaning));
  }
  const api = { equivalent, normalize };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AnswerEquivalence = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
