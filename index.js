// =============================
// MINEWATERNW PRO PANEL (FIREBASE VERSION - FINAL)
// =============================

// npm init -y
// npm install express express-session bcrypt firebase-admin

const express = require("express");
const session = require("express-session");
const bcrypt = require("bcrypt");
const admin = require("firebase-admin");

// 🔑 FIREBASE CONFIG
const serviceAccount = require("./firebase.json");

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.use(session({
  secret: "minewater-secret",
  resave: false,
  saveUninitialized: false
}));

// =============================
// INIT OWNER + SETTINGS
// =============================

(async () => {
  const users = await db.collection("users").where("username", "==", "owner").get();

  if (users.empty) {
    const hash = await bcrypt.hash("admin123", 10);

    await db.collection("users").add({
      username: "owner",
      password: hash,
      role: "owner",
      mustChangePassword: false
    });

    console.log("Owner creado: owner/admin123");
  }

  const settings = await db.collection("settings").doc("main").get();

  if (!settings.exists) {
    await db.collection("settings").doc("main").set({
      nombreWeb: "MineWaterNW",
      color: "#00bfff",
      descripcion: "Servidor Minecraft PRO"
    });
  }
})();

// =============================
// MIDDLEWARE
// =============================

function isAuth(req, res, next) {
  if (!req.session.user) return res.redirect("/login");
  next();
}

function isOwner(req, res, next) {
  if (req.session.user.role !== "owner") return res.send("No permitido");
  next();
}

// =============================
// UI BASE
// =============================

function layout(title, content, color = "#00bfff") {
  return `
  <body style="margin:0;font-family:sans-serif;background:#0f172a;color:white;">
    <div style="padding:20px;background:${color}">
      <h1>${title}</h1>
    </div>
    <div style="padding:20px">
      ${content}
    </div>
  </body>
  `;
}

// =============================
// PUBLIC
// =============================

app.get("/", async (req, res) => {
  const sDoc = await db.collection("settings").doc("main").get();
  const s = sDoc.data();

  const anunciosSnap = await db.collection("anuncios").get();

  let list = "";
  anunciosSnap.forEach(doc => {
    const a = doc.data();
    list += `
      <div style='background:#1e293b;padding:15px;margin:10px;border-radius:10px;'>
        <h3>${a.titulo}</h3>
        <p>${a.contenido}</p>
      </div>
    `;
  });

  res.send(layout(s.nombreWeb, `
    <p>${s.descripcion}</p>
    <a href="/login"><button>Login</button></a>
    <h2>Anuncios</h2>
    ${list}
  `, s.color));
});

// =============================
// LOGIN
// =============================

app.get("/login", (req, res) => {
  res.send(layout("Login", `
    <form method="POST">
      <input name="username" required placeholder="User"/><br><br>
      <input name="password" type="password" required/><br><br>
      <button>Entrar</button>
    </form>
  `));
});

app.post("/login", async (req, res) => {
  const { username, password } = req.body;

  const snap = await db.collection("users").where("username", "==", username).get();

  if (snap.empty) return res.send("No existe");

  let userDoc;
  snap.forEach(doc => userDoc = doc);

  const user = userDoc.data();

  const valid = await bcrypt.compare(password, user.password);
  if (!valid) return res.send("Password incorrecta");

  req.session.user = { id: userDoc.id, ...user };

  if (user.mustChangePassword) return res.redirect("/change-password");

  res.redirect("/dashboard");
});

// =============================
// CHANGE PASSWORD
// =============================

app.get("/change-password", isAuth, (req, res) => {
  res.send(layout("Cambiar contraseña", `
    <form method="POST">
      <input name="password" type="password" required/>
      <button>Cambiar</button>
    </form>
  `));
});

app.post("/change-password", isAuth, async (req, res) => {
  const hash = await bcrypt.hash(req.body.password, 10);

  await db.collection("users").doc(req.session.user.id).update({
    password: hash,
    mustChangePassword: false
  });

  res.redirect("/dashboard");
});

// =============================
// DASHBOARD
// =============================

app.get("/dashboard", isAuth, (req, res) => {
  res.send(layout("Dashboard", `
    <p>Bienvenido ${req.session.user.username}</p>
    <a href="/admin">Admin</a><br><br>
    <a href="/users">Usuarios</a><br><br>
    <a href="/logout">Salir</a>
  `));
});

app.get("/logout", (req, res) => {
  req.session.destroy();
  res.redirect("/");
});

// =============================
// ADMIN
// =============================

app.get("/admin", isAuth, isOwner, async (req, res) => {
  const s = (await db.collection("settings").doc("main").get()).data();

  res.send(layout("Admin", `
    <h3>⚙️ Web</h3>
    <form method="POST" action="/settings">
      <input name="nombreWeb" value="${s.nombreWeb}"/><br>
      <input name="color" value="${s.color}"/><br>
      <input name="descripcion" value="${s.descripcion}"/><br>
      <button>Guardar</button>
    </form>

    <h3>👤 Crear user</h3>
    <form method="POST" action="/create-user">
      <input name="username" required/>
      <input name="password" required/>
      <input name="role" placeholder="role"/>
      <button>Crear</button>
    </form>

    <h3>📢 Anuncio</h3>
    <form method="POST" action="/create-anuncio">
      <input name="titulo"/>
      <textarea name="contenido"></textarea>
      <button>Crear</button>
    </form>
  `, s.color));
});

app.post("/settings", isAuth, isOwner, async (req, res) => {
  await db.collection("settings").doc("main").update(req.body);
  res.redirect("/admin");
});

// =============================
// USERS
// =============================

app.get("/users", isAuth, isOwner, async (req, res) => {
  const snap = await db.collection("users").get();

  let list = "";
  snap.forEach(doc => {
    const u = doc.data();

    list += `
      <div style='background:#1e293b;padding:10px;margin:5px'>
        ${u.username} (${u.role})
        <form method='POST' action='/reset-pass' style='display:inline'>
          <input type='hidden' name='id' value='${doc.id}'/>
          <button>Reset</button>
        </form>
      </div>
    `;
  });

  res.send(layout("Usuarios", list));
});

app.post("/reset-pass", isAuth, isOwner, async (req, res) => {
  const hash = await bcrypt.hash("123456", 10);

  await db.collection("users").doc(req.body.id).update({
    password: hash,
    mustChangePassword: true
  });

  res.redirect("/users");
});

// =============================
// CREATE
// =============================

app.post("/create-user", isAuth, isOwner, async (req, res) => {
  const hash = await bcrypt.hash(req.body.password, 10);

  await db.collection("users").add({
    username: req.body.username,
    password: hash,
    role: req.body.role || "user",
    mustChangePassword: true
  });

  res.redirect("/admin");
});

app.post("/create-anuncio", isAuth, isOwner, async (req, res) => {
  await db.collection("anuncios").add({
    titulo: req.body.titulo,
    contenido: req.body.contenido
  });

  res.redirect("/admin");
});

// =============================
// START
// =============================

app.listen(PORT, () => {
  console.log("🔥 MineWaterNW Firebase corriendo en puerto " + PORT);
});
