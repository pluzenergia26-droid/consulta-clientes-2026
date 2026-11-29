const ALIAS = {
  sector: ["sector"],
  periodo: ["periodo"],
  mes: ["mes"],
  cliente: ["cliente", "codigo_cliente", "cod_cliente", "suministro"],
  nombre: ["nombre_cliente", "nombre del cliente", "nombre cliente", "razon_social", "razon social"],
  estado: ["estado_reparto", "estado reparto", "estado"],
  emision: ["fecha_emision_factura", "fecha_emision", "emision factura"],
  inicio: ["fecha_reparto_inicio_informado", "fecha_reparto", "inicio reparto"],
  termino: ["fecha_termino_sector_repartido", "fecha_termino", "termino reparto"],
  vencimiento: ["fecha_vencimiento_factura", "fecha_vencimiento", "vencimiento"],
  diasPago: ["dias_pago_tras_recepcion_vs_vencimiento", "dias_pago_t", "dias pago vs venc."],
  diasLsf: ["dias_reales_reparto_lsf", "dias_lsf", "dias lsf"]
};

let registros = [];
let filtrados = [];

const $ = id => document.getElementById(id);

function norm(v) {
  return String(v ?? "")
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function normalizarCodigo7(val) {
  const limpio = String(val ?? "").replace(/^["']+|["']+$/g, "").trim();
  if (!limpio) return "";
  const soloDigitos = limpio.replace(/\D/g, "");
  if (!soloDigitos) return limpio;
  return soloDigitos.slice(-7).padStart(7, "0");
}

function fmtFecha(val) {
  if (!val || val === "NaT") return "-";
  const s = String(val).trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) return s;
  const p = s.slice(0, 10).split("-");
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : s;
}

function esc(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function detectarSep(linea) {
  const pyc = (linea.match(/;/g) || []).length;
  const com = (linea.match(/,/g) || []).length;
  const tab = (linea.match(/\t/g) || []).length;
  if (tab > com && tab >= pyc) return "\t";
  return pyc > com ? ";" : ",";
}

function partirLinea(linea, sep) {
  const res = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < linea.length; i++) {
    const ch = linea[i];
    if (ch === '"') {
      if (q && linea[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        q = !q;
      }
    } else if (ch === sep && !q) {
      res.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  res.push(cur.trim());
  return res;
}

function cargarCSV(texto, fuente) {
  const limpio = String(texto ?? "").replace(/^\uFEFF/, "");
  const lineas = limpio.split(/\r?\n/).filter(l => l.trim() !== "");
  if (lineas.length < 2) {
    $("estado").textContent = `No se encontraron filas válidas en ${fuente}.`;
    return;
  }

  const sep = detectarSep(lineas[0]);
  const headers = partirLinea(lineas[0], sep);
  const mapa = {};
  headers.forEach((h, idx) => {
    const nh = norm(h);
    for (const [campo, lista] of Object.entries(ALIAS)) {
      if (lista.includes(nh) && mapa[campo] === undefined) mapa[campo] = idx;
    }
  });

  const get = (fila, campo) => {
    const i = mapa[campo];
    return i !== undefined ? String(fila[i] ?? "").trim() : "";
  };

  const nuevos = [];
  for (let i = 1; i < lineas.length; i++) {
    const f = partirLinea(lineas[i], sep);
    if (!f.some(c => c !== "")) continue;
    nuevos.push({
      sector: get(f, "sector"),
      periodo: get(f, "periodo"),
      mes: get(f, "mes"),
      cliente: normalizarCodigo7(get(f, "cliente")),
      nombre: get(f, "nombre"),
      estado: get(f, "estado"),
      emision: get(f, "emision"),
      inicio: get(f, "inicio"),
      termino: get(f, "termino"),
      vencimiento: get(f, "vencimiento"),
      diasPago: get(f, "diasPago"),
      diasLsf: get(f, "diasLsf")
    });
  }

  registros = nuevos;

  const sectores = [...new Set(registros.map(r => r.sector).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, "es", { numeric: true })
  );
  const meses = [...new Set(registros.map(r => r.mes).filter(Boolean))];

  $("qSector").innerHTML =
    '<option value="">Todos los sectores</option>' +
    sectores.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join("");

  $("qMes").innerHTML =
    '<option value="">Todos los meses</option>' +
    meses.map(m => `<option value="${esc(m)}">${esc(m)}</option>`).join("");

  $("estado").textContent = `Cargado desde ${fuente}: ${registros.length.toLocaleString("es-PE")} registros (7 dígitos).`;
  buscar();
}

function buscar() {
  const rawCod = $("qCliente").value.trim();
  const digitosBuscados = rawCod.replace(/\D/g, "");
  const cod7 = digitosBuscados ? digitosBuscados.slice(-7).padStart(7, "0") : "";
  const nom = norm($("qNombre").value);
  const sec = $("qSector").value;
  const mes = $("qMes").value;

  $("kCodigo").textContent = rawCod ? (digitosBuscados ? cod7 : rawCod) : "-";

  const hayFiltro = Boolean(rawCod || nom || sec || mes);
  filtrados = registros.filter(r => {
    const cli7 = String(r.cliente || "");
    const mCod =
      !rawCod ||
      (digitosBuscados
        ? cli7.includes(digitosBuscados) || cli7 === cod7
        : norm(cli7).includes(norm(rawCod)));
    const mNom = !nom || norm(r.nombre).includes(nom);
    const mSec = !sec || r.sector === sec;
    const mMes = !mes || r.mes === mes;
    return mCod && mNom && mSec && mMes;
  });

  $("kTotal").textContent = filtrados.length.toLocaleString("es-PE");
  $("btnExportar").disabled = filtrados.length === 0;

  if (!hayFiltro) {
    $("kNombre").textContent = registros.length
      ? `${registros.length.toLocaleString("es-PE")} registros listos`
      : "-";
    $("kSector").textContent = "-";
    $("tbody").innerHTML = `<tr><td colspan="12" class="vacio">${
      registros.length
        ? "Escriba un código de 7 dígitos o nombre, o elija sector/mes."
        : "Sin datos cargados."
    }</td></tr>`;
    return;
  }

  if (!filtrados.length) {
    $("kNombre").textContent = "Sin coincidencias";
    $("kSector").textContent = "-";
    $("tbody").innerHTML = `<tr><td colspan="12" class="vacio">No se encontraron registros con los filtros aplicados.</td></tr>`;
    return;
  }

  const nombres = [...new Set(filtrados.map(r => r.nombre).filter(Boolean))];
  const sectores = [...new Set(filtrados.map(r => r.sector).filter(Boolean))];
  $("kNombre").textContent = nombres.length === 1 ? nombres[0] : `${nombres.length} clientes`;
  $("kSector").textContent = sectores.length === 1 ? sectores[0] : sectores.join(", ");

  $("tbody").innerHTML = filtrados
    .slice(0, 300)
    .map(
      r => `
      <tr>
        <td><b>${esc(r.sector)}</b></td>
        <td>${esc(r.periodo)}</td>
        <td>${esc(r.mes)}</td>
        <td><b>${esc(r.cliente)}</b></td>
        <td>${esc(r.nombre)}</td>
        <td>${esc(r.estado)}</td>
        <td>${esc(fmtFecha(r.emision))}</td>
        <td>${esc(fmtFecha(r.inicio))}</td>
        <td>${esc(fmtFecha(r.termino))}</td>
        <td>${esc(fmtFecha(r.vencimiento))}</td>
        <td>${esc(r.diasPago)}</td>
        <td>${esc(r.diasLsf)}</td>
      </tr>
    `
    )
    .join("");
}

async function intentarAutoCarga() {
  try {
    const resp = await fetch(`datos.csv?t=${Date.now()}`, { cache: "no-store" });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    $("estado").textContent = "Cargando datos.csv...";
    const txt = await resp.text();
    cargarCSV(txt, "datos.csv");
  } catch (_) {
    $("estado").textContent =
      "No se cargó datos.csv automáticamente. Selecciónalo con el botón superior derecho o pégalo abajo.";
    buscar();
  }
}

$("btnCargarTexto").addEventListener("click", () => {
  $("estado").textContent = "Procesando texto CSV...";
  setTimeout(() => cargarCSV($("textoCsv").value, "texto pegado"), 20);
});

$("btnBorrarTexto").addEventListener("click", () => {
  $("textoCsv").value = "";
});

$("archivoCsv").addEventListener("change", e => {
  const f = e.target.files?.[0];
  if (!f) return;
  $("estado").textContent = `Leyendo ${f.name} (${(f.size / (1024 * 1024)).toFixed(1)} MB)...`;
  const reader = new FileReader();
  reader.onload = ev => {
    $("estado").textContent = `Procesando ${f.name}...`;
    setTimeout(() => cargarCSV(String(ev.target?.result || ""), f.name), 20);
  };
  reader.readAsText(f, "UTF-8");
});

[$("qCliente"), $("qNombre")].forEach(i => i.addEventListener("input", buscar));
[$("qSector"), $("qMes")].forEach(s => s.addEventListener("change", buscar));

$("btnLimpiar").addEventListener("click", () => {
  $("qCliente").value = "";
  $("qNombre").value = "";
  $("qSector").value = "";
  $("qMes").value = "";
  buscar();
});

$("btnExportar").addEventListener("click", () => {
  if (!filtrados.length) return;
  const cols = [
    "sector",
    "periodo",
    "mes",
    "cliente",
    "nombre",
    "estado",
    "emision",
    "inicio",
    "termino",
    "vencimiento",
    "diasPago",
    "diasLsf"
  ];
  const csv = [
    cols.join(";"),
    ...filtrados.map(r =>
      cols.map(c => `"${String(r[c] ?? "").replace(/"/g, '""')}"`).join(";")
    )
  ].join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "consulta_filtrada.csv";
  a.click();
});

intentarAutoCarga();