-- Esquema común del proyecto (acordarlo con el resto del grupo)
-- Lo ejecuta db/init.js (npm run initdb / npm run seed). Tablas: grupos, usuarios y mensajes.
-- IF NOT EXISTS: se puede ejecutar varias veces sin borrar nada.
-- PRAGMA: activa las claves foráneas (en SQLite vienen desactivadas).
PRAGMA foreign_keys = ON;

-- Grupos de usuarios. El nombre no se puede repetir (UNIQUE).
CREATE TABLE IF NOT EXISTS grupos (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre      TEXT NOT NULL UNIQUE,
  descripcion TEXT
);

-- Un usuario pertenece como máximo a UN grupo (columna grupo_id única por fila)
CREATE TABLE IF NOT EXISTS usuarios (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario       TEXT NOT NULL UNIQUE,
  -- SEGURIDAD: se guarda el hash bcrypt, nunca la contraseña.
  password_hash TEXT NOT NULL,
  nombre        TEXT NOT NULL,
  apellidos     TEXT,
  email         TEXT UNIQUE,
  foto          TEXT,
  -- SEGURIDAD: el CHECK solo permite los roles 'admin' y 'usuario'.
  rol           TEXT NOT NULL DEFAULT 'usuario' CHECK (rol IN ('admin', 'usuario')),
  -- Si se borra el grupo, el usuario se queda sin grupo (ON DELETE SET NULL).
  grupo_id      INTEGER REFERENCES grupos(id) ON DELETE SET NULL
);

-- Mensajes entre usuarios. Si se borra un usuario, se borran sus mensajes (CASCADE).
CREATE TABLE IF NOT EXISTS mensajes (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  remitente_id    INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  destinatario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  -- Entre 1 y 1000 caracteres (también se comprueba en models/mensajes.js).
  contenido       TEXT NOT NULL CHECK (length(contenido) BETWEEN 1 AND 1000),
  fecha           TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
  leido           INTEGER NOT NULL DEFAULT 0 CHECK (leido IN (0, 1)),
  -- Nadie puede enviarse mensajes a sí mismo.
  CHECK (remitente_id <> destinatario_id)
);

-- Índices para que la bandeja, los no leídos y los grupos se consulten rápido.
CREATE INDEX IF NOT EXISTS idx_mensajes_remitente    ON mensajes(remitente_id, destinatario_id);
CREATE INDEX IF NOT EXISTS idx_mensajes_destinatario ON mensajes(destinatario_id, leido);
CREATE INDEX IF NOT EXISTS idx_usuarios_grupo        ON usuarios(grupo_id);
