const { encodePcmWav } = require('../src/lib/pcmWav');

function pcmClip(seconds, rate = 8000) {
  return new Uint8Array(encodePcmWav(new Int16Array(Math.round(seconds * rate)), rate));
}

module.exports = { pcmClip };
