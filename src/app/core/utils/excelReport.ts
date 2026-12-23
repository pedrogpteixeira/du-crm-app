// Standalone OOXML presentation layer shared by the CRM exporters.
export interface ReportCell {
  value: string | number | boolean | Date | null | undefined;
  numeric?: boolean;
  format?: "money" | "percent" | "date" | "timestamp" | "identifier";
  /** Only application-authored expressions. External strings always use inlineStr. */
  formula?: string;
}
export interface ReportSheet {
  name: string;
  title: string;
  context: string;
  rows: ReportCell[][];
  summary?: boolean;

  moneyColumns?: number[];
  total?: boolean;
}
const xml = (s: string) =>
  s
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
export function letter(n: number): string {
  let s = "";
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
export function reportStyles(): string {
  const fonts = ["243950", "18344F", "526579", "FFFFFF", "104D56"].map(
    (color, i) =>
      `<font>${[1, 3, 4].includes(i) ? "<b/>" : ""}<sz val="${i === 1 ? 16 : 11}"/><color rgb="FF${color}"/><name val="Arial"/></font>`,
  );
  const fills = ["none", "gray125", "173550", "116777", "F0F6FA", "DCF1EF"].map((v, i) =>
    i < 2
      ? `<fill><patternFill patternType="${v}"/></fill>`
      : `<fill><patternFill patternType="solid"><fgColor rgb="FF${v}"/><bgColor indexed="64"/></patternFill></fill>`,
  );
  const borders = [
    "",
    '<bottom style="thin"><color rgb="FF16828B"/></bottom>',
    '<right style="thin"><color rgb="FFFFFFFF"/></right>',
    '<right style="thin"><color rgb="FFE1EAF1"/></right>',
  ].map((b) => `<border>${b}</border>`);
  const xf = (font: number, fill: number, border: number, num = 0, align = "general") =>
    `<xf fontId="${font}" fillId="${fill}" borderId="${border}" numFmtId="${num}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="${align}" vertical="center" wrapText="1"${border === 3 && align !== "general" ? ' indent="1"' : ""}/></xf>`;
  const formats = ['#,##0.00 "€";[Red](#,##0.00 "€");0.00 "€"', "dd/mm/yyyy", "0.00%", "dd/mm/yyyy hh:mm"];
  const styles = [
    xf(0, 0, 0),
    xf(1, 0, 1, 0, "left"),
    xf(2, 0, 0, 0, "left"),
    xf(3, 2, 2, 0, "center"),
    xf(3, 3, 2, 0, "center"),
  ];
  for (const fill of [0, 4, 5])
    for (const num of [0, 164, 165, 166, 167, 49])
      styles.push(xf(fill === 5 ? 4 : 0, fill, 3, num, num === 49 ? "left" : num ? "right" : "general"));
  return `<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="4">${formats.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${xml(f)}"/>`).join("")}</numFmts>
<fonts count="5">${fonts.join("")}</fonts><fills count="6">${fills.join("")}</fills><borders count="4">${borders.join("")}</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${styles.length}">${styles.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
}
const measure = (s: string) => s.length * 1.09 + (s.match(/[A-ZÁÉÓÚÃÇMW@]/g)?.length ?? 0) * 0.28;
function textCell(ref: string, style: number, text: string) {
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(text)}</t></is></c>`;
}
export function reportXml(sheet: ReportSheet): string {
  const rows = sheet.rows;
  const count = rows[0].length;
  const widths = rows[0].map((c) => Math.min(42, Math.max(16, Math.ceil(measure(String(c.value)) + 7))));
  for (let r = 1; r < rows.length; r++)
    rows[r].forEach((cell, j) => {
      const v = cell.value;
      if (v == null || v === "" || widths[j] >= 54) return;
      const size =
        v instanceof Date
          ? cell.format === "timestamp"
            ? 25
            : 17
          : typeof v === "number"
            ? Math.max(19, String(Math.trunc(v)).length * 1.5 + 11)
            : measure(String(v)) + 5;
      widths[j] = Math.min(54, Math.max(widths[j], Math.ceil(size)));
    });
  if (count === 1) widths[0] = Math.max(46, widths[0]);
  if (sheet.summary) widths[0] = Math.max(32, widths[0]);
  const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("");
  const end = letter(count);
  const fixed = !sheet.summary && count >= 6 && widths[0] <= 40;
  const frozen = sheet.summary
    ? ""
    : `<pane ${fixed ? 'xSplit="1" ' : ""}ySplit="4" topLeftCell="${fixed ? "B" : "A"}5" activePane="${fixed ? "bottomRight" : "bottomLeft"}" state="frozen"/>`;
  let span = 0,
    titleColumns = 0;
  while (titleColumns < count && span < 112) span += widths[titleColumns++];
  const titleEnd = letter(titleColumns);
  span -= 3;
  const title = (n: number, s: string, pt: number) =>
    `<row r="${n}" ht="${Math.min(405, 8 + pt * Math.max(1, Math.ceil((measure(s) * (n === 2 ? 1.65 : 1.13)) / span)))}" customHeight="1">${textCell("A" + n, n - 1, s)}</row>`;
  const letters = widths.map((_, j) => letter(j + 1));
  const body = rows
    .map((row, i) => {
      const n = i + 4;
      const total = sheet.total && i === rows.length - 1;
      let lines = 1;
      const cells =
        row
          .map((c, j) => {
            const ref = letters[j] + n;
            const v = c.value;
            const fmt =
              c.format ?? (v instanceof Date ? "date" : sheet.moneyColumns?.includes(j) ? "money" : undefined);
            const offset = fmt ? { money: 1, date: 2, percent: 3, timestamp: 4, identifier: 5 }[fmt] : 0;
            const style = i === 0 ? 3 + (j % 2) : 5 + (total ? 12 : ((i - 1) % 2) * 6) + offset;
            if (v == null || v === "") return `<c r="${ref}" s="${style}"/>`;
            if (v instanceof Date && Number.isFinite(v.getTime())) {
              const serial = v.getTime() / 86400000 + 25569;
              return `<c r="${ref}" s="${style}"><v>${fmt === "timestamp" ? serial : Math.floor(serial)}</v></c>`;
            }
            if (fmt !== "identifier" && (typeof v === "number" || c.numeric) && Number.isFinite(Number(v)))
              return `<c r="${ref}" s="${style}">${c.formula ? `<f>${xml(c.formula)}</f>` : ""}<v>${Number(v)}</v></c>`;
            const s = typeof v === "boolean" ? (v ? "Sim" : "Não") : String(v);
            const space = Math.max(6, widths[j] - (i === 0 ? 5 : fmt === "identifier" ? 5 : 2));
            if (s.length * 1.45 > space || s.includes("\n"))
              lines = Math.max(
                lines,
                s.split(/\r?\n/).reduce((a, t) => a + Math.max(1, Math.ceil((measure(t) * 1.15) / space)), 0),
              );
            return textCell(ref, style, s);
          })
          .join("") +
        (row.length < count
          ? widths
              .slice(row.length)
              .map((_, k) => `<c r="${letters[row.length + k]}${n}" s="${5 + ((i - 1) % 2) * 6}"/>`)
              .join("")
          : "");
      return `<row r="${n}" ht="${Math.min(405, Math.max(i === 0 ? 34 : 24, lines * 17 + 8))}" customHeight="1">${cells}</row>`;
    })
    .join("");
  const filter =
    sheet.summary || rows.length < 2
      ? ""
      : `<autoFilter ref="A4:${end}${3 + rows.length - (sheet.total ? 1 : 0)}"/>`;
  const merges =
    count > 1
      ? `<mergeCells count="2"><mergeCell ref="A2:${titleEnd}2"/><mergeCell ref="A3:${titleEnd}3"/></mergeCells>`
      : "";
  return `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><tabColor rgb="${sheet.summary ? "FF18344F" : "FF116777"}"/></sheetPr>
<sheetViews><sheetView showGridLines="0" workbookViewId="0">${frozen}</sheetView></sheetViews>
<cols>${cols}</cols><sheetData><row r="1" ht="8" customHeight="1"/>${title(2, sheet.title, 25)}${title(3, sheet.context, 17)}${body}</sheetData>
${filter}${merges}<pageMargins left="0.35" right="0.35" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>
<pageSetup orientation="landscape"/></worksheet>`;
}
