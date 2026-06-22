// 대시보드: /keywords/overview 를 불러와 화면을 채운다.
// 날짜 선택 / 정렬 / 검색은 클라이언트 상태로 관리한다.

const BAND_STYLE = {
  opportunity: { bar: 'bg-secondary', badge: 'bg-secondary text-white' },
  'very-low': { bar: 'bg-secondary', badge: 'bg-secondary-container text-on-secondary-container' },
  low: { bar: 'bg-secondary', badge: 'bg-secondary-container text-on-secondary-container' },
  moderate: { bar: 'bg-tertiary', badge: 'bg-surface-container-highest text-on-surface-variant' },
  high: { bar: 'bg-error', badge: 'bg-error text-white' },
};

const nf = new Intl.NumberFormat('ko-KR');
const fmt = (n) => nf.format(Math.round(n));

// 화면 상태
const view = {
  items: [],                       // 현재 날짜의 전체 키워드 (원본)
  search: '',
  sortKey: 'competitionStrength',  // 기본: 경쟁강도
  sortDir: 'asc',                  // 낮은 경쟁강도가 좋은 키워드 → 오름차순
};

// ── 날짜 목록 ────────────────────────────────────────────
async function loadDates(selected) {
  let dates = [];
  try {
    const res = await fetch('/keywords/dates');
    if (res.ok) dates = (await res.json()).dates;
  } catch (e) { /* ignore */ }

  const sel = document.getElementById('date-select');
  if (!dates.length) {
    sel.innerHTML = '<option>데이터 없음</option>';
    sel.disabled = true;
    return;
  }
  sel.disabled = false;
  sel.innerHTML = dates
    .map((d) => `<option value="${d.date}">${d.date}  (키워드 ${d.keywordCount} · 꿀 ${d.honeyCount})</option>`)
    .join('');
  if (selected) sel.value = selected;
}

// ── 데이터 로드 ──────────────────────────────────────────
async function load(date) {
  setStatus('불러오는 중...');
  let data;
  try {
    const url = date ? `/keywords/overview?date=${encodeURIComponent(date)}` : '/keywords/overview';
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = await res.json();
  } catch (e) {
    setStatus('연결 실패', true);
    return;
  }
  render(data);
  await loadDates(data.date);
}

function render(data) {
  const s = data.summary;

  // 요약 카드
  text('m-total-search', fmt(s.totalSearchVolume));
  text('m-avg-product', fmt(s.avgProductCount));
  text('m-avg-comp', s.avgCompetition.toFixed(2));
  renderDelta('m-total-search-delta', s.totalSearchVolumeDelta, true);
  renderDelta('m-avg-product-delta', s.avgProductCountDelta, false);
  renderAvgCompBadge(s.avgCompetition, data.criteria.maxCompetition);

  const insight = s.keywordCount === 0
    ? '데이터를 수집하면 인사이트가 표시됩니다.'
    : `이 날 <strong>${s.honeyCount}개</strong>의 꿀 키워드를 발견했습니다. (전체 ${s.keywordCount}개 중)`;
  document.getElementById('m-insight').innerHTML = insight;

  text('table-date', data.date ?? '데이터 없음');
  text('table-count', s.keywordCount ? `전체 ${s.keywordCount}개 · 꿀 키워드 ${s.honeyCount}개` : '');
  setStatus(s.keywordCount ? `Market Active · ${s.keywordCount} keywords` : '데이터 없음');

  // 테이블 (검색/정렬은 applyView가 처리)
  view.items = data.items;
  applyView();

  renderTopChart(data.topBySearchVolume);
  renderHoney(data.items.filter((i) => i.grade.band === 'opportunity'));
}

// 검색 필터 + 정렬을 적용해 테이블을 다시 그린다.
function applyView() {
  let rows = view.items;
  if (view.search) {
    const q = view.search.toLowerCase();
    rows = rows.filter((i) => i.keyword.toLowerCase().includes(q));
  }
  const dir = view.sortDir === 'asc' ? 1 : -1;
  rows = [...rows].sort((a, b) => (a[view.sortKey] - b[view.sortKey]) * dir);
  renderTable(rows);
  renderSortArrows();
}

function renderTable(items) {
  const body = document.getElementById('table-body');
  const empty = document.getElementById('empty-state');
  if (!items.length) {
    body.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');
  body.innerHTML = items.map(rowHtml).join('');
}

function rowHtml(it) {
  const st = BAND_STYLE[it.grade.band] ?? BAND_STYLE.moderate;
  const nameColor = ['opportunity', 'very-low', 'low'].includes(it.grade.band)
    ? 'text-primary' : 'text-on-surface';
  return `
    <tr class="hover:bg-surface-container-low transition-colors">
      <td class="px-6 py-4 font-bold ${nameColor}">${escapeHtml(it.keyword)}</td>
      <td class="px-4 py-4 font-data-mono">${fmt(it.monthlySearchVolume)}</td>
      <td class="px-4 py-4 font-data-mono">${fmt(it.productCount)}</td>
      <td class="px-4 py-4 font-data-mono">${it.competitionStrength.toFixed(2)}</td>
      <td class="px-4 py-4">
        <div class="w-full bg-[#E5E5EA] h-[6px] rounded-full overflow-hidden">
          <div class="${st.bar} h-full" style="width:${it.grade.barPercent}%"></div>
        </div>
      </td>
      <td class="px-4 py-4 text-center">
        <span class="inline-flex items-center px-3 py-1 rounded-full ${st.badge} text-[12px] font-bold">${it.grade.label}</span>
      </td>
    </tr>`;
}

function renderSortArrows() {
  document.querySelectorAll('th[data-sort] .sort-arrow').forEach((el) => {
    const key = el.closest('th').dataset.sort;
    el.textContent = key === view.sortKey ? (view.sortDir === 'asc' ? ' ▲' : ' ▼') : '';
  });
}

function renderTopChart(items) {
  const el = document.getElementById('top-chart');
  if (!items.length) { el.innerHTML = ''; return; }
  const max = Math.max(...items.map((i) => i.monthlySearchVolume), 1);
  el.innerHTML = items.map((i) => {
    const h = Math.max(6, Math.round((i.monthlySearchVolume / max) * 100));
    return `
      <div class="flex flex-col items-center gap-2 w-full group">
        <span class="text-[11px] text-on-surface-variant font-data-mono opacity-0 group-hover:opacity-100 transition-opacity">${fmt(i.monthlySearchVolume)}</span>
        <div class="w-full max-w-[44px] bg-primary/15 rounded-t-sm relative flex items-end" style="height:200px">
          <div class="w-full bg-primary rounded-t-sm transition-all" style="height:${h}%"></div>
        </div>
        <span class="text-[10px] text-on-surface-variant font-bold text-center truncate w-full" title="${escapeHtml(i.keyword)}">${escapeHtml(i.keyword)}</span>
      </div>`;
  }).join('');
}

function renderHoney(items) {
  const el = document.getElementById('honey-list');
  if (!items.length) {
    el.innerHTML = `<p class="text-on-surface-variant text-[13px] py-4">조건을 만족하는 꿀 키워드가 아직 없습니다.</p>`;
    return;
  }
  el.innerHTML = items.slice(0, 5).map((i) => `
    <div class="flex items-center justify-between gap-3 p-3 rounded-lg bg-secondary-container/10 border border-secondary/20">
      <div class="flex flex-col min-w-0">
        <span class="font-label-bold text-on-surface truncate">${escapeHtml(i.keyword)}</span>
        <span class="text-[11px] text-on-secondary-container font-bold">검색 ${fmt(i.monthlySearchVolume)} · 경쟁강도 ${i.competitionStrength.toFixed(2)}</span>
      </div>
      <span class="material-symbols-outlined text-secondary">trending_up</span>
    </div>`).join('');
}

// ── helpers ──────────────────────────────────────────────
function renderDelta(id, delta, higherIsGood) {
  const el = document.getElementById(id);
  if (delta === null || delta === undefined) { el.innerHTML = ''; return; }
  const up = delta >= 0;
  const good = higherIsGood ? up : !up;
  const color = good ? 'text-secondary' : 'text-error';
  const icon = up ? 'arrow_upward' : 'arrow_downward';
  el.className = `font-label-bold text-[12px] flex items-center mb-1 ${color}`;
  el.innerHTML = `<span class="material-symbols-outlined text-[16px]">${icon}</span>${Math.abs(delta)}%`;
}

function renderAvgCompBadge(avgComp, maxComp) {
  const el = document.getElementById('m-avg-comp-badge');
  if (avgComp <= maxComp) { el.className = 'bg-secondary/10 text-secondary px-2 py-0.5 rounded text-[10px] font-bold mb-1 ml-2'; el.textContent = 'GOOD'; }
  else if (avgComp <= 4) { el.className = 'bg-tertiary/10 text-tertiary px-2 py-0.5 rounded text-[10px] font-bold mb-1 ml-2'; el.textContent = 'FAIR'; }
  else { el.className = 'bg-error/10 text-error px-2 py-0.5 rounded text-[10px] font-bold mb-1 ml-2'; el.textContent = 'HIGH'; }
}

function setStatus(msg, isError) {
  const chip = document.getElementById('status-chip');
  text('status-text', msg);
  chip.className = isError
    ? 'hidden md:flex items-center gap-2 px-3 py-1.5 bg-error-container text-on-error-container rounded-full'
    : 'hidden md:flex items-center gap-2 px-3 py-1.5 bg-secondary-container/20 text-on-secondary-container rounded-full';
}

function text(id, v) { document.getElementById(id).textContent = v; }

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ── 이벤트 ───────────────────────────────────────────────
// 검색 필터
document.getElementById('search-input').addEventListener('input', (e) => {
  view.search = e.target.value.trim();
  applyView();
});

// 정렬: 헤더 클릭 (같은 컬럼 재클릭 시 방향 토글)
document.querySelectorAll('th[data-sort]').forEach((th) => {
  th.addEventListener('click', (e) => {
    // 툴팁 아이콘 클릭은 정렬에서 제외
    if (e.target.closest('.tip')) return;
    const key = th.dataset.sort;
    if (view.sortKey === key) {
      view.sortDir = view.sortDir === 'asc' ? 'desc' : 'asc';
    } else {
      view.sortKey = key;
      // 검색량/상품수는 큰 값부터, 경쟁강도는 작은 값부터가 기본
      view.sortDir = key === 'competitionStrength' ? 'asc' : 'desc';
    }
    applyView();
  });
});

// 날짜 변경
document.getElementById('date-select').addEventListener('change', (e) => {
  if (!e.target.disabled) load(e.target.value);
});

document.getElementById('refresh-btn').addEventListener('click', () => load(document.getElementById('date-select').value || undefined));

// 툴팁: data-tip 을 가진 요소에 호버하면 본문 최상단에 fixed로 띄운다 (overflow에 안 잘림).
(function initTooltips() {
  const tip = document.getElementById('app-tip');
  function show(target) {
    tip.innerHTML = target.getAttribute('data-tip');
    tip.classList.add('show');
    const r = target.getBoundingClientRect();
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    // 기본은 아이콘 위쪽, 공간 없으면 아래쪽
    let top = r.top - th - 8;
    if (top < 8) top = r.bottom + 8;
    let left = r.left + r.width / 2 - tw / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - tw - 8)); // 화면 밖으로 안 나가게
    tip.style.top = `${top}px`;
    tip.style.left = `${left}px`;
  }
  function hide() { tip.classList.remove('show'); }
  document.addEventListener('mouseover', (e) => {
    const t = e.target.closest('[data-tip]');
    if (t) show(t);
  });
  document.addEventListener('mouseout', (e) => {
    if (e.target.closest('[data-tip]')) hide();
  });
})();

load();
