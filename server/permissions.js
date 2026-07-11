const ROLES = {
  super_admin: 'Главный администратор',
  editor: 'Редактор',
  content_manager: 'Контент-менеджер',
  accountant: 'Бухгалтер',
  project_coordinator: 'Координатор проектов',
  volunteer_coordinator: 'Координатор волонтёров',
};

const PERMISSIONS = {
  dashboard: ['super_admin', 'editor', 'content_manager', 'accountant', 'project_coordinator', 'volunteer_coordinator'],
  donations: ['super_admin', 'accountant'],
  expenses: ['super_admin', 'accountant'],
  finances: ['super_admin', 'accountant'],
  projects: ['super_admin', 'editor', 'content_manager', 'project_coordinator'],
  animals: ['super_admin', 'content_manager', 'project_coordinator'],
  gallery: ['super_admin', 'editor', 'content_manager'],
  news: ['super_admin', 'editor', 'content_manager'],
  documents: ['super_admin', 'editor', 'content_manager', 'accountant'],
  appeals: ['super_admin', 'volunteer_coordinator', 'project_coordinator', 'content_manager'],
  volunteers: ['super_admin', 'volunteer_coordinator'],
  partners: ['super_admin', 'content_manager', 'editor'],
  reports: ['super_admin', 'accountant', 'editor'],
  seo: ['super_admin', 'editor', 'content_manager'],
  users: ['super_admin'],
  audit: ['super_admin'],
  backup: ['super_admin'],
};

function canAccess(role, section) {
  const allowed = PERMISSIONS[section];
  return allowed ? allowed.includes(role) : false;
}

function getMenuForRole(role) {
  const items = [
    { id: 'dashboard', label: 'Панель управления', icon: 'grid' },
    { id: 'donations', label: 'Пожертвования', icon: 'heart' },
    { id: 'expenses', label: 'Расходы', icon: 'wallet' },
    { id: 'finances', label: 'Финансы', icon: 'chart' },
    { id: 'projects', label: 'Проекты', icon: 'folder' },
    { id: 'animals', label: 'Животные', icon: 'paw' },
    { id: 'gallery', label: 'Галерея', icon: 'image' },
    { id: 'news', label: 'Новости', icon: 'news' },
    { id: 'documents', label: 'Документы', icon: 'file' },
    { id: 'appeals', label: 'Обращения', icon: 'inbox' },
    { id: 'volunteers', label: 'Волонтёры', icon: 'users' },
    { id: 'partners', label: 'Партнёры', icon: 'handshake' },
    { id: 'reports', label: 'Отчёты', icon: 'report' },
    { id: 'seo', label: 'SEO', icon: 'search' },
    { id: 'users', label: 'Пользователи', icon: 'shield' },
    { id: 'audit', label: 'Журнал', icon: 'log' },
    { id: 'backup', label: 'Резервные копии', icon: 'backup' },
  ];
  return items.filter((item) => canAccess(role, item.id));
}

module.exports = { ROLES, PERMISSIONS, canAccess, getMenuForRole };
