const SERVER_ORIGIN = 'http://localhost:3000';
const API_ORIGIN = (function () {
  if (location.protocol === 'file:') return SERVER_ORIGIN;
  const port = location.port || (location.protocol === 'https:' ? '443' : '80');
  // Live Server / превью Cursor / другой порт — API только на Express :3000
  if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
    if (port !== '3000') return SERVER_ORIGIN;
  }
  return '';
})();
const API = API_ORIGIN + '/api';

// Если админку открыли не через npm start — сразу перекидываем на рабочий URL
(function ensureAdminOrigin() {
  if (location.protocol === 'file:') {
    location.replace(SERVER_ORIGIN + '/admin/');
    return;
  }
  if ((location.hostname === 'localhost' || location.hostname === '127.0.0.1') && location.port && location.port !== '3000') {
    location.replace(SERVER_ORIGIN + '/admin/' + (location.hash || ''));
  }
})();

var state = {
  user: null,
  menu: [],
  csrf: '',
  token: localStorage.getItem('fond_admin_token') || '',
  section: 'dashboard',
  charts: [],
};

const SITE_DIRECTIONS = [
  { id: 'animals', label: 'Защита животных', section: 'animals', reportType: 'Защита животных' },
  { id: 'rehab', label: 'Реабилитация', section: 'animals', reportType: 'Реабилитация животных' },
  { id: 'ecology', label: 'Экологические программы', section: 'projects', reportType: 'Экологические программы' },
  { id: 'trees', label: 'Посадка деревьев', section: 'projects', reportType: 'Посадка деревьев' },
  { id: 'donations', label: 'Пожертвования', section: 'donations', reportType: 'Финансовая прозрачность' },
  { id: 'volunteers', label: 'Волонтёрство', section: 'volunteers', reportType: 'Волонтёрство' },
  { id: 'partners', label: 'Партнёрство', section: 'partners', reportType: 'Партнёрство' },
  { id: 'appeals', label: 'Обращения', section: 'appeals', reportType: 'Общий отчёт' },
];

const ROLE_LABELS = {
  super_admin: 'Главный администратор',
  editor: 'Редактор',
  content_manager: 'Контент-менеджер',
  accountant: 'Бухгалтер',
  project_coordinator: 'Координатор проектов',
  volunteer_coordinator: 'Координатор волонтёров',
};

const ICONS = {
  grid: '▦', heart: '♥', wallet: '₽', chart: '📊', folder: '📁', paw: '🐾',
  image: '🖼', news: '📰', file: '📄', inbox: '📥', users: '👥', handshake: '🤝',
  report: '📋', search: '🔍', shield: '🛡', log: '📝', backup: '💾',
};

function getCsrf() {
  const m = document.cookie.match(/(?:^|;\s*)fond_csrf=([^;]+)/);
  return state.csrf || localStorage.getItem('fond_csrf') || (m ? decodeURIComponent(m[1]) : '');
}

async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...opts.headers };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const csrf = getCsrf();
  if (csrf && opts.method && opts.method !== 'GET') headers['X-CSRF-Token'] = csrf;
  let res;
  try {
    res = await fetch(API + path, { credentials: 'include', ...opts, headers });
  } catch {
    throw new Error(
      'Нет связи с сервером. Запустите в папке проекта команду npm start и откройте http://localhost:3000/admin'
    );
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Ошибка запроса');
  return data;
}

function saveSession(data) {
  state.token = data.token || '';
  state.csrf = data.csrfToken || '';
  state.user = data.user;
  state.menu = data.menu || [];
  if (state.token) localStorage.setItem('fond_admin_token', state.token);
  else localStorage.removeItem('fond_admin_token');
  if (state.csrf) localStorage.setItem('fond_csrf', state.csrf);
}

function clearSession() {
  state = { user: null, menu: [], csrf: '', token: '', section: 'dashboard', charts: [] };
  localStorage.removeItem('fond_admin_token');
  localStorage.removeItem('fond_csrf');
}

function $(sel) { return document.querySelector(sel); }
function esc(s) { const d = document.createElement('div'); d.textContent = s ?? ''; return d.innerHTML; }
function fmt(n) { return new Intl.NumberFormat('ru-RU').format(n); }
function fmtMoney(n) { return new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 }).format(n); }
function fmtDate(d) { return d ? new Date(d).toLocaleDateString('ru-RU') : '—'; }

function show(el) { el.classList.remove('hidden'); }
function hide(el) { el.classList.add('hidden'); }

function initTheme() {
  const saved = localStorage.getItem('fond_admin_theme') || 'light';
  document.documentElement.setAttribute('data-theme', saved);
  $('#theme-toggle')?.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('fond_admin_theme', next);
  });
}

async function checkAuth() {
  try {
    const data = await api('/auth/me');
    state.user = data.user;
    state.menu = data.menu;
    if (data.csrfToken) state.csrf = data.csrfToken;
    showAdmin();
    navigate(location.hash.slice(2) || 'dashboard');
  } catch {
    showLogin();
  }
}

function showLogin() {
  hide($('#admin-shell'));
  show($('#login-screen'));
}

function showAdmin() {
  hide($('#login-screen'));
  show($('#admin-shell'));
  $('#user-name').textContent = state.user.name;
  $('#user-role').textContent = ROLE_LABELS[state.user.role] || state.user.role;
  renderNav();
}

function renderNav() {
  const nav = $('#sidebar-nav');
  nav.innerHTML = state.menu.map((item) =>
    `<button type="button" class="nav-item${state.section === item.id ? ' active' : ''}" data-section="${item.id}">
      <span class="nav-item__icon">${ICONS[item.icon] || '•'}</span>${esc(item.label)}
    </button>`
  ).join('');
  nav.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.section));
  });
}

function navigate(section) {
  state.section = section;
  location.hash = `#/${section}`;
  renderNav();
  destroyCharts();
  const renderers = {
    dashboard: renderDashboard,
    donations: () => renderCrud('donations', DONATIONS_CFG),
    expenses: () => renderCrud('expenses', EXPENSES_CFG),
    finances: renderFinances,
    projects: () => renderCrud('projects', PROJECTS_CFG),
    animals: () => renderCrud('animals', ANIMALS_CFG),
    gallery: renderGallery,
    news: () => renderCrud('news', NEWS_CFG),
    documents: () => renderCrud('documents', DOCUMENTS_CFG),
    appeals: renderAppeals,
    volunteers: () => renderCrud('volunteers', VOLUNTEERS_CFG),
    partners: () => renderCrud('partners', PARTNERS_CFG),
    reports: () => renderCrud('reports', REPORTS_CFG),
    seo: renderSeo,
    users: renderUsers,
    audit: renderAudit,
    backup: renderBackup,
  };
  const fn = renderers[section];
  if (fn) fn();
  else $('#content').innerHTML = '<div class="empty">Раздел не найден</div>';
}

function destroyCharts() {
  state.charts.forEach((c) => c.destroy());
  state.charts = [];
}

async function renderDashboard() {
  const el = $('#content');
  el.innerHTML = '<div class="loading">Загрузка панели…</div>';
  try {
    const data = await api('/admin/dashboard');
    const s = data.stats;
    const accessible = new Set(state.menu.map((m) => m.id));

    el.innerHTML = `
      <div class="page-header">
        <div>
          <h1>Панель управления</h1>
          <p>Активные разделы, учёт волонтёров и пожертвований, движение средств и отчёты по направлениям сайта</p>
        </div>
        ${accessible.has('reports') ? '<button type="button" class="btn btn--primary" id="dash-add-report">+ Добавить отчёт</button>' : ''}
      </div>
      <div class="stats-grid">
        ${statCard('Пользователи CMS', s.usersCount, `${s.usersActive} активных`)}
        ${statCard('Волонтёры', s.volunteersCount, `${s.volunteersActive} в работе`)}
        ${statCard('Пожертвования', s.donationsCount, fmtMoney(s.donationsSum))}
        ${statCard('Расходы', s.expensesCount, fmtMoney(s.expensesSum))}
        ${statCard('Баланс', fmtMoney(s.balance), 'поступления − расходы', s.balance < 0 ? 'warning' : '')}
        ${statCard('Активные проекты', s.projectsActive)}
        ${statCard('Животные', s.animalsCount)}
        ${statCard('Партнёры', s.partnersCount)}
        ${statCard('Новые обращения', s.appealsNew, `всего ${s.appealsTotal}`, s.appealsNew > 0 ? 'warning' : '')}
      </div>
      <div class="panel">
        <h2>Направления сайта</h2>
        <p class="text-muted">Быстрый переход к разделам CMS и внесение отчётов по каждому направлению</p>
        <div class="direction-grid" id="direction-grid"></div>
      </div>
      <div class="grid-2">
        <div class="panel"><h2>Движение денег</h2><div class="chart-container"><canvas id="chart-finance"></canvas></div></div>
        <div class="panel"><h2>Структура расходов</h2><div class="chart-container"><canvas id="chart-expense"></canvas></div></div>
      </div>
      <div class="grid-2">
        <div class="panel"><h2>Последние новости</h2>${listItems(data.recentNews, (n) => `${esc(n.title)} <small>${esc(n.status)}</small>`)}</div>
        <div class="panel"><h2>Последние отчёты</h2>${listItems(data.recentReports, (r) => `${esc(r.title)} <small>${esc(r.type)}</small>`)}</div>
      </div>
      <div class="panel"><h2>Недавние загрузки</h2>
        <div style="display:flex;gap:12px;flex-wrap:wrap">${data.recentGallery.map((g) =>
          `<div style="width:100px;text-align:center"><img src="${esc(g.thumb_path || g.file_path)}" style="width:100px;height:80px;object-fit:cover;border-radius:8px;border:1px solid var(--border)" onerror="this.style.display='none'"><small>${esc(g.title || 'Фото')}</small></div>`
        ).join('') || '<p class="empty">Нет загрузок</p>'}</div>
      </div>`;

    const counts = data.sectionCounts || {};
    $('#direction-grid').innerHTML = SITE_DIRECTIONS.map((dir) => {
      const canSection = accessible.has(dir.section);
      const canReport = accessible.has('reports');
      const count = counts[dir.section] ?? '—';
      return `<div class="direction-card${canSection ? '' : ' is-disabled'}">
        <div class="direction-card__head">
          <strong>${esc(dir.label)}</strong>
          <span class="direction-card__count">${typeof count === 'number' ? fmt(count) : count}</span>
        </div>
        <div class="direction-card__actions">
          ${canSection ? `<button type="button" class="btn btn--sm open-section" data-section="${dir.section}">Раздел</button>` : ''}
          ${canReport ? `<button type="button" class="btn btn--sm btn--primary add-report" data-type="${esc(dir.reportType)}">+ Отчёт</button>` : ''}
        </div>
      </div>`;
    }).join('');

    $('#direction-grid').querySelectorAll('.open-section').forEach((btn) => {
      btn.addEventListener('click', () => navigate(btn.dataset.section));
    });
    $('#direction-grid').querySelectorAll('.add-report').forEach((btn) => {
      btn.addEventListener('click', () => openQuickReport(btn.dataset.type));
    });
    $('#dash-add-report')?.addEventListener('click', () => openQuickReport('Общий отчёт'));

    const months = [...new Set([...data.monthlyIncome.map((m) => m.month), ...data.monthlyExpense.map((m) => m.month)])].sort();
    const incomeMap = Object.fromEntries(data.monthlyIncome.map((m) => [m.month, m.total]));
    const expenseMap = Object.fromEntries(data.monthlyExpense.map((m) => [m.month, m.total]));

    state.charts.push(new Chart($('#chart-finance'), {
      type: 'line',
      data: {
        labels: months,
        datasets: [
          { label: 'Поступления', data: months.map((m) => incomeMap[m] || 0), borderColor: '#16a34a', tension: .3 },
          { label: 'Расходы', data: months.map((m) => expenseMap[m] || 0), borderColor: '#dc2626', tension: .3 },
        ],
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } },
    }));

    if (data.expenseByCategory?.length) {
      state.charts.push(new Chart($('#chart-expense'), {
        type: 'doughnut',
        data: {
          labels: data.expenseByCategory.map((c) => c.category),
          datasets: [{ data: data.expenseByCategory.map((c) => c.total), backgroundColor: ['#16a34a', '#22c55e', '#4ade80', '#dc2626', '#f97316', '#eab308'] }],
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } },
      }));
    } else {
      $('#chart-expense').parentElement.innerHTML = '<p class="empty">Нет данных о расходах</p>';
    }
  } catch (e) {
    el.innerHTML = `<div class="error">${esc(e.message)}</div>`;
  }
}

function openQuickReport(reportType) {
  if (!state.menu.some((m) => m.id === 'reports')) {
    alert('Недостаточно прав для добавления отчётов');
    return;
  }
  const period = new Date().toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
  openForm('reports', REPORTS_CFG, null, {
    type: reportType,
    period,
    title: `Отчёт: ${reportType} — ${period}`,
  });
}

function statCard(label, value, sub = '', cls = '') {
  return `<div class="stat-card${cls ? ` stat-card--${cls}` : ''}"><div class="stat-card__label">${label}</div><div class="stat-card__value">${typeof value === 'number' ? fmt(value) : esc(String(value))}</div>${sub ? `<div class="stat-card__sub">${sub}</div>` : ''}</div>`;
}

function listItems(items, fn) {
  if (!items?.length) return '<p class="empty">Нет данных</p>';
  return `<ul style="margin:0;padding:0;list-style:none">${items.map((i) => `<li style="padding:8px 0;border-bottom:1px solid var(--border)">${fn(i)}</li>`).join('')}</ul>`;
}

async function renderFinances() {
  const el = $('#content');
  el.innerHTML = '<div class="loading">Загрузка…</div>';
  try {
    const data = await api('/admin/finances');
    el.innerHTML = `
      <div class="page-header"><div><h1>Финансовая прозрачность</h1><p>Автоматический сбор из пожертвований и расходов</p></div></div>
      <div class="stats-grid">
        ${statCard('Поступления', fmtMoney(data.income))}
        ${statCard('Расходы', fmtMoney(data.expense))}
        ${statCard('Баланс', fmtMoney(data.balance))}
      </div>
      <div class="grid-2">
        <div class="panel"><h2>По категориям расходов</h2><div class="chart-container"><canvas id="chart-cat"></canvas></div></div>
        <div class="panel"><h2>Последние операции</h2>
          <div class="table-wrap"><table><thead><tr><th>Дата</th><th>Тип</th><th>Сумма</th></tr></thead><tbody>
            ${[...data.recentDonations.map((d) => ({ ...d, kind: 'Доход' })), ...data.recentExpenses.map((e) => ({ ...e, kind: 'Расход' }))]
              .sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 15)
              .map((r) => `<tr><td>${fmtDate(r.date)}</td><td>${r.kind}</td><td>${fmtMoney(r.amount)}</td></tr>`).join('')}
          </tbody></table></div>
        </div>
      </div>`;
    state.charts.push(new Chart($('#chart-cat'), {
      type: 'doughnut',
      data: {
        labels: data.byCategory.map((c) => c.category),
        datasets: [{ data: data.byCategory.map((c) => c.total), backgroundColor: ['#16a34a','#22c55e','#4ade80','#86efac','#bbf7d0','#dc2626','#f97316'] }],
      },
      options: { responsive: true, maintainAspectRatio: false },
    }));
  } catch (e) {
    el.innerHTML = `<div class="error">${esc(e.message)}</div>`;
  }
}

const DONATIONS_CFG = {
  title: 'Пожертвования', singular: 'пожертвование',
  columns: [
    { key: 'date', label: 'Дата', fmt: fmtDate },
    { key: 'amount', label: 'Сумма', fmt: (v, r) => `${fmt(v)} ${r.currency || 'RUB'}` },
    { key: 'type', label: 'Тип' },
    { key: 'source', label: 'Источник' },
    { key: 'purpose', label: 'Назначение' },
  ],
  fields: [
    { key: 'date', label: 'Дата', type: 'date', required: true },
    { key: 'amount', label: 'Сумма', type: 'number', required: true },
    { key: 'currency', label: 'Валюта', type: 'select', options: ['RUB', 'USD', 'EUR'] },
    { key: 'type', label: 'Тип', type: 'text' },
    { key: 'source', label: 'Источник', type: 'text' },
    { key: 'purpose', label: 'Назначение', type: 'text' },
    { key: 'comment', label: 'Комментарий', type: 'textarea', full: true },
    { key: 'is_published', label: 'Опубликовано', type: 'checkbox' },
  ],
};

const EXPENSES_CFG = {
  title: 'Расходы', singular: 'расход',
  defaults: { currency: 'RUB', is_published: 1 },
  columns: [
    { key: 'date', label: 'Дата', fmt: fmtDate },
    { key: 'amount', label: 'Сумма', fmt: (v) => fmtMoney(v) },
    { key: 'category', label: 'Категория' },
    { key: 'description', label: 'Описание' },
  ],
  fields: [
    { key: 'date', label: 'Дата', type: 'date', required: true },
    { key: 'amount', label: 'Сумма', type: 'number', required: true },
    { key: 'currency', label: 'Валюта', type: 'select', options: ['RUB', 'USD', 'EUR'] },
    { key: 'category', label: 'Категория', type: 'text', required: true },
    { key: 'description', label: 'Описание', type: 'textarea', full: true },
    { key: 'document_path', label: 'Документ (URL)', type: 'text' },
    { key: 'photo_path', label: 'Фото (URL)', type: 'text' },
    { key: 'is_published', label: 'Опубликовано', type: 'checkbox' },
  ],
};

const PROJECTS_CFG = {
  title: 'Проекты', singular: 'проект',
  columns: [
    { key: 'title', label: 'Название' },
    { key: 'category', label: 'Категория' },
    { key: 'status', label: 'Статус' },
    { key: 'region', label: 'Регион' },
  ],
  fields: [
    { key: 'title', label: 'Название', type: 'text', required: true },
    { key: 'slug', label: 'Slug', type: 'text' },
    { key: 'description', label: 'Описание', type: 'textarea', full: true },
    { key: 'category', label: 'Категория', type: 'text' },
    { key: 'region', label: 'Регион', type: 'text' },
    { key: 'status', label: 'Статус', type: 'select', options: ['active', 'completed', 'paused'] },
    { key: 'image_url', label: 'Изображение (URL)', type: 'text' },
    { key: 'video_url', label: 'Видео (URL)', type: 'text' },
    { key: 'seo_title', label: 'SEO Title', type: 'text' },
    { key: 'seo_description', label: 'SEO Description', type: 'textarea' },
    { key: 'is_published', label: 'Опубликовано', type: 'checkbox' },
  ],
};

const ANIMALS_CFG = {
  title: 'Животные', singular: 'животное',
  columns: [
    { key: 'name', label: 'Имя' },
    { key: 'species', label: 'Вид' },
    { key: 'status', label: 'Статус' },
    { key: 'location', label: 'Место' },
  ],
  fields: [
    { key: 'name', label: 'Имя', type: 'text', required: true },
    { key: 'species', label: 'Вид', type: 'text' },
    { key: 'age', label: 'Возраст', type: 'text' },
    { key: 'gender', label: 'Пол', type: 'select', options: ['самец', 'самка', 'неизвестно'] },
    { key: 'story', label: 'История', type: 'textarea', full: true },
    { key: 'status', label: 'Статус', type: 'select', options: ['found', 'treatment', 'adopted', 'released'] },
    { key: 'location', label: 'Местонахождение', type: 'text' },
    { key: 'curator', label: 'Куратор', type: 'text' },
    { key: 'treatment', label: 'Лечение', type: 'textarea' },
    { key: 'photos', label: 'Фото (JSON/URL)', type: 'textarea' },
    { key: 'is_published', label: 'Опубликовано', type: 'checkbox' },
  ],
};

const NEWS_CFG = {
  title: 'Новости', singular: 'новость',
  columns: [
    { key: 'title', label: 'Заголовок' },
    { key: 'category', label: 'Категория' },
    { key: 'status', label: 'Статус' },
    { key: 'published_at', label: 'Публикация', fmt: fmtDate },
  ],
  fields: [
    { key: 'title', label: 'Заголовок', type: 'text', required: true },
    { key: 'slug', label: 'Slug', type: 'text' },
    { key: 'excerpt', label: 'Краткое описание', type: 'textarea' },
    { key: 'content', label: 'Содержание', type: 'textarea', full: true },
    { key: 'category', label: 'Категория', type: 'text' },
    { key: 'image_url', label: 'Изображение', type: 'text' },
    { key: 'status', label: 'Статус', type: 'select', options: ['draft', 'published', 'scheduled'] },
    { key: 'published_at', label: 'Дата публикации', type: 'datetime-local' },
    { key: 'seo_title', label: 'SEO Title', type: 'text' },
    { key: 'seo_description', label: 'SEO Description', type: 'textarea' },
    { key: 'og_image', label: 'OG Image', type: 'text' },
  ],
};

const DOCUMENTS_CFG = {
  title: 'Документы', singular: 'документ',
  columns: [
    { key: 'title', label: 'Название' },
    { key: 'file_type', label: 'Тип' },
    { key: 'version', label: 'Версия' },
    { key: 'published_at', label: 'Дата', fmt: fmtDate },
  ],
  fields: [
    { key: 'title', label: 'Название', type: 'text', required: true },
    { key: 'file_path', label: 'Файл (URL)', type: 'text', required: true },
    { key: 'file_type', label: 'Тип', type: 'select', options: ['pdf', 'docx', 'xlsx', 'image'] },
    { key: 'version', label: 'Версия', type: 'number' },
    { key: 'published_at', label: 'Дата публикации', type: 'date' },
    { key: 'is_published', label: 'Опубликовано', type: 'checkbox' },
  ],
};

const VOLUNTEERS_CFG = {
  title: 'Волонтёры', singular: 'волонтёр',
  columns: [
    { key: 'name', label: 'Имя' },
    { key: 'email', label: 'Email' },
    { key: 'city', label: 'Город' },
    { key: 'status', label: 'Статус' },
  ],
  fields: [
    { key: 'name', label: 'Имя', type: 'text', required: true },
    { key: 'surname', label: 'Фамилия', type: 'text' },
    { key: 'email', label: 'Email', type: 'email' },
    { key: 'phone', label: 'Телефон', type: 'text' },
    { key: 'city', label: 'Город', type: 'text' },
    { key: 'skills', label: 'Навыки', type: 'textarea' },
    { key: 'directions', label: 'Направления', type: 'textarea' },
    { key: 'status', label: 'Статус', type: 'select', options: ['new', 'active', 'inactive'] },
    { key: 'history', label: 'История участия', type: 'textarea', full: true },
  ],
};

const PARTNERS_CFG = {
  title: 'Партнёры', singular: 'партнёр',
  columns: [
    { key: 'name', label: 'Название' },
    { key: 'contacts', label: 'Контакты' },
  ],
  fields: [
    { key: 'name', label: 'Название', type: 'text', required: true },
    { key: 'logo_path', label: 'Логотип (URL)', type: 'text' },
    { key: 'contacts', label: 'Контакты', type: 'textarea' },
    { key: 'documents', label: 'Документы', type: 'textarea' },
    { key: 'history', label: 'История сотрудничества', type: 'textarea', full: true },
    { key: 'is_published', label: 'Опубликовано', type: 'checkbox' },
  ],
};

const REPORTS_CFG = {
  title: 'Отчёты', singular: 'отчёт',
  columns: [
    { key: 'title', label: 'Название' },
    { key: 'type', label: 'Направление' },
    { key: 'period', label: 'Период' },
  ],
  fields: [
    { key: 'title', label: 'Название', type: 'text', required: true },
    { key: 'type', label: 'Направление', type: 'select', options: [
      'Защита животных',
      'Реабилитация животных',
      'Экологические программы',
      'Посадка деревьев',
      'Финансовая прозрачность',
      'Волонтёрство',
      'Партнёрство',
      'Общий отчёт',
    ] },
    { key: 'period', label: 'Период', type: 'text', placeholder: 'например: март 2026' },
    { key: 'file_path', label: 'Файл (URL)', type: 'text' },
    { key: 'content', label: 'Содержание отчёта', type: 'textarea', full: true },
    { key: 'is_published', label: 'Опубликовано', type: 'checkbox' },
  ],
};

async function renderCrud(endpoint, cfg) {
  const el = $('#content');
  el.innerHTML = '<div class="loading">Загрузка…</div>';
  try {
    const rows = await api(`/admin/${endpoint}`);
    el.innerHTML = `
      <div class="page-header">
        <div><h1>${esc(cfg.title)}</h1></div>
        <button type="button" class="btn btn--primary" id="add-btn">+ Добавить</button>
      </div>
      <div class="panel table-wrap">
        <table>
          <thead><tr>${cfg.columns.map((c) => `<th>${esc(c.label)}</th>`).join('')}<th></th></tr></thead>
          <tbody>
            ${rows.length ? rows.map((r) => `<tr>
              ${cfg.columns.map((c) => `<td>${c.fmt ? c.fmt(r[c.key], r) : esc(String(r[c.key] ?? '—'))}</td>`).join('')}
              <td class="table-actions">
                <button class="btn btn--sm edit-btn" data-id="${r.id}">Изменить</button>
                <button class="btn btn--sm btn--danger del-btn" data-id="${r.id}">Удалить</button>
              </td>
            </tr>`).join('') : `<tr><td colspan="${cfg.columns.length + 1}" class="empty">Нет записей</td></tr>`}
          </tbody>
        </table>
      </div>`;
    $('#add-btn').addEventListener('click', () => openForm(endpoint, cfg, null, cfg.defaults || {}));
    el.querySelectorAll('.edit-btn').forEach((b) => b.addEventListener('click', () => openForm(endpoint, cfg, +b.dataset.id)));
    el.querySelectorAll('.del-btn').forEach((b) => b.addEventListener('click', () => deleteRow(endpoint, cfg, +b.dataset.id)));
  } catch (e) {
    el.innerHTML = `<div class="error">${esc(e.message)}</div>`;
  }
}

function fieldHtml(f, value) {
  const v = value ?? (f.type === 'checkbox' ? 1 : '');
  if (f.type === 'textarea') return `<label class="${f.full ? 'full' : ''}">${esc(f.label)}<textarea name="${f.key}" ${f.required ? 'required' : ''}>${esc(String(v))}</textarea></label>`;
  if (f.type === 'select') return `<label>${esc(f.label)}<select name="${f.key}">${f.options.map((o) => `<option value="${o}" ${v === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label>`;
  if (f.type === 'checkbox') return `<label class="checkbox full"><input type="checkbox" name="${f.key}" ${v ? 'checked' : ''}> ${esc(f.label)}</label>`;
  return `<label class="${f.full ? 'full' : ''}">${esc(f.label)}<input type="${f.type || 'text'}" name="${f.key}" value="${f.type === 'checkbox' ? '' : esc(String(v))}" ${f.required ? 'required' : ''}></label>`;
}

async function openForm(endpoint, cfg, id, defaults = {}) {
  let row = { ...defaults };
  if (id) row = { ...row, ...(await api(`/admin/${endpoint}/${id}`)) };
  const modal = $('#modal');
  $('#modal-title').textContent = id ? `Редактировать ${cfg.singular}` : `Добавить ${cfg.singular}`;
  $('#modal-body').innerHTML = `<form id="entity-form" class="form-grid">${cfg.fields.map((f) => fieldHtml(f, row[f.key])).join('')}</form>`;
  $('#modal-footer').innerHTML = `<button type="button" class="btn" id="modal-cancel">Отмена</button><button type="button" class="btn btn--primary" id="modal-save">Сохранить</button>`;
  show(modal);
  $('#modal-close').onclick = $('#modal-cancel').onclick = () => hide(modal);
  $('.modal__backdrop').onclick = () => hide(modal);
  $('#modal-save').onclick = async () => {
    const form = $('#entity-form');
    const body = {};
    cfg.fields.forEach((f) => {
      const input = form.querySelector(`[name="${f.key}"]`);
      if (!input) return;
      body[f.key] = f.type === 'checkbox' ? (input.checked ? 1 : 0) : input.value;
    });
    try {
      if (id) await api(`/admin/${endpoint}/${id}`, { method: 'PUT', body: JSON.stringify(body) });
      else await api(`/admin/${endpoint}`, { method: 'POST', body: JSON.stringify(body) });
      hide(modal);
      renderCrud(endpoint, cfg);
    } catch (e) { alert(e.message); }
  };
}

async function deleteRow(endpoint, cfg, id) {
  if (!confirm('Удалить запись?')) return;
  try {
    await api(`/admin/${endpoint}/${id}`, { method: 'DELETE' });
    renderCrud(endpoint, cfg);
  } catch (e) { alert(e.message); }
}

async function renderGallery() {
  const el = $('#content');
  el.innerHTML = `
    <div class="page-header"><div><h1>Галерея</h1><p>Загрузка фото и видео</p></div></div>
    <div class="panel">
      <div class="dropzone" id="dropzone">Перетащите файлы сюда или нажмите для выбора<input type="file" id="file-input" multiple hidden accept="image/*,video/*"></div>
    </div>
    <div id="gallery-grid" class="loading">Загрузка…</div>`;
  const drop = $('#dropzone');
  const input = $('#file-input');
  drop.addEventListener('click', () => input.click());
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('dragover'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('dragover'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('dragover'); uploadFiles(e.dataTransfer.files); });
  input.addEventListener('change', () => uploadFiles(input.files));
  loadGallery();
}

async function uploadFiles(files) {
  for (const file of files) {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/admin/upload?folder=gallery', {
      method: 'POST',
      headers: { Authorization: `Bearer ${state.token}`, 'X-CSRF-Token': getCsrf() },
      body: fd,
      credentials: 'include',
    });
    const data = await res.json();
    if (res.ok) {
      await api('/admin/gallery', {
        method: 'POST',
        body: JSON.stringify({
          title: file.name,
          file_path: data.path,
          thumb_path: data.path,
          media_type: file.type.startsWith('video') ? 'video' : 'image',
          is_published: 1,
        }),
      });
    }
  }
  loadGallery();
}

async function loadGallery() {
  const grid = $('#gallery-grid');
  try {
    const items = await api('/admin/gallery');
    grid.className = '';
    grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:16px';
    grid.innerHTML = items.map((g) => `
      <div class="panel" style="padding:12px;margin:0">
        ${g.media_type === 'video' ? `<video src="${esc(g.file_path)}" style="width:100%;height:120px;object-fit:cover;border-radius:8px"></video>` :
          `<img src="${esc(g.thumb_path || g.file_path)}" style="width:100%;height:120px;object-fit:cover;border-radius:8px" onerror="this.src=''">`}
        <small>${esc(g.title || g.caption || 'Медиа')}</small>
        <button class="btn btn--sm btn--danger" style="margin-top:8px;width:100%" data-id="${g.id}">Удалить</button>
      </div>`).join('') || '<p class="empty">Галерея пуста</p>';
    grid.querySelectorAll('.btn--danger').forEach((b) => b.addEventListener('click', async () => {
      await api(`/admin/gallery/${b.dataset.id}`, { method: 'DELETE' });
      loadGallery();
    }));
  } catch (e) { grid.innerHTML = `<div class="error">${esc(e.message)}</div>`; }
}

async function renderSeo() {
  const el = $('#content');
  const pages = ['index', 'about', 'projects', 'donate', 'volunteer', 'partners', 'news', 'reports', 'contacts', 'gallery'];
  el.innerHTML = `<div class="page-header"><div><h1>SEO</h1><p>Мета-теги страниц сайта</p></div></div><div id="seo-list" class="loading">Загрузка…</div>`;
  try {
    const rows = await api('/admin/seo');
    const map = Object.fromEntries(rows.map((r) => [r.page_key, r]));
    $('#seo-list').innerHTML = pages.map((p) => {
      const r = map[p] || {};
      return `<div class="panel seo-panel" data-page="${p}"><h2>${p}.html</h2>
        <div class="form-grid">
          <label>Title<input name="title" value="${esc(r.title || '')}"></label>
          <label>Slug<input name="slug" value="${esc(r.slug || p)}"></label>
          <label class="full">Description<textarea name="description">${esc(r.description || '')}</textarea></label>
          <label>OG Title<input name="og_title" value="${esc(r.og_title || '')}"></label>
          <label>OG Image<input name="og_image" value="${esc(r.og_image || '')}"></label>
          <label class="full">Schema JSON<textarea name="schema_json">${esc(r.schema_json || '')}</textarea></label>
        </div>
        <button class="btn btn--primary save-seo" style="margin-top:12px">Сохранить</button>
      </div>`;
    }).join('');
    document.querySelectorAll('.save-seo').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const panel = btn.closest('.seo-panel');
        const body = {};
        panel.querySelectorAll('[name]').forEach((inp) => { body[inp.name] = inp.value; });
        try {
          await api(`/admin/seo/${panel.dataset.page}`, { method: 'PUT', body: JSON.stringify(body) });
          btn.textContent = 'Сохранено ✓';
          setTimeout(() => { btn.textContent = 'Сохранить'; }, 2000);
        } catch (e) { alert(e.message); }
      });
    });
  } catch (e) { $('#seo-list').innerHTML = `<div class="error">${esc(e.message)}</div>`; }
}

async function renderUsers() {
  const el = $('#content');
  el.innerHTML = '<div class="loading">Загрузка…</div>';
  try {
    const users = await api('/admin/users');
    el.innerHTML = `
      <div class="page-header"><div><h1>Пользователи</h1></div><button class="btn btn--primary" id="add-user">+ Добавить</button></div>
      <div class="panel table-wrap"><table>
        <thead><tr><th>Email</th><th>Имя</th><th>Роль</th><th>Статус</th><th></th></tr></thead>
        <tbody>${users.map((u) => `<tr>
          <td>${esc(u.email)}</td><td>${esc(u.name)}</td>
          <td>${esc(ROLE_LABELS[u.role] || u.role)}</td>
          <td>${u.is_active ? 'Активен' : 'Отключён'}</td>
          <td><button class="btn btn--sm edit-user" data-id="${u.id}">Изменить</button></td>
        </tr>`).join('')}</tbody>
      </table></div>`;
    $('#add-user').addEventListener('click', () => openUserForm());
    el.querySelectorAll('.edit-user').forEach((b) => b.addEventListener('click', () => openUserForm(+b.dataset.id, users.find((u) => u.id === +b.dataset.id))));
  } catch (e) { el.innerHTML = `<div class="error">${esc(e.message)}</div>`; }
}

function openUserForm(id, user = {}) {
  const modal = $('#modal');
  $('#modal-title').textContent = id ? 'Редактировать пользователя' : 'Новый пользователь';
  $('#modal-body').innerHTML = `<form id="user-form" class="form-grid">
    ${!id ? '<label>Email<input name="email" type="email" required></label><label>Пароль<input name="password" type="password" required minlength="8"></label>' : ''}
    <label>Имя<input name="name" value="${esc(user.name || '')}" required></label>
    <label>Роль<select name="role">${Object.entries(ROLE_LABELS).map(([k, v]) => `<option value="${k}" ${user.role === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    ${id ? '<label class="checkbox full"><input type="checkbox" name="is_active" ' + (user.is_active ? 'checked' : '') + '> Активен</label><label>Новый пароль<input name="password" type="password" minlength="8" placeholder="Оставьте пустым"></label>' : ''}
  </form>`;
  $('#modal-footer').innerHTML = `<button class="btn" id="modal-cancel">Отмена</button><button class="btn btn--primary" id="modal-save">Сохранить</button>`;
  show(modal);
  $('#modal-close').onclick = $('#modal-cancel').onclick = () => hide(modal);
  $('#modal-save').onclick = async () => {
    const form = $('#user-form');
    const body = { name: form.name.value, role: form.role.value };
    if (id) { body.is_active = form.is_active?.checked ? 1 : 0; if (form.password?.value) body.password = form.password.value; }
    else { body.email = form.email.value; body.password = form.password.value; }
    try {
      if (id) await api(`/admin/users/${id}`, { method: 'PUT', body: JSON.stringify(body) });
      else await api('/admin/users', { method: 'POST', body: JSON.stringify(body) });
      hide(modal); renderUsers();
    } catch (e) { alert(e.message); }
  };
}

async function renderAudit() {
  const el = $('#content');
  el.innerHTML = '<div class="loading">Загрузка…</div>';
  try {
    const rows = await api('/admin/audit');
    el.innerHTML = `
      <div class="page-header"><div><h1>Журнал действий</h1></div></div>
      <div class="panel table-wrap"><table>
        <thead><tr><th>Дата</th><th>Пользователь</th><th>Действие</th><th>Сущность</th><th>Детали</th></tr></thead>
        <tbody>${rows.map((r) => `<tr>
          <td>${fmtDate(r.created_at)}</td><td>${esc(r.user_email || '—')}</td>
          <td>${esc(r.action)}</td><td>${esc(r.entity || '')} #${r.entity_id || ''}</td>
          <td><small>${esc(r.details || '')}</small></td>
        </tr>`).join('')}</tbody>
      </table></div>`;
  } catch (e) { el.innerHTML = `<div class="error">${esc(e.message)}</div>`; }
}

async function renderBackup() {
  const el = $('#content');
  el.innerHTML = `
    <div class="page-header"><div><h1>Резервные копии</h1><p>Копирование базы данных</p></div>
      <button class="btn btn--primary" id="create-backup">Создать копию</button></div>
    <div id="backup-list" class="loading">Загрузка…</div>`;
  $('#create-backup').addEventListener('click', async () => {
    try {
      const r = await api('/admin/backup', { method: 'POST', body: '{}' });
      alert('Резервная копия создана: ' + r.file);
      loadBackups();
    } catch (e) { alert(e.message); }
  });
  loadBackups();
}

async function loadBackups() {
  const list = $('#backup-list');
  try {
    const files = await api('/admin/backups');
    list.innerHTML = `<div class="panel table-wrap"><table>
      <thead><tr><th>Файл</th><th>Размер</th><th>Дата</th><th></th></tr></thead>
      <tbody>${files.map((f) => `<tr>
        <td>${esc(f.name)}</td><td>${(f.size / 1024).toFixed(1)} KB</td><td>${fmtDate(f.created)}</td>
        <td><a class="btn btn--sm" href="/api/admin/backups/${esc(f.name)}" download>Скачать</a></td>
      </tr>`).join('') || '<tr><td colspan="4" class="empty">Нет копий</td></tr>'}</tbody>
    </table></div>`;
  } catch (e) { list.innerHTML = `<div class="error">${esc(e.message)}</div>`; }
}

/* Auth forms */
$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const err = $('#login-error');
  const btn = e.target.querySelector('[type="submit"]');
  hide(err);
  if (btn) { btn.disabled = true; btn.textContent = 'Вход…'; }
  try {
    const data = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: fd.get('email'), password: fd.get('password'), remember: fd.get('remember') === 'on' }),
    });
    saveSession(data);
    showAdmin();
    navigate('dashboard');
  } catch (ex) {
    err.textContent = ex.message;
    show(err);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Войти'; }
  }
});

$('#forgot-link').addEventListener('click', (e) => {
  e.preventDefault();
  hide($('#login-form'));
  show($('#forgot-form'));
});
$('#back-login').addEventListener('click', (e) => {
  e.preventDefault();
  show($('#login-form'));
  hide($('#forgot-form'));
});
$('#forgot-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = new FormData(e.target).get('email');
  const msg = $('#forgot-msg');
  try {
    const data = await api('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
    msg.textContent = data.message || data.devToken ? `Dev-токен: ${data.devToken}` : 'Готово';
    show(msg);
  } catch (ex) { msg.textContent = ex.message; show(msg); }
});

$('#logout-btn').addEventListener('click', async () => {
  await api('/auth/logout', { method: 'POST', body: '{}' }).catch(() => {});
  clearSession();
  showLogin();
});

$('#menu-toggle').addEventListener('click', () => $('#sidebar').classList.toggle('open'));

let searchTimer;
$('#global-search').addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  const q = e.target.value.trim();
  const box = $('#search-results');
  if (q.length < 2) { hide(box); return; }
  searchTimer = setTimeout(async () => {
    try {
      const data = await api(`/admin/search?q=${encodeURIComponent(q)}`);
      if (!data.results.length) { box.innerHTML = '<div style="padding:12px;color:var(--text-muted)">Ничего не найдено</div>'; }
      else {
        box.innerHTML = data.results.map((r) =>
          `<a href="#" data-section="${r.section}">${esc(r.title)} <small>${esc(r.label)}</small></a>`
        ).join('');
        box.querySelectorAll('a').forEach((a) => a.addEventListener('click', (ev) => {
          ev.preventDefault(); hide(box); navigate(a.dataset.section);
        }));
      }
      show(box);
    } catch { hide(box); }
  }, 300);
});

document.addEventListener('click', (e) => {
  if (!e.target.closest('.search-box')) hide($('#search-results'));
});

window.addEventListener('hashchange', () => {
  if (state.user) navigate(location.hash.slice(2) || 'dashboard');
});

if (location.hash.startsWith('#/reset/')) {
  show($('#login-screen'));
  show($('#reset-form'));
  hide($('#login-form'));
  $('#reset-token').value = location.hash.split('/reset/')[1];
}

$('#reset-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  try {
    const data = await api('/auth/reset-password', { method: 'POST', body: JSON.stringify({ token: fd.get('token'), password: fd.get('password') }) });
    $('#reset-msg').textContent = data.message;
    show($('#reset-msg'));
  } catch (ex) { alert(ex.message); }
});

initTheme();
checkAuth();
