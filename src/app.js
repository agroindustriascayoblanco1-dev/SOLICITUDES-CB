import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';
import * as XLSX from 'https://esm.sh/xlsx@0.18.5';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { storageKey: 'solicitudes-cb-session', autoRefreshToken: true, persistSession: true, detectSessionInUrl: false }
});
const app = document.querySelector('#app');
let currentProfile = null;
let currentAdminView = 'requests';
let currentRequests = [];
let employees = [];
let administrators = [];
let requestsRealtimeChannel = null;


const themePalettes=[{id:'tropical',name:'Tropical Fresh',c:['#A8D96C','#398B83','#F2F7F1']},{id:'apple',name:'Verde manzana',c:['#B0D34F','#315D65','#E9F0F1']},{id:'sage',name:'Salvia serena',c:['#A8BFA0','#587568','#F1F4EF']},{id:'ocean',name:'Azul océano',c:['#78B7C5','#397889','#F0F5F6']},{id:'lavender',name:'Lavanda suave',c:['#B7A7D8','#76658F','#F4F1F7']},{id:'sand',name:'Arena natural',c:['#C9AD7B','#89775D','#F6F3ED']}];
function applyTheme(id){const p=themePalettes.find(x=>x.id===id)||themePalettes[0],r=document.documentElement;r.style.setProperty('--lime',p.c[0]);r.style.setProperty('--soft',p.c[2]);r.style.setProperty('--page',p.c[2]);r.style.setProperty('--green2',p.c[1]);r.style.setProperty('--green',p.c[1]);r.style.setProperty('--ink',p.c[1]);r.style.setProperty('--line',p.c[2]);document.body.dataset.theme=p.id;try{localStorage.setItem('solicitudes-cb-theme-v2',p.id)}catch{}document.querySelectorAll('.theme-option').forEach(b=>{const a=b.dataset.theme===p.id;b.classList.toggle('selected',a);b.setAttribute('aria-pressed',String(a))})}
function mountThemePicker(){const h=document.querySelector('.theme-picker');if(!h)return;let id='tropical';try{id=localStorage.getItem('solicitudes-cb-theme-v2')||'tropical'}catch{}h.innerHTML='<button class="theme-trigger" type="button" aria-expanded="false">◐ <span>Colores</span></button><div class="theme-menu" hidden><b>Paleta de colores</b><p>Elige un ambiente sereno.</p>'+themePalettes.map(p=>'<button class="theme-option" data-theme="'+p.id+'" type="button"><span class="theme-swatches">'+p.c.map(c=>'<i style="background:'+c+'"></i>').join('')+'</span><span>'+p.name+'</span><span class="theme-check">✓</span></button>').join('')+'</div>';const t=h.querySelector('.theme-trigger'),m=h.querySelector('.theme-menu');t.addEventListener('click',()=>{m.hidden=!m.hidden;t.setAttribute('aria-expanded',String(!m.hidden))});h.querySelectorAll('.theme-option').forEach(b=>b.addEventListener('click',()=>{applyTheme(b.dataset.theme);m.hidden=true;t.setAttribute('aria-expanded','false')}));applyTheme(id)}
const roleNames = { capataz: 'Capataz', administrador: 'Administrador', rrhh: 'Recursos Humanos' };
const statusNames = {
  pendiente_administrador: 'Pendiente de administrador',
  rechazada_administrador: 'Rechazada por administrador',
  pendiente_rrhh: 'Pendiente de RR. HH.',
  rechazada_rrhh: 'Rechazada por RR. HH.',
  aprobada: 'Aprobada'
};
const dateFmt = value => value ? new Date(value + 'T00:00:00').toLocaleDateString('es-HN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const eventNames = { solicitud_creada: 'Solicitud registrada', registro_inicial_bitacora: 'Registro incorporado al historial', estado_actualizado: 'Cambio de estado', observacion_actualizada: 'Observación actualizada' };
async function fetchRequestAudit(requestId) {
  const { data, error } = await supabase.from('permit_request_audit').select('event_type, old_status, new_status, actor_name, notes, created_at').eq('request_id', requestId).order('created_at', { ascending: true });
  if (error) { console.warn('No se pudo cargar la bitácora:', error.message); return []; }
  return data || [];
}
function renderRequestTimeline(events) {
  if (!events.length) return '<div class="notice">Aún no hay movimientos registrados.</div>';
  return `<section class="audit-timeline"><div class="audit-heading"><div><span class="eyebrow">HISTORIAL DE ACTIVIDAD</span><h3>Seguimiento de la solicitud</h3></div><span class="audit-count">${events.length} movimiento(s)</span></div><ol>${events.map(e => `<li><span class="audit-dot"></span><div class="audit-event"><b>${esc(eventNames[e.event_type] || e.event_type)}</b><small>${esc(e.actor_name || 'Usuario del sistema')} · ${new Date(e.created_at).toLocaleString('es-HN', { dateStyle: 'medium', timeStyle: 'short' })}</small>${e.new_status ? `<span class="audit-status">${esc(statusNames[e.new_status] || e.new_status)}</span>` : ''}${e.notes ? `<p>${esc(e.notes)}</p>` : ''}</div></li>`).join('')}</ol></section>`;
}
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));

function renderLogin(message = '') {
  app.innerHTML = `
    <main class="login-layout">
      <section class="login-aside">
        <div class="brand-lockup"><span>AGROINDUSTRIAS<br><b>CAYO BLANCO</b></span></div>
        <div class="aside-copy"><span class="eyebrow">GESTIÓN INTERNA</span><h1>Solicitudes claras.<br><em>Procesos ordenados.</em></h1><p>Un espacio centralizado para registrar, revisar y aprobar solicitudes de permisos.</p></div>
        <div class="aside-foot">SISTEMA INDEPENDIENTE · SOLICITUDES CB</div>
      </section>
      <section class="login-panel">
        <form id="login-form" class="login-card">
          <div class="mobile-brand"><strong>Solicitudes CB</strong></div>
          <span class="eyebrow">BIENVENIDO</span><h2>Iniciar sesión</h2><p class="muted">Ingresa con las credenciales habilitadas por Recursos Humanos.</p>
          <label for="employee-code">Código de empleado</label><input id="employee-code" name="employee_code" type="text" inputmode="text" autocomplete="username" autocapitalize="characters" maxlength="16" placeholder="Tu código de empleado" required />
          <label for="pin">PIN de acceso</label><input id="pin" name="pin" type="password" inputmode="numeric" pattern="[0-9]{8}" maxlength="8" autocomplete="current-password" placeholder="PIN de 8 dígitos" required />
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
  const employeeCode = String(form.get('employee_code') || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const pin = String(form.get('pin') || '');
  if (!/^[A-Z0-9]{6,16}$/.test(employeeCode) || !/^\d{8}$/.test(pin)) {
    renderLogin('Ingresa un código válido y un PIN de 8 dígitos.');
    return;
  }
  const { error } = await supabase.auth.signInWithPassword({
    email: employeeCode.toLowerCase() + '@solicitudes.cayoblanco.hn',
    password: pin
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
  subscribeToAssignedRequests();
}

async function loadRequests() {
  // Los capataces no consultan solicitudes ni historial: solo pueden crear nuevas.
  if (currentProfile?.role === 'capataz') {
    currentRequests = [];
    renderShell();
    return;
  }
  const { data, error } = await supabase.from('permit_requests')
    .select('id, request_number, employee_code, employee_name_snapshot, employee_department, leave_type, reason, start_date, end_date, start_time, end_time, is_full_day, employee_phone, status, created_at, administrator_id, created_by, foreman_name, employee_signature, foreman_signature, administrator_notes, administrator_signature, administrator_decision_by, administrator_decision_at, hr_notes, hr_decision_by, hr_decision_at, permission_days, permission_hours, departure_time, contact_method, contact_other, medical_attachment')
    .order('request_number', { ascending: false }).limit(100);
  if (error) {
    renderShell('<div class="notice error">No se pudieron cargar las solicitudes. Revisa la conexión o los permisos de tu perfil.</div>');
    return;
  }
  currentRequests = data ?? [];
  renderShell();
}

function subscribeToAssignedRequests() {
  if (currentProfile?.role !== 'administrador' || requestsRealtimeChannel) return;
  requestsRealtimeChannel = supabase.channel('assigned-permit-requests-' + currentProfile.user_id)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'permit_requests', filter: 'administrator_id=eq.' + currentProfile.user_id }, async () => { await loadRequests(); })
    .subscribe();
}

function renderShell(extra = '') {
  const p = currentProfile;
  const visibleRequests = p.role === 'capataz' ? [] : currentRequests;
  const counts = {
    all: visibleRequests.length,
    pending: visibleRequests.filter(r => ['pendiente_administrador','pendiente_rrhh'].includes(r.status)).length,
    adminPending: visibleRequests.filter(r => r.status === 'pendiente_administrador').length,
    approved: visibleRequests.filter(r => r.status === 'aprobada').length
  };
  const isHrHome = p.role === 'rrhh' && !extra;
  if (p.role === 'administrador' && currentAdminView === 'signature') {
    app.innerHTML = `<div class="workspace role-administrador"><aside class="sidebar">
      <button id="mobile-menu-close" class="mobile-menu-close" type="button" aria-label="Cerrar menú">×</button>
      <div class="brand-lockup"><span>AGROINDUSTRIAS<br><b>CAYO BLANCO</b></span></div>
      <div class="side-caption">MENÚ PRINCIPAL</div>
      <button id="admin-nav-requests" class="nav-item" type="button"><span class="nav-icon"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 3.75h7l4 4V20a.75.75 0 0 1-.75.75h-10.5A.75.75 0 0 1 6 20V4.5a.75.75 0 0 1 .75-.75Z"/><path d="M14 4v4h4M9 13h6M9 16.5h6"/></svg></span> Solicitudes</button>
      <button class="nav-item active" type="button"><span class="nav-icon"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m4 16.5-.8 4.3 4.3-.8L19 8.5a2.12 2.12 0 0 0-3-3L4 17Z"/><path d="m14.5 7.5 3 3M4 20.8h16"/></svg></span> Firmas</button>
      ${p.role === 'capataz' ? '' : '<div class="sidebar-bottom"><div class="theme-picker"></div><div class="secure-pill"><span></span> Sesión protegida</div><button id="logout" class="logout-btn" type="button">↗ Cerrar sesión</button></div>'}
    </aside><button id="mobile-menu-backdrop" class="mobile-menu-backdrop" type="button" aria-label="Cerrar menú"></button><main class="main-content">
      <header class="topbar"><div><span class="eyebrow">PANEL DE CONTROL</span><h1>Configuración de firma</h1></div><button id="mobile-menu-toggle" class="mobile-menu-toggle" type="button" aria-label="Abrir menú" aria-expanded="false">☰ <span>Menú</span></button><div class="user-chip"><div class="avatar">${esc((p.full_name || 'U').slice(0,1).toUpperCase())}</div><div><b>${esc(p.full_name)}</b><small>Administrador</small></div></div></header>
      <section class="welcome-row"><div><h2>Firma administrativa</h2><p class="muted">Configura la firma que aparecerá en los documentos autorizados.</p></div></section>
      ${extra}<footer class="footer">SOLICITUDES CB <span>·</span> Agroindustrias Cayo Blanco</footer>
    </main></div>`;
    mountThemePicker();
    document.querySelector('#admin-nav-requests').addEventListener('click', () => { currentAdminView = 'requests'; renderShell(); });
    document.querySelector('#logout').addEventListener('click', async () => { if (requestsRealtimeChannel) { await supabase.removeChannel(requestsRealtimeChannel); requestsRealtimeChannel = null; } await supabase.auth.signOut(); currentProfile = null; currentRequests = []; currentAdminView = 'requests'; renderLogin(); });
    const signatureMenuToggle = document.querySelector('#mobile-menu-toggle');
    const signatureMenuClose = document.querySelector('#mobile-menu-close');
    const signatureMenuBackdrop = document.querySelector('#mobile-menu-backdrop');
    const closeSignatureMenu = () => { document.querySelector('.workspace')?.classList.remove('mobile-menu-open'); signatureMenuToggle?.setAttribute('aria-expanded', 'false'); };
    signatureMenuToggle?.addEventListener('click', () => { const opened = document.querySelector('.workspace')?.classList.toggle('mobile-menu-open') || false; signatureMenuToggle.setAttribute('aria-expanded', String(opened)); });
    signatureMenuClose?.addEventListener('click', closeSignatureMenu);
    signatureMenuBackdrop?.addEventListener('click', closeSignatureMenu);
    return;
  }
  const capatazProfileChip = p.role === 'capataz' ? '' : `<div class="user-chip"><div class="avatar">${esc((p.full_name || 'U').slice(0,1).toUpperCase())}</div><div><b>${esc(p.full_name)}</b><small>${roleNames[p.role] || 'Usuario'}</small></div></div>`;
  const requestRows = currentRequests.length ? currentRequests.map(r => `<tr><td class="request-no">#${esc(r.request_number)}</td><td><b>${esc(r.employee_name_snapshot)}</b></td><td>${esc(r.leave_type)}</td><td>${dateFmt(r.start_date)}${r.end_date && r.end_date !== r.start_date ? ' – ' + dateFmt(r.end_date) : ''}</td><td><span class="status status-${r.status.startsWith('aprobada') ? 'approved' : r.status.startsWith('rechazada') ? 'rejected' : 'pending'}">${statusNames[r.status] || esc(r.status)}</span></td><td>${r.employee_phone && ['aprobada','rechazada_rrhh','rechazada_administrador'].includes(r.status) ? `<a class="whatsapp-link" target="_blank" rel="noopener" href="https://wa.me/${esc(r.employee_phone.replace(/\\D/g,''))}?text=${encodeURIComponent(r.status==='aprobada' ? (r.leave_type==='Cita médica' ? 'Estimado/a '+r.employee_name_snapshot+', su solicitud de permiso por cita médica ha sido APROBADA. Recuerde firmar su permiso al regresar de su cita y presentar la documentación de respaldo correspondiente. Atentamente, Recursos Humanos · Agroindustrias Cayo Blanco.' : 'Estimado/a '+r.employee_name_snapshot+', su solicitud de permiso por '+r.leave_type+' ha sido APROBADA. Por favor, revise el documento y fírmelo lo antes posible. Atentamente, Recursos Humanos · Agroindustrias Cayo Blanco.') : 'Estimado/a '+r.employee_name_snapshot+', su solicitud de permiso ha sido RECHAZADA. Para cualquier consulta o aclaración, puede comunicarse con Recursos Humanos. Atentamente, Recursos Humanos · Agroindustrias Cayo Blanco.') }">Enviar aviso</a>` : '<span class="muted">Pendiente de decisión</span>'}</td></tr>`).join('') : '<tr><td colspan="6" class="empty-state">Todavía no hay solicitudes registradas.</td></tr>';
  app.innerHTML = `
    <div class="workspace role-${p.role}">
      <aside class="sidebar">
        <button id="mobile-menu-close" class="mobile-menu-close" type="button" aria-label="Cerrar menú">×</button>
        <div class="brand-lockup"><span>AGROINDUSTRIAS<br><b>CAYO BLANCO</b></span></div>
        <div class="side-caption">MENÚ PRINCIPAL</div>
        <button id="admin-nav-requests" class="nav-item active" type="button"><span class="nav-icon"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 3.75h7l4 4V20a.75.75 0 0 1-.75.75h-10.5A.75.75 0 0 1 6 20V4.5a.75.75 0 0 1 .75-.75Z"/><path d="M14 4v4h4M9 13h6M9 16.5h6"/></svg></span> ${p.role === 'rrhh' ? 'Panel de RR. HH.' : 'Solicitudes'}</button>
        ${p.role === 'administrador' ? `<button id="admin-signature-settings" class="nav-item" type="button"><span class="nav-icon"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m4 16.5-.8 4.3 4.3-.8L19 8.5a2.12 2.12 0 0 0-3-3L4 17Z"/><path d="m14.5 7.5 3 3M4 20.8h16"/></svg></span> Firmas</button>` : ''}
        ${p.role === 'rrhh' ? `<div class="side-caption hr-side-caption">ÁREAS DE TRABAJO</div>
        <button id="hr-sidebar-admin" class="nav-item hr-nav-item" type="button"><span class="nav-icon"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20"/><circle cx="10" cy="7.5" r="3.5"/><path d="M17 11a3 3 0 0 0 0-6M20 20v-1.5a3.5 3.5 0 0 0-2.5-3.35"/></svg></span> Administración</button>
        <button id="hr-sidebar-requests" class="nav-item hr-nav-item" type="button"><span class="nav-icon"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 3.75h7l4 4V20a.75.75 0 0 1-.75.75h-10.5A.75.75 0 0 1 6 20V4.5a.75.75 0 0 1 .75-.75Z"/><path d="M14 4v4h4M9 13h6M9 16.5h6"/></svg></span> Solicitudes</button>` : ''}
        ${p.role === 'capataz' ? '' : '<div class="sidebar-bottom"><div class="theme-picker"></div><div class="secure-pill"><span></span> Sesión protegida</div><button id="logout" class="logout-btn" type="button">↗ Cerrar sesión</button></div>'}
      </aside>
      <button id="mobile-menu-backdrop" class="mobile-menu-backdrop" type="button" aria-label="Cerrar menú"></button>
      <main class="main-content">
        <header class="topbar"><div><span class="eyebrow">PANEL DE CONTROL</span><h1>${p.role === 'rrhh' ? 'Recursos Humanos' : 'Solicitudes'}</h1></div>${p.role === 'capataz' ? '<button id="capataz-logout-top" class="capataz-logout-top" type="button">↗ Cerrar sesión</button>' : '<button id="mobile-menu-toggle" class="mobile-menu-toggle" type="button" aria-label="Abrir menú" aria-expanded="false">☰ <span>Menú</span></button>'}${capatazProfileChip}</header>
        <section class="welcome-row"><div><h2>Hola, ${esc((p.full_name || '').split(' ')[0])}</h2><p class="muted">${p.role === 'rrhh' ? 'Selecciona el área que deseas administrar.' : p.role === 'capataz' ? 'Desde aquí puedes registrar una solicitud de permiso.' : 'Este es el resumen de actividad de solicitudes.'}</p></div><span class="date-chip">${new Date().toLocaleDateString('es-HN',{weekday:'long',day:'numeric',month:'long'})}</span></section>
        ${p.role === 'capataz' && !extra ? `<section class="hr-home-note"><span class="eyebrow">REGISTRO DE PERMISOS</span><h2>Crear solicitud</h2><p>Completa los datos del colaborador y registra las firmas correspondientes. Al enviarla, pasará al administrador seleccionado para su revisión.</p><div class="heading-actions"><button id="new-request" class="primary-btn" type="button">＋ Nueva solicitud</button></div></section>` : isHrHome ? `<section class="hr-home-note"><span class="eyebrow">CENTRO DE TRABAJO</span><h2>Selecciona una sección del menú</h2><p>Utiliza las opciones de la izquierda para administrar los colaboradores y accesos, o para gestionar las solicitudes de permisos.</p><div class="hr-home-summary"><div><strong>${counts.all}</strong><small>Solicitudes registradas</small></div><div><strong>${counts.pending}</strong><small>En revisión</small></div><div><strong>${counts.approved}</strong><small>Aprobadas</small></div></div></section>` : (p.role === 'rrhh' ? extra : `
          ${extra}
          ${p.role === 'administrador' && counts.adminPending ? `<section class="notice admin-pending-alert"><b>🔔 Tienes ${counts.adminPending} solicitud(es) pendiente(s) de aprobación.</b><span>Revisa tu bandeja para que Recursos Humanos pueda continuar el proceso cuando corresponda.</span></section>` : ''}
          <section class="stats-grid">
            <article class="stat-card"><span class="stat-label">Solicitudes visibles</span><strong>${counts.all}</strong><small>Según tu perfil de acceso</small></article>
            <article class="stat-card"><span class="stat-label">En revisión</span><strong>${counts.pending}</strong><small>Pendientes de decisión</small></article>
            <article class="stat-card"><span class="stat-label">Aprobadas</span><strong>${counts.approved}</strong><small>Proceso completado</small></article>
          </section>
          <section class="table-card"><div class="table-heading"><div><h3>Solicitudes recientes</h3><p class="muted">Últimos registros disponibles para tu perfil.</p></div><div class="heading-actions">${p.role === 'capataz' ? '<button id="new-request" class="primary-btn compact" type="button">＋ Nueva solicitud</button>' : ''}<button id="refresh" class="secondary-btn" type="button">↻ Actualizar</button></div></div>
            <div class="table-wrap"><table><thead><tr><th>N.º</th><th>Colaborador</th><th>Tipo</th><th>Periodo</th>${p.role !== 'capataz' ? '<th>Estado</th>' : ''}${['administrador','capataz'].includes(p.role) ? '<th>Acción</th>' : ''}</tr></thead><tbody>${visibleRequests.length ? visibleRequests.map(r => `<tr><td class="request-no">#${esc(r.request_number)}</td><td><b>${esc(r.employee_name_snapshot)}</b></td><td>${esc(r.leave_type)}</td><td>${dateFmt(r.start_date)}${r.end_date && r.end_date !== r.start_date ? ' – ' + dateFmt(r.end_date) : ''}</td>${p.role !== 'capataz' ? `<td><span class="status status-${r.status.startsWith('aprobada') ? 'approved' : r.status.startsWith('rechazada') ? 'rejected' : 'pending'}">${statusNames[r.status] || esc(r.status)}</span></td>` : ''}${p.role === 'administrador' ? `<td><button class="secondary-btn view-request" data-id="${r.id}" type="button">Ver solicitud</button></td>` : p.role === 'capataz' ? `<td><button class="secondary-btn track-request" data-id="${r.id}" type="button">Ver solicitud</button></td>` : ''}</tr>`).join('') : `<tr><td colspan="${p.role === 'capataz' ? 5 : p.role === 'administrador' ? 6 : 5}" class="empty-state">Todavía no hay solicitudes visibles para tu usuario.</td></tr>`}</tbody></table></div>
          </section>`)}
        <footer class="footer">SOLICITUDES CB <span>·</span> Agroindustrias Cayo Blanco</footer>
      </main>
    </div>`;
  mountThemePicker();
  document.querySelector('#logout')?.addEventListener('click', async (event) => { const button = event.currentTarget; button.disabled = true; button.textContent = 'Cerrando sesión…'; try { if (requestsRealtimeChannel) { await supabase.removeChannel(requestsRealtimeChannel); requestsRealtimeChannel = null; } await supabase.auth.signOut(); } catch (error) { console.error('Error al cerrar sesión:', error); } finally { currentProfile = null; currentRequests = []; currentAdminView = 'requests'; renderLogin(); } });
  document.querySelector('#capataz-logout-top')?.addEventListener('click', async (event) => {
    event.preventDefault();
    const button = event.currentTarget;
    button.disabled = true;
    button.textContent = 'Cerrando sesión…';
    try {
      if (requestsRealtimeChannel) {
        await supabase.removeChannel(requestsRealtimeChannel);
        requestsRealtimeChannel = null;
      }
      const { error } = await supabase.auth.signOut();
      if (error) console.error('Supabase signOut:', error);
    } catch (error) {
      console.error('Error al cerrar sesión:', error);
    }
    currentProfile = null;
    currentRequests = [];
    currentAdminView = 'requests';
    renderLogin();
  });
  document.querySelector('#refresh')?.addEventListener('click', loadRequests);
  document.querySelector('#hr-sidebar-admin')?.addEventListener('click', openHrAdministration);
  document.querySelector('#admin-signature-settings')?.addEventListener('click', openAdminSignatureSettings);
  document.querySelector('#admin-nav-requests')?.addEventListener('click', () => { currentAdminView = 'requests'; renderShell(); });
  document.querySelector('#hr-sidebar-requests')?.addEventListener('click', openHrRequests);
  const mobileMenuToggle = document.querySelector('#mobile-menu-toggle');
  const mobileMenuClose = document.querySelector('#mobile-menu-close');
  const closeMobileMenu = () => {
    const workspace = document.querySelector('.workspace');
    workspace?.classList.remove('mobile-menu-open');
    mobileMenuToggle?.setAttribute('aria-expanded', 'false');
  };
  mobileMenuToggle?.addEventListener('click', () => {
    const workspace = document.querySelector('.workspace');
    const isOpen = workspace?.classList.toggle('mobile-menu-open') || false;
    mobileMenuToggle.setAttribute('aria-expanded', String(isOpen));
  });
  mobileMenuClose?.addEventListener('click', closeMobileMenu);
  document.querySelector('#mobile-menu-backdrop')?.addEventListener('click', closeMobileMenu);
  document.querySelectorAll('.view-request').forEach(button => button.addEventListener('click', () => openRequestDetail(button.dataset.id)));

  document.querySelector('#new-request')?.addEventListener('click', openRequestForm);
}

async function openAdminSignatureSettings() {
  currentAdminView = 'signature';
  if (currentProfile?.role !== 'administrador') return;
  const { data, error } = await supabase.from('permit_admin_signatures').select('signature, updated_at').eq('user_id', currentProfile.user_id).maybeSingle();
  if (error) { renderShell('<div class="notice error">No se pudo cargar la firma configurada.</div>'); return; }
  const saved = data?.signature || '';
  renderShell(`<section class="form-card">
    <div class="form-card-heading"><div><span class="eyebrow">AUTORIZACIÓN ADMINISTRATIVA</span><h2>Configurar firma</h2><p class="muted">Guarda tu firma una sola vez. Se utilizará como comprobante al firmar y aprobar solicitudes.</p></div><button id="signature-settings-back" class="secondary-btn" type="button">← Volver</button></div>
    <div class="notice ${saved ? 'success' : 'warning'}">${saved ? 'Ya tienes una firma configurada. Puedes reemplazarla o eliminarla.' : 'Todavía no tienes una firma configurada. Dibuja y guarda tu firma para poder autorizar solicitudes.'}</div>
    ${saved ? `<div class="signature-box"><b>Firma guardada actualmente</b><img src="${esc(saved)}" alt="Firma administrativa guardada" style="display:block;width:100%;max-width:520px;height:120px;object-fit:contain;background:#fff;border:1px solid #e3e9e4;margin-top:10px"></div>` : ''}
    <div class="signature-box" style="margin-top:16px"><div class="signature-head"><b>${saved ? 'Dibujar nueva firma' : 'Dibujar firma'}</b><button id="clear-admin-signature" type="button" class="clear-sign">Limpiar</button></div><canvas id="admin-signature-pad" width="900" height="220" aria-label="Firma del administrador"></canvas><small>Firma dentro del recuadro usando el mouse, lápiz o pantalla táctil.</small></div>
    <div class="form-actions" style="margin-top:18px"><button id="delete-admin-signature" class="secondary-btn" type="button" ${saved ? '' : 'disabled'}>Eliminar firma guardada</button><button id="save-admin-signature" class="primary-btn" type="button">Guardar firma</button></div>
    <div id="admin-signature-message" class="form-message" role="status"></div>
  </section>`);
  document.querySelector('#signature-settings-back').addEventListener('click', () => { currentAdminView = 'requests'; renderShell(); });
  const pad = createSignaturePad(document.querySelector('#admin-signature-pad'));
  document.querySelector('#clear-admin-signature').addEventListener('click', () => pad.clear());
  document.querySelector('#save-admin-signature').addEventListener('click', async () => {
    const message = document.querySelector('#admin-signature-message');
    if (!pad.hasSignature()) { message.textContent = 'Dibuja tu firma antes de guardarla.'; message.classList.add('visible'); return; }
    const button = document.querySelector('#save-admin-signature'); button.disabled = true; button.textContent = 'Guardando…';
    const payload = { user_id: currentProfile.user_id, signature: pad.data(), updated_at: new Date().toISOString() };
    const { error: saveError } = await supabase.from('permit_admin_signatures').upsert(payload, { onConflict: 'user_id' });
    if (saveError) { message.textContent = 'No se pudo guardar la firma: ' + saveError.message; message.classList.add('visible'); button.disabled = false; button.textContent = 'Guardar firma'; return; }
    await openAdminSignatureSettings();
  });
  document.querySelector('#delete-admin-signature').addEventListener('click', async () => {
    if (!saved || !confirm('¿Eliminar tu firma configurada? Las solicitudes que ya firmaste conservarán su comprobante.')) return;
    const button = document.querySelector('#delete-admin-signature'); button.disabled = true;
    const { error: deleteError } = await supabase.from('permit_admin_signatures').delete().eq('user_id', currentProfile.user_id);
    if (deleteError) { alert('No se pudo eliminar la firma: ' + deleteError.message); button.disabled = false; return; }
    await openAdminSignatureSettings();
  });
}

function openHrAdministration() {
  if (currentProfile?.role !== 'rrhh') return;
  renderShell(`
    <section class="hr-section-intro"><div><span class="eyebrow">CENTRO DE CONTROL · ÁREA 01</span><h2>Administración</h2><p class="muted">Aquí se gestiona la información de los colaboradores y sus accesos al sistema. Las solicitudes y sus aprobaciones se encuentran en un área independiente.</p></div><button id="hr-admin-back" class="secondary-btn" type="button">← Panel principal</button></section>
    <section class="hr-admin-tools">
      <button id="employee-directory" class="hr-tool-card" type="button"><span class="hr-tool-icon">▦</span><b>Directorio de colaboradores</b><small>Actualizar y mantener los datos del personal.</small><span class="hr-tool-action">Abrir directorio →</span></button>
      <button id="manage-users" class="hr-tool-card" type="button"><span class="hr-tool-icon">＋</span><b>Administrar empleados y usuarios</b><small>Crear accesos y realizar cargas masivas de usuarios.</small><span class="hr-tool-action">Administrar usuarios →</span></button>
      <button id="admin-users" class="hr-tool-card" type="button"><span class="hr-tool-icon">⌑</span><b>Administrar PIN</b><small>Restablecer credenciales de acceso de los colaboradores.</small><span class="hr-tool-action">Gestionar PIN →</span></button>
      <button id="hr-trash" class="hr-tool-card" type="button"><span class="hr-tool-icon">▤</span><b>Papelera</b><small>Recuperar solicitudes y usuarios, o eliminarlos definitivamente.</small><span class="hr-tool-action">Abrir papelera →</span></button>
    </section>`);
  document.querySelector('#hr-admin-back').addEventListener('click', () => renderShell());
  document.querySelector('#employee-directory').addEventListener('click', openEmployeeDirectory);
  document.querySelector('#manage-users').addEventListener('click', openUserForm);
  document.querySelector('#admin-users').addEventListener('click', openUserAdmin);
  document.querySelector('#hr-trash').addEventListener('click', openHrTrash);
}


async function moveToTrash(entityType, entityId, promptText) {
  if (currentProfile?.role !== 'rrhh' || !confirm(promptText)) return false;
  const { data, error } = await supabase.functions.invoke('permit-trash', { body: { action: 'trash', entityType, entityId } });
  if (error || !data?.ok) { alert(data?.error || 'No se pudo enviar el elemento a la papelera.'); return false; }
  await loadRequests();
  return true;
}

async function openHrTrash() {
  if (currentProfile?.role !== 'rrhh') return;
  const { data, error } = await supabase.from('permit_trash')
    .select('id, entity_type, entity_id, payload, deleted_at').order('deleted_at', { ascending: false });
  if (error) { renderShell('<div class="notice error">No se pudo cargar la papelera. Verifica el acceso de RR. HH.</div>'); return; }
  const items = data || [];
  const requests = items.filter(x => x.entity_type === 'request');
  const users = items.filter(x => x.entity_type === 'user');
  const format = item => item.entity_type === 'request'
    ? { title: 'Solicitud #' + (item.payload?.request?.request_number ?? '—'), detail: (item.payload?.request?.employee_name_snapshot || 'Colaborador') + ' · ' + (item.payload?.request?.leave_type || '') }
    : { title: item.payload?.profile?.full_name || 'Usuario', detail: (item.payload?.profile?.employee_code || '') + ' · ' + (roleNames[item.payload?.profile?.role] || item.payload?.profile?.role || 'Usuario') };
  const row = item => { const meta = format(item); return `<tr><td><b>${esc(meta.title)}</b><br><small>${esc(meta.detail)}</small></td><td>${new Date(item.deleted_at).toLocaleString('es-HN')}</td><td><div class="heading-actions"><button class="secondary-btn restore-trash" data-id="${item.id}" data-type="${item.entity_type}" data-entity="${item.entity_id}" type="button">Restaurar</button><button class="secondary-btn purge-trash" data-id="${item.id}" data-type="${item.entity_type}" data-entity="${item.entity_id}" type="button">Eliminar definitivamente</button></div></td></tr>`; };
  renderShell(`
    <section class="form-card">
      <div class="form-card-heading"><div><span class="eyebrow">ADMINISTRACIÓN · RR. HH.</span><h2>Papelera</h2><p class="muted">Los elementos enviados aquí dejan de aparecer en sus listados habituales. Puedes restaurarlos o eliminarlos definitivamente.</p></div><button id="back-trash" class="secondary-btn" type="button">← Volver</button></div>
      <section class="table-card"><div class="table-heading"><div><h3>Solicitudes (${requests.length})</h3><p class="muted">Solicitudes retiradas de la bandeja de RR. HH.</p></div></div><div class="table-wrap"><table><thead><tr><th>Elemento</th><th>Fecha de eliminación</th><th>Acciones</th></tr></thead><tbody>${requests.map(row).join('') || '<tr><td colspan="3" class="empty-state">No hay solicitudes en la papelera.</td></tr>'}</tbody></table></div></section>
      <section class="table-card"><div class="table-heading"><div><h3>Usuarios (${users.length})</h3><p class="muted">Accesos desactivados temporalmente.</p></div></div><div class="table-wrap"><table><thead><tr><th>Usuario</th><th>Fecha de eliminación</th><th>Acciones</th></tr></thead><tbody>${users.map(row).join('') || '<tr><td colspan="3" class="empty-state">No hay usuarios en la papelera.</td></tr>'}</tbody></table></div></section>
      <div id="trash-message" class="form-message" role="status"></div>
    </section>`);
  document.querySelector('#back-trash').addEventListener('click', openHrAdministration);
  document.querySelectorAll('.restore-trash').forEach(button => button.addEventListener('click', async () => {
    if (!confirm('¿Restaurar este elemento?')) return;
    button.disabled = true;
    const { data: result, error: actionError } = await supabase.functions.invoke('permit-trash', { body: { action: 'restore', entityType: button.dataset.type, entityId: button.dataset.entity } });
    let serverMessage = result?.error || '';
    if (actionError?.context && typeof actionError.context.json === 'function') {
      try {
        const errorBody = await actionError.context.clone().json();
        serverMessage = errorBody?.error || errorBody?.message || serverMessage;
      } catch (_) {}
    }
    if (actionError || !result?.ok) { alert(serverMessage || (actionError ? 'Error al restaurar: ' + actionError.message : 'No se pudo restaurar.')); button.disabled = false; return; }
    await loadRequests(); openHrTrash();
  }));
  document.querySelectorAll('.purge-trash').forEach(button => button.addEventListener('click', async () => {
    const type = button.dataset.type === 'user' ? 'usuario y su acceso' : 'solicitud y su bitácora';
    if (!confirm('Esta acción es irreversible. Se eliminará definitivamente el ' + type + '. ¿Deseas continuar?')) return;
    button.disabled = true;
    const { data: result, error: actionError } = await supabase.functions.invoke('permit-trash', { body: { action: 'purge', entityType: button.dataset.type, entityId: button.dataset.entity } });
    if (actionError || !result?.ok) { alert(result?.error || 'No se pudo eliminar definitivamente.'); button.disabled = false; return; }
    await loadRequests(); openHrTrash();
  }));
}

function openHrRequests() {
  if (currentProfile?.role !== 'rrhh') return;
  const pendingCount = currentRequests.filter(r => ['pendiente_rrhh','pendiente_administrador'].includes(r.status)).length;
  const rows = currentRequests.map(r => `<tr><td class="request-no">#${esc(r.request_number)}</td><td><b>${esc(r.employee_name_snapshot)}</b><br><small>${esc(r.employee_code)}</small></td><td>${esc(r.leave_type)}</td><td>${dateFmt(r.start_date)}${r.end_date && r.end_date !== r.start_date ? ' – ' + dateFmt(r.end_date) : ''}</td><td><span class="status status-${r.status.startsWith('aprobada') ? 'approved' : r.status.startsWith('rechazada') ? 'rejected' : 'pending'}">${statusNames[r.status] || esc(r.status)}</span></td><td><div class="heading-actions"><button class="secondary-btn hr-view-request" data-id="${r.id}" type="button">Ver / Descargar</button><button class="secondary-btn hr-trash-request" data-id="${r.id}" type="button">Papelera</button></div></td><td>${r.employee_phone && ['aprobada','rechazada_rrhh','rechazada_administrador'].includes(r.status) ? `<a class="whatsapp-link" target="_blank" rel="noopener" href="https://wa.me/${esc(r.employee_phone.replace(/\\D/g,''))}?text=${encodeURIComponent(r.status==='aprobada' ? (r.leave_type==='Cita médica' ? 'Estimado/a '+r.employee_name_snapshot+', su solicitud de permiso por cita médica ha sido APROBADA. Recuerde firmar su permiso al regresar de su cita y presentar la documentación de respaldo correspondiente. Atentamente, Recursos Humanos · Agroindustrias Cayo Blanco.' : 'Estimado/a '+r.employee_name_snapshot+', su solicitud de permiso por '+r.leave_type+' ha sido APROBADA. Por favor, revise el documento y fírmelo lo antes posible. Atentamente, Recursos Humanos · Agroindustrias Cayo Blanco.') : 'Estimado/a '+r.employee_name_snapshot+', su solicitud de permiso ha sido RECHAZADA. Para cualquier consulta o aclaración, puede comunicarse con Recursos Humanos. Atentamente, Recursos Humanos · Agroindustrias Cayo Blanco.') }">Enviar aviso</a>` : '<span class="muted">Disponible al finalizar</span>'}</td></tr>`).join('');
  renderShell(`
    <section class="hr-section-intro"><div><span class="eyebrow">CENTRO DE CONTROL · ÁREA 02</span><h2>Solicitudes</h2><p class="muted">Revisa, aprueba o rechaza solicitudes, consulta documentos, descarga comprobantes y comunica la decisión al colaborador.</p></div><button id="hr-requests-back" class="secondary-btn" type="button">← Panel principal</button></section>
    <section class="stats-grid"><article class="stat-card"><span class="stat-label">Solicitudes registradas</span><strong>${currentRequests.length}</strong><small>Registros disponibles</small></article><article class="stat-card"><span class="stat-label">Pendientes de RR. HH.</span><strong>${pendingCount}</strong><small>Requieren decisión final</small></article><article class="stat-card"><span class="stat-label">Aprobadas</span><strong>${currentRequests.filter(r=>r.status==='aprobada').length}</strong><small>Con decisión final</small></article></section>
    <section class="hr-request-actions"><div><b>Bandeja de revisión final</b><small>Solicitudes que ya cuentan con aprobación del administrador.</small></div><button id="hr-open-inbox" class="primary-btn" type="button">Revisar pendientes (${pendingCount}) →</button><button id="hr-export-requests" class="secondary-btn" type="button">Descargar listado CSV</button></section>
    <section class="table-card" style="padding:18px;margin-bottom:16px">
      <div class="table-heading"><div><h3>Acciones masivas por número de solicitud</h3><p class="muted">Indica el primer y último número. Se procesarán únicamente las solicitudes que existan dentro del rango.</p></div></div>
      <div class="form-grid">
        <div class="field"><label for="hr-range-from">Desde el número</label><input id="hr-range-from" type="number" min="1" step="1" placeholder="Ej. 100"></div>
        <div class="field"><label for="hr-range-to">Hasta el número</label><input id="hr-range-to" type="number" min="1" step="1" placeholder="Ej. 150"></div>
      </div>
      <div class="form-actions" style="justify-content:flex-start;flex-wrap:wrap">
        <button id="hr-range-pdf" class="primary-btn" type="button">Descargar PDF en ZIP</button>
        <button id="hr-range-trash" class="secondary-btn" type="button">Enviar rango a papelera</button>
      </div>
      <div id="hr-range-result" class="form-message" role="status"></div>
    </section>
    <section class="table-card"><div class="table-heading"><div><h3>Control de solicitudes</h3><p class="muted">Consulta el estado, descarga el detalle o envía el aviso por WhatsApp cuando exista una decisión final.</p></div><button id="hr-refresh-requests" class="secondary-btn" type="button">↻ Actualizar</button></div><div class="table-wrap"><table><thead><tr><th>N.º</th><th>Colaborador</th><th>Tipo</th><th>Periodo</th><th>Estado</th><th>Documento</th><th>Notificación</th></tr></thead><tbody>${rows || '<tr><td colspan="7" class="empty-state">Todavía no hay solicitudes registradas.</td></tr>'}</tbody></table></div></section>`);
  document.querySelector('#hr-requests-back').addEventListener('click', () => renderShell());
  document.querySelector('#hr-open-inbox').addEventListener('click', openHrInbox);
  document.querySelector('#hr-refresh-requests').addEventListener('click', loadRequests);
  document.querySelectorAll('.hr-view-request').forEach(b => b.addEventListener('click', () => openHrRequestDetail(b.dataset.id)));
  document.querySelectorAll('.hr-trash-request').forEach(b => b.addEventListener('click', () => moveToTrash('request', b.dataset.id, '¿Enviar esta solicitud a la papelera? Podrás restaurarla después.')));
  const rangeSelection = () => {
    const from = Number(document.querySelector('#hr-range-from').value);
    const to = Number(document.querySelector('#hr-range-to').value);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from) {
      alert('Ingresa un rango válido: el número inicial debe ser menor o igual al final.');
      return null;
    }
    const selected = currentRequests.filter(r => Number(r.request_number) >= from && Number(r.request_number) <= to).sort((a,b)=>Number(a.request_number)-Number(b.request_number));
    if (!selected.length) { alert('No se encontraron solicitudes dentro de ese rango.'); return null; }
    return selected;
  };
  document.querySelector('#hr-range-pdf').addEventListener('click', async () => {
    const selected = rangeSelection(); if (!selected) return;
    const result = document.querySelector('#hr-range-result');
    if (!confirm('Se generarán ' + selected.length + ' archivos PDF individuales y se reunirán en un solo ZIP. ¿Continuar?')) return;
    const button = document.querySelector('#hr-range-pdf');
    button.disabled = true; button.textContent = 'Generando PDF y ZIP…';
    result.textContent = 'Preparando documentos. No cierres esta página; el proceso puede tardar unos minutos.';
    result.classList.add('visible');
    let frame;
    try {
      const loadExternalScript = (src, globalName) => new Promise((resolve, reject) => {
        if (window[globalName]) { resolve(window[globalName]); return; }
        const existing = document.querySelector('script[data-library-src="' + src + '"]');
        if (existing) {
          existing.addEventListener('load', () => window[globalName] ? resolve(window[globalName]) : reject(new Error('La librería no quedó disponible: ' + globalName)), { once: true });
          existing.addEventListener('error', () => reject(new Error('No se pudo cargar ' + globalName)), { once: true });
          return;
        }
        const script = document.createElement('script');
        script.src = src; script.async = true; script.dataset.librarySrc = src;
        script.onload = () => window[globalName] ? resolve(window[globalName]) : reject(new Error('La librería no quedó disponible: ' + globalName));
        script.onerror = () => reject(new Error('No se pudo cargar ' + globalName + '. Revisa la conexión a internet.'));
        document.head.appendChild(script);
      });
      const [html2canvas, jsPDF, JSZip] = await Promise.all([
        loadExternalScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js', 'html2canvas'),
        loadExternalScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', 'jspdf'),
        loadExternalScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js', 'JSZip')
      ]);
      const PDF = jsPDF.jsPDF || jsPDF;
      frame = document.createElement('iframe');
      // Renderizar el mismo HTML de impresión y colocar la página completa en A4 sin recortes de html2pdf.
      frame.style.cssText = 'position:fixed;left:0;top:0;width:794px;height:2400px;border:0;opacity:0.01;pointer-events:none;z-index:-1';
      document.body.appendChild(frame);
      const zip = new JSZip();
      for (let index = 0; index < selected.length; index++) {
        const request = selected[index];
        const html = buildRequestDocumentHtml(request, 'rrhh');
        frame.contentDocument.open(); frame.contentDocument.write(html); frame.contentDocument.close();
        await new Promise(resolve => {
          const doc = frame.contentDocument;
          if (doc.readyState === 'complete') resolve();
          else frame.onload = resolve;
        });
        const doc = frame.contentDocument;
        if (doc.fonts?.ready) await doc.fonts.ready;
        await Promise.all(Array.from(doc.images).map(img => img.complete ? Promise.resolve() : new Promise(resolve => { img.onload = resolve; img.onerror = resolve; })));
        const element = doc.querySelector('.sheet');
        if (!element) throw new Error('No se pudo preparar la solicitud #' + request.request_number + '.');
        // Aplicar las reglas de @media print del documento original.
        element.style.width = '100%'; element.style.maxWidth = 'none';
        element.style.margin = '0'; element.style.padding = '0';
        element.style.border = '0'; element.style.boxShadow = 'none';
        element.style.boxSizing = 'border-box'; element.style.transform = 'none';
        const canvas = await html2canvas(element, {
          scale: 2, useCORS: true, backgroundColor: '#ffffff', logging: false,
          width: element.scrollWidth, height: element.scrollHeight,
          windowWidth: 794, windowHeight: Math.max(1200, element.scrollHeight),
          scrollX: 0, scrollY: 0
        });
        const pdf = new PDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
        const pageWidth = 188, pageHeight = 277;
        const ratio = Math.min(pageWidth / canvas.width, pageHeight / canvas.height);
        const drawWidth = canvas.width * ratio, drawHeight = canvas.height * ratio;
        const x = (210 - drawWidth) / 2, y = 10;
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.98), 'JPEG', x, y, drawWidth, drawHeight, undefined, 'FAST');
        const blob = pdf.output('blob');
        zip.file('Solicitud-' + request.request_number + '.pdf', blob);
        result.textContent = 'Generando PDF ' + (index + 1) + ' de ' + selected.length + '…';
      }
      const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
      const url = URL.createObjectURL(zipBlob);
      const link = document.createElement('a');
      link.href = url; link.download = 'Solicitudes-CB-' + selected[0].request_number + '-' + selected[selected.length - 1].request_number + '.zip';
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      result.textContent = 'Listo. Se descargó un ZIP con ' + selected.length + ' archivos PDF individuales.';
    } catch (error) {
      console.error('Error al generar el ZIP de solicitudes:', error);
      result.textContent = 'No se pudo generar el ZIP: ' + (error?.message || 'error inesperado') + '. Intenta con un rango más pequeño.';
    } finally {
      frame?.remove();
      button.disabled = false; button.textContent = 'Descargar PDF en ZIP';
    }
  });
  document.querySelector('#hr-range-trash').addEventListener('click', async () => {
    const selected = rangeSelection(); if (!selected) return;
    if (!confirm('¿Enviar ' + selected.length + ' solicitudes (' + selected[0].request_number + ' a ' + selected[selected.length-1].request_number + ') a la papelera? Podrás restaurarlas desde Papelera.')) return;
    const button = document.querySelector('#hr-range-trash'), result = document.querySelector('#hr-range-result');
    button.disabled = true; result.textContent = 'Enviando solicitudes a la papelera…'; result.classList.add('visible');
    let moved = 0, failed = [];
    for (const request of selected) {
      const { data, error } = await supabase.functions.invoke('permit-trash', { body: { action: 'trash', entityType: 'request', entityId: request.id } });
      if (!error && data?.ok) moved++; else failed.push(request.request_number);
    }
    await loadRequests();
    result.textContent = 'Enviadas a la papelera: ' + moved + '. ' + (failed.length ? 'No se pudieron procesar: ' + failed.join(', ') + '.' : 'Todas se procesaron correctamente.');
    result.classList.add('visible'); button.disabled = false;
  });
  document.querySelector('#hr-export-requests').addEventListener('click', () => {
    const headers=['Numero','Codigo','Colaborador','Tipo','Motivo','Fecha inicio','Fecha final','Estado','Telefono','Observaciones RRHH'];
    const cell=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
    const csv=[headers.map(cell).join(','),...currentRequests.map(r=>[r.request_number,r.employee_code,r.employee_name_snapshot,r.leave_type,r.reason,r.start_date,r.end_date,statusNames[r.status]||r.status,r.employee_phone,r.hr_notes].map(cell).join(','))].join('\\r\\n');
    const url=URL.createObjectURL(new Blob(['\\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download='solicitudes-cb.csv';link.click();URL.revokeObjectURL(url);
  });
}


async function openHrInbox() {
  if (currentProfile?.role !== 'rrhh') return;
  const pending = currentRequests.filter(r => ['pendiente_rrhh','pendiente_administrador'].includes(r.status));
  const rows = pending.map(r => `<tr><td class="request-no">#${esc(r.request_number)}</td><td><b>${esc(r.employee_name_snapshot)}</b><br><small>${esc(r.employee_code)}</small></td><td>${esc(r.leave_type)}</td><td>${dateFmt(r.start_date)}${r.end_date !== r.start_date ? ' – ' + dateFmt(r.end_date) : ''}</td><td><button class="primary-btn compact hr-open-request" data-id="${r.id}" type="button">Revisar solicitud</button></td></tr>`).join('');
  renderShell(`<section class="table-card"><div class="table-heading"><div><span class="eyebrow">BANDEJA DE ENTRADA</span><h2>Revisión de solicitudes de RR. HH.</h2><p class="muted">Aquí aparecen todas las solicitudes pendientes. Puedes emitir la decisión final aunque el administrador todavía no haya podido revisarlas.</p></div><button id="back-hr-inbox" class="secondary-btn" type="button">← Volver</button></div><div class="table-wrap"><table><thead><tr><th>N.º</th><th>Colaborador</th><th>Tipo</th><th>Periodo</th><th>Acción</th></tr></thead><tbody>${rows || '<tr><td colspan="5" class="empty-state">No hay solicitudes pendientes de revisión final.</td></tr>'}</tbody></table></div></section>`);
  document.querySelector('#back-hr-inbox').addEventListener('click', openHrRequests);
  document.querySelectorAll('.hr-open-request').forEach(b => b.addEventListener('click', () => openHrRequestDetail(b.dataset.id)));
}


function buildRequestDocumentHtml(request, stage = 'administrador') {
  const status = statusNames[request.status] || request.status;
  const fullName = esc(request.employee_name_snapshot || 'No disponible');
  const safe = value => esc(value || 'No especificado');
  const decisionTitle = stage === 'rrhh' ? 'Revisión final de Recursos Humanos' : 'Revisión de Administración';
  const signatures = (label, src) => src
    ? `<div class="signature"><div class="signature-image"><img src="${esc(src)}" alt="Firma ${label}"></div><span>${label}</span></div>`
    : `<div class="signature"><div class="signature-empty">Firma no registrada</div><span>${label}</span></div>`;
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Solicitud ${esc(request.request_number)} · Agroindustrias Cayo Blanco</title>
  <style>
  @page{size:A4;margin:13mm 14mm}
  *{box-sizing:border-box}
  body{margin:0;background:#eef1ee;color:#24372f;font:10.5px/1.42 Arial,Helvetica,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .sheet{width:100%;max-width:820px;margin:18px auto;padding:30px 34px;background:#fff}
  .masthead{display:flex;align-items:center;justify-content:space-between;gap:20px;padding-bottom:13px;border-bottom:3px solid #245747}
  .brand{display:flex;align-items:center;gap:11px}.document-logo{display:block;width:190px;height:66px;object-fit:contain;object-position:left center}
  .brand-name{font-size:8px;letter-spacing:1.4px;color:#65776c;font-weight:700}.brand-name strong{display:block;color:#183f34;font-size:12px;letter-spacing:1.1px;margin-top:2px}
  .doc-tag{text-align:right;color:#78867e;font-size:8px;letter-spacing:1px;text-transform:uppercase}.doc-tag strong{display:block;color:#245747;font-size:10px;margin-top:4px}
  .title-row{display:flex;justify-content:space-between;align-items:flex-start;gap:15px;margin:19px 0 16px}.title-row h1{font-size:22px;line-height:1.1;margin:0 0 5px;color:#183f34;font-weight:700}
  .subtitle{font-size:9px;color:#77867d}.number{padding:0;border:0;border-radius:0;text-align:right;color:#183f34;font-size:12px;font-weight:700;white-space:nowrap}.number:before{content:"REFERENCIA";display:block;margin-bottom:3px;color:#87938b;font-size:7px;letter-spacing:1px}
  .status{display:inline-block;margin-top:8px;padding:3px 9px;border:0;border-left:3px solid #91a96d;border-radius:0;background:#f2f5ef;color:#315b48;font-size:8px;font-weight:700;text-transform:uppercase;letter-spacing:.4px}
  .section{margin-top:17px;break-inside:avoid}.section h2{margin:0 0 9px;padding-bottom:6px;border-bottom:1px solid #bfcfc5;color:#245747;font-size:9px;letter-spacing:.8px;text-transform:uppercase}
  .grid{display:grid;grid-template-columns:1fr 1fr;column-gap:24px;row-gap:0}
  .item{min-height:39px;padding:6px 0 7px;border:0;border-bottom:1px solid #e4e9e5;border-radius:0;background:transparent}
  .item.full{grid-column:1/-1}.label{display:block;margin-bottom:3px;color:#829087;font-size:7px;font-weight:700;letter-spacing:.75px;text-transform:uppercase}
  .value{color:#263a30;font-size:10px;font-weight:600;overflow-wrap:anywhere}.reason{min-height:0;white-space:pre-wrap;font-weight:400;line-height:1.5}
  .signatures{display:grid;grid-template-columns:1fr 1fr;gap:34px;margin-top:13px}.signature{padding:7px 0;border:0;border-radius:0;text-align:center}
  .signature-image{height:54px;display:grid;place-items:end center;border-bottom:1px solid #899b8f;margin-bottom:6px}.signature-image img{max-width:100%;max-height:50px;object-fit:contain}
  .signature-empty{height:54px;display:grid;place-items:end center;color:transparent;border-bottom:1px solid #899b8f;margin-bottom:6px;font-size:9px}
  .signature span{font-size:8px;color:#344d40;font-weight:700}.footer{margin-top:19px;padding-top:8px;border-top:1px solid #cbd6ce;display:flex;justify-content:space-between;gap:12px;color:#89958d;font-size:7px}
  .toolbar{max-width:820px;margin:10px auto;text-align:right}.toolbar button{border:0;border-radius:5px;padding:10px 16px;background:#17483d;color:#fff;font-weight:700;cursor:pointer}
  @media print{body{background:#fff}.sheet{width:100%;max-width:none;margin:0;padding:0;border:0;box-shadow:none}.toolbar{display:none}.section,.item,.signature{break-inside:avoid}}
  @media(max-width:650px){.sheet{margin:0;padding:20px}.grid{grid-template-columns:1fr}.item.full{grid-column:auto}.title-row{align-items:flex-start;flex-direction:column}.number{text-align:left}.doc-tag{text-align:left}}
  </style></head><body><div class="toolbar"><button onclick="window.print()">Imprimir / Guardar como PDF</button></div><main class="sheet">
  <header class="masthead"><div class="brand"><img class="document-logo" src="https://agroindustriascayoblanco1-dev.github.io/SOLICITUDES-CB/LOGO.png" alt="Agroindustrias Cayo Blanco"></div><div class="doc-tag">Gestión de Recursos Humanos<strong>Solicitud de permiso</strong></div></header>
  <div class="title-row"><div><h1>Solicitud de permiso</h1><div class="subtitle">${decisionTitle} · Documento de control interno</div><span class="status">${esc(status)}</span></div><div class="number">N.º ${esc(request.request_number)}</div></div>
  <section class="section"><h2>01 · Información del colaborador</h2><div class="grid">
  <div class="item"><span class="label">Nombre completo</span><span class="value">${fullName}</span></div><div class="item"><span class="label">Código de colaborador</span><span class="value">${safe(request.employee_code)}</span></div>
  <div class="item"><span class="label">Teléfono de contacto</span><span class="value">${safe(request.employee_phone)}</span></div><div class="item"><span class="label">Finca / departamento</span><span class="value">${safe(request.employee_department)}</span></div><div class="item"><span class="label">Capataz a cargo</span><span class="value">${safe(request.foreman_name)}</span></div><div class="item"><span class="label">Tipo de permiso</span><span class="value">${safe(request.leave_type)}</span></div></div></section>
  <section class="section"><h2>02 · Detalle de la solicitud</h2><div class="grid">
  <div class="item"><span class="label">Fecha de inicio</span><span class="value">${safe(request.start_date ? dateFmt(request.start_date) : '')}</span></div><div class="item"><span class="label">Fecha de finalización</span><span class="value">${safe(request.end_date ? dateFmt(request.end_date) : '')}</span></div>
  <div class="item"><span class="label">Días solicitados</span><span class="value">${Number(request.permission_days||0)} día(s)</span></div><div class="item"><span class="label">Horas solicitadas</span><span class="value">${Number(request.permission_hours||0)} hora(s)</span></div><div class="item"><span class="label">Hora de salida</span><span class="value">${safe(request.departure_time)}</span></div><div class="item"><span class="label">Medio de contacto</span><span class="value">${safe(request.contact_method)} ${request.contact_other ? '— '+esc(request.contact_other) : ''}</span></div><div class="item"><span class="label">Fecha de registro</span><span class="value">${safe(request.created_at ? new Date(request.created_at).toLocaleString('es-HN') : '')}</span></div>
  <div class="item full"><span class="label">Motivo del permiso</span><div class="value reason">${safe(request.reason)}</div></div></div></section>
  <section class="section"><h2>03 · Revisión y observaciones</h2><div class="grid">
  <div class="item"><span class="label">Estado de la solicitud</span><span class="value">${esc(status)}</span></div><div class="item"><span class="label">Etapa del documento</span><span class="value">${decisionTitle}</span></div>
  <div class="item full"><span class="label">Observaciones de Administración</span><div class="value reason">${safe(request.administrator_notes)}</div></div>
  <div class="item full"><span class="label">Observaciones de Recursos Humanos</span><div class="value reason">${safe(request.hr_notes)}</div></div></div></section>
  <section class="section"><h2>04 · Firmas de conformidad</h2><div class="signatures">${signatures('Firma del colaborador',request.employee_signature)}${signatures('Firma del capataz',request.foreman_signature)}${request.administrator_signature ? signatures('Firma de autorización del administrador',request.administrator_signature) : ''}</div></section>
  <footer class="footer"><span>AGROINDUSTRIAS CAYO BLANCO · SOLICITUDES CB</span><span>Documento generado para uso administrativo</span></footer></main></body></html>`;
  return html;
}

function printRequestDocument(request, stage = 'administrador') {
  const w = window.open('', '_blank', 'width=980,height=820');
  if (!w) { alert('Permite las ventanas emergentes para abrir la vista de impresión.'); return; }
  w.document.open(); w.document.write(buildRequestDocumentHtml(request, stage)); w.document.close();
  w.onload = () => { w.focus(); };
}

async function openHrRequestDetail(requestId) {
  if (currentProfile?.role !== 'rrhh') return;
  const request = currentRequests.find(r => r.id === requestId);
  if (!request) return;
  const pending = ['pendiente_administrador','pendiente_rrhh'].includes(request.status);
  const directHrReview = request.status === 'pendiente_administrador';
  const auditHtml = renderRequestTimeline(await fetchRequestAudit(request.id));
  const detail = `<section class="form-card"><div class="form-card-heading"><div><span class="eyebrow">REVISIÓN DE RECURSOS HUMANOS</span><h2>Solicitud #${esc(request.request_number)}</h2><p class="muted">${directHrReview ? 'El administrador aún no ha emitido su decisión. RR. HH. puede resolver esta solicitud directamente.' : 'Verifica la solicitud y la decisión del administrador.'}</p></div><button id="back-hr-list" class="secondary-btn" type="button">← Volver</button></div><div class="stats-grid"><article class="stat-card"><span class="stat-label">Colaborador</span><strong style="font-size:17px">${esc(request.employee_name_snapshot)}</strong><small>${esc(request.employee_code)}</small></article><article class="stat-card"><span class="stat-label">Tipo</span><strong style="font-size:17px">${esc(request.leave_type)}</strong><small>${statusNames[request.status] || esc(request.status)}</small></article><article class="stat-card"><span class="stat-label">Periodo</span><strong style="font-size:17px">${dateFmt(request.start_date)}</strong><small>Hasta ${dateFmt(request.end_date)}</small></article></div><div class="notice"><b>Motivo:</b><br>${esc(request.reason)}</div><div class="notice"><b>Duración solicitada:</b> ${Number(request.permission_days||0)} día(s) · ${Number(request.permission_hours||0)} hora(s)${request.departure_time ? ' · Hora de salida: '+esc(request.departure_time) : ''}</div><div class="notice"><b>Capataz:</b> ${esc(request.foreman_name||'No especificado')} · <b>Medio de contacto:</b> ${esc(request.contact_method||'No especificado')}${request.contact_other ? ' — '+esc(request.contact_other) : ''}</div>${request.medical_attachment ? '<div class="notice"><b>Adjunto médico:</b> <a href="'+request.medical_attachment+'" target="_blank" rel="noopener">Ver documento adjunto</a></div>' : ''}<div class="notice contact-card"><b>Contacto del colaborador</b><p>${request.employee_phone ? esc(request.employee_phone) : 'No se registró teléfono.'}</p>${request.employee_phone ? `<a class="whatsapp-link" target="_blank" rel="noopener" href="https://wa.me/${esc(request.employee_phone.replace(/\D/g,''))}?text=${encodeURIComponent(request.status === 'aprobada' ? (request.leave_type==='Cita médica' ? 'Estimado/a '+request.employee_name_snapshot+', su solicitud de permiso por cita médica ha sido APROBADA. Recuerde firmar su permiso al regresar de su cita y presentar la documentación de respaldo correspondiente. Atentamente, Recursos Humanos · Agroindustrias Cayo Blanco.' : 'Estimado/a '+request.employee_name_snapshot+', su solicitud de permiso por '+request.leave_type+' ha sido APROBADA. Por favor, revise el documento y fírmelo lo antes posible. Atentamente, Recursos Humanos · Agroindustrias Cayo Blanco.') : request.status.startsWith('rechazada') ? 'Estimado/a '+request.employee_name_snapshot+', su solicitud de permiso ha sido RECHAZADA. Para cualquier consulta o aclaración, puede comunicarse con Recursos Humanos. Atentamente, Recursos Humanos · Agroindustrias Cayo Blanco.' : 'Estimado/a '+request.employee_name_snapshot+', le contactamos de Recursos Humanos para dar seguimiento a su permiso. Le solicitamos revisar el documento y completar su firma lo antes posible. Muchas gracias.')}">Abrir WhatsApp</a>` : ''}</div><div class="notice"><b>Observaciones del administrador:</b><br>${esc(request.administrator_notes || (directHrReview ? 'Pendiente de revisión administrativa.' : 'Sin observaciones'))}</div>${directHrReview ? '<div class="notice warning"><b>Revisión directa de RR. HH.</b><br>Esta solicitud continúa pendiente del administrador. Si decides aprobarla o rechazarla, la decisión de Recursos Humanos cerrará el proceso.</div>' : ''}${auditHtml}<div class="signature-grid"><div class="signature-box"><b>Firma del colaborador</b><img alt="Firma del colaborador" src="${request.employee_signature}" style="display:block;width:100%;max-height:130px;object-fit:contain;background:#fff;border:1px solid #e3e9e4;margin-top:10px"></div><div class="signature-box"><b>Firma del capataz</b><img alt="Firma del capataz" src="${request.foreman_signature}" style="display:block;width:100%;max-height:130px;object-fit:contain;background:#fff;border:1px solid #e3e9e4;margin-top:10px"></div>${request.administrator_signature ? '<div class="signature-box"><b>Firma del administrador</b><img alt="Firma del administrador" src="' + esc(request.administrator_signature) + '" style="display:block;width:100%;max-height:130px;object-fit:contain;background:#fff;border:1px solid #e3e9e4;margin-top:10px"></div>' : ''} </div>${pending ? '<div class="field"><label for="hr-notes">Observaciones de RR. HH. (opcional)</label><textarea id="hr-notes" rows="3" maxlength="1000" placeholder="Observaciones o motivo del rechazo…"></textarea></div><div class="form-actions"><button id="hr-reject" class="secondary-btn" type="button">Rechazar solicitud</button><button id="hr-approve" class="primary-btn" type="button">Aprobación final →</button></div>' : '<div class="notice">Decisión final de RR. HH.: ' + esc(request.hr_notes || 'Sin observaciones') + '</div>'}<div class="form-actions"><button id="print-request" class="secondary-btn" type="button">Imprimir / Guardar PDF</button></div><div id="hr-decision-message" class="form-message" role="status"></div></section>`;
  renderShell(detail);
  document.querySelector('#back-hr-list').addEventListener('click', openHrRequests);
  document.querySelector('#print-request').addEventListener('click', () => printRequestDocument(request, 'rrhh'));
  if (!pending) return;
  const decide = async approved => {
    const notes=document.querySelector('#hr-notes').value.trim();
    if(!approved&&!notes&&!confirm('¿Rechazar la solicitud sin observaciones?'))return;
    if(approved&&!confirm('¿Confirmar la aprobación final de esta solicitud?'))return;
    const buttons=['#hr-approve','#hr-reject'].map(x=>document.querySelector(x));buttons.forEach(b=>b.disabled=true);
    const patch={status:approved?'aprobada':'rechazada_rrhh',hr_decision_by:currentProfile.user_id,hr_decision_at:new Date().toISOString(),hr_notes:notes||null};
    const {error}=await supabase.from('permit_requests').update(patch).eq('id',request.id).in('status',['pendiente_administrador','pendiente_rrhh']);
    if(error){const el=document.querySelector('#hr-decision-message');el.textContent='No se pudo guardar la decisión final: '+error.message;el.classList.add('visible');buttons.forEach(b=>b.disabled=false);return;}
    await loadRequests();
  };
  document.querySelector('#hr-approve').addEventListener('click',()=>decide(true));
  document.querySelector('#hr-reject').addEventListener('click',()=>decide(false));
}

async function openRequestTracking(requestId) {
  if (currentProfile?.role !== 'capataz') return;
  const request = currentRequests.find(r => r.id === requestId && r.created_by === currentProfile.user_id && Date.now() - new Date(r.created_at).getTime() < 10 * 60 * 1000);
  if (!request) return renderShell();
  renderShell(`<section class="form-card"><div class="form-card-heading"><div><span class="eyebrow">SOLICITUD ENVIADA</span><h2>Solicitud #${esc(request.request_number)}</h2><p class="muted">${esc(request.employee_name_snapshot)} · ${esc(request.employee_code)}</p></div><button id="back-tracking" class="secondary-btn" type="button">← Volver</button></div><div class="notice"><b>Periodo solicitado:</b> ${dateFmt(request.start_date)} a ${dateFmt(request.end_date)}<br><b>Tipo:</b> ${esc(request.leave_type)}<br><b>Duración:</b> ${Number(request.permission_days||0)} día(s) · ${Number(request.permission_hours||0)} hora(s)</div><p class="muted">La solicitud fue enviada al administrador para su revisión. Ya no aparece en tu panel; puedes registrar otra solicitud.</p></section>`);
  document.querySelector('#back-tracking').addEventListener('click', () => renderShell());
}

async function openRequestDetail(requestId) {
  currentAdminView = 'requests';
  if (currentProfile?.role !== 'administrador') return;
  const request = currentRequests.find(r => r.id === requestId);
  if (!request || request.administrator_id !== currentProfile.user_id) return;
  const pending = request.status === 'pendiente_administrador';
  const { data: adminSignatureRow } = await supabase.from('permit_admin_signatures').select('signature').eq('user_id', currentProfile.user_id).maybeSingle();
  const configuredAdminSignature = adminSignatureRow?.signature || '';
  const auditHtml = renderRequestTimeline(await fetchRequestAudit(request.id));
  const adminSignatureHtml = request.administrator_signature
    ? '<div class="signature-box"><b>Firma de autorización del administrador</b><img alt="Firma de autorización del administrador" src="' + esc(request.administrator_signature) + '" style="display:block;width:100%;max-height:130px;object-fit:contain;background:#fff;border:1px solid #e3e9e4;margin-top:10px"></div>'
    : '';
  let decisionPanel = '<div class="notice">Esta solicitud ya fue revisada por el administrador. ' + esc(request.administrator_notes || '') + '</div>';
  if (pending) {
    const signatureNotice = configuredAdminSignature
      ? '<div class="notice success">Tu firma está configurada y se colocará en el comprobante al aprobar esta solicitud.</div>'
      : '<div class="notice warning">Debes configurar tu firma antes de aprobar. Usa «Configurar firma» en el menú.</div>';
    const approveDisabled = configuredAdminSignature ? '' : 'disabled';
    decisionPanel = signatureNotice
      + '<div class="field"><label for="administrator-notes">Observaciones (opcional)</label><textarea id="administrator-notes" rows="3" maxlength="1000" placeholder="Observaciones o motivo del rechazo…"></textarea></div>'
      + '<div class="form-actions"><button id="reject-request" class="secondary-btn" type="button">Rechazar solicitud</button><button id="approve-request" class="primary-btn" type="button" ' + approveDisabled + '>✍️ Firmar y aprobar →</button></div>';
  }
  const detail = `<section class="form-card"><div class="form-card-heading"><div><span class="eyebrow">REVISIÓN DE SOLICITUD</span><h2>Solicitud #${esc(request.request_number)}</h2><p class="muted">Revisa la información antes de emitir tu decisión.</p></div><button id="back-request-list" class="secondary-btn" type="button">← Volver</button></div><div class="stats-grid"><article class="stat-card"><span class="stat-label">Colaborador</span><strong style="font-size:17px">${esc(request.employee_name_snapshot)}</strong><small>${esc(request.employee_code)}</small></article><article class="stat-card"><span class="stat-label">Tipo de permiso</span><strong style="font-size:17px">${esc(request.leave_type)}</strong><small>${statusNames[request.status] || esc(request.status)}</small></article><article class="stat-card"><span class="stat-label">Periodo</span><strong style="font-size:17px">${dateFmt(request.start_date)}</strong><small>Hasta ${dateFmt(request.end_date)}</small></article></div><div class="notice"><b>Motivo:</b><br>${esc(request.reason)}</div><div class="notice"><b>Duración solicitada:</b> ${Number(request.permission_days || 0)} día(s) · ${Number(request.permission_hours || 0)} hora(s)${request.departure_time ? ' · Hora de salida: ' + esc(request.departure_time) : ''}</div><div class="notice"><b>Horario:</b> ${request.is_full_day ? 'Día completo' : esc(request.start_time) + ' a ' + esc(request.end_time)}</div><div class="notice"><b>Contacto del colaborador:</b> ${request.employee_phone ? esc(request.employee_phone) : 'No registrado'}<br><b>Medio de contacto:</b> ${esc(request.contact_method || 'No especificado')}${request.contact_other ? ' — ' + esc(request.contact_other) : ''}</div>${request.medical_attachment ? '<div class="notice"><b>Adjunto de cita médica:</b> <a href="' + esc(request.medical_attachment) + '" target="_blank" rel="noopener">📎 Ver / descargar documento adjunto</a></div>' : request.leave_type === 'Cita médica' ? '<div class="notice warning"><b>Adjunto de cita médica:</b> No se ha registrado ningún archivo adjunto.</div>' : ''}${auditHtml}<div class="signature-grid"><div class="signature-box"><b>Firma del colaborador</b><img alt="Firma del colaborador" src="${request.employee_signature}" style="display:block;width:100%;max-height:130px;object-fit:contain;background:#fff;border:1px solid #e3e9e4;margin-top:10px"></div><div class="signature-box"><b>Firma del capataz</b><img alt="Firma del capataz" src="${request.foreman_signature}" style="display:block;width:100%;max-height:130px;object-fit:contain;background:#fff;border:1px solid #e3e9e4;margin-top:10px"></div>${adminSignatureHtml}</div><div class="form-actions"><button id="print-admin-request" class="secondary-btn" type="button">📄 Imprimir / Guardar PDF</button></div>${decisionPanel}<div id="decision-message" class="form-message" role="status"></div></section>`;
  renderShell(detail);
  document.querySelector('#back-request-list').addEventListener('click', () => { currentAdminView = 'requests'; renderShell(); });
  document.querySelector('#print-admin-request').addEventListener('click', () => printRequestDocument(request, 'administrador'));
  if (!pending) return;
  const decide = async approved => {
    const notes = document.querySelector('#administrator-notes').value.trim();
    if (!approved && !notes && !confirm('¿Rechazar la solicitud sin agregar observaciones?')) return;
    if (approved && !confirm('¿Aprobar esta solicitud y enviarla a RR. HH. para revisión final?')) return;
    const buttons = ['#approve-request','#reject-request'].map(sel => document.querySelector(sel)); buttons.forEach(b => b.disabled = true);
    const patch = { status: approved ? 'pendiente_rrhh' : 'rechazada_administrador', administrator_decision_by: currentProfile.user_id, administrator_decision_at: new Date().toISOString(), administrator_notes: notes || null, administrator_signature: approved ? configuredAdminSignature : null };
    const { error } = await supabase.from('permit_requests').update(patch).eq('id', request.id).eq('administrator_id', currentProfile.user_id).eq('status', 'pendiente_administrador');
    if (error) { const message = document.querySelector('#decision-message'); message.textContent = 'No se pudo guardar la decisión: ' + error.message; message.classList.add('visible'); buttons.forEach(b => b.disabled = false); return; }
    await loadRequests();
  };
  document.querySelector('#approve-request').addEventListener('click', () => decide(true));
  document.querySelector('#reject-request').addEventListener('click', () => decide(false));
}

async function openUserAdmin() {
  const { data, error } = await supabase.from('permit_profiles')
    .select('user_id, employee_code, full_name, role, is_active').order('full_name');
  if (error) { renderShell('<div class="notice error">No se pudo cargar el directorio de accesos.</div>'); return; }
  const users = data || [];
  renderShell(`
    <section class="form-card">
      <div class="form-card-heading"><div><span class="eyebrow">SEGURIDAD Y ACCESOS</span><h2>Administrar usuarios y PIN</h2><p class="muted">Restablece el PIN y prepara una tarjeta con las nuevas credenciales.</p></div><button id="back-users" class="secondary-btn" type="button">← Volver</button></div>
      <div class="field"><label for="user-search">Buscar por código o nombre</label><input id="user-search" type="search" placeholder="Escribe para filtrar…" /></div>
      <div class="table-card"><div class="table-wrap"><table><thead><tr><th>Código</th><th>Nombre</th><th>Rol</th><th>Estado</th><th>Acción</th></tr></thead><tbody id="users-body"></tbody></table></div></div>
      <div id="reset-result" class="form-message" role="status"></div>
      <div id="pin-card-container"></div>
    </section>`);
  document.querySelector('#back-users').addEventListener('click', () => renderShell());
  const body = document.querySelector('#users-body');
  const draw = filter => {
    const q = filter.toLowerCase();
    body.innerHTML = users.filter(u => (u.employee_code + ' ' + u.full_name).toLowerCase().includes(q)).map(u => `
      <tr><td>${esc(u.employee_code || '—')}</td><td><b>${esc(u.full_name)}</b></td><td>${esc(roleNames[u.role] || u.role)}</td><td>${u.is_active ? 'Activo' : 'Inactivo'}</td><td><div class="heading-actions"><button class="secondary-btn reset-user" data-code="${esc(u.employee_code)}" type="button" ${u.is_active ? '' : 'disabled'}>Restablecer PIN</button><button class="secondary-btn trash-user" data-id="${u.user_id}" type="button" ${u.is_active ? '' : 'disabled'}>Papelera</button></div></td></tr>`).join('') || '<tr><td colspan="5" class="empty-state">No hay coincidencias.</td></tr>';
    body.querySelectorAll('.trash-user').forEach(button => button.addEventListener('click', () => moveToTrash('user', button.dataset.id, '¿Enviar este usuario a la papelera? Se desactivará su acceso y podrás restaurarlo después.').then(() => openUserAdmin())));
    body.querySelectorAll('.reset-user').forEach(button => button.addEventListener('click', async () => {
      const user = users.find(u => u.employee_code === button.dataset.code);
      const pin = String(10000000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 90000000));
      if (!confirm('Se cambiará el PIN de ' + button.dataset.code + '. El PIN anterior dejará de funcionar. ¿Continuar?')) return;
      button.disabled = true; button.textContent = 'Actualizando…';
      const status = document.querySelector('#reset-result');
      const cardContainer = document.querySelector('#pin-card-container');
      cardContainer.innerHTML = '';
      const { data: result, error: resetError } = await supabase.functions.invoke('permit-user-provision', { body: { action: 'reset_pin', employeeCode: button.dataset.code, pin } });
      if (resetError || !result?.ok) {
        status.textContent = result?.error || 'No se pudo restablecer el PIN.';
        status.classList.add('visible');
      } else {
        status.textContent = 'PIN actualizado correctamente. Entrega esta tarjeta al colaborador por un canal privado.';
        status.classList.add('visible');
        cardContainer.innerHTML = `
          <article class="table-card" style="margin-top:18px;max-width:520px;border:1px solid #d9e3dd;border-radius:16px;padding:24px;background:#fff;color:#173d35">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:12px">
              <div><div style="font-size:11px;letter-spacing:1.5px;font-weight:700;color:#668078">AGROINDUSTRIAS CAYO BLANCO</div><h3 style="margin:6px 0 0;font-size:20px">Tarjeta de acceso</h3><div style="font-size:12px;color:#718078">SOLICITUDES CB</div></div>
              <div style="width:42px;height:42px;border-radius:12px;background:#eaf1ed;display:grid;place-items:center;font-weight:800">CB</div>
            </div>
            <div style="margin-top:22px;border-top:1px solid #e5ebe7;padding-top:16px">
              <div style="font-size:11px;color:#718078;text-transform:uppercase">Colaborador</div><div style="font-size:17px;font-weight:700;margin-top:3px">${esc(user?.full_name || result.employeeCode)}</div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:14px">
                <div><div style="font-size:11px;color:#718078;text-transform:uppercase">Código</div><b>${esc(result.employeeCode)}</b></div>
                <div><div style="font-size:11px;color:#718078;text-transform:uppercase">Rol</div><b>${esc(roleNames[user?.role] || user?.role || 'Usuario')}</b></div>
              </div>
              <div style="margin-top:18px;padding:16px;border-radius:12px;background:#f1f5f2">
                <div style="font-size:11px;color:#718078;text-transform:uppercase;letter-spacing:1px">Nuevo PIN de acceso</div>
                <div style="font-size:30px;letter-spacing:5px;font-weight:800;margin-top:6px;font-variant-numeric:tabular-nums">${esc(result.pin)}</div>
              </div>
            </div>
            <p style="font-size:11px;color:#718078;margin:16px 0 0">Credencial personal y confidencial. No compartir con otras personas.</p>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:16px">
              <button id="print-pin-card" class="primary-btn compact" type="button">Imprimir / Guardar PDF</button>
              <button id="copy-pin-card" class="secondary-btn" type="button">Copiar PIN</button>
            </div>
          </article>`;
        document.querySelector('#print-pin-card').addEventListener('click', () => {
          const card = cardContainer.querySelector('article');
          const printWindow = window.open('', '_blank', 'width=760,height=650');
          if (!printWindow) { status.textContent = 'Permite las ventanas emergentes para imprimir o guardar la tarjeta en PDF.'; return; }
          printWindow.document.write('<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Tarjeta de acceso Solicitudes CB</title><style>body{font-family:Arial,sans-serif;padding:35px;color:#173d35}article{max-width:520px;margin:30px auto;border:1px solid #d9e3dd;border-radius:16px;padding:24px}button{display:none!important}</style></head><body>' + card.outerHTML + '</body></html>');
          printWindow.document.close(); printWindow.focus(); printWindow.print();
        });
        document.querySelector('#copy-pin-card').addEventListener('click', async () => {
          try { await navigator.clipboard.writeText(result.pin); status.textContent = 'PIN copiado.'; }
          catch { status.textContent = 'No se pudo copiar automáticamente. Puedes seleccionarlo en la tarjeta.'; }
        });
      }
      button.disabled = false; button.textContent = 'Restablecer PIN';
    }));
  };
  document.querySelector('#user-search').addEventListener('input', e => draw(e.target.value));
  draw('');
}

async function openEmployeeDirectory() {
  if (currentProfile?.role !== 'rrhh') return;
  renderShell(`
    <section class="form-card">
      <div class="form-card-heading"><div><span class="eyebrow">MAESTRO DE PERSONAL</span><h2>Directorio de colaboradores</h2><p class="muted">Importa el Excel de empleados activos para agregar o actualizar el directorio de Solicitudes CB.</p></div><button id="back-directory" class="secondary-btn" type="button">← Volver</button></div>
      <div class="notice warning">Se importarán Código, Nombre, Departamento, Puesto y Teléfono para facilitar el contacto sobre permisos. No se importarán identidad, cuentas bancarias, salarios ni otros datos personales. Los colaboradores que no aparezcan en el archivo no serán desactivados automáticamente.</div>
      <div class="field" style="margin-top:18px"><label for="employee-master-file">Archivo maestro de empleados (.xlsx o .xls)</label><input id="employee-master-file" type="file" accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" /></div>
      <div id="employee-import-summary" class="notice" style="display:none"></div>
      <div id="employee-import-preview"></div>
      <div class="form-actions"><button id="cancel-directory" class="secondary-btn" type="button">Cancelar</button><button id="import-employee-master" class="primary-btn" type="button" disabled>Actualizar directorio →</button></div>
    </section>`);
  document.querySelector('#back-directory').addEventListener('click', () => renderShell());
  document.querySelector('#cancel-directory').addEventListener('click', () => renderShell());
  const fileInput = document.querySelector('#employee-master-file');
  const preview = document.querySelector('#employee-import-preview');
  const summary = document.querySelector('#employee-import-summary');
  const importButton = document.querySelector('#import-employee-master');
  let parsed = [];
  fileInput.addEventListener('change', async () => {
    parsed = []; importButton.disabled = true; preview.innerHTML = ''; summary.style.display = 'none';
    const file = fileInput.files?.[0]; if (!file) return;
    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const sheetName = workbook.SheetNames.find(n => n.trim().toUpperCase() === 'RH_MAESTRO_EMPLEADOS') || workbook.SheetNames[0];
      const sheet = workbook.Sheets[sheetName];
      const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false });
      const norm = value => String(value ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
      const headerIndex = matrix.findIndex(row => {
        const cells = row.map(norm);
        return cells.some(v => ['codigo','codigo de empleado','cod empleado'].includes(v)) && cells.some(v => ['nombre','nombre completo'].includes(v));
      });
      if (headerIndex < 0) throw new Error('No se encontró una fila de encabezados con CODIGO y NOMBRE.');
      const headers = matrix[headerIndex].map(norm);
      const indexOf = names => headers.findIndex(h => names.includes(h));
      const ci=indexOf(['codigo','codigo de empleado','cod empleado']), ni=indexOf(['nombre','nombre completo']), di=indexOf(['departamento','depto']), ji=indexOf(['puesto','cargo']), pi=indexOf(['telefono','telefono celular','celular','movil']);
      if (ci < 0 || ni < 0) throw new Error('El archivo debe incluir las columnas CODIGO y NOMBRE.');
      const byCode = new Map(), invalid = [], duplicates = [];
      matrix.slice(headerIndex + 1).forEach((row, i) => {
        const code=String(row[ci] ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g,'');
        const name=String(row[ni] ?? '').trim();
        if (!code && !name) return;
        if (!/^[A-Z0-9]{6,16}$/.test(code) || name.length < 3) { invalid.push(headerIndex + i + 1); return; }
        if (byCode.has(code)) { duplicates.push(code); return; }
        byCode.set(code, { employee_code:code, display_name:name, department:di>=0 ? String(row[di] ?? '').trim() || null : null, job_title:ji>=0 ? String(row[ji] ?? '').trim() || null : null, employee_phone:pi>=0 ? String(row[pi] ?? '').trim().replace(/[^0-9+]/g,'') || null : null, is_active:true });
      });
      parsed=[...byCode.values()];
      if (!parsed.length) throw new Error('No se encontraron registros válidos para importar.');
      const sample=parsed.slice(0,8);
      summary.style.display='block'; summary.className='notice warning';
      summary.textContent=parsed.length+' colaboradores válidos · '+duplicates.length+' códigos repetidos omitidos · '+invalid.length+' filas inválidas omitidas. Hoja: '+sheetName+'.';
      preview.innerHTML='<div class="table-card"><div class="table-heading"><div><h3>Vista previa</h3><p class="muted">Se muestran hasta 8 registros; se procesarán todos los válidos.</p></div></div><div class="table-wrap"><table><thead><tr><th>Código</th><th>Nombre</th><th>Departamento</th><th>Puesto</th></tr></thead><tbody>'+sample.map(e=>'<tr><td>'+esc(e.employee_code)+'</td><td><b>'+esc(e.display_name)+'</b></td><td>'+esc(e.department||'—')+'</td><td>'+esc(e.job_title||'—')+'</td></tr>').join('')+'</tbody></table></div></div>';
      importButton.disabled=false;
    } catch (error) {
      summary.style.display='block'; summary.className='notice error'; summary.textContent=error.message || 'No se pudo leer el Excel.';
    }
  });
  importButton.addEventListener('click', async () => {
    if (!parsed.length || currentProfile?.role !== 'rrhh') return;
    if (!confirm('Se agregarán los colaboradores nuevos y se actualizarán los existentes. No se eliminarán usuarios ni se cambiarán PIN o roles. ¿Continuar?')) return;
    importButton.disabled=true; importButton.textContent='Actualizando…';
    summary.style.display='block'; summary.className='notice'; summary.textContent='Guardando '+parsed.length+' registros. No cierres esta ventana.';
    const codes=parsed.map(e=>e.employee_code);
    const {data:existing,error:readError}=await supabase.from('employee_directory').select('employee_code').in('employee_code',codes);
    if (readError) {
      summary.className='notice error'; summary.textContent='No se pudo verificar el directorio existente. '+readError.message;
      importButton.disabled=false; importButton.textContent='Reintentar →'; return;
    }
    const existingCodes=new Set((existing||[]).map(e=>e.employee_code));
    const {error:saveError}=await supabase.from('employee_directory').upsert(parsed,{onConflict:'employee_code'});
    if (saveError) {
      summary.className='notice error'; summary.textContent='No se pudo actualizar el directorio. '+saveError.message;
      importButton.disabled=false; importButton.textContent='Reintentar →'; return;
    }
    const added=parsed.filter(e=>!existingCodes.has(e.employee_code)).length;
    const updated=parsed.length-added;
    summary.className='notice success';
    summary.textContent='Directorio actualizado correctamente. Nuevos: '+added+'. Actualizados: '+updated+'. Total procesado: '+parsed.length+'. Los registros no incluidos en el Excel permanecen sin cambios.';
    preview.innerHTML='<div class="notice success">El directorio ya está disponible para las solicitudes de colaboradores.</div>';
    importButton.textContent='Actualización completada';
  });
}

function openUserForm() {
  renderShell(`
    <section class="form-card">
      <div class="form-card-heading"><div><span class="eyebrow">ADMINISTRACIÓN DE ACCESOS</span><h2>Carga masiva de usuarios</h2><p class="muted">Sube un CSV exportado desde Excel para crear varios accesos.</p></div><button id="back-dashboard" class="secondary-btn" type="button">← Volver</button></div>
      <div class="notice warning">Columnas requeridas: codigo,nombre,rol,pin. Roles: Capataz, Administrador o RRHH. Cada PIN debe tener exactamente 8 dígitos.</div>
      <div class="form-card" style="margin-top:16px"><h3>Seleccionar archivo CSV</h3><p class="muted">En Excel: Archivo → Guardar como → CSV UTF-8. Encabezados: codigo,nombre,rol.</p><input id="bulk-file" type="file" accept=".csv,text/csv" /><div id="bulk-preview" class="muted" style="margin-top:12px">Aún no has seleccionado un archivo.</div><div id="bulk-message" class="form-message" role="status"></div><div class="form-actions"><button id="cancel-bulk" type="button" class="secondary-btn">Cancelar</button><button id="upload-bulk" type="button" class="primary-btn" disabled>Crear usuarios →</button></div></div><div id="bulk-results"></div>
    </section>`);
  document.querySelector('#back-dashboard').addEventListener('click', () => renderShell());
  document.querySelector('#cancel-bulk').addEventListener('click', () => renderShell());
  let parsedUsers = [];
  document.querySelector('#bulk-file').addEventListener('change', async event => {
    parsedUsers = []; document.querySelector('#upload-bulk').disabled = true;
    const file = event.target.files?.[0]; if (!file) return;
    const raw = (await file.text()).replace(/^\uFEFF/, '').trim();
    const lines = raw.split(/\r\n|\n|\r/).filter(line => line.trim().length > 0);
    if (lines.length < 2) {
      document.querySelector('#bulk-preview').textContent = 'El archivo solo contiene encabezados o está vacío. Selecciona el CSV descargado de Solicitudes CB.';
      return;
    }
    const delimiter = lines[0].includes(';') ? ';' : (lines[0].includes('\t') ? '\t' : ',');
    const parseLine = line => {
      const cells = []; let value = '', quoted = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"' && line[i + 1] === '"' && quoted) { value += '"'; i++; }
        else if (ch === '"') quoted = !quoted;
        else if (ch === delimiter && !quoted) { cells.push(value.trim()); value = ''; }
        else value += ch;
      }
      cells.push(value.trim());
      return cells;
    };
    const headers = parseLine(lines.shift()).map(v => v.replace(/^\uFEFF/, '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim());
    const rows = lines.map(parseLine);
    const col = aliases => headers.findIndex(h => aliases.includes(h));
    const ci=col(['codigo','codigo de empleado','employee_code']), ni=col(['nombre','nombre completo','full_name']), ri=col(['rol','categoria','role']), pi=col(['pin']);
    if ([ci,ni,ri,pi].some(x => x < 0)) {
      document.querySelector('#bulk-preview').textContent = 'No se reconocieron las columnas. Se detectó: ' + headers.join(', ') + '. Se requieren codigo,nombre,rol,pin.';
      return;
    }
    const roles={capataz:'capataz',administrador:'administrador',rrhh:'rrhh','recursos humanos':'rrhh'}, seen=new Set();
    for (const row of rows) {
      const employeeCode=String(row[ci]||'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'');
      const fullName=String(row[ni]||'').trim(), role=roles[String(row[ri]||'').trim().toLowerCase()], pin=String(row[pi]||'').trim();
      if (!/^[A-Z0-9]{6,16}$/.test(employeeCode)||fullName.length<3||!role||!/^[0-9]{8}$/.test(pin)||seen.has(employeeCode)) continue;
      seen.add(employeeCode);
      parsedUsers.push({employeeCode,fullName,role,pin});
    }
    document.querySelector('#bulk-preview').textContent=parsedUsers.length+' usuarios válidos listos para procesar.';
    document.querySelector('#upload-bulk').disabled=!parsedUsers.length;
  });
  document.querySelector('#upload-bulk').addEventListener('click', async () => {
    if (!parsedUsers.length) return;
    const button=document.querySelector('#upload-bulk'), msg=document.querySelector('#bulk-message');
    button.disabled=true; button.textContent='Creando accesos…'; msg.textContent='Procesando usuarios. No cierres esta ventana.'; msg.classList.add('visible');
    const {data,error}=await supabase.functions.invoke('permit-user-provision',{body:{action:'bulk_create',users:parsedUsers}});
    if(error||!data?.ok){msg.textContent=data?.error||'No se pudo completar la carga.';button.disabled=false;button.textContent='Reintentar →';return;}
    const created=data.created||[], skipped=data.skipped||[];
    document.querySelector('#bulk-results').innerHTML=`<div class="notice success"><b>Proceso finalizado.</b> Creados: ${created.length}. Omitidos o con error: ${skipped.length}.</div>${created.length?`<div class="table-card"><h3>Credenciales generadas — guardar ahora</h3><p class="muted">Entrega cada PIN individualmente por un canal privado.</p><div class="table-wrap"><table><thead><tr><th>Código</th><th>Nombre</th><th>Rol</th><th>PIN</th></tr></thead><tbody>${created.map(u=>`<tr><td>${esc(u.employeeCode)}</td><td>${esc(u.fullName)}</td><td>${esc(roleNames[u.role]||u.role)}</td><td><b>${esc(u.pin)}</b></td></tr>`).join('')}</tbody></table></div><button id="download-pins" class="secondary-btn" type="button">Descargar credenciales CSV</button></div>`:''}${skipped.length?`<div class="notice warning"><b>Omitidos / errores:</b><ul>${skipped.map(u=>`<li>${esc(u.employeeCode)} — ${esc(u.reason)}</li>`).join('')}</ul></div>`:''}`;
    if(created.length) document.querySelector('#download-pins').addEventListener('click',()=>{
      const csv=['codigo,nombre,rol,pin_temporal',...created.map(u=>[u.employeeCode,u.fullName,u.role,u.pin].map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(','))].join('\\n');
      const blob=new Blob([csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='credenciales-solicitudes-cb.csv';link.click();URL.revokeObjectURL(url);
    });
    msg.textContent='Carga completada. Guarda las credenciales antes de salir.';button.textContent='Carga completada';
  });
}

async function openRequestForm() {
  const [employeeResult, adminResult] = await Promise.all([
    supabase.from('employee_directory').select('employee_code, display_name, department, job_title, employee_phone').eq('is_active', true).order('display_name').limit(2000),
    supabase.from('permit_profiles').select('user_id, full_name').eq('role', 'administrador').eq('is_active', true).order('full_name')
  ]);
  employees = employeeResult.data ?? [];
  administrators = adminResult.data ?? [];
  const employeeOptions = employees.map(e => `<option value="${esc(e.employee_code)}" data-search="${esc((e.display_name+' '+e.employee_code+' '+(e.department||'')+' '+(e.job_title||'')).toLowerCase())}">${esc(e.display_name)}</option>`).join('');
  const adminOptions = administrators.map(a => `<option value="${esc(a.user_id)}">${esc(a.full_name)}</option>`).join('');
  renderShell(`
    <section class="form-card request-form-card">
      <div class="form-card-heading"><div><span class="eyebrow">CAPATAZ · REGISTRO DE PERMISO</span><h2>Solicitud de permiso del colaborador</h2><p class="muted">Completa este formulario en nombre del colaborador. Sus datos se cargarán desde el directorio de personal.</p></div><button id="back-dashboard" class="secondary-btn" type="button">← Volver</button></div>
      ${!employees.length ? '<div class="notice warning">El directorio de colaboradores no tiene registros activos o no está disponible. RR. HH. debe cargarlo antes de registrar solicitudes.</div>' : ''}
      ${!administrators.length ? '<div class="notice warning">No hay administradores activos configurados. RR. HH. debe habilitar al menos uno antes de enviar solicitudes.</div>' : ''}
      <form id="request-form" class="request-form">
        <div class="request-intro"><div><b>Solicitud de permiso</b><small>Completa los datos requeridos.</small></div><span class="required-note">* Obligatorio</span></div>
        <div class="form-section-title"><span>01</span><div><b>Información básica</b><small>Identifica al colaborador y verifica sus datos antes de continuar.</small></div></div>
        <div class="form-grid">
          <div class="field full"><label for="employee-search">Buscar colaborador</label><input id="employee-search" type="search" placeholder="Escribe nombre, código, finca o puesto…" autocomplete="off" ${!employees.length?'disabled':''}><small>Escribe para filtrar el directorio y luego selecciona al colaborador.</small></div>
          <div class="field full"><label for="employee">Nombre del colaborador *</label><select id="employee" name="employee" required ${!employees.length?'disabled':''}><option value="">Selecciona un colaborador…</option>${employeeOptions}</select></div>
          <div class="field"><label for="job-title">Puesto</label><input id="job-title" type="text" readonly placeholder="Se completa automáticamente"></div>
          <div class="field"><label for="department">Finca / departamento</label><input id="department" type="text" readonly placeholder="Se completa automáticamente"></div>
          <div class="field"><label for="foreman-name">Nombre del capataz</label><input id="foreman-name" type="text" value="${esc(currentProfile.full_name||'')}" readonly></div>
          <div class="field"><label for="administrator">Administrador responsable *</label><select id="administrator" name="administrator" required ${!administrators.length?'disabled':''}><option value="">Seleccionar administrador…</option>${adminOptions}</select></div>
          <div class="field"><label for="employee-phone">Teléfono del colaborador *</label><input id="employee-phone" name="employee_phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="Se carga desde el archivo maestro" pattern="(?:\\+?504)?[0-9\\s-]{8,14}" maxlength="16" required><small>Se completa desde el archivo maestro. Puedes modificarlo si el colaborador desea recibir avisos en otro número.</small></div>
        </div>
        <div class="form-section-title"><span>02</span><div><b>Motivo y detalle del permiso</b><small>Selecciona la razón y explica claramente la solicitud.</small></div></div>
        <div class="form-grid">
          <div class="field full"><label for="leave-type">¿Cuál es la razón de su permiso? *</label><select id="leave-type" name="leave_type" required><option value="">Seleccionar motivo…</option><option>Asuntos personales</option><option>Vacaciones</option><option>Salida por trámites de la empresa (retiro de tarjeta de débito, antecedentes, afiliación al IHSS)</option><option>Emergencia familiar</option><option>Día compensatorio</option><option>Cita médica</option><option>Pase de salida por tiempo compensatorio</option><option>Pase de salida por asuntos personales</option><option>Baja producción en campo</option></select></div>
          <div class="field full"><label for="reason">Detalle muy bien la razón del permiso *</label><textarea id="reason" name="reason" rows="4" minlength="5" maxlength="1500" placeholder="Explica brevemente qué necesita, por qué y cualquier dato importante…" required></textarea></div>
          <div class="field full" id="medical-attachment-field" hidden><label for="medical-attachment">Documento de respaldo</label><input id="medical-attachment" type="file" accept="image/*,.pdf,application/pdf"><small>Adjunto opcional. Formatos: imagen o PDF. Tamaño máximo: 2 MB.</small></div>
        </div>
        <div class="form-section-title"><span>03</span><div><b>Periodo del permiso</b><small>Indica cuándo inicia y cuánto tiempo necesita.</small></div></div>
        <div class="form-grid">
          <div class="field"><label for="start-date">Fecha de inicio *</label><input id="start-date" name="start_date" type="date" required></div>
          <div class="field"><label for="permission-days">Días completos *</label><input id="permission-days" name="permission_days" type="number" min="0" max="30" step="0.5" value="0" required></div>
          <div class="field"><label for="permission-hours">Horas solicitadas *</label><input id="permission-hours" name="permission_hours" type="number" min="0" max="8" step="0.5" value="0" required></div>
          <div class="field"><label for="end-date">Fecha final calculada</label><input id="end-date" name="end_date" type="date" readonly required><small>Se completa automáticamente.</small></div>
          <div class="field"><label for="start-time">Hora de inicio</label><input id="start-time" name="start_time" type="time" value="07:00" required></div>
          <div class="field"><label for="departure-time">Hora de salida</label><input id="departure-time" name="departure_time" type="time"><small>Solo si corresponde a un pase de salida.</small></div>
        </div>
        <div class="form-section-title"><span>04</span><div><b>Medio de contacto durante la ausencia</b><small>¿Cómo podemos comunicarnos contigo en caso de urgencia?</small></div></div>
        <div class="form-grid">
          <div class="field full"><label for="contact-method">Método preferido de comunicación *</label><select id="contact-method" name="contact_method" required><option value="">Seleccionar método…</option><option>Llamada normal</option><option>Mensaje de texto normal</option><option>Llamada por WhatsApp</option><option>Mensaje por WhatsApp</option><option>Otros</option></select></div>
          <div class="field full" id="contact-other-field" hidden><label for="contact-other">Especifique otro medio de contacto *</label><input id="contact-other" name="contact_other" type="text" maxlength="120" placeholder="Indica cómo podemos contactarte"></div>
        </div>
        <div class="form-section-title"><span>05</span><div><b>Firmas de conformidad</b><small>Se requieren ambas firmas para confirmar la información presentada.</small></div></div>
        <div class="signature-grid">
          <div class="signature-box"><div class="signature-head"><b>Firma del colaborador *</b><button type="button" class="clear-sign" data-clear="employee-signature">Limpiar</button></div><canvas id="employee-signature" width="720" height="190" aria-label="Firma del colaborador"></canvas><small>Firma en el recuadro para confirmar que la información es correcta.</small></div>
          <div class="signature-box"><div class="signature-head"><b>Firma del capataz *</b><button type="button" class="clear-sign" data-clear="foreman-signature">Limpiar</button></div><canvas id="foreman-signature" width="720" height="190" aria-label="Firma del capataz"></canvas><small>Firma del capataz a cargo de la solicitud.</small></div>
        </div>
        <div id="request-message" class="form-message" role="alert"></div>
        <div class="form-actions"><button id="cancel-request" type="button" class="secondary-btn">Cancelar</button><button id="submit-request" type="submit" class="primary-btn" ${!employees.length||!administrators.length?'disabled':''}>Enviar a administrador →</button></div>
      </form>
    </section>`);
  // En modo de creación se deja únicamente el formulario, sin resumen ni bandeja detrás.
  document.querySelector('.welcome-row')?.remove();
  document.querySelector('.stats-grid')?.remove();
  document.querySelector('.main-content > .table-card')?.remove();
  document.querySelector('#back-dashboard').addEventListener('click',()=>renderShell());
  document.querySelector('#cancel-request').addEventListener('click',()=>renderShell());
  const employeeSelect=document.querySelector('#employee'), search=document.querySelector('#employee-search');
  search.addEventListener('input',()=>{
    const term=search.value.trim().toLowerCase();
    const matches=employees.filter(e=>(e.display_name+' '+e.employee_code+' '+(e.department||'')+' '+(e.job_title||'')).toLowerCase().includes(term));
    employeeSelect.innerHTML='<option value="">'+(term?'Selecciona entre '+matches.length+' coincidencias…':'Selecciona un colaborador…')+'</option>'+matches.map(e=>`<option value="${esc(e.employee_code)}">${esc(e.display_name)}</option>`).join('');
    if(!matches.length&&term) employeeSelect.innerHTML='<option value="">No se encontraron colaboradores</option>';
  });
  employeeSelect.addEventListener('change',()=>{
    const e=employees.find(item=>item.employee_code===employeeSelect.value);
    document.querySelector('#department').value=e?.department||'';
    document.querySelector('#job-title').value=e?.job_title||'';
    document.querySelector('#employee-phone').value=e?.employee_phone||'';
    if(e) search.value=e.display_name;
  });
  const startDateInput=document.querySelector('#start-date'),endDateInput=document.querySelector('#end-date'),daysInput=document.querySelector('#permission-days'),hoursInput=document.querySelector('#permission-hours');
  const updateEndDate=()=>{
    const startValue=startDateInput.value,daysValue=Number(daysInput.value||0);
    if(!startValue){endDateInput.value='';return;}
    const startDay=new Date(startValue+'T12:00:00');
    const calendarDays=daysValue>0?Math.max(1,Math.ceil(daysValue)):1;
    startDay.setDate(startDay.getDate()+calendarDays-1);
    endDateInput.value=[startDay.getFullYear(),String(startDay.getMonth()+1).padStart(2,'0'),String(startDay.getDate()).padStart(2,'0')].join('-');
  };
  startDateInput.addEventListener('change',updateEndDate);
  daysInput.addEventListener('input',updateEndDate);
  hoursInput.addEventListener('input',()=>{if(Number(daysInput.value||0)===0)updateEndDate();});
  updateEndDate();
  const reasonSelect=document.querySelector('#leave-type'),medicalField=document.querySelector('#medical-attachment-field');
  reasonSelect.addEventListener('change',()=>{medicalField.hidden=reasonSelect.value!=='Cita médica';if(medicalField.hidden)document.querySelector('#medical-attachment').value='';});
  const contact=document.querySelector('#contact-method'),otherField=document.querySelector('#contact-other-field'),otherInput=document.querySelector('#contact-other');
  contact.addEventListener('change',()=>{otherField.hidden=contact.value!=='Otros';otherInput.required=contact.value==='Otros';if(otherField.hidden)otherInput.value='';});
  const pads={'employee-signature':createSignaturePad(document.querySelector('#employee-signature')),'foreman-signature':createSignaturePad(document.querySelector('#foreman-signature'))};
  document.querySelectorAll('.clear-sign').forEach(button=>button.addEventListener('click',()=>pads[button.dataset.clear]?.clear()));
  document.querySelector('#request-form').addEventListener('submit',event=>submitRequest(event,pads));
}

function createSignaturePad(canvas) {
  const ctx = canvas.getContext('2d');
  ctx.strokeStyle = '#173d35'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  let drawing = false, signed = false;
  const point = event => {
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * canvas.width / rect.width, y: (event.clientY - rect.top) * canvas.height / rect.height };
  };
  canvas.addEventListener('pointerdown', event => {
    drawing = true; canvas.setPointerCapture(event.pointerId);
    const p = point(event); ctx.beginPath(); ctx.moveTo(p.x, p.y);
  });
  canvas.addEventListener('pointermove', event => {
    if (!drawing) return;
    const p = point(event); ctx.lineTo(p.x, p.y); ctx.stroke(); signed = true;
  });
  const stop = () => { drawing = false; };
  canvas.addEventListener('pointerup', stop); canvas.addEventListener('pointercancel', stop); canvas.addEventListener('pointerleave', stop);
  return {
    hasSignature: () => signed,
    data: () => signed ? canvas.toDataURL('image/png') : '',
    clear: () => { ctx.clearRect(0, 0, canvas.width, canvas.height); signed = false; }
  };
}

async function readMedicalAttachment() {
  const file=document.querySelector('#medical-attachment')?.files?.[0];
  if(!file)return null;
  if(file.size>2*1024*1024)throw new Error('El adjunto médico supera 2 MB.');
  return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error('No se pudo leer el archivo adjunto.'));reader.readAsDataURL(file);});
}

async function submitRequest(event, pads) {
  event.preventDefault();
  const form=event.currentTarget,message=document.querySelector('#request-message'),button=document.querySelector('#submit-request');
  const values=new FormData(form),employee=employees.find(e=>e.employee_code===values.get('employee'));
  const start=String(values.get('start_date')||''),end=String(values.get('end_date')||'');
  const days=Number(values.get('permission_days')||0),hours=Number(values.get('permission_hours')||0);
  const showError=text=>{message.textContent=text;message.classList.add('visible');};
  if(!employee)return showError('Selecciona un colaborador válido.');
  if(!values.get('administrator'))return showError('Selecciona al administrador responsable.');
  const phoneDigits=String(values.get('employee_phone')||'').replace(/\D/g,'');
  if(!/^(?:504)?[0-9]{8}$/.test(phoneDigits))return showError('Ingresa un teléfono válido de Honduras: 8 dígitos, con o sin código +504.');
  if(!start||!end||end<start)return showError('Revisa el periodo: la fecha final no puede ser anterior a la inicial.');
  if(days<0||days>30||hours<0||hours>8)return showError('La cantidad debe estar entre 0 y 30 días, y entre 0 y 8 horas.');
  if(days===0&&hours===0)return showError('Indica al menos un día completo o una hora de permiso.');
  if(!pads['employee-signature'].hasSignature()||!pads['foreman-signature'].hasSignature())return showError('Se necesitan las dos firmas antes de enviar la solicitud.');
  const medicalFile=document.querySelector('#medical-attachment')?.files?.[0];
  if(medicalFile&&medicalFile.size>2*1024*1024)return showError('El adjunto médico no puede superar 2 MB.');
  if(values.get('contact_method')==='Otros'&&!String(values.get('contact_other')||'').trim())return showError('Especifica el medio de contacto alternativo.');
  button.disabled=true;button.textContent='Enviando…';
  const payload={
    employee_code:employee.employee_code,employee_name_snapshot:employee.display_name,employee_department:employee.department||null,
    employee_phone:phoneDigits.length===11?phoneDigits:'504'+phoneDigits,
    foreman_name:currentProfile.full_name||null,
    permission_days:days,permission_hours:hours,departure_time:values.get('departure_time')||null,
    contact_method:values.get('contact_method'),contact_other:values.get('contact_other')||null,
    created_by:currentProfile.user_id,administrator_id:values.get('administrator'),
    leave_type:values.get('leave_type'),reason:String(values.get('reason')||'').trim(),
    start_date:start,end_date:end,start_time:values.get('start_time')||'07:00',end_time:null,is_full_day:hours===0,
    employee_signature:pads['employee-signature'].data(),foreman_signature:pads['foreman-signature'].data(),
    status:'pendiente_administrador'
  };
  let error=null;
  try{payload.medical_attachment=await readMedicalAttachment();({error}=await supabase.from('permit_requests').insert(payload));}
  catch(uploadError){error=uploadError;}
  if(error){button.disabled=false;button.textContent='Enviar a administrador →';showError(error.code==='23505' ? error.message : 'No se pudo guardar la solicitud. Verifica los datos y permisos de acceso; si continúa, consulta con soporte.');return;}
  await loadRequests();
}

supabase.auth.onAuthStateChange((_event, session) => {
  if (!session && currentProfile) { currentProfile = null; renderLogin(); }
});
const { data: { session } } = await supabase.auth.getSession();
if (session) await loadProfile(); else renderLogin();
