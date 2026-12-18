export default {
  globalData: {
    appName: '巡检报读',
    appId: 'metersnap-agent',
    version: '1.0.0',
    launchOptions: null,
    lastShowOptions: null,
    lastError: ''
  },

  onLaunch(options) {
    this.globalData.launchOptions = options || {};
  },

  onShow(options) {
    this.globalData.lastShowOptions = options || {};
  },

  onHide() {
    // Keep app-level hide hook lightweight for QuickJS runtime.
  },

  onError(err) {
    if (typeof err === 'string') {
      this.globalData.lastError = err;
    } else if (err && typeof err.message === 'string') {
      this.globalData.lastError = err.message;
    } else {
      this.globalData.lastError = 'Runtime error';
    }
  }
};
