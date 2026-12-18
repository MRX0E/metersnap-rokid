<script def>
{
  "description": "巡检报读主工作台：免手拍照识别工业仪表、水电气表、指示灯与设备铭牌，以单绿光波导高对比 HUD 展示读数与异常告警并自动存档。",
  "navigationBarTitleText": "巡检报读",
  "usingComponents": {},
  "schema": {
    "data": {
      "type": "object",
      "properties": {
        "stage": {
          "type": "string",
          "description": "当前状态：ready / capturing / recognizing / result / error"
        },
        "todayCount": {
          "type": "number",
          "description": "今日已记录巡检条数"
        },
        "abnormalCount": {
          "type": "number",
          "description": "今日异常告警条数"
        }
      }
    }
  }
}
</script>

<script setup>
import wx from 'wx';
import { createStorage } from '../../modules/storage.js';
import { createVoice } from '../../modules/voice.js';
import { createRecognizer } from '../../modules/recognizer.js';
import { createIndexController } from '../../modules/controller.js';

export default {
  data: {
    stage: 'ready',
    stageHint: '',
    stageSubHint: '',
    focusIndex: 0,
    todayCount: 0,
    abnormalCount: 0,
    totalCount: 0,
    mockIndexLabel: '1/3',
    nextMockLabel: '气压表超压异常',
    result: {
      level: 'normal',
      targetName: '',
      reading: '',
      summary: '',
      saveBadge: ''
    },
    errorTitle: '',
    errorMessage: '',
    errorHint: ''
  },

  _ensureController() {
    if (this._controller) return this._controller;
    const storage = createStorage(wx);
    const voice = createVoice({ wx });
    const recognizer = createRecognizer();

    this._controller = createIndexController({
      recognizer,
      storage,
      voice,
      navigateToHistory: () => {
        if (wx && typeof wx.navigateTo === 'function') {
          wx.navigateTo({ url: '/pages/history/index' });
        }
      },
      onStateChange: (nextState) => {
        this.setData(nextState);
      }
    });
    return this._controller;
  },

  onLoad() {
    this._ensureController().onLoad();
  },

  onShow() {
    this._ensureController().onShow();
  },

  onHide() {
    if (this._controller) {
      this._controller.onHide();
    }
  },

  onUnload() {
    if (this._controller) {
      this._controller.onUnload();
    }
  },

  onKeyUp(event) {
    return this._ensureController().handleKeyUp(event);
  },

  onTapCapture() {
    this._ensureController().startCapture();
  },

  onTapHistory() {
    this._ensureController().openHistory();
  },

  onTapMock() {
    this._ensureController().runMockSample();
  },

  onTapCancel() {
    this._ensureController().backToHome();
  },

  onTapHome() {
    this._ensureController().backToHome();
  },

  onTapToggleLevel() {
    this._ensureController().toggleCurrentLevel();
  },

  onTapDeleteRecord() {
    this._ensureController().deleteCurrentRecord();
  }
};
</script>

<page>
  <view class="hud-root">
    <view class="hud-header">
      <text class="hud-brand">巡检报读</text>
      <view class="hud-stats">
        <text class="hud-stat-text">今日已记 {{todayCount}} 条</text>
        <text class="hud-stat-sep">|</text>
        <text ink:if="{{abnormalCount > 0}}" class="hud-stat-alert">异常 {{abnormalCount}}</text>
        <text ink:else class="hud-stat-text">异常 0</text>
      </view>
    </view>

    <view ink:if="{{stage === 'ready'}}" class="stage-body">
      <view class="hero-panel">
        <button
          class="btn-hero {{focusIndex === 0 ? 'btn-focused' : ''}}"
          bindtap="onTapCapture"
        >[ 轻触抓拍读数 ]</button>
        <text class="hero-guide">对准仪表/指示灯/铭牌，单击镜腿抓拍</text>
      </view>

      <view class="action-stack">
        <button
          class="btn-secondary {{focusIndex === 1 ? 'btn-focused' : ''}}"
          bindtap="onTapHistory"
        >[ 查看历史台账 ({{totalCount}}) ]</button>
        <button
          class="btn-secondary {{focusIndex === 2 ? 'btn-focused' : ''}}"
          bindtap="onTapMock"
        >[ 模拟样本体验 {{mockIndexLabel}}: {{nextMockLabel}} ]</button>
      </view>
    </view>

    <view ink:elif="{{stage === 'capturing'}}" class="stage-body stage-center">
      <view class="reticle-box">
        <view class="reticle-row">
          <view class="corner corner-tl"></view>
          <view class="corner corner-tr"></view>
        </view>
        <view class="reticle-center">
          <text class="phase-tag">[ 1/2 抓拍中 ]</text>
          <text class="phase-main">{{stageHint}}</text>
          <text class="phase-sub">{{stageSubHint}}</text>
        </view>
        <view class="reticle-row">
          <view class="corner corner-bl"></view>
          <view class="corner corner-br"></view>
        </view>
      </view>
      <view class="action-stack">
        <button
          class="btn-secondary {{focusIndex === 0 ? 'btn-focused' : ''}}"
          bindtap="onTapCancel"
        >[ 取消本次抓拍 ]</button>
      </view>
    </view>

    <view ink:elif="{{stage === 'recognizing'}}" class="stage-body stage-center">
      <view class="scan-card">
        <text class="phase-tag">[ 2/2 读数中 ]</text>
        <text class="phase-main">{{stageHint}}</text>
        <text class="phase-sub">{{stageSubHint}}</text>
      </view>
      <view class="action-stack">
        <button
          class="btn-secondary {{focusIndex === 0 ? 'btn-focused' : ''}}"
          bindtap="onTapCancel"
        >[ 取消本次读数 ]</button>
      </view>
    </view>

    <view ink:elif="{{stage === 'result'}}" class="stage-body">
      <view class="result-card {{result.level === 'abnormal' ? 'result-card-abnormal' : ''}}">
        <view class="result-line-status">
          <view ink:if="{{result.level === 'abnormal'}}" class="alarm-outer">
            <view class="alarm-inner">
              <text class="alarm-text">[! 异常告警]</text>
            </view>
          </view>
          <view ink:elif="{{result.level === 'unclear'}}" class="badge-unclear">
            <text class="badge-unclear-text">[? 未看清，请重拍]</text>
          </view>
          <view ink:else class="badge-ok">
            <text class="badge-ok-text">[OK 正常]</text>
          </view>
          <text class="save-badge">{{result.saveBadge}}</text>
        </view>

        <text ink:if="{{result.reading}}" class="result-line-reading">{{result.targetName}} {{result.reading}}</text>
        <text ink:else class="result-line-reading">{{result.targetName}}</text>

        <text class="result-line-summary">{{result.summary}}</text>
      </view>

      <view ink:if="{{result.level === 'unclear'}}" class="action-stack">
        <button
          class="btn-primary-sm {{focusIndex === 0 ? 'btn-focused' : ''}}"
          bindtap="onTapCapture"
        >[ 重新抓拍 ]</button>
        <button
          class="btn-secondary {{focusIndex === 1 ? 'btn-focused' : ''}}"
          bindtap="onTapHome"
        >[ 返回首页 ]</button>
      </view>

      <view ink:else class="action-stack">
        <button
          class="btn-primary-sm {{focusIndex === 0 ? 'btn-focused' : ''}}"
          bindtap="onTapCapture"
        >[ 继续拍下一处 ]</button>
        <view class="action-row">
          <button
            class="btn-half btn-half-left {{focusIndex === 1 ? 'btn-focused' : ''}}"
            bindtap="onTapToggleLevel"
          >{{result.level === 'abnormal' ? '[ 改为正常 ]' : '[ 标为异常 ]'}}</button>
          <button
            class="btn-half {{focusIndex === 2 ? 'btn-focused' : ''}}"
            bindtap="onTapDeleteRecord"
          >[ 删除本条 ]</button>
        </view>
      </view>
    </view>

    <view ink:else class="stage-body">
      <view class="error-card">
        <view class="alarm-outer">
          <view class="alarm-inner">
            <text class="alarm-text">[! {{errorTitle}}]</text>
          </view>
        </view>
        <text class="error-msg">{{errorMessage}}</text>
        <text class="error-hint">{{errorHint}}</text>
      </view>
      <view class="action-stack">
        <button
          class="btn-primary-sm {{focusIndex === 0 ? 'btn-focused' : ''}}"
          bindtap="onTapCapture"
        >[ 重新抓拍 ]</button>
        <view class="action-row">
          <button
            class="btn-half btn-half-left {{focusIndex === 1 ? 'btn-focused' : ''}}"
            bindtap="onTapMock"
          >[ 模拟样本体验 ]</button>
          <button
            class="btn-half {{focusIndex === 2 ? 'btn-focused' : ''}}"
            bindtap="onTapHome"
          >[ 返回首页 ]</button>
        </view>
      </view>
    </view>
  </view>
</page>

<style>
.hud-root {
  width: 100%;
  height: 100%;
  background-color: #000000;
  color: #00FF66;
  display: flex;
  flex-direction: column;
  padding: 12px 16px;
}

.hud-header {
  display: flex;
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  padding-bottom: 8px;
  border-bottom: 1px solid #1E5A35;
}

.hud-brand {
  font-size: 16px;
  font-weight: bold;
  color: #00FF66;
}

.hud-stats {
  display: flex;
  flex-direction: row;
  align-items: center;
}

.hud-stat-text {
  font-size: 13px;
  color: #66CC88;
}

.hud-stat-sep {
  font-size: 13px;
  color: #1E5A35;
  margin-left: 6px;
  margin-right: 6px;
}

.hud-stat-alert {
  font-size: 13px;
  font-weight: bold;
  color: #000000;
  background-color: #00FF66;
  padding: 1px 6px;
  border-radius: 3px;
}

.stage-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding-top: 10px;
}

.stage-center {
  justify-content: space-between;
}

.hero-panel {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  margin-bottom: 10px;
}

.btn-hero {
  width: 100%;
  background-color: #000000;
  color: #00FF66;
  border: 2px solid #00FF66;
  border-radius: 6px;
  padding: 18px 12px;
  font-size: 22px;
  font-weight: bold;
  text-align: center;
  margin: 0;
}

.hero-guide {
  margin-top: 10px;
  font-size: 13px;
  color: #66CC88;
  text-align: center;
}

.action-stack {
  display: flex;
  flex-direction: column;
}

.action-row {
  display: flex;
  flex-direction: row;
  margin-top: 8px;
}

.btn-primary-sm {
  width: 100%;
  background-color: #000000;
  color: #00FF66;
  border: 2px solid #00FF66;
  border-radius: 5px;
  padding: 10px 12px;
  font-size: 17px;
  font-weight: bold;
  text-align: center;
  margin: 0;
}

.btn-secondary {
  width: 100%;
  background-color: #000000;
  color: #66CC88;
  border: 1px solid #2A6E43;
  border-radius: 5px;
  padding: 9px 12px;
  font-size: 15px;
  text-align: center;
  margin-top: 8px;
  margin-bottom: 0;
  margin-left: 0;
  margin-right: 0;
}

.btn-half {
  flex: 1;
  background-color: #000000;
  color: #66CC88;
  border: 1px solid #2A6E43;
  border-radius: 5px;
  padding: 9px 8px;
  font-size: 14px;
  text-align: center;
  margin: 0;
}

.btn-half-left {
  margin-right: 8px;
}

.btn-focused {
  background-color: #00FF66;
  color: #000000;
  border: 2px solid #00FF66;
  font-weight: bold;
}

.reticle-box {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 12px;
  border: 1px solid #1E5A35;
  border-radius: 6px;
  margin-bottom: 10px;
}

.reticle-row {
  display: flex;
  flex-direction: row;
  justify-content: space-between;
}

.corner {
  width: 18px;
  height: 18px;
}

.corner-tl {
  border-top: 3px solid #00FF66;
  border-left: 3px solid #00FF66;
}

.corner-tr {
  border-top: 3px solid #00FF66;
  border-right: 3px solid #00FF66;
}

.corner-bl {
  border-bottom: 3px solid #00FF66;
  border-left: 3px solid #00FF66;
}

.corner-br {
  border-bottom: 3px solid #00FF66;
  border-right: 3px solid #00FF66;
}

.reticle-center {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 6px 8px;
}

.scan-card {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border: 2px solid #00FF66;
  border-radius: 6px;
  padding: 16px 12px;
  margin-bottom: 10px;
}

.phase-tag {
  font-size: 13px;
  color: #66CC88;
  margin-bottom: 8px;
}

.phase-main {
  font-size: 19px;
  font-weight: bold;
  color: #00FF66;
  text-align: center;
}

.phase-sub {
  margin-top: 8px;
  font-size: 13px;
  color: #66CC88;
  text-align: center;
}

.result-card {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  border: 1px solid #2A6E43;
  border-radius: 6px;
  padding: 12px 14px;
  margin-bottom: 10px;
}

.result-card-abnormal {
  border: 2px solid #00FF66;
}

.result-line-status {
  display: flex;
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
}

.alarm-outer {
  border: 2px solid #00FF66;
  padding: 2px;
  border-radius: 5px;
}

.alarm-inner {
  background-color: #00FF66;
  padding: 3px 10px;
  border-radius: 3px;
}

.alarm-text {
  font-size: 15px;
  font-weight: bold;
  color: #000000;
}

.badge-ok {
  border: 2px solid #00FF66;
  padding: 3px 10px;
  border-radius: 4px;
}

.badge-ok-text {
  font-size: 15px;
  font-weight: bold;
  color: #00FF66;
}

.badge-unclear {
  border: 1px solid #66CC88;
  padding: 3px 10px;
  border-radius: 4px;
}

.badge-unclear-text {
  font-size: 15px;
  color: #66CC88;
}

.save-badge {
  font-size: 12px;
  color: #66CC88;
}

.result-line-reading {
  font-size: 25px;
  font-weight: bold;
  color: #00FF66;
  margin-top: 8px;
  margin-bottom: 6px;
}

.result-line-summary {
  font-size: 15px;
  color: #66CC88;
}

.error-card {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: flex-start;
  border: 1px solid #2A6E43;
  border-radius: 6px;
  padding: 12px 14px;
  margin-bottom: 10px;
}

.error-msg {
  margin-top: 10px;
  font-size: 17px;
  font-weight: bold;
  color: #00FF66;
}

.error-hint {
  margin-top: 6px;
  font-size: 13px;
  color: #66CC88;
}
</style>
