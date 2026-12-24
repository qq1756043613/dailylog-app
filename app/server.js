'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');

const APP_DIR = __dirname;
const ROOT_DIR = path.resolve(APP_DIR, '..');
const RECORDS_DIR = path.join(ROOT_DIR, 'records');
const FOLLOWUPS_PATH = path.join(RECORDS_DIR, 'followups.md');
const SUMMARIES_DIR = path.join(RECORDS_DIR, 'summaries');
const PLANS_DIR = path.join(RECORDS_DIR, 'plans');
const PROJECTS_PATH = path.join(RECORDS_DIR, 'projects.md');
const PUBLIC_DIR = path.join(APP_DIR, 'public');
const CONFIG_PATH = path.join(ROOT_DIR, 'config.json');
const PORT = Number(process.env.DAILYLOG_PORT || 37215);
const HOST = '127.0.0.1';

const DEFAULT_AI_PROMPT = `下面是我最近的日常流水记录，请你帮我做一份清晰、实用的复盘总结：
1. **核心进展归类**：按主题或标签整理我完成的主要事项
2. **时间与精力分布**：简要总结我把精力主要投入在了哪些方向
3. **亮点与待跟进**：提炼值得肯定的推进，以及后续需要继续跟进的事项
4. **明日轻量建议**：给出 1~3 条具体、好落地的下一步建议

---
{{records}}`;

const DEFAULT_CONFIG = {
  theme: 'light',
  aiPromptTemplate: DEFAULT_AI_PROMPT,
  quickTags: ['求职', '工作', '学习', '生活', '复盘'],
  githubSync: {
    remoteUrl: '',
    branch: 'main',
    autoSyncOnStart: true,
    autoSyncOnChange: false,
    lastSyncAt: '',
    lastSyncMessage: ''
  }
};

function ensureDirs() {
  fs.mkdirSync(RECORDS_DIR, { recursive: true });
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function getLocalDateStr(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function getLocalTimeStr(d = new Date()) {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function isValidDateStr(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function isValidTimeStr(s) {
  return typeof s === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
}

function atomicWriteFile(filePath, content) {
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  try {
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    fs.writeFileSync(filePath, content, 'utf8');
    try { fs.unlinkSync(tmpPath); } catch (_) {}
  }
}

function readConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
      return {
        ...DEFAULT_CONFIG,
        ...parsed,
        quickTags: Array.isArray(parsed.quickTags) ? parsed.quickTags : DEFAULT_CONFIG.quickTags,
        githubSync: {
          ...DEFAULT_CONFIG.githubSync,
          ...(parsed.githubSync && typeof parsed.githubSync === 'object' ? parsed.githubSync : {})
        }
      };
    }
  } catch (_) {}
  return {
    ...DEFAULT_CONFIG,
    githubSync: { ...DEFAULT_CONFIG.githubSync }
  };
}

function writeConfig(nextConfig) {
  const prev = readConfig();
  const merged = {
    ...prev,
    ...nextConfig,
    githubSync: {
      ...prev.githubSync,
      ...(nextConfig && nextConfig.githubSync && typeof nextConfig.githubSync === 'object'
        ? nextConfig.githubSync
        : {})
    }
  };
  if (merged.theme !== 'light' && merged.theme !== 'dark') {
    merged.theme = 'light';
  }
  if (typeof merged.aiPromptTemplate !== 'string' || !merged.aiPromptTemplate.trim()) {
    merged.aiPromptTemplate = DEFAULT_AI_PROMPT;
  }
  if (!Array.isArray(merged.quickTags)) {
    merged.quickTags = DEFAULT_CONFIG.quickTags;
  } else {
    merged.quickTags = Array.from(
      new Set(
        merged.quickTags
          .map(t => String(t).trim().replace(/^#/, ''))
          .filter(t => t.length > 0 && t.length <= 24)
      )
    ).slice(0, 20);
  }
  merged.githubSync.remoteUrl = String(merged.githubSync.remoteUrl || '').trim();
  merged.githubSync.branch = String(merged.githubSync.branch || 'main').trim() || 'main';
  merged.githubSync.autoSyncOnStart = Boolean(merged.githubSync.autoSyncOnStart);
  merged.githubSync.autoSyncOnChange = Boolean(merged.githubSync.autoSyncOnChange);
  atomicWriteFile(CONFIG_PATH, JSON.stringify(merged, null, 2) + '\n');
  return merged;
}

const TAG_REGEX = /(?:^|[\s,.;:!?，。；：！？(（\[【])#([\p{L}\p{N}_\-]{1,24})/gu;

function extractTags(text) {
  if (!text) return [];
  const tags = [];
  const seen = new Set();
  TAG_REGEX.lastIndex = 0;
  let match;
  while ((match = TAG_REGEX.exec(text)) !== null) {
    const tag = match[1];
    if (!seen.has(tag)) {
      seen.add(tag);
      tags.push(tag);
    }
  }
  return tags;
}

function getDayFilePath(dateStr) {
  return path.join(RECORDS_DIR, `${dateStr}.md`);
}

const FREE_NOTES_HEADING = '## 自由补记（待整理）';
const UNDATED_HEADING = '## 今日其他';
const FREE_NOTES_HEADER_RE = /^##\s*(?:自由补记(?:[（(]待整理[）)])?|待整理(?:补记|随记)?)\s*$/;
const UNDATED_HEADER_RE = /^##\s*(?:今日其他|未定时(?:事项)?|其他事项)\s*$/;

function parseDayMarkdown(content) {
  const lines = String(content || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const entries = [];
  const undated = [];
  const freeNotes = [];

  let section = 'timeline'; // 'timeline' | 'undated' | 'freenotes'
  let current = null;

  const entryStartRe = /^- (?:\*\*)?(\d{1,2}:\d{2})(?::\d{2})?(?:\*\*)?(?:\s+(.*))?$/;
  const bulletStartRe = /^- (.*)$/;
  const recordedPrefixRe = /^(?:\*|\_)?[（(](?:(\d{1,2}:\d{2})\s*补记|补记于\s*(\d{1,2}:\d{2}))[）)](?:\*|\_)?\s*(.*)$/;

  const flushCurrent = () => {
    if (!current) return;
    const text = current.lines.join('\n').replace(/\n+$/, '');
    if (current.kind === 'timeline') {
      entries.push({
        time: current.time,
        text,
        tags: extractTags(text)
      });
    } else if (current.kind === 'undated') {
      if (text.trim()) {
        undated.push({
          text,
          tags: extractTags(text)
        });
      }
    } else if (current.kind === 'freenotes') {
      if (text.trim()) {
        freeNotes.push({
          recordedAt: current.recordedAt || '',
          text,
          tags: extractTags(text)
        });
      }
    }
    current = null;
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (FREE_NOTES_HEADER_RE.test(trimmed)) {
      flushCurrent();
      section = 'freenotes';
      continue;
    }
    if (UNDATED_HEADER_RE.test(trimmed)) {
      flushCurrent();
      section = 'undated';
      continue;
    }
    if (line.startsWith('# ')) {
      flushCurrent();
      section = 'timeline';
      continue;
    }

    if (section === 'timeline') {
      const match = entryStartRe.exec(line);
      if (match) {
        flushCurrent();
        const [h, m] = match[1].split(':');
        const time = `${h.padStart(2, '0')}:${m}`;
        current = {
          kind: 'timeline',
          time,
          lines: [match[2] ?? '']
        };
        continue;
      }
    } else if (section === 'undated') {
      const match = bulletStartRe.exec(line);
      if (match) {
        flushCurrent();
        current = {
          kind: 'undated',
          lines: [match[1] ?? '']
        };
        continue;
      }
    } else if (section === 'freenotes') {
      const match = bulletStartRe.exec(line);
      if (match) {
        flushCurrent();
        const body = match[1] ?? '';
        const rm = recordedPrefixRe.exec(body);
        let recordedAt = '';
        let firstLine = body;
        if (rm) {
          const rawT = rm[1] || rm[2] || '';
          if (rawT) {
            const [h, m] = rawT.split(':');
            recordedAt = `${h.padStart(2, '0')}:${m}`;
          }
          firstLine = rm[3] ?? '';
        }
        current = {
          kind: 'freenotes',
          recordedAt,
          lines: [firstLine]
        };
        continue;
      }
    }

    if (current) {
      if (line.startsWith('  ')) {
        current.lines.push(line.slice(2));
      } else if (trimmed === '') {
        current.lines.push('');
      } else if (!line.startsWith('#')) {
        current.lines.push(line);
      }
    }
  }

  flushCurrent();

  return {
    entries: entries.map((e, index) => ({
      index,
      time: e.time,
      text: e.text,
      tags: e.tags
    })),
    undated: undated.map((u, index) => ({
      index,
      text: u.text,
      tags: u.tags
    })),
    freeNotes: freeNotes.map((n, index) => ({
      index,
      recordedAt: n.recordedAt,
      text: n.text,
      tags: n.tags
    }))
  };
}

function serializeDayMarkdown(dateStr, entries, freeNotes = [], undated = []) {
  const sections = [`# ${dateStr}`];

  if (entries.length > 0) {
    const bodyLines = entries.map(entry => {
      const cleanText = String(entry.text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n+$/, '');
      const parts = cleanText.split('\n');
      const first = `- **${entry.time}** ${parts[0]}`;
      if (parts.length === 1) return first;
      const rest = parts.slice(1).map(l => `  ${l}`).join('\n');
      return `${first}\n${rest}`;
    });
    sections.push(bodyLines.join('\n'));
  }

  const cleanUndated = (undated || [])
    .map(u => String(u && u.text != null ? u.text : u || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim())
    .filter(Boolean);

  if (cleanUndated.length > 0) {
    const uLines = cleanUndated.map(text => {
      const parts = text.split('\n');
      const first = `- ${parts[0]}`;
      if (parts.length === 1) return first;
      return `${first}\n${parts.slice(1).map(l => `  ${l}`).join('\n')}`;
    });
    sections.push(`${UNDATED_HEADING}\n${uLines.join('\n')}`);
  }

  const cleanNotes = (freeNotes || [])
    .map(n => ({
      recordedAt: n && isValidTimeStr(n.recordedAt) ? n.recordedAt : '',
      text: String(n && n.text != null ? n.text : n || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()
    }))
    .filter(n => n.text);

  if (cleanNotes.length > 0) {
    const nLines = cleanNotes.map(note => {
      const parts = note.text.split('\n');
      const prefix = note.recordedAt ? `*(${note.recordedAt} 补记)* ` : '';
      const first = `- ${prefix}${parts[0]}`;
      if (parts.length === 1) return first;
      return `${first}\n${parts.slice(1).map(l => `  ${l}`).join('\n')}`;
    });
    sections.push(`${FREE_NOTES_HEADING}\n${nLines.join('\n')}`);
  }

  return `${sections.join('\n\n')}\n`;
}

function sortEntriesStably(entries) {
  return entries
    .map((e, i) => ({ ...e, _orig: i }))
    .sort((a, b) => {
      if (a.time < b.time) return -1;
      if (a.time > b.time) return 1;
      return a._orig - b._orig;
    })
    .map(({ _orig, ...rest }, index) => ({
      index,
      time: rest.time,
      text: rest.text,
      tags: extractTags(rest.text)
    }));
}

function readDay(dateStr) {
  const filePath = getDayFilePath(dateStr);
  if (!fs.existsSync(filePath)) {
    return {
      date: dateStr,
      filePath,
      entries: [],
      undated: [],
      freeNotes: [],
      rawMarkdown: `# ${dateStr}\n`
    };
  }
  const rawMarkdown = fs.readFileSync(filePath, 'utf8');
  const parsed = parseDayMarkdown(rawMarkdown);
  return {
    date: dateStr,
    filePath,
    entries: parsed.entries,
    undated: parsed.undated,
    freeNotes: parsed.freeNotes,
    rawMarkdown
  };
}

function saveDay(dateStr, entries, freeNotes = [], undated = []) {
  ensureDirs();
  const filePath = getDayFilePath(dateStr);
  const sorted = sortEntriesStably(entries || []);
  const normUndated = (undated || [])
    .map(u => String(u && u.text != null ? u.text : u || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim())
    .filter(Boolean)
    .map((text, index) => ({ index, text, tags: extractTags(text) }));
  const normFreeNotes = (freeNotes || [])
    .map(n => ({
      recordedAt: n && isValidTimeStr(n.recordedAt) ? n.recordedAt : '',
      text: String(n && n.text != null ? n.text : n || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()
    }))
    .filter(n => n.text)
    .map((n, index) => ({ index, recordedAt: n.recordedAt, text: n.text, tags: extractTags(n.text) }));

  if (sorted.length === 0 && normUndated.length === 0 && normFreeNotes.length === 0) {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    return {
      date: dateStr,
      filePath,
      entries: [],
      undated: [],
      freeNotes: [],
      rawMarkdown: `# ${dateStr}\n`
    };
  }
  const md = serializeDayMarkdown(dateStr, sorted, normFreeNotes, normUndated);
  atomicWriteFile(filePath, md);
  return {
    date: dateStr,
    filePath,
    entries: sorted,
    undated: normUndated,
    freeNotes: normFreeNotes,
    rawMarkdown: md
  };
}

// ---------------- Local Lightweight Freeform Time Parser ----------------
function parseCnNumber(raw) {
  if (raw == null || raw === '') return NaN;
  const s = String(raw).trim();
  if (/^\d+$/.test(s)) return Number(s);
  const digitMap = { '零': 0, '〇': 0, '一': 1, '二': 2, '两': 2, '兩': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
  if (s === '十') return 10;
  if (s.includes('十')) {
    const [left, right] = s.split('十');
    const tens = left === '' ? 1 : digitMap[left];
    const ones = right === '' ? 0 : digitMap[right];
    if (tens == null || ones == null) return NaN;
    return tens * 10 + ones;
  }
  if (s.length === 1 && digitMap[s] != null) return digitMap[s];
  // Handle two-character digit sequences like "三五" or "零五"
  let val = 0;
  for (const ch of s) {
    if (digitMap[ch] == null) return NaN;
    val = val * 10 + digitMap[ch];
  }
  return val;
}

function resolveHourWithPeriod(rawHour, periodWord, prevHour) {
  let h = rawHour;
  if (Number.isNaN(h) || h < 0 || h > 23) return { hour: NaN, nextPeriod: periodWord || '', guessed: false };

  let nextPeriod = periodWord || '';
  let guessed = false;

  if (periodWord) {
    if (/^(?:凌晨|半夜|午夜)$/.test(periodWord)) {
      if (h === 12) h = 0;
    } else if (/^(?:早上|早晨|清晨|上午|早)$/.test(periodWord)) {
      if (h === 12) h = 12;
    } else if (/^中午$/.test(periodWord)) {
      if (h >= 1 && h <= 3) h += 12;
    } else if (/^(?:下午|午后|傍晚|晚上|今晚|夜里|晚)$/.test(periodWord)) {
      if (h >= 1 && h <= 11) h += 12;
    }
    return { hour: h, nextPeriod, guessed: false };
  }

  // No explicit period word on this clause: infer cleanly from hour & previous clause
  if (h >= 13 && h <= 23) {
    return { hour: h, nextPeriod: h >= 18 ? '晚上' : '下午', guessed: false };
  }
  if (h === 0 || h === 12) {
    return { hour: h, nextPeriod: h === 12 ? '中午' : '凌晨', guessed: false };
  }
  // If previous clause was afternoon/evening (>= 12) and h+12 keeps chronological flow
  if (prevHour !== null && prevHour >= 12 && h >= 1 && h <= 11 && h + 12 >= prevHour) {
    return { hour: h + 12, nextPeriod: h + 12 >= 18 ? '晚上' : '下午', guessed: true };
  }
  // Bare 1..6 without "凌晨" almost always means afternoon (13:00..18:00) in daily logs
  if (h >= 1 && h <= 6) {
    return { hour: h + 12, nextPeriod: '下午', guessed: true };
  }
  // 7..11 defaults to morning
  return { hour: h, nextPeriod: '上午', guessed: false };
}

function parseFreeformText(rawText) {
  const normalized = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) return { entries: [], undated: [] };

  const numPat = '(?:2[0-3]|1\\d|0?\\d|二十[一二三]?|十[一二三四五六七八九]?|[一二两兩三四五六七八九零〇])';
  const periodPat = '(?:凌晨|半夜|午夜|早上|早晨|清晨|上午|中午|下午|午后|傍晚|晚上|今晚|夜里)';
  const minPat = '(?:半|一刻|三刻|整|(?:[0-5]?\\d|[一二三四五]?十[一二三四五六七八九]?|零[一二三四五六七八九])分?)';
  const timeTokenSource =
    `(${periodPat})?\\s*(?:` +
    `((?:[01]?\\d|2[0-3])[:：]([0-5]\\d))|` +
    `((${numPat})\\s*[点點时時]\\s*(${minPat})?)` +
    `)`;
  const leadingTimeRe = new RegExp(`^(?:(?:大约|大概|约|差不多|快|大概在|在|到)?\\s*)${timeTokenSource}(?:\\s*(?:左右|前后|多|许))?[\\s,，:：、\\-—–]*`);
  const inlineSplitRe = new RegExp(`(?=(?:(?:^|[，,；;。\\s]|然后|接着|之后|随后|后来|再到)\\s*)(?:大约|大概|约|差不多|在)?\\s*${timeTokenSource})`, 'g');
  const undatedCueRe = /(?:忘了几点|忘记几点|记不清几点|不记得几点|忘了时间|不知道几点|具体时间忘了)/;

  const entries = [];
  const undated = [];
  let prevHour = null;
  let lastPeriod = '';

  const rawLines = normalized.split('\n').map(l => l.trim()).filter(Boolean);

  for (const line of rawLines) {
    // Strip leading bullet if user pasted a markdown list
    const cleanLine = line.replace(/^[-*•]\s+/, '').trim();
    if (!cleanLine) continue;

    // Split into candidate segments wherever a new time expression starts
    const rawParts = [];
    let lastIdx = 0;
    inlineSplitRe.lastIndex = 0;
    let m;
    while ((m = inlineSplitRe.exec(cleanLine)) !== null) {
      if (m.index > lastIdx) {
        rawParts.push(cleanLine.slice(lastIdx, m.index));
      }
      lastIdx = m.index;
      // Avoid zero-length infinite loop
      if (inlineSplitRe.lastIndex === m.index) {
        inlineSplitRe.lastIndex++;
      }
    }
    if (lastIdx < cleanLine.length) {
      rawParts.push(cleanLine.slice(lastIdx));
    }

    const lineEntriesBefore = entries.length;

    for (const segRaw of rawParts) {
      let seg = segRaw
        .replace(/^[，,；;。\s]+/, '')
        .replace(/^(?:然后|接着|之后|随后|后来|再到)\s*/, '')
        .replace(/[，,；;。\s]+$/, '')
        .trim();
      if (!seg) continue;

      const tm = leadingTimeRe.exec(seg);
      if (tm) {
        const periodWord = tm[1] || '';
        let rawHour = NaN;
        let minute = 0;

        if (tm[2]) {
          // HH:MM form
          const hm = tm[2].split(/[:：]/);
          rawHour = Number(hm[0]);
          minute = Number(hm[1]);
        } else if (tm[5]) {
          // X点(Y分/半/一刻/三刻) form
          rawHour = parseCnNumber(tm[5]);
          const minRaw = (tm[6] || '').trim();
          if (minRaw === '半') minute = 30;
          else if (minRaw === '一刻') minute = 15;
          else if (minRaw === '三刻') minute = 45;
          else if (!minRaw || minRaw === '整') minute = 0;
          else {
            const parsedMin = parseCnNumber(minRaw.replace(/分$/, ''));
            minute = !Number.isNaN(parsedMin) && parsedMin >= 0 && parsedMin <= 59 ? parsedMin : 0;
          }
        }

        const resolved = resolveHourWithPeriod(rawHour, periodWord || '', prevHour);
        const body = seg.slice(tm[0].length).replace(/^[，,；;。\s]+/, '').trim();

        if (!Number.isNaN(resolved.hour) && body) {
          prevHour = resolved.hour;
          if (resolved.nextPeriod) lastPeriod = resolved.nextPeriod;

          // Check if the tail of this clause has an explicit undated tail like "，还有取了快递忘了几点"
          const tailSplit = body.split(/[，,；;。](?=\s*(?:另外|还有|顺便|以及)?[^，,；;。]*(?:忘了几点|忘记几点|记不清几点|不记得几点|忘了时间|不知道几点))/);
          const mainBody = tailSplit[0].trim();
          if (mainBody) {
            entries.push({
              time: `${pad2(resolved.hour)}:${pad2(minute)}`,
              text: mainBody,
              guessed: resolved.guessed
            });
          }
          for (let k = 1; k < tailSplit.length; k++) {
            const uText = tailSplit[k].replace(/^[，,；;。\s]+/, '').trim();
            if (uText) undated.push({ text: uText });
          }
          continue;
        }
      }

      // Segment had no leading time
      if (undatedCueRe.test(seg) || entries.length === lineEntriesBefore) {
        undated.push({ text: seg });
      } else {
        // Attach as continuation of the previous timed clause on the same line
        entries[entries.length - 1].text += `，${seg}`;
      }
    }
  }

  return {
    entries: sortEntriesStably(entries).map(e => ({
      time: e.time,
      text: e.text
    })),
    undated
  };
}

function listRecordDates() {
  ensureDirs();
  const files = fs.readdirSync(RECORDS_DIR);
  return files
    .filter(f => /^\d{4}-\d{2}-\d{2}\.md$/.test(f))
    .map(f => f.slice(0, 10))
    .filter(isValidDateStr)
    .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0)); // newest first
}

function getOverview() {
  const today = getLocalDateStr();
  const dateStrs = listRecordDates();
  const dates = [];
  const tagCounts = new Map();
  const recentTags = [];
  const recentTagSet = new Set();

  for (const d of dateStrs) {
    const day = readDay(d);
    const totalCount = day.entries.length + day.undated.length + day.freeNotes.length;
    if (totalCount === 0) continue;
    const latestText = day.entries.length
      ? day.entries[day.entries.length - 1].text
      : (day.freeNotes.length
          ? `[待整理] ${day.freeNotes[day.freeNotes.length - 1].text}`
          : day.undated[day.undated.length - 1].text);
    const previewLine = (latestText || '').split('\n')[0].slice(0, 40);
    dates.push({
      date: d,
      count: day.entries.length + day.undated.length,
      pendingFreeNotes: day.freeNotes.length,
      preview: previewLine
    });

    const allTaggedItems = [...day.entries, ...day.undated, ...day.freeNotes];
    for (let i = allTaggedItems.length - 1; i >= 0; i--) {
      for (const t of allTaggedItems[i].tags) {
        tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
        if (!recentTagSet.has(t) && recentTags.length < 12) {
          recentTagSet.add(t);
          recentTags.push(t);
        }
      }
    }
  }

  const tags = Array.from(tagCounts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-CN'));

  const followups = readFollowups();
  const staleFollowupCount = followups.active.filter(item => item.staleDays >= 3).length;

  return {
    today,
    recordsDir: RECORDS_DIR,
    dates,
    tags,
    recentTags,
    activeFollowupCount: followups.active.length,
    staleFollowupCount,
    summaryDates: listSummaryDates(),
    planDates: listPlanDates(),
    projectsExists: fs.existsSync(PROJECTS_PATH),
    config: readConfig()
  };
}

function searchRecords(query, tagFilter) {
  const q = (query || '').trim().toLowerCase();
  const tag = (tagFilter || '').trim().replace(/^#/, '');
  const dateStrs = listRecordDates();
  const results = [];

  for (const d of dateStrs) {
    const day = readDay(d);
    const searchable = [
      ...day.entries.map(e => ({ index: e.index, time: e.time, text: e.text, tags: e.tags })),
      ...day.undated.map(u => ({ index: u.index, time: '其他', text: u.text, tags: u.tags })),
      ...day.freeNotes.map(n => ({ index: n.index, time: '待整理', text: n.text, tags: n.tags }))
    ];
    for (let i = searchable.length - 1; i >= 0; i--) {
      const entry = searchable[i];
      if (tag && !entry.tags.includes(tag)) continue;
      if (q) {
        const hay = `${d} ${entry.time} ${entry.text}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      results.push({
        date: d,
        index: entry.index,
        time: entry.time,
        text: entry.text,
        tags: entry.tags
      });
    }
  }
  return results;
}

function buildExport(fromDate, toDate, mode) {
  const dateStrs = listRecordDates()
    .filter(d => (!fromDate || d >= fromDate) && (!toDate || d <= toDate))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)); // chronological order for reading & AI summary

  const chunks = [];
  let totalEntries = 0;

  for (const d of dateStrs) {
    const day = readDay(d);
    const dayCount = day.entries.length + day.undated.length + day.freeNotes.length;
    if (dayCount === 0) continue;
    totalEntries += dayCount;
    chunks.push(day.rawMarkdown.trim());
  }

  const rawCombined = chunks.join('\n\n');
  if (mode === 'raw') {
    return {
      from: fromDate,
      to: toDate,
      dayCount: chunks.length,
      entryCount: totalEntries,
      text: rawCombined
    };
  }

  const config = readConfig();
  const tpl = config.aiPromptTemplate || DEFAULT_AI_PROMPT;
  const finalText = tpl.includes('{{records}}')
    ? tpl.replace('{{records}}', rawCombined)
    : `${tpl.trim()}\n\n---\n${rawCombined}`;

  return {
    from: fromDate,
    to: toDate,
    dayCount: chunks.length,
    entryCount: totalEntries,
    text: rawCombined ? finalText : ''
  };
}

// ---------------- Follow-ups & AI Summaries ----------------
function diffCalendarDays(fromDateStr, toDateStr) {
  if (!isValidDateStr(fromDateStr) || !isValidDateStr(toDateStr)) return 0;
  const [y1, m1, d1] = fromDateStr.split('-').map(Number);
  const [y2, m2, d2] = toDateStr.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.max(0, Math.round((t2 - t1) / 86400000));
}

function parseFollowupsMarkdown(content) {
  const today = getLocalDateStr();
  const lines = String(content || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const active = [];
  const done = [];
  const itemRe = /^- \[([ xX])\]\s+(.+)$/;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const m = itemRe.exec(line);
    if (!m) continue;

    const isDone = m[1].toLowerCase() === 'x';
    let body = m[2].trim();
    let addedDate = '';
    let doneDate = '';

    // Parse optional trailing metadata: (添加: 2026-12-22) or (添加: 2026-12-20, 完成: 2026-12-22)
    const metaRe = /\s*[（(]([^()（）]*\d{4}-\d{2}-\d{2}[^()（）]*)[）)]\s*$/;
    const mm = metaRe.exec(body);
    if (mm) {
      const meta = mm[1];
      const addedM = /(?:添加|added)[:：\s]*(\d{4}-\d{2}-\d{2})/i.exec(meta);
      const doneM = /(?:完成|done)[:：\s]*(\d{4}-\d{2}-\d{2})/i.exec(meta);
      if (addedM) addedDate = addedM[1];
      if (doneM) doneDate = doneM[1];
      if (!addedDate && !doneDate) {
        const bareDate = /(\d{4}-\d{2}-\d{2})/.exec(meta);
        if (bareDate) addedDate = bareDate[1];
      }
      body = body.slice(0, mm.index).trim();
    }

    if (!body) continue;

    if (isDone) {
      done.push({
        index: done.length,
        text: body,
        addedDate,
        doneDate
      });
    } else {
      active.push({
        index: active.length,
        text: body,
        addedDate,
        staleDays: addedDate ? diffCalendarDays(addedDate, today) : 0
      });
    }
  }

  return { active, done };
}

function serializeFollowupsMarkdown(active, done) {
  const parts = ['# 待跟进清单', '', '## 进行中'];
  if (active.length === 0) {
    parts.push('<!-- 暂无进行中事项 -->');
  } else {
    for (const item of active) {
      const meta = item.addedDate ? ` (添加: ${item.addedDate})` : '';
      parts.push(`- [ ] ${item.text}${meta}`);
    }
  }

  parts.push('', '## 已完成');
  if (done.length > 0) {
    // Keep recent 100 completed items so file stays lean and fast
    for (const item of done.slice(0, 100)) {
      const metaParts = [];
      if (item.addedDate) metaParts.push(`添加: ${item.addedDate}`);
      if (item.doneDate) metaParts.push(`完成: ${item.doneDate}`);
      const meta = metaParts.length ? ` (${metaParts.join(', ')})` : '';
      parts.push(`- [x] ${item.text}${meta}`);
    }
  }

  return parts.join('\n') + '\n';
}

function readFollowups() {
  ensureDirs();
  if (!fs.existsSync(FOLLOWUPS_PATH)) {
    return {
      filePath: FOLLOWUPS_PATH,
      active: [],
      done: [],
      rawMarkdown: ''
    };
  }
  const rawMarkdown = fs.readFileSync(FOLLOWUPS_PATH, 'utf8');
  const parsed = parseFollowupsMarkdown(rawMarkdown);
  return {
    filePath: FOLLOWUPS_PATH,
    active: parsed.active,
    done: parsed.done,
    rawMarkdown
  };
}

function saveFollowups(active, done) {
  ensureDirs();
  const cleanActive = active
    .map(item => ({
      text: String(item.text || '').replace(/\r?\n/g, ' ').trim(),
      addedDate: isValidDateStr(item.addedDate) ? item.addedDate : getLocalDateStr()
    }))
    .filter(item => item.text);

  const cleanDone = done
    .map(item => ({
      text: String(item.text || '').replace(/\r?\n/g, ' ').trim(),
      addedDate: isValidDateStr(item.addedDate) ? item.addedDate : '',
      doneDate: isValidDateStr(item.doneDate) ? item.doneDate : getLocalDateStr()
    }))
    .filter(item => item.text);

  const md = serializeFollowupsMarkdown(cleanActive, cleanDone);
  atomicWriteFile(FOLLOWUPS_PATH, md);
  return readFollowups();
}

function mergeFollowupsLossless(oursMd, theirsMd) {
  const ours = parseFollowupsMarkdown(oursMd);
  const theirs = parseFollowupsMarkdown(theirsMd);

  // Union completed items (if completed on either device, keep completed!)
  const doneMap = new Map();
  for (const item of [...ours.done, ...theirs.done]) {
    const key = item.text.toLowerCase();
    const prev = doneMap.get(key);
    if (!prev) {
      doneMap.set(key, { text: item.text, addedDate: item.addedDate, doneDate: item.doneDate });
    } else {
      if (item.addedDate && (!prev.addedDate || item.addedDate < prev.addedDate)) prev.addedDate = item.addedDate;
      if (item.doneDate && (!prev.doneDate || item.doneDate > prev.doneDate)) prev.doneDate = item.doneDate;
    }
  }

  // Union remaining active items not already completed
  const activeMap = new Map();
  for (const item of [...ours.active, ...theirs.active]) {
    const key = item.text.toLowerCase();
    if (doneMap.has(key)) continue;
    const prev = activeMap.get(key);
    if (!prev) {
      activeMap.set(key, { text: item.text, addedDate: item.addedDate });
    } else if (item.addedDate && (!prev.addedDate || item.addedDate < prev.addedDate)) {
      prev.addedDate = item.addedDate;
    }
  }

  return serializeFollowupsMarkdown(Array.from(activeMap.values()), Array.from(doneMap.values()));
}

function listSummaryDates() {
  if (!fs.existsSync(SUMMARIES_DIR)) return [];
  return fs
    .readdirSync(SUMMARIES_DIR)
    .filter(f => /^\d{4}-\d{2}-\d{2}\.md$/.test(f))
    .map(f => f.slice(0, 10))
    .filter(isValidDateStr)
    .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
}

function listWeeklySummaries() {
  if (!fs.existsSync(SUMMARIES_DIR)) return [];
  return fs
    .readdirSync(SUMMARIES_DIR)
    .filter(f => /^weekly-\d{4}-W\d{2}\.md$/.test(f))
    .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
    .map(file => ({
      file,
      label: file.replace(/^weekly-/, '').replace(/\.md$/, '')
    }));
}

function readSummary(dateStr, explicitFile) {
  const weeklySummaries = listWeeklySummaries();
  let fileName = '';
  if (explicitFile) {
    if (!/^(?:\d{4}-\d{2}-\d{2}|weekly-\d{4}-W\d{2})\.md$/.test(explicitFile)) {
      throw new Error('复盘文件名无效');
    }
    fileName = explicitFile;
  } else {
    const d = dateStr || getLocalDateStr();
    if (!isValidDateStr(d)) {
      throw new Error('日期格式无效');
    }
    fileName = `${d}.md`;
  }

  const filePath = path.join(SUMMARIES_DIR, fileName);
  const exists = fs.existsSync(filePath);
  const markdown = exists ? fs.readFileSync(filePath, 'utf8') : '';
  return {
    file: fileName,
    date: /^\d{4}-\d{2}-\d{2}\.md$/.test(fileName) ? fileName.slice(0, 10) : '',
    isWeekly: fileName.startsWith('weekly-'),
    exists,
    filePath,
    markdown,
    weeklySummaries
  };
}

// ---------------- Daily Plans & Projects Brain ----------------
const DEFAULT_PROJECTS_TEMPLATE = `# 主线与个人档案（秘书大脑）

## 当前核心主线与实验
- （告诉 Antigravity 你当前在推的项目、实验或求职主线，秘书会自动维护到这里）

## 硬性截止日期（DDL）
- （例如：\`2026-12-30\`：提交实验结果报告）

## 个人节奏与偏好
- **高效时段**：（例如：上午深度思考，下午跑实验/处理沟通）
- **排程偏好**：每日 Top 1~3 弹性重点 + 顺手办事池
- **隐私排除关键词**：无
`;

function listPlanDates() {
  if (!fs.existsSync(PLANS_DIR)) return [];
  return fs
    .readdirSync(PLANS_DIR)
    .filter(f => /^\d{4}-\d{2}-\d{2}\.md$/.test(f))
    .map(f => f.slice(0, 10))
    .filter(isValidDateStr)
    .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
}

function getPlanFilePath(dateStr) {
  return path.join(PLANS_DIR, `${dateStr}.md`);
}

function analyzePlanMarkdown(md) {
  const lines = String(md || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  let totalTasks = 0;
  let completedTasks = 0;
  for (const line of lines) {
    const m = /^(\s*[-*]\s+)\[([ xX])\](\s+.*)$/.exec(line);
    if (m) {
      totalTasks++;
      if (m[2].toLowerCase() === 'x') completedTasks++;
    }
  }
  return { totalTasks, completedTasks };
}

function readPlan(dateStr) {
  const d = dateStr || getLocalDateStr();
  if (!isValidDateStr(d)) {
    throw new Error('日期格式无效');
  }
  const filePath = getPlanFilePath(d);
  const exists = fs.existsSync(filePath);
  const markdown = exists ? fs.readFileSync(filePath, 'utf8') : '';
  const stats = analyzePlanMarkdown(markdown);
  return {
    date: d,
    exists,
    filePath,
    markdown,
    totalTasks: stats.totalTasks,
    completedTasks: stats.completedTasks
  };
}

function savePlan(dateStr, markdown) {
  const d = dateStr || getLocalDateStr();
  if (!isValidDateStr(d)) {
    throw new Error('日期格式无效');
  }
  fs.mkdirSync(PLANS_DIR, { recursive: true });
  const clean = String(markdown || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  const filePath = getPlanFilePath(d);
  if (!clean) {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } else {
    atomicWriteFile(filePath, clean + '\n');
  }
  return readPlan(d);
}

function togglePlanCheckbox(dateStr, lineIndex, done) {
  const d = dateStr || getLocalDateStr();
  if (!isValidDateStr(d)) {
    throw new Error('日期格式无效');
  }
  const filePath = getPlanFilePath(d);
  if (!fs.existsSync(filePath)) {
    throw new Error('当天还没有行动计划');
  }
  const raw = fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = raw.split('\n');
  if (!Number.isInteger(lineIndex) || lineIndex < 0 || lineIndex >= lines.length) {
    throw new Error('计划行号无效');
  }
  const m = /^(\s*[-*]\s+)\[([ xX])\](\s+.*)$/.exec(lines[lineIndex]);
  if (!m) {
    throw new Error('该行不是可勾选的计划项');
  }
  const nextMark = typeof done === 'boolean' ? (done ? 'x' : ' ') : (m[2].toLowerCase() === 'x' ? ' ' : 'x');
  lines[lineIndex] = `${m[1]}[${nextMark}]${m[3]}`;
  atomicWriteFile(filePath, lines.join('\n').replace(/\n*$/, '\n'));
  return readPlan(d);
}

function mergePlanMarkdownLossless(oursMd, theirsMd) {
  const baseMd = theirsMd.length >= oursMd.length ? theirsMd : oursMd;
  const otherMd = theirsMd.length >= oursMd.length ? oursMd : theirsMd;

  // Collect any tasks checked [x] on the other device so completed tasks stay checked
  const doneTexts = new Set();
  for (const line of otherMd.replace(/\r\n/g, '\n').split('\n')) {
    const m = /^\s*[-*]\s+\[[xX]\]\s+(.+)$/.exec(line);
    if (m) doneTexts.add(m[1].trim().toLowerCase());
  }

  const mergedLines = baseMd.replace(/\r\n/g, '\n').split('\n').map(line => {
    const m = /^(\s*[-*]\s+)\[ \](\s+(.+))$/.exec(line);
    if (m && doneTexts.has(m[3].trim().toLowerCase())) {
      return `${m[1]}[x]${m[2]}`;
    }
    return line;
  });

  return mergedLines.join('\n').replace(/\n*$/, '\n');
}

function readProjects() {
  ensureDirs();
  const exists = fs.existsSync(PROJECTS_PATH);
  const markdown = exists ? fs.readFileSync(PROJECTS_PATH, 'utf8') : '';
  return {
    exists,
    filePath: PROJECTS_PATH,
    markdown,
    template: DEFAULT_PROJECTS_TEMPLATE
  };
}

function saveProjects(markdown) {
  ensureDirs();
  const clean = String(markdown || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!clean) {
    if (fs.existsSync(PROJECTS_PATH)) fs.unlinkSync(PROJECTS_PATH);
  } else {
    atomicWriteFile(PROJECTS_PATH, clean + '\n');
  }
  return readProjects();
}

// ---------------- GitHub Sync Engine ----------------
let syncInProgress = false;

function findGitExe() {
  const candidates = [
    'D:\\Git\\cmd\\git.exe',
    'C:\\Program Files\\Git\\cmd\\git.exe',
    'C:\\Program Files (x86)\\Git\\cmd\\git.exe'
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return 'git';
}

function runGit(args, options = {}) {
  const gitExe = findGitExe();
  const timeout = options.timeout || 45000;
  return new Promise(resolve => {
    execFile(
      gitExe,
      args,
      {
        cwd: RECORDS_DIR,
        windowsHide: true,
        timeout,
        maxBuffer: 4 * 1024 * 1024,
        env: {
          ...process.env,
          LC_ALL: 'C',
          GIT_TERMINAL_PROMPT: '0'
        }
      },
      (error, stdout, stderr) => {
        resolve({
          ok: !error,
          code: error ? error.code : 0,
          stdout: String(stdout || ''),
          stderr: String(stderr || ''),
          error
        });
      }
    );
  });
}

function getLocalDateTimeStr(d = new Date()) {
  return `${getLocalDateStr(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

function ensureRecordsGitignore() {
  ensureDirs();
  const giPath = path.join(RECORDS_DIR, '.gitignore');
  if (!fs.existsSync(giPath)) {
    fs.writeFileSync(giPath, '*.tmp\nThumbs.db\n.DS_Store\n', 'utf8');
  }
}

function friendlyGitError(stderr, stdout) {
  const raw = `${stderr}\n${stdout}`.trim();
  const lower = raw.toLowerCase();
  if (lower.includes('repository not found') || lower.includes('not found')) {
    return '找不到该 GitHub 仓库，请确认仓库地址正确，且当前账号有访问权限';
  }
  if (lower.includes('authentication failed') || lower.includes('permission denied') || lower.includes('could not read username')) {
    return 'GitHub 身份认证失败，请检查登录授权或 SSH 密钥配置';
  }
  if (lower.includes('could not resolve host') || lower.includes('failed to connect') || lower.includes('timed out')) {
    return '无法连接 GitHub，请检查网络或代理设置后重试';
  }
  return raw.split('\n').filter(Boolean).slice(-2).join(' ') || 'Git 同步失败';
}

async function getSyncStatus() {
  ensureDirs();
  const config = readConfig();
  const syncCfg = config.githubSync || DEFAULT_CONFIG.githubSync;
  const gitVer = await runGit(['--version'], { timeout: 5000 });
  const gitAvailable = gitVer.ok;
  const initialized = fs.existsSync(path.join(RECORDS_DIR, '.git'));

  let remoteUrl = syncCfg.remoteUrl || '';
  let branch = syncCfg.branch || 'main';
  let pendingCount = 0;

  if (gitAvailable && initialized) {
    const rRemote = await runGit(['remote', 'get-url', 'origin'], { timeout: 5000 });
    if (rRemote.ok && rRemote.stdout.trim()) {
      remoteUrl = rRemote.stdout.trim();
    }
    const rBranch = await runGit(['branch', '--show-current'], { timeout: 5000 });
    if (rBranch.ok && rBranch.stdout.trim()) {
      branch = rBranch.stdout.trim();
    }
    const rStatus = await runGit(['status', '--porcelain'], { timeout: 5000 });
    if (rStatus.ok) {
      pendingCount = rStatus.stdout
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(Boolean).length;
    }
  }

  return {
    gitAvailable,
    initialized,
    configured: Boolean(initialized && remoteUrl),
    remoteUrl,
    branch,
    pendingCount,
    syncing: syncInProgress,
    autoSyncOnStart: Boolean(syncCfg.autoSyncOnStart),
    autoSyncOnChange: Boolean(syncCfg.autoSyncOnChange),
    lastSyncAt: syncCfg.lastSyncAt || '',
    lastSyncMessage: syncCfg.lastSyncMessage || ''
  };
}

function mergeDayLossless(oursParsed, theirsParsed) {
  const combinedEntries = [];
  const seenEntries = new Set();
  for (const entry of [...(oursParsed.entries || []), ...(theirsParsed.entries || [])]) {
    const key = `${entry.time}\0${entry.text}`;
    if (!seenEntries.has(key)) {
      seenEntries.add(key);
      combinedEntries.push({ time: entry.time, text: entry.text });
    }
  }

  const combinedUndated = [];
  const seenUndated = new Set();
  for (const item of [...(oursParsed.undated || []), ...(theirsParsed.undated || [])]) {
    const key = item.text;
    if (!seenUndated.has(key)) {
      seenUndated.add(key);
      combinedUndated.push({ text: item.text });
    }
  }

  const combinedNotes = [];
  const seenNotes = new Set();
  for (const note of [...(oursParsed.freeNotes || []), ...(theirsParsed.freeNotes || [])]) {
    const key = `${note.recordedAt || ''}\0${note.text}`;
    if (!seenNotes.has(key)) {
      seenNotes.add(key);
      combinedNotes.push({ recordedAt: note.recordedAt || '', text: note.text });
    }
  }

  return {
    entries: sortEntriesStably(combinedEntries),
    undated: combinedUndated,
    freeNotes: combinedNotes
  };
}

async function resolveMergeConflictsLossless() {
  const diffRes = await runGit(['diff', '--name-only', '--diff-filter=U']);
  if (!diffRes.ok) return false;
  const files = diffRes.stdout
    .split(/\r?\n/)
    .map(s => s.trim())
    .filter(Boolean);

  if (files.length === 0) return true;

  for (const relFile of files) {
    const normalized = relFile.replace(/\\/g, '/');
    const fullPath = path.join(RECORDS_DIR, relFile);
    if (/^\d{4}-\d{2}-\d{2}\.md$/.test(normalized)) {
      const dateStr = normalized.slice(0, 10);
      const oursRes = await runGit(['show', `:2:${normalized}`]);
      const theirsRes = await runGit(['show', `:3:${normalized}`]);
      const oursParsed = oursRes.ok ? parseDayMarkdown(oursRes.stdout) : { entries: [], undated: [], freeNotes: [] };
      const theirsParsed = theirsRes.ok ? parseDayMarkdown(theirsRes.stdout) : { entries: [], undated: [], freeNotes: [] };
      const merged = mergeDayLossless(oursParsed, theirsParsed);
      if (merged.entries.length > 0 || merged.undated.length > 0 || merged.freeNotes.length > 0) {
        atomicWriteFile(fullPath, serializeDayMarkdown(dateStr, merged.entries, merged.freeNotes, merged.undated));
        await runGit(['add', '--', relFile]);
      } else {
        await runGit(['rm', '-f', '--', relFile]);
      }
    } else if (normalized === 'followups.md') {
      const oursRes = await runGit(['show', ':2:followups.md']);
      const theirsRes = await runGit(['show', ':3:followups.md']);
      const mergedMd = mergeFollowupsLossless(
        oursRes.ok ? oursRes.stdout : '',
        theirsRes.ok ? theirsRes.stdout : ''
      );
      atomicWriteFile(fullPath, mergedMd);
      await runGit(['add', '--', relFile]);
    } else if (normalized.startsWith('summaries/')) {
      // Keep the longer/richer summary version cleanly without conflict markers
      const oursRes = await runGit(['show', `:2:${normalized}`]);
      const theirsRes = await runGit(['show', `:3:${normalized}`]);
      const oursTxt = oursRes.ok ? oursRes.stdout : '';
      const theirsTxt = theirsRes.ok ? theirsRes.stdout : '';
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      atomicWriteFile(fullPath, theirsTxt.length > oursTxt.length ? theirsTxt : oursTxt);
      await runGit(['add', '--', relFile]);
    } else if (normalized.startsWith('plans/')) {
      const oursRes = await runGit(['show', `:2:${normalized}`]);
      const theirsRes = await runGit(['show', `:3:${normalized}`]);
      const mergedPlan = mergePlanMarkdownLossless(
        oursRes.ok ? oursRes.stdout : '',
        theirsRes.ok ? theirsRes.stdout : ''
      );
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      atomicWriteFile(fullPath, mergedPlan);
      await runGit(['add', '--', relFile]);
    } else if (normalized === 'projects.md') {
      const oursRes = await runGit(['show', ':2:projects.md']);
      const theirsRes = await runGit(['show', ':3:projects.md']);
      const oursTxt = oursRes.ok ? oursRes.stdout : '';
      const theirsTxt = theirsRes.ok ? theirsRes.stdout : '';
      atomicWriteFile(fullPath, theirsTxt.length > oursTxt.length ? theirsTxt : oursTxt);
      await runGit(['add', '--', relFile]);
    } else {
      await runGit(['checkout', '--ours', '--', relFile]);
      await runGit(['add', '--', relFile]);
    }
  }

  const commitRes = await runGit(['commit', '--no-edit']);
  return commitRes.ok;
}

async function ensureRepoReady(remoteUrl, preferredBranch) {
  ensureDirs();
  ensureRecordsGitignore();

  if (!fs.existsSync(path.join(RECORDS_DIR, '.git'))) {
    let initRes = await runGit(['init', '-b', preferredBranch || 'main']);
    if (!initRes.ok) {
      initRes = await runGit(['init']);
      if (!initRes.ok) {
        throw new Error('初始化 Git 仓库失败：' + friendlyGitError(initRes.stderr, initRes.stdout));
      }
      await runGit(['checkout', '-B', preferredBranch || 'main']);
    }
  }

  // Ensure user.name & user.email exist (fallback to local repo config if missing globally)
  const uName = await runGit(['config', 'user.name']);
  if (!uName.ok || !uName.stdout.trim()) {
    await runGit(['config', 'user.name', 'DailyLog']);
  }
  const uEmail = await runGit(['config', 'user.email']);
  if (!uEmail.ok || !uEmail.stdout.trim()) {
    await runGit(['config', 'user.email', 'dailylog@local']);
  }

  if (remoteUrl) {
    const existing = await runGit(['remote', 'get-url', 'origin']);
    if (existing.ok) {
      await runGit(['remote', 'set-url', 'origin', remoteUrl]);
    } else {
      await runGit(['remote', 'add', 'origin', remoteUrl]);
    }
  }
}

async function syncNow() {
  if (syncInProgress) {
    throw new Error('正在同步中，请稍候…');
  }
  syncInProgress = true;
  try {
    ensureDirs();
    const config = readConfig();
    const syncCfg = config.githubSync || DEFAULT_CONFIG.githubSync;
    const remoteUrl = (syncCfg.remoteUrl || '').trim();
    if (!remoteUrl) {
      throw new Error('尚未配置 GitHub 仓库地址');
    }

    let branch = (syncCfg.branch || 'main').trim() || 'main';
    await ensureRepoReady(remoteUrl, branch);

    // 1. Stage & commit local changes if any
    const statusRes = await runGit(['status', '--porcelain']);
    let committedLocal = false;
    if (statusRes.ok && statusRes.stdout.trim()) {
      await runGit(['add', '-A']);
      const commitRes = await runGit(['commit', '-m', `sync: ${getLocalDateStr()} ${getLocalTimeStr()}`]);
      if (commitRes.ok) {
        committedLocal = true;
      }
    }

    // Check if local repo has any commit
    let hasHead = (await runGit(['rev-parse', '--verify', 'HEAD'])).ok;

    // 2. Fetch remote
    const fetchRes = await runGit(['fetch', 'origin'], { timeout: 60000 });
    if (!fetchRes.ok) {
      throw new Error(friendlyGitError(fetchRes.stderr, fetchRes.stdout));
    }

    // Detect remote branch (support main or master)
    let remoteRef = `origin/${branch}`;
    let hasRemoteBranch = (await runGit(['rev-parse', '--verify', remoteRef])).ok;
    if (!hasRemoteBranch) {
      const altBranch = branch === 'main' ? 'master' : 'main';
      if ((await runGit(['rev-parse', '--verify', `origin/${altBranch}`])).ok) {
        branch = altBranch;
        remoteRef = `origin/${branch}`;
        hasRemoteBranch = true;
      }
    }

    let mergedConflict = false;
    let pulledFromRemote = false;

    // 3. Pull / merge remote into local
    if (hasRemoteBranch) {
      if (!hasHead) {
        const coRes = await runGit(['checkout', '-B', branch, remoteRef]);
        if (!coRes.ok) {
          throw new Error(friendlyGitError(coRes.stderr, coRes.stdout));
        }
        hasHead = true;
        pulledFromRemote = true;
      } else {
        const beforeSha = (await runGit(['rev-parse', 'HEAD'])).stdout.trim();
        await runGit(['branch', '-M', branch]);
        const mergeRes = await runGit(['merge', '--no-edit', '--allow-unrelated-histories', remoteRef]);
        if (!mergeRes.ok) {
          const resolved = await resolveMergeConflictsLossless();
          if (!resolved) {
            await runGit(['merge', '--abort']);
            throw new Error('合并远端变更失败：' + friendlyGitError(mergeRes.stderr, mergeRes.stdout));
          }
          mergedConflict = true;
        }
        const afterSha = (await runGit(['rev-parse', 'HEAD'])).stdout.trim();
        if (afterSha !== beforeSha) {
          pulledFromRemote = true;
        }
      }
    } else if (!hasHead) {
      // Both local and remote are brand new & empty: create initial commit with .gitignore
      ensureRecordsGitignore();
      await runGit(['add', '-A']);
      const initCommit = await runGit(['commit', '-m', `init: DailyLog ${getLocalDateStr()}`]);
      if (initCommit.ok) {
        hasHead = true;
        committedLocal = true;
      }
    }

    // 4. Push to remote
    let pushedToRemote = false;
    if (hasHead) {
      await runGit(['branch', '-M', branch]);
      const pushRes = await runGit(['push', '-u', 'origin', branch], { timeout: 60000 });
      if (!pushRes.ok) {
        throw new Error(friendlyGitError(pushRes.stderr, pushRes.stdout));
      }
      if (!pushRes.stderr.includes('Everything up-to-date')) {
        pushedToRemote = true;
      }
    }

    const parts = [];
    if (mergedConflict) parts.push('已自动无损合并多端记录');
    if (pulledFromRemote && !mergedConflict) parts.push('已拉取云端更新');
    if (pushedToRemote || committedLocal) parts.push('已推送到 GitHub');
    const summary = parts.length ? parts.join('，') : '已是最新，无需更新';
    const syncTime = getLocalDateTimeStr();

    writeConfig({
      githubSync: {
        branch,
        lastSyncAt: syncTime,
        lastSyncMessage: summary
      }
    });

    return {
      ok: true,
      message: summary,
      status: await getSyncStatus(),
      overview: getOverview()
    };
  } finally {
    syncInProgress = false;
  }
}

async function setupGitSync(body) {
  const remoteUrl = String(body.remoteUrl || '').trim();
  if (!remoteUrl || remoteUrl.startsWith('-')) {
    throw new Error('请输入有效的 GitHub 仓库地址（例如 https://github.com/用户名/仓库名.git）');
  }
  const branch = String(body.branch || 'main').trim() || 'main';
  const patch = { remoteUrl, branch };
  if (typeof body.autoSyncOnStart === 'boolean') patch.autoSyncOnStart = body.autoSyncOnStart;
  if (typeof body.autoSyncOnChange === 'boolean') patch.autoSyncOnChange = body.autoSyncOnChange;

  writeConfig({ githubSync: patch });
  await ensureRepoReady(remoteUrl, branch);
  return await syncNow();
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      data += chunk.toString('utf8');
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch (err) {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8'
};

function serveStatic(reqPath, res) {
  const safePath = reqPath === '/' ? '/index.html' : reqPath;
  const fullPath = path.resolve(PUBLIC_DIR, `.${safePath}`);
  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }
  const ext = path.extname(fullPath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': mime,
    'Cache-Control': 'no-cache'
  });
  fs.createReadStream(fullPath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const parsedUrl = new URL(req.url, `http://${HOST}:${PORT}`);
    const pathname = parsedUrl.pathname;

    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        app: 'DailyLog',
        pid: process.pid,
        recordsDir: RECORDS_DIR,
        today: getLocalDateStr()
      });
    }

    if (pathname === '/api/overview' && req.method === 'GET') {
      return sendJson(res, 200, getOverview());
    }

    if (pathname === '/api/day' && req.method === 'GET') {
      const date = parsedUrl.searchParams.get('date') || getLocalDateStr();
      if (!isValidDateStr(date)) {
        return sendJson(res, 400, { error: '日期格式无效，应为 YYYY-MM-DD' });
      }
      return sendJson(res, 200, readDay(date));
    }

    if (pathname === '/api/day/entry' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const date = body.date || getLocalDateStr();
      if (!isValidDateStr(date)) {
        return sendJson(res, 400, { error: '日期格式无效' });
      }
      const text = String(body.text ?? '').replace(/\r\n/g, '\n').trim();
      if (!text) {
        return sendJson(res, 400, { error: '记录内容不能为空' });
      }
      const time = body.time ? String(body.time).trim() : getLocalTimeStr();
      if (!isValidTimeStr(time)) {
        return sendJson(res, 400, { error: '时间格式无效，应为 HH:mm' });
      }

      const day = readDay(date);
      const nextEntries = [...day.entries, { time, text }];
      const saved = saveDay(date, nextEntries, day.freeNotes, day.undated);
      return sendJson(res, 200, { day: saved, overview: getOverview() });
    }

    if (pathname === '/api/day/entry' && req.method === 'PUT') {
      const body = await readJsonBody(req);
      const date = body.date;
      const index = Number(body.index);
      if (!isValidDateStr(date)) {
        return sendJson(res, 400, { error: '日期格式无效' });
      }
      const text = String(body.text ?? '').replace(/\r\n/g, '\n').trim();
      if (!text) {
        return sendJson(res, 400, { error: '记录内容不能为空' });
      }
      const time = String(body.time ?? '').trim();
      if (!isValidTimeStr(time)) {
        return sendJson(res, 400, { error: '时间格式无效，应为 HH:mm' });
      }

      const day = readDay(date);
      if (!Number.isInteger(index) || index < 0 || index >= day.entries.length) {
        return sendJson(res, 404, { error: '未找到要修改的记录' });
      }
      const nextEntries = day.entries.map((e, i) => (i === index ? { time, text } : e));
      const saved = saveDay(date, nextEntries, day.freeNotes, day.undated);
      return sendJson(res, 200, { day: saved, overview: getOverview() });
    }

    if (pathname === '/api/day/entry' && req.method === 'DELETE') {
      const body = await readJsonBody(req);
      const date = body.date;
      const index = Number(body.index);
      if (!isValidDateStr(date)) {
        return sendJson(res, 400, { error: '日期格式无效' });
      }
      const day = readDay(date);
      if (!Number.isInteger(index) || index < 0 || index >= day.entries.length) {
        return sendJson(res, 404, { error: '未找到要删除的记录' });
      }
      const nextEntries = day.entries.filter((_, i) => i !== index);
      const saved = saveDay(date, nextEntries, day.freeNotes, day.undated);
      return sendJson(res, 200, { day: saved, overview: getOverview() });
    }

    // Freeform pending notes endpoints
    if (pathname === '/api/day/freenote' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const date = body.date || getLocalDateStr();
      if (!isValidDateStr(date)) {
        return sendJson(res, 400, { error: '日期格式无效' });
      }
      const text = String(body.text ?? '').replace(/\r\n/g, '\n').trim();
      if (!text) {
        return sendJson(res, 400, { error: '补记内容不能为空' });
      }
      const recordedAt = body.recordedAt && isValidTimeStr(body.recordedAt) ? body.recordedAt : getLocalTimeStr();
      const day = readDay(date);
      const nextNotes = [...day.freeNotes, { recordedAt, text }];
      const saved = saveDay(date, day.entries, nextNotes, day.undated);
      return sendJson(res, 200, { day: saved, overview: getOverview() });
    }

    if (pathname === '/api/day/freenote' && req.method === 'PUT') {
      const body = await readJsonBody(req);
      const date = body.date;
      const index = Number(body.index);
      if (!isValidDateStr(date)) {
        return sendJson(res, 400, { error: '日期格式无效' });
      }
      const text = String(body.text ?? '').replace(/\r\n/g, '\n').trim();
      if (!text) {
        return sendJson(res, 400, { error: '补记内容不能为空' });
      }
      const day = readDay(date);
      if (!Number.isInteger(index) || index < 0 || index >= day.freeNotes.length) {
        return sendJson(res, 404, { error: '未找到要修改的补记' });
      }
      const nextNotes = day.freeNotes.map((n, i) =>
        i === index ? { recordedAt: n.recordedAt, text } : n
      );
      const saved = saveDay(date, day.entries, nextNotes, day.undated);
      return sendJson(res, 200, { day: saved, overview: getOverview() });
    }

    if (pathname === '/api/day/freenote' && req.method === 'DELETE') {
      const body = await readJsonBody(req);
      const date = body.date;
      const index = Number(body.index);
      if (!isValidDateStr(date)) {
        return sendJson(res, 400, { error: '日期格式无效' });
      }
      const day = readDay(date);
      if (!Number.isInteger(index) || index < 0 || index >= day.freeNotes.length) {
        return sendJson(res, 404, { error: '未找到要删除的补记' });
      }
      const nextNotes = day.freeNotes.filter((_, i) => i !== index);
      const saved = saveDay(date, day.entries, nextNotes, day.undated);
      return sendJson(res, 200, { day: saved, overview: getOverview() });
    }

    if (pathname === '/api/day/freenote/parse' && req.method === 'POST') {
      const body = await readJsonBody(req);
      let sourceText = '';
      if (typeof body.text === 'string' && body.text.trim()) {
        sourceText = body.text;
      } else if (isValidDateStr(body.date)) {
        const day = readDay(body.date);
        const indexes = Array.isArray(body.noteIndexes)
          ? body.noteIndexes.map(Number).filter(i => Number.isInteger(i) && i >= 0 && i < day.freeNotes.length)
          : day.freeNotes.map((_, i) => i);
        sourceText = indexes.map(i => day.freeNotes[i].text).join('\n');
      }
      const parsed = parseFreeformText(sourceText);
      return sendJson(res, 200, parsed);
    }

    if (pathname === '/api/day/freenote/apply' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const date = body.date || getLocalDateStr();
      if (!isValidDateStr(date)) {
        return sendJson(res, 400, { error: '日期格式无效' });
      }
      const newEntries = Array.isArray(body.entries) ? body.entries : [];
      const newUndated = Array.isArray(body.undated) ? body.undated : [];

      const validEntries = [];
      for (const item of newEntries) {
        const t = String(item && item.time ? item.time : '').trim();
        const txt = String(item && item.text ? item.text : '').replace(/\r\n/g, '\n').trim();
        if (!txt) continue;
        if (!isValidTimeStr(t)) {
          return sendJson(res, 400, { error: `时间格式无效：${t || '(空)'}，应为 HH:mm` });
        }
        validEntries.push({ time: t, text: txt });
      }

      const validUndated = [];
      for (const item of newUndated) {
        const txt = String(item && item.text != null ? item.text : item || '').replace(/\r\n/g, '\n').trim();
        if (txt) validUndated.push({ text: txt });
      }

      if (validEntries.length === 0 && validUndated.length === 0) {
        return sendJson(res, 400, { error: '至少保留一条有效记录后再应用' });
      }

      const day = readDay(date);
      const removeSet = new Set(
        Array.isArray(body.noteIndexes)
          ? body.noteIndexes.map(Number).filter(i => Number.isInteger(i))
          : day.freeNotes.map((_, i) => i)
      );
      const remainingNotes = day.freeNotes.filter((_, i) => !removeSet.has(i));
      const nextEntries = [...day.entries, ...validEntries];
      const nextUndated = [...day.undated, ...validUndated];
      const saved = saveDay(date, nextEntries, remainingNotes, nextUndated);
      return sendJson(res, 200, { day: saved, overview: getOverview() });
    }

    // Undated ("今日其他") endpoints
    if (pathname === '/api/day/undated' && req.method === 'PUT') {
      const body = await readJsonBody(req);
      const date = body.date;
      const index = Number(body.index);
      if (!isValidDateStr(date)) {
        return sendJson(res, 400, { error: '日期格式无效' });
      }
      const text = String(body.text ?? '').replace(/\r\n/g, '\n').trim();
      if (!text) {
        return sendJson(res, 400, { error: '内容不能为空' });
      }
      const day = readDay(date);
      if (!Number.isInteger(index) || index < 0 || index >= day.undated.length) {
        return sendJson(res, 404, { error: '未找到要修改的事项' });
      }
      const promoteTime = String(body.time ?? '').trim();
      if (promoteTime) {
        if (!isValidTimeStr(promoteTime)) {
          return sendJson(res, 400, { error: '时间格式无效，应为 HH:mm' });
        }
        const nextUndated = day.undated.filter((_, i) => i !== index);
        const nextEntries = [...day.entries, { time: promoteTime, text }];
        const saved = saveDay(date, nextEntries, day.freeNotes, nextUndated);
        return sendJson(res, 200, { day: saved, overview: getOverview() });
      }
      const nextUndated = day.undated.map((u, i) => (i === index ? { text } : u));
      const saved = saveDay(date, day.entries, day.freeNotes, nextUndated);
      return sendJson(res, 200, { day: saved, overview: getOverview() });
    }

    if (pathname === '/api/day/undated' && req.method === 'DELETE') {
      const body = await readJsonBody(req);
      const date = body.date;
      const index = Number(body.index);
      if (!isValidDateStr(date)) {
        return sendJson(res, 400, { error: '日期格式无效' });
      }
      const day = readDay(date);
      if (!Number.isInteger(index) || index < 0 || index >= day.undated.length) {
        return sendJson(res, 404, { error: '未找到要删除的事项' });
      }
      const nextUndated = day.undated.filter((_, i) => i !== index);
      const saved = saveDay(date, day.entries, day.freeNotes, nextUndated);
      return sendJson(res, 200, { day: saved, overview: getOverview() });
    }

    if (pathname === '/api/search' && req.method === 'GET') {
      const q = parsedUrl.searchParams.get('q') || '';
      const tag = parsedUrl.searchParams.get('tag') || '';
      return sendJson(res, 200, {
        query: q,
        tag,
        results: searchRecords(q, tag)
      });
    }

    if (pathname === '/api/export' && req.method === 'GET') {
      const from = parsedUrl.searchParams.get('from') || getLocalDateStr();
      const to = parsedUrl.searchParams.get('to') || from;
      const mode = parsedUrl.searchParams.get('mode') === 'raw' ? 'raw' : 'ai';
      if (!isValidDateStr(from) || !isValidDateStr(to)) {
        return sendJson(res, 400, { error: '导出日期范围无效' });
      }
      return sendJson(res, 200, buildExport(from, to, mode));
    }

    if (pathname === '/api/config' && req.method === 'PUT') {
      const body = await readJsonBody(req);
      const updated = writeConfig(body);
      return sendJson(res, 200, { config: updated });
    }

    if (pathname === '/api/followups' && req.method === 'GET') {
      return sendJson(res, 200, readFollowups());
    }

    if (pathname === '/api/followups' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const text = String(body.text || '').replace(/\r?\n/g, ' ').trim();
      if (!text) {
        return sendJson(res, 400, { error: '待跟进内容不能为空' });
      }
      const addedDate = isValidDateStr(body.addedDate) ? body.addedDate : getLocalDateStr();
      const cur = readFollowups();
      const nextActive = [{ text, addedDate }, ...cur.active];
      const saved = saveFollowups(nextActive, cur.done);
      return sendJson(res, 200, { followups: saved, overview: getOverview() });
    }

    if (pathname === '/api/followups' && req.method === 'PUT') {
      const body = await readJsonBody(req);
      const list = body.list === 'done' ? 'done' : 'active';
      const index = Number(body.index);
      const cur = readFollowups();
      const active = [...cur.active];
      const done = [...cur.done];

      if (list === 'active') {
        if (!Number.isInteger(index) || index < 0 || index >= active.length) {
          return sendJson(res, 404, { error: '未找到该待跟进项' });
        }
        const [item] = active.splice(index, 1);
        const nextText = typeof body.text === 'string' && body.text.trim() ? body.text.trim() : item.text;
        if (body.done === true) {
          done.unshift({ text: nextText, addedDate: item.addedDate, doneDate: getLocalDateStr() });
        } else {
          active.splice(index, 0, { text: nextText, addedDate: item.addedDate });
        }
      } else {
        if (!Number.isInteger(index) || index < 0 || index >= done.length) {
          return sendJson(res, 404, { error: '未找到该已完成项' });
        }
        const [item] = done.splice(index, 1);
        const nextText = typeof body.text === 'string' && body.text.trim() ? body.text.trim() : item.text;
        if (body.done === false) {
          active.unshift({ text: nextText, addedDate: item.addedDate || getLocalDateStr() });
        } else {
          done.splice(index, 0, { text: nextText, addedDate: item.addedDate, doneDate: item.doneDate });
        }
      }

      const saved = saveFollowups(active, done);
      return sendJson(res, 200, { followups: saved, overview: getOverview() });
    }

    if (pathname === '/api/followups' && req.method === 'DELETE') {
      const body = await readJsonBody(req);
      const list = body.list === 'done' ? 'done' : 'active';
      const index = Number(body.index);
      const cur = readFollowups();
      const active = [...cur.active];
      const done = [...cur.done];

      if (list === 'active') {
        if (!Number.isInteger(index) || index < 0 || index >= active.length) {
          return sendJson(res, 404, { error: '未找到该待跟进项' });
        }
        active.splice(index, 1);
      } else {
        if (!Number.isInteger(index) || index < 0 || index >= done.length) {
          return sendJson(res, 404, { error: '未找到该已完成项' });
        }
        done.splice(index, 1);
      }

      const saved = saveFollowups(active, done);
      return sendJson(res, 200, { followups: saved, overview: getOverview() });
    }

    if (pathname === '/api/summary' && req.method === 'GET') {
      const date = parsedUrl.searchParams.get('date') || '';
      const file = parsedUrl.searchParams.get('file') || '';
      try {
        return sendJson(res, 200, readSummary(date, file));
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    if (pathname === '/api/plan' && req.method === 'GET') {
      const date = parsedUrl.searchParams.get('date') || getLocalDateStr();
      try {
        return sendJson(res, 200, readPlan(date));
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    if (pathname === '/api/plan/toggle' && req.method === 'PUT') {
      const body = await readJsonBody(req);
      try {
        const plan = togglePlanCheckbox(body.date, Number(body.lineIndex), body.done);
        return sendJson(res, 200, { plan, overview: getOverview() });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    if (pathname === '/api/plan' && req.method === 'PUT') {
      const body = await readJsonBody(req);
      try {
        const plan = savePlan(body.date, body.markdown);
        return sendJson(res, 200, { plan, overview: getOverview() });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    if (pathname === '/api/projects' && req.method === 'GET') {
      return sendJson(res, 200, readProjects());
    }

    if (pathname === '/api/projects' && req.method === 'PUT') {
      const body = await readJsonBody(req);
      const projects = saveProjects(body.markdown);
      return sendJson(res, 200, { projects, overview: getOverview() });
    }

    if (pathname === '/api/sync/status' && req.method === 'GET') {
      return sendJson(res, 200, await getSyncStatus());
    }

    if (pathname === '/api/sync/setup' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const result = await setupGitSync(body);
      return sendJson(res, 200, result);
    }

    if (pathname === '/api/sync/now' && req.method === 'POST') {
      const result = await syncNow();
      return sendJson(res, 200, result);
    }

    if (pathname === '/api/sync/settings' && req.method === 'PUT') {
      const body = await readJsonBody(req);
      const patch = {};
      if (typeof body.autoSyncOnStart === 'boolean') patch.autoSyncOnStart = body.autoSyncOnStart;
      if (typeof body.autoSyncOnChange === 'boolean') patch.autoSyncOnChange = body.autoSyncOnChange;
      if (typeof body.remoteUrl === 'string') {
        const cleaned = body.remoteUrl.trim();
        if (cleaned.startsWith('-')) {
          return sendJson(res, 400, { error: '仓库地址无效' });
        }
        patch.remoteUrl = cleaned;
        if (!cleaned && fs.existsSync(path.join(RECORDS_DIR, '.git'))) {
          await runGit(['remote', 'remove', 'origin']);
        }
      }
      writeConfig({ githubSync: patch });
      return sendJson(res, 200, { ok: true, status: await getSyncStatus() });
    }

    if (pathname === '/api/open-folder' && req.method === 'POST') {
      ensureDirs();
      spawn('explorer.exe', [RECORDS_DIR], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      return sendJson(res, 200, { ok: true, recordsDir: RECORDS_DIR });
    }

    if (pathname === '/api/shutdown' && req.method === 'POST') {
      sendJson(res, 200, { ok: true, message: '服务正在关闭' });
      setTimeout(() => {
        server.close(() => process.exit(0));
        setTimeout(() => process.exit(0), 500).unref();
      }, 120);
      return;
    }

    if (req.method === 'GET') {
      return serveStatic(pathname, res);
    }

    sendJson(res, 404, { error: '接口不存在' });
  } catch (err) {
    sendJson(res, 500, { error: err.message || '服务器内部错误' });
  }
});

ensureDirs();
if (!fs.existsSync(CONFIG_PATH)) {
  writeConfig(DEFAULT_CONFIG);
}

server.listen(PORT, HOST, () => {
  console.log(`DailyLog server listening on http://${HOST}:${PORT}`);
});

server.on('error', err => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use.`);
    process.exit(0);
  }
  console.error(err);
  process.exit(1);
});
