<script def>
{
  "family": "1x2",
  "description": "巡检报读桌面小卡片：展示今日巡检次数、异常项计数与最近一条读数摘要。",
  "usingComponents": {},
  "schema": {
    "data": {
      "type": "object",
      "properties": {
        "todayCount": {
          "type": "number",
          "description": "今日巡检次数"
        },
        "abnormalCount": {
          "type": "number",
          "description": "今日异常项数"
        },
        "latestLine": {
          "type": "string",
          "description": "最近一条读数摘要"
        }
      }
    }
  }
}
</script>

<script setup>
import wx from 'wx';
import { createStorage } from '../../modules/storage.js';

export default {
  data: {
    todayCount: 0,
    abnormalCount: 0,
    hasLatest: false,
    latestAbnormal: false,
    latestTime: '',
    latestLine: '等待首次巡检，抬眼轻触即报读',
    latestSummary: ''
  },

  _refreshWidget() {
    const storage = createStorage(wx);
    const stats = storage.getTodayStats();
    const latest = stats.latestRecord;

    if (latest) {
      this.setData({
        todayCount: stats.todayCount,
        abnormalCount: stats.abnormalCount,
        hasLatest: true,
        latestAbnormal: latest.level === 'abnormal',
        latestTime: latest.timeText,
        latestLine: `${latest.targetName} ${latest.reading}`.trim(),
        latestSummary: latest.summary
      });
    } else {
      this.setData({
        todayCount: stats.todayCount,
        abnormalCount: stats.abnormalCount,
        hasLatest: false,
        latestAbnormal: false,
        latestTime: '',
        latestLine: '等待首次巡检，抬眼轻触即报读',
        latestSummary: ''
      });
    }
  },

  onCreate() {
    this._refreshWidget();
  },

  onAttach() {
    this._refreshWidget();
  },

  onDetach() {
    // No background timers held by widget
  },

  onDestroy() {
    // Cleanup complete
  },

  onTapWidget() {
    if (wx && typeof wx.navigateTo === 'function') {
      wx.navigateTo({ url: '/pages/index/index' });
    }
  }
};
</script>

<widget>
  <view class="widget-card" bindtap="onTapWidget">
    <view class="widget-top">
      <text class="widget-title">巡检报读</text>
      <text class="widget-metrics">今日巡检 {{todayCount}} 次 | 异常 {{abnormalCount}} 项</text>
    </view>

    <view ink:if="{{hasLatest}}" class="widget-latest">
      <view class="widget-latest-row">
        <view ink:if="{{latestAbnormal}}" class="w-tag-abnormal">
          <text class="w-tag-abnormal-text">[! 异常]</text>
        </view>
        <view ink:else class="w-tag-ok">
          <text class="w-tag-ok-text">[OK]</text>
        </view>
        <text class="widget-reading">{{latestLine}}</text>
        <text class="widget-time">{{latestTime}}</text>
      </view>
      <text class="widget-summary">{{latestSummary}}</text>
    </view>

    <view ink:else class="widget-empty">
      <text class="widget-empty-text">{{latestLine}}</text>
    </view>
  </view>
</widget>

<style>
.widget-card {
  width: 100%;
  height: 100%;
  background-color: #000000;
  color: #00FF66;
  border: 1px solid #00FF66;
  border-radius: 6px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.widget-top {
  display: flex;
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  padding-bottom: 6px;
  border-bottom: 1px solid #1E5A35;
}

.widget-title {
  font-size: 14px;
  font-weight: bold;
  color: #00FF66;
}

.widget-metrics {
  font-size: 12px;
  color: #66CC88;
}

.widget-latest {
  display: flex;
  flex-direction: column;
  padding-top: 6px;
}

.widget-latest-row {
  display: flex;
  flex-direction: row;
  align-items: center;
}

.w-tag-abnormal {
  background-color: #00FF66;
  border: 1px solid #00FF66;
  padding: 1px 5px;
  border-radius: 3px;
  margin-right: 6px;
}

.w-tag-abnormal-text {
  font-size: 11px;
  font-weight: bold;
  color: #000000;
}

.w-tag-ok {
  border: 1px solid #66CC88;
  padding: 1px 5px;
  border-radius: 3px;
  margin-right: 6px;
}

.w-tag-ok-text {
  font-size: 11px;
  color: #66CC88;
}

.widget-reading {
  flex: 1;
  font-size: 15px;
  font-weight: bold;
  color: #00FF66;
}

.widget-time {
  font-size: 11px;
  color: #66CC88;
}

.widget-summary {
  margin-top: 4px;
  font-size: 12px;
  color: #66CC88;
}

.widget-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.widget-empty-text {
  font-size: 13px;
  color: #66CC88;
}
</style>
