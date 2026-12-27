// Keep each unit's directory once, rather than storing it for every clip
// in the main package. Public lookup keys and fully resolved paths stay intact.
module.exports = function serializeMiniAudio(audioMap) {
  const scopes = Object.entries(audioMap).map(([scope, kinds]) => {
    const first = Object.values(kinds).flatMap(group => Object.values(group))[0] || '';
    const prefix = first.slice(0, first.lastIndexOf('/') + 1);
    const groups = Object.entries(kinds).map(([kind, files]) => {
      const short = {};
      for (const [text, filename] of Object.entries(files)) {
        if (!filename.startsWith(prefix) || !filename.endsWith('.mp3')) {
          throw Error('语音目录或后缀异常：' + filename);
        }
        short[text] = filename.slice(prefix.length, -4);
      }
      return '    ' + JSON.stringify(kind) + ': ' + JSON.stringify(short);
    });
    return '  ' + JSON.stringify(scope) + ': unit(' + JSON.stringify(prefix) + ', {\n' + groups.join(',\n') + '\n  })';
  });
  return [
    '// 此文件由 scripts/build-mini-audio-packs.js 自动生成，请勿手工修改。',
    'function unit(prefix, groups) {',
    '  Object.keys(groups).forEach(kind => {',
    '    const files = groups[kind];',
    "    Object.keys(files).forEach(text => { files[text] = prefix + files[text] + '.mp3'; });",
    '  });',
    '  return groups;',
    '}',
    'module.exports = {',
    scopes.join(',\n'),
    '};',
    ''
  ].join('\n');
};
