import { clampTtsText } from './voice.js';

export const CAPTURE_TIMEOUT_MS = 15000;
export const RECOGNIZE_TIMEOUT_MS = 18000;
export const MAX_SUMMARY_LENGTH = 22;
export const MAX_TTS_LENGTH = 35;
export const ABNORMAL_TTS_PREFIX = '注意异常：';

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export const VISION_SYSTEM_PROMPT = [
  '你是 Rokid 智能眼镜端“巡检报读”视觉识图助手。',
  '请识别图片中的工业仪表（压力表/温控表/电流电压表/指针或数显表）、设备指示灯、家用电表/水表/燃气表或设备铭牌与标签。',
  '严格防幻觉要求：若画面过暗、严重模糊、强烈反光、镜头被遮挡，或画面中不存在可读表计/指示灯/铭牌，必须返回 recognized=false 且 level="unclear"，reading 置为空字符串，并在 summary 中给出具体调整建议，绝对禁止猜测或编造任何数字！',
  '请仅输出一段紧凑 JSON，不要包含 Markdown 代码块或任何多余解释，字段严格如下：',
  '{"recognized":true,"targetName":"设备或表计名(10字内)","reading":"数值与单位(16字内)","level":"normal或abnormal或unclear","summary":"一句话结论或重拍建议(22字内)","tts":"语音播报短句(30字内，abnormal必须以注意异常：开头)"}'
].join('\n');

function getGlobalValue(name) {
  if (typeof globalThis !== 'undefined' && name in globalThis) {
    return globalThis[name];
  }
  return undefined;
}

function clampText(value, maxLen) {
  if (typeof value !== 'string') return '';
  const cleaned = value.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  return cleaned.length <= maxLen ? cleaned : cleaned.slice(0, maxLen).trim();
}

export function bytesToBase64(bytes) {
  if (!(bytes instanceof Uint8Array)) {
    bytes = new Uint8Array(bytes || 0);
  }
  let output = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < len;
    const hasB2 = i + 2 < len;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;

    const c0 = b0 >> 2;
    const c1 = ((b0 & 0x03) << 4) | (b1 >> 4);
    const c2 = ((b1 & 0x0f) << 2) | (b2 >> 6);
    const c3 = b2 & 0x3f;

    output += BASE64_CHARS[c0];
    output += BASE64_CHARS[c1];
    output += hasB1 ? BASE64_CHARS[c2] : '=';
    output += hasB2 ? BASE64_CHARS[c3] : '=';
  }
  return output;
}

export async function blobToDataUrl(photo, fallbackMime = 'image/jpeg') {
  if (!photo) {
    throw createTypedError('INVALID_PHOTO', '未获取到有效图像，请重新拍摄');
  }
  if (typeof photo === 'string') {
    if (photo.startsWith('data:')) return photo;
    return `data:${fallbackMime};base64,${photo}`;
  }
  if (typeof photo.base64 === 'string' && photo.base64.length > 0) {
    const mime = photo.type || fallbackMime;
    return photo.base64.startsWith('data:')
      ? photo.base64
      : `data:${mime};base64,${photo.base64}`;
  }
  if (typeof photo.arrayBuffer === 'function') {
    const buffer = await photo.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const mime = photo.type || fallbackMime;
    return `data:${mime};base64,${bytesToBase64(bytes)}`;
  }
  if (photo instanceof Uint8Array) {
    return `data:${fallbackMime};base64,${bytesToBase64(photo)}`;
  }
  if (photo instanceof ArrayBuffer) {
    return `data:${fallbackMime};base64,${bytesToBase64(new Uint8Array(photo))}`;
  }
  throw createTypedError('INVALID_PHOTO', '图像格式不支持，请重新拍摄');
}

export function createTypedError(code, message) {
  const err = new Error(message || code);
  err.code = code;
  return err;
}

export function withTimeout(promise, timeoutMs, errorCode, timeoutMessage) {
  let timerId = null;
  const timeoutPromise = new Promise((_resolve, reject) => {
    timerId = setTimeout(() => {
      reject(createTypedError(errorCode, timeoutMessage));
    }, timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  });
}

function stopStream(stream) {
  if (!stream || typeof stream.getTracks !== 'function') return;
  try {
    const tracks = stream.getTracks();
    for (let i = 0; i < tracks.length; i += 1) {
      if (tracks[i] && typeof tracks[i].stop === 'function') {
        tracks[i].stop();
      }
    }
  } catch (_err) {
    // Ignore hardware cleanup errors
  }
}

function unwrapRawText(rawInput) {
  if (typeof rawInput === 'string') return rawInput;
  if (rawInput && typeof rawInput === 'object') {
    if (typeof rawInput.text === 'string') return rawInput.text;
    if (typeof rawInput.content === 'string') return rawInput.content;
    if (rawInput.message && typeof rawInput.message.content === 'string') {
      return rawInput.message.content;
    }
  }
  return '';
}

function stripCodeFences(text) {
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  const fenced = trimmed.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  return trimmed;
}

function extractBalancedJsonObject(text) {
  const start = text.indexOf('{');
  if (start < 0) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return text.slice(start, i + 1);
      }
    }
  }
  return null;
}

function normalizeLevel(rawLevel, recognized) {
  if (recognized === false) return 'unclear';
  if (typeof rawLevel !== 'string') return 'normal';
  const lowered = rawLevel.trim().toLowerCase();
  if (
    lowered === 'unclear' ||
    lowered === 'unknown' ||
    lowered === 'blur' ||
    lowered === 'blurry' ||
    lowered === 'unreadable' ||
    lowered === 'none'
  ) {
    return 'unclear';
  }
  if (
    lowered === 'abnormal' ||
    lowered === 'warning' ||
    lowered === 'warn' ||
    lowered === 'alert' ||
    lowered === 'alarm' ||
    lowered === 'danger' ||
    lowered === 'fault' ||
    lowered === 'error' ||
    lowered === 'critical'
  ) {
    return 'abnormal';
  }
  return 'normal';
}

export function parseRecognitionResponse(rawInput) {
  let parsed = null;

  if (
    rawInput &&
    typeof rawInput === 'object' &&
    !Array.isArray(rawInput) &&
    ('recognized' in rawInput || 'level' in rawInput || 'reading' in rawInput || 'targetName' in rawInput)
  ) {
    parsed = rawInput;
  } else {
    const rawText = unwrapRawText(rawInput);
    if (!rawText || !rawText.trim()) {
      return {
        ok: false,
        recognized: false,
        level: 'error',
        targetName: '',
        reading: '',
        summary: '未收到有效读数结果，请重试',
        tts: '未收到读数结果，请重新拍摄。',
        errorCode: 'EMPTY_RESPONSE'
      };
    }

    const stripped = stripCodeFences(rawText);
    try {
      parsed = JSON.parse(stripped);
    } catch (_directErr) {
      const candidate = extractBalancedJsonObject(stripped);
      if (candidate) {
        try {
          parsed = JSON.parse(candidate);
        } catch (_nestedErr) {
          parsed = null;
        }
      }
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      recognized: false,
      level: 'error',
      targetName: '',
      reading: '',
      summary: '读数解析异常，请对准表盘重试',
      tts: '读数解析失败，请重新拍摄。',
      errorCode: 'PARSE_ERROR'
    };
  }

  const rawTarget = clampText(parsed.targetName || parsed.deviceName || parsed.name || '', 12);
  const rawReading = clampText(parsed.reading || parsed.value || '', 18);
  const rawSummary = clampText(parsed.summary || parsed.conclusion || parsed.advice || '', MAX_SUMMARY_LENGTH);
  const rawTts = typeof parsed.tts === 'string' ? parsed.tts.trim() : '';

  const explicitlyUnrecognized = parsed.recognized === false || parsed.recognized === 'false';
  let level = normalizeLevel(parsed.level || parsed.status, explicitlyUnrecognized ? false : true);

  // Anti-hallucination guard: never treat empty reading+summary as a valid confirmed reading
  if (explicitlyUnrecognized || level === 'unclear' || (!rawReading && !rawTarget && !rawSummary)) {
    const unclearSummary = rawSummary || '画面模糊或反光，请对准表盘重拍';
    const unclearTts = clampTtsText(rawTts || '未看清仪表读数，请调整角度重拍。', MAX_TTS_LENGTH);
    return {
      ok: true,
      recognized: false,
      level: 'unclear',
      targetName: rawTarget || '未看清目标',
      reading: '',
      summary: clampText(unclearSummary, MAX_SUMMARY_LENGTH),
      tts: unclearTts
    };
  }

  // If model claimed recognized=true without any reading value, conservatively require retake
  if (!rawReading) {
    const unclearSummary = rawSummary || '未读取到清晰数值，请靠近重拍';
    const unclearTts = clampTtsText(rawTts || '未看清具体数值，请靠近重新拍摄。', MAX_TTS_LENGTH);
    return {
      ok: true,
      recognized: false,
      level: 'unclear',
      targetName: rawTarget || '未看清目标',
      reading: '',
      summary: clampText(unclearSummary, MAX_SUMMARY_LENGTH),
      tts: unclearTts
    };
  }

  const targetName = rawTarget || '现场仪表';
  const summary = rawSummary || (level === 'abnormal' ? '读数存在异常，请立即复核' : '读数清晰，当前状态正常');

  let tts = rawTts;
  if (!tts) {
    tts = level === 'abnormal'
      ? `${ABNORMAL_TTS_PREFIX}${targetName}${rawReading}，存在异常，已存档。`
      : `${targetName}${rawReading}，状态正常，已存档。`;
  }
  if (level === 'abnormal' && !tts.startsWith('注意异常')) {
    tts = `${ABNORMAL_TTS_PREFIX}${tts}`;
  }
  tts = clampTtsText(tts, MAX_TTS_LENGTH);

  return {
    ok: true,
    recognized: true,
    level,
    targetName,
    reading: rawReading,
    summary,
    tts
  };
}

export function createRecognizer(runtime = {}) {
  const captureTimeoutMs = typeof runtime.captureTimeoutMs === 'number' && runtime.captureTimeoutMs > 0
    ? runtime.captureTimeoutMs
    : CAPTURE_TIMEOUT_MS;
  const recognizeTimeoutMs = typeof runtime.recognizeTimeoutMs === 'number' && runtime.recognizeTimeoutMs > 0
    ? runtime.recognizeTimeoutMs
    : RECOGNIZE_TIMEOUT_MS;

  let activeStream = null;

  function getNavigator() {
    return runtime.navigator || getGlobalValue('navigator') || null;
  }

  function getImageCaptureCtor() {
    return runtime.ImageCapture || getGlobalValue('ImageCapture') || null;
  }

  function getLanguageModel() {
    return runtime.LanguageModel || getGlobalValue('LanguageModel') || null;
  }

  function releaseCamera() {
    const current = activeStream;
    activeStream = null;
    stopStream(current);
  }

  async function capturePhoto(options = {}) {
    const isCancelled = typeof options.isCancelled === 'function' ? options.isCancelled : () => false;
    const nav = getNavigator();
    const ImageCaptureCtor = getImageCaptureCtor();

    if (!nav || !nav.mediaDevices || typeof nav.mediaDevices.getUserMedia !== 'function') {
      throw createTypedError('CAMERA_UNAVAILABLE', '未检测到可用相机，可先用「模拟样本体验」');
    }

    let stream = null;
    let settled = false;
    const startedAt = Date.now();
    const remainingCaptureMs = () => Math.max(1, captureTimeoutMs - (Date.now() - startedAt));
    const streamPromise = nav.mediaDevices.getUserMedia({ video: true });
    // Ensure a stream arriving after timeout never stays open on hardware
    streamPromise.then(
      (lateStream) => {
        if (settled && lateStream !== stream) {
          stopStream(lateStream);
        }
      },
      () => {}
    );

    try {
      stream = await withTimeout(
        streamPromise,
        captureTimeoutMs,
        'CAPTURE_TIMEOUT',
        '打开相机超时，请检查权限后重试'
      );
      activeStream = stream;

      if (isCancelled()) {
        return { cancelled: true };
      }

      const tracks = typeof stream.getVideoTracks === 'function' ? stream.getVideoTracks() : [];
      const track = tracks[0];
      if (!track) {
        throw createTypedError('NO_CAMERA_TRACK', '未获取到相机画面，请重试');
      }

      let photo;
      if (typeof ImageCaptureCtor === 'function') {
        const capture = new ImageCaptureCtor(track);
        photo = await withTimeout(
          capture.takePhoto({ mode: 'telephoto', quality: 'high', enableSystemPreview: true }),
          remainingCaptureMs(),
          'CAPTURE_TIMEOUT',
          '拍照超时，请保持头部稳定后重试'
        );
      } else {
        // AIUI Studio simulator can expose a virtual camera stream without
        // ImageCapture. Capture one frame through video + canvas instead.
        const doc = getGlobalValue('document');
        if (!doc || typeof doc.createElement !== 'function') {
          throw createTypedError('CAMERA_UNAVAILABLE', '当前环境不支持拍照接口，可先用「模拟样本体验」');
        }
        const video = doc.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.srcObject = stream;
        await withTimeout(
          Promise.resolve(video.play && video.play()),
          remainingCaptureMs(),
          'CAPTURE_TIMEOUT',
          '打开相机预览超时，请重试'
        );
        if (!video.videoWidth || !video.videoHeight) {
          await withTimeout(
            new Promise((resolve) => {
              video.onloadedmetadata = resolve;
              setTimeout(resolve, 500);
            }),
            remainingCaptureMs(),
            'CAPTURE_TIMEOUT',
            '等待相机画面超时，请重试'
          );
        }
        const settings = typeof track.getSettings === 'function' ? track.getSettings() : {};
        const width = video.videoWidth || settings.width || 1280;
        const height = video.videoHeight || settings.height || 720;
        const canvas = doc.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext && canvas.getContext('2d');
        if (!ctx || typeof ctx.drawImage !== 'function') {
          throw createTypedError('CAMERA_UNAVAILABLE', '当前环境不支持拍照接口，可先用「模拟样本体验」');
        }
        ctx.drawImage(video, 0, 0, width, height);
        photo = await withTimeout(
          new Promise((resolve, reject) => {
            if (typeof canvas.toBlob === 'function') {
              canvas.toBlob((blob) => blob ? resolve(blob) : reject(createTypedError('CAMERA_ERROR', '拍照失败，请重试')), 'image/jpeg', 0.92);
            } else if (typeof canvas.toDataURL === 'function') {
              resolve(canvas.toDataURL('image/jpeg', 0.92));
            } else {
              reject(createTypedError('CAMERA_UNAVAILABLE', '当前环境不支持拍照接口，可先用「模拟样本体验」'));
            }
          }),
          remainingCaptureMs(),
          'CAPTURE_TIMEOUT',
          '拍照超时，请保持头部稳定后重试'
        );
        video.pause && video.pause();
        video.srcObject = null;
      }

      if (isCancelled()) {
        return { cancelled: true };
      }

      // Release camera immediately after snapshot before encoding
      settled = true;
      stopStream(stream);
      if (activeStream === stream) {
        activeStream = null;
      }
      stream = null;

      const imageUrl = await blobToDataUrl(photo);
      if (isCancelled()) {
        return { cancelled: true };
      }

      return {
        cancelled: false,
        imageUrl,
        size: photo && typeof photo.size === 'number' ? photo.size : 0,
        type: (photo && photo.type) || 'image/jpeg'
      };
    } catch (err) {
      if (err && err.code) {
        throw err;
      }
      const name = err && err.name ? String(err.name) : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        throw createTypedError('CAMERA_DENIED', '相机权限未开启，请在系统设置授权或体验模拟样本');
      }
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        throw createTypedError('CAMERA_UNAVAILABLE', '未找到可用摄像头，可改用「模拟样本体验」');
      }
      throw createTypedError('CAMERA_ERROR', (err && err.message) || '拍照失败，请重试');
    } finally {
      settled = true;
      if (stream) {
        stopStream(stream);
        if (activeStream === stream) {
          activeStream = null;
        }
      }
    }
  }

  async function recognizeImage(imageUrl, options = {}) {
    const isCancelled = typeof options.isCancelled === 'function' ? options.isCancelled : () => false;
    const LM = getLanguageModel();

    if (!LM || typeof LM.create !== 'function') {
      throw createTypedError('MODEL_UNAVAILABLE', '识图模型未就绪，可先用「模拟样本体验」');
    }

    const startedAt = Date.now();
    const remainingRecognizeMs = () => Math.max(1, recognizeTimeoutMs - (Date.now() - startedAt));

    if (typeof LM.availability === 'function') {
      const availability = await withTimeout(
        LM.availability(),
        remainingRecognizeMs(),
        'RECOGNIZE_TIMEOUT',
        '检查识图模型状态超时，请重试'
      );
      if (isCancelled()) {
        return { cancelled: true };
      }
      if (availability !== 'available' && availability !== 'readily') {
        throw createTypedError('MODEL_UNAVAILABLE', '当前多模态模型暂不可用，请稍后重试');
      }
    }

    let session = null;
    let settled = false;
    const sessionPromise = LM.create();
    sessionPromise.then(
      (lateSession) => {
        if (settled && lateSession !== session && lateSession && typeof lateSession.destroy === 'function') {
          try {
            lateSession.destroy();
          } catch (_err) {
            // Ignore late cleanup failure
          }
        }
      },
      () => {}
    );

    try {
      session = await withTimeout(
        sessionPromise,
        remainingRecognizeMs(),
        'RECOGNIZE_TIMEOUT',
        '启动识图会话超时，请重试'
      );

      if (isCancelled()) {
        return { cancelled: true };
      }

      const rawResponse = await withTimeout(
        session.prompt([
          {
            role: 'user',
            content: [
              { type: 'text', text: VISION_SYSTEM_PROMPT },
              { type: 'image_url', image_url: { url: imageUrl } }
            ]
          }
        ]),
        remainingRecognizeMs(),
        'RECOGNIZE_TIMEOUT',
        '仪表读数超时，请重试'
      );

      if (isCancelled()) {
        return { cancelled: true };
      }

      return {
        cancelled: false,
        ...parseRecognitionResponse(rawResponse)
      };
    } catch (err) {
      if (err && err.code) {
        throw err;
      }
      throw createTypedError('RECOGNIZE_ERROR', (err && err.message) || '读数服务异常，请重试');
    } finally {
      settled = true;
      if (session && typeof session.destroy === 'function') {
        try {
          session.destroy();
        } catch (_err) {
          // Ignore destroy errors
        }
      }
    }
  }

  return {
    capturePhoto,
    recognizeImage,
    releaseCamera
  };
}
