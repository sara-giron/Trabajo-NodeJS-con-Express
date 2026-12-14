// Conexión única a SQLite con funciones que devuelven promesas (para usar async/await).
// Los datos siempre van con ?, nunca concatenados en el SQL.
// Se relaciona con: models/*.js, routes/admin.js, routes/grupos.js, routes/login.js, db/init.js y app.js.
// Cómo usarla:
//   const db = require('../db/conexion');
//   const filas = await db.all('SELECT * FROM grupos');                        // varias filas
//   const fila  = await db.get('SELECT * FROM usuarios WHERE id = ?', [id]);   // una fila o undefined
//   const r     = await db.run('INSERT INTO grupos (nombre) VALUES (?)', [n]); // r.lastID, r.changes
// SEGURIDAD: los datos van siempre en el array de parámetros (?), nunca concatenados: evita la inyección SQL.
const sqlite3 = require('sqlite3');
const path = require('path');

// Fichero de la BD: DB_PATH si está definida (útil para pruebas) o db/app.db.
const RUTA_BD = process.env.DB_PATH || path.join(__dirname, 'app.db');
const conexion = new sqlite3.Database(RUTA_BD);

// Las claves foráneas en SQLite se activan por conexión
conexion.run('PRAGMA foreign_keys = ON');

// Devuelve todas las filas (array; vacío si no hay ninguna).
function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    conexion.all(sql, params, (err, filas) => (err ? reject(err) : resolve(filas)));
  });
}

// Devuelve la primera fila o undefined.
function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    conexion.get(sql, params, (err, fila) => (err ? reject(err) : resolve(fila)));
  });
}

// Para INSERT/UPDATE/DELETE. Usa function (no flecha) porque lastID y changes vienen en this.
function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    conexion.run(sql, params, function (err) {
      if (err) return reject(err);
      resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

// Ejecuta varias sentencias sin parámetros. Solo para schema.sql y el seed, nunca con datos del usuario.
function exec(sql) {
  return new Promise((resolve, reject) => {
    conexion.exec(sql, (err) => (err ? reject(err) : resolve()));
  });
}

// Se exportan las funciones con promesas, la conexión (para cerrarla) y la ruta.
module.exports = { all, get, run, exec, conexion, RUTA_BD };
