// Mi Día: eventos de hoy + clima. Widget para Scriptable (iPhone).
// Tamaños: chico, mediano, grande y pantalla de bloqueo.

const AJUSTES = {
  // Calendarios a mostrar, con el nombre exacto. Vacío = todos.
  // Ejemplo: ["Trabajo", "Personal"]
  calendarios: [],
  // true = los eventos que ya terminaron siguen apareciendo, en gris.
  mostrarTerminados: false,
  // Cada cuántos minutos pedir una actualización (iOS decide el momento exacto).
  minutosRefresco: 30,
};

const C = {
  fondo: Color.dynamic(new Color("#FFFFFF"), new Color("#1C1C1E")),
  texto: Color.dynamic(new Color("#1C1C1E"), new Color("#F5F5F7")),
  suave: Color.dynamic(new Color("#6B6B70"), new Color("#A1A1A8")),
  clima: Color.dynamic(new Color("#C77700"), new Color("#FFC83D")),
  lluvia: Color.dynamic(new Color("#1F6FC4"), new Color("#6CB4FF")),
};

const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

const ahora = new Date();
const hh = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const inicioDelDia = (mas) => new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + mas);

// ---------- Datos ----------

const fm = FileManager.local();
const rutaCache = fm.joinPath(fm.documentsDirectory(), "mi-dia-cache.json");

function leerCache() {
  try {
    return fm.fileExists(rutaCache) ? JSON.parse(fm.readString(rutaCache)) : {};
  } catch (e) {
    return {};
  }
}

async function buscarUbicacion(cache) {
  try {
    Location.setAccuracyToThreeKilometers();
    const p = await Location.current();
    // Dos decimales (cerca de 1 km) alcanzan para el clima.
    const u = { lat: Number(p.latitude.toFixed(2)), lon: Number(p.longitude.toFixed(2)), lugar: "" };
    try {
      const [l] = await Location.reverseGeocode(u.lat, u.lon, "es");
      u.lugar = l.locality || l.subAdministrativeArea || l.administrativeArea || "";
    } catch (e) {
      // Sin nombre de ciudad el clima funciona igual.
    }
    return u;
  } catch (e) {
    return cache.ubicacion || null;
  }
}

// Si falla la ubicación o internet, usa el último clima guardado (hasta 12 horas).
async function buscarClima() {
  const cache = leerCache();
  const u = await buscarUbicacion(cache);
  if (u) {
    try {
      const req = new Request(
        `https://api.open-meteo.com/v1/forecast?latitude=${u.lat}&longitude=${u.lon}` +
        "&current=temperature_2m,weather_code,is_day" +
        "&hourly=temperature_2m,weather_code,is_day" +
        "&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max" +
        "&timezone=auto&forecast_days=1&forecast_hours=7"
      );
      req.timeoutInterval = 10;
      const r = await req.loadJSON();
      const clima = {
        lugar: u.lugar,
        temp: Math.round(r.current.temperature_2m),
        codigo: r.current.weather_code,
        dia: r.current.is_day === 1,
        max: Math.round(r.daily.temperature_2m_max[0]),
        min: Math.round(r.daily.temperature_2m_min[0]),
        lluvia: r.daily.precipitation_probability_max[0] || 0,
        horas: r.hourly.time.slice(1, 7).map((t, i) => ({
          hora: t.slice(11, 13),
          temp: Math.round(r.hourly.temperature_2m[i + 1]),
          codigo: r.hourly.weather_code[i + 1],
          dia: r.hourly.is_day[i + 1] === 1,
        })),
        cuando: ahora.getTime(),
      };
      fm.writeString(rutaCache, JSON.stringify({ ubicacion: u, clima }));
      return clima;
    } catch (e) {
      console.warn(`Clima: ${e}`);
    }
  }
  const viejo = cache.clima;
  if (viejo && ahora.getTime() - viejo.cuando < 12 * 3600 * 1000) {
    return { ...viejo, guardado: true };
  }
  return null;
}

async function eventosDelDia(mas) {
  const desde = inicioDelDia(mas);
  const hasta = inicioDelDia(mas + 1);
  const todos = await CalendarEvent.between(desde, hasta, []);
  return todos
    .filter((e) => e.startDate < hasta && (e.endDate > desde || e.startDate >= desde))
    .filter((e) => !AJUSTES.calendarios.length || AJUSTES.calendarios.includes(e.calendar.title))
    .sort((a, b) => (b.isAllDay - a.isAllDay) || (a.startDate - b.startDate));
}

const termino = (e) => !e.isAllDay && e.endDate <= ahora;

async function buscarAgenda() {
  try {
    const hoy = await eventosDelDia(0);
    const pendientes = hoy.filter((e) => !termino(e));
    if (pendientes.length || (AJUSTES.mostrarTerminados && hoy.length)) {
      return { titulo: "Hoy", eventos: AJUSTES.mostrarTerminados ? hoy : pendientes, pendientes };
    }
    // Hoy ya no queda nada: adelanta lo de mañana.
    const manana = await eventosDelDia(1);
    return { titulo: manana.length ? "Mañana" : "Hoy", eventos: manana, pendientes: [] };
  } catch (e) {
    console.warn(`Calendario: ${e}`);
    return { titulo: "Hoy", eventos: [], pendientes: [], error: true };
  }
}

function describirClima(codigo, dia) {
  if (codigo === 0) return dia ? ["sun.max.fill", "Despejado"] : ["moon.stars.fill", "Despejado"];
  if (codigo <= 2) return [dia ? "cloud.sun.fill" : "cloud.moon.fill", "Algo nublado"];
  if (codigo === 3) return ["cloud.fill", "Nublado"];
  if (codigo <= 48) return ["cloud.fog.fill", "Niebla"];
  if (codigo <= 57) return ["cloud.drizzle.fill", "Llovizna"];
  if (codigo <= 67 || (codigo >= 80 && codigo <= 82)) return ["cloud.rain.fill", "Lluvia"];
  if (codigo <= 86) return ["cloud.snow.fill", "Nieve"];
  return ["cloud.bolt.rain.fill", "Tormenta"];
}

// ---------- Dibujo ----------

function texto(donde, contenido, fuente, color = C.texto) {
  const t = donde.addText(String(contenido));
  t.font = fuente;
  t.textColor = color;
  t.lineLimit = 1;
  return t;
}

function icono(donde, nombre, tam, color = C.clima) {
  const i = donde.addImage(SFSymbol.named(nombre).image);
  i.imageSize = new Size(tam, tam);
  i.tintColor = color;
  return i;
}

function fila(donde, separacion = 0) {
  const s = donde.addStack();
  s.layoutHorizontally();
  s.centerAlignContent();
  s.spacing = separacion;
  return s;
}

function horario(e) {
  if (e.isAllDay || (e.startDate < inicioDelDia(0) && e.endDate >= inicioDelDia(1))) return "Todo el día";
  if (e.startDate <= ahora && e.endDate > ahora) return "Ahora";
  return hh(e.startDate);
}

function dibujarEventos(donde, agenda, cuantos, tam) {
  if (!agenda.eventos.length) {
    const aviso = agenda.error
      ? "Sin acceso al calendario. Tocá para dar permiso."
      : "Nada pendiente hoy ni mañana.";
    const t = texto(donde, aviso, Font.systemFont(tam), C.suave);
    t.lineLimit = 3;
    return;
  }
  agenda.eventos.slice(0, cuantos).forEach((e, i) => {
    if (i) donde.addSpacer(tam >= 14 ? 8 : 5);
    const f = fila(donde, 6);
    const barra = f.addStack();
    barra.size = new Size(3, tam + 3);
    barra.cornerRadius = 1.5;
    barra.backgroundColor = e.calendar.color;
    const hecho = termino(e);
    texto(f, e.title || "Sin título", Font.mediumSystemFont(tam), hecho ? C.suave : C.texto);
    f.addSpacer();
    // En el chico, "Todo el día" le saca lugar al título.
    const hora = horario(e);
    if (tam > 12 || hora !== "Todo el día") {
      texto(f, hora, Font.systemFont(tam - 2), C.suave).minimumScaleFactor = 0.8;
    }
  });
}

function encabezado(donde, agenda, cuantos, tam) {
  const f = fila(donde, 4);
  const d = inicioDelDia(agenda.titulo === "Mañana" ? 1 : 0);
  const titulo = agenda.titulo === "Mañana" ? "Mañana" : `${DIAS[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()]}`;
  texto(f, titulo, Font.boldSystemFont(tam));
  f.addSpacer();
  const resto = agenda.eventos.length - cuantos;
  if (resto > 0) texto(f, `+${resto} más`, Font.systemFont(tam - 2), C.suave);
}

function maxMin(donde, clima, tam) {
  texto(donde, `${clima.max}° / ${clima.min}°`, Font.systemFont(tam), C.suave);
}

function lluvia(donde, clima, tam) {
  const f = fila(donde, 3);
  icono(f, "drop.fill", tam - 1, C.lluvia);
  texto(f, `${clima.lluvia}%`, Font.systemFont(tam), C.suave);
}

function lugar(clima) {
  return clima.guardado ? `Clima de ${hh(new Date(clima.cuando))}` : clima.lugar || "Clima";
}

function chico(w, agenda, clima) {
  const f = fila(w, 5);
  if (clima) {
    icono(f, describirClima(clima.codigo, clima.dia)[0], 20);
    texto(f, `${clima.temp}°`, Font.semiboldSystemFont(20));
    f.addSpacer();
    maxMin(f, clima, 11);
  } else {
    texto(f, "Clima no disponible", Font.systemFont(11), C.suave);
  }
  w.addSpacer(9);
  encabezado(w, agenda, 3, 12);
  w.addSpacer(6);
  dibujarEventos(w, agenda, 3, 12);
  w.addSpacer();
}

function mediano(w, agenda, clima) {
  const f = w.addStack();
  f.layoutHorizontally();
  f.topAlignContent();

  const izq = f.addStack();
  izq.layoutVertically();
  izq.size = new Size(92, 0);
  if (clima) {
    const [simbolo, nombre] = describirClima(clima.codigo, clima.dia);
    texto(izq, lugar(clima), Font.boldSystemFont(12)).minimumScaleFactor = 0.75;
    izq.addSpacer(8);
    const t = fila(izq, 5);
    icono(t, simbolo, 26);
    texto(t, `${clima.temp}°`, Font.semiboldSystemFont(28));
    izq.addSpacer(6);
    texto(izq, nombre, Font.systemFont(12));
    izq.addSpacer(2);
    maxMin(izq, clima, 12);
    izq.addSpacer(2);
    lluvia(izq, clima, 12);
  } else {
    texto(izq, "Clima no disponible", Font.systemFont(12), C.suave).lineLimit = 2;
  }

  f.addSpacer(14);
  const der = f.addStack();
  der.layoutVertically();
  encabezado(der, agenda, 4, 13);
  der.addSpacer(8);
  dibujarEventos(der, agenda, 4, 13);
  w.addSpacer();
}

function grande(w, agenda, clima) {
  if (clima) {
    const [simbolo, nombre] = describirClima(clima.codigo, clima.dia);
    const f = fila(w, 8);
    icono(f, simbolo, 34);
    texto(f, `${clima.temp}°`, Font.semiboldSystemFont(36));
    f.addSpacer();
    const d = f.addStack();
    d.layoutVertically();
    texto(d, lugar(clima), Font.boldSystemFont(13));
    d.addSpacer(2);
    texto(d, nombre, Font.systemFont(12));
    d.addSpacer(2);
    const m = fila(d, 6);
    maxMin(m, clima, 12);
    lluvia(m, clima, 12);
    // Con datos guardados, las horas ya pasaron: no se muestran.
    if (!clima.guardado) {
      w.addSpacer(12);
      const h = fila(w);
      clima.horas.forEach((x, i) => {
        if (i) h.addSpacer();
        const c = h.addStack();
        c.layoutVertically();
        c.spacing = 3;
        texto(c, `${x.hora} h`, Font.systemFont(11), C.suave);
        icono(c, describirClima(x.codigo, x.dia)[0], 16);
        texto(c, `${x.temp}°`, Font.mediumSystemFont(12));
      });
    }
  } else {
    texto(w, "Clima no disponible", Font.systemFont(13), C.suave);
  }
  w.addSpacer(16);
  encabezado(w, agenda, 7, 15);
  w.addSpacer(9);
  dibujarEventos(w, agenda, 7, 14);
  w.addSpacer();
}

function bloqueo(w, agenda, clima, enLinea) {
  // Primero lo que tiene hora y no terminó; si no hay, lo de todo el día.
  const quedan = agenda.eventos.filter((x) => !termino(x));
  const e = quedan.find((x) => !x.isAllDay) || quedan[0];
  const temp = clima ? `${clima.temp}°` : "";
  const cuando = e ? (agenda.titulo === "Mañana" ? `Mañana ${horario(e)}` : horario(e)) : "";
  const vacio = agenda.error ? "Sin acceso al calendario" : "Nada pendiente";
  if (enLinea) {
    w.addText([temp, e ? `${cuando} ${e.title}` : vacio].filter(Boolean).join(" · "));
    return;
  }
  const blanco = Color.white();
  if (clima) {
    const f = fila(w, 4);
    icono(f, describirClima(clima.codigo, clima.dia)[0], 14, blanco);
    texto(f, `${temp}  ${clima.max}° / ${clima.min}°`, Font.semiboldSystemFont(13), blanco);
  }
  texto(w, e ? e.title : vacio, Font.semiboldSystemFont(13), blanco);
  if (e) texto(w, cuando, Font.systemFont(12), blanco);
}

function armar(tamano, agenda, clima) {
  const w = new ListWidget();
  w.url = agenda.error ? URLScheme.forRunningScript() : "calshow://";
  const refresco = ahora.getTime() + AJUSTES.minutosRefresco * 60000;
  // Si antes termina un evento, actualiza ahí para sacarlo de la lista.
  const cortes = agenda.pendientes.filter((e) => !e.isAllDay).map((e) => e.endDate.getTime());
  w.refreshAfterDate = new Date(Math.min(refresco, inicioDelDia(1).getTime(), ...cortes));

  if (tamano.startsWith("accessory")) {
    bloqueo(w, agenda, clima, tamano === "accessoryInline");
    return w;
  }
  w.backgroundColor = C.fondo;
  w.setPadding(14, 14, 12, 14);
  if (tamano === "small") chico(w, agenda, clima);
  else if (tamano === "medium") mediano(w, agenda, clima);
  else grande(w, agenda, clima);
  return w;
}

// ---------- Arranque ----------

const [agenda, clima] = await Promise.all([buscarAgenda(), buscarClima()]);

if (config.runsInWidget || config.runsInAccessoryWidget) {
  Script.setWidget(armar(config.widgetFamily || "medium", agenda, clima));
} else {
  await armar("medium", agenda, clima).presentMedium();
}
Script.complete();
