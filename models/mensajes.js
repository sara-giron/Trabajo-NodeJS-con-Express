// Lógica de mensajería: envío, almacenamiento, bandeja e historial.
// Reglas de seguridad aplicadas aquí (no solo en las vistas):
//  1. El remitente es siempre el usuario de la sesión, nunca un dato del formulario.
//  2. Solo se puede escribir a usuarios del MISMO grupo (comprobado en BD en cada envío).
//  3. Todas las consultas filtran por el usuario de la sesión: un usuario solo puede
//     leer mensajes en los que es remitente o destinatario.
//  4. Consultas parametrizadas (?) para evitar inyección SQL.

// Se relaciona con: routes/mensajes.js, app.js (contador de no leídos) y models/usuarios.js (mismoGrupo).
// SEGURIDAD: aquí está el control de acceso a los mensajes (reglas 1-4 de arriba).
const crearModeloUsuarios = require('./usuarios');

// Máximo de caracteres por mensaje (igual que el CHECK de db/schema.sql).
const MAX_LONGITUD = 1000;

// Error "esperado" con su código HTTP (400, 403, 404). Las rutas lo distinguen de los errores del servidor.
class ErrorMensaje extends Error {
  constructor(mensaje, status) {
    super(mensaje);
    this.status = status;
  }
}

// Fábrica: recibe la BD (la real o la de los tests).
module.exports = function crearModeloMensajes(db) {
  const usuarios = crearModeloUsuarios(db);

  return {
    MAX_LONGITUD,
    ErrorMensaje,

    // Guarda un mensaje nuevo después de validarlo.
    // SEGURIDAD: remitenteId lo pasa la ruta desde la sesión, no viene del formulario.
    async enviar(remitenteId, destinatarioId, texto) {
      // El texto tiene que ser un string, no vacío y de como mucho MAX_LONGITUD caracteres.
      const contenido = typeof texto === 'string' ? texto.trim() : '';
      if (!contenido) throw new ErrorMensaje('El mensaje no puede estar vacío.', 400);
      if (contenido.length > MAX_LONGITUD) {
        throw new ErrorMensaje(`El mensaje no puede superar ${MAX_LONGITUD} caracteres.`, 400);
      }
      if (remitenteId === destinatarioId) {
        throw new ErrorMensaje('No puedes enviarte mensajes a ti mismo.', 400);
      }
      // SEGURIDAD: en cada envío se comprueba en la BD que siguen en el mismo grupo.
      if (!(await usuarios.mismoGrupo(remitenteId, destinatarioId))) {
        throw new ErrorMensaje('Solo puedes enviar mensajes a usuarios de tu mismo grupo.', 403);
      }
      // SEGURIDAD: INSERT parametrizado. El texto se guarda tal cual y se escapa al mostrarlo en Pug.
      const { lastID } = await db.run(
        'INSERT INTO mensajes (remitente_id, destinatario_id, contenido) VALUES (?, ?, ?)',
        [remitenteId, destinatarioId, contenido]
      );
      return lastID;
    },

    // Bandeja: un resumen por compañero de grupo (último mensaje y no leídos).
    // Incluye también conversaciones antiguas con usuarios que ya no están en el grupo,
    // porque esos mensajes siguen siendo del usuario (pero ya no podrá responder).
    // SEGURIDAD: todas las subconsultas filtran por "yo" (el usuario de la sesión).
    conversaciones(usuarioId) {
      const yo = usuarioId;
      // Se pasa el mismo id 10 veces porque la consulta tiene 10 ?.
      return db.all(
        `SELECT u.id, u.nombre, u.apellidos, u.foto, g.nombre AS grupo,
                (u.grupo_id IS NOT NULL AND u.grupo_id = (SELECT grupo_id FROM usuarios WHERE id = ?)) AS mismo_grupo,
                (SELECT m.contenido FROM mensajes m
                  WHERE (m.remitente_id = u.id AND m.destinatario_id = ?)
                     OR (m.remitente_id = ? AND m.destinatario_id = u.id)
                  ORDER BY m.fecha DESC, m.id DESC LIMIT 1) AS ultimo_mensaje,
                (SELECT m.fecha FROM mensajes m
                  WHERE (m.remitente_id = u.id AND m.destinatario_id = ?)
                     OR (m.remitente_id = ? AND m.destinatario_id = u.id)
                  ORDER BY m.fecha DESC, m.id DESC LIMIT 1) AS fecha_ultimo,
                (SELECT COUNT(*) FROM mensajes m
                  WHERE m.remitente_id = u.id AND m.destinatario_id = ? AND m.leido = 0) AS no_leidos
           FROM usuarios u
           LEFT JOIN grupos g ON g.id = u.grupo_id
          WHERE u.id <> ?
            AND (
                  (u.grupo_id IS NOT NULL AND u.grupo_id = (SELECT grupo_id FROM usuarios WHERE id = ?))
               OR EXISTS (SELECT 1 FROM mensajes m
                           WHERE (m.remitente_id = u.id AND m.destinatario_id = ?)
                              OR (m.remitente_id = ? AND m.destinatario_id = u.id))
                )
          ORDER BY fecha_ultimo IS NULL, fecha_ultimo DESC, u.nombre`,
        [yo, yo, yo, yo, yo, yo, yo, yo, yo, yo]
      );
    },

    // Historial entre el usuario de la sesión y otro usuario.
    // La condición WHERE garantiza que solo salen mensajes en los que participa "usuarioId".
    // SEGURIDAD: control de acceso. El WHERE solo devuelve mensajes en los que participa usuarioId.
    async historial(usuarioId, otroId) {
      // El otro usuario tiene que existir y no ser uno mismo.
      const otro = await usuarios.buscarPorId(otroId);
      if (!otro || otro.id === usuarioId) throw new ErrorMensaje('Usuario no encontrado.', 404);

      const mensajes = await db.all(
        `SELECT m.id, m.remitente_id, m.destinatario_id, m.contenido, m.fecha, m.leido,
                (m.remitente_id = ?) AS enviado_por_mi
           FROM mensajes m
          WHERE (m.remitente_id = ? AND m.destinatario_id = ?)
             OR (m.remitente_id = ? AND m.destinatario_id = ?)
          ORDER BY m.fecha, m.id`,
        [usuarioId, usuarioId, otroId, otroId, usuarioId]
      );
      // Solo se puede responder si siguen en el mismo grupo.
      const puedeEscribir = await usuarios.mismoGrupo(usuarioId, otroId);

      // Sin mensajes previos y sin grupo en común no hay nada que ver: no revelamos nada
      if (!puedeEscribir && mensajes.length === 0) {
        throw new ErrorMensaje('Solo puedes ver conversaciones con usuarios de tu grupo.', 403);
      }
      return { otro, mensajes, puedeEscribir };
    },

    // Marca como leídos los mensajes que "otroId" ha enviado a "usuarioId"
    // SEGURIDAD: solo marca los que ha recibido usuarioId (destinatario = yo).
    marcarLeidos(usuarioId, otroId) {
      return db.run(
        'UPDATE mensajes SET leido = 1 WHERE destinatario_id = ? AND remitente_id = ? AND leido = 0',
        [usuarioId, otroId]
      );
    },

    // Total de mensajes sin leer del usuario (para el globo del menú).
    async totalNoLeidos(usuarioId) {
      const fila = await db.get(
        'SELECT COUNT(*) AS total FROM mensajes WHERE destinatario_id = ? AND leido = 0',
        [usuarioId]
      );
      return fila ? fila.total : 0;
    },
  };
};

// También se exportan sueltos (los usan los tests).
module.exports.ErrorMensaje = ErrorMensaje;
module.exports.MAX_LONGITUD = MAX_LONGITUD;
