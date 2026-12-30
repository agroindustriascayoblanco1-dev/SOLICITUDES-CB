import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { storageKey: 'solicitudes-cb-session', autoRefreshToken: true, persistSession: true, detectSessionInUrl: false }
});
const app = document.querySelector('#app');
let currentProfile = null;
let currentRequests = [];
let employees = [];
let administrators = [];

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
  if (!/^[A-Z0-9]{6,16}$/.test(employeeCode) || !/^\\d{8}$/.test(pin)) {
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
        <section class="table-card"><div class="table-heading"><div><h3>Solicitudes recientes</h3><p class="muted">Últimos registros disponibles para tu perfil.</p></div><div class="heading-actions">${p.role === 'capataz' ? '<button id="new-request" class="primary-btn compact" type="button">＋ Nueva solicitud</button>' : ''}${p.role === 'rrhh' ? '<button id="manage-users" class="primary-btn compact" type="button">＋ Crear acceso</button>' : ''}<button id="refresh" class="secondary-btn" type="button">↻ Actualizar</button></div></div>
          <div class="table-wrap"><table><thead><tr><th>N.º</th><th>Colaborador</th><th>Tipo</th><th>Periodo</th><th>Estado</th></tr></thead><tbody>${currentRequests.length ? currentRequests.map(r => `<tr><td class="request-no">#${esc(r.request_number)}</td><td><b>${esc(r.employee_name_snapshot)}</b></td><td>${esc(r.leave_type)}</td><td>${dateFmt(r.start_date)}${r.end_date && r.end_date !== r.start_date ? ' – ' + dateFmt(r.end_date) : ''}</td><td><span class="status status-${r.status.startsWith('aprobada') ? 'approved' : r.status.startsWith('rechazada') ? 'rejected' : 'pending'}">${statusNames[r.status] || esc(r.status)}</span></td></tr>`).join('') : '<tr><td colspan="5" class="empty-state">Todavía no hay solicitudes visibles.</td></tr>'}</tbody></table></div>
        </section>
        <footer class="footer">SOLICITUDES CB <span>·</span> Agroindustrias Cayo Blanco</footer>
      </main>
    </div>`;
  document.querySelector('#logout').addEventListener('click', async () => { await supabase.auth.signOut(); currentProfile = null; currentRequests = []; renderLogin(); });
  document.querySelector('#refresh').addEventListener('click', loadRequests);
  document.querySelector('#new-request')?.addEventListener('click', openRequestForm);
  document.querySelector('#manage-users')?.addEventListener('click', openUserForm);
}

function openUserForm() {
  renderShell(`
    <section class="form-card">
      <div class="form-card-heading"><div><span class="eyebrow">ADMINISTRACIÓN DE ACCESOS</span><h2>Crear usuario</h2><p class="muted">Usa el mismo código de empleado. El PIN será individual y tendrá 8 dígitos.</p></div><button id="back-dashboard" class="secondary-btn" type="button">← Volver</button></div>
      <form id="user-form" class="request-form">
        <div class="form-grid">
          <div class="field"><label for="user-code">Código de empleado *</label><input id="user-code" name="employeeCode" maxlength="16" autocomplete="off" required /></div>
          <div class="field"><label for="user-name">Nombre completo *</label><input id="user-name" name="fullName" maxlength="160" required /></div>
          <div class="field"><label for="user-role">Rol *</label><select id="user-role" name="role" required><option value="capataz">Capataz</option><option value="administrador">Administrador</option><option value="rrhh">Recursos Humanos</option></select></div>
          <div class="field"><label for="user-pin">PIN inicial (8 dígitos) *</label><div class="pin-row"><input id="user-pin" name="pin" type="text" inputmode="numeric" pattern="[0-9]{8}" maxlength="8" autocomplete="new-password" required /><button id="generate-pin" type="button" class="secondary-btn">Generar PIN</button></div></div>
        </div>
        <div class="notice warning">Entrega el PIN directamente al usuario por un canal privado. No lo compartas en grupos.</div>
        <div id="user-message" class="form-message" role="alert"></div>
        <div class="form-actions"><button id="cancel-user" type="button" class="secondary-btn">Cancelar</button><button id="create-user" type="submit" class="primary-btn">Crear acceso →</button></div>
      </form>
    </section>`);
  document.querySelector('#back-dashboard').addEventListener('click', () => renderShell());
  document.querySelector('#cancel-user').addEventListener('click', () => renderShell());
  document.querySelector('#generate-pin').addEventListener('click', () => {
    const bytes = crypto.getRandomValues(new Uint32Array(1));
    document.querySelector('#user-pin').value = String(10000000 + (bytes[0] % 90000000));
  });
  document.querySelector('#user-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const button = document.querySelector('#create-user');
    const message = document.querySelector('#user-message');
    const payload = {
      employeeCode: String(form.get('employeeCode') || '').trim().toUpperCase(),
      fullName: String(form.get('fullName') || '').trim(),
      role: String(form.get('role') || ''),
      pin: String(form.get('pin') || '')
    };
    if (!/^[A-Z0-9]{6,16}$/.test(payload.employeeCode) || payload.fullName.length < 3 || !/^\\d{8}$/.test(payload.pin)) {
      message.textContent = 'Verifica el código, nombre y PIN de 8 dígitos.';
      message.classList.add('visible');
      return;
    }
    button.disabled = true; button.textContent = 'Creando…';
    const { data, error } = await supabase.functions.invoke('permit-user-provision', { body: payload });
    if (error || !data?.ok) {
      message.textContent = data?.error || 'No se pudo crear el acceso. Inténtalo nuevamente.';
      message.classList.add('visible');
      button.disabled = false; button.textContent = 'Crear acceso →';
      return;
    }
    message.textContent = `Acceso creado para ${data.fullName} (${data.employeeCode}). Entrega el PIN de forma privada.`;
    message.classList.add('visible');
    event.currentTarget.reset();
    button.disabled = false; button.textContent = 'Crear acceso →';
  });
}

async function openRequestForm() {
  const [employeeResult, adminResult] = await Promise.all([
    supabase.from('employee_directory').select('employee_code, display_name, department, job_title').eq('is_active', true).order('display_name').limit(2000),
    supabase.from('permit_profiles').select('user_id, full_name').eq('role', 'administrador').eq('is_active', true).order('full_name')
  ]);
  employees = employeeResult.data ?? [];
  administrators = adminResult.data ?? [];
  const employeeOptions = employees.map(e => `<option value="${esc(e.employee_code)}">${esc(e.display_name)} · ${esc(e.department || 'Sin departamento')}</option>`).join('');
  const adminOptions = administrators.map(a => `<option value="${esc(a.user_id)}">${esc(a.full_name)}</option>`).join('');
  renderShell(`
    <section class="form-card">
      <div class="form-card-heading"><div><span class="eyebrow">NUEVO REGISTRO</span><h2>Solicitud de permiso</h2><p class="muted">Completa la información y recoge las dos firmas para enviar a revisión.</p></div><button id="back-dashboard" class="secondary-btn" type="button">← Volver</button></div>
      ${!employees.length ? '<div class="notice warning">El directorio de colaboradores todavía no tiene registros activos o no está disponible para este perfil. RR. HH. debe cargar el directorio antes de registrar solicitudes.</div>' : ''}
      ${!administrators.length ? '<div class="notice warning">No hay administradores activos configurados en Solicitudes CB. RR. HH. debe habilitar al menos uno antes de enviar solicitudes.</div>' : ''}
      <form id="request-form" class="request-form">
        <div class="form-section-title"><span>01</span><div><b>Información del colaborador</b><small>Selecciona a la persona para quien se registra el permiso.</small></div></div>
        <div class="form-grid">
          <div class="field full"><label for="employee">Colaborador *</label><select id="employee" name="employee" required ${!employees.length ? 'disabled' : ''}><option value="">Seleccionar colaborador…</option>${employeeOptions}</select></div>
          <div class="field"><label for="department">Departamento / finca</label><input id="department" type="text" readonly placeholder="Se completa al seleccionar" /></div>
          <div class="field"><label for="job-title">Puesto</label><input id="job-title" type="text" readonly placeholder="Se completa al seleccionar" /></div>
        </div>
        <div class="form-section-title"><span>02</span><div><b>Detalle del permiso</b><small>Indica el tipo, motivo y periodo solicitado.</small></div></div>
        <div class="form-grid">
          <div class="field"><label for="leave-type">Tipo de permiso *</label><select id="leave-type" name="leave_type" required><option value="">Seleccionar tipo…</option><option>Personal</option><option>Médico</option><option>Vacaciones</option><option>Otro</option></select></div>
          <div class="field"><label for="administrator">Administrador responsable *</label><select id="administrator" name="administrator" required ${!administrators.length ? 'disabled' : ''}><option value="">Seleccionar administrador…</option>${adminOptions}</select></div>
          <div class="field"><label for="start-date">Fecha de inicio *</label><input id="start-date" name="start_date" type="date" required /></div>
          <div class="field"><label for="end-date">Fecha final *</label><input id="end-date" name="end_date" type="date" required /></div>
          <div class="field full"><label for="reason">Motivo / descripción *</label><textarea id="reason" name="reason" rows="3" minlength="5" maxlength="1000" placeholder="Describe brevemente el motivo de la solicitud…" required></textarea></div>
          <div class="field full time-toggle"><label><input id="full-day" type="checkbox" checked /> Solicitud por día completo</label></div>
          <div class="field time-field"><label for="start-time">Hora de inicio</label><input id="start-time" name="start_time" type="time" disabled /></div>
          <div class="field time-field"><label for="end-time">Hora final</label><input id="end-time" name="end_time" type="time" disabled /></div>
        </div>
        <div class="form-section-title"><span>03</span><div><b>Firmas de conformidad</b><small>Ambas personas deben firmar en el recuadro correspondiente.</small></div></div>
        <div class="signature-grid">
          <div class="signature-box"><div class="signature-head"><b>Firma del colaborador</b><button type="button" class="clear-sign" data-clear="employee-signature">Limpiar</button></div><canvas id="employee-signature" width="720" height="190" aria-label="Firma del colaborador"></canvas><small>Firma realizada por el colaborador en este dispositivo.</small></div>
          <div class="signature-box"><div class="signature-head"><b>Firma del capataz</b><button type="button" class="clear-sign" data-clear="foreman-signature">Limpiar</button></div><canvas id="foreman-signature" width="720" height="190" aria-label="Firma del capataz"></canvas><small>Firma realizada por el capataz responsable del registro.</small></div>
        </div>
        <div id="request-message" class="form-message" role="alert"></div>
        <div class="form-actions"><button id="cancel-request" type="button" class="secondary-btn">Cancelar</button><button id="submit-request" type="submit" class="primary-btn" ${!employees.length || !administrators.length ? 'disabled' : ''}>Enviar a administrador <span>→</span></button></div>
      </form>
    </section>`);
  document.querySelector('#back-dashboard').addEventListener('click', () => renderShell());
  document.querySelector('#cancel-request').addEventListener('click', () => renderShell());
  const employeeSelect = document.querySelector('#employee');
  employeeSelect.addEventListener('change', () => {
    const e = employees.find(item => item.employee_code === employeeSelect.value);
    document.querySelector('#department').value = e?.department || '';
    document.querySelector('#job-title').value = e?.job_title || '';
  });
  const fullDay = document.querySelector('#full-day');
  fullDay.addEventListener('change', () => {
    document.querySelectorAll('.time-field input').forEach(input => { input.disabled = fullDay.checked; input.required = !fullDay.checked; });
  });
  document.querySelectorAll('.clear-sign').forEach(button => button.addEventListener('click', () => signaturePads[button.dataset.clear]?.clear()));
  const signaturePads = {
    'employee-signature': createSignaturePad(document.querySelector('#employee-signature')),
    'foreman-signature': createSignaturePad(document.querySelector('#foreman-signature'))
  };
  document.querySelector('#request-form').addEventListener('submit', event => submitRequest(event, signaturePads));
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

async function submitRequest(event, pads) {
  event.preventDefault();
  const form = event.currentTarget;
  const message = document.querySelector('#request-message');
  const button = document.querySelector('#submit-request');
  const values = new FormData(form);
  const employee = employees.find(e => e.employee_code === values.get('employee'));
  const start = String(values.get('start_date') || '');
  const end = String(values.get('end_date') || '');
  const fullDay = document.querySelector('#full-day').checked;
  const startTime = String(values.get('start_time') || '');
  const endTime = String(values.get('end_time') || '');
  const showError = text => { message.textContent = text; message.classList.add('visible'); };
  if (!employee) return showError('Selecciona un colaborador válido.');
  if (!values.get('administrator')) return showError('Selecciona al administrador responsable.');
  if (!start || !end || end < start) return showError('Revisa el periodo: la fecha final no puede ser anterior a la inicial.');
  if (!fullDay && (!startTime || !endTime || endTime <= startTime)) return showError('Para permisos por horas, indica un rango horario válido.');
  if (!pads['employee-signature'].hasSignature() || !pads['foreman-signature'].hasSignature()) return showError('Se necesitan las dos firmas antes de enviar la solicitud.');
  button.disabled = true; button.textContent = 'Enviando…';
  const payload = {
    employee_code: employee.employee_code,
    employee_name_snapshot: employee.display_name,
    created_by: currentProfile.user_id,
    administrator_id: values.get('administrator'),
    leave_type: values.get('leave_type'),
    reason: String(values.get('reason') || '').trim(),
    start_date: start,
    end_date: end,
    start_time: fullDay ? null : startTime,
    end_time: fullDay ? null : endTime,
    is_full_day: fullDay,
    employee_signature: pads['employee-signature'].data(),
    foreman_signature: pads['foreman-signature'].data(),
    status: 'pendiente_administrador'
  };
  const { error } = await supabase.from('permit_requests').insert(payload);
  if (error) {
    button.disabled = false; button.textContent = 'Enviar a administrador →';
    showError('No se pudo guardar la solicitud. Verifica los datos y permisos de acceso; si continúa, consulta con soporte.');
    return;
  }
  await loadRequests();
}

supabase.auth.onAuthStateChange((_event, session) => {
  if (!session && currentProfile) { currentProfile = null; renderLogin(); }
});
const { data: { session } } = await supabase.auth.getSession();
if (session) await loadProfile(); else renderLogin();
