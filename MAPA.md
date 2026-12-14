# Mapa del proyecto

Gestión de usuarios, grupos y mensajes entre usuarios del mismo grupo (Node.js + Express 4 + Pug + SQLite).

Arrancar: `npm install` → `npm run seed` (crea `db/app.db` con datos de prueba, contraseña `1234`) → `npm run dev` → http://localhost:3000
Usuarios de prueba: `admin` (rol admin, sin grupo), `ana`, `luis`, `marta` (grupo Desarrollo), `pablo`, `sara` (grupo Sistemas).

## Estructura

```
Proyecto Grupal/
├── app.js                  Configura Express: middlewares, sesión, CSRF, variables de las vistas, rutas y errores
├── bin/www                 Arranca el servidor (npm start / npm run dev) en PORT o 3000
├── package.json            Dependencias y scripts: start, dev, initdb, seed, test
├── db/
│   ├── schema.sql          Tablas grupos, usuarios y mensajes (con CHECK, UNIQUE, claves foráneas e índices)
│   ├── conexion.js         Conexión única a SQLite con db.all / db.get / db.run / db.exec en forma de promesas
│   └── init.js             Crea las tablas y, con --seed, carga usuarios y grupos de prueba
├── middleware/
│   └── seguridad.js        requiereLogin, requiereAdmin, csrf e idValido
├── models/
│   ├── usuarios.js         Consultas de usuarios (sin password_hash) y mismoGrupo()
│   └── mensajes.js         Enviar, bandeja, historial, marcar leídos y contar no leídos, con las reglas de acceso
├── routes/
│   ├── login.js     (/)        GET/POST /login, POST /logout
│   ├── admin.js     (/admin)   Listado, alta (con foto, multer) y baja de usuarios. Solo admin
│   ├── grupos.js    (/grupos)  Alta, baja, detalle y asignar/quitar usuarios. Solo admin
│   ├── usuarios.js  (/usuarios) Listado general y "Mi grupo"
│   └── mensajes.js  (/mensajes) Bandeja, conversación y envío
├── views/
│   ├── layout.pug          Plantilla base: menú según la sesión, logout por POST con CSRF
│   ├── mixins.pug          mixin avatar (foto o iniciales)
│   ├── error.pug           Página de error (404/403/500)
│   ├── login.pug
│   ├── admin/              usuarios.pug (listado + baja), nuevo-usuario.pug (alta con foto)
│   ├── grupos/             listado.pug (listado + alta), detalle.pug (miembros, asignar, quitar)
│   ├── usuarios/           listado.pug, grupo.pug
│   └── mensajes/           bandeja.pug, conversacion.pug
├── public/
│   ├── stylesheets/style.css
│   └── uploads/            Fotos subidas (nombre aleatorio; no se suben a git)
├── tests/mensajes.test.js  Pruebas de los modelos con SQLite en memoria (npm test)
└── *.http                  Peticiones de prueba para la extensión REST Client
```

Orden de los middlewares en `app.js` (importa):
`urlencoded/json` (req.body) → `static` (public/) → `session` (req.session) → `csrf` → `res.locals` (usuarioSesion, noLeidos) → routers → 404 → manejador de errores.

## Recorrido de una petición: del login a la página de mensajes

**1. `GET /login`: ver el formulario**
1. `bin/www` recibe la petición y se la pasa a `app.js`.
2. `express.static` no encuentra ningún fichero `/login` en `public/` y la deja pasar.
3. `session` todavía no tiene sesión guardada (saveUninitialized: false).
4. `csrf` (middleware/seguridad.js) crea un token aleatorio, lo guarda en `req.session.csrf` y lo pone en `res.locals.csrf`. Como ahora la sesión tiene datos, se manda la cookie `connect.sid` (httpOnly, sameSite lax).
5. El middleware de `res.locals` pone `usuarioSesion = null`.
6. `routes/login.js` → `GET /login` → `res.render('login')`.
7. `views/login.pug` extiende `layout.pug` y pinta el formulario con `input(type="hidden" name="_csrf" value=csrf)`.

**2. `POST /login`: enviar usuario y contraseña**
1. `express.urlencoded` convierte el formulario en `req.body = { _csrf, usuario, password }`.
2. `session` recupera la sesión con la cookie.
3. `csrf` compara `req.body._csrf` con `req.session.csrf` (timingSafeEqual). Si no coinciden → **403** y se acaba aquí.
4. `routes/login.js` → `POST /login`:
   - `db.get('SELECT ... WHERE usuario = ?', [usuario])`: consulta parametrizada, sin inyección SQL.
   - `bcrypt.compare(password, fila.password_hash)`: si falla el usuario o la contraseña → **401** con el mismo mensaje en los dos casos.
   - `req.session.regenerate()`: id de sesión nuevo (evita la fijación de sesión).
   - `req.session.usuario = { id, nombre, rol }` → `res.redirect('/')`.

**3. `GET /` → `GET /mensajes`: llegar a la bandeja**
1. El router de login no tiene `GET /`, así que responde `app.get('/')` en app.js: hay sesión → redirige a `/mensajes`.
2. El middleware de `res.locals` pone `usuarioSesion` y calcula `noLeidos` con `models/mensajes.js → totalNoLeidos()`.
3. `routes/mensajes.js`: `router.use(requiereLogin)` comprueba que hay `req.session.usuario`. Si no lo hay → redirige a `/login`.
4. `GET /` del router → `mensajes.conversaciones(req.session.usuario.id)`: todas las subconsultas filtran por el usuario de la sesión.
5. `res.render('mensajes/bandeja')` → `views/mensajes/bandeja.pug` (+ `layout.pug`, con el globo de no leídos en el menú, y `mixins.pug` para los avatares).

**4. `GET /mensajes/3`: abrir una conversación**
1. `requiereLogin` → `idValido('3')` (si no es un entero positivo → 404).
2. `mensajes.historial(yo, 3)`: el otro usuario tiene que existir. El `WHERE` solo devuelve mensajes en los que participo yo. Si no compartimos grupo ni hay mensajes previos → **403**.
3. `mensajes.marcarLeidos(yo, 3)` → `res.render('mensajes/conversacion')`. El contenido se pinta con `=`, que escapa el HTML (anti-XSS).

**5. `POST /mensajes/3`: enviar un mensaje**
1. `urlencoded` → `session` → `csrf` (token del formulario) → `requiereLogin` → `idValido`.
2. `mensajes.enviar(req.session.usuario.id, 3, req.body.contenido)`: el remitente siempre sale de la sesión. Se valida el texto (1-1000 caracteres), que no te escribas a ti mismo y que compartáis grupo (consultado en la BD en cada envío). Después se hace el `INSERT` parametrizado.
3. Si hay un error de validación, se guarda en `req.session.aviso`. En todos los casos → `res.redirect('/mensajes/3')` (patrón PRG: recargar la página no reenvía el mensaje).

## Seguridad: dónde está cada cosa

| Medida | Dónde |
|---|---|
| Contraseñas con hash bcrypt | `routes/admin.js` (alta), `routes/login.js` (compare), `db/init.js` (seed) |
| Sesión segura (httpOnly, sameSite, caducidad, regenerate, logout por POST) | `app.js`, `routes/login.js` |
| CSRF en todos los POST | `middleware/seguridad.js` (csrf), campo `_csrf` en cada formulario Pug |
| Control de acceso (login / admin) | `requiereLogin` y `requiereAdmin` en cada router |
| Control de acceso a los mensajes | `models/mensajes.js` (enviar, historial, marcarLeidos) y `models/usuarios.js` (mismoGrupo) |
| SQL parametrizado (`?`) | `db/conexion.js` y todas las consultas |
| Validación de ids y datos en el servidor | `idValido`, validaciones de `routes/admin.js` y `routes/grupos.js`, CHECK de `schema.sql` |
| Subida de fotos segura (tipo, tamaño y nombre aleatorio) | `routes/admin.js` (multer) |
| XSS: salida escapada con `=` / `#{}` | todas las vistas Pug |
| No mostrar errores internos | manejador de errores de `app.js` y `views/error.pug` |
