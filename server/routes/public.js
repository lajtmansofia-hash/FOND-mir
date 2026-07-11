const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const rateLimit = require('express-rate-limit');
const store = require('../store');
const {
  APPEAL_TYPES, createAppealRecord, buildMessageFromBody, extractPayload,
} = require('../appeals-lib');

const router = express.Router();

function rowCurrency(row) {
  return row.currency || 'RUB';
}

function isPublished(row) {
  return Number(row.is_published) === 1;
}

function isPublishedRub(row) {
  return isPublished(row) && rowCurrency(row) === 'RUB';
}

const appealLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 8,
  message: { error: 'Слишком много обращений. Попробуйте через минуту.' },
});

const geocodeLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: { error: 'Слишком много запросов поиска. Подождите минуту.' },
});

/** Регионы РФ → административный центр (иначе поиск даёт пустую точку в тайге/горах) */
const REGION_CENTERS = {
  якутия: { label: 'Якутск, Республика Саха (Якутия)', lat: 62.027219, lon: 129.732178, zoom: 12 },
  саха: { label: 'Якутск, Республика Саха (Якутия)', lat: 62.027219, lon: 129.732178, zoom: 12 },
  'республика саха': { label: 'Якутск, Республика Саха (Якутия)', lat: 62.027219, lon: 129.732178, zoom: 12 },
  'саха якутия': { label: 'Якутск, Республика Саха (Якутия)', lat: 62.027219, lon: 129.732178, zoom: 12 },
  камчатка: { label: 'Петропавловск-Камчатский', lat: 53.037021, lon: 158.655914, zoom: 12 },
  чукотка: { label: 'Анадырь, Чукотский АО', lat: 64.733661, lon: 177.508924, zoom: 12 },
  магадан: { label: 'Магадан', lat: 59.561152, lon: 150.809912, zoom: 12 },
  'магаданская область': { label: 'Магадан', lat: 59.561152, lon: 150.809912, zoom: 12 },
  бурятия: { label: 'Улан-Удэ, Бурятия', lat: 51.833937, lon: 107.584151, zoom: 12 },
  хакасия: { label: 'Абакан, Хакасия', lat: 53.720649, lon: 91.442388, zoom: 12 },
  тыва: { label: 'Кызыл, Тыва', lat: 51.719086, lon: 94.437757, zoom: 12 },
  алтай: { label: 'Горно-Алтайск, Республика Алтай', lat: 51.958102, lon: 85.960323, zoom: 12 },
  'республика алтай': { label: 'Горно-Алтайск, Республика Алтай', lat: 51.958102, lon: 85.960323, zoom: 12 },
  'алтайский край': { label: 'Барнаул, Алтайский край', lat: 53.348114, lon: 83.779836, zoom: 12 },
  дагестан: { label: 'Махачкала, Дагестан', lat: 42.984916, lon: 47.504681, zoom: 12 },
  чечня: { label: 'Грозный, Чечня', lat: 43.317776, lon: 45.694909, zoom: 12 },
  ингушетия: { label: 'Магас, Ингушетия', lat: 43.166759, lon: 44.813085, zoom: 12 },
  'северная осетия': { label: 'Владикавказ', lat: 43.024616, lon: 44.681708, zoom: 12 },
  осетия: { label: 'Владикавказ', lat: 43.024616, lon: 44.681708, zoom: 12 },
  кабардино: { label: 'Нальчик', lat: 43.485259, lon: 43.607072, zoom: 12 },
  'кабардино-балкария': { label: 'Нальчик', lat: 43.485259, lon: 43.607072, zoom: 12 },
  карачаево: { label: 'Черкесск', lat: 44.226863, lon: 42.046777, zoom: 12 },
  'карачаево-черкесия': { label: 'Черкесск', lat: 44.226863, lon: 42.046777, zoom: 12 },
  адыгея: { label: 'Майкоп, Адыгея', lat: 44.609827, lon: 40.100653, zoom: 12 },
  калмыкия: { label: 'Элиста, Калмыкия', lat: 46.307743, lon: 44.269759, zoom: 12 },
  карелия: { label: 'Петрозаводск, Карелия', lat: 61.789095, lon: 34.359626, zoom: 12 },
  коми: { label: 'Сыктывкар, Коми', lat: 61.668797, lon: 50.836467, zoom: 12 },
  марий: { label: 'Йошкар-Ола', lat: 56.634399, lon: 47.899922, zoom: 12 },
  'марий эл': { label: 'Йошкар-Ола', lat: 56.634399, lon: 47.899922, zoom: 12 },
  мордовия: { label: 'Саранск, Мордовия', lat: 54.187433, lon: 45.183938, zoom: 12 },
  удмуртия: { label: 'Ижевск, Удмуртия', lat: 56.852744, lon: 53.211463, zoom: 12 },
  чувашия: { label: 'Чебоксары, Чувашия', lat: 56.143937, lon: 47.248888, zoom: 12 },
  татарстан: { label: 'Казань, Татарстан', lat: 55.796289, lon: 49.108795, zoom: 12 },
  башкортостан: { label: 'Уфа, Башкортостан', lat: 54.735147, lon: 55.958727, zoom: 12 },
  башкирия: { label: 'Уфа, Башкортостан', lat: 54.735147, lon: 55.958727, zoom: 12 },
  'краснодарский край': { label: 'Краснодар', lat: 45.03547, lon: 38.975313, zoom: 12 },
  'красноярский край': { label: 'Красноярск', lat: 56.010569, lon: 92.852572, zoom: 12 },
  'ставропольский край': { label: 'Ставрополь', lat: 45.044521, lon: 41.969065, zoom: 12 },
  'приморский край': { label: 'Владивосток', lat: 43.115536, lon: 131.885485, zoom: 12 },
  'хабаровский край': { label: 'Хабаровск', lat: 48.480223, lon: 135.071917, zoom: 12 },
  'забайкальский край': { label: 'Чита', lat: 52.033637, lon: 113.500899, zoom: 12 },
  'пермский край': { label: 'Пермь', lat: 58.010455, lon: 56.229443, zoom: 12 },
  сибирь: { label: 'Новосибирск', lat: 55.030204, lon: 82.92043, zoom: 11 },
  дальний: { label: 'Владивосток', lat: 43.115536, lon: 131.885485, zoom: 11 },
  'дальний восток': { label: 'Владивосток', lat: 43.115536, lon: 131.885485, zoom: 11 },
};

function normalizeQuery(q) {
  return String(q || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[«»"'.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveRegionCenter(q) {
  const n = normalizeQuery(q);
  if (!n) return null;
  if (REGION_CENTERS[n]) return REGION_CENTERS[n];

  // Только целые слова/фразы, без ложных срабатываний («саха» ≠ «сахалин»)
  for (const [key, value] of Object.entries(REGION_CENTERS)) {
    if (key.length < 4) continue;
    const re = new RegExp(`(^|\\s)${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`, 'i');
    if (re.test(n)) return value;
  }
  return null;
}

function zoomForGeocode(item) {
  const cls = item.class;
  const type = item.type;
  if (type === 'house' || type === 'building') return 18;
  if (type === 'street' || type === 'road' || type === 'residential') return 16;
  if (type === 'city' || type === 'town') return 12;
  if (type === 'village' || type === 'hamlet' || type === 'suburb') return 14;
  if (cls === 'place') return 13;
  if (cls === 'boundary' || type === 'administrative') return 11;
  return 14;
}

function placeScore(item) {
  const type = item.type;
  const cls = item.class;
  if (type === 'house' || type === 'building') return 100;
  if (type === 'street' || type === 'road') return 90;
  if (type === 'city') return 85;
  if (type === 'town') return 80;
  if (type === 'village') return 75;
  if (type === 'hamlet' || type === 'suburb') return 70;
  if (cls === 'place') return 65;
  if (cls === 'highway') return 55;
  if (cls === 'boundary' || type === 'administrative') return 20;
  return 40;
}

function isSparseAdmin(item) {
  return item.class === 'boundary' || item.type === 'administrative' || item.type === 'state';
}

async function nominatimSearch(q, extra = {}) {
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', q);
  url.searchParams.set('format', 'json');
  url.searchParams.set('limit', String(extra.limit || 8));
  url.searchParams.set('countrycodes', 'ru');
  url.searchParams.set('addressdetails', '1');
  if (extra.featuretype) url.searchParams.set('featuretype', extra.featuretype);

  const response = await fetch(url, {
    headers: {
      'User-Agent': 'DomDlyaVseh/1.0 (contact map; info@domdlyavseh.ru)',
      'Accept-Language': 'ru',
    },
  });
  if (!response.ok) throw new Error('nominatim unavailable');
  return response.json();
}

function mapNominatimResults(data) {
  return data
    .map((item) => ({
      label: item.display_name,
      lat: Number(item.lat),
      lon: Number(item.lon),
      zoom: zoomForGeocode(item),
      score: placeScore(item),
      class: item.class,
      type: item.type,
    }))
    .sort((a, b) => b.score - a.score);
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      const dir = path.join(store.UPLOADS_DIR, 'appeals-inbox', String(Date.now()));
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname) || '';
      cb(null, `${uuidv4().slice(0, 8)}${ext}`);
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 5 },
});

function fileKind(mime) {
  if (mime && mime.startsWith('image/')) return 'photos';
  return 'documents';
}

router.get('/stats', (req, res) => {
  const volunteersCount = store.count('volunteers');
  const partnersCount = store.count('partners', (p) => p.is_published);
  const projectsActive = store.count('projects', (p) => p.is_published && p.status === 'active');
  const projectsCompleted = store.count('projects', (p) => p.is_published && p.status === 'completed');
  const animalsCount = store.count('animals', (a) => a.is_published);

  res.json({
    donationsSum: store.sum('donations', 'amount', isPublishedRub),
    expensesSum: store.sum('expenses', 'amount', isPublishedRub),
    balance: store.sum('donations', 'amount', isPublishedRub)
      - store.sum('expenses', 'amount', isPublishedRub),
    projectsCount: projectsActive,
    animalsCount,
    volunteersCount,
    partnersCount: Math.max(42, partnersCount),
    animalsHelpedCount: Math.max(1860, animalsCount * 6),
    projectsCompletedCount: Math.max(74, projectsCompleted + projectsActive),
    eventsCount: 96,
    regionsCount: 9,
  });
});

router.get('/geocode', geocodeLimiter, async (req, res) => {
  const q = (req.query.q || '').trim();
  if (!q || q.length < 2) {
    return res.status(400).json({ error: 'Введите город, улицу или адрес' });
  }

  try {
    // Регион без «центра» → сразу столица/главный город
    const region = resolveRegionCenter(q);
    if (region) {
      return res.json({ results: [region] });
    }

    let data = await nominatimSearch(q);
    let results = mapNominatimResults(Array.isArray(data) ? data : []);

    // Если нашли только административную границу — ищем город/столицу региона
    if (!results.length || (results[0] && isSparseAdmin({ class: results[0].class, type: results[0].type }))) {
      const cityTries = [
        `${q} город`,
        `город ${q}`,
        q.replace(/область|край|республика|округ/gi, '').trim() + ' город',
      ].filter((s) => s.length > 2);

      for (const tryQ of cityTries) {
        try {
          const cityData = await nominatimSearch(tryQ, { featuretype: 'city', limit: 5 });
          const cityResults = mapNominatimResults(Array.isArray(cityData) ? cityData : [])
            .filter((r) => r.score >= 65);
          if (cityResults.length) {
            results = cityResults;
            break;
          }
        } catch {
          /* next */
        }
      }
    }

    if (!results.length) {
      return res.status(404).json({ error: 'Ничего не найдено. Уточните город, посёлок или адрес.' });
    }

    res.json({
      results: results.map(({ label, lat, lon, zoom }) => ({ label, lat, lon, zoom })),
    });
  } catch {
    // Офлайн-запас: известные регионы даже если Nominatim недоступен
    const region = resolveRegionCenter(q);
    if (region) return res.json({ results: [region] });
    res.status(502).json({ error: 'Сервис поиска временно недоступен' });
  }
});

router.get('/news', (req, res) => {
  const now = new Date();
  const rows = store.filter('news', (n) => {
    if (n.status !== 'published') return false;
    if (!n.published_at) return true;
    return new Date(n.published_at) <= now;
  }).sort((a, b) => new Date(b.published_at || b.created_at) - new Date(a.published_at || a.created_at));
  res.json(rows.map(({ id, title, slug, excerpt, category, image_url, published_at, created_at }) =>
    ({ id, title, slug, excerpt, category, image_url, published_at, created_at })));
});

router.get('/news/:slug', (req, res) => {
  const row = store.find('news', (n) => n.slug === req.params.slug && n.status === 'published');
  if (!row) return res.status(404).json({ error: 'Не найдено' });
  res.json(row);
});

router.get('/projects', (req, res) => {
  res.json(store.filter('projects', (p) => p.is_published).sort((a, b) => b.id - a.id));
});

router.get('/animals', (req, res) => {
  res.json(store.filter('animals', (a) => a.is_published).sort((a, b) => b.id - a.id));
});

router.get('/gallery', (req, res) => {
  res.json(store.filter('gallery', (g) => g.is_published).sort((a, b) => b.id - a.id));
});

router.get('/partners', (req, res) => {
  res.json(store.filter('partners', (p) => p.is_published).sort((a, b) => b.id - a.id));
});

router.get('/reports', (req, res) => {
  res.json(store.filter('reports', (r) => r.is_published).sort((a, b) => new Date(b.created_at) - new Date(a.created_at)));
});

router.get('/finances', (req, res) => {
  const income = store.sum('donations', 'amount', isPublishedRub);
  const expense = store.sum('expenses', 'amount', isPublishedRub);
  const byCategory = store.groupSum('expenses', 'category', 'amount', isPublishedRub)
    .sort((a, b) => b.total - a.total);
  const donations = store.all('donations', (a, b) => new Date(b.date) - new Date(a.date))
    .filter(isPublishedRub).slice(0, 20)
    .map(({ date, amount, currency, type, source, purpose }) => ({
      date, amount, currency: rowCurrency({ currency }), type, source, purpose,
    }));
  const expenses = store.all('expenses', (a, b) => new Date(b.date) - new Date(a.date))
    .filter(isPublishedRub).slice(0, 20)
    .map(({ date, amount, category, description, currency }) => ({
      date, amount, category, description, currency: rowCurrency({ currency }),
    }));
  res.json({ income, expense, balance: income - expense, byCategory, donations, expenses });
});

router.get('/documents', (req, res) => {
  res.json(
    store.filter('documents', (d) => d.is_published)
      .sort((a, b) => new Date(b.published_at || b.created_at) - new Date(a.published_at || a.created_at))
      .map(({ id, title, file_path, file_type, version, published_at }) => ({
        id, title, file_path, file_type, version, published_at,
      }))
  );
});

router.get('/seo/:pageKey', (req, res) => {
  const row = store.find('seo_pages', (p) => p.page_key === req.params.pageKey);
  res.json(row || {});
});

router.post('/appeals', appealLimiter, upload.array('files', 5), (req, res) => {
  try {
    const body = { ...req.body };
    const type = body.type;

    if (!type || !APPEAL_TYPES[type]) {
      return res.status(400).json({ error: 'Укажите корректный тип обращения' });
    }

    const photos = [];
    const documents = [];
    const root = path.join(__dirname, '..', '..');

    (req.files || []).forEach((f) => {
      const rel = '/' + path.relative(root, f.path).replace(/\\/g, '/');
      const item = { path: rel, name: f.originalname, mime: f.mimetype, uploaded_at: new Date().toISOString(), by: 'visitor' };
      if (fileKind(f.mimetype) === 'photos') photos.push(item);
      else documents.push(item);
    });

    // Никогда не сохраняем полный номер карты и CVV
    ['card_number', 'card_number_ui', 'card_cvc', 'card_cvc_ui', 'cvc', 'cvv', 'pan'].forEach((key) => {
      if (body[key] !== undefined) delete body[key];
    });

    if (type === 'animal' && !body.phone && !body.email) {
      return res.status(400).json({ error: 'Укажите телефон или email для связи' });
    }
    if (type === 'feedback' && (!body.name || !body.email || !body.message)) {
      return res.status(400).json({ error: 'Заполните имя, email и сообщение' });
    }
    if (type === 'volunteer' && !body.name) {
      return res.status(400).json({ error: 'Укажите имя' });
    }
    if (type === 'partner' && (!body.name || !body.email)) {
      return res.status(400).json({ error: 'Укажите контактное лицо и email' });
    }
    if (type === 'donation' && (!body.email || !body.amount)) {
      return res.status(400).json({ error: 'Укажите сумму и email' });
    }
    if (type === 'donation') {
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount < 1) {
        return res.status(400).json({ error: 'Сумма должна быть не менее 1 ₽' });
      }
      if (body.card_last4 && !/^\d{4}$/.test(String(body.card_last4))) {
        return res.status(400).json({ error: 'Некорректные данные карты' });
      }
    }

    const message = buildMessageFromBody(type, body);
    const payload = extractPayload(body);

    const record = createAppealRecord({
      type,
      name: body.name || body.org || null,
      email: body.email || null,
      phone: body.phone || null,
      message,
      payload,
      photos,
      documents,
    });

    const appeal = store.insert('appeals', record);

    let donationId = null;
    if (type === 'donation') {
      const donation = store.insert('donations', {
        date: new Date().toISOString().slice(0, 10),
        amount: Number(body.amount),
        currency: 'RUB',
        type: body.donation_type || 'разовое',
        comment: [
          body.program ? `Направление: ${body.program}` : '',
          body.payment_method ? `Оплата: ${body.payment_method}` : '',
          body.card_last4 ? `Карта •••• ${body.card_last4}` : '',
          body.transfer_ref ? `Реф: ${body.transfer_ref}` : '',
        ].filter(Boolean).join('; '),
        source: body.payment_method === 'bank' ? 'Банковский перевод'
          : body.payment_method === 'sbp' ? 'СБП'
            : 'Банковская карта',
        purpose: body.program || 'На усмотрение фонда',
        is_published: 0,
        appeal_id: appeal.id,
        payee_account: body.payee_account || null,
        donor_email: body.email || null,
      });
      donationId = donation.id;
    }

    if (type === 'volunteer') {
      store.insert('volunteers', {
        name: body.name,
        surname: body.surname || null,
        email: body.email || null,
        phone: body.phone || null,
        city: body.city || null,
        skills: body.skills || null,
        directions: body.directions || null,
        status: 'new',
        appeal_id: appeal.id,
      });
    }

    store.logAudit(null, 'appeal_submit', 'appeals', appeal.id, { type, email: body.email }, req.ip);

    res.status(201).json({
      ok: true,
      id: appeal.id,
      donation_id: donationId,
      message: 'Обращение успешно сохранено',
      created_at: appeal.created_at,
    });
  } catch (e) {
    console.error('Appeal submit error:', e);
    res.status(500).json({ error: 'Не удалось сохранить обращение. Попробуйте позже.' });
  }
});

module.exports = router;
