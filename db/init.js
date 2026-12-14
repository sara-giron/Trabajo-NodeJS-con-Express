// Crea las tablas y, con --seed, carga datos de prueba.
//   npm run initdb   -> solo tablas
//   npm run seed     -> tablas + datos de ejemplo (contraseña de todos: 1234)
// Se relaciona con: db/schema.sql (tablas), db/conexion.js y package.json (scripts initdb y seed).
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const db = require('./conexion');

// Crea las tablas y, si se pide, carga los datos de prueba.
async function main() {
  // Lee el fichero SQL del esquema y lo ejecuta entero.
  const esquema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await db.exec(esquema);
  console.log('Tablas creadas en', db.RUTA_BD);

  // Solo con --seed: vacía las tablas y mete datos de ejemplo.
  if (process.argv.includes('--seed')) {
    await db.exec('DELETE FROM mensajes; DELETE FROM usuarios; DELETE FROM grupos;');
    // SEGURIDAD: incluso en los datos de prueba se guarda el hash bcrypt (coste 10), nunca la contraseña.
    const hash = bcrypt.hashSync('1234', 10);

    // Dos grupos de ejemplo. lastID es el id que les asigna SQLite.
    const g1 = (await db.run('INSERT INTO grupos (nombre, descripcion) VALUES (?, ?)', ['Desarrollo', 'Equipo de desarrollo'])).lastID;
    const g2 = (await db.run('INSERT INTO grupos (nombre, descripcion) VALUES (?, ?)', ['Sistemas', 'Equipo de sistemas'])).lastID;

    // Usuarios de ejemplo: [usuario, nombre, apellidos, email, rol, grupo].
    const usuarios = [
      ['admin', 'Administrador', '', 'admin@demo.local', 'admin', null],
      ['ana', 'Ana', 'García', 'ana@demo.local', 'usuario', g1],
      ['luis', 'Luis', 'Pérez', 'luis@demo.local', 'usuario', g1],
      ['marta', 'Marta', 'López', 'marta@demo.local', 'usuario', g1],
      ['pablo', 'Pablo', 'Ruiz', 'pablo@demo.local', 'usuario', g2],
      ['sara', 'Sara', 'Martín', 'sara@demo.local', 'usuario', g2],
    ];
    // SEGURIDAD: INSERT con parámetros ?.
    for (const [usuario, nombre, apellidos, email, rol, grupo] of usuarios) {
      await db.run(
        'INSERT INTO usuarios (usuario, password_hash, nombre, apellidos, email, rol, grupo_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [usuario, hash, nombre, apellidos, email, rol, grupo]
      );
    }
    // Mensaje de ejemplo de ana a luis (los ids se buscan con un SELECT).
    await db.run(
      `INSERT INTO mensajes (remitente_id, destinatario_id, contenido)
       SELECT a.id, b.id, 'Hola Luis, ¿revisamos el proyecto mañana?'
       FROM usuarios a, usuarios b WHERE a.usuario = 'ana' AND b.usuario = 'luis'`
    );
    console.log('Datos de prueba cargados (usuarios: admin, ana, luis, marta, pablo, sara / contraseña 1234)');
  }
  // Se cierra la conexión para que el proceso termine.
  db.conexion.close();
}

// Si algo falla, se muestra el error y se sale con código 1.
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
