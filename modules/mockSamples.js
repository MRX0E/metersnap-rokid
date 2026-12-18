export const MOCK_SAMPLES = Object.freeze([
  Object.freeze({
    id: 'mock-pressure-abnormal',
    label: '气压表超压异常',
    recognized: true,
    targetName: '主气路压力表',
    reading: '0.92 MPa',
    level: 'abnormal',
    summary: '超绿区上限0.80，建议排查减压阀',
    tts: '注意异常：主气路压力零点九二兆帕，超出绿区上限，已自动存档。'
  }),
  Object.freeze({
    id: 'mock-temp-normal',
    label: '温控表运行正常',
    recognized: true,
    targetName: '主轴温控表',
    reading: '68.5 °C',
    level: 'normal',
    summary: '位于标准区间55-75°C，运行正常',
    tts: '主轴温控六十八点五摄氏度，处于正常区间，已自动存档。'
  }),
  Object.freeze({
    id: 'mock-electric-normal',
    label: '家用电表读数',
    recognized: true,
    targetName: '家用单相电表',
    reading: '1248.6 kWh',
    level: 'normal',
    summary: '表计读数清晰，电源指示灯正常',
    tts: '家用单相电表一千二百四十八点六度，状态正常，已自动存档。'
  })
]);

export function getMockSample(index = 0) {
  const count = MOCK_SAMPLES.length;
  const safeIndex = ((Number(index) || 0) % count + count) % count;
  return { ...MOCK_SAMPLES[safeIndex] };
}

export function getMockSampleCount() {
  return MOCK_SAMPLES.length;
}
