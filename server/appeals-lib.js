const APPEAL_TYPES = {
  animal: 'Сообщить о животном',
  volunteer: 'Стать волонтёром',
  partner: 'Стать партнёром',
  feedback: 'Обратная связь',
  donation: 'Пожертвование',
};

const APPEAL_STATUSES = {
  new: 'Новое',
  reviewing: 'На проверке',
  need_info: 'Требуется дополнительная информация',
  accepted: 'Принято в работу',
  in_progress: 'Помощь оказывается',
  completed: 'Завершено',
  rejected: 'Отклонено',
  archive: 'Архив',
};

const STATUS_LIST = Object.keys(APPEAL_STATUSES);

function parseJsonField(val, fallback = []) {
  if (!val) return fallback;
  if (Array.isArray(val)) return val;
  try { return JSON.parse(val); } catch { return fallback; }
}

function appendHistory(appeal, entry) {
  const history = parseJsonField(appeal.history);
  history.unshift({
    ...entry,
    at: new Date().toISOString(),
  });
  return JSON.stringify(history);
}

function createAppealRecord(data) {
  const now = new Date().toISOString();
  return {
    type: data.type,
    name: data.name || null,
    email: data.email || null,
    phone: data.phone || null,
    message: data.message || null,
    payload: typeof data.payload === 'string' ? data.payload : JSON.stringify(data.payload || {}),
    status: 'new',
    admin_comment: '',
    result: '',
    documents: JSON.stringify(data.documents || []),
    photos: JSON.stringify(data.photos || []),
    history: appendHistory({ history: '[]' }, {
      action: 'created',
      details: 'Обращение создано с сайта',
      user_email: null,
    }),
    assigned_to: null,
    created_at: now,
    updated_at: now,
  };
}

function buildMessageFromBody(type, body) {
  if (body.message) return body.message;
  if (type === 'animal') {
    const parts = [];
    if (body.address) parts.push(`Место: ${body.address}`);
    if (body.description) parts.push(`Описание: ${body.description}`);
    return parts.join('\n\n') || null;
  }
  if (type === 'donation') {
    const parts = [];
    if (body.amount) parts.push(`Сумма: ${body.amount} ₽`);
    if (body.program) parts.push(`Направление: ${body.program}`);
    if (body.donation_type) parts.push(`Тип: ${body.donation_type}`);
    if (body.payment_method) parts.push(`Способ оплаты: ${body.payment_method}`);
    if (body.card_brand || body.card_last4) {
      parts.push(`Карта: ${body.card_brand || 'карта'} •••• ${body.card_last4 || '????'}`);
    }
    if (body.card_expiry) parts.push(`Срок карты: ${body.card_expiry}`);
    if (body.payee_account) parts.push(`Счёт зачисления: ${body.payee_account}`);
    if (body.payee_name) parts.push(`Получатель: ${body.payee_name}`);
    if (body.transfer_ref) parts.push(`Референс перевода: ${body.transfer_ref}`);
    if (body.billing_day) parts.push(`День списания: ${body.billing_day}`);
    return parts.join('\n') || 'Заявка на пожертвование';
  }
  return null;
}

function extractPayload(body) {
  const skip = new Set(['type', 'name', 'email', 'phone', 'message', 'files']);
  const payload = {};
  Object.entries(body).forEach(([k, v]) => {
    if (!skip.has(k) && v !== undefined && v !== '') payload[k] = v;
  });
  return payload;
}

module.exports = {
  APPEAL_TYPES,
  APPEAL_STATUSES,
  STATUS_LIST,
  parseJsonField,
  appendHistory,
  createAppealRecord,
  buildMessageFromBody,
  extractPayload,
};
