// Rutas de usuarios: listado general y compañeros del mismo grupo
// Se monta en app.js con el prefijo /usuarios. Usa models/usuarios.js, middleware/seguridad.js y views/usuarios/*.pug.
const express = require('express');
const db = require('../db/conexion');
const usuarios = require('../models/usuarios')(db);
const { requiereLogin } = require('../middleware/seguridad');

const router = express.Router();
// SEGURIDAD: control de acceso. Todas las rutas de este fichero exigen sesión.
router.use(requiereLogin);

// GET /usuarios -> listado de todos los usuarios
router.get('/', async (req, res, next) => {
  try {
    // Datos actuales del usuario de la sesión, leídos de la BD (por si el admin le cambió de grupo).
    const yo = await usuarios.buscarPorId(req.session.usuario.id);
    const lista = await usuarios.listarTodos();
    res.render('usuarios/listado', {
      title: 'Listado de usuarios',
      usuarios: lista,
      yo,
      // SEGURIDAD: con esAdmin la vista decide si enseña el email y el rol (solo al admin).
      esAdmin: req.session.usuario.rol === 'admin',
    });
  } catch (err) {
    next(err);
  }
});

// GET /usuarios/grupo -> usuarios de mi grupo (a los que puedo escribir)
router.get('/grupo', async (req, res, next) => {
  try {
    const yo = await usuarios.buscarPorId(req.session.usuario.id);
    // Solo los de su grupo: son a los que puede escribir.
    const companeros = await usuarios.companerosDeGrupo(req.session.usuario.id);
    res.render('usuarios/grupo', { title: 'Mi grupo', yo, companeros });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
