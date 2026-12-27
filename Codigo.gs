// La clave de moderador va en Configuración del proyecto > Propiedades de la secuencia de comandos, con el nombre CLAVE.
const MAX_JUGADORES = 200;

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Entrena a Tuerca')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function leer_() {
  const props = PropertiesService.getScriptProperties().getProperties();
  const ronda = Number(props.ronda || 1);
  const lista = Object.keys(props).filter(k => k.startsWith('p_'))
    .map(k => Object.assign({ id: k.slice(2) }, JSON.parse(props[k])))
    .filter(j => j.r === ronda)
    .sort((a, b) => b.p - a.p || a.t - b.t);
  return { ronda, lista };
}

function guardarJugador_(id, j) {
  PropertiesService.getScriptProperties().setProperty('p_' + id, JSON.stringify(j));
}

// Los jugadores nunca reciben los id de los demás.
function vista_(id, lista) {
  const yo = lista.findIndex(j => j.id === id);
  return { fuera: !!id && yo < 0, yo, lista: lista.map(j => ({ n: j.n, c: j.c, p: j.p, d: j.d })) };
}

function entrar(apodo, color) {
  const n = String(apodo).replace(/\s+/g, ' ').trim().slice(0, 12);
  if (!n) return { error: 'Escribe un apodo.' };
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const { ronda, lista } = leer_();
    if (lista.length >= MAX_JUGADORES) return { error: 'La partida está llena.' };
    if (lista.some(j => j.n.toLowerCase() === n.toLowerCase())) return { error: 'Ese apodo ya está en uso. Prueba con otro.' };
    const id = Utilities.getUuid();
    guardarJugador_(id, { n, c: Math.min(5, Math.max(0, Number(color) | 0)), p: 0, d: 0, r: ronda, t: Date.now() });
    return { id };
  } finally {
    lock.releaseLock();
  }
}

function guardar(id, puntos, avance) {
  const { lista } = leer_();
  const j = lista.find(x => x.id === id);
  const d = Number(avance), p = Number(puntos);
  // Solo se acepta avanzar, y nunca más de 150 puntos por pregunta.
  if (j && Number.isInteger(d) && Number.isInteger(p) && d > j.d && d <= 12 && p >= j.p && p <= d * 150) {
    Object.assign(j, { p, d, t: Date.now() });
    guardarJugador_(id, { n: j.n, c: j.c, p, d, r: j.r, t: j.t });
    lista.sort((a, b) => b.p - a.p || a.t - b.t);
  }
  return vista_(id, lista);
}

function ver(id) {
  return vista_(id, leer_().lista);
}

function moderar(clave, accion, id) {
  const props = PropertiesService.getScriptProperties();
  const correcta = props.getProperty('CLAVE') || '';
  if (correcta.length < 6) return { error: 'Falta la propiedad CLAVE, de 6 caracteres o más, en Apps Script.' };
  if (clave !== correcta) {
    Utilities.sleep(1000);
    return { error: 'Clave incorrecta.' };
  }
  if (accion === 'quitar') props.deleteProperty('p_' + id);
  if (accion === 'reiniciar') {
    const lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      props.setProperty('ronda', String(leer_().ronda + 1));
      props.getKeys().filter(k => k.startsWith('p_')).forEach(k => props.deleteProperty(k));
    } finally {
      lock.releaseLock();
    }
  }
  return { url: ScriptApp.getService().getUrl(), lista: leer_().lista.map(j => ({ id: j.id, n: j.n, c: j.c, p: j.p, d: j.d })) };
}

// Recibe las llamadas de la web publicada en GitHub Pages.
function doPost(e) {
  const { f, a } = JSON.parse(e.postData.contents);
  const acciones = { entrar, guardar, ver, moderar };
  const r = Object.hasOwn(acciones, f) ? acciones[f](...a) : { error: 'Acción desconocida.' };
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}
