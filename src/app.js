import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const app = document.querySelector('#app');
let currentProfile = null;
let currentRequests = [];

const roleNames = { capataz: 'Capataz', administrador: 'Administrador', rrhh: 'Recursos Humanos' };
const statusNames = {
  pendiente_administrador: 'Pendiente de administrador',
  rechazada_administrador: 'Rechazada por administrador',
  pendiente_rrhh: 'Pendiente de RR. HH.',
  rechazada_rrhh: 'Rechazada por RR. HH.',
  aprobada: 'Aprobada'
};
const dateFmt = value => value ? new Date(value + 'T00:00:00').toLocaleDateString('es-HN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));

function renderLogin(message = '') {
  app.innerHTML = `
    <main class="login-layout">
      <section class="login-aside">
        <div class="brand-lockup"><div class="brand-mark">CB</div><span>AGROINDUSTRIAS<br><b>CAYO BLANCO</b></span></div>
        <div class="aside-copy"><span class="eyebrow">GESTIÓN INTERNA</span><h1>Solicitudes claras.<br><em>Procesos ordenados.</em></h1><p>Un espacio centralizado para registrar, revisar y aprobar solicitudes de permisos.</p></div>
        <div class="aside-foot">SISTEMA INDEPENDIENTE · SOLICITUDES CB</div>
      </section>
      <section class="login-panel">
        <form id="login-form" class="login-card">
          <div class="mobile-brand"><div class="brand-mark">CB</div><strong>Solicitudes CB</strong></div>
          <span class="eyebrow">BIENVENIDO</span><h2>Iniciar sesión</h2><p class="muted">Ingresa con las credenciales habilitadas por Recursos Humanos.</p>
          <label for="email">Correo electrónico</label><input id="email" name="email" type="email" autocomplete="username" placeholder="usuario@empresa.com" required />
          <label for="password">Contraseña</label><input id="password" name="password" type="password" autocomplete="current-password" placeholder="Tu contraseña" required />
          <div id="login-message" class="form-message ${message ? 'visible' : ''}" role="alert">${esc(message)}</div>
          <button class="primary-btn" type="submit">Entrar <span aria-hidden="true">→</span></button>
          <p class="login-note">El acceso es personal. Si no tienes usuario, solicita habilitación a RR. HH.</p>
        </form>
      </section>
    </main>`;
  document.querySelector('#login-form').addEventListener('submit', signIn);
}

async function signIn(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const button = event.currentTarget.querySelector('button');
  button.disabled = true; button.textContent = 'Validando…';
  const { error } = await supabase.auth.signInWithPassword({
    email: String(form.get('email')).trim(),
    password: String(form.get('password'))
  });
  if (error) { renderLogin('No fue posible iniciar sesión. Verifica tus datos o consulta con RR. HH.'); return; }
  await loadProfile();
}

async function loadProfile() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return renderLogin();
  const { data, error } = await supabase.from('permit_profiles')
    .select('user_id, full_name, role, is_active').eq('user_id', user.id).maybeSingle();
  if (error || !data || !data.is_active) {
    await supabase.auth.signOut();
    return renderLogin('Tu usuario no tiene un perfil activo en Solicitudes CB. Contacta a RR. HH.');
  }
  currentProfile = data;
  await loadRequests();
}

async function loadRequests() {
  const { data, error } = await supabase.from('permit_requests')
    .select('id, request_number, employee_name_snapshot, leave_type, reason, start_date, end_date, status, created_at')
    .order('created_at', { ascending: false }).limit(100);
  if (error) {
    renderShell('<div class="notice error">No se pudieron cargar las solicitudes. Revisa la conexión o los permisos de tu perfil.</div>');
    return;
  }
  currentRequests = data ?? [];
  renderShell();
}

function renderShell(extra = '') {
  const p = currentProfile;
  const counts = {
    all: currentRequests.length,
    pending: currentRequests.filter(r => ['pendiente_administrador','pendiente_rrhh'].includes(r.status)).length,
    approved: currentRequests.filter(r => r.status === 'aprobada').length
  };
  app.innerHTML = `
    <div class="workspace">
      <aside class="sidebar">
        <div class="brand-lockup"><div class="brand-mark">CB</div><span>AGROINDUSTRIAS<br><b>CAYO BLANCO</b></span></div>
        <div class="side-caption">MENÚ PRINCIPAL</div>
        <button class="nav-item active" type="button"><span>▦</span> Solicitudes</button>
        <div class="sidebar-bottom"><div class="secure-pill"><span></span> Sesión protegida</div><button id="logout" class="logout-btn" type="button">↗ Cerrar sesión</button></div>
      </aside>
      <main class="main-content">
        <header class="topbar"><div><span class="eyebrow">PANEL DE CONTROL</span><h1>Solicitudes</h1></div><div class="user-chip"><div class="avatar">${esc((p.full_name || 'U').slice(0,1).toUpperCase())}</div><div><b>${esc(p.full_name)}</b><small>${roleNames[p.role] || 'Usuario'}</small></div></div></header>
        <section class="welcome-row"><div><h2>Hola, ${esc((p.full_name || '').split(' ')[0])}</h2><p class="muted">Este es el resumen de actividad de solicitudes.</p></div><span class="date-chip">${new Date().toLocaleDateString('es-HN',{weekday:'long',day:'numeric',month:'long'})}</span></section>
        ${extra}
        <section class="stats-grid">
          <article class="stat-card"><span class="stat-label">Solicitudes visibles</span><strong>${counts.all}</strong><small>Según tu perfil de acceso</small></article>
          <article class="stat-card"><span class="stat-label">En revisión</span><strong>${counts.pending}</strong><small>Pendientes de decisión</small></article>
          <article class="stat-card"><span class="stat-label">Aprobadas</span><strong>${counts.approved}</strong><small>Proceso completado</small></article>
        </section>
        <section class="table-card"><div class="table-heading"><div><h3>Solicitudes recientes</h3><p class="muted">Últimos registros disponibles para tu perfil.</p></div><button id="refresh" class="secondary-btn" type="button">↻ Actualizar</button></div>
          <div class="table-wrap"><table><thead><tr><th>N.º</th><th>Colaborador</th><th>Tipo</th><th>Periodo</th><th>Estado</th></tr></thead><tbody>${currentRequests.length ? currentRequests.map(r => `<tr><td class="request-no">#${esc(r.request_number)}</td><td><b>${esc(r.employee_name_snapshot)}</b></td><td>${esc(r.leave_type)}</td><td>${dateFmt(r.start_date)}${r.end_date && r.end_date !== r.start_date ? ' – ' + dateFmt(r.end_date) : ''}</td><td><span class="status status-${r.status.startsWith('aprobada') ? 'approved' : r.status.startsWith('rechazada') ? 'rejected' : 'pending'}">${statusNames[r.status] || esc(r.status)}</span></td></tr>`).join('') : '<tr><td colspan="5" class="empty-state">Todavía no hay solicitudes visibles.</td></tr>'}</tbody></table></div>
        </section>
        <footer class="footer">SOLICITUDES CB <span>·</span> Agroindustrias Cayo Blanco</footer>
      </main>
    </div>`;
  document.querySelector('#logout').addEventListener('click', async () => { await supabase.auth.signOut(); currentProfile = null; currentRequests = []; renderLogin(); });
  document.querySelector('#refresh').addEventListener('click', loadRequests);
}

supabase.auth.onAuthStateChange((_event, session) => {
  if (!session && currentProfile) { currentProfile = null; renderLogin(); }
});
const { data: { session } } = await supabase.auth.getSession();
if (session) await loadProfile(); else renderLogin();
