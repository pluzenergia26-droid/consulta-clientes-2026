let ACTIVE_DB = window.INITIAL_DB || { cols: [], rows: [] };
let idx = {};
let resultadosFiltrados = [];

function rebuildIndex() {
  idx = {};
  ACTIVE_DB.cols.forEach((c, i) => {
    idx[c] = i;
  });
}

rebuildIndex();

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

function normalizarFechaExcel(val) {
  if (val === null || val === undefined || val === "") return "";
  if (typeof val === "number") {
    const d = XLSX.SSF.parse_date_code(val);
    if (d) {
      const mm = String(d.m).padStart(2, "0");
      const dd = String(d.d).padStart(2, "0");
      return `${d.y}-${mm}-${dd}`;
    }
  }
  return String(val).slice(0, 10);
}

// Permite recargar o actualizar los datos directamente desde el archivo .xlsx
document.getElementById("fileExcel").addEventListener("change", function (e) {
  const file = e.target.files[0];
  if (!file) return;
  const info = document.getElementById("dbSourceInfo");
  info.textContent = "Leyendo archivo Excel...";

  const reader = new FileReader();
  reader.onload = function (evt) {
    try {
      const data = new Uint8Array(evt.target.result);
      const wb = XLSX.read(data, { type: "array" });
      const sheetName = wb.SheetNames.includes("Consolidado_PowerApps")
        ? "Consolidado_PowerApps"
        : wb.SheetNames[0];
      const sheet = wb.Sheets[sheetName];
      const jsonRows = XLSX.utils.sheet_to_json(sheet, { defval: "" });

      if (!jsonRows.length) {
        info.textContent = "El archivo Excel está vacío.";
        return;
      }

      const expectedCols = [
        "Sector",
        "Periodo",
        "Mes",
        "Cliente",
        "Fecha_Reparto_Inicio_Informado",
        "Fecha_Termino_Sector_Repartido",
        "Dias_Pago_Tras_Recepcion_vs_Vencimiento",
        "Fecha_Vencimiento_Factura",
        "Estado_Reparto",
        "Nombre_Cliente",
        "Fecha_Emision_Factura",
        "Dias_Reales_Reparto_LSF"
      ];

      const dateCols = new Set([
        "Fecha_Reparto_Inicio_Informado",
        "Fecha_Termino_Sector_Repartido",
        "Fecha_Vencimiento_Factura",
        "Fecha_Emision_Factura"
      ]);

      const newRows = jsonRows.map(obj =>
        expectedCols.map(col => {
          let v = obj[col] !== undefined ? obj[col] : "";
          if (col === "Cliente" && v !== "") {
            v = String(v).trim().padStart(7, "0");
          } else if (col === "Sector" && v !== "") {
            v = String(v).trim();
          } else if (dateCols.has(col)) {
            v = normalizarFechaExcel(v);
          }
          return v;
        })
      );

      ACTIVE_DB = { cols: expectedCols, rows: newRows };
      rebuildIndex();
      info.textContent = `Fuente activa: ${file.name} (${newRows.length.toLocaleString("es-PE")} registros)`;
      buscar();
    } catch (err) {
      info.textContent = "Error al leer el Excel: " + err.message;
    }
  };
  reader.readAsArrayBuffer(file);
});

function actualizarBotonesExportacion(habilitar) {
  document.getElementById("btnExportCSV").disabled = !habilitar;
  document.getElementById("btnExportXLSX").disabled = !habilitar;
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

function exportarXLSX() {
  if (!resultadosFiltrados.length) return;
  if (typeof XLSX === "undefined") {
    alert("La librería SheetJS no está cargada (requiere conexión a internet para descargar .xlsx; usa Exportar CSV sin conexión).");
    return;
  }
  const aoa = [ACTIVE_DB.cols, ...resultadosFiltrados];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Resultados_Filtrados");
  XLSX.writeFile(wb, `${obtenerNombreArchivoBase()}.xlsx`);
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
document.getElementById("btnExportXLSX").addEventListener("click", exportarXLSX);
