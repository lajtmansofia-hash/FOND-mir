const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const store = require('../store');
const { authMiddleware, requireSection } = require('../auth');

const router = express.Router();
router.use(authMiddleware);

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const sub = req.query.folder || 'general';
    const dir = path.join(store.UPLOADS_DIR, sub);
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '';
    cb(null, `${Date.now()}-${uuidv4().slice(0, 8)}${ext}`);
  },
});

const upload = multer({ storage, limits: { fileSize: 25 * 1024 * 1024 } });

function csrfCheck(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const header = req.headers['x-csrf-token'];
  const cookie = req.cookies?.fond_csrf;
  if (!header || !cookie || header !== cookie) {
    return res.status(403).json({ error: 'Недействительный CSRF-токен' });
  }
  next();
}

router.use(csrfCheck);

function sortDesc(a, b) {
  return (b.id || 0) - (a.id || 0);
}

function crud(table, section, fields) {
  router.get(`/${table}`, requireSection(section), (req, res) => {
    let rows = store.all(table, sortDesc);
    const q = (req.query.q || '').trim();
    if (q) {
      const like = q.toLowerCase();
      const searchCols = fields.filter((f) => ['title', 'name', 'email', 'comment', 'description', 'message'].includes(f));
      rows = rows.filter((r) => searchCols.some((c) => String(r[c] || '').toLowerCase().includes(like)));
    }
    res.json(rows);
  });

  router.get(`/${table}/:id`, requireSection(section), (req, res) => {
    const row = store.getById(table, req.params.id);
    if (!row) return res.status(404).json({ error: 'Не найдено' });
    res.json(row);
  });

  router.post(`/${table}`, requireSection(section), (req, res) => {
    const data = {};
    fields.forEach((f) => {
      if (req.body[f] !== undefined) data[f] = req.body[f];
    });
    if (fields.includes('currency') && !data.currency) data.currency = 'RUB';
    if (fields.includes('created_by')) data.created_by = req.user.id;
    const row = store.insert(table, data);
    store.logAudit(req.user, 'create', table, row.id, data, req.ip);
    res.status(201).json(row);
  });

  router.put(`/${table}/:id`, requireSection(section), (req, res) => {
    const existing = store.getById(table, req.params.id);
    if (!existing) return res.status(404).json({ error: 'Не найдено' });
    const data = {};
    fields.forEach((f) => {
      if (req.body[f] !== undefined) data[f] = req.body[f];
    });
    const row = store.update(table, req.params.id, data);
    store.logAudit(req.user, 'update', table, +req.params.id, data, req.ip);
    res.json(row);
  });

  router.delete(`/${table}/:id`, requireSection(section), (req, res) => {
    const existing = store.remove(table, req.params.id);
    if (!existing) return res.status(404).json({ error: 'Не найдено' });
    store.logAudit(req.user, 'delete', table, +req.params.id, existing, req.ip);
    res.json({ ok: true });
  });
}

crud('donations', 'donations', ['date', 'amount', 'currency', 'type', 'comment', 'source', 'purpose', 'is_published', 'created_by']);
crud('expenses', 'expenses', ['date', 'amount', 'currency', 'category', 'description', 'document_path', 'photo_path', 'is_published', 'created_by']);
crud('projects', 'projects', ['title', 'slug', 'description', 'category', 'region', 'status', 'image_url', 'video_url', 'is_published', 'seo_title', 'seo_description', 'created_by']);
crud('animals', 'animals', ['name', 'species', 'age', 'gender', 'story', 'status', 'location', 'curator', 'treatment', 'photos', 'videos', 'documents', 'is_published', 'created_by']);
crud('news', 'news', ['title', 'slug', 'excerpt', 'content', 'category', 'image_url', 'status', 'published_at', 'seo_title', 'seo_description', 'og_image', 'schema_json', 'created_by']);
crud('gallery', 'gallery', ['title', 'caption', 'category', 'file_path', 'thumb_path', 'media_type', 'is_published', 'created_by']);
crud('documents', 'documents', ['title', 'file_path', 'file_type', 'version', 'published_at', 'is_published', 'created_by']);
router.use('/appeals', require('./appeals-admin'));
crud('volunteers', 'volunteers', ['name', 'surname', 'email', 'phone', 'city', 'skills', 'directions', 'status', 'history', 'appeal_id']);
crud('partners', 'partners', ['name', 'logo_path', 'contacts', 'documents', 'history', 'is_published']);
crud('reports', 'reports', ['title', 'type', 'period', 'file_path', 'content', 'is_published', 'created_by']);

router.get('/dashboard', requireSection('dashboard'), (req, res) => {
  const isRub = (r) => (r.currency || 'RUB') === 'RUB';
  const donationsSum = store.sum('donations', 'amount', isRub);
  const expensesSum = store.sum('expenses', 'amount', isRub);
  const stats = {
    usersCount: store.count('users'),
    usersActive: store.count('users', (u) => u.is_active !== 0),
    donationsCount: store.count('donations'),
    donationsSum,
    expensesCount: store.count('expenses'),
    expensesSum,
    balance: donationsSum - expensesSum,
    projectsActive: store.count('projects', (p) => p.status === 'active' && p.is_published),
    animalsCount: store.count('animals', (a) => a.is_published),
    volunteersCount: store.count('volunteers'),
    volunteersActive: store.count('volunteers', (v) => v.status === 'active'),
    partnersCount: store.count('partners', (p) => p.is_published),
    appealsNew: store.count('appeals', (a) => a.status === 'new'),
    appealsTotal: store.count('appeals'),
  };

  const sectionCounts = {
    animals: store.count('animals'),
    projects: store.count('projects'),
    donations: store.count('donations'),
    volunteers: store.count('volunteers'),
    partners: store.count('partners'),
    appeals: store.count('appeals'),
  };

  const recentNews = store.all('news', sortDesc).slice(0, 5).map(({ id, title, status, created_at }) => ({ id, title, status, created_at }));
  const recentReports = store.all('reports', sortDesc).slice(0, 5).map(({ id, title, type, created_at }) => ({ id, title, type, created_at }));
  const recentGallery = store.all('gallery', sortDesc).slice(0, 6).map(({ id, title, thumb_path, file_path, created_at }) => ({ id, title, thumb_path, file_path, created_at }));

  const monthlyIncome = monthSeries('donations', 'amount', (d) => (d.currency || 'RUB') === 'RUB');
  const monthlyExpense = monthSeries('expenses', 'amount', (e) => (e.currency || 'RUB') === 'RUB');
  const expenseByCategory = store.groupSum('expenses', 'category', 'amount').sort((a, b) => b.total - a.total).slice(0, 8);

  res.json({ stats, sectionCounts, recentNews, recentReports, recentGallery, monthlyIncome, monthlyExpense, expenseByCategory });
});

function monthSeries(table, field, predicate) {
  const map = {};
  store.filter(table, predicate).forEach((r) => {
    if (!r.date) return;
    const month = r.date.slice(0, 7);
    map[month] = (map[month] || 0) + (Number(r[field]) || 0);
  });
  return Object.entries(map).sort(([a], [b]) => a.localeCompare(b)).map(([month, total]) => ({ month, total }));
}

router.get('/finances', requireSection('finances'), (req, res) => {
  const income = store.sum('donations', 'amount', (d) => (d.currency || 'RUB') === 'RUB');
  const expense = store.sum('expenses', 'amount', (e) => (e.currency || 'RUB') === 'RUB');
  const byCategory = store.groupSum('expenses', 'category', 'amount').sort((a, b) => b.total - a.total);
  const recentDonations = store.all('donations', (a, b) => new Date(b.date) - new Date(a.date)).slice(0, 10);
  const recentExpenses = store.all('expenses', (a, b) => new Date(b.date) - new Date(a.date)).slice(0, 10);
  res.json({ income, expense, balance: income - expense, byCategory, recentDonations, recentExpenses });
});

router.get('/search', requireSection('dashboard'), (req, res) => {
  const q = (req.query.q || '').trim().toLowerCase();
  if (!q || q.length < 2) return res.json({ results: [] });
  const { canAccess } = require('../permissions');
  const results = [];
  const tables = [
    { table: 'news', section: 'news', label: 'Новости', cols: ['title', 'excerpt'] },
    { table: 'projects', section: 'projects', label: 'Проекты', cols: ['title', 'description'] },
    { table: 'animals', section: 'animals', label: 'Животные', cols: ['name', 'species'] },
    { table: 'donations', section: 'donations', label: 'Пожертвования', cols: ['comment', 'source'] },
    { table: 'appeals', section: 'appeals', label: 'Обращения', cols: ['name', 'message'] },
  ];
  tables.forEach(({ table, section, label, cols }) => {
    if (!canAccess(req.user.role, section)) return;
    store.filter(table, (r) => cols.some((c) => String(r[c] || '').toLowerCase().includes(q))).slice(0, 5)
      .forEach((r) => results.push({ section, label, id: r.id, title: r.title || r.name || r.comment || `#${r.id}` }));
  });
  res.json({ results });
});

router.get('/seo', requireSection('seo'), (req, res) => {
  res.json(store.all('seo_pages', (a, b) => a.page_key.localeCompare(b.page_key)));
});

router.put('/seo/:pageKey', requireSection('seo'), (req, res) => {
  const { pageKey } = req.params;
  const fields = ['title', 'description', 'slug', 'og_title', 'og_description', 'og_image', 'schema_json'];
  const existing = store.find('seo_pages', (p) => p.page_key === pageKey);
  const data = { page_key: pageKey };
  fields.forEach((f) => {
    if (req.body[f] !== undefined) data[f] = req.body[f];
  });
  let row;
  if (existing) row = store.update('seo_pages', existing.id, data);
  else row = store.insert('seo_pages', data);
  store.logAudit(req.user, 'update', 'seo_pages', pageKey, data, req.ip);
  res.json(row);
});

router.get('/users', requireSection('users'), (req, res) => {
  res.json(store.all('users', sortDesc).map(({ password_hash, ...u }) => u));
});

router.post('/users', requireSection('users'), (req, res) => {
  const bcrypt = require('bcryptjs');
  const { email, password, name, role } = req.body;
  if (!email || !password || !name) return res.status(400).json({ error: 'Заполните обязательные поля' });
  if (store.find('users', (u) => u.email === email.toLowerCase().trim())) {
    return res.status(400).json({ error: 'Email уже используется' });
  }
  const row = store.insert('users', {
    email: email.toLowerCase().trim(),
    password_hash: bcrypt.hashSync(password, 12),
    name,
    role: role || 'content_manager',
    is_active: 1,
  });
  store.logAudit(req.user, 'create', 'users', row.id, { email, role }, req.ip);
  const { password_hash, ...safe } = row;
  res.status(201).json(safe);
});

router.put('/users/:id', requireSection('users'), (req, res) => {
  const bcrypt = require('bcryptjs');
  const { name, role, is_active, password } = req.body;
  const patch = {};
  if (name) patch.name = name;
  if (role) patch.role = role;
  if (is_active !== undefined) patch.is_active = is_active ? 1 : 0;
  if (password) patch.password_hash = bcrypt.hashSync(password, 12);
  const row = store.update('users', req.params.id, patch);
  if (!row) return res.status(404).json({ error: 'Не найдено' });
  store.logAudit(req.user, 'update', 'users', +req.params.id, { name, role, is_active }, req.ip);
  const { password_hash, ...safe } = row;
  res.json(safe);
});

router.get('/audit', requireSection('audit'), (req, res) => {
  res.json(store.all('audit_log', sortDesc).slice(0, 200));
});

router.post('/backup', requireSection('backup'), (req, res) => {
  const name = `fond-backup-${Date.now()}.json`;
  const dest = path.join(store.BACKUPS_DIR, name);
  store.backupStore(dest);
  store.logAudit(req.user, 'backup', 'database', null, { file: name }, req.ip);
  res.json({ ok: true, file: name, path: `/api/admin/backups/${name}` });
});

router.get('/backups', requireSection('backup'), (req, res) => {
  const files = fs.readdirSync(store.BACKUPS_DIR).filter((f) => f.endsWith('.json')).map((f) => ({
    name: f,
    size: fs.statSync(path.join(store.BACKUPS_DIR, f)).size,
    created: fs.statSync(path.join(store.BACKUPS_DIR, f)).mtime,
  }));
  res.json(files);
});

router.get('/backups/:file', requireSection('backup'), (req, res) => {
  const file = path.basename(req.params.file);
  const full = path.join(store.BACKUPS_DIR, file);
  if (!fs.existsSync(full)) return res.status(404).json({ error: 'Файл не найден' });
  res.download(full);
});

router.post('/upload', requireSection('gallery'), upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Файл не загружен' });
  const rel = path.relative(path.join(__dirname, '..', '..'), req.file.path).replace(/\\/g, '/');
  store.logAudit(req.user, 'upload', 'files', null, { path: rel }, req.ip);
  res.json({ path: '/' + rel, filename: req.file.filename, originalName: req.file.originalname });
});

module.exports = router;
