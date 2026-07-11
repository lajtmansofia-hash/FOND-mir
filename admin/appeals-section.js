/* Раздел «Обращения» — подключается из admin.js */

const APPEAL_STATUS_LABELS = {
  new: 'Новое',
  reviewing: 'На проверке',
  need_info: 'Требуется дополнительная информация',
  accepted: 'Принято в работу',
  in_progress: 'Помощь оказывается',
  completed: 'Завершено',
  rejected: 'Отклонено',
  archive: 'Архив',
};

const APPEAL_TYPE_LABELS = {
  animal: 'Сообщить о животном',
  volunteer: 'Стать волонтёром',
  partner: 'Стать партнёром',
  feedback: 'Обратная связь',
  donation: 'Пожертвование',
};

function fmtDateTime(d) {
  return d ? new Date(d).toLocaleString('ru-RU') : '—';
}

function appealStatusBadge(status) {
  return `<span class="status status--${status === 'new' ? 'new' : status === 'completed' ? 'published' : 'draft'}">${esc(APPEAL_STATUS_LABELS[status] || status)}</span>`;
}

async function renderAppeals() {
  const el = $('#content');
  el.innerHTML = '<div class="loading">Загрузка обращений…</div>';
  try {
    const rows = await api('/admin/appeals');
    el.innerHTML = `
      <div class="page-header">
        <div><h1>Обращения</h1><p>CRM: все формы сайта · ${rows.length} записей</p></div>
        <input type="search" id="appeals-filter" placeholder="Поиск…" style="padding:8px 12px;border:1px solid var(--border);border-radius:8px;min-width:200px">
      </div>
      <div class="panel table-wrap" id="appeals-table-wrap">
        <table>
          <thead><tr>
            <th>#</th><th>Тип</th><th>Контакт</th><th>Статус</th><th>Отправлено</th><th></th>
          </tr></thead>
          <tbody id="appeals-tbody">
            ${rows.length ? rows.map((r) => appealRow(r)).join('') : '<tr><td colspan="6" class="empty">Обращений пока нет</td></tr>'}
          </tbody>
        </table>
      </div>`;

    let allRows = rows;
    $('#appeals-filter')?.addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase();
      const filtered = q
        ? allRows.filter((r) => [r.name, r.email, r.phone, r.message, r.type_label, String(r.id)].join(' ').toLowerCase().includes(q))
        : allRows;
      $('#appeals-tbody').innerHTML = filtered.length
        ? filtered.map((r) => appealRow(r)).join('')
        : '<tr><td colspan="6" class="empty">Ничего не найдено</td></tr>';
      bindAppealOpen();
    });
    bindAppealOpen();
  } catch (e) {
    el.innerHTML = `<div class="error">${esc(e.message)}</div>`;
  }
}

function appealRow(r) {
  return `<tr>
    <td>${r.id}</td>
    <td>${esc(r.type_label || APPEAL_TYPE_LABELS[r.type] || r.type)}</td>
    <td>${esc(r.name || '—')}<br><small>${esc(r.email || r.phone || '')}</small></td>
    <td>${appealStatusBadge(r.status)}</td>
    <td>${fmtDateTime(r.created_at)}</td>
    <td><button type="button" class="btn btn--sm open-appeal" data-id="${r.id}">Открыть</button></td>
  </tr>`;
}

function bindAppealOpen() {
  document.querySelectorAll('.open-appeal').forEach((btn) => {
    btn.onclick = () => openAppealCard(+btn.dataset.id);
  });
}

async function openAppealCard(id) {
  const row = await api(`/admin/appeals/${id}`);
  const payload = row.payload_obj || {};
  const payloadHtml = Object.keys(payload).length
    ? `<dl class="appeal-payload">${Object.entries(payload).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(String(v))}</dd>`).join('')}</dl>`
    : '<p class="text-muted">—</p>';

  const photos = (row.photos_list || []).map((p) =>
    `<a href="${esc(p.path)}" target="_blank" rel="noopener"><img src="${esc(p.path)}" alt="" style="max-width:120px;max-height:90px;object-fit:cover;border-radius:8px;border:1px solid var(--border)"></a>`
  ).join(' ') || '<span class="text-muted">Нет</span>';

  const docs = (row.documents_list || []).map((d) =>
    `<a href="${esc(d.path)}" target="_blank" rel="noopener" class="btn btn--sm">${esc(d.name || 'Файл')}</a>`
  ).join(' ') || '<span class="text-muted">Нет</span>';

  const history = (row.history_list || []).map((h) =>
    `<li><strong>${fmtDateTime(h.at)}</strong> — ${esc(h.details || h.action)} <small>${esc(h.user_email || '')}</small></li>`
  ).join('') || '<li class="text-muted">Нет записей</li>';

  const statusOpts = Object.entries(APPEAL_STATUS_LABELS).map(([k, v]) =>
    `<option value="${k}" ${row.status === k ? 'selected' : ''}>${v}</option>`
  ).join('');

  $('#modal-title').textContent = `Обращение #${row.id}`;
  $('#modal-body').innerHTML = `
    <div class="appeal-card">
      <div class="appeal-card__meta">
        <div><strong>Тип:</strong> ${esc(row.type_label)}</div>
        <div><strong>Отправлено:</strong> ${fmtDateTime(row.created_at)}</div>
        <div><strong>Обновлено:</strong> ${fmtDateTime(row.updated_at)}</div>
      </div>
      <div class="form-grid" style="margin-top:16px">
        <label>Имя<input value="${esc(row.name || '')}" readonly></label>
        <label>Email<input value="${esc(row.email || '')}" readonly></label>
        <label>Телефон<input value="${esc(row.phone || '')}" readonly></label>
        <label class="full">Сообщение<textarea readonly rows="4">${esc(row.message || '')}</textarea></label>
      </div>
      <h3 style="margin:16px 0 8px;font-size:14px">Дополнительные поля</h3>
      ${payloadHtml}
      <h3 style="margin:16px 0 8px;font-size:14px">Фото от заявителя</h3>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${photos}</div>
      <h3 style="margin:16px 0 8px;font-size:14px">Документы</h3>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">${docs}</div>
      <label>Загрузить файлы (фото/документы)<input type="file" id="appeal-upload" multiple accept="image/*,.pdf,.doc,.docx"></label>
      <div class="form-grid" style="margin-top:16px">
        <label>Статус<select id="appeal-status">${statusOpts}</select></label>
        <label class="full">Комментарий администратора<textarea id="appeal-comment" rows="3">${esc(row.admin_comment || '')}</textarea></label>
        <label class="full">Результат обработки<textarea id="appeal-result" rows="3">${esc(row.result || '')}</textarea></label>
      </div>
      <h3 style="margin:16px 0 8px;font-size:14px">История изменений</h3>
      <ul class="appeal-history">${history}</ul>
    </div>`;
  $('#modal-footer').innerHTML = `
    <button type="button" class="btn" id="modal-cancel">Закрыть</button>
    <button type="button" class="btn btn--primary" id="appeal-save">Сохранить</button>`;
  show($('#modal'));

  $('#modal-close').onclick = $('#modal-cancel').onclick = () => hide($('#modal'));
  $('.modal__backdrop').onclick = () => hide($('#modal'));

  $('#appeal-upload')?.addEventListener('change', async (e) => {
    const files = e.target.files;
    if (!files?.length) return;
    const fd = new FormData();
    [...files].forEach((f) => fd.append('files', f));
    fd.append('kind', files[0].type.startsWith('image/') ? 'photo' : 'document');
    try {
      const res = await fetch('/api/admin/appeals/' + id + '/attachments', {
        method: 'POST',
        headers: { Authorization: `Bearer ${state.token}`, 'X-CSRF-Token': getCsrf() },
        body: fd,
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Ошибка загрузки');
      hide($('#modal'));
      openAppealCard(id);
    } catch (err) { alert(err.message); }
    e.target.value = '';
  });

  $('#appeal-save').onclick = async () => {
    try {
      await api(`/admin/appeals/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          status: $('#appeal-status').value,
          admin_comment: $('#appeal-comment').value,
          result: $('#appeal-result').value,
        }),
      });
      hide($('#modal'));
      renderAppeals();
    } catch (err) { alert(err.message); }
  };
}
