const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const store = require('../store');
const { authMiddleware, requireSection } = require('../auth');
const {
  APPEAL_TYPES, APPEAL_STATUSES, STATUS_LIST, parseJsonField, appendHistory,
} = require('../appeals-lib');

const router = express.Router();
router.use(authMiddleware);
router.use(requireSection('appeals'));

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

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      const dir = path.join(store.UPLOADS_DIR, 'appeals', String(req.params.id));
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname) || '';
      cb(null, `${Date.now()}-${uuidv4().slice(0, 8)}${ext}`);
    },
  }),
  limits: { fileSize: 15 * 1024 * 1024 },
});

function enrichAppeal(row) {
  if (!row) return null;
  return {
    ...row,
    type_label: APPEAL_TYPES[row.type] || row.type,
    status_label: APPEAL_STATUSES[row.status] || row.status,
    payload_obj: parseJsonField(row.payload, {}),
    documents_list: parseJsonField(row.documents),
    photos_list: parseJsonField(row.photos),
    history_list: parseJsonField(row.history),
  };
}

router.get('/', (req, res) => {
  const q = (req.query.q || '').trim().toLowerCase();
  let rows = store.all('appeals', (a, b) => b.id - a.id);
  if (q) {
    rows = rows.filter((r) =>
      [r.name, r.email, r.phone, r.message, r.type, APPEAL_TYPES[r.type]]
        .some((v) => String(v || '').toLowerCase().includes(q))
    );
  }
  res.json(rows.map((r) => enrichAppeal(r)));
});

router.get('/meta', (req, res) => {
  res.json({ types: APPEAL_TYPES, statuses: APPEAL_STATUSES, statusList: STATUS_LIST });
});

router.get('/:id', (req, res) => {
  const row = store.getById('appeals', req.params.id);
  if (!row) return res.status(404).json({ error: 'Не найдено' });
  res.json(enrichAppeal(row));
});

router.put('/:id', (req, res) => {
  const existing = store.getById('appeals', req.params.id);
  if (!existing) return res.status(404).json({ error: 'Не найдено' });

  const { status, admin_comment, result, assigned_to } = req.body || {};
  const patch = {};
  const historyEntries = [];

  if (status !== undefined && status !== existing.status) {
    if (!STATUS_LIST.includes(status)) {
      return res.status(400).json({ error: 'Недопустимый статус' });
    }
    patch.status = status;
    historyEntries.push({
      action: 'status_change',
      details: `${APPEAL_STATUSES[existing.status] || existing.status} → ${APPEAL_STATUSES[status]}`,
      user_email: req.user.email,
    });
  }

  if (admin_comment !== undefined && admin_comment !== existing.admin_comment) {
    patch.admin_comment = admin_comment;
    historyEntries.push({
      action: 'comment',
      details: 'Обновлён комментарий администратора',
      user_email: req.user.email,
    });
  }

  if (result !== undefined && result !== existing.result) {
    patch.result = result;
    historyEntries.push({
      action: 'result',
      details: 'Обновлён результат обработки',
      user_email: req.user.email,
    });
  }

  if (assigned_to !== undefined) {
    patch.assigned_to = assigned_to;
    historyEntries.push({
      action: 'assign',
      details: assigned_to ? `Назначен ответственный #${assigned_to}` : 'Снят ответственный',
      user_email: req.user.email,
    });
  }

  let history = existing.history;
  historyEntries.forEach((e) => { history = appendHistory({ history }, e); });
  patch.history = history;

  const updated = store.update('appeals', req.params.id, patch);
  store.logAudit(req.user, 'update', 'appeals', +req.params.id, patch, req.ip);
  res.json(enrichAppeal(updated));
});

router.post('/:id/attachments', upload.array('files', 10), (req, res) => {
  const existing = store.getById('appeals', req.params.id);
  if (!existing) return res.status(404).json({ error: 'Не найдено' });
  if (!req.files?.length) return res.status(400).json({ error: 'Файлы не загружены' });

  const kind = req.body.kind === 'document' ? 'documents' : 'photos';
  const list = parseJsonField(existing[kind]);
  const root = path.join(__dirname, '..', '..');

  req.files.forEach((f) => {
    const rel = '/' + path.relative(root, f.path).replace(/\\/g, '/');
    list.push({
      path: rel,
      name: f.originalname,
      mime: f.mimetype,
      uploaded_at: new Date().toISOString(),
      by: req.user.email,
    });
  });

  const patch = {
    [kind]: JSON.stringify(list),
    history: appendHistory(existing, {
      action: 'upload',
      details: `Добавлено файлов (${kind}): ${req.files.length}`,
      user_email: req.user.email,
    }),
  };

  const updated = store.update('appeals', req.params.id, patch);
  store.logAudit(req.user, 'upload', 'appeals', +req.params.id, { kind, count: req.files.length }, req.ip);
  res.json(enrichAppeal(updated));
});

router.delete('/:id', (req, res) => {
  const existing = store.remove('appeals', req.params.id);
  if (!existing) return res.status(404).json({ error: 'Не найдено' });
  store.logAudit(req.user, 'delete', 'appeals', +req.params.id, existing, req.ip);
  res.json({ ok: true });
});

module.exports = router;
