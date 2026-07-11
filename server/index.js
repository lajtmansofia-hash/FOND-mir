const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const cors = require('cors');

const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');
const publicRoutes = require('./routes/public');

const app = express();
const PORT = process.env.PORT || 3000;
const ROOT = path.join(__dirname, '..');

app.set('trust proxy', 1);

app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
}));
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.use('/uploads', express.static(path.join(ROOT, 'uploads')));
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/public', publicRoutes);

app.use('/admin', express.static(path.join(ROOT, 'admin')));
app.get('/admin/*', (req, res) => {
  res.sendFile(path.join(ROOT, 'admin', 'index.html'));
});

app.use(express.static(ROOT, {
  index: 'index.html',
  extensions: ['html'],
}));

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  const file = path.join(ROOT, req.path.endsWith('.html') ? req.path : req.path + '.html');
  res.sendFile(file, (err) => {
    if (err) res.status(404).sendFile(path.join(ROOT, 'index.html'));
  });
});

app.listen(PORT, () => {
  console.log(`\n  Фонд «Дом для всех» — сервер запущен`);
  console.log(`  Сайт:    http://localhost:${PORT}`);
  console.log(`  Админка: http://localhost:${PORT}/admin`);
  console.log(`  Логин:   admin@domdlyavseh.ru / Admin2026!\n`);
});

module.exports = app;
