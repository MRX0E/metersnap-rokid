export const MAX_TTS_LENGTH = 35;

export function clampTtsText(text, maxLength = MAX_TTS_LENGTH) {
  if (typeof text !== 'string') return '';
  const limit = typeof maxLength === 'number' && maxLength > 0 ? Math.floor(maxLength) : MAX_TTS_LENGTH;
  const cleaned = text
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  if (cleaned.length <= limit) return cleaned;
  return cleaned.slice(0, limit).trim();
}

function getGlobalValue(name) {
  if (typeof globalThis !== 'undefined' && name in globalThis) {
    return globalThis[name];
  }
  return undefined;
}

export function createVoice(runtime = {}) {
  let speechToken = 0;
  let activePlayer = null;
  let lastSpoken = '';
  let speaking = false;

  function getWx() {
    return runtime.wx || getGlobalValue('wx') || null;
  }

  function getSynth() {
    return runtime.speechSynthesis || getGlobalValue('speechSynthesis') || null;
  }

  function getUtteranceCtor() {
    return runtime.SpeechSynthesisUtterance || getGlobalValue('SpeechSynthesisUtterance') || null;
  }

  function getAudioPlayerCtor() {
    return runtime.SpeechAudioPlayer || getGlobalValue('SpeechAudioPlayer') || null;
  }

  function releasePlayer() {
    const player = activePlayer;
    activePlayer = null;
    if (!player) return;
    try {
      if (typeof player.stop === 'function') {
        player.stop();
      }
    } catch (_err) {
      // Ignore stop failures during teardown
    }
    try {
      if (typeof player.destroy === 'function') {
        player.destroy();
      }
    } catch (_err) {
      // Ignore destroy failures during teardown
    }
  }

  function stop() {
    speechToken += 1;
    speaking = false;
    releasePlayer();

    const synth = getSynth();
    if (synth && typeof synth.cancel === 'function') {
      try {
        synth.cancel();
      } catch (_err) {
        // Ignore cancel failure on runtimes that omit cancel()
      }
    }

    const wxApi = getWx();
    if (wxApi && wxApi.speech) {
      try {
        if (typeof wxApi.speech.stopTTS === 'function') {
          wxApi.speech.stopTTS();
        } else if (typeof wxApi.speech.stop === 'function') {
          wxApi.speech.stop();
        } else if (typeof wxApi.speech.cancel === 'function') {
          wxApi.speech.cancel();
        }
      } catch (_err) {
        // Ignore host TTS stop failure
      }
    }
  }

  async function speak(text, options = {}) {
    const cleaned = clampTtsText(text, options.maxLength || MAX_TTS_LENGTH);
    stop();
    if (!cleaned) return false;

    const token = ++speechToken;
    lastSpoken = cleaned;
    speaking = true;

    const synth = getSynth();
    const UtteranceCtor = getUtteranceCtor();
    const AudioPlayerCtor = getAudioPlayerCtor();

    // Priority 1: AIUI SpeechSynthesisTask + SpeechAudioPlayer for deterministic stop()
    if (
      synth &&
      typeof synth.synthesize === 'function' &&
      typeof AudioPlayerCtor === 'function' &&
      typeof UtteranceCtor === 'function'
    ) {
      try {
        const utterance = new UtteranceCtor(cleaned);
        if (options.voice) {
          utterance.voice = options.voice;
        }
        const task = await synth.synthesize(utterance, {
          audio: { preferredFormat: 'mp3' }
        });
        if (token !== speechToken) {
          if (task && typeof task.cancel === 'function') {
            try {
              task.cancel();
            } catch (_err) {
              // Ignore late cancel failure
            }
          }
          return false;
        }
        const player = new AudioPlayerCtor(task);
        activePlayer = player;
        if (typeof player.onStop === 'function') {
          try {
            player.onStop(() => {
              if (activePlayer === player) {
                activePlayer = null;
                speaking = false;
              }
            });
          } catch (_err) {
            // Optional callback
          }
        }
        if (typeof player.play === 'function') {
          player.play();
        }
        return true;
      } catch (_err) {
        if (token !== speechToken) {
          return false;
        }
      }
    }

    // Priority 2: AIUI speechSynthesis.speak()
    if (synth && typeof synth.speak === 'function') {
      try {
        const utterance = typeof UtteranceCtor === 'function'
          ? new UtteranceCtor(cleaned)
          : { text: cleaned };
        if (options.voice && utterance) {
          utterance.voice = options.voice;
        }
        try {
          synth.speak(utterance, 'immediate');
        } catch (_modeErr) {
          synth.speak(utterance, 'enqueue');
        }
        return true;
      } catch (_err) {
        if (token !== speechToken) {
          return false;
        }
      }
    }

    // Priority 3: wx.speech.playTTS()
    const wxApi = getWx();
    if (wxApi && wxApi.speech && typeof wxApi.speech.playTTS === 'function') {
      try {
        wxApi.speech.playTTS(cleaned);
        return true;
      } catch (_err) {
        speaking = false;
        return false;
      }
    }

    speaking = false;
    return false;
  }

  function getLastSpoken() {
    return lastSpoken;
  }

  function isSpeaking() {
    return speaking;
  }

  return {
    speak,
    stop,
    getLastSpoken,
    isSpeaking
  };
}
