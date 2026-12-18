import { HISTORY_DISPLAY_LIMIT } from './storage.js';
import { MOCK_SAMPLES, getMockSample } from './mockSamples.js';

export const STAGE_HINTS = Object.freeze({
  capturing: '正在拍照，请保持头部稳定...',
  capturingSub: '对准表盘或铭牌中心框，请勿晃动',
  recognizing: '已拍好，可自然移动 · 正在读数...',
  recognizingSub: '正在提取表计名称、数值与异常状态'
});

const DEFAULT_DEBOUNCE_MS = 120;

export function normalizeKeyAction(event) {
  if (!event || typeof event !== 'object') return null;

  const detail = event.detail && typeof event.detail === 'object' ? event.detail : null;
  const rawCode = event.code || (detail && detail.code) || event.key || (detail && detail.key) || '';
  const code = typeof rawCode === 'string' ? rawCode.trim() : '';
  const keyCode = typeof event.keyCode === 'number'
    ? event.keyCode
    : (detail && typeof detail.keyCode === 'number' ? detail.keyCode : -1);

  // Ignore hardware precursor signal on Rokid glasses temple touch
  if (code === 'GlobalHook') {
    return null;
  }

  if (
    code === 'ArrowUp' ||
    code === 'ArrowLeft' ||
    code === 'VolumeUp' ||
    code === 'DPAD_UP' ||
    code === 'KeyW' ||
    keyCode === 38 ||
    keyCode === 37
  ) {
    return 'up';
  }

  if (
    code === 'ArrowDown' ||
    code === 'ArrowRight' ||
    code === 'VolumeDown' ||
    code === 'DPAD_DOWN' ||
    code === 'KeyS' ||
    keyCode === 40 ||
    keyCode === 39
  ) {
    return 'down';
  }

  if (
    code === 'Enter' ||
    code === 'NumpadEnter' ||
    code === 'Space' ||
    code === ' ' ||
    code === 'DPAD_CENTER' ||
    code === 'Select' ||
    keyCode === 13 ||
    keyCode === 23 ||
    keyCode === 32
  ) {
    return 'confirm';
  }

  if (
    code === 'Escape' ||
    code === 'Backspace' ||
    code === 'Back' ||
    code === 'GoBack' ||
    code === 'BrowserBack' ||
    keyCode === 27 ||
    keyCode === 4 ||
    keyCode === 8
  ) {
    return 'back';
  }

  return null;
}

function waitMs(ms) {
  if (!ms || ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function createIndexController(deps) {
  const {
    recognizer,
    storage,
    voice,
    navigateToHistory = () => {},
    onStateChange = () => {},
    mockSamples = MOCK_SAMPLES,
    mockDelayMs = 160,
    debounceMs = DEFAULT_DEBOUNCE_MS,
    now = () => Date.now()
  } = deps;

  const sampleList = Array.isArray(mockSamples) && mockSamples.length > 0
    ? mockSamples
    : MOCK_SAMPLES;

  const controller = {
    _ticket: 0,
    _visible: false,
    _mockCursor: 0,
    _lastKeyTime: -Infinity,
    _state: {
      stage: 'ready',
      stageHint: '',
      stageSubHint: '',
      focusIndex: 0,
      todayCount: 0,
      abnormalCount: 0,
      totalCount: 0,
      mockIndexLabel: `1/${sampleList.length}`,
      nextMockLabel: sampleList[0].label,
      result: null,
      errorTitle: '',
      errorMessage: '',
      errorHint: ''
    },

    getState() {
      return {
        ...this._state,
        result: this._state.result ? { ...this._state.result } : null
      };
    },

    _emit(patch) {
      this._state = {
        ...this._state,
        ...patch
      };
      onStateChange(this.getState());
    },

    _refreshStats() {
      const stats = storage.getTodayStats();
      const idx = this._mockCursor % sampleList.length;
      return {
        todayCount: stats.todayCount,
        abnormalCount: stats.abnormalCount,
        totalCount: stats.totalCount,
        mockIndexLabel: `${idx + 1}/${sampleList.length}`,
        nextMockLabel: sampleList[idx].label
      };
    },

    getActionIds() {
      const stage = this._state.stage;
      if (stage === 'ready') return ['capture', 'history', 'mock'];
      if (stage === 'capturing' || stage === 'recognizing') return ['cancel'];
      if (stage === 'result') {
        if (this._state.result && this._state.result.level === 'unclear') {
          return ['retake', 'home'];
        }
        return ['retake', 'toggleLevel', 'deleteRecord'];
      }
      if (stage === 'error') return ['retake', 'mock', 'home'];
      return ['capture'];
    },

    onLoad() {
      this._visible = true;
      this._emit({
        stage: 'ready',
        focusIndex: 0,
        ...this._refreshStats()
      });
    },

    onShow() {
      this._visible = true;
      const stats = this._refreshStats();
      const patch = { ...stats };
      // If a previous result was deleted from the history page, drop stale card
      if (this._state.stage === 'result' && this._state.result && this._state.result.id) {
        const records = storage.getRecords();
        const stillExists = records.some((item) => item.id === this._state.result.id);
        if (!stillExists) {
          patch.stage = 'ready';
          patch.result = null;
          patch.focusIndex = 0;
        }
      }
      this._emit(patch);
    },

    onHide() {
      this._visible = false;
      this._ticket += 1;
      voice.stop();
      if (recognizer && typeof recognizer.releaseCamera === 'function') {
        recognizer.releaseCamera();
      }
      if (this._state.stage === 'capturing' || this._state.stage === 'recognizing') {
        this._emit({
          stage: 'ready',
          stageHint: '',
          stageSubHint: '',
          focusIndex: 0,
          ...this._refreshStats()
        });
      }
    },

    onUnload() {
      this.onHide();
    },

    backToHome() {
      this._ticket += 1;
      voice.stop();
      if (recognizer && typeof recognizer.releaseCamera === 'function') {
        recognizer.releaseCamera();
      }
      this._emit({
        stage: 'ready',
        stageHint: '',
        stageSubHint: '',
        result: null,
        errorTitle: '',
        errorMessage: '',
        errorHint: '',
        focusIndex: 0,
        ...this._refreshStats()
      });
    },

    openHistory() {
      this._ticket += 1;
      voice.stop();
      if (recognizer && typeof recognizer.releaseCamera === 'function') {
        recognizer.releaseCamera();
      }
      navigateToHistory();
    },

    _applyRecognitionResult(parsed, source) {
      if (parsed.level === 'unclear' || parsed.recognized === false) {
        const unclearResult = {
          id: null,
          targetName: parsed.targetName || '未看清目标',
          reading: '',
          level: 'unclear',
          summary: parsed.summary || '画面模糊或反光，请对准表盘重拍',
          tts: parsed.tts || '未看清仪表读数，请调整角度重拍。',
          saved: false,
          saveBadge: '未入台账',
          source,
          timeText: ''
        };
        this._emit({
          stage: 'result',
          stageHint: '',
          stageSubHint: '',
          result: unclearResult,
          focusIndex: 0,
          ...this._refreshStats()
        });
        voice.speak(unclearResult.tts);
        return unclearResult;
      }

      const savedRecord = storage.addRecord({
        targetName: parsed.targetName,
        reading: parsed.reading,
        level: parsed.level,
        summary: parsed.summary,
        tts: parsed.tts,
        source
      });

      const finalResult = {
        ...savedRecord,
        saved: true,
        saveBadge: source === 'mock' ? '模拟样本 · 已存档' : '已自动存档'
      };

      this._emit({
        stage: 'result',
        stageHint: '',
        stageSubHint: '',
        result: finalResult,
        focusIndex: 0,
        ...this._refreshStats()
      });

      voice.speak(finalResult.tts);
      return finalResult;
    },

    _enterError(title, message, hint) {
      voice.stop();
      this._emit({
        stage: 'error',
        stageHint: '',
        stageSubHint: '',
        result: null,
        errorTitle: title || '本次抓拍未完成',
        errorMessage: message || '识别未能完成，请重试',
        errorHint: hint || '单击镜腿重试，或下滑体验模拟样本',
        focusIndex: 0,
        ...this._refreshStats()
      });
    },

    async startCapture() {
      voice.stop();
      if (recognizer && typeof recognizer.releaseCamera === 'function') {
        recognizer.releaseCamera();
      }

      this._ticket += 1;
      const ticket = this._ticket;
      const isStale = () => !this._visible || ticket !== this._ticket;

      // Stage 1: capturing (user should keep head steady)
      this._emit({
        stage: 'capturing',
        stageHint: STAGE_HINTS.capturing,
        stageSubHint: STAGE_HINTS.capturingSub,
        result: null,
        errorTitle: '',
        errorMessage: '',
        errorHint: '',
        focusIndex: 0
      });

      let captureResult;
      try {
        captureResult = await recognizer.capturePhoto({ isCancelled: isStale });
      } catch (err) {
        if (isStale()) return null;
        const code = err && err.code ? err.code : 'CAMERA_ERROR';
        const title = code === 'CAPTURE_TIMEOUT'
          ? '拍照超时'
          : (code === 'CAMERA_UNAVAILABLE' || code === 'CAMERA_DENIED' ? '相机不可用' : '拍照失败');
        const msg = (err && err.message) || '未能拍到清晰画面，请重试';
        const hint = code === 'CAMERA_UNAVAILABLE' || code === 'CAMERA_DENIED'
          ? '可下滑选择「模拟样本体验」完整演示流程'
          : '请保持头部稳定后单击镜腿重拍';
        this._enterError(title, msg, hint);
        return null;
      }

      if (isStale() || !captureResult || captureResult.cancelled) {
        return null;
      }

      // Stage 2: recognizing (user can move naturally while model reads)
      this._emit({
        stage: 'recognizing',
        stageHint: STAGE_HINTS.recognizing,
        stageSubHint: STAGE_HINTS.recognizingSub,
        focusIndex: 0
      });

      let recognizeResult;
      try {
        recognizeResult = await recognizer.recognizeImage(captureResult.imageUrl, {
          isCancelled: isStale
        });
      } catch (err) {
        if (isStale()) return null;
        const code = err && err.code ? err.code : 'RECOGNIZE_ERROR';
        const title = code === 'RECOGNIZE_TIMEOUT' ? '读数超时' : '读数失败';
        const msg = (err && err.message) || '仪表读数未能完成，请重试';
        this._enterError(title, msg, '请重新对准仪表盘单击镜腿抓拍');
        return null;
      }

      if (isStale() || !recognizeResult || recognizeResult.cancelled) {
        return null;
      }

      if (!recognizeResult.ok || recognizeResult.level === 'error') {
        this._enterError(
          '读数解析异常',
          recognizeResult.summary || '返回内容无法解析，请重试',
          '请对准表盘或指示灯后重新抓拍'
        );
        return null;
      }

      return this._applyRecognitionResult(recognizeResult, 'camera');
    },

    async runMockSample(explicitIndex) {
      voice.stop();
      if (recognizer && typeof recognizer.releaseCamera === 'function') {
        recognizer.releaseCamera();
      }

      this._ticket += 1;
      const ticket = this._ticket;
      const isStale = () => !this._visible || ticket !== this._ticket;

      const idx = typeof explicitIndex === 'number'
        ? ((explicitIndex % sampleList.length) + sampleList.length) % sampleList.length
        : this._mockCursor % sampleList.length;
      this._mockCursor = (idx + 1) % sampleList.length;

      const sample = explicitIndex === undefined && sampleList === MOCK_SAMPLES
        ? getMockSample(idx)
        : { ...sampleList[idx] };

      this._emit({
        stage: 'capturing',
        stageHint: STAGE_HINTS.capturing,
        stageSubHint: `模拟样本 ${idx + 1}/${sampleList.length}：${sample.label}`,
        result: null,
        errorTitle: '',
        errorMessage: '',
        errorHint: '',
        focusIndex: 0
      });

      await waitMs(mockDelayMs);
      if (isStale()) return null;

      this._emit({
        stage: 'recognizing',
        stageHint: STAGE_HINTS.recognizing,
        stageSubHint: `正在解析样本：${sample.label}`,
        focusIndex: 0
      });

      await waitMs(mockDelayMs);
      if (isStale()) return null;

      return this._applyRecognitionResult(sample, 'mock');
    },

    toggleCurrentLevel() {
      const current = this._state.result;
      if (this._state.stage !== 'result' || !current || !current.id) return null;
      const updated = storage.toggleRecordLevel(current.id);
      if (!updated) return null;

      const merged = {
        ...updated,
        saved: true,
        saveBadge: updated.level === 'abnormal' ? '已标为异常' : '已标为正常'
      };
      this._emit({
        result: merged,
        ...this._refreshStats()
      });
      voice.speak(merged.tts);
      return merged;
    },

    deleteCurrentRecord() {
      const current = this._state.result;
      voice.stop();
      if (current && current.id) {
        storage.deleteRecord(current.id);
      }
      this.backToHome();
      return true;
    },

    triggerAction(actionId) {
      switch (actionId) {
        case 'capture':
        case 'retake':
          return this.startCapture();
        case 'history':
          this.openHistory();
          return null;
        case 'mock':
          return this.runMockSample();
        case 'cancel':
        case 'home':
          this.backToHome();
          return null;
        case 'toggleLevel':
          return this.toggleCurrentLevel();
        case 'deleteRecord':
          return this.deleteCurrentRecord();
        default:
          return null;
      }
    },

    handleKeyUp(event) {
      const action = normalizeKeyAction(event);
      if (!action) return false;

      const ts = now();
      if (ts - this._lastKeyTime < debounceMs) {
        return false;
      }
      this._lastKeyTime = ts;

      const actions = this.getActionIds();
      if (action === 'up') {
        const nextFocus = Math.max(0, this._state.focusIndex - 1);
        if (nextFocus !== this._state.focusIndex) {
          this._emit({ focusIndex: nextFocus });
        }
        return true;
      }

      if (action === 'down') {
        const nextFocus = Math.min(actions.length - 1, this._state.focusIndex + 1);
        if (nextFocus !== this._state.focusIndex) {
          this._emit({ focusIndex: nextFocus });
        }
        return true;
      }

      if (action === 'confirm') {
        const target = actions[this._state.focusIndex] || actions[0];
        this.triggerAction(target);
        return true;
      }

      if (action === 'back') {
        if (this._state.stage !== 'ready') {
          this.backToHome();
          return true;
        }
        voice.stop();
        return false;
      }

      return false;
    }
  };

  return controller;
}

export function createHistoryController(deps) {
  const {
    storage,
    voice,
    navigateBack = () => {},
    onStateChange = () => {},
    displayLimit = HISTORY_DISPLAY_LIMIT,
    debounceMs = DEFAULT_DEBOUNCE_MS,
    now = () => Date.now()
  } = deps;

  const controller = {
    _lastKeyTime: -Infinity,
    _state: {
      records: [],
      todayCount: 0,
      abnormalCount: 0,
      totalCount: 0,
      focusIndex: 0,
      confirmClear: false,
      confirmFocusIndex: 0,
      activeReadId: '',
      statusTip: '上下滑翻阅，单击朗读详情，双击返回'
    },

    getState() {
      return {
        ...this._state,
        records: this._state.records.map((item) => ({ ...item }))
      };
    },

    _emit(patch) {
      this._state = {
        ...this._state,
        ...patch
      };
      onStateChange(this.getState());
    },

    refresh() {
      const records = storage.getRecords(displayLimit);
      const stats = storage.getTodayStats();
      const maxFocus = records.length > 0 ? records.length : 0;
      const focusIndex = Math.min(this._state.focusIndex, maxFocus);
      this._emit({
        records,
        todayCount: stats.todayCount,
        abnormalCount: stats.abnormalCount,
        totalCount: stats.totalCount,
        focusIndex,
        confirmClear: false,
        confirmFocusIndex: 0,
        statusTip: records.length > 0
          ? '上下滑翻阅，单击朗读详情，双击返回'
          : '暂无巡检记录，双击镜腿返回抓拍'
      });
    },

    onLoad() {
      this.refresh();
    },

    onShow() {
      this.refresh();
    },

    onHide() {
      voice.stop();
    },

    onUnload() {
      voice.stop();
    },

    speakRecordByIndex(index) {
      const item = this._state.records[index];
      if (!item) return false;
      const prefix = item.level === 'abnormal' ? '注意异常：' : '';
      const spoken = `${prefix}${item.timeText} ${item.targetName} ${item.reading}，${item.summary}`;
      this._emit({
        focusIndex: index,
        activeReadId: item.id,
        statusTip: `正在播报：${item.targetName} ${item.reading}`
      });
      voice.speak(spoken);
      return true;
    },

    requestClearAll() {
      if (this._state.records.length === 0) return false;
      voice.stop();
      this._emit({
        confirmClear: true,
        confirmFocusIndex: 0,
        statusTip: '确认清空全部本地巡检记录？'
      });
      return true;
    },

    cancelClearAll() {
      this._emit({
        confirmClear: false,
        confirmFocusIndex: 0,
        statusTip: '已取消清空'
      });
    },

    confirmClearAll() {
      voice.stop();
      storage.clearRecords();
      this._emit({
        records: [],
        todayCount: 0,
        abnormalCount: 0,
        totalCount: 0,
        focusIndex: 0,
        confirmClear: false,
        confirmFocusIndex: 0,
        activeReadId: '',
        statusTip: '已清空全部本地巡检台账'
      });
      return true;
    },

    goBack() {
      voice.stop();
      navigateBack();
    },

    handleKeyUp(event) {
      const action = normalizeKeyAction(event);
      if (!action) return false;

      const ts = now();
      if (ts - this._lastKeyTime < debounceMs) {
        return false;
      }
      this._lastKeyTime = ts;

      if (this._state.confirmClear) {
        if (action === 'up') {
          this._emit({ confirmFocusIndex: 0 });
          return true;
        }
        if (action === 'down') {
          this._emit({ confirmFocusIndex: 1 });
          return true;
        }
        if (action === 'confirm') {
          if (this._state.confirmFocusIndex === 1) {
            this.confirmClearAll();
          } else {
            this.cancelClearAll();
          }
          return true;
        }
        if (action === 'back') {
          this.cancelClearAll();
          return true;
        }
        return false;
      }

      const count = this._state.records.length;
      if (count === 0) {
        if (action === 'back' || action === 'confirm') {
          this.goBack();
          return true;
        }
        return true;
      }

      // Focus indices: 0..count-1 are records, count is [ 清空全部记录 ]
      const maxIndex = count;
      if (action === 'up') {
        const nextFocus = Math.max(0, this._state.focusIndex - 1);
        if (nextFocus !== this._state.focusIndex) {
          this._emit({ focusIndex: nextFocus });
        }
        return true;
      }

      if (action === 'down') {
        const nextFocus = Math.min(maxIndex, this._state.focusIndex + 1);
        if (nextFocus !== this._state.focusIndex) {
          this._emit({ focusIndex: nextFocus });
        }
        return true;
      }

      if (action === 'confirm') {
        if (this._state.focusIndex === maxIndex) {
          this.requestClearAll();
        } else {
          this.speakRecordByIndex(this._state.focusIndex);
        }
        return true;
      }

      if (action === 'back') {
        this.goBack();
        return true;
      }

      return false;
    }
  };

  return controller;
}
