// ============================================
// LOS OAXAROCHOS - App Logic (Firebase Compat + Drive)
// Funciona en archivo local (file://) y en Vercel
// ============================================

const firebaseConfig = {
  apiKey: "AIzaSyAz6QcADg2d1_C9HNuDvSRVMloQPrLocro",
  authDomain: "los-oaxarochos.firebaseapp.com",
  projectId: "los-oaxarochos",
  storageBucket: "los-oaxarochos.firebasestorage.app",
  messagingSenderId: "353213441656",
  appId: "1:353213441656:web:c3fec9a66c1d055df96f8d"
};

if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}
const auth = firebase.auth();
const db = firebase.firestore();

const ADMIN_EMAIL = 'admin2@oaxarochos.com';
const STORAGE_KEYS = {
  currentUser: 'oaxarochos_currentUser'
};

let cacheUsers = [];
let cacheRequests = [];
let cacheDeposits = [];

// ---------- Sincronización en Tiempo Real ----------
function startRealtimeSync(fbUser) {
  const isAdmin = fbUser.email === ADMIN_EMAIL;

  if (isAdmin) {
    db.collection('users').onSnapshot((snap) => {
      cacheUsers = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      if (typeof renderDeposits === 'function') renderDeposits();
    });
  } else {
    db.collection('users').doc(fbUser.uid).onSnapshot((snap) => {
      if (snap.exists) {
        const fresh = { id: snap.id, ...snap.data() };
        cacheUsers = [fresh];
        const curr = getCurrentUser();
        if (curr) {
          setCurrentUser({ ...curr, balance: fresh.balance || 0, role: fresh.role || 'client' });
          renderBalanceBar();
        }
      }
    });
  }

  const reqQuery = isAdmin
    ? db.collection('requests')
    : db.collection('requests').where('userId', '==', fbUser.uid);

  reqQuery.onSnapshot((snap) => {
    cacheRequests = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    if (typeof render === 'function') render();
    if (window.location.pathname.includes('mis-tramites')) {
      renderClientRequestsLive();
    }
  });

  const depQuery = isAdmin
    ? db.collection('deposits')
    : db.collection('deposits').where('userId', '==', fbUser.uid);

  depQuery.onSnapshot((snap) => {
    cacheDeposits = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    if (typeof renderDeposits === 'function') renderDeposits();
    if (typeof renderMyDeposits === 'function') renderMyDeposits();
  });
}

auth.onAuthStateChanged((fbUser) => {
  if (fbUser) startRealtimeSync(fbUser);
});

// ---------- Auth ----------
function getUsers() {
  return cacheUsers;
}

function saveUsers(users) {
  cacheUsers = users;
  users.forEach(u => {
    db.collection('users').doc(u.id).set(u, { merge: true }).catch(console.error);
  });
}

function getCurrentUser() {
  const data = localStorage.getItem(STORAGE_KEYS.currentUser);
  return data ? JSON.parse(data) : null;
}

function setCurrentUser(user) {
  if (user) localStorage.setItem(STORAGE_KEYS.currentUser, JSON.stringify(user));
  else localStorage.removeItem(STORAGE_KEYS.currentUser);
}

async function handleRegister(e) {
  e.preventDefault();
  const name = document.getElementById('reg-name').value.trim();
  const email = document.getElementById('reg-email').value.trim().toLowerCase();
  const phone = document.getElementById('reg-phone').value.trim();
  const password = document.getElementById('reg-password').value;

  try {
    const cred = await auth.createUserWithEmailAndPassword(email, password);
    const uid = cred.user.uid;
    const role = email === ADMIN_EMAIL ? 'admin' : 'client';
    const newUser = {
      id: uid,
      name,
      email,
      phone,
      role,
      balance: 0,
      createdAt: new Date().toISOString()
    };
    await db.collection('users').doc(uid).set(newUser);
    setCurrentUser(newUser);
    showToast('¡Cuenta creada!', 'success');
    setTimeout(() => location.href = role === 'admin' ? 'admin.html' : 'dashboard.html', 800);
  } catch (err) {
    if (err.code === 'auth/email-already-in-use') {
      showToast('Este correo ya está registrado', 'error');
    } else {
      showToast('Error al registrar: ' + err.message, 'error');
    }
  }
}

async function handleLogin(e) {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim().toLowerCase();
  const password = document.getElementById('login-password').value;

  try {
    const cred = await auth.signInWithEmailAndPassword(email, password);
    const uid = cred.user.uid;
    const snap = await db.collection('users').doc(uid).get();
    const isAdmin = email === ADMIN_EMAIL;

    let userData;
    if (snap.exists) {
      userData = { id: uid, ...snap.data() };
      if (isAdmin && userData.role !== 'admin') {
        userData.role = 'admin';
        await db.collection('users').doc(uid).update({ role: 'admin' });
      }
    } else {
      userData = {
        id: uid,
        name: isAdmin ? 'Administrador' : email.split('@')[0],
        email,
        phone: '',
        role: isAdmin ? 'admin' : 'client',
        balance: 0,
        createdAt: new Date().toISOString()
      };
      await db.collection('users').doc(uid).set(userData);
    }

    setCurrentUser(userData);
    showToast(userData.role === 'admin' ? 'Bienvenido, Admin' : '¡Bienvenido!', 'success');
    setTimeout(() => location.href = userData.role === 'admin' ? 'admin.html' : 'dashboard.html', 700);
  } catch (err) {
    showToast('Correo o contraseña incorrectos', 'error');
  }
}

async function logout() {
  await auth.signOut().catch(() => {});
  setCurrentUser(null);
  location.href = 'index.html';
}

function requireAuth() {
  const user = getCurrentUser();
  if (!user || user.role === 'admin') location.href = 'index.html';
}

function requireAdmin() {
  const user = getCurrentUser();
  if (!user || user.role !== 'admin') location.href = 'index.html';
}

// ---------- Balance ----------
function getUserBalance() {
  const user = getCurrentUser();
  if (!user) return 0;
  const u = cacheUsers.find(x => x.id === user.id);
  return u ? (u.balance || 0) : (user.balance || 0);
}

function updateUserBalance(newBalance) {
  const user = getCurrentUser();
  if (!user) return;
  user.balance = newBalance;
  setCurrentUser(user);
  db.collection('users').doc(user.id).update({ balance: newBalance }).catch(console.error);
}

function deductBalance(amount) {
  const bal = getUserBalance();
  if (bal < amount) return false;
  updateUserBalance(bal - amount);
  return true;
}

// ---------- Deposits / Reports ----------
function getDeposits() {
  return cacheDeposits;
}

function saveDeposit(dep) {
  cacheDeposits.push(dep);
  db.collection('deposits').doc(dep.id).set(dep).catch(console.error);
}

function updateDeposit(updated) {
  cacheDeposits = cacheDeposits.map(d => d.id === updated.id ? updated : d);
  db.collection('deposits').doc(updated.id).set(updated, { merge: true }).catch(console.error);
}

// ---------- Requests ----------
function getRequests() {
  return cacheRequests;
}

function saveRequest(request) {
  cacheRequests.push(request);
  db.collection('requests').doc(request.id).set(request).catch(console.error);
}

function updateRequest(updated) {
  cacheRequests = cacheRequests.map(r => r.id === updated.id ? updated : r);
  db.collection('requests').doc(updated.id).set(updated, { merge: true }).catch(console.error);
}

function renderClientRequestsLive() {
  const list = document.getElementById('requests-list');
  const empty = document.getElementById('empty-state');
  const user = getCurrentUser();
  if (!list || !user) return;

  const allRequests = getRequests()
    .filter(r => r.userId === user.id)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  list.innerHTML = '';
  if (allRequests.length === 0) {
    if (empty) empty.classList.remove('hidden');
    return;
  }
  if (empty) empty.classList.add('hidden');

  allRequests.forEach(req => {
    const statusMap = {
      pendiente: { bg: 'bg-yellow-100 text-yellow-700', label: 'Pendiente' },
      en_proceso: { bg: 'bg-blue-100 text-blue-700', label: 'En Proceso' },
      completado: { bg: 'bg-green-100 text-green-700', label: 'Completado' },
      rechazado: { bg: 'bg-red-100 text-red-700', label: 'Rechazado' }
    };
    const st = statusMap[req.status] || statusMap.pendiente;
    const driveUrl = req.completedFile ? req.completedFile.replace('/view?usp=sharing', '/preview') : '';

    const card = document.createElement('div');
    card.className = 'p-4 bg-white rounded-2xl border border-orange-100 hover:shadow-md transition-all cursor-pointer';
    card.onclick = () => { if (typeof openDetail === 'function') openDetail(req); };
    card.innerHTML = `
      <div class="flex items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="flex items-center gap-2 mb-1">
            <span class="text-xs font-mono text-gray-400">${req.id}</span>
            <span class="text-xs font-bold px-2 py-0.5 rounded-full ${st.bg}">${st.label}</span>
          </div>
          <h3 class="font-bold text-gray-800 truncate">${req.serviceName}</h3>
          <p class="text-xs text-gray-400 mt-0.5">${formatDate(req.createdAt)} · $${req.price || 0} MXN</p>
        </div>
        ${req.status === 'completado' && driveUrl ? `
          <a href="${driveUrl}" target="_blank" rel="noopener" class="px-3 py-1.5 rounded-lg bg-green-500 text-white text-xs font-bold" onclick="event.stopPropagation()">Ver / Descargar</a>
        ` : '<span class="text-gray-300">→</span>'}
      </div>
    `;
    list.appendChild(card);
  });
}

// ---------- CATÁLOGO FILTRADO ----------
function getServices() {
  return [
    {
      id: 'acta-nacimiento',
      category: 'ACTAS OFICIAL',
      name: 'Acta de Nacimiento',
      description: 'Acta de nacimiento oficial.',
      price: 53,
      time: '1 a 10 minutos',
      schedule: 'L-D 8:00AM-8:00PM',
      official: true,
      icon: '👶',
      warning: null,
      extraFields: [{ id: 'curp', label: 'CURP', required: true, placeholder: 'CURP' }]
    },
    {
      id: 'actas-defuncion',
      category: 'ACTAS OFICIAL',
      name: 'Actas de Defunción',
      description: 'Acta de defunción oficial.',
      price: 53,
      time: '1 a 10 minutos',
      schedule: 'L-D 8:00AM-8:00PM',
      official: true,
      icon: '📄',
      warning: 'AVISO!!!! (SI ORDENA FUERA DEL HORARIO, EL DOCUMENTO SE ENTREGARA CUANDO EL SERVICIO ESTE ACTIVO, Y NO CUENTAN ESAS HORAS DE PROCESO)',
      extraFields: [{ id: 'curp', label: 'CURP', required: true, placeholder: 'CLAVE UNICA DE REGISTRO DE POBLACION' }]
    },
    {
      id: 'recibo-cfe',
      category: 'DOCUMENTOS PERSONALES',
      name: 'Recibo de Luz de CFE',
      description: 'Recibo de luz CFE.',
      price: 45,
      time: '1 a 10 minutos',
      schedule: 'L-D 8:00AM-9:00PM',
      official: true,
      icon: '💡',
      warning: 'ASEGURATE DE ESCRIBIR LOS DATOS CORRECTAMENTE',
      extraFields: [
        { id: 'nombreTitular', label: 'Nombre del titular', required: true, placeholder: 'nombre del titular' },
        { id: 'numeroServicio', label: 'N° de servicio', required: true, placeholder: 'N° de servicio' },
        { id: 'montoAnterior', label: 'Monto de saldo a pagar anterior', required: true, placeholder: 'MONTO DE SALDO A PAGAR ANTERIOR' }
      ]
    },
    {
      id: 'asignacion-nss',
      category: 'IMSS',
      name: 'Asignación de NSS',
      description: 'Asignación de Número de Seguridad Social.',
      price: 50,
      time: '1 a 30 minutos',
      schedule: 'L-D 8:00AM-9:00PM',
      official: true,
      icon: '🏥',
      warning: null,
      extraFields: [{ id: 'curp', label: 'CURP', required: true, placeholder: 'CLAVE UNICA DE REGISTRO DE POBLACION' }]
    },
    {
      id: 'semanas-cotizadas',
      category: 'IMSS',
      name: 'Semanas Cotizadas IMSS',
      description: 'Consulta de semanas cotizadas ante el IMSS.',
      price: 68,
      time: '1 a 30 minutos',
      schedule: 'L-D 8:00AM-7:00PM',
      official: true,
      icon: '📊',
      warning: 'AVISO!!!! (SI ORDENA FUERA DEL HORARIO, EL DOCUMENTO SE ENTREGARA CUANDO EL SERVICIO ESTE ACTIVO, Y NO CUENTAN ESAS HORAS DE PROCESO)',
      extraFields: [{ id: 'curp', label: 'CURP', required: true, placeholder: 'CURP' }]
    },
    {
      id: 'vigencia-imss',
      category: 'IMSS',
      name: 'Vigencia de Derecho IMSS',
      description: 'Consulta de vigencia de derechos IMSS.',
      price: 50,
      time: '1 a 30 minutos',
      schedule: 'L-D 8:00AM-8:00PM',
      official: true,
      icon: '✅',
      warning: null,
      extraFields: [
        { id: 'curp', label: 'CURP', required: true, placeholder: 'CURP' },
        { id: 'nss', label: 'NSS', required: true, placeholder: 'NSS' }
      ]
    },
    {
      id: 'reseteo-infonavit-password',
      category: 'INFONAVIT',
      name: 'Reseteo de Cuenta Infonavit con Contraseña',
      description: 'Reseteo de cuenta con contraseña.',
      price: 125,
      time: '1 a 30 minutos',
      schedule: 'L-V 9:00AM-3:00PM',
      official: true,
      icon: '🔑',
      warning: null,
      extraFields: [
        { id: 'numeroCuenta', label: 'Número de cuenta o Seguro Social', required: true, placeholder: 'NUMERO DE CUENTA O NUMERO DE SEGURO SOCIAL' },
        { id: 'contrasena', label: 'Contraseña', required: true, placeholder: 'CONTRASEÑA' }
      ]
    },
    {
      id: 'aviso-retencion-infonavit',
      category: 'INFONAVIT',
      name: 'Aviso de Retención Infonavit',
      description: 'Aviso de retención Infonavit.',
      price: 145,
      time: '1 hrs aprox',
      schedule: 'L-V 9:00AM-3:00PM',
      official: true,
      icon: '📌',
      warning: null,
      extraFields: [{ id: 'numeroCuenta', label: 'Número de cuenta o Seguro Social', required: true, placeholder: 'NUMERO DE CUENTA O NUMERO DE SEGURO SOCIAL' }]
    },
    {
      id: 'estado-cuenta-mensual-infonavit',
      category: 'INFONAVIT',
      name: 'Estado de Cuenta Mensual Infonavit',
      description: 'Estado de cuenta mensual.',
      price: 145,
      time: '1 hrs aprox',
      schedule: 'L-V 9:00AM-3:00PM',
      official: true,
      icon: '📅',
      warning: null,
      extraFields: [{ id: 'numeroCuenta', label: 'Número de cuenta o Seguro Social', required: true, placeholder: 'NUMERO DE CUENTA O NUMERO DE SEGURO SOCIAL' }]
    },
    {
      id: 'rfc-idcif-2qr',
      category: 'TRAMITES RFC',
      name: 'RFC e IDCIF 2do QR Verificable (Formato Nuevo)',
      description: 'RFC + IDCIF con 2do QR verificable.',
      price: 65,
      time: '1 a 10 minutos',
      schedule: 'L-D 8AM a 8PM',
      official: true,
      icon: '🧾',
      warning: 'SI INGRESA FUERA DEL HORARIO ESAS HORAS NO CUENTAN DE PROCESO',
      extraFields: [
        { id: 'idcif', label: 'IDCIF', required: true, placeholder: 'IDCIF' },
        { id: 'rfc', label: 'RFC', required: true, placeholder: 'RFC' }
      ]
    },
    {
      id: 'csf-verificables-ambos-qr',
      category: 'TRAMITES RFC',
      name: 'Constancia de Situación Verificables Ambos QR',
      description: 'CSF verificable con ambos QR.',
      price: 115,
      time: '1 a 4 hrs',
      schedule: 'L-J 9AM a 4PM y Viernes 9:00AM-3:00PM',
      official: true,
      icon: '✅',
      warning: null,
      extraFields: [{ id: 'curpOrRfc', label: 'CURP o RFC', required: true, placeholder: 'CLAVE UNICA DE REGISTRO DE POBLACION O RFC CON HOMOCLAVE' }]
    },
    {
      id: 'csf-genericas-clon',
      category: 'TRAMITES RFC',
      name: 'Constancia de Situación Fiscal Genéricas (Clon) Ambos QR Verificables (Formato Nuevo)',
      description: 'CSF genéricas clon con ambos QR verificables.',
      price: 60,
      time: '1 a 10 minutos',
      schedule: 'L-D 8:00AM-8:00PM',
      official: true,
      icon: '🧾',
      warning: 'SI SE ORDENA FUERA DEL HORARIO DE SERVICIO ESE TIEMPO DE PROCESO NO CUENTA',
      extraFields: [{ id: 'curp', label: 'CURP', required: true, placeholder: 'CURP' }]
    },
    {
      id: 'rfc-idcif-persona-moral',
      category: 'TRAMITES RFC',
      name: 'RFC e IDCIF Persona Moral',
      description: 'RFC e IDCIF para persona moral.',
      price: 65,
      time: '1 a 10 minutos',
      schedule: 'L-D 8:00AM-8:00PM',
      official: true,
      icon: '🏢',
      warning: 'AVISO!!!! (SI ORDENA FUERA DEL HORARIO, EL DOCUMENTO SE ENTREGARA CUANDO EL SERVICIO ESTE ACTIVO, Y NO CUENTAN ESAS HORAS DE PROCESO)',
      extraFields: [
        { id: 'rfc', label: 'RFC', required: true, placeholder: 'RFC' },
        { id: 'idcif', label: 'IDCIF', required: true, placeholder: 'IDCIF' }
      ]
    },
    {
      id: 'permiso-jalisco',
      category: 'VEHICULARES',
      name: 'Permiso para Circular sin Placas Jalisco',
      description: 'Permiso de circulación sin placas - Jalisco.',
      price: 155,
      time: '1 a 5 minutos',
      schedule: 'L-D 8:00AM-9:00PM',
      official: true,
      icon: '🚘',
      warning: null,
      extraFields: [
        { id: 'marca', label: 'Marca', required: true, placeholder: 'MARCA' },
        { id: 'linea', label: 'Línea', required: true, placeholder: 'LINEA' },
        { id: 'modelo', label: 'Modelo', required: true, placeholder: 'MODELO' },
        { id: 'color', label: 'Color', required: true, placeholder: 'COLOR' },
        { id: 'numeroSerie', label: 'Número de Serie', required: true, placeholder: 'NUMERO DE SERIE' },
        { id: 'numeroMotor', label: 'Número de Motor', required: true, placeholder: 'NUMERO DE MOTOR' },
        { id: 'nombreCompleto', label: 'Nombre Completo', required: true, placeholder: 'NOMBRE COMPLETO' }
      ]
    },
    {
      id: 'permiso-oaxaca',
      category: 'VEHICULARES',
      name: 'Permiso para Circular sin Placas Oaxaca',
      description: 'Permiso de circulación sin placas - Oaxaca.',
      price: 155,
      time: '1-10 min',
      schedule: '',
      official: true,
      icon: '🚘',
      warning: null,
      extraFields: [
        { id: 'marca', label: 'Marca', required: true, placeholder: 'MARCA' },
        { id: 'linea', label: 'Línea', required: true, placeholder: 'LINEA' },
        { id: 'modelo', label: 'Modelo', required: true, placeholder: 'MODELO' },
        { id: 'color', label: 'Color', required: true, placeholder: 'COLOR' },
        { id: 'numeroSerie', label: 'Número de Serie', required: true, placeholder: 'NUMERO DE SERIE' },
        { id: 'numeroMotor', label: 'Número de Motor', required: true, placeholder: 'NUMERO DE MOTOR' },
        { id: 'nombreCompleto', label: 'Nombre Completo', required: true, placeholder: 'NOMBRE COMPLETO' }
      ]
    },
    {
      id: 'permiso-chiapas',
      category: 'VEHICULARES',
      name: 'Permiso para Circular sin Placas Chiapas',
      description: 'Permiso de circulación sin placas - Chiapas.',
      price: 155,
      time: '1 a 5 minutos',
      schedule: 'L-D 8:00AM-9:00PM',
      official: true,
      icon: '🚘',
      warning: null,
      extraFields: [
        { id: 'marca', label: 'Marca', required: true, placeholder: 'MARCA' },
        { id: 'linea', label: 'Línea', required: true, placeholder: 'LINEA' },
        { id: 'modelo', label: 'Modelo', required: true, placeholder: 'MODELO' },
        { id: 'color', label: 'Color', required: true, placeholder: 'COLOR' },
        { id: 'numeroSerie', label: 'Número de Serie', required: true, placeholder: 'NUMERO DE SERIE' },
        { id: 'numeroMotor', label: 'Número de Motor', required: true, placeholder: 'NUMERO DE MOTOR' },
        { id: 'nombreCompleto', label: 'Nombre Completo', required: true, placeholder: 'NOMBRE COMPLETO' }
      ]
    },
    {
      id: 'permiso-cdmx',
      category: 'VEHICULARES',
      name: 'Permiso para Circular sin Placas CDMX',
      description: 'Permiso de circulación sin placas - CDMX.',
      price: 165,
      time: '1 a 3 hrs',
      schedule: 'L-V 8:00AM-8:00PM',
      official: true,
      icon: '🚘',
      warning: null,
      extraFields: [
        { id: 'marca', label: 'Marca', required: true, placeholder: 'MARCA' },
        { id: 'linea', label: 'Línea', required: true, placeholder: 'LINEA' },
        { id: 'modelo', label: 'Modelo', required: true, placeholder: 'MODELO' },
        { id: 'color', label: 'Color', required: true, placeholder: 'COLOR' },
        { id: 'numeroSerie', label: 'Número de Serie', required: true, placeholder: 'NUMERO DE SERIE' },
        { id: 'numeroMotor', label: 'Número de Motor', required: true, placeholder: 'NUMERO DE MOTOR' },
        { id: 'nombreCompleto', label: 'Nombre Completo', required: true, placeholder: 'NOMBRE COMPLETO' }
      ]
    },
    {
      id: 'permiso-edomex',
      category: 'VEHICULARES',
      name: 'Permiso para Circular sin Placas Edomex por 30 días',
      description: 'Permiso temporal 30 días - Estado de México.',
      price: 155,
      time: '1 a 1 hrs',
      schedule: 'L-S 8AM-9PM',
      official: true,
      icon: '🚘',
      warning: null,
      extraFields: [
        { id: 'marca', label: 'Marca', required: true, placeholder: 'MARCA' },
        { id: 'linea', label: 'Línea', required: true, placeholder: 'LINEA' },
        { id: 'modelo', label: 'Modelo', required: true, placeholder: 'MODELO' },
        { id: 'color', label: 'Color', required: true, placeholder: 'COLOR' },
        { id: 'numeroSerie', label: 'Número de Serie', required: true, placeholder: 'NUMERO DE SERIE' },
        { id: 'numeroMotor', label: 'Número de Motor', required: true, placeholder: 'NUMERO DE MOTOR' },
        { id: 'nombreCompleto', label: 'Nombre Completo', required: true, placeholder: 'NOMBRE COMPLETO' }
      ]
    },
    {
      id: 'permiso-galcozauca',
      category: 'VEHICULARES',
      name: 'Permiso para Circular sin Placas Galcozauca Guerrero',
      description: 'Permiso de circulación sin placas - Galcozauca, Guerrero.',
      price: 125,
      time: '1 minuto a 1 hrs',
      schedule: 'L-D 8AM a 9PM',
      official: true,
      icon: '🚘',
      warning: null,
      extraFields: [
        { id: 'marca', label: 'Marca', required: true, placeholder: 'MARCA' },
        { id: 'linea', label: 'Línea', required: true, placeholder: 'LINEA' },
        { id: 'modelo', label: 'Modelo', required: true, placeholder: 'MODELO' },
        { id: 'color', label: 'Color', required: true, placeholder: 'COLOR' },
        { id: 'numeroSerie', label: 'Número de Serie', required: true, placeholder: 'NUMERO DE SERIE' },
        { id: 'numeroMotor', label: 'Número de Motor', required: true, placeholder: 'NUMERO DE MOTOR' },
        { id: 'nombreCompleto', label: 'Nombre Completo', required: true, placeholder: 'NOMBRE COMPLETO' }
      ]
    },
    {
      id: 'permiso-tlapa',
      category: 'VEHICULARES',
      name: 'Permiso para Circular sin Placas de Tlapa de Comonfort Guerrero',
      description: 'Permiso sin placas - Tlapa de Comonfort, Guerrero.',
      price: 125,
      time: '1 a 30 minutos',
      schedule: 'L-D 8:00AM-8:00PM',
      official: true,
      icon: '🚘',
      warning: null,
      extraFields: [
        { id: 'marca', label: 'Marca', required: true, placeholder: 'MARCA' },
        { id: 'linea', label: 'Línea', required: true, placeholder: 'LINEA' },
        { id: 'modelo', label: 'Modelo', required: true, placeholder: 'MODELO' },
        { id: 'color', label: 'Color', required: true, placeholder: 'COLOR' },
        { id: 'numeroSerie', label: 'Número de Serie', required: true, placeholder: 'NUMERO DE SERIE' },
        { id: 'numeroMotor', label: 'Número de Motor', required: true, placeholder: 'NUMERO DE MOTOR' },
        { id: 'nombreCompleto', label: 'Nombre Completo', required: true, placeholder: 'NOMBRE COMPLETO' }
      ]
    },
    {
      id: 'permiso-copalillo',
      category: 'VEHICULARES',
      name: 'Permiso para Circular sin Placas Guerrero Copalillo',
      description: 'Permiso sin placas - Copalillo, Guerrero.',
      price: 125,
      time: '1-10 min',
      schedule: '',
      official: true,
      icon: '🚘',
      warning: null,
      extraFields: [
        { id: 'marca', label: 'Marca', required: true, placeholder: 'MARCA' },
        { id: 'linea', label: 'Línea', required: true, placeholder: 'LINEA' },
        { id: 'modelo', label: 'Modelo', required: true, placeholder: 'MODELO' },
        { id: 'color', label: 'Color', required: true, placeholder: 'COLOR' },
        { id: 'numeroSerie', label: 'Número de Serie', required: true, placeholder: 'NUMERO DE SERIE' },
        { id: 'numeroMotor', label: 'Número de Motor', required: true, placeholder: 'NUMERO DE MOTOR' },
        { id: 'nombreCompleto', label: 'Nombre Completo', required: true, placeholder: 'NOMBRE COMPLETO' }
      ]
    },
    {
      id: 'permiso-malinaltepec',
      category: 'VEHICULARES',
      name: 'Permiso para Circular sin Placas Guerrero Malinaltepec',
      description: 'Permiso sin placas - Malinaltepec, Guerrero.',
      price: 125,
      time: '1 a 5 minutos',
      schedule: 'L-D 8:00AM-9:00PM',
      official: true,
      icon: '🚘',
      warning: null,
      extraFields: [
        { id: 'marca', label: 'Marca', required: true, placeholder: 'MARCA' },
        { id: 'linea', label: 'Línea', required: true, placeholder: 'LINEA' },
        { id: 'modelo', label: 'Modelo', required: true, placeholder: 'MODELO' },
        { id: 'color', label: 'Color', required: true, placeholder: 'COLOR' },
        { id: 'numeroSerie', label: 'Número de Serie', required: true, placeholder: 'NUMERO DE SERIE' },
        { id: 'numeroMotor', label: 'Número de Motor', required: true, placeholder: 'NUMERO DE MOTOR' },
        { id: 'nombreCompleto', label: 'Nombre Completo', required: true, placeholder: 'NOMBRE COMPLETO' }
      ]
    }
  ];
}

function getCategories() {
  const services = getServices();
  const cats = {};
  services.forEach(s => {
    if (!cats[s.category]) cats[s.category] = [];
    cats[s.category].push(s);
  });
  return cats;
}

// ---------- UI Helpers ----------
function switchTab(tab) {
  const loginPanel = document.getElementById('panel-login');
  const registerPanel = document.getElementById('panel-register');
  const tabLogin = document.getElementById('tab-login');
  const tabRegister = document.getElementById('tab-register');
  if (tab === 'login') {
    loginPanel.classList.remove('hidden');
    registerPanel.classList.add('hidden');
    tabLogin.classList.add('tab-active');
    tabRegister.classList.remove('tab-active');
  } else {
    loginPanel.classList.add('hidden');
    registerPanel.classList.remove('hidden');
    tabRegister.classList.add('tab-active');
    tabLogin.classList.remove('tab-active');
  }
}

function togglePassword(inputId) {
  const input = document.getElementById(inputId);
  input.type = input.type === 'password' ? 'text' : 'password';
}

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function showToast(message, type = 'info') {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const toast = document.createElement('div');
  toast.className = `toast fixed bottom-6 right-6 z-[100] px-5 py-3.5 rounded-2xl shadow-xl font-medium text-sm flex items-center gap-3 ${
    type === 'success' ? 'bg-green-600 text-white' :
    type === 'error' ? 'bg-red-600 text-white' : 'bg-gray-800 text-white'
  }`;
  toast.innerHTML = `<span>${message}</span>`;
  document.body.appendChild(toast);
  setTimeout(() => { toast.style.opacity = '0'; toast.style.transition = 'opacity 0.3s'; setTimeout(() => toast.remove(), 300); }, 3000);
}

function renderBalanceBar() {
  const el = document.getElementById('balance-bar');
  if (!el) return;
  const bal = getUserBalance();
  el.innerHTML = `
    <div class="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-green-50 to-emerald-50 border border-green-200">
      <span class="text-lg">💰</span>
      <div>
        <p class="text-[10px] text-gray-500 font-semibold uppercase">Tu saldo</p>
        <p class="font-black text-green-700 text-sm">$${bal.toFixed(2)} MXN</p>
      </div>
      <a href="recarga.html" class="ml-2 text-xs font-bold text-orange-600 hover:underline">+ Recargar</a>
    </div>
  `;
}

console.log('Los Oaxarochos App loaded - Firebase Compat + Drive');
