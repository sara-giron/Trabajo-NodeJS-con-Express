// app.js - Configuración principal de la aplicación Express.
// Crea la app, registra los middlewares (formularios, estáticos, sesión, CSRF) y monta las rutas.
// Se relaciona con: bin/www (la arranca), middleware/seguridad.js (CSRF), db/conexion.js y
// models/mensajes.js (contador de no leídos), routes/*.js (páginas) y views/*.pug (plantillas).
const express = require('express');
const path = require('path');
const session = require('express-session');
const crypto = require('crypto');

// Módulos propios: middleware CSRF, conexión a la BD y modelo de mensajes.
const { csrf } = require('./middleware/seguridad');
const db = require('./db/conexion');
const mensajesModelo = require('./models/mensajes')(db);

const app = express();

// Las vistas son plantillas Pug de la carpeta views/.
app.set('views', path.join(__dirname, 'views'));
app.set('view engine', 'pug');

// Lee los formularios (req.body) y el JSON.
// SEGURIDAD: límite de 20kb para que no nos envíen cuerpos enormes.
app.use(express.urlencoded({ extended: false, limit: '20kb' }));
app.use(express.json({ limit: '20kb' }));
// Sirve tal cual los ficheros de public/ (CSS y fotos subidas).
app.use(express.static(path.join(__dirname, 'public')));

// SEGURIDAD: sesión con express-session. Guarda en el servidor quién ha iniciado sesión (req.session.usuario).
// - secret: firma la cookie. Si no hay SESSION_SECRET se genera uno aleatorio (las sesiones se pierden al reiniciar).
// - saveUninitialized: false -> no crea sesiones vacías.
// - httpOnly: el JavaScript del navegador no puede leer la cookie (protege si hubiera XSS).
// - sameSite 'lax': el navegador no envía la cookie en POST desde otras webs (ayuda contra CSRF).
// - maxAge: la sesión caduca a las 2 horas.
app.use(
  session({
    secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 2 },
  })
);
// SEGURIDAD: protección CSRF para toda la app (ver middleware/seguridad.js).
// Cada formulario POST debe llevar: input(type="hidden" name="_csrf" value=csrf)
app.use(csrf);

// Variables para todas las vistas: usuarioSesion, csrf (lo pone el middleware) y noLeidos
// usuarioSesion -> usuario logueado ({ id, nombre, rol }) o null
// noLeidos      -> nº de mensajes sin leer (lo usa el menú de layout.pug)
// Si falla el contador, la página se muestra igual con 0.
app.use(async (req, res, next) => {
  res.locals.usuarioSesion = req.session.usuario || null;
  res.locals.noLeidos = 0;
  if (req.session.usuario) {
    try {
      res.locals.noLeidos = await mensajesModelo.totalNoLeidos(req.session.usuario.id);
    } catch (e) { /* no bloquear la página por el contador */ }
  }
  next();
});

// --- Rutas ---
// Cada router se monta con un prefijo: '/x' dentro del router es '/prefijo/x' en la web.
// SEGURIDAD: cada router comprueba él mismo la sesión y el rol (requiereLogin / requiereAdmin).
app.use('/', require('./routes/login'));
app.use('/admin', require('./routes/admin'));
app.use('/usuarios', require('./routes/usuarios'));
app.use('/mensajes', require('./routes/mensajes'));
app.use('/grupos', require('./routes/grupos'));

// Inicio: con sesión va a la bandeja de mensajes; sin sesión, al login.
app.get('/', (req, res) => res.redirect(req.session.usuario ? '/mensajes' : '/login'));

// 404
// Si ninguna ruta anterior ha respondido, la página no existe.
app.use((req, res) => res.status(404).render('error', { message: 'Página no encontrada', error: {} }));

// Errores: no mostramos detalles internos fuera de desarrollo
// Manejador de errores: Express lo reconoce porque tiene 4 parámetros. Llega aquí con next(err).
// SEGURIDAD: el error completo (con stack) solo se pasa a la vista en desarrollo.
// Ojo: si NODE_ENV no está definido, Express considera que es 'development'.
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).render('error', {
    message: 'Se ha producido un error',
    error: req.app.get('env') === 'development' ? err : {},
  });
});

// Se exporta para que bin/www la arranque.
module.exports = app;
