let ACTIVE_DB = { cols: [], rows: [] };
let idx = {};
let resultadosFiltrados = [];

const ALIAS = {
  sector: ["Sector", "sector"],
  periodo: ["Periodo", "Período", "periodo"],
  mes: ["Mes", "mes"],
  cliente: ["Cliente", "Codigo_Cliente", "Código_Cliente", "Suministro"],
  nombre: ["Nombre_Cliente", "Nombre del Cliente", "Nombre Cliente", "Razon_Social", "Razón Social"],
  estado: ["Estado_Reparto", "Estado Reparto", "Estado"],
  emision: ["Fecha_Emision_Factura", "Fecha_Emisión_Factura", "Emisión Factura", "Emision Factura"],
  inicio: ["Fecha_Reparto_Inicio_Informado", "Inicio Reparto", "Fecha_Inicio_Reparto"],
  termino: ["Fecha_Termino_Sector_Repartido", "Término Reparto", "Termino Reparto", "Fecha_Termino_Reparto"],
  vencimiento: ["Fecha_Vencimiento_Factura", "Vencimiento", "Fecha_Vencimiento"],
  diasPago: ["Dias_Pago_Tras_Recepcion_vs_Vencimiento", "Días Pago vs Venc.", "Dias Pago vs Venc."],
  diasLsf: ["Dias_Reales_Reparto_LSF", "Días LSF", "Dias LSF"]
};

function normalizarNombre(str) {
  return String(str || "")
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function getColIndex(campoCanonico) {
  if (idx[campoCanonico] !== undefined) return idx[campoCanonico];
  const candidatos = ALIAS[campoCanonico] || [campoCanonico];
  for (const cand of candidatos) {
    const pos = ACTIVE_DB.cols.findIndex(c => normalizarNombre(c) === normalizarNombre(cand));
    if (pos !== -1) {
      idx[campoCanonico] = pos;
      return pos;
    }
  }
  return -1;
}

function getVal(row, campoCanonico) {
  const pos = getColIndex(campoCanonico);
  return pos >= 0 ? (row[pos] ?? "") : "";
}

function rebuildIndex() {
  idx = {};
  ACTIVE_DB.cols.forEach((c, i) => {
    idx[c] = i;
  });
  Object.keys(ALIAS).forEach(k => getColIndex(k));
}

function fmtDate(val) {
  if (!val || val === "NaT") return "-";
  const str = String(val).trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(str)) return str;
  const parts = str.slice(0, 10).split("-");
  if (parts.length !== 3) return str;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function fmtDias(val) {
  if (val === "" || val === null || val === undefined) return "-";
  const num = Number(String(val).replace(",", "."));
  if (Number.isNaN(num)) return val;
  const cls = num <= 5 ? "badge-warn" : "badge-ok";
  return `<span class="${cls}">${num} días</span>`;
}

function detectarSeparador(linea) {
  const puntoYComa = (linea.match(/;/g) || []).length;
  const comas = (linea.match(/,/g) || []).length;
  return puntoYComa > comas ? ";" : ",";
}

function parseCSVLine(line, sep) {
  const result = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === sep && !inQuotes) {
      result.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

function cargarDesdeTextoCSV(texto, nombreFuente) {
  const info = document.getElementById("dbSourceInfo");
  const cleanText = String(texto || "").replace(/^\uFEFF/, "");
  const lineas = cleanText.split(/\r?\n/).filter(l => l.trim() !== "");

  if (lineas.length < 2) {
    ACTIVE_DB = { cols: [], rows: [] };
    resultadosFiltrados = [];
    info.textContent = `El archivo ${nombreFuente} está vacío o no tiene registros.`;
    buscar();
    return;
  }

  const sep = detectarSeparador(lineas[0]);
  const cols = parseCSVLine(lineas[0], sep);

  const rows = [];
  for (let i = 1; i < lineas.length; i++) {
    const row = parseCSVLine(lineas[i], sep);
    if (row.every(c => c === "")) continue;
    while (row.length < cols.length) row.push("");
    rows.push(row);
  }

  ACTIVE_DB = { cols, rows };
  rebuildIndex();

  const iCliente = getColIndex("cliente");
  const iSector = getColIndex("sector");

  if (iCliente >= 0) {
    rows.forEach(r => {
      if (r[iCliente] !== "") {
        r[iCliente] = String(r[iCliente]).trim().padStart(7, "0");
      }
    });
  }
  if (iSector >= 0) {
    rows.forEach(r => {
      if (r[iSector] !== "") {
        r[iSector] = String(r[iSector]).trim();
      }
    });
  }

  const uniqueClients = iCliente >= 0 ? new Set(rows.map(r => r[iCliente]).filter(Boolean)).size : 0;
  const uniqueSectors = iSector >= 0 ? new Set(rows.map(r => r[iSector]).filter(Boolean)).size : 0;

  info.textContent = `Base activa: ${nombreFuente} · ${uniqueClients.toLocaleString("es-PE")} suministros · ${uniqueSectors} sectores · ${rows.length.toLocaleString("es-PE")} registros`;
  buscar();
}

async function cargarCSVServidor() {
  const info = document.getElementById("dbSourceInfo");
  try {
    const resp = await fetch("datos.csv?v=" + Date.now(), { cache: "no-store" });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
    const texto = await resp.text();
    cargarDesdeTextoCSV(texto, "datos.csv");
  } catch (err) {
    info.textContent = "No se pudo cargar datos.csv automáticamente. Puedes cargarlo manualmente con el botón superior.";
    console.warn("Error cargando datos.csv:", err);
  }
}

document.getElementById("fileCSV").addEventListener("change", function (e) {
  const file = e.target.files?.[0];
  if (!file) return;
  const info = document.getElementById("dbSourceInfo");
  info.textContent = `Leyendo ${file.name}...`;

  const reader = new FileReader();
  reader.onload = function (evt) {
    try {
      cargarDesdeTextoCSV(evt.target.result, file.name);
    } catch (err) {
      info.textContent = "Error al leer el archivo CSV: " + err.message;
    }
  };
  reader.readAsText(file, "UTF-8");
});

function actualizarBotonesExportacion(habilitar) {
  document.getElementById("btnExportCSV").disabled = !habilitar;
}

function buscar() {
  const qCodigo = document.getElementById("txtCliente").value.trim();
  const qNombre = normalizarNombre(document.getElementById("txtNombre").value);
  const mes = document.getElementById("selMes").value;
  const sector = document.getElementById("selSector").value;
  const tbody = document.getElementById("tbodyResultados");
  const infoNota = document.getElementById("tableLimitNote");

  if (!qCodigo && !qNombre && mes === "TODOS" && sector === "TODOS") {
    resultadosFiltrados = [];
    actualizarBotonesExportacion(false);
    document.getElementById("fNombre").textContent = "Escriba código o nombre de cliente";
    document.getElementById("fSector").textContent = "-";
    document.getElementById("fCodigo").textContent = "-";
    document.getElementById("fCount").textContent = "0";
    infoNota.textContent = "";
    tbody.innerHTML = `<tr><td colspan="12" class="empty-msg">Ingrese un código de cliente, nombre/razón social, sector o mes para consultar y exportar resultados.</td></tr>`;
    return;
  }

  const matches = [];
  for (let i = 0; i < ACTIVE_DB.rows.length; i++) {
    const r = ACTIVE_DB.rows[i];
    const cli = String(getVal(r, "cliente") || "");
    const nom = normalizarNombre(getVal(r, "nombre"));
    const mVal = normalizarNombre(getVal(r, "mes")).toUpperCase();
    const sVal = String(getVal(r, "sector") || "");

    const matchCli = !qCodigo || cli === qCodigo || cli.startsWith(qCodigo) || cli.includes(qCodigo);
    const matchNom = !qNombre || nom.includes(qNombre);
    const matchMes = mes === "TODOS" || mVal === mes;
    const matchSec = sector === "TODOS" || sVal === sector;

    if (matchCli && matchNom && matchMes && matchSec) {
      matches.push(r);
    }
  }

  resultadosFiltrados = matches;

  if (matches.length === 0) {
    actualizarBotonesExportacion(false);
    document.getElementById("fNombre").textContent = "Sin coincidencias";
    document.getElementById("fSector").textContent = "-";
    document.getElementById("fCodigo").textContent = qCodigo || "-";
    document.getElementById("fCount").textContent = "0";
    infoNota.textContent = "";
    tbody.innerHTML = `<tr><td colspan="12" class="empty-msg">No se encontraron registros con los filtros aplicados.</td></tr>`;
    return;
  }

  actualizarBotonesExportacion(true);

  const uniqueNames = new Set(matches.map(r => getVal(r, "nombre")).filter(Boolean));
  const uniqueSectors = new Set(matches.map(r => getVal(r, "sector")).filter(Boolean));
  const uniqueCodes = new Set(matches.map(r => getVal(r, "cliente")).filter(Boolean));

  const first = matches[0];
  document.getElementById("fNombre").textContent =
    uniqueNames.size === 1
      ? getVal(first, "nombre") || "-"
      : `${uniqueNames.size} clientes distintos`;
  document.getElementById("fSector").textContent =
    uniqueSectors.size === 1
      ? getVal(first, "sector") || "-"
      : Array.from(uniqueSectors).join(", ");
  document.getElementById("fCodigo").textContent =
    uniqueCodes.size === 1
      ? getVal(first, "cliente") || "-"
      : `${uniqueCodes.size} suministros`;
  document.getElementById("fCount").textContent = matches.length.toLocaleString("es-PE");

  const MAX_RENDER = 300;
  const visibles = matches.slice(0, MAX_RENDER);
  infoNota.textContent =
    matches.length > MAX_RENDER
      ? `Mostrando los primeros ${MAX_RENDER} registros en pantalla (al exportar se descargan los ${matches.length.toLocaleString("es-PE")} registros filtrados).`
      : `Mostrando ${matches.length.toLocaleString("es-PE")} registros.`;

  tbody.innerHTML = visibles
    .map(r => {
      const lsf = getVal(r, "diasLsf");
      return `
      <tr>
        <td class="center"><b>${getVal(r, "sector")}</b></td>
        <td class="center">${getVal(r, "periodo")}</td>
        <td class="center">${getVal(r, "mes")}</td>
        <td class="center"><b>${getVal(r, "cliente")}</b></td>
        <td>${getVal(r, "nombre")}</td>
        <td class="center">${getVal(r, "estado")}</td>
        <td class="center">${fmtDate(getVal(r, "emision"))}</td>
        <td class="center">${fmtDate(getVal(r, "inicio"))}</td>
        <td class="center">${fmtDate(getVal(r, "termino"))}</td>
        <td class="center">${fmtDate(getVal(r, "vencimiento"))}</td>
        <td class="center">${fmtDias(getVal(r, "diasPago"))}</td>
        <td class="center">${lsf !== "" ? lsf + " d" : "-"}</td>
      </tr>
    `;
    })
    .join("");
}

function obtenerNombreArchivoBase() {
  const qNom = document.getElementById("txtNombre").value.trim();
  const qCod = document.getElementById("txtCliente").value.trim();
  const raw = qNom || qCod || "Consulta_Filtrada";
  return "Reporte_" + raw.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 35);
}

function exportarCSV() {
  if (!resultadosFiltrados.length) return;
  const headers = ACTIVE_DB.cols;
  const lineas = [
    headers.join(";"),
    ...resultadosFiltrados.map(row =>
      row.map(val => `"${String(val ?? "").replace(/"/g, '""')}"`).join(";")
    )
  ];
  const blob = new Blob(["\ufeff" + lineas.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${obtenerNombreArchivoBase()}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

document.getElementById("txtCliente").addEventListener("input", buscar);
document.getElementById("txtNombre").addEventListener("input", buscar);
document.getElementById("selMes").addEventListener("change", buscar);
document.getElementById("selSector").addEventListener("change", buscar);

document.getElementById("btnLimpiar").addEventListener("click", () => {
  document.getElementById("txtCliente").value = "";
  document.getElementById("txtNombre").value = "";
  document.getElementById("selMes").value = "TODOS";
  document.getElementById("selSector").value = "TODOS";
  buscar();
  document.getElementById("txtCliente").focus();
});

document.getElementById("btnExportCSV").addEventListener("click", exportarCSV);

cargarCSVServidor();