// Middlewares de seguridad que usan todas las rutas.
// El usuario de la sesión está en req.session.usuario = { id, nombre, rol }
// Se relaciona con: app.js (usa csrf) y routes/*.js (usan requiereLogin, requiereAdmin e idValido).
// Uso en un router:
//   const { requiereLogin, requiereAdmin } = require('../middleware/seguridad');
//   router.use(requiereLogin);   // todas las rutas del fichero piden sesión
//   router.use(requiereAdmin);   // y además ser admin
const crypto = require('crypto');

// Exige sesión iniciada
// SEGURIDAD: control de acceso. Sin usuario en la sesión (o con un id raro) se manda al login.
function requiereLogin(req, res, next) {
  if (req.session && req.session.usuario && Number.isInteger(req.session.usuario.id)) {
    return next();
  }
  return res.redirect('/login');
}

// Exige rol de administrador (para la parte de altas/bajas)
// SEGURIDAD: control de acceso por rol. Va siempre DESPUÉS de requiereLogin. Si no es admin -> 403.
function requiereAdmin(req, res, next) {
  if (req.session.usuario && req.session.usuario.rol === 'admin') return next();
  return res.status(403).render('error', { message: 'Acceso solo para administradores', error: {} });
}

// Token CSRF por sesión: se genera una vez y se comprueba en cada POST.
// SEGURIDAD: CSRF = otra web envía un formulario a la nuestra aprovechando la sesión del usuario.
// El token es aleatorio: solo lo conocen nuestro servidor y nuestras páginas, así que otra web no puede ponerlo.
function csrf(req, res, next) {
  if (!req.session) return next();
  // La primera vez se crea el token y se guarda en la sesión.
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString('hex');
  // Se pasa a todas las vistas para el campo oculto _csrf.
  res.locals.csrf = req.session.csrf;

  // Solo se comprueba en POST (los GET no deben cambiar datos).
  if (req.method === 'POST') {
    // El token puede venir en el formulario, en la URL (formularios con foto, multipart) o en una cabecera.
    const enviado = (req.body && req.body._csrf) || req.query._csrf || req.get('x-csrf-token') || '';
    const esperado = req.session.csrf;
    // SEGURIDAD: timingSafeEqual compara en tiempo constante (no da pistas por lo que tarda).
    // Antes se mira la longitud porque timingSafeEqual da error si son distintas.
    const valido =
      enviado.length === esperado.length &&
      crypto.timingSafeEqual(Buffer.from(enviado), Buffer.from(esperado));
    if (!valido) {
      return res.status(403).render('error', { message: 'Petición no válida (CSRF)', error: {} });
    }
  }
  next();
}

// Convierte un parámetro de la URL en un id entero positivo (o null)
// SEGURIDAD: solo acepta enteros positivos. Cualquier otra cosa -> null y la ruta responde 404/400.
function idValido(valor) {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : null;
}

module.exports = { requiereLogin, requiereAdmin, csrf, idValido };
