const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { v4: uuidv4 } = require('uuid');
const store = require('../store');
const { signToken, COOKIE_NAME } = require('../auth');
const { getMenuForRole } = require('../permissions');

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: 'Слишком много попыток входа. Попробуйте через 15 минут.' },
  standardHeaders: true,
  legacyHeaders: false,
});

function recordLoginAttempt(email, ip, success) {
  store.insert('login_attempts', { email, ip, success: success ? 1 : 0 });
}

function isLockedOut(email, ip) {
  const since = Date.now() - 15 * 60 * 1000;
  const failed = store.filter('login_attempts', (a) => {
    const t = new Date(a.created_at).getTime();
    return (a.email === email || a.ip === ip) && !a.success && t > since;
  });
  return failed.length >= 10;
}

router.post('/login', loginLimiter, (req, res) => {
  const { email, password, remember } = req.body || {};
  const ip = req.ip;

  if (!email || !password) {
    return res.status(400).json({ error: 'Укажите email и пароль' });
  }

  if (isLockedOut(email, ip)) {
    return res.status(429).json({ error: 'Аккаунт временно заблокирован из-за множества неудачных попыток.' });
  }

  const user = store.find('users', (u) => u.email === email.toLowerCase().trim() && u.is_active !== 0);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    recordLoginAttempt(email, ip, false);
    return res.status(401).json({ error: 'Неверный email или пароль' });
  }

  recordLoginAttempt(email, ip, true);
  const token = signToken(user);
  const csrfToken = uuidv4();

  const maxAge = remember ? 30 * 24 * 60 * 60 * 1000 : 8 * 60 * 60 * 1000;
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge,
  });
  res.cookie('fond_csrf', csrfToken, {
    httpOnly: false,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge,
  });

  store.logAudit(user, 'login', 'users', user.id, { remember: !!remember }, ip);

  res.json({
    token,
    csrfToken,
    user: { id: user.id, email: user.email, name: user.name, role: user.role },
    menu: getMenuForRole(user.role),
  });
});

router.post('/logout', (req, res) => {
  res.clearCookie(COOKIE_NAME);
  res.clearCookie('fond_csrf');
  res.json({ ok: true });
});

router.post('/forgot-password', loginLimiter, (req, res) => {
  const { email } = req.body || {};
  if (!email) return res.status(400).json({ error: 'Укажите email' });

  const user = store.find('users', (u) => u.email === email.toLowerCase().trim() && u.is_active !== 0);
  if (user) {
    const token = uuidv4();
    const expires = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    store.insert('password_resets', { user_id: user.id, token, expires_at: expires, used: 0 });
    if (process.env.NODE_ENV !== 'production') {
      return res.json({ ok: true, devToken: token, message: 'Ссылка для сброса (dev): /admin#reset/' + token });
    }
  }
  res.json({ ok: true, message: 'Если аккаунт существует, инструкции отправлены на email.' });
});

router.post('/reset-password', (req, res) => {
  const { token, password } = req.body || {};
  if (!token || !password || password.length < 8) {
    return res.status(400).json({ error: 'Токен и пароль (мин. 8 символов) обязательны' });
  }

  const row = store.find('password_resets', (pr) => {
    if (pr.token !== token || pr.used) return false;
    return new Date(pr.expires_at) > new Date();
  });

  if (!row) return res.status(400).json({ error: 'Недействительная или просроченная ссылка' });

  const hash = bcrypt.hashSync(password, 12);
  store.update('users', row.user_id, { password_hash: hash });
  store.update('password_resets', row.id, { used: 1 });

  res.json({ ok: true, message: 'Пароль успешно изменён' });
});

router.get('/me', require('../auth').authMiddleware, (req, res) => {
  res.json({
    user: req.user,
    menu: getMenuForRole(req.user.role),
    csrfToken: req.cookies?.fond_csrf || null,
  });
});

module.exports = router;
