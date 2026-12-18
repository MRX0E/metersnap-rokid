import { clampTtsText } from './voice.js';

export const STORAGE_KEY = 'metersnap_records_v1';
export const MAX_RECORDS = 50;
export const HISTORY_DISPLAY_LIMIT = 30;
const ABNORMAL_PREFIX = '注意异常：';

function pad2(num) {
  return num < 10 ? `0${num}` : `${num}`;
}

export function formatLocalDateKey(timestamp) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    const fallback = new Date();
    return `${fallback.getFullYear()}-${pad2(fallback.getMonth() + 1)}-${pad2(fallback.getDate())}`;
  }
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function formatHHmm(timestamp) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return '00:00';
  }
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function resolveWxApi(wxApi) {
  if (wxApi) return wxApi;
  if (typeof globalThis !== 'undefined' && globalThis.wx) {
    return globalThis.wx;
  }
  return null;
}

function buildRecordTts(targetName, reading, level, existingTts) {
  let base = typeof existingTts === 'string' ? existingTts.trim() : '';
  if (!base) {
    const label = [targetName, reading].filter(Boolean).join(' ');
    base = level === 'abnormal'
      ? `${ABNORMAL_PREFIX}${label}，存在异常，已存档。`
      : `${label}，状态正常，已存档。`;
  }
  if (level === 'abnormal') {
    if (!base.startsWith('注意异常')) {
      base = `${ABNORMAL_PREFIX}${base}`;
    }
  } else if (base.startsWith(ABNORMAL_PREFIX)) {
    base = base.slice(ABNORMAL_PREFIX.length);
  } else if (base.startsWith('注意异常:')) {
    base = base.slice('注意异常:'.length);
  }
  return clampTtsText(base, 35);
}

function normalizeStoredRecord(raw, fallbackTs, seq) {
  if (!raw || typeof raw !== 'object') return null;
  const level = raw.level === 'abnormal' ? 'abnormal' : raw.level === 'normal' ? 'normal' : null;
  if (!level) return null;

  const createdAt = typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt)
    ? raw.createdAt
    : fallbackTs;
  const targetName = typeof raw.targetName === 'string' && raw.targetName.trim()
    ? raw.targetName.trim()
    : '现场设备';
  const reading = typeof raw.reading === 'string' ? raw.reading.trim() : '';
  const summary = typeof raw.summary === 'string' && raw.summary.trim()
    ? raw.summary.trim()
    : (level === 'abnormal' ? '状态异常，请人工复核' : '状态正常');

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `ms_${createdAt}_${seq}`,
    targetName,
    reading,
    level,
    summary,
    tts: buildRecordTts(targetName, reading, level, raw.tts),
    createdAt,
    dateKey: typeof raw.dateKey === 'string' && raw.dateKey.trim()
      ? raw.dateKey.trim()
      : formatLocalDateKey(createdAt),
    timeText: typeof raw.timeText === 'string' && raw.timeText.trim()
      ? raw.timeText.trim()
      : formatHHmm(createdAt),
    source: raw.source === 'mock' ? 'mock' : 'camera',
    manualOverride: Boolean(raw.manualOverride)
  };
}

export function createStorage(wxApi, options = {}) {
  const storageKey = options.storageKey || STORAGE_KEY;
  const maxRecords = typeof options.maxRecords === 'number' && options.maxRecords > 0
    ? Math.floor(options.maxRecords)
    : MAX_RECORDS;
  const now = typeof options.now === 'function' ? options.now : () => Date.now();

  let memoryRecords = [];
  let degraded = false;
  let seqCounter = 0;

  function readAllInternal() {
    const api = resolveWxApi(wxApi);
    if (!degraded && api && typeof api.getStorageSync === 'function') {
      try {
        const raw = api.getStorageSync(storageKey);
        if (raw === undefined || raw === null || raw === '') {
          memoryRecords = [];
          return [];
        }
        let parsed = raw;
        if (typeof raw === 'string') {
          parsed = JSON.parse(raw);
        }
        if (Array.isArray(parsed)) {
          const ts = now();
          const cleaned = [];
          for (let i = 0; i < parsed.length && cleaned.length < maxRecords; i += 1) {
            const item = normalizeStoredRecord(parsed[i], ts, i);
            if (item) cleaned.push(item);
          }
          memoryRecords = cleaned;
          return cleaned.map((item) => ({ ...item }));
        }
      } catch (_err) {
        degraded = true;
      }
    } else if (!api || typeof api.getStorageSync !== 'function') {
      degraded = true;
    }
    return memoryRecords.slice(0, maxRecords).map((item) => ({ ...item }));
  }

  function writeAllInternal(records) {
    const trimmed = records.slice(0, maxRecords).map((item) => ({ ...item }));
    memoryRecords = trimmed;
    const api = resolveWxApi(wxApi);
    if (api && typeof api.setStorageSync === 'function') {
      try {
        api.setStorageSync(storageKey, trimmed);
      } catch (_err) {
        degraded = true;
      }
    } else {
      degraded = true;
    }
    return trimmed;
  }

  function getRecords(limit) {
    const all = readAllInternal();
    if (typeof limit === 'number' && limit >= 0) {
      return all.slice(0, Math.floor(limit));
    }
    return all;
  }

  function addRecord(input) {
    if (!input || typeof input !== 'object') return null;
    if (input.level === 'unclear' || input.recognized === false) {
      return null;
    }
    const ts = typeof input.createdAt === 'number' && Number.isFinite(input.createdAt)
      ? input.createdAt
      : now();
    seqCounter += 1;
    const normalized = normalizeStoredRecord(
      {
        ...input,
        id: input.id || `ms_${ts}_${seqCounter}`,
        createdAt: ts,
        dateKey: formatLocalDateKey(ts),
        timeText: formatHHmm(ts)
      },
      ts,
      seqCounter
    );
    if (!normalized) return null;

    const existing = readAllInternal();
    const updated = [normalized, ...existing.filter((item) => item.id !== normalized.id)];
    writeAllInternal(updated);
    return { ...normalized };
  }

  function toggleRecordLevel(id) {
    if (!id) return null;
    const existing = readAllInternal();
    let updatedItem = null;
    const nextList = existing.map((item) => {
      if (item.id !== id) return item;
      const nextLevel = item.level === 'abnormal' ? 'normal' : 'abnormal';
      const nextSummary = nextLevel === 'abnormal'
        ? (item.summary.includes('人工') ? item.summary : `人工标异常：${item.summary}`).slice(0, 22)
        : (item.summary.startsWith('人工标异常：')
          ? item.summary.slice('人工标异常：'.length)
          : item.summary);
      updatedItem = {
        ...item,
        level: nextLevel,
        summary: nextSummary || (nextLevel === 'abnormal' ? '人工标记为异常' : '人工复核正常'),
        tts: buildRecordTts(item.targetName, item.reading, nextLevel, ''),
        manualOverride: true
      };
      return updatedItem;
    });

    if (!updatedItem) return null;
    writeAllInternal(nextList);
    return { ...updatedItem };
  }

  function deleteRecord(id) {
    if (!id) return false;
    const existing = readAllInternal();
    const nextList = existing.filter((item) => item.id !== id);
    if (nextList.length === existing.length) return false;
    writeAllInternal(nextList);
    return true;
  }

  function clearRecords() {
    writeAllInternal([]);
    return true;
  }

  function getTodayStats(referenceTime) {
    const records = readAllInternal();
    const todayKey = formatLocalDateKey(
      typeof referenceTime === 'number' && Number.isFinite(referenceTime) ? referenceTime : now()
    );
    let todayCount = 0;
    let abnormalCount = 0;
    for (let i = 0; i < records.length; i += 1) {
      const item = records[i];
      if (item.dateKey === todayKey) {
        todayCount += 1;
        if (item.level === 'abnormal') {
          abnormalCount += 1;
        }
      }
    }
    return {
      todayKey,
      todayCount,
      abnormalCount,
      totalCount: records.length,
      latestRecord: records.length > 0 ? { ...records[0] } : null
    };
  }

  function isDegraded() {
    return degraded;
  }

  return {
    getRecords,
    addRecord,
    toggleRecordLevel,
    deleteRecord,
    clearRecords,
    getTodayStats,
    isDegraded
  };
}
