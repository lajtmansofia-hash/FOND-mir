const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const DATA_DIR = path.join(__dirname, '..', 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');

const TABLES = [
  'users', 'password_resets', 'donations', 'expenses', 'projects', 'animals',
  'news', 'gallery', 'documents', 'appeals', 'volunteers', 'partners',
  'reports', 'audit_log', 'seo_pages', 'login_attempts',
];

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
if (!fs.existsSync(BACKUPS_DIR)) fs.mkdirSync(BACKUPS_DIR, { recursive: true });

function emptyStore() {
  const s = {};
  TABLES.forEach((t) => { s[t] = []; s[`_${t}_id`] = 0; });
  return s;
}

function load() {
  if (!fs.existsSync(STORE_PATH)) return emptyStore();
  try {
    return JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
  } catch {
    return emptyStore();
  }
}

function save(data) {
  fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2), 'utf8');
}

let cache = load();

function persist() {
  save(cache);
}

function nextId(table) {
  const key = `_${table}_id`;
  cache[key] = (cache[key] || 0) + 1;
  return cache[key];
}

function all(table, sortFn) {
  const rows = [...(cache[table] || [])];
  if (sortFn) rows.sort(sortFn);
  return rows;
}

function find(table, predicate) {
  return (cache[table] || []).find(predicate);
}

function filter(table, predicate) {
  return (cache[table] || []).filter(predicate);
}

function getById(table, id) {
  return find(table, (r) => r.id === +id);
}

function insert(table, row) {
  const id = nextId(table);
  const now = new Date().toISOString();
  const record = {
    ...row,
    id,
    created_at: row.created_at || now,
    updated_at: row.updated_at || now,
  };
  cache[table].push(record);
  persist();
  return record;
}

function update(table, id, patch) {
  const idx = cache[table].findIndex((r) => r.id === +id);
  if (idx === -1) return null;
  cache[table][idx] = {
    ...cache[table][idx],
    ...patch,
    updated_at: new Date().toISOString(),
  };
  persist();
  return cache[table][idx];
}

function remove(table, id) {
  const row = getById(table, id);
  if (!row) return null;
  cache[table] = cache[table].filter((r) => r.id !== +id);
  persist();
  return row;
}

function count(table, predicate) {
  if (predicate) return filter(table, predicate).length;
  return (cache[table] || []).length;
}

function sum(table, field, predicate) {
  return filter(table, predicate || (() => true))
    .reduce((acc, r) => acc + (Number(r[field]) || 0), 0);
}

function groupSum(table, groupField, sumField, predicate) {
  const map = {};
  filter(table, predicate || (() => true)).forEach((r) => {
    const k = r[groupField] || '—';
    map[k] = (map[k] || 0) + (Number(r[sumField]) || 0);
  });
  return Object.entries(map).map(([k, total]) => ({ [groupField]: k, total }));
}

function logAudit(user, action, entity, entityId, details, ip) {
  insert('audit_log', {
    user_id: user?.id || null,
    user_email: user?.email || null,
    action,
    entity: entity || null,
    entity_id: entityId || null,
    details: details ? JSON.stringify(details) : null,
    ip: ip || null,
  });
}

function initDatabase() {
  cache = load();
  TABLES.forEach((t) => {
    if (!cache[t]) cache[t] = [];
    if (!cache[`_${t}_id`]) cache[`_${t}_id`] = 0;
  });

  const adminExists = find('users', (u) => u.email === 'admin@domdlyavseh.ru');
  if (!adminExists) {
    insert('users', {
      email: 'admin@domdlyavseh.ru',
      password_hash: bcrypt.hashSync('Admin2026!', 12),
      name: 'Главный администратор',
      role: 'super_admin',
      is_active: 1,
    });
  } else if (!bcrypt.compareSync('Admin2026!', adminExists.password_hash)) {
    update('users', adminExists.id, {
      password_hash: bcrypt.hashSync('Admin2026!', 12),
      is_active: 1,
    });
    console.warn('  Внимание: пароль admin@domdlyavseh.ru сброшен на Admin2026! (хеш в store.json был повреждён)');
  }
  persist();
}

function backupStore(destPath) {
  fs.copyFileSync(STORE_PATH, destPath);
}

initDatabase();

module.exports = {
  all,
  find,
  filter,
  getById,
  insert,
  update,
  remove,
  count,
  sum,
  groupSum,
  logAudit,
  backupStore,
  STORE_PATH,
  UPLOADS_DIR,
  BACKUPS_DIR,
};
