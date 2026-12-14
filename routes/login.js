// Login y cierre de sesión (Parte 1 - Sara).
// Al iniciar sesión se guarda req.session.usuario = { id, nombre, rol },
// que es lo que usan las rutas de mensajes y de grupos.
// Se monta en app.js con el prefijo /. Usa db/conexion.js, bcryptjs y views/login.pug.
const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db/conexion');

const router = express.Router();

// GET /login -> formulario de login
router.get('/login', (req, res) => {
  // Si ya tiene sesión, no hace falta volver a entrar
  if (req.session.usuario) {
    return res.redirect('/');
  }
  res.render('login', { title: 'Iniciar sesión', error: null });
});

// POST /login -> comprueba usuario y contraseña
router.post('/login', async (req, res, next) => {
  // String(...) evita errores si llega algo raro (un array o nada).
  const usuario = String(req.body.usuario || '').trim();
  const password = String(req.body.password || '');

  try {
    // SEGURIDAD: consulta parametrizada. Se pide password_hash solo para compararlo aquí.
    const fila = await db.get(
      'SELECT id, nombre, rol, password_hash FROM usuarios WHERE usuario = ?',
      [usuario]
    );

    // La contraseña se compara con el hash guardado (nunca se guarda en claro)
    // SEGURIDAD: bcrypt.compare calcula el hash de lo escrito y lo compara con el guardado.
    let correcto = false;
    if (fila) {
      correcto = await bcrypt.compare(password, fila.password_hash);
    }

    // Mismo mensaje si falla el usuario o la contraseña, para no dar pistas
    // SEGURIDAD: 401 y sin decir qué campo ha fallado.
    if (!correcto) {
      return res.status(401).render('login', {
        title: 'Iniciar sesión',
        error: 'Usuario o contraseña incorrectos',
      });
    }

    // Se crea una sesión nueva al entrar (evita la fijación de sesión)
    // SEGURIDAD: un atacante no puede reutilizar un id de sesión de antes del login.
    req.session.regenerate(function (err) {
      if (err) {
        return next(err);
      }
      // SEGURIDAD: en la sesión se guarda lo mínimo (id, nombre, rol), nunca el hash.
      req.session.usuario = { id: fila.id, nombre: fila.nombre, rol: fila.rol };
      res.redirect('/');
    });
  } catch (err) {
    next(err);
  }
});

// POST /logout -> cierra la sesión
// SEGURIDAD: es POST con CSRF (no GET) para que un enlace de otra web no pueda cerrar la sesión.
router.post('/logout', (req, res) => {
  // Borra la sesión del servidor y la cookie del navegador.
  req.session.destroy(function () {
    res.clearCookie('connect.sid');
    res.redirect('/login');
  });
});

module.exports = router;
