const jwt = require('jsonwebtoken');
const { canAccess } = require('./permissions');

const JWT_SECRET = process.env.JWT_SECRET || 'dom-dlya-vseh-dev-secret-change-in-production';
const JWT_EXPIRES = process.env.JWT_EXPIRES || '8h';
const COOKIE_NAME = 'fond_admin_token';

function signToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, name: user.name },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES }
  );
}

function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

function authMiddleware(req, res, next) {
  const header = req.headers.authorization;
  const cookieToken = req.cookies?.[COOKIE_NAME];
  const token = header?.startsWith('Bearer ') ? header.slice(7) : cookieToken;

  if (!token) {
    return res.status(401).json({ error: 'Требуется авторизация' });
  }

  try {
    req.user = verifyToken(token);
    next();
  } catch {
    return res.status(401).json({ error: 'Сессия истекла. Войдите снова.' });
  }
}

function requireSection(section) {
  return (req, res, next) => {
    if (!req.user || !canAccess(req.user.role, section)) {
      return res.status(403).json({ error: 'Недостаточно прав для этого раздела' });
    }
    next();
  };
}

module.exports = {
  JWT_SECRET,
  COOKIE_NAME,
  signToken,
  verifyToken,
  authMiddleware,
  requireSection,
};
