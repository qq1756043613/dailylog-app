'use strict';

(() => {
  const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  const state = {
    today: '',
    currentDate: '',
    day: null,
    overview: null,
    activeDayTag: '',
    searchMode: false,
    searchQuery: '',
    searchTag: '',
    searchResults: [],
    editingIndex: null,
    editingFreeNoteIndex: null,
    editingUndatedIndex: null,
    customTimeEnabled: false,
    freeMode: false,
    organizeDraft: null,
    exportMode: 'ai',
    isComposing: false,
    syncStatus: null,
    syncBusy: false,
    activeView: 'timeline', // 'timeline' | 'plan' | 'followups' | 'summary'
    plan: null,
    planEditing: false,
    projects: null,
    projectsEditing: false,
    followups: null,
    summary: null,
    activeWeeklyFile: ''
  };

  // DOM refs
  const $ = id => document.getElementById(id);
  const appEl = $('app');
  const sidebarBackdrop = $('sidebarBackdrop');
  const toggleSidebarBtn = $('toggleSidebarBtn');
  const closeSidebarBtn = $('closeSidebarBtn');
  const globalSearchInput = $('globalSearchInput');
  const sidebarTags = $('sidebarTags');
  const clearTagFilterBtn = $('clearTagFilterBtn');
  const dateList = $('dateList');
  const totalDaysBadge = $('totalDaysBadge');
  const recordsPathLabel = $('recordsPathLabel');
  const openFolderBtn = $('openFolderBtn');

  const prevDayBtn = $('prevDayBtn');
  const nextDayBtn = $('nextDayBtn');
  const dateTitleBtn = $('dateTitleBtn');
  const dateTitleText = $('dateTitleText');
  const dateSubText = $('dateSubText');
  const hiddenDatePicker = $('hiddenDatePicker');
  const backToTodayBtn = $('backToTodayBtn');

  const quickCopyAiBtn = $('quickCopyAiBtn');
  const openExportModalBtn = $('openExportModalBtn');
  const syncBtn = $('syncBtn');
  const syncIconCloud = $('syncIconCloud');
  const syncIconSpin = $('syncIconSpin');
  const syncDot = $('syncDot');
  const themeToggleBtn = $('themeToggleBtn');
  const themeIconSun = $('themeIconSun');
  const themeIconMoon = $('themeIconMoon');

  const moreMenuBtn = $('moreMenuBtn');
  const moreMenuDropdown = $('moreMenuDropdown');
  const menuProjectsBtn = $('menuProjectsBtn');
  const menuSyncSettingsBtn = $('menuSyncSettingsBtn');
  const menuRefreshBtn = $('menuRefreshBtn');
  const menuOpenFolderBtn = $('menuOpenFolderBtn');
  const menuShutdownBtn = $('menuShutdownBtn');

  const projectsModal = $('projectsModal');
  const closeProjectsModalBtn = $('closeProjectsModalBtn');
  const cancelProjectsBtn = $('cancelProjectsBtn');
  const projectsPreview = $('projectsPreview');
  const projectsEditor = $('projectsEditor');
  const toggleProjectsEditBtn = $('toggleProjectsEditBtn');
  const saveProjectsBtn = $('saveProjectsBtn');

  const syncModal = $('syncModal');
  const closeSyncModalBtn = $('closeSyncModalBtn');
  const cancelSyncBtn = $('cancelSyncBtn');
  const syncStatusBadge = $('syncStatusBadge');
  const syncLastTime = $('syncLastTime');
  const syncStatusMsg = $('syncStatusMsg');
  const syncGuideBox = $('syncGuideBox');
  const syncRemoteInput = $('syncRemoteInput');
  const syncAutoStartChk = $('syncAutoStartChk');
  const syncAutoChangeChk = $('syncAutoChangeChk');
  const syncErrorBox = $('syncErrorBox');
  const saveAndSyncBtn = $('saveAndSyncBtn');

  const subBanner = $('subBanner');
  const tabTimelineBtn = $('tabTimelineBtn');
  const tabPlanBtn = $('tabPlanBtn');
  const tabFollowupsBtn = $('tabFollowupsBtn');
  const tabSummaryBtn = $('tabSummaryBtn');
  const planReadyDot = $('planReadyDot');
  const followupCountBadge = $('followupCountBadge');
  const summaryReadyDot = $('summaryReadyDot');
  const timelineContainer = $('timelineContainer');
  const timelineContent = $('timelineContent');
  const composerArea = $('composerArea');
  const composerBox = $('composerBox');
  const quickTagsBar = $('quickTagsBar');
  const entryInput = $('entryInput');
  const submitEntryBtn = $('submitEntryBtn');
  const timeModeBtn = $('timeModeBtn');
  const timeModeLabel = $('timeModeLabel');
  const customTimeWrap = $('customTimeWrap');
  const customTimeInput = $('customTimeInput');
  const resetTimeBtn = $('resetTimeBtn');
  const freeModeBtn = $('freeModeBtn');
  const composerHint = $('composerHint');

  const organizeModal = $('organizeModal');
  const closeOrganizeModalBtn = $('closeOrganizeModalBtn');
  const cancelOrganizeBtn = $('cancelOrganizeBtn');
  const organizeRows = $('organizeRows');
  const addOrganizeRowBtn = $('addOrganizeRowBtn');
  const organizeCopyAiBtn = $('organizeCopyAiBtn');
  const applyOrganizeBtn = $('applyOrganizeBtn');

  const exportModal = $('exportModal');
  const closeExportModalBtn = $('closeExportModalBtn');
  const cancelExportBtn = $('cancelExportBtn');
  const exportFromInput = $('exportFromInput');
  const exportToInput = $('exportToInput');
  const aiPromptTextarea = $('aiPromptTextarea');
  const savePromptBtn = $('savePromptBtn');
  const exportStatsText = $('exportStatsText');
  const exportPreview = $('exportPreview');
  const confirmCopyExportBtn = $('confirmCopyExportBtn');
  const shutdownOverlay = $('shutdownOverlay');
  const toastEl = $('toast');

  // Utilities
  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function localTodayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function localTimeStr() {
    const d = new Date();
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  function shiftDate(dateStr, deltaDays) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d + deltaDays);
    return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
  }

  function formatDateDisplay(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const wd = WEEKDAYS[dt.getDay()];
    const today = state.today || localTodayStr();
    const yesterday = shiftDate(today, -1);

    if (dateStr === today) {
      return { title: '今天', sub: `${m}月${d}日 ${wd}` };
    }
    if (dateStr === yesterday) {
      return { title: '昨天', sub: `${m}月${d}日 ${wd}` };
    }
    const thisYear = Number(today.slice(0, 4));
    const title = y === thisYear ? `${m}月${d}日` : `${y}/${pad2(m)}/${pad2(d)}`;
    return { title, sub: wd };
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function formatEntryHtml(text, highlightQuery = '') {
    let html = escapeHtml(text);

    // Highlight URLs
    html = html.replace(
      /(https?:\/\/[^\s<]+)/g,
      '<a class="inline-link" href="$1" target="_blank" rel="noopener noreferrer">$1</a>'
    );

    // Highlight #tags only outside anchor tags
    html = html
      .split(/(<a\b[^>]*>.*?<\/a>)/g)
      .map(part =>
        part.startsWith('<a ')
          ? part
          : part.replace(
              /(^|[\s,.;:!?，。；：！？(（\[【])#([\p{L}\p{N}_\-]{1,24})/gu,
              '$1<span class="inline-tag" data-tag="$2">#$2</span>'
            )
      )
      .join('');

    // Highlight search query outside HTML tags
    if (highlightQuery && highlightQuery.trim()) {
      const q = highlightQuery.trim();
      const qRe = new RegExp(escapeRegExp(escapeHtml(q)), 'gi');
      html = html
        .split(/(<[^>]+>)/g)
        .map(part => (part.startsWith('<') ? part : part.replace(qRe, m => `<mark>${m}</mark>`)))
        .join('');
    }

    return html;
  }

  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }

  async function api(url, options = {}) {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      ...options
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `请求失败 (${res.status})`);
    }
    return data;
  }

  async function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_) {}
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  }

  // Theme
  function applyTheme(theme) {
    const t = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    themeIconSun.classList.toggle('hidden', t !== 'dark');
    themeIconMoon.classList.toggle('hidden', t === 'dark');
    if (window.chrome && window.chrome.webview) {
      try { window.chrome.webview.postMessage('theme:' + t); } catch (_) {}
    }
  }

  // Clock ticker for auto timestamp chip
  function updateLiveClock() {
    timeModeLabel.textContent = `自动 ${localTimeStr()}`;
    const actualToday = localTodayStr();
    if (state.today && actualToday !== state.today) {
      const wasViewingToday = state.currentDate === state.today;
      state.today = actualToday;
      if (wasViewingToday) {
        loadDay(actualToday);
      } else {
        renderHeader();
      }
      refreshOverview();
    }
  }

  // Renderers
  function renderHeader() {
    const info = formatDateDisplay(state.currentDate);
    dateTitleText.textContent = info.title;
    dateSubText.textContent = info.sub;
    hiddenDatePicker.value = state.currentDate;
    backToTodayBtn.classList.toggle('hidden', state.currentDate === state.today && !state.searchMode);
  }

  function renderSidebar() {
    if (!state.overview) return;
    const { dates, tags, recordsDir } = state.overview;

    if (recordsDir) {
      recordsPathLabel.textContent = recordsDir;
    }

    totalDaysBadge.textContent = dates.length ? `${dates.length} 天` : '';
    clearTagFilterBtn.classList.toggle('hidden', !state.searchTag);

    // Tags cloud
    if (!tags.length) {
      sidebarTags.innerHTML = '<span class="muted-hint">记录时输入 #标签 自动归类</span>';
    } else {
      sidebarTags.innerHTML = tags
        .map(t => {
          const active = state.searchMode && state.searchTag === t.tag ? ' active' : '';
          return `<button type="button" class="tag-pill${active}" data-sidebar-tag="${escapeHtml(t.tag)}">#${escapeHtml(t.tag)} <span class="tag-count">${t.count}</span></button>`;
        })
        .join('');
    }

    // Date list (always include today at top even if empty)
    const dateMap = new Map(dates.map(d => [d.date, d]));
    const displayDates = [...dates];
    if (!dateMap.has(state.today)) {
      displayDates.unshift({ date: state.today, count: 0, preview: '暂无记录' });
    }

    dateList.innerHTML = displayDates
      .map(item => {
        const info = formatDateDisplay(item.date);
        const isActive = !state.searchMode && item.date === state.currentDate;
        const label =
          item.date === state.today || item.date === shiftDate(state.today, -1)
            ? `${info.title} · ${item.date.slice(5)}`
            : `${item.date} · ${info.sub}`;
        const pendingBadge = item.pendingFreeNotes
          ? `<span class="date-pending-badge" title="${item.pendingFreeNotes} 条待整理补记">待整理 ${item.pendingFreeNotes}</span>`
          : '';
        return `
          <button type="button" class="date-item${isActive ? ' active' : ''}" data-date="${item.date}">
            <div class="date-item-top">
              <span class="date-item-label">${escapeHtml(label)}${pendingBadge}</span>
              <span class="date-item-count">${item.count}</span>
            </div>
            <div class="date-item-preview">${escapeHtml(item.preview || '暂无记录')}</div>
          </button>
        `;
      })
      .join('');
  }

  function renderQuickTags() {
    const configTags = (state.overview && state.overview.config && state.overview.config.quickTags) || [];
    const recentTags = (state.overview && state.overview.recentTags) || [];
    const merged = Array.from(new Set([...recentTags, ...configTags])).slice(0, 10);

    quickTagsBar.innerHTML = merged
      .map(t => `<button type="button" class="quick-tag-chip" data-insert-tag="${escapeHtml(t)}">#${escapeHtml(t)}</button>`)
      .join('');
  }

  function renderSubBanner() {
    if (state.searchMode) {
      const parts = [];
      if (state.searchTag) parts.push(`#${escapeHtml(state.searchTag)}`);
      if (state.searchQuery) parts.push(`“${escapeHtml(state.searchQuery)}”`);
      const label = parts.length ? parts.join(' + ') : '全部记录';
      subBanner.innerHTML = `
        <span>筛选：<strong>${label}</strong> · 共 ${state.searchResults.length} 条</span>
        <button type="button" id="exitSearchBtn" class="text-btn">返回日期视图</button>
      `;
      const exitBtn = $('exitSearchBtn');
      if (exitBtn) {
        exitBtn.addEventListener('click', exitSearchMode);
      }
      return;
    }

    if (state.activeView !== 'timeline') {
      subBanner.innerHTML = '';
      return;
    }

    const entries = (state.day && state.day.entries) || [];
    const undated = (state.day && state.day.undated) || [];
    const freeNotes = (state.day && state.day.freeNotes) || [];
    if (!entries.length && !undated.length && !freeNotes.length) {
      subBanner.innerHTML = '';
      return;
    }

    const dayTags = Array.from(new Set([...entries, ...undated, ...freeNotes].flatMap(e => e.tags || [])));
    const tagBtns = dayTags
      .map(t => {
        const active = state.activeDayTag === t ? ' active' : '';
        return `<button type="button" class="tag-pill${active}" data-day-tag="${escapeHtml(t)}">#${escapeHtml(t)}</button>`;
      })
      .join('');

    const countParts = [];
    if (entries.length || undated.length) {
      countParts.push(`共 ${entries.length + undated.length} 条记录`);
    }
    if (freeNotes.length) {
      countParts.push(`<span class="pending-pill">${freeNotes.length} 条待整理补记</span>`);
    }

    subBanner.innerHTML = `
      <span>${countParts.join(' · ')}${state.activeDayTag ? `（当前仅看 #${escapeHtml(state.activeDayTag)}）` : ''}</span>
      <div class="banner-tags">${tagBtns}</div>
    `;
  }

  function renderTimeline() {
    renderViewTabs();
    renderSubBanner();
    composerArea.classList.toggle('hidden', state.searchMode || state.activeView !== 'timeline');

    if (state.searchMode) {
      renderSearchResults();
      return;
    }

    if (state.activeView === 'plan') {
      renderPlanView();
      return;
    }

    if (state.activeView === 'followups') {
      renderFollowupsView();
      return;
    }

    if (state.activeView === 'summary') {
      renderSummaryView();
      return;
    }

    const allEntries = (state.day && state.day.entries) || [];
    const allUndated = (state.day && state.day.undated) || [];
    const allFreeNotes = (state.day && state.day.freeNotes) || [];
    const entries = state.activeDayTag
      ? allEntries.filter(e => (e.tags || []).includes(state.activeDayTag))
      : allEntries;
    const undated = state.activeDayTag
      ? allUndated.filter(u => (u.tags || []).includes(state.activeDayTag))
      : allUndated;
    const freeNotes = state.activeDayTag
      ? allFreeNotes.filter(n => (n.tags || []).includes(state.activeDayTag))
      : allFreeNotes;

    if (!entries.length && !undated.length && !freeNotes.length) {
      timelineContent.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
          </div>
          <p class="empty-title">${state.currentDate === state.today ? '今天还没有记录' : `${state.currentDate} 没有记录`}</p>
          <p class="empty-desc">在下方随手写下刚做的事，回车即可自动打上时间戳；事后补记可切换左下角「自由补记」。</p>
        </div>
      `;
      return;
    }

    const html = entries
      .map(entry => {
        if (state.editingIndex === entry.index) {
          return `
            <div class="entry-row editing" data-index="${entry.index}">
              <div class="edit-header">
                <span class="muted-count">时间</span>
                <input type="time" class="edit-time-input" id="editTimeInput" value="${escapeHtml(entry.time)}">
              </div>
              <textarea class="edit-textarea" id="editTextInput">${escapeHtml(entry.text)}</textarea>
              <div class="edit-actions">
                <button type="button" class="secondary-btn" id="cancelEditBtn">取消</button>
                <button type="button" class="primary-btn" id="saveEditBtn">保存</button>
              </div>
            </div>
          `;
        }

        return `
          <div class="entry-row" data-index="${entry.index}">
            <div class="entry-time">${escapeHtml(entry.time)}</div>
            <div class="entry-dot-col"><span class="entry-dot"></span></div>
            <div class="entry-body">
              <div class="entry-text">${formatEntryHtml(entry.text)}</div>
              <div class="entry-actions">
                <button type="button" class="entry-action-btn edit" data-edit-index="${entry.index}" title="编辑 / 修改时间">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
                </button>
                <button type="button" class="entry-action-btn delete" data-delete-index="${entry.index}" title="删除">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
                </button>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    const undatedHtml = undated.length
      ? `
        <section class="undated-section">
          <div class="section-subtle-header">
            <span>今日其他（未指定时间）</span>
            <span>${undated.length} 条</span>
          </div>
          <div class="undated-list">
            ${undated
              .map(item => {
                if (state.editingUndatedIndex === item.index) {
                  return `
                    <div class="entry-row editing" data-undated-index="${item.index}">
                      <div class="edit-header">
                        <span class="muted-count">可选：补填时间可转入时间线</span>
                        <input type="time" class="edit-time-input" id="editUndatedTimeInput" value="">
                      </div>
                      <textarea class="edit-textarea" id="editUndatedTextInput">${escapeHtml(item.text)}</textarea>
                      <div class="edit-actions">
                        <button type="button" class="secondary-btn" id="cancelUndatedEditBtn">取消</button>
                        <button type="button" class="primary-btn" id="saveUndatedEditBtn">保存</button>
                      </div>
                    </div>
                  `;
                }
                return `
                  <div class="undated-row" data-undated-index="${item.index}">
                    <span class="undated-bullet">•</span>
                    <div class="undated-text">${formatEntryHtml(item.text)}</div>
                    <div class="entry-actions">
                      <button type="button" class="entry-action-btn edit" data-edit-undated="${item.index}" title="编辑 / 补填时间">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
                      </button>
                      <button type="button" class="entry-action-btn delete" data-delete-undated="${item.index}" title="删除">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
                      </button>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </section>
      `
      : '';

    const freeNotesHtml = freeNotes.length
      ? `
        <section class="freenotes-card">
          <div class="freenotes-header">
            <div class="freenotes-title-group">
              <span>自由补记 · 待整理（${freeNotes.length}）</span>
            </div>
            <div class="freenotes-actions">
              <button type="button" class="freenotes-btn freenotes-btn-primary" id="quickParseFreeNotesBtn" title="用本地规则拆分成时间线条目并预览确认">
                本地快拆
              </button>
              <button type="button" class="freenotes-btn" id="copyFreeNotesAiBtn" title="复制整理提示词给 AI，或在 Antigravity 直接说「整理今天时间线」">
                复制给 AI 整理
              </button>
            </div>
          </div>
          <div class="freenotes-list">
            ${freeNotes
              .map(note => {
                if (state.editingFreeNoteIndex === note.index) {
                  return `
                    <div class="freenote-item">
                      <textarea class="edit-textarea" id="editFreeNoteInput">${escapeHtml(note.text)}</textarea>
                      <div class="edit-actions">
                        <button type="button" class="secondary-btn" id="cancelFreeNoteEditBtn">取消</button>
                        <button type="button" class="primary-btn" id="saveFreeNoteEditBtn">保存</button>
                      </div>
                    </div>
                  `;
                }
                const meta = note.recordedAt ? `补记于 ${note.recordedAt}` : '自由补记';
                return `
                  <div class="freenote-item" data-freenote-index="${note.index}">
                    <div class="freenote-meta">${escapeHtml(meta)}</div>
                    <div class="freenote-text">${formatEntryHtml(note.text)}</div>
                    <div class="entry-actions">
                      <button type="button" class="entry-action-btn edit" data-edit-freenote="${note.index}" title="编辑补记">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
                      </button>
                      <button type="button" class="entry-action-btn delete" data-delete-freenote="${note.index}" title="删除补记">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
                      </button>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
          <div class="freenotes-tip">提示：在 Antigravity 说「整理今天时间线」或「复盘今天」，AI 会自动结合你的对话时间戳把补记归位。</div>
        </section>
      `
      : '';

    timelineContent.innerHTML = `
      ${entries.length ? `<div class="timeline-list">${html}</div>` : ''}
      ${undatedHtml}
      ${freeNotesHtml}
    `;

    if (state.editingIndex !== null) {
      const editTextInput = $('editTextInput');
      const editTimeInput = $('editTimeInput');
      const cancelEditBtn = $('cancelEditBtn');
      const saveEditBtn = $('saveEditBtn');
      if (editTextInput) {
        editTextInput.focus();
        editTextInput.setSelectionRange(editTextInput.value.length, editTextInput.value.length);
        editTextInput.addEventListener('keydown', e => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            saveEdit(state.editingIndex, editTimeInput.value, editTextInput.value);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            state.editingIndex = null;
            renderTimeline();
          }
        });
      }
      if (cancelEditBtn) {
        cancelEditBtn.addEventListener('click', () => {
          state.editingIndex = null;
          renderTimeline();
        });
      }
      if (saveEditBtn) {
        saveEditBtn.addEventListener('click', () => {
          saveEdit(state.editingIndex, editTimeInput.value, editTextInput.value);
        });
      }
    }

    if (state.editingUndatedIndex !== null) {
      const editTextInput = $('editUndatedTextInput');
      const editTimeInput = $('editUndatedTimeInput');
      const cancelBtn = $('cancelUndatedEditBtn');
      const saveBtn = $('saveUndatedEditBtn');
      if (editTextInput) {
        editTextInput.focus();
        editTextInput.setSelectionRange(editTextInput.value.length, editTextInput.value.length);
        editTextInput.addEventListener('keydown', e => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            saveUndatedEdit(state.editingUndatedIndex, editTimeInput.value, editTextInput.value);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            state.editingUndatedIndex = null;
            renderTimeline();
          }
        });
      }
      if (cancelBtn) {
        cancelBtn.addEventListener('click', () => {
          state.editingUndatedIndex = null;
          renderTimeline();
        });
      }
      if (saveBtn) {
        saveBtn.addEventListener('click', () => {
          saveUndatedEdit(state.editingUndatedIndex, editTimeInput.value, editTextInput.value);
        });
      }
    }

    if (state.editingFreeNoteIndex !== null) {
      const editInput = $('editFreeNoteInput');
      const cancelBtn = $('cancelFreeNoteEditBtn');
      const saveBtn = $('saveFreeNoteEditBtn');
      if (editInput) {
        editInput.focus();
        editInput.setSelectionRange(editInput.value.length, editInput.value.length);
        editInput.addEventListener('keydown', e => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            saveFreeNoteEdit(state.editingFreeNoteIndex, editInput.value);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            state.editingFreeNoteIndex = null;
            renderTimeline();
          }
        });
      }
      if (cancelBtn) {
        cancelBtn.addEventListener('click', () => {
          state.editingFreeNoteIndex = null;
          renderTimeline();
        });
      }
      if (saveBtn) {
        saveBtn.addEventListener('click', () => {
          saveFreeNoteEdit(state.editingFreeNoteIndex, editInput.value);
        });
      }
    }

    const quickParseBtn = $('quickParseFreeNotesBtn');
    if (quickParseBtn) {
      quickParseBtn.addEventListener('click', openOrganizeModal);
    }
    const copyFreeAiBtn = $('copyFreeNotesAiBtn');
    if (copyFreeAiBtn) {
      copyFreeAiBtn.addEventListener('click', copyFreeNotesOrganizePrompt);
    }
  }

  function renderViewTabs() {
    [tabTimelineBtn, tabPlanBtn, tabFollowupsBtn, tabSummaryBtn].forEach(btn => {
      if (!btn) return;
      btn.classList.toggle('active', !state.searchMode && btn.dataset.view === state.activeView);
    });

    const activeCount = state.followups
      ? state.followups.active.length
      : (state.overview ? state.overview.activeFollowupCount || 0 : 0);
    const staleCount = state.followups
      ? state.followups.active.filter(i => i.staleDays >= 3).length
      : (state.overview ? state.overview.staleFollowupCount || 0 : 0);

    followupCountBadge.textContent = String(activeCount);
    followupCountBadge.classList.toggle('hidden', activeCount === 0);
    followupCountBadge.classList.toggle('stale', staleCount > 0);

    const planDates = (state.overview && state.overview.planDates) || [];
    const hasCurrentPlan = planDates.includes(state.currentDate);
    if (planReadyDot) {
      planReadyDot.classList.toggle('hidden', !hasCurrentPlan);
    }

    const summaryDates = (state.overview && state.overview.summaryDates) || [];
    const hasCurrentSummary = summaryDates.includes(state.currentDate);
    summaryReadyDot.classList.toggle('hidden', !hasCurrentSummary);
  }

  function renderInlineMarkdown(escapedLine) {
    let html = escapedLine;
    // Inline code
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
    // Bold
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    // Markdown links [text](url)
    html = html.replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a class="inline-link" href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
    );
    return html;
  }

  function renderMarkdownSafe(md) {
    const lines = String(md || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const out = [];
    let inUl = false;
    let inOl = false;

    const closeLists = () => {
      if (inUl) { out.push('</ul>'); inUl = false; }
      if (inOl) { out.push('</ol>'); inOl = false; }
    };

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) {
        closeLists();
        continue;
      }

      if (/^---+$/.test(trimmed)) {
        closeLists();
        out.push('<hr>');
        continue;
      }

      const hMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
      if (hMatch) {
        closeLists();
        const level = hMatch[1].length;
        out.push(`<h${level}>${renderInlineMarkdown(escapeHtml(hMatch[2]))}</h${level}>`);
        continue;
      }

      if (trimmed.startsWith('> ')) {
        closeLists();
        out.push(`<blockquote>${renderInlineMarkdown(escapeHtml(trimmed.slice(2)))}</blockquote>`);
        continue;
      }

      const chkMatch = /^[-*]\s+\[([ xX])\]\s+(.+)$/.exec(trimmed);
      if (chkMatch) {
        if (inOl) { out.push('</ol>'); inOl = false; }
        if (!inUl) { out.push('<ul>'); inUl = true; }
        const checked = chkMatch[1].toLowerCase() === 'x' ? '☑ ' : '☐ ';
        out.push(`<li>${checked}${renderInlineMarkdown(escapeHtml(chkMatch[2]))}</li>`);
        continue;
      }

      const ulMatch = /^[-*]\s+(.+)$/.exec(trimmed);
      if (ulMatch) {
        if (inOl) { out.push('</ol>'); inOl = false; }
        if (!inUl) { out.push('<ul>'); inUl = true; }
        out.push(`<li>${renderInlineMarkdown(escapeHtml(ulMatch[1]))}</li>`);
        continue;
      }

      const olMatch = /^\d+\.\s+(.+)$/.exec(trimmed);
      if (olMatch) {
        if (inUl) { out.push('</ul>'); inUl = false; }
        if (!inOl) { out.push('<ol>'); inOl = true; }
        out.push(`<li>${renderInlineMarkdown(escapeHtml(olMatch[1]))}</li>`);
        continue;
      }

      closeLists();
      out.push(`<p>${renderInlineMarkdown(escapeHtml(trimmed))}</p>`);
    }

    closeLists();
    return out.join('\n');
  }

  function renderFollowupsView() {
    const data = state.followups || { active: [], done: [] };
    const activeHtml = data.active.length
      ? data.active
          .map(item => {
            const staleBadge =
              item.staleDays >= 3
                ? `<span class="stale-pill">已挂 ${item.staleDays} 天</span>`
                : '';
            const dateLabel = item.addedDate ? `添加于 ${item.addedDate.slice(5)}` : '';
            return `
              <div class="followup-item">
                <input type="checkbox" class="followup-check" data-fu-toggle="active" data-fu-index="${item.index}" aria-label="标记完成">
                <div class="followup-main">
                  <div class="followup-text">${formatEntryHtml(item.text)}</div>
                  <div class="followup-meta">
                    <span>${escapeHtml(dateLabel)}</span>
                    ${staleBadge}
                  </div>
                </div>
                <button type="button" class="entry-action-btn delete followup-del" data-fu-del="active" data-fu-index="${item.index}" title="删除">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                </button>
              </div>
            `;
          })
          .join('')
      : `
        <div class="empty-state" style="padding: 36px 16px;">
          <p class="empty-title">暂无待跟进事项</p>
          <p class="empty-desc">可在上方随手添加，或在 Antigravity 对话里说「复盘今天」自动从日常记录中提炼。</p>
        </div>
      `;

    const doneHtml = data.done.length
      ? `
        <details class="followup-done-details">
          <summary>已完成归档（${data.done.length}）</summary>
          <div class="followup-list">
            ${data.done
              .map(item => {
                const doneMeta = item.doneDate ? `完成于 ${item.doneDate.slice(5)}` : '已完成';
                return `
                  <div class="followup-item is-done">
                    <input type="checkbox" class="followup-check" checked data-fu-toggle="done" data-fu-index="${item.index}" aria-label="恢复为进行中">
                    <div class="followup-main">
                      <div class="followup-text">${escapeHtml(item.text)}</div>
                      <div class="followup-meta"><span>${escapeHtml(doneMeta)}</span></div>
                    </div>
                    <button type="button" class="entry-action-btn delete followup-del" data-fu-del="done" data-fu-index="${item.index}" title="删除">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                    </button>
                  </div>
                `;
              })
              .join('')}
          </div>
        </details>
      `
      : '';

    timelineContent.innerHTML = `
      <div class="followup-panel">
        <div class="followup-add-bar">
          <input id="newFollowupInput" type="text" placeholder="随手加一条待跟进事项，回车添加…" autocomplete="off">
          <button id="addFollowupBtn" type="button" class="primary-btn">添加</button>
        </div>
        <div class="followup-list">${activeHtml}</div>
        ${doneHtml}
      </div>
    `;

    const inputEl = $('newFollowupInput');
    const addBtn = $('addFollowupBtn');
    if (inputEl && addBtn) {
      let composing = false;
      inputEl.addEventListener('compositionstart', () => { composing = true; });
      inputEl.addEventListener('compositionend', () => { composing = false; });
      inputEl.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !composing && !e.isComposing && e.keyCode !== 229) {
          e.preventDefault();
          addFollowupItem(inputEl.value);
        }
      });
      addBtn.addEventListener('click', () => addFollowupItem(inputEl.value));
    }
  }

  function renderSummaryView() {
    const s = state.summary;
    const weeklies = (s && s.weeklySummaries) || [];
    const dailyActive = !state.activeWeeklyFile;

    const switcherHtml = weeklies.length
      ? `
        <div class="summary-switcher">
          <button type="button" class="chip-btn${dailyActive ? ' active' : ''}" data-summary-mode="daily">
            当日复盘（${escapeHtml(state.currentDate)}）
          </button>
          ${weeklies
            .slice(0, 5)
            .map(
              w => `
              <button type="button" class="chip-btn${state.activeWeeklyFile === w.file ? ' active' : ''}" data-weekly-file="${escapeHtml(w.file)}">
                周报 ${escapeHtml(w.label)}
              </button>
            `
            )
            .join('')}
        </div>
      `
      : '';

    if (!s || !s.exists || !s.markdown.trim()) {
      const label = state.currentDate === state.today ? '今天' : state.currentDate;
      timelineContent.innerHTML = `
        <div class="summary-panel">
          ${switcherHtml}
          <div class="empty-state">
            <div class="empty-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.912 5.813a2 2 0 0 0 1.275 1.275L21 12l-5.813 1.912a2 2 0 0 0-1.275 1.275L12 21l-1.912-5.813a2 2 0 0 0-1.275-1.275L3 12l5.813-1.912a2 2 0 0 0 1.275-1.275L12 3Z"/></svg>
            </div>
            <p class="empty-title">${escapeHtml(label)}还没有 AI 复盘报告</p>
            <p class="empty-desc">在 Antigravity 对话中说一句「复盘今天」（或「复盘本周」），会自动读取记录并把复盘同步到这里。</p>
            <div class="empty-actions">
              <button type="button" id="summaryRefreshBtn" class="secondary-btn">刷新读取</button>
              <button type="button" id="summaryCopyAiBtn" class="primary-btn">复制当日记录给 AI</button>
            </div>
          </div>
        </div>
      `;
      const refBtn = $('summaryRefreshBtn');
      const cpBtn = $('summaryCopyAiBtn');
      if (refBtn) refBtn.addEventListener('click', () => loadSummary(state.currentDate, state.activeWeeklyFile, true));
      if (cpBtn) cpBtn.addEventListener('click', quickCopyCurrentDayForAi);
      return;
    }

    timelineContent.innerHTML = `
      <div class="summary-panel">
        ${switcherHtml}
        <article class="summary-article">${renderMarkdownSafe(s.markdown)}</article>
      </div>
    `;
  }

  async function loadFollowups() {
    state.followups = await api('/api/followups');
    renderViewTabs();
    if (state.activeView === 'followups' && !state.searchMode) {
      renderFollowupsView();
    }
  }

  async function addFollowupItem(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return;
    try {
      const res = await api('/api/followups', {
        method: 'POST',
        body: JSON.stringify({ text })
      });
      state.followups = res.followups;
      state.overview = res.overview;
      onLocalDataMutated();
      renderViewTabs();
      renderFollowupsView();
      const inputEl = $('newFollowupInput');
      if (inputEl) inputEl.focus();
    } catch (err) {
      showToast(err.message);
    }
  }

  async function toggleFollowupItem(list, index, markDone) {
    try {
      const res = await api('/api/followups', {
        method: 'PUT',
        body: JSON.stringify({ list, index, done: markDone })
      });
      state.followups = res.followups;
      state.overview = res.overview;
      onLocalDataMutated();
      renderViewTabs();
      renderFollowupsView();
      showToast(markDone ? '已完成该待跟进项' : '已恢复为进行中');
    } catch (err) {
      showToast(err.message);
    }
  }

  async function deleteFollowupItem(list, index) {
    try {
      const res = await api('/api/followups', {
        method: 'DELETE',
        body: JSON.stringify({ list, index })
      });
      state.followups = res.followups;
      state.overview = res.overview;
      onLocalDataMutated();
      renderViewTabs();
      renderFollowupsView();
      showToast('已删除待跟进项');
    } catch (err) {
      showToast(err.message);
    }
  }

  async function loadSummary(dateStr, weeklyFile = '', notify = false) {
    const query = weeklyFile
      ? `file=${encodeURIComponent(weeklyFile)}`
      : `date=${encodeURIComponent(dateStr || state.currentDate)}`;
    state.summary = await api(`/api/summary?${query}`);
    renderViewTabs();
    if (state.activeView === 'summary' && !state.searchMode) {
      renderSummaryView();
    }
    if (notify) {
      showToast(state.summary.exists ? '已读取最新复盘报告' : '尚未检测到该日期的复盘文件');
    }
  }

  function renderInteractivePlanMarkdown(md) {
    const lines = String(md || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const out = [];
    let inUl = false;
    let inOl = false;
    let inTaskUl = false;

    const closeLists = () => {
      if (inUl) { out.push('</ul>'); inUl = false; }
      if (inOl) { out.push('</ol>'); inOl = false; }
      if (inTaskUl) { out.push('</ul>'); inTaskUl = false; }
    };

    lines.forEach((rawLine, lineIdx) => {
      const trimmed = rawLine.trim();
      if (!trimmed) {
        closeLists();
        return;
      }

      if (/^---+$/.test(trimmed)) {
        closeLists();
        out.push('<hr>');
        return;
      }

      const hMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
      if (hMatch) {
        closeLists();
        const level = hMatch[1].length;
        out.push(`<h${level}>${renderInlineMarkdown(escapeHtml(hMatch[2]))}</h${level}>`);
        return;
      }

      if (trimmed.startsWith('> ')) {
        closeLists();
        out.push(`<blockquote>${renderInlineMarkdown(escapeHtml(trimmed.slice(2)))}</blockquote>`);
        return;
      }

      const chkMatch = /^[-*]\s+\[([ xX])\]\s+(.+)$/.exec(trimmed);
      if (chkMatch) {
        if (inUl) { out.push('</ul>'); inUl = false; }
        if (inOl) { out.push('</ol>'); inOl = false; }
        if (!inTaskUl) { out.push('<ul class="plan-task-list">'); inTaskUl = true; }
        const isDone = chkMatch[1].toLowerCase() === 'x';
        out.push(`
          <li class="plan-task-item${isDone ? ' is-done' : ''}">
            <input type="checkbox" class="plan-task-check" data-plan-line="${lineIdx}" ${isDone ? 'checked' : ''} aria-label="勾选完成计划项">
            <span class="plan-task-text">${renderInlineMarkdown(escapeHtml(chkMatch[2]))}</span>
          </li>
        `);
        return;
      }

      const ulMatch = /^[-*]\s+(.+)$/.exec(trimmed);
      if (ulMatch) {
        if (inTaskUl) { out.push('</ul>'); inTaskUl = false; }
        if (inOl) { out.push('</ol>'); inOl = false; }
        if (!inUl) { out.push('<ul>'); inUl = true; }
        out.push(`<li>${renderInlineMarkdown(escapeHtml(ulMatch[1]))}</li>`);
        return;
      }

      const olMatch = /^\d+\.\s+(.+)$/.exec(trimmed);
      if (olMatch) {
        if (inTaskUl) { out.push('</ul>'); inTaskUl = false; }
        if (inUl) { out.push('</ul>'); inUl = false; }
        if (!inOl) { out.push('<ol>'); inOl = true; }
        out.push(`<li>${renderInlineMarkdown(escapeHtml(olMatch[1]))}</li>`);
        return;
      }

      closeLists();
      out.push(`<p>${renderInlineMarkdown(escapeHtml(trimmed))}</p>`);
    });

    closeLists();
    return out.join('\n');
  }

  function renderPlanView() {
    const p = state.plan;
    const label = state.currentDate === state.today ? '今天' : state.currentDate;

    if (state.planEditing) {
      const initialMd = (p && p.markdown) || `# ${state.currentDate} 行动计划\n\n## 核心必做（Top 1~3）\n- [ ] \n\n## 顺手办事池\n- [ ] \n`;
      timelineContent.innerHTML = `
        <div class="summary-panel">
          <div class="plan-toolbar">
            <span class="muted-count">编辑 ${escapeHtml(state.currentDate)} 行动计划（Markdown）</span>
            <div class="plan-toolbar-actions">
              <button type="button" id="openProjectsFromPlanBtn" class="secondary-btn">主线档案</button>
            </div>
          </div>
          <div class="plan-editor-box">
            <textarea id="planEditorTextarea" class="export-preview" rows="15">${escapeHtml(initialMd)}</textarea>
            <div class="plan-editor-actions">
              <button type="button" id="cancelPlanEditBtn" class="secondary-btn">取消</button>
              <button type="button" id="savePlanEditBtn" class="primary-btn">保存计划</button>
            </div>
          </div>
        </div>
      `;
      const projBtn = $('openProjectsFromPlanBtn');
      const cancelBtn = $('cancelPlanEditBtn');
      const saveBtn = $('savePlanEditBtn');
      const ta = $('planEditorTextarea');
      if (projBtn) projBtn.addEventListener('click', openProjectsModal);
      if (cancelBtn) cancelBtn.addEventListener('click', () => { state.planEditing = false; renderPlanView(); });
      if (saveBtn && ta) saveBtn.addEventListener('click', () => savePlanMarkdown(ta.value));
      return;
    }

    if (!p || !p.exists || !p.markdown.trim()) {
      timelineContent.innerHTML = `
        <div class="summary-panel">
          <div class="plan-toolbar">
            <span class="muted-count">${escapeHtml(state.currentDate)} 行动计划</span>
            <div class="plan-toolbar-actions">
              <button type="button" id="openProjectsFromPlanBtn" class="secondary-btn">主线档案</button>
            </div>
          </div>
          <div class="empty-state">
            <div class="empty-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
            </div>
            <p class="empty-title">${escapeHtml(label)}还没有行动计划</p>
            <p class="empty-desc">在 Antigravity 说一句「安排今天」或「复盘今天」，私人秘书会自动结合你的主线实验与待跟进排好计划并同步到这里。</p>
            <div class="empty-actions">
              <button type="button" id="planRefreshBtn" class="secondary-btn">刷新读取</button>
              <button type="button" id="startManualPlanBtn" class="primary-btn">手动写计划</button>
            </div>
          </div>
        </div>
      `;
      const projBtn = $('openProjectsFromPlanBtn');
      const refBtn = $('planRefreshBtn');
      const manBtn = $('startManualPlanBtn');
      if (projBtn) projBtn.addEventListener('click', openProjectsModal);
      if (refBtn) refBtn.addEventListener('click', () => loadPlan(state.currentDate, true));
      if (manBtn) manBtn.addEventListener('click', () => { state.planEditing = true; renderPlanView(); });
      return;
    }

    const total = p.totalTasks || 0;
    const done = p.completedTasks || 0;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;

    timelineContent.innerHTML = `
      <div class="summary-panel">
        <div class="plan-toolbar">
          <div class="plan-progress-wrap">
            <span>${total > 0 ? `已完成 ${done} / ${total}` : `${escapeHtml(state.currentDate)} 行动计划`}</span>
            ${total > 0 ? `<div class="plan-progress-bar"><div class="plan-progress-fill" style="width:${pct}%"></div></div>` : ''}
          </div>
          <div class="plan-toolbar-actions">
            <button type="button" id="openProjectsFromPlanBtn" class="secondary-btn">主线档案</button>
            <button type="button" id="editPlanBtn" class="secondary-btn">编辑</button>
          </div>
        </div>
        <article class="summary-article">${renderInteractivePlanMarkdown(p.markdown)}</article>
      </div>
    `;

    const projBtn = $('openProjectsFromPlanBtn');
    const editBtn = $('editPlanBtn');
    if (projBtn) projBtn.addEventListener('click', openProjectsModal);
    if (editBtn) editBtn.addEventListener('click', () => { state.planEditing = true; renderPlanView(); });
  }

  async function loadPlan(dateStr, notify = false) {
    const d = dateStr || state.currentDate;
    state.plan = await api(`/api/plan?date=${encodeURIComponent(d)}`);
    renderViewTabs();
    if (state.activeView === 'plan' && !state.searchMode) {
      renderPlanView();
    }
    if (notify) {
      showToast(state.plan.exists ? '已读取最新行动计划' : '尚未检测到该日期的计划文件');
    }
  }

  async function togglePlanLine(lineIndex, done) {
    try {
      const res = await api('/api/plan/toggle', {
        method: 'PUT',
        body: JSON.stringify({ date: state.currentDate, lineIndex, done })
      });
      state.plan = res.plan;
      state.overview = res.overview;
      onLocalDataMutated();
      renderViewTabs();
      renderPlanView();
    } catch (err) {
      showToast(err.message);
    }
  }

  async function savePlanMarkdown(markdown) {
    try {
      const res = await api('/api/plan', {
        method: 'PUT',
        body: JSON.stringify({ date: state.currentDate, markdown })
      });
      state.plan = res.plan;
      state.overview = res.overview;
      state.planEditing = false;
      onLocalDataMutated();
      renderViewTabs();
      renderPlanView();
      showToast('行动计划已保存');
    } catch (err) {
      showToast(err.message);
    }
  }

  function renderProjectsModalContent() {
    const data = state.projects || { exists: false, markdown: '', template: '' };
    const editing = state.projectsEditing;
    projectsPreview.classList.toggle('hidden', editing);
    projectsEditor.classList.toggle('hidden', !editing);
    saveProjectsBtn.classList.toggle('hidden', !editing);
    toggleProjectsEditBtn.textContent = editing ? '取消编辑' : '编辑档案';

    if (editing) {
      projectsEditor.value = data.exists && data.markdown ? data.markdown : (data.template || '');
      projectsEditor.focus();
    } else if (data.exists && data.markdown.trim()) {
      projectsPreview.innerHTML = renderMarkdownSafe(data.markdown);
    } else {
      projectsPreview.innerHTML = '<p class="empty-desc">尚未建立主线档案。你可以在 Antigravity 里随口交代你的实验主线和 DDL，或者点左下角「编辑档案」先写几条。</p>';
    }
  }

  async function openProjectsModal() {
    try {
      state.projects = await api('/api/projects');
      state.projectsEditing = false;
      renderProjectsModalContent();
      projectsModal.classList.remove('hidden');
    } catch (err) {
      showToast(err.message);
    }
  }

  function closeProjectsModal() {
    projectsModal.classList.add('hidden');
    state.projectsEditing = false;
  }

  async function switchView(view) {
    state.searchMode = false;
    state.activeView = view;
    state.planEditing = false;
    if (view === 'plan') {
      await loadPlan(state.currentDate);
    } else if (view === 'followups') {
      await loadFollowups();
    } else if (view === 'summary') {
      state.activeWeeklyFile = '';
      await loadSummary(state.currentDate, '');
    }
    renderHeader();
    renderSidebar();
    renderTimeline();
  }

  function renderSearchResults() {
    if (!state.searchResults.length) {
      timelineContent.innerHTML = `
        <div class="empty-state">
          <p class="empty-title">没有找到匹配的记录</p>
          <p class="empty-desc">换个关键词或清除标签筛选试试。</p>
        </div>
      `;
      return;
    }

    const grouped = new Map();
    for (const item of state.searchResults) {
      if (!grouped.has(item.date)) grouped.set(item.date, []);
      grouped.get(item.date).push(item);
    }

    const html = Array.from(grouped.entries())
      .map(([date, items]) => {
        const info = formatDateDisplay(date);
        const cards = items
          .map(
            item => `
            <div class="search-result-card" data-jump-date="${date}">
              <div class="search-result-time">${escapeHtml(item.time)}</div>
              <div class="search-result-text">${formatEntryHtml(item.text, state.searchQuery)}</div>
            </div>
          `
          )
          .join('');
        return `
          <div class="search-group">
            <div class="search-group-date">
              <span>${escapeHtml(date)} · ${escapeHtml(info.sub)}</span>
              <span>${items.length} 条</span>
            </div>
            ${cards}
          </div>
        `;
      })
      .join('');

    timelineContent.innerHTML = html;
  }

  // Data operations
  async function refreshOverview() {
    const overview = await api('/api/overview');
    state.overview = overview;
    state.today = overview.today;
    applyTheme(overview.config.theme);
    renderSidebar();
    renderQuickTags();
    renderHeader();
  }

  async function loadDay(dateStr, scrollToBottom = false) {
    state.searchMode = false;
    state.searchTag = '';
    state.editingIndex = null;
    state.editingFreeNoteIndex = null;
    state.editingUndatedIndex = null;
    state.activeDayTag = '';
    state.currentDate = dateStr;
    globalSearchInput.value = '';

    const day = await api(`/api/day?date=${encodeURIComponent(dateStr)}`);
    state.day = day;
    state.activeWeeklyFile = '';
    state.planEditing = false;
    if (state.activeView === 'plan') {
      await loadPlan(dateStr);
    } else if (state.activeView === 'summary') {
      await loadSummary(dateStr, '');
    }
    renderHeader();
    renderSidebar();
    renderTimeline();

    if (scrollToBottom) {
      requestAnimationFrame(() => {
        timelineContainer.scrollTop = timelineContainer.scrollHeight;
      });
    }
  }

  async function submitNewEntry() {
    const text = entryInput.value.trim();
    if (!text) return;

    if (state.freeMode) {
      submitEntryBtn.disabled = true;
      try {
        const data = await api('/api/day/freenote', {
          method: 'POST',
          body: JSON.stringify({
            date: state.currentDate,
            text
          })
        });
        state.day = data.day;
        state.overview = data.overview;
        state.activeDayTag = '';
        entryInput.value = '';
        autoResizeTextarea(entryInput);
        renderSidebar();
        renderQuickTags();
        renderTimeline();
        onLocalDataMutated();
        showToast('已暂存到「自由补记」，可点「本地快拆」或交给 AI 整理');
        requestAnimationFrame(() => {
          timelineContainer.scrollTop = timelineContainer.scrollHeight;
        });
      } catch (err) {
        showToast(err.message);
      } finally {
        submitEntryBtn.disabled = false;
        entryInput.focus();
      }
      return;
    }

    const payload = {
      date: state.currentDate,
      text
    };
    if (state.customTimeEnabled && customTimeInput.value) {
      payload.time = customTimeInput.value;
    }

    submitEntryBtn.disabled = true;
    try {
      const data = await api('/api/day/entry', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      state.day = data.day;
      state.overview = data.overview;
      state.activeDayTag = '';
      entryInput.value = '';
      autoResizeTextarea(entryInput);

      // Reset custom time after backfilling so next note uses live time
      if (state.customTimeEnabled) {
        setCustomTimeMode(false);
      }

      renderSidebar();
      renderQuickTags();
      renderTimeline();
      onLocalDataMutated();
      requestAnimationFrame(() => {
        timelineContainer.scrollTop = timelineContainer.scrollHeight;
      });
    } catch (err) {
      showToast(err.message);
    } finally {
      submitEntryBtn.disabled = false;
      entryInput.focus();
    }
  }

  async function saveFreeNoteEdit(index, text) {
    const cleanText = text.trim();
    if (!cleanText) {
      showToast('补记内容不能为空');
      return;
    }
    try {
      const data = await api('/api/day/freenote', {
        method: 'PUT',
        body: JSON.stringify({ date: state.currentDate, index, text: cleanText })
      });
      state.day = data.day;
      state.overview = data.overview;
      state.editingFreeNoteIndex = null;
      renderSidebar();
      renderQuickTags();
      renderTimeline();
      onLocalDataMutated();
      showToast('已更新自由补记');
    } catch (err) {
      showToast(err.message);
    }
  }

  async function deleteFreeNote(index) {
    try {
      const data = await api('/api/day/freenote', {
        method: 'DELETE',
        body: JSON.stringify({ date: state.currentDate, index })
      });
      state.day = data.day;
      state.overview = data.overview;
      state.editingFreeNoteIndex = null;
      renderSidebar();
      renderQuickTags();
      renderTimeline();
      onLocalDataMutated();
      showToast('已删除自由补记');
    } catch (err) {
      showToast(err.message);
    }
  }

  async function saveUndatedEdit(index, time, text) {
    const cleanText = text.trim();
    if (!cleanText) {
      showToast('内容不能为空');
      return;
    }
    try {
      const data = await api('/api/day/undated', {
        method: 'PUT',
        body: JSON.stringify({
          date: state.currentDate,
          index,
          time: (time || '').trim(),
          text: cleanText
        })
      });
      state.day = data.day;
      state.overview = data.overview;
      state.editingUndatedIndex = null;
      renderSidebar();
      renderQuickTags();
      renderTimeline();
      onLocalDataMutated();
      showToast((time || '').trim() ? '已补填时间并归入时间线' : '已保存修改');
    } catch (err) {
      showToast(err.message);
    }
  }

  async function deleteUndated(index) {
    try {
      const data = await api('/api/day/undated', {
        method: 'DELETE',
        body: JSON.stringify({ date: state.currentDate, index })
      });
      state.day = data.day;
      state.overview = data.overview;
      state.editingUndatedIndex = null;
      renderSidebar();
      renderQuickTags();
      renderTimeline();
      onLocalDataMutated();
      showToast('已删除事项');
    } catch (err) {
      showToast(err.message);
    }
  }

  function renderOrganizeRows() {
    if (!state.organizeDraft) return;
    const items = state.organizeDraft.items;
    if (!items.length) {
      organizeRows.innerHTML = '<div class="muted-hint">暂无条目，点击下方「+ 新增一条」添加。</div>';
      return;
    }
    organizeRows.innerHTML = items
      .map(
        (item, idx) => `
        <div class="organize-row" data-org-idx="${idx}">
          <input type="time" class="organize-time-input" data-org-time="${idx}" value="${escapeHtml(item.time || '')}" title="留空将归入「今日其他」">
          <input type="text" class="organize-text-input" data-org-text="${idx}" value="${escapeHtml(item.text || '')}" placeholder="事件内容（可加 #标签）">
          <button type="button" class="entry-action-btn delete" data-org-del="${idx}" title="移除此条">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
          </button>
        </div>
      `
      )
      .join('');
  }

  async function openOrganizeModal() {
    const freeNotes = (state.day && state.day.freeNotes) || [];
    if (!freeNotes.length) return;
    try {
      const noteIndexes = freeNotes.map(n => n.index);
      const parsed = await api('/api/day/freenote/parse', {
        method: 'POST',
        body: JSON.stringify({ date: state.currentDate, noteIndexes })
      });
      const items = [
        ...(parsed.entries || []).map(e => ({ time: e.time || '', text: e.text || '' })),
        ...(parsed.undated || []).map(u => ({ time: '', text: u.text || '' }))
      ];
      if (!items.length) {
        for (const n of freeNotes) {
          items.push({ time: '', text: n.text });
        }
      }
      state.organizeDraft = { noteIndexes, items };
      renderOrganizeRows();
      organizeModal.classList.remove('hidden');
    } catch (err) {
      showToast(err.message);
    }
  }

  function closeOrganizeModal() {
    organizeModal.classList.add('hidden');
    state.organizeDraft = null;
  }

  async function applyOrganizeDraft() {
    if (!state.organizeDraft) return;
    const entries = [];
    const undated = [];
    for (const item of state.organizeDraft.items) {
      const txt = String(item.text || '').trim();
      const t = String(item.time || '').trim();
      if (!txt) continue;
      if (t) {
        entries.push({ time: t, text: txt });
      } else {
        undated.push({ text: txt });
      }
    }
    if (!entries.length && !undated.length) {
      showToast('至少保留一条有效内容');
      return;
    }
    applyOrganizeBtn.disabled = true;
    try {
      const data = await api('/api/day/freenote/apply', {
        method: 'POST',
        body: JSON.stringify({
          date: state.currentDate,
          noteIndexes: state.organizeDraft.noteIndexes,
          entries,
          undated
        })
      });
      state.day = data.day;
      state.overview = data.overview;
      closeOrganizeModal();
      renderSidebar();
      renderQuickTags();
      renderTimeline();
      onLocalDataMutated();
      showToast(`已归入时间线（${entries.length} 条定时${undated.length ? `，${undated.length} 条今日其他` : ''}）`);
    } catch (err) {
      showToast(err.message);
    } finally {
      applyOrganizeBtn.disabled = false;
    }
  }

  async function copyFreeNotesOrganizePrompt() {
    const d = state.currentDate || state.today;
    const rawMd = (state.day && state.day.rawMarkdown) || '';
    const prompt = `请帮我把 ${d} 日志中的「自由补记（待整理）」拆解并按时间顺序归入当天时间线（E:\\DailyLog\\records\\${d}.md）：
- 明确提到时间的按 HH:mm 排入时间线，模糊时间标 *(约)* 并可对照当天对话记录校准
- 完全记不清时间的放入「## 今日其他」，不要编造假时间戳
- 归位后清空已整理的自由补记

---
${rawMd.trim()}`;
    const ok = await copyText(prompt);
    if (ok) {
      showToast('已复制整理指令！也可直接在 Antigravity 说「整理今天时间线」');
    } else {
      showToast('复制失败，请稍后重试');
    }
  }

  async function saveEdit(index, time, text) {
    const cleanText = text.trim();
    if (!cleanText) {
      showToast('内容不能为空');
      return;
    }
    try {
      const data = await api('/api/day/entry', {
        method: 'PUT',
        body: JSON.stringify({
          date: state.currentDate,
          index,
          time,
          text: cleanText
        })
      });
      state.day = data.day;
      state.overview = data.overview;
      state.editingIndex = null;
      renderSidebar();
      renderQuickTags();
      renderTimeline();
      onLocalDataMutated();
      showToast('已保存修改');
    } catch (err) {
      showToast(err.message);
    }
  }

  async function deleteEntry(index) {
    try {
      const data = await api('/api/day/entry', {
        method: 'DELETE',
        body: JSON.stringify({
          date: state.currentDate,
          index
        })
      });
      state.day = data.day;
      state.overview = data.overview;
      state.editingIndex = null;
      renderSidebar();
      renderQuickTags();
      renderTimeline();
      onLocalDataMutated();
      showToast('已删除记录');
    } catch (err) {
      showToast(err.message);
    }
  }

  async function runSearch(query, tag) {
    const q = (query || '').trim();
    const t = (tag || '').trim().replace(/^#/, '');
    if (!q && !t) {
      exitSearchMode();
      return;
    }
    state.searchMode = true;
    state.searchQuery = q;
    state.searchTag = t;
    state.editingIndex = null;

    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (t) params.set('tag', t);

    const data = await api(`/api/search?${params.toString()}`);
    state.searchResults = data.results || [];
    renderHeader();
    renderSidebar();
    renderTimeline();
  }

  function exitSearchMode() {
    state.searchMode = false;
    state.searchQuery = '';
    state.searchTag = '';
    globalSearchInput.value = '';
    renderHeader();
    renderSidebar();
    renderTimeline();
  }

  // Export & AI Copy
  async function quickCopyCurrentDayForAi() {
    try {
      const targetDate = state.currentDate || state.today;
      const data = await api(
        `/api/export?from=${encodeURIComponent(targetDate)}&to=${encodeURIComponent(targetDate)}&mode=ai`
      );
      if (!data.entryCount) {
        showToast(`${targetDate} 还没有记录可复制`);
        return;
      }
      const ok = await copyText(data.text);
      if (ok) {
        const label = targetDate === state.today ? '今天' : targetDate;
        showToast(`已复制${label} ${data.entryCount} 条记录（含 AI 总结提示词）`);
      } else {
        showToast('复制失败，请手动打开导出弹窗复制');
      }
    } catch (err) {
      showToast(err.message);
    }
  }

  async function refreshExportPreview() {
    const from = exportFromInput.value || state.today;
    const to = exportToInput.value || from;
    if (from > to) {
      exportStatsText.textContent = '开始日期不能晚于结束日期';
      exportPreview.value = '';
      return;
    }
    try {
      const data = await api(
        `/api/export?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&mode=${state.exportMode}`
      );
      exportStatsText.textContent = data.entryCount
        ? `共 ${data.dayCount} 天 · ${data.entryCount} 条记录`
        : '所选范围内暂无记录';
      exportPreview.value = data.text || '';
    } catch (err) {
      exportStatsText.textContent = err.message;
      exportPreview.value = '';
    }
  }

  function applyExportPreset(range) {
    const today = state.today || localTodayStr();
    let from = today;
    let to = today;
    if (range === 'current') {
      from = state.currentDate || today;
      to = from;
    } else if (range === 'last7') {
      from = shiftDate(today, -6);
      to = today;
    } else if (range === 'month') {
      from = `${today.slice(0, 7)}-01`;
      to = today;
    }
    exportFromInput.value = from;
    exportToInput.value = to;
    document.querySelectorAll('.range-presets .chip-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.range === range);
    });
    refreshExportPreview();
  }

  function openExportModal() {
    if (state.overview && state.overview.config) {
      aiPromptTextarea.value = state.overview.config.aiPromptTemplate || '';
    }
    state.exportMode = 'ai';
    document.querySelectorAll('.segmented-control .seg-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mode === 'ai');
    });
    exportModal.classList.remove('hidden');
    applyExportPreset(state.currentDate === state.today ? 'today' : 'current');
  }

  function closeExportModal() {
    exportModal.classList.add('hidden');
  }

  // GitHub Sync UI & Actions
  let autoSyncTimer = null;

  function renderSyncUi() {
    const s = state.syncStatus;
    const busy = state.syncBusy;

    syncIconCloud.classList.toggle('hidden', busy);
    syncIconSpin.classList.toggle('hidden', !busy);
    syncBtn.disabled = busy;

    syncDot.className = 'sync-dot';
    if (!s || !s.configured) {
      syncDot.classList.add('hidden');
      syncBtn.title = '配置 GitHub 云同步';
    } else if (s.pendingCount > 0) {
      syncDot.classList.add('pending');
      syncBtn.title = `点击同步到 GitHub（${s.pendingCount} 项待同步）`;
    } else {
      syncDot.classList.add('synced');
      syncBtn.title = s.lastSyncAt
        ? `点击立即同步 GitHub · 上次：${s.lastSyncAt}`
        : '点击立即同步 GitHub';
    }

    if (s) {
      syncStatusBadge.textContent = s.configured ? '已连接 GitHub' : '尚未配置';
      syncStatusBadge.classList.toggle('connected', Boolean(s.configured));
      syncLastTime.textContent = s.lastSyncAt ? `上次：${s.lastSyncAt}` : '';
      if (s.configured) {
        syncStatusMsg.textContent = s.pendingCount > 0
          ? `本地有 ${s.pendingCount} 个文件待同步 · ${s.lastSyncMessage || '已就绪'}`
          : (s.lastSyncMessage || '本地与 GitHub 已保持同步');
      } else {
        syncStatusMsg.innerHTML = '仅同步 <code>records/</code> 下的纯文本 Markdown 日记，支持多端无损自动合并。';
      }
      syncGuideBox.classList.toggle('hidden', Boolean(s.configured));
      saveAndSyncBtn.textContent = busy
        ? '同步中…'
        : (s.configured ? '保存并立即同步' : '连接并立即同步');
      saveAndSyncBtn.disabled = busy;
    }
  }

  async function refreshSyncStatus() {
    try {
      state.syncStatus = await api('/api/sync/status');
      renderSyncUi();
    } catch (_) {}
  }

  function openSyncModal() {
    syncErrorBox.classList.add('hidden');
    syncErrorBox.textContent = '';
    if (state.syncStatus) {
      syncRemoteInput.value = state.syncStatus.remoteUrl || '';
      syncAutoStartChk.checked = Boolean(state.syncStatus.autoSyncOnStart);
      syncAutoChangeChk.checked = Boolean(state.syncStatus.autoSyncOnChange);
    }
    renderSyncUi();
    syncModal.classList.remove('hidden');
    if (!syncRemoteInput.value) {
      syncRemoteInput.focus();
    }
  }

  function closeSyncModal() {
    syncModal.classList.add('hidden');
  }

  async function triggerSyncNow(silent = false) {
    if (state.syncBusy) return;
    state.syncBusy = true;
    renderSyncUi();
    try {
      const res = await api('/api/sync/now', { method: 'POST' });
      state.syncStatus = res.status;
      if (res.overview) {
        state.overview = res.overview;
        renderSidebar();
        renderQuickTags();
      }
      if (!state.searchMode && state.currentDate) {
        const day = await api(`/api/day?date=${encodeURIComponent(state.currentDate)}`);
        state.day = day;
      }
      if (state.activeView === 'plan') {
        await loadPlan(state.currentDate);
      } else if (state.activeView === 'followups') {
        await loadFollowups();
      } else if (state.activeView === 'summary') {
        await loadSummary(state.currentDate, state.activeWeeklyFile);
      }
      renderTimeline();
      if (!silent) {
        showToast(`GitHub 同步成功：${res.message}`);
      }
    } catch (err) {
      if (!silent) {
        showToast(`同步失败：${err.message}`);
      }
      syncDot.className = 'sync-dot error';
    } finally {
      state.syncBusy = false;
      renderSyncUi();
    }
  }

  function onLocalDataMutated() {
    if (!state.syncStatus || !state.syncStatus.configured) return;
    state.syncStatus.pendingCount = Math.max(1, state.syncStatus.pendingCount || 0);
    renderSyncUi();
    if (state.syncStatus.autoSyncOnChange) {
      clearTimeout(autoSyncTimer);
      autoSyncTimer = setTimeout(() => {
        triggerSyncNow(true);
      }, 20000);
    }
  }

  // Composer helpers
  function autoResizeTextarea(el) {
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 150) + 'px';
  }

  function setCustomTimeMode(enabled) {
    if (enabled && state.freeMode) {
      setFreeMode(false);
    }
    state.customTimeEnabled = enabled;
    timeModeBtn.classList.toggle('hidden', enabled || state.freeMode);
    customTimeWrap.classList.toggle('hidden', !enabled);
    if (enabled) {
      customTimeInput.value = localTimeStr();
      customTimeInput.focus();
    }
  }

  function setFreeMode(enabled) {
    state.freeMode = Boolean(enabled);
    if (state.freeMode && state.customTimeEnabled) {
      state.customTimeEnabled = false;
      customTimeWrap.classList.add('hidden');
    }
    timeModeBtn.classList.toggle('hidden', state.freeMode || state.customTimeEnabled);
    freeModeBtn.classList.toggle('active', state.freeMode);
    composerBox.classList.toggle('free-mode', state.freeMode);
    if (state.freeMode) {
      entryInput.placeholder = '自由补记：比如“三点改图，四点半开组会，六点吃晚饭”…回车暂存，后续可快拆或交给 AI 归位';
      composerHint.textContent = 'Enter 暂存补记 · Shift+Enter 换行 · 再点「自由补记」切回自动时间';
    } else {
      entryInput.placeholder = '此刻做了什么？回车即记，Shift+Enter 换行，可加 #标签…';
      composerHint.textContent = 'Enter 记录 · Shift+Enter 换行';
    }
    entryInput.focus();
  }

  function insertTagIntoInput(tag) {
    const token = `#${tag} `;
    const val = entryInput.value;
    const start = entryInput.selectionStart ?? val.length;
    const end = entryInput.selectionEnd ?? val.length;
    const prefix = val.slice(0, start);
    const needsSpace = prefix.length > 0 && !/\s$/.test(prefix);
    const insertStr = (needsSpace ? ' ' : '') + token;
    entryInput.value = prefix + insertStr + val.slice(end);
    const nextPos = start + insertStr.length;
    entryInput.setSelectionRange(nextPos, nextPos);
    autoResizeTextarea(entryInput);
    entryInput.focus();
  }

  function toggleSidebar(force) {
    const next = typeof force === 'boolean' ? force : !appEl.classList.contains('sidebar-open');
    appEl.classList.toggle('sidebar-open', next);
  }

  function closeNarrowSidebar() {
    if (window.innerWidth <= 780) {
      toggleSidebar(false);
    }
  }

  // Event bindings
  toggleSidebarBtn.addEventListener('click', () => toggleSidebar());
  closeSidebarBtn.addEventListener('click', () => toggleSidebar(false));
  sidebarBackdrop.addEventListener('click', () => toggleSidebar(false));

  prevDayBtn.addEventListener('click', () => loadDay(shiftDate(state.currentDate, -1)));
  nextDayBtn.addEventListener('click', () => loadDay(shiftDate(state.currentDate, 1)));
  backToTodayBtn.addEventListener('click', () => loadDay(state.today, true));

  dateTitleBtn.addEventListener('click', () => {
    if (hiddenDatePicker.showPicker) {
      hiddenDatePicker.showPicker();
    } else {
      hiddenDatePicker.click();
    }
  });
  hiddenDatePicker.addEventListener('change', () => {
    if (hiddenDatePicker.value) {
      loadDay(hiddenDatePicker.value);
    }
  });

  quickCopyAiBtn.addEventListener('click', quickCopyCurrentDayForAi);
  openExportModalBtn.addEventListener('click', openExportModal);
  closeExportModalBtn.addEventListener('click', closeExportModal);
  cancelExportBtn.addEventListener('click', closeExportModal);
  exportModal.addEventListener('click', e => {
    if (e.target === exportModal) closeExportModal();
  });

  // Sync button & modal events
  syncBtn.addEventListener('click', () => {
    if (state.syncStatus && state.syncStatus.configured) {
      triggerSyncNow(false);
    } else {
      openSyncModal();
    }
  });
  menuSyncSettingsBtn.addEventListener('click', openSyncModal);
  closeSyncModalBtn.addEventListener('click', closeSyncModal);
  cancelSyncBtn.addEventListener('click', closeSyncModal);
  syncModal.addEventListener('click', e => {
    if (e.target === syncModal) closeSyncModal();
  });

  saveAndSyncBtn.addEventListener('click', async () => {
    const remoteUrl = syncRemoteInput.value.trim();
    if (!remoteUrl) {
      syncErrorBox.textContent = '请先粘贴你的 GitHub 私有仓库地址';
      syncErrorBox.classList.remove('hidden');
      syncRemoteInput.focus();
      return;
    }
    syncErrorBox.classList.add('hidden');
    state.syncBusy = true;
    renderSyncUi();
    try {
      const res = await api('/api/sync/setup', {
        method: 'POST',
        body: JSON.stringify({
          remoteUrl,
          autoSyncOnStart: syncAutoStartChk.checked,
          autoSyncOnChange: syncAutoChangeChk.checked
        })
      });
      state.syncStatus = res.status;
      if (res.overview) {
        state.overview = res.overview;
        renderSidebar();
        renderQuickTags();
      }
      if (!state.searchMode && state.currentDate) {
        state.day = await api(`/api/day?date=${encodeURIComponent(state.currentDate)}`);
        renderTimeline();
      }
      showToast(`GitHub 已连接：${res.message}`);
      closeSyncModal();
    } catch (err) {
      syncErrorBox.textContent = err.message;
      syncErrorBox.classList.remove('hidden');
      await refreshSyncStatus();
    } finally {
      state.syncBusy = false;
      renderSyncUi();
    }
  });

  document.querySelectorAll('.range-presets .chip-btn').forEach(btn => {
    btn.addEventListener('click', () => applyExportPreset(btn.dataset.range));
  });

  exportFromInput.addEventListener('change', () => {
    document.querySelectorAll('.range-presets .chip-btn').forEach(b => b.classList.remove('active'));
    refreshExportPreview();
  });
  exportToInput.addEventListener('change', () => {
    document.querySelectorAll('.range-presets .chip-btn').forEach(b => b.classList.remove('active'));
    refreshExportPreview();
  });

  document.querySelectorAll('.segmented-control .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.exportMode = btn.dataset.mode;
      document.querySelectorAll('.segmented-control .seg-btn').forEach(b => {
        b.classList.toggle('active', b === btn);
      });
      refreshExportPreview();
    });
  });

  savePromptBtn.addEventListener('click', async () => {
    try {
      const data = await api('/api/config', {
        method: 'PUT',
        body: JSON.stringify({ aiPromptTemplate: aiPromptTextarea.value })
      });
      if (state.overview) state.overview.config = data.config;
      showToast('已保存 AI 总结提示词模板');
      refreshExportPreview();
    } catch (err) {
      showToast(err.message);
    }
  });

  confirmCopyExportBtn.addEventListener('click', async () => {
    if (!exportPreview.value.trim()) {
      showToast('当前范围内没有可复制的记录');
      return;
    }
    const ok = await copyText(exportPreview.value);
    if (ok) {
      showToast('已复制到剪贴板，直接粘贴发给 AI 即可');
      closeExportModal();
    } else {
      showToast('复制失败，请手动选中预览框内容复制');
    }
  });

  themeToggleBtn.addEventListener('click', async () => {
    const current = document.documentElement.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try {
      const data = await api('/api/config', {
        method: 'PUT',
        body: JSON.stringify({ theme: next })
      });
      if (state.overview) state.overview.config = data.config;
    } catch (_) {}
  });

  // More dropdown menu
  moreMenuBtn.addEventListener('click', e => {
    e.stopPropagation();
    moreMenuDropdown.classList.toggle('hidden');
  });
  document.addEventListener('click', () => {
    moreMenuDropdown.classList.add('hidden');
  });

  menuProjectsBtn.addEventListener('click', openProjectsModal);
  closeProjectsModalBtn.addEventListener('click', closeProjectsModal);
  cancelProjectsBtn.addEventListener('click', closeProjectsModal);
  projectsModal.addEventListener('click', e => {
    if (e.target === projectsModal) closeProjectsModal();
  });
  toggleProjectsEditBtn.addEventListener('click', () => {
    state.projectsEditing = !state.projectsEditing;
    renderProjectsModalContent();
  });
  saveProjectsBtn.addEventListener('click', async () => {
    try {
      const res = await api('/api/projects', {
        method: 'PUT',
        body: JSON.stringify({ markdown: projectsEditor.value })
      });
      state.projects = res.projects;
      state.overview = res.overview;
      state.projectsEditing = false;
      onLocalDataMutated();
      renderProjectsModalContent();
      showToast('主线档案已保存');
    } catch (err) {
      showToast(err.message);
    }
  });

  menuRefreshBtn.addEventListener('click', async () => {
    await refreshOverview();
    await loadDay(state.currentDate);
    await loadFollowups();
    if (state.activeView === 'plan') {
      await loadPlan(state.currentDate);
    } else if (state.activeView === 'summary') {
      await loadSummary(state.currentDate, state.activeWeeklyFile);
    }
    showToast('已从本地文件重新同步');
  });

  // View tabs switching
  [tabTimelineBtn, tabPlanBtn, tabFollowupsBtn, tabSummaryBtn].forEach(btn => {
    if (!btn) return;
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  async function openRecordsFolder() {
    try {
      await api('/api/open-folder', { method: 'POST' });
    } catch (err) {
      showToast(err.message);
    }
  }
  openFolderBtn.addEventListener('click', openRecordsFolder);
  menuOpenFolderBtn.addEventListener('click', openRecordsFolder);

  menuShutdownBtn.addEventListener('click', async () => {
    if (!confirm('确定要彻底关闭 DailyLog 吗？\n（所有记录已自动保存，关闭后可随时双击桌面图标重新启动）')) {
      return;
    }
    try {
      await api('/api/shutdown', { method: 'POST' });
      if (window.chrome && window.chrome.webview) {
        try { window.chrome.webview.postMessage('shutdown'); } catch (_) {}
      }
      shutdownOverlay.classList.remove('hidden');
      setTimeout(() => {
        try { window.close(); } catch (_) {}
      }, 400);
    } catch (err) {
      showToast(err.message);
    }
  });

  // Sidebar delegation
  dateList.addEventListener('click', e => {
    const btn = e.target.closest('[data-date]');
    if (!btn) return;
    loadDay(btn.dataset.date);
    closeNarrowSidebar();
  });

  sidebarTags.addEventListener('click', e => {
    const btn = e.target.closest('[data-sidebar-tag]');
    if (!btn) return;
    const tag = btn.dataset.sidebarTag;
    if (state.searchMode && state.searchTag === tag) {
      exitSearchMode();
    } else {
      runSearch(globalSearchInput.value, tag);
    }
    closeNarrowSidebar();
  });

  clearTagFilterBtn.addEventListener('click', () => {
    if (globalSearchInput.value.trim()) {
      runSearch(globalSearchInput.value, '');
    } else {
      exitSearchMode();
    }
  });

  let searchDebounce = null;
  globalSearchInput.addEventListener('input', () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      const val = globalSearchInput.value.trim();
      if (!val && !state.searchTag) {
        if (state.searchMode) exitSearchMode();
        return;
      }
      if (val.startsWith('#') && !val.includes(' ') && val.length > 1) {
        runSearch('', val.slice(1));
      } else {
        runSearch(val, state.searchTag);
      }
    }, 180);
  });

  // Sub-banner day tag filtering
  subBanner.addEventListener('click', e => {
    const btn = e.target.closest('[data-day-tag]');
    if (!btn) return;
    const tag = btn.dataset.dayTag;
    state.activeDayTag = state.activeDayTag === tag ? '' : tag;
    renderTimeline();
  });

  // Timeline interactions (edit, delete, inline tag filter, search jump, plan checkboxes, followups & summary switcher)
  timelineContent.addEventListener('click', e => {
    const planChk = e.target.closest('[data-plan-line]');
    if (planChk) {
      togglePlanLine(Number(planChk.dataset.planLine), Boolean(planChk.checked));
      return;
    }

    const fuToggle = e.target.closest('[data-fu-toggle]');
    if (fuToggle) {
      const list = fuToggle.dataset.fuToggle;
      const idx = Number(fuToggle.dataset.fuIndex);
      toggleFollowupItem(list, idx, list === 'active');
      return;
    }

    const fuDel = e.target.closest('[data-fu-del]');
    if (fuDel) {
      const list = fuDel.dataset.fuDel;
      const idx = Number(fuDel.dataset.fuIndex);
      deleteFollowupItem(list, idx);
      return;
    }

    const summaryDailyBtn = e.target.closest('[data-summary-mode="daily"]');
    if (summaryDailyBtn) {
      state.activeWeeklyFile = '';
      loadSummary(state.currentDate, '');
      return;
    }

    const weeklyBtn = e.target.closest('[data-weekly-file]');
    if (weeklyBtn) {
      state.activeWeeklyFile = weeklyBtn.dataset.weeklyFile;
      loadSummary(state.currentDate, state.activeWeeklyFile);
      return;
    }

    const editFreeBtn = e.target.closest('[data-edit-freenote]');
    if (editFreeBtn) {
      state.editingFreeNoteIndex = Number(editFreeBtn.dataset.editFreenote);
      state.editingIndex = null;
      state.editingUndatedIndex = null;
      renderTimeline();
      return;
    }

    const delFreeBtn = e.target.closest('[data-delete-freenote]');
    if (delFreeBtn) {
      const idx = Number(delFreeBtn.dataset.deleteFreenote);
      if (confirm('删除这条自由补记？')) {
        deleteFreeNote(idx);
      }
      return;
    }

    const editUndatedBtn = e.target.closest('[data-edit-undated]');
    if (editUndatedBtn) {
      state.editingUndatedIndex = Number(editUndatedBtn.dataset.editUndated);
      state.editingIndex = null;
      state.editingFreeNoteIndex = null;
      renderTimeline();
      return;
    }

    const delUndatedBtn = e.target.closest('[data-delete-undated]');
    if (delUndatedBtn) {
      const idx = Number(delUndatedBtn.dataset.deleteUndated);
      if (confirm('删除这条事项？')) {
        deleteUndated(idx);
      }
      return;
    }

    const editBtn = e.target.closest('[data-edit-index]');
    if (editBtn) {
      state.editingIndex = Number(editBtn.dataset.editIndex);
      state.editingFreeNoteIndex = null;
      state.editingUndatedIndex = null;
      renderTimeline();
      return;
    }

    const delBtn = e.target.closest('[data-delete-index]');
    if (delBtn) {
      const idx = Number(delBtn.dataset.deleteIndex);
      if (confirm('删除这条记录？')) {
        deleteEntry(idx);
      }
      return;
    }

    const inlineTag = e.target.closest('.inline-tag');
    if (inlineTag) {
      e.stopPropagation();
      const tag = inlineTag.dataset.tag;
      runSearch('', tag);
      return;
    }

    const jumpCard = e.target.closest('[data-jump-date]');
    if (jumpCard) {
      loadDay(jumpCard.dataset.jumpDate);
    }
  });

  timelineContent.addEventListener('dblclick', e => {
    if (state.searchMode) return;
    const row = e.target.closest('.entry-row:not(.editing)');
    if (!row || e.target.closest('a, button, .inline-tag')) return;
    state.editingIndex = Number(row.dataset.index);
    renderTimeline();
  });

  // Composer interactions
  quickTagsBar.addEventListener('click', e => {
    const btn = e.target.closest('[data-insert-tag]');
    if (!btn) return;
    insertTagIntoInput(btn.dataset.insertTag);
  });

  timeModeBtn.addEventListener('click', () => setCustomTimeMode(true));
  resetTimeBtn.addEventListener('click', () => setCustomTimeMode(false));
  freeModeBtn.addEventListener('click', () => setFreeMode(!state.freeMode));

  // Organize modal events
  closeOrganizeModalBtn.addEventListener('click', closeOrganizeModal);
  cancelOrganizeBtn.addEventListener('click', closeOrganizeModal);
  organizeModal.addEventListener('click', e => {
    if (e.target === organizeModal) closeOrganizeModal();
  });
  addOrganizeRowBtn.addEventListener('click', () => {
    if (!state.organizeDraft) return;
    state.organizeDraft.items.push({ time: '', text: '' });
    renderOrganizeRows();
    const inputs = organizeRows.querySelectorAll('.organize-text-input');
    if (inputs.length) inputs[inputs.length - 1].focus();
  });
  organizeRows.addEventListener('input', e => {
    if (!state.organizeDraft) return;
    const tAttr = e.target.dataset.orgTime;
    const xAttr = e.target.dataset.orgText;
    if (tAttr != null) {
      state.organizeDraft.items[Number(tAttr)].time = e.target.value;
    } else if (xAttr != null) {
      state.organizeDraft.items[Number(xAttr)].text = e.target.value;
    }
  });
  organizeRows.addEventListener('click', e => {
    const delBtn = e.target.closest('[data-org-del]');
    if (!delBtn || !state.organizeDraft) return;
    state.organizeDraft.items.splice(Number(delBtn.dataset.orgDel), 1);
    renderOrganizeRows();
  });
  organizeCopyAiBtn.addEventListener('click', () => {
    copyFreeNotesOrganizePrompt();
    closeOrganizeModal();
  });
  applyOrganizeBtn.addEventListener('click', applyOrganizeDraft);

  entryInput.addEventListener('compositionstart', () => {
    state.isComposing = true;
  });
  entryInput.addEventListener('compositionend', () => {
    state.isComposing = false;
  });

  entryInput.addEventListener('input', () => autoResizeTextarea(entryInput));

  entryInput.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !state.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      submitNewEntry();
    }
  });

  submitEntryBtn.addEventListener('click', submitNewEntry);

  // Global shortcuts
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      toggleSidebar();
    } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
      if (!state.searchMode && state.activeView === 'timeline') {
        e.preventDefault();
        setFreeMode(!state.freeMode);
      }
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      toggleSidebar(true);
      globalSearchInput.focus();
      globalSearchInput.select();
    } else if (e.key === 'Escape' && !organizeModal.classList.contains('hidden')) {
      closeOrganizeModal();
    } else if (e.key === 'Escape' && !exportModal.classList.contains('hidden')) {
      closeExportModal();
    } else if (e.key === 'Escape' && !syncModal.classList.contains('hidden')) {
      closeSyncModal();
    } else if (e.key === 'Escape' && !projectsModal.classList.contains('hidden')) {
      closeProjectsModal();
    }
  });

  // Init (parallel fetch for instant first render)
  async function init() {
    try {
      const [overview, day] = await Promise.all([
        api('/api/overview'),
        api('/api/day')
      ]);
      state.overview = overview;
      state.today = overview.today;
      state.currentDate = day.date || overview.today;
      state.day = day;
      applyTheme(overview.config.theme);
      renderHeader();
      renderSidebar();
      renderQuickTags();
      renderTimeline();
      onLocalDataMutated();
      requestAnimationFrame(() => {
        timelineContainer.scrollTop = timelineContainer.scrollHeight;
      });
      updateLiveClock();
      setInterval(updateLiveClock, 5000);
      if (window.innerWidth > 960) {
        toggleSidebar(true);
      }
      entryInput.focus();

      // Non-blocking background sync status & auto-pull
      refreshSyncStatus().then(() => {
        if (state.syncStatus && state.syncStatus.configured && state.syncStatus.autoSyncOnStart) {
          triggerSyncNow(true);
        }
      });
    } catch (err) {
      showToast('无法连接本地服务，请重新启动 DailyLog');
    }
  }

  init();
})();
