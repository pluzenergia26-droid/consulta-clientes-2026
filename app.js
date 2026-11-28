let ACTIVE_DB = { cols: [], rows: [] };
let idx = {};
let resultadosFiltrados = [];

function rebuildIndex() {
  idx = {};
  ACTIVE_DB.cols.forEach((c, i) => {
    idx[c] = i;
  });
}

function fmtDate(val) {
  if (!val || val === "NaT") return "-";
  const parts = String(val).slice(0, 10).split("-");
  if (parts.length !== 3) return val;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function fmtDias(val) {
  if (val === "" || val === null || val === undefined) return "-";
  const num = Number(val);
  if (Number.isNaN(num)) return val;
  const cls = num <= 5 ? "badge-warn" : "badge-ok";
  return `<span class="${cls}">${num} días</span>`;
}

// Parser CSV robusto que soporta campos entrecomillados y separador ';' o ','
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
  // Eliminar BOM UTF-8 si existe
  const cleanText = texto.replace(/^\uFEFF/, "");
  const lineas = cleanText.split(/\r?\n/).filter(l => l.trim() !== "");

  if (lineas.length < 2) {
    info.textContent = `El archivo ${nombreFuente} está vacío o no tiene registros.`;
    return;
  }

  const sep = lineas[0].includes(";") ? ";" : ",";
  const cols = parseCSVLine(lineas[0], sep);
  const colMap = {};
  cols.forEach((c, i) => {
    colMap[c] = i;
  });

  const iCliente = colMap["Cliente"];
  const iSector = colMap["Sector"];

  const rows = [];
  for (let i = 1; i < lineas.length; i++) {
    const row = parseCSVLine(lineas[i], sep);
    if (row.length < cols.length) continue;
    if (iCliente !== undefined && row[iCliente] !== "") {
      row[iCliente] = String(row[iCliente]).trim().padStart(7, "0");
    }
    if (iSector !== undefined && row[iSector] !== "") {
      row[iSector] = String(row[iSector]).trim();
    }
    rows.push(row);
  }

  ACTIVE_DB = { cols, rows };
  rebuildIndex();

  const uniqueClients = iCliente !== undefined ? new Set(rows.map(r => r[iCliente])).size : 0;
  const uniqueSectors = iSector !== undefined ? new Set(rows.map(r => r[iSector])).size : 0;

  info.textContent = `Base activa: ${nombreFuente} · ${uniqueClients.toLocaleString("es-PE")} suministros · ${uniqueSectors} sectores · ${rows.length.toLocaleString("es-PE")} registros`;
  buscar();
}

async function cargarCSVServidor() {
  const info = document.getElementById("dbSourceInfo");
  try {
    const resp = await fetch("datos.csv?v=" + Date.now());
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

// Carga manual desde selector de archivo CSV
document.getElementById("fileCSV").addEventListener("change", function (e) {
  const file = e.target.files[0];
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
  const qNombre = document.getElementById("txtNombre").value.trim().toLowerCase();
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
    const cli = String(r[idx["Cliente"]] || "");
    const nom = String(r[idx["Nombre_Cliente"]] || "").toLowerCase();
    const mVal = String(r[idx["Mes"]] || "");
    const sVal = String(r[idx["Sector"]] || "");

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

  const uniqueNames = new Set(matches.map(r => r[idx["Nombre_Cliente"]]));
  const uniqueSectors = new Set(matches.map(r => r[idx["Sector"]]));
  const uniqueCodes = new Set(matches.map(r => r[idx["Cliente"]]));

  const first = matches[0];
  document.getElementById("fNombre").textContent =
    uniqueNames.size === 1
      ? first[idx["Nombre_Cliente"]] || "-"
      : `${uniqueNames.size} clientes distintos`;
  document.getElementById("fSector").textContent =
    uniqueSectors.size === 1
      ? first[idx["Sector"]] || "-"
      : Array.from(uniqueSectors).join(", ");
  document.getElementById("fCodigo").textContent =
    uniqueCodes.size === 1
      ? first[idx["Cliente"]] || "-"
      : `${uniqueCodes.size} suministros`;
  document.getElementById("fCount").textContent = matches.length.toLocaleString("es-PE");

  const MAX_RENDER = 300;
  const visibles = matches.slice(0, MAX_RENDER);
  infoNota.textContent =
    matches.length > MAX_RENDER
      ? `Mostrando los primeros ${MAX_RENDER} registros en pantalla (al exportar se descargan los ${matches.length.toLocaleString("es-PE")} registros filtrados).`
      : `Mostrando ${matches.length.toLocaleString("es-PE")} registros.`;

  tbody.innerHTML = visibles
    .map(
      r => `
      <tr>
        <td class="center"><b>${r[idx["Sector"]]}</b></td>
        <td class="center">${r[idx["Periodo"]]}</td>
        <td class="center">${r[idx["Mes"]]}</td>
        <td class="center"><b>${r[idx["Cliente"]]}</b></td>
        <td>${r[idx["Nombre_Cliente"]]}</td>
        <td class="center">${r[idx["Estado_Reparto"]]}</td>
        <td class="center">${fmtDate(r[idx["Fecha_Emision_Factura"]])}</td>
        <td class="center">${fmtDate(r[idx["Fecha_Reparto_Inicio_Informado"]])}</td>
        <td class="center">${fmtDate(r[idx["Fecha_Termino_Sector_Repartido"]])}</td>
        <td class="center">${fmtDate(r[idx["Fecha_Vencimiento_Factura"]])}</td>
        <td class="center">${fmtDias(r[idx["Dias_Pago_Tras_Recepcion_vs_Vencimiento"]])}</td>
        <td class="center">${r[idx["Dias_Reales_Reparto_LSF"]] !== "" ? r[idx["Dias_Reales_Reparto_LSF"]] + " d" : "-"}</td>
      </tr>
    `
    )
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

// Iniciar carga automática desde datos.csv en el servidor
cargarCSVServidor();
