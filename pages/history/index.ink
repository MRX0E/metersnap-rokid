<script def>
{
  "description": "巡检台账历史页：展示最近 30 条本地仪表报读与异常告警记录，支持镜腿上下滑翻阅、单击复播与二次确认清空。",
  "navigationBarTitleText": "巡检台账",
  "usingComponents": {},
  "schema": {
    "data": {
      "type": "object",
      "properties": {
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
import { createHistoryController } from '../../modules/controller.js';

export default {
  data: {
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

  _ensureController() {
    if (this._controller) return this._controller;
    const storage = createStorage(wx);
    const voice = createVoice({ wx });

    this._controller = createHistoryController({
      storage,
      voice,
      navigateBack: () => {
        if (wx && typeof wx.navigateBack === 'function') {
          wx.navigateBack({ delta: 1 });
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

  onTapRecord(event) {
    const dataset = (event && event.currentTarget && event.currentTarget.dataset) || {};
    const index = Number(dataset.index);
    if (!Number.isNaN(index)) {
      this._ensureController().speakRecordByIndex(index);
    }
  },

  onTapRequestClear() {
    this._ensureController().requestClearAll();
  },

  onTapCancelClear() {
    this._ensureController().cancelClearAll();
  },

  onTapConfirmClear() {
    this._ensureController().confirmClearAll();
  },

  onTapBack() {
    this._ensureController().goBack();
  }
};
</script>

<page>
  <view class="history-root">
    <view class="history-header">
      <text class="history-title">巡检台账 ({{records.length}})</text>
      <view class="history-stats">
        <text class="stat-text">今日 {{todayCount}}</text>
        <text class="stat-sep">|</text>
        <text ink:if="{{abnormalCount > 0}}" class="stat-alert">异常 {{abnormalCount}}</text>
        <text ink:else class="stat-text">异常 0</text>
      </view>
    </view>

    <view ink:if="{{confirmClear}}" class="confirm-box">
      <view class="alarm-outer">
        <view class="alarm-inner">
          <text class="alarm-text">[! 确认清空全部记录]</text>
        </view>
      </view>
      <text class="confirm-desc">本地共 {{totalCount}} 条巡检台账，清空后不可恢复。</text>
      <view class="confirm-actions">
        <button
          class="btn-action {{confirmFocusIndex === 0 ? 'btn-focused' : ''}}"
          bindtap="onTapCancelClear"
        >[ 取消 ]</button>
        <button
          class="btn-action btn-danger {{confirmFocusIndex === 1 ? 'btn-focused' : ''}}"
          bindtap="onTapConfirmClear"
        >[ 确认清空全部 ]</button>
      </view>
    </view>

    <view ink:elif="{{records.length === 0}}" class="empty-box">
      <text class="empty-title">[ 暂无本地巡检记录 ]</text>
      <text class="empty-desc">返回首屏单击镜腿抓拍仪表，或运行模拟样本即可自动存档</text>
      <button class="btn-action btn-focused" bindtap="onTapBack">[ 返回首屏 ]</button>
    </view>

    <view ink:else class="list-wrap">
      <scroll-view class="record-scroll" scroll-y="true">
        <view
          ink:for="{{records}}"
          ink:for-item="item"
          ink:for-index="idx"
          class="record-item {{focusIndex === idx ? 'record-item-focused' : ''}}"
          bindtap="onTapRecord"
          data-index="{{idx}}"
        >
          <view class="record-top">
            <text class="record-cursor">{{focusIndex === idx ? '>' : ' '}}</text>
            <text class="record-time">{{item.timeText}}</text>
            <view ink:if="{{item.level === 'abnormal'}}" class="tag-abnormal">
              <text class="tag-abnormal-text">[!]</text>
            </view>
            <view ink:else class="tag-ok">
              <text class="tag-ok-text">[OK]</text>
            </view>
            <text class="record-reading">{{item.targetName}} {{item.reading}}</text>
          </view>
          <text class="record-summary">{{item.summary}}</text>
        </view>
      </scroll-view>

      <view class="history-footer">
        <text class="footer-tip">{{statusTip}}</text>
        <view class="footer-actions">
          <button
            class="btn-footer btn-footer-left {{focusIndex === records.length ? 'btn-focused' : ''}}"
            bindtap="onTapRequestClear"
          >[ 清空全部记录 ]</button>
          <button class="btn-footer" bindtap="onTapBack">[ 返回 ]</button>
        </view>
      </view>
    </view>
  </view>
</page>

<style>
.history-root {
  width: 100%;
  height: 100%;
  background-color: #000000;
  color: #00FF66;
  display: flex;
  flex-direction: column;
  padding: 12px 16px;
}

.history-header {
  display: flex;
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  padding-bottom: 8px;
  border-bottom: 1px solid #1E5A35;
}

.history-title {
  font-size: 16px;
  font-weight: bold;
  color: #00FF66;
}

.history-stats {
  display: flex;
  flex-direction: row;
  align-items: center;
}

.stat-text {
  font-size: 13px;
  color: #66CC88;
}

.stat-sep {
  font-size: 13px;
  color: #1E5A35;
  margin-left: 6px;
  margin-right: 6px;
}

.stat-alert {
  font-size: 13px;
  font-weight: bold;
  color: #000000;
  background-color: #00FF66;
  padding: 1px 6px;
  border-radius: 3px;
}

.list-wrap {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding-top: 8px;
}

.record-scroll {
  flex: 1;
  width: 100%;
}

.record-item {
  display: flex;
  flex-direction: column;
  border: 1px solid #1E5A35;
  border-radius: 5px;
  padding: 7px 10px;
  margin-bottom: 7px;
  background-color: #000000;
}

.record-item-focused {
  border: 2px solid #00FF66;
}

.record-top {
  display: flex;
  flex-direction: row;
  align-items: center;
}

.record-cursor {
  width: 12px;
  font-size: 14px;
  font-weight: bold;
  color: #00FF66;
}

.record-time {
  font-size: 13px;
  color: #66CC88;
  margin-right: 6px;
}

.tag-abnormal {
  background-color: #00FF66;
  border: 1px solid #00FF66;
  padding: 1px 5px;
  border-radius: 3px;
  margin-right: 6px;
}

.tag-abnormal-text {
  font-size: 12px;
  font-weight: bold;
  color: #000000;
}

.tag-ok {
  border: 1px solid #66CC88;
  padding: 1px 5px;
  border-radius: 3px;
  margin-right: 6px;
}

.tag-ok-text {
  font-size: 12px;
  color: #66CC88;
}

.record-reading {
  flex: 1;
  font-size: 15px;
  font-weight: bold;
  color: #00FF66;
}

.record-summary {
  margin-top: 4px;
  padding-left: 12px;
  font-size: 12px;
  color: #66CC88;
}

.history-footer {
  padding-top: 6px;
  border-top: 1px solid #1E5A35;
  display: flex;
  flex-direction: column;
}

.footer-tip {
  font-size: 12px;
  color: #66CC88;
  margin-bottom: 6px;
}

.footer-actions {
  display: flex;
  flex-direction: row;
}

.btn-footer {
  flex: 1;
  background-color: #000000;
  color: #66CC88;
  border: 1px solid #2A6E43;
  border-radius: 5px;
  padding: 7px 8px;
  font-size: 14px;
  text-align: center;
  margin: 0;
}

.btn-footer-left {
  margin-right: 8px;
}

.confirm-box {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  padding: 12px;
}

.alarm-outer {
  border: 2px solid #00FF66;
  padding: 2px;
  border-radius: 5px;
}

.alarm-inner {
  background-color: #00FF66;
  padding: 4px 12px;
  border-radius: 3px;
}

.alarm-text {
  font-size: 16px;
  font-weight: bold;
  color: #000000;
}

.confirm-desc {
  margin-top: 14px;
  margin-bottom: 18px;
  font-size: 14px;
  color: #66CC88;
  text-align: center;
}

.confirm-actions {
  width: 100%;
  display: flex;
  flex-direction: column;
}

.empty-box {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  padding: 16px;
}

.empty-title {
  font-size: 18px;
  font-weight: bold;
  color: #00FF66;
}

.empty-desc {
  margin-top: 10px;
  margin-bottom: 18px;
  font-size: 13px;
  color: #66CC88;
  text-align: center;
}

.btn-action {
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

.btn-danger {
  border: 1px solid #00FF66;
  color: #00FF66;
}

.btn-focused {
  background-color: #00FF66;
  color: #000000;
  border: 2px solid #00FF66;
  font-weight: bold;
}
</style>
