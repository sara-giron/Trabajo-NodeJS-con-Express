// Rutas de mensajería entre usuarios del mismo grupo
// Se monta en app.js con el prefijo /mensajes. Usa models/mensajes.js, middleware/seguridad.js y views/mensajes/*.pug.
const express = require('express');
const db = require('../db/conexion');
const mensajes = require('../models/mensajes')(db);
const { requiereLogin, idValido } = require('../middleware/seguridad');

const router = express.Router();
// SEGURIDAD: control de acceso. Todas las rutas de este fichero exigen sesión.
router.use(requiereLogin);

// GET /mensajes -> bandeja con las conversaciones del usuario
router.get('/', async (req, res, next) => {
  try {
    // El id sale siempre de la sesión: cada uno ve solo su bandeja.
    const conversaciones = await mensajes.conversaciones(req.session.usuario.id);
    res.render('mensajes/bandeja', { title: 'Mensajes', conversaciones });
  } catch (err) {
    next(err);
  }
});

// GET /mensajes/:id -> historial con el usuario :id (+ formulario de envío)
router.get('/:id', async (req, res, next) => {
  // SEGURIDAD: el :id de la URL se valida; si no es un entero positivo -> 404.
  const otroId = idValido(req.params.id);
  if (!otroId) return res.status(404).render('error', { message: 'Usuario no encontrado', error: {} });

  try {
    const yoId = req.session.usuario.id;
    // SEGURIDAD: historial() comprueba si se puede ver esta conversación (si no, lanza ErrorMensaje).
    const datos = await mensajes.historial(yoId, otroId);
    // Al abrir la conversación, los mensajes recibidos pasan a leídos.
    await mensajes.marcarLeidos(yoId, otroId);

    // Mensaje de error/borrador que venga de un POST fallido (patrón PRG)
    const aviso = req.session.aviso;
    delete req.session.aviso;

    // ...datos mete en la vista: otro, mensajes y puedeEscribir.
    res.render('mensajes/conversacion', {
      title: `Conversación con ${datos.otro.nombre}`,
      ...datos,
      aviso,
      maxLongitud: mensajes.MAX_LONGITUD,
    });
  } catch (err) {
    // Error esperado: se muestra su texto con su código. Los demás van al manejador de app.js.
    if (err instanceof mensajes.ErrorMensaje) {
      return res.status(err.status).render('error', { message: err.message, error: {} });
    }
    next(err);
  }
});

// POST /mensajes/:id -> enviar mensaje al usuario :id
// El remitente sale de la sesión; el formulario solo aporta el texto.
// SEGURIDAD: el token CSRF ya se ha comprobado en app.js antes de llegar aquí.
router.post('/:id', async (req, res, next) => {
  // Mismo control del id que en el GET.
  const otroId = idValido(req.params.id);
  if (!otroId) return res.status(404).render('error', { message: 'Usuario no encontrado', error: {} });

  try {
    // SEGURIDAD: el remitente es el usuario de la sesión, nunca un campo del formulario.
    await mensajes.enviar(req.session.usuario.id, otroId, req.body.contenido);
  } catch (err) {
    if (!(err instanceof mensajes.ErrorMensaje)) return next(err);
    // Prohibido (no es de tu grupo): página de error.
    if (err.status === 403) {
      return res.status(403).render('error', { message: err.message, error: {} });
    }
    // Error de validación: se guarda el error y el borrador en la sesión para enseñarlos tras el redirect.
    req.session.aviso = { error: err.message, borrador: String(req.body.contenido || '').slice(0, mensajes.MAX_LONGITUD) };
  }
  // Patrón PRG (POST -> redirect -> GET): al recargar la página no se reenvía el mensaje.
  res.redirect(`/mensajes/${otroId}`);
});

module.exports = router;
