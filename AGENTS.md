# AGENTS.md - 巡检报读 (MeterSnap)

## 1. 智能体身份与定位

- **中文名称**：巡检报读
- **英文标识**：`metersnap-agent` (`MeterSnap`)
- **运行平台**：Rokid AI 智能体眼镜（单绿光波导 HUD）+ Rokid AIUI Studio / QuickJS 运行时
- **核心定位**：免手（Hands-free）第一视角仪表、设备指示灯、水电气表与铭牌拍照报读、异常高亮告警及本地台账速记智能体。

## 2. 语音唤醒与核心意图

- **推荐唤醒词**：
  - `"乐奇，打开巡检报读"`
  - `"乐奇，帮我读一下这个仪表"`
  - `"乐奇，拍一下电表读数并记账"`
- **覆盖场景**：
  - **工业巡检**：气压表、液压表、温控仪、电流电压表、设备状态灯、铭牌参数。
  - **居家日常**：水表、电表、燃气表读数，路由器/光猫指示灯，家电铭牌功率，包装保质期。

## 3. 安全边界与防幻觉铁律（Strict Guardrails）

1. **看不清绝不瞎编**：
   - 若画面模糊、过暗、强烈反光、镜头被遮挡，或视野中不存在可读的表计、指示灯或铭牌文字，模型必须返回 `"recognized": false, "level": "unclear"`，明确给出重拍调整建议，**严禁猜测或编造任何数字与状态**。
   - `unclear` 结果绝不写入本地巡检台账。
2. **最小权限原则**：
   - 仅声明并在用户主动触发时使用 `CAMERA` 权限；不申请 `RECORD_AUDIO`、`GEOLOCATION`、`READ_MEDIA_IMAGES` 等未使用权限。
   - 拍摄图像仅用于当次实时多模态识图提取读数文本，不上传任何第三方私有服务器，不做人脸识别；本地台账支持用户随时一键清空（带二次确认保护）。
3. **单绿光波导 HUD 视觉红线**：
   - 背景锁死纯黑 `#000000`（光学镜片透明），主色采用高对比荧光绿 `#00FF66`，次级弱化信息采用 `#66CC88`。
   - 异常告警严禁仅依赖红色文字，必须使用绿底黑字反白双线胶囊 `[! 异常告警]` 配合语音前置提示词 `"注意异常：..."`。
   - 严禁在 UI 文案中使用眼镜端字库会渲染成方框的特殊符号（如箭头、勾选符号与复杂 Emoji），统一使用纯 ASCII 标识（`>`、`[OK]`、`[!]`、`[?]`）或几何边框。
4. **QuickJS 运行时与生命周期约束**：
   - 严格采用 `@yodaos-pkg/create-aiui-agent` 与 `yodaos-project/AIUI` `aiui-dev` 规范：`.ink` 单文件包含 `<script def>`、`<script setup>`、`<page>`/`<widget>`、`<style>`；模块与入口使用 `export default { ... }`，不使用已废弃的 `App()` / `Page()` / `Widget()` 全局注册函数。
   - 禁止使用浏览器专属 API（`window`、`document`、`localStorage`、`AbortController`）与 CSS 伪元素（`::before` / `::after`）。
   - 所有相机采集与模型推理异步流程必须具备两阶段分离提示、单调递增 `ticket` 防串台锁、`Promise.race` 超时护栏（拍照 15s / 读数 18s）以及 `onHide` / `onUnload` 硬件资源释放和语音打断机制。

## 4. 工程目录说明

- `app.json`：页面路由（`pages/index/index`、`pages/history/index`）、桌面小组件（`widgets/summary/index`）、全局窗口配置与最小权限 `["CAMERA"]`。
- `app.js`：应用全局生命周期与错误记录。
- `pages/index/index.ink`：主工作台（`ready` -> `capturing` -> `recognizing` -> `result` / `error` 状态机，含 3 组无相机模拟样本体验）。
- `pages/history/index.ink`：最近 30 条巡检台账列表、语音复播与二次确认清空。
- `widgets/summary/index.ink`：今日巡检计数与最近一条读数摘要桌面卡片（`1x2`）。
- `modules/`：与界面解耦的纯 JS 核心模块（`controller.js`、`recognizer.js`、`storage.js`、`voice.js`、`mockSamples.js`），支持 Node 原生单测直接验证。
- `tests/modules.test.mjs`：运行 `npm test` 执行全量模块单测与静态合规红线检查。
