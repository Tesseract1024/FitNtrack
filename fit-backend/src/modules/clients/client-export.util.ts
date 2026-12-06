import { deflateRawSync } from 'node:zlib';

export type ClientExportFormat = 'pdf' | 'xlsx' | 'docx' | 'csv';

export interface ClientExportData {
  exportedAt: string;
  client: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
    username: string | null;
    status: string;
    timezone: string;
    createdAt: string;
    deletedAt: string | null;
    profile: {
      dateOfBirth: string | null;
      gender: string | null;
      heightCm: number | null;
      startingWeightKg: number | null;
      goalWeightKg: number | null;
      goal: string | null;
      experienceLevel: string | null;
      injuriesNotes: string | null;
      emergencyContact: string | null;
    } | null;
  };
  program: {
    name: string;
    startDate: string;
    trainingWeekdays: number[];
  } | null;
  sessions: {
    date: string;
    title: string;
    status: string;
    durationMin: number | null;
    rating: number | null;
    setsLogged: number;
    volumeKg: number;
    notes: string | null;
  }[];
  measurements: {
    date: string;
    weightKg: number | null;
    bodyFatPct: number | null;
    waistCm: number | null;
    chestCm: number | null;
    hipsCm: number | null;
    notes: string | null;
  }[];
  dailyLogs: {
    date: string;
    weightKg: number | null;
    steps: number | null;
    sleepHours: number | null;
    waterLiters: number | null;
    energy: number | null;
    mood: number | null;
    soreness: number | null;
    notes: string | null;
  }[];
  checkins: {
    date: string;
    templateName: string;
    reviewed: boolean;
    coachReply: string | null;
  }[];
  painReports: {
    date: string;
    bodyArea: string;
    severity: number;
    timing: string;
    status: string;
    exerciseName: string | null;
    notes: string | null;
    coachResponse: string | null;
  }[];
  coachNotes: {
    date: string;
    pinned: boolean;
    author: string;
    content: string;
  }[];
}

export interface ExportFileResult {
  buffer: Buffer;
  contentType: string;
  filename: string;
}

function safeSlug(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'client'
  );
}

export function buildClientExportFile(data: ClientExportData, format: ClientExportFormat): ExportFileResult {
  const base = `${safeSlug(data.client.fullName)}-data-${data.exportedAt.slice(0, 10)}`;
  switch (format) {
    case 'csv':
      return {
        buffer: buildCsv(data),
        contentType: 'text/csv; charset=utf-8',
        filename: `${base}.csv`,
      };
    case 'xlsx':
      return {
        buffer: buildXlsx(data),
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        filename: `${base}.xlsx`,
      };
    case 'docx':
      return {
        buffer: buildDocx(data),
        contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        filename: `${base}.docx`,
      };
    case 'pdf':
      return {
        buffer: buildPdf(data),
        contentType: 'application/pdf',
        filename: `${base}.pdf`,
      };
  }
}

// ------------------------------------------------------------------- CSV --

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function csvRows(rows: unknown[][]): string {
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
}

function buildCsv(d: ClientExportData): Buffer {
  const lines: string[] = [];
  const pushSection = (title: string, header: string[], body: unknown[][]) => {
    lines.push(csvRows([[title]]));
    lines.push(csvRows([header, ...body]));
    lines.push('');
  };

  pushSection('CLIENT PROFILE', ['Field', 'Value'], profilePairs(d));
  pushSection(
    'WORKOUT SESSIONS',
    ['Date', 'Title', 'Status', 'Duration (min)', 'Rating (/5)', 'Sets Logged', 'Volume (kg)', 'Notes'],
    d.sessions.map((s) => [s.date, s.title, s.status, s.durationMin, s.rating, s.setsLogged, s.volumeKg, s.notes]),
  );
  pushSection(
    'BODY MEASUREMENTS',
    ['Date', 'Weight (kg)', 'Body Fat %', 'Waist (cm)', 'Chest (cm)', 'Hips (cm)', 'Notes'],
    d.measurements.map((m) => [m.date, m.weightKg, m.bodyFatPct, m.waistCm, m.chestCm, m.hipsCm, m.notes]),
  );
  pushSection(
    'DAILY LOGS',
    ['Date', 'Weight (kg)', 'Steps', 'Sleep (h)', 'Water (L)', 'Energy', 'Mood', 'Soreness', 'Notes'],
    d.dailyLogs.map((l) => [l.date, l.weightKg, l.steps, l.sleepHours, l.waterLiters, l.energy, l.mood, l.soreness, l.notes]),
  );
  pushSection(
    'CHECK-INS',
    ['Date', 'Form', 'Reviewed', 'Coach Reply'],
    d.checkins.map((c) => [c.date, c.templateName, c.reviewed ? 'Yes' : 'No', c.coachReply]),
  );
  pushSection(
    'PAIN REPORTS',
    ['Date', 'Body Area', 'Severity (/10)', 'Timing', 'Status', 'Exercise', 'Notes', 'Coach Response'],
    d.painReports.map((p) => [p.date, p.bodyArea, p.severity, p.timing, p.status, p.exerciseName, p.notes, p.coachResponse]),
  );
  pushSection(
    'COACH NOTES',
    ['Date', 'Pinned', 'Author', 'Content'],
    d.coachNotes.map((n) => [n.date, n.pinned ? 'Yes' : 'No', n.author, n.content]),
  );

  return Buffer.from('\uFEFF' + lines.join('\r\n'), 'utf8');
}

function profilePairs(d: ClientExportData): [string, string][] {
  const p = d.client.profile;
  return [
    ['Full Name', d.client.fullName],
    ['Email', d.client.email],
    ['Phone', d.client.phone ?? ''],
    ['Username', d.client.username ?? ''],
    ['Status', d.client.deletedAt ? 'DELETED' : d.client.status],
    ['Timezone', d.client.timezone],
    ['Joined', d.client.createdAt.slice(0, 10)],
    ['Deleted At', d.client.deletedAt ? d.client.deletedAt.slice(0, 10) : ''],
    ['Active Program', d.program ? `${d.program.name} (from ${d.program.startDate.slice(0, 10)})` : 'None'],
    ['Goal', p?.goal ?? ''],
    ['Date of Birth', p?.dateOfBirth ?? ''],
    ['Gender', p?.gender ?? ''],
    ['Height (cm)', p?.heightCm != null ? String(p.heightCm) : ''],
    ['Starting Weight (kg)', p?.startingWeightKg != null ? String(p.startingWeightKg) : ''],
    ['Goal Weight (kg)', p?.goalWeightKg != null ? String(p.goalWeightKg) : ''],
    ['Experience Level', p?.experienceLevel ?? ''],
    ['Injuries / Notes', p?.injuriesNotes ?? ''],
    ['Emergency Contact', p?.emergencyContact ?? ''],
  ];
}

// ------------------------------------------------------------ ZIP Helper --

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function createZip(entries: { name: string; content: string | Buffer }[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const raw = Buffer.isBuffer(entry.content) ? entry.content : Buffer.from(entry.content, 'utf8');
    const compressed = deflateRawSync(raw);
    const crc = crc32(raw);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    localParts.push(local, compressed);
    centralParts.push(central);
    offset += local.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function xmlEsc(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  // Strip control characters disallowed in XML 1.0
  // eslint-disable-next-line no-control-regex
  const clean = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  return clean
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// ------------------------------------------------------------------ XLSX --

function colName(idx: number): string {
  let n = idx + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function buildWorksheetXml(rows: unknown[][]): string {
  const rowXml = rows
    .map((r, rIdx) => {
      const cells = r
        .map((val, cIdx) => {
          const ref = `${colName(cIdx)}${rIdx + 1}`;
          const styleAttr = rIdx === 0 ? ' s="1"' : '';
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<c r="${ref}"${styleAttr}><v>${val}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t>${xmlEsc(val)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rIdx + 1}">${cells}</row>`;
    })
    .join('');

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<sheetData>${rowXml}</sheetData>` +
    '</worksheet>'
  );
}

function buildXlsx(d: ClientExportData): Buffer {
  const sheets: { name: string; rows: unknown[][] }[] = [
    { name: 'Profile', rows: [['Field', 'Value'], ...profilePairs(d)] },
    {
      name: 'Workouts',
      rows: [
        ['Date', 'Title', 'Status', 'Duration (min)', 'Rating (/5)', 'Sets Logged', 'Volume (kg)', 'Notes'],
        ...d.sessions.map((s) => [s.date, s.title, s.status, s.durationMin, s.rating, s.setsLogged, s.volumeKg, s.notes]),
      ],
    },
    {
      name: 'Measurements',
      rows: [
        ['Date', 'Weight (kg)', 'Body Fat %', 'Waist (cm)', 'Chest (cm)', 'Hips (cm)', 'Notes'],
        ...d.measurements.map((m) => [m.date, m.weightKg, m.bodyFatPct, m.waistCm, m.chestCm, m.hipsCm, m.notes]),
      ],
    },
    {
      name: 'Daily Logs',
      rows: [
        ['Date', 'Weight (kg)', 'Steps', 'Sleep (h)', 'Water (L)', 'Energy', 'Mood', 'Soreness', 'Notes'],
        ...d.dailyLogs.map((l) => [l.date, l.weightKg, l.steps, l.sleepHours, l.waterLiters, l.energy, l.mood, l.soreness, l.notes]),
      ],
    },
    {
      name: 'Check-ins',
      rows: [
        ['Date', 'Form', 'Reviewed', 'Coach Reply'],
        ...d.checkins.map((c) => [c.date, c.templateName, c.reviewed ? 'Yes' : 'No', c.coachReply]),
      ],
    },
    {
      name: 'Pain Reports',
      rows: [
        ['Date', 'Body Area', 'Severity (/10)', 'Timing', 'Status', 'Exercise', 'Notes', 'Coach Response'],
        ...d.painReports.map((p) => [p.date, p.bodyArea, p.severity, p.timing, p.status, p.exerciseName, p.notes, p.coachResponse]),
      ],
    },
    {
      name: 'Coach Notes',
      rows: [
        ['Date', 'Pinned', 'Author', 'Content'],
        ...d.coachNotes.map((n) => [n.date, n.pinned ? 'Yes' : 'No', n.author, n.content]),
      ],
    },
  ];

  const entries: { name: string; content: string }[] = [
    {
      name: '[Content_Types].xml',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        sheets
          .map(
            (_, i) =>
              `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
          )
          .join('') +
        '</Types>',
    },
    {
      name: '_rels/.rels',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>',
    },
    {
      name: 'xl/workbook.xml',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<sheets>' +
        sheets.map((s, i) => `<sheet name="${xmlEsc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
        '</sheets>' +
        '</workbook>',
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        sheets
          .map(
            (_, i) =>
              `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
          )
          .join('') +
        `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        '</Relationships>',
    },
    {
      name: 'xl/styles.xml',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
        '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
        '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
        '</styleSheet>',
    },
  ];

  sheets.forEach((s, i) => {
    entries.push({ name: `xl/worksheets/sheet${i + 1}.xml`, content: buildWorksheetXml(s.rows) });
  });

  return createZip(entries);
}

// ------------------------------------------------------------------ DOCX --

function docxPara(text: string, opts: { bold?: boolean; sizeHalfPt?: number; spaceAfter?: number } = {}): string {
  const rPr = [
    opts.bold ? '<w:b/>' : '',
    opts.sizeHalfPt ? `<w:sz w:val="${opts.sizeHalfPt}"/><w:szCs w:val="${opts.sizeHalfPt}"/>` : '',
  ]
    .filter(Boolean)
    .join('');
  const pPr = opts.spaceAfter !== undefined ? `<w:pPr><w:spacing w:after="${opts.spaceAfter}"/></w:pPr>` : '';
  return `<w:p>${pPr}<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t xml:space="preserve">${xmlEsc(text)}</w:t></w:r></w:p>`;
}

function docxTable(headers: string[], rows: unknown[][]): string {
  const allRows = [headers, ...rows];
  const trs = allRows
    .map((r, rIdx) => {
      const tcs = r
        .map(
          (cell) =>
            `<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/></w:tcPr>${docxPara(
              cell === null || cell === undefined ? '' : String(cell),
              { bold: rIdx === 0, sizeHalfPt: 18, spaceAfter: 40 },
            )}</w:tc>`,
        )
        .join('');
      return `<w:tr>${tcs}</w:tr>`;
    })
    .join('');
  return `<w:tbl><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="E5E5E5"/></w:tblBorders></w:tblPr>${trs}</w:tbl>`;
}

function buildDocx(d: ClientExportData): Buffer {
  const parts: string[] = [
    docxPara(`Fit N Track — Client Report: ${d.client.fullName}`, { bold: true, sizeHalfPt: 32, spaceAfter: 80 }),
    docxPara(`Exported: ${d.exportedAt.slice(0, 10)} · Email: ${d.client.email}`, { sizeHalfPt: 20, spaceAfter: 180 }),
    docxPara('Client Profile', { bold: true, sizeHalfPt: 26, spaceAfter: 80 }),
    docxTable(['Field', 'Value'], profilePairs(d)),
    docxPara('', { spaceAfter: 120 }),
    docxPara(`Workout Sessions (${d.sessions.length})`, { bold: true, sizeHalfPt: 26, spaceAfter: 80 }),
    d.sessions.length
      ? docxTable(
          ['Date', 'Title', 'Status', 'Duration', 'Rating', 'Sets', 'Volume (kg)'],
          d.sessions.map((s) => [s.date, s.title, s.status, s.durationMin != null ? `${s.durationMin}m` : '', s.rating ?? '', s.setsLogged, s.volumeKg]),
        )
      : docxPara('No workout sessions recorded.', { sizeHalfPt: 20, spaceAfter: 100 }),
    docxPara('', { spaceAfter: 120 }),
    docxPara(`Body Measurements (${d.measurements.length})`, { bold: true, sizeHalfPt: 26, spaceAfter: 80 }),
    d.measurements.length
      ? docxTable(
          ['Date', 'Weight (kg)', 'Body Fat %', 'Waist (cm)', 'Chest (cm)', 'Hips (cm)'],
          d.measurements.map((m) => [m.date, m.weightKg ?? '', m.bodyFatPct ?? '', m.waistCm ?? '', m.chestCm ?? '', m.hipsCm ?? '']),
        )
      : docxPara('No measurements recorded.', { sizeHalfPt: 20, spaceAfter: 100 }),
    docxPara('', { spaceAfter: 120 }),
    docxPara(`Daily Logs (${d.dailyLogs.length})`, { bold: true, sizeHalfPt: 26, spaceAfter: 80 }),
    d.dailyLogs.length
      ? docxTable(
          ['Date', 'Weight (kg)', 'Steps', 'Sleep (h)', 'Water (L)', 'Energy', 'Mood'],
          d.dailyLogs.map((l) => [l.date, l.weightKg ?? '', l.steps ?? '', l.sleepHours ?? '', l.waterLiters ?? '', l.energy ?? '', l.mood ?? '']),
        )
      : docxPara('No daily logs recorded.', { sizeHalfPt: 20, spaceAfter: 100 }),
    docxPara('', { spaceAfter: 120 }),
    docxPara(`Check-ins (${d.checkins.length})`, { bold: true, sizeHalfPt: 26, spaceAfter: 80 }),
    d.checkins.length
      ? docxTable(
          ['Date', 'Form', 'Reviewed', 'Coach Reply'],
          d.checkins.map((c) => [c.date, c.templateName, c.reviewed ? 'Yes' : 'No', c.coachReply ?? '']),
        )
      : docxPara('No check-ins recorded.', { sizeHalfPt: 20, spaceAfter: 100 }),
    docxPara('', { spaceAfter: 120 }),
    docxPara(`Pain Reports (${d.painReports.length})`, { bold: true, sizeHalfPt: 26, spaceAfter: 80 }),
    d.painReports.length
      ? docxTable(
          ['Date', 'Body Area', 'Severity', 'Status', 'Notes'],
          d.painReports.map((p) => [p.date, p.bodyArea, `${p.severity}/10`, p.status, p.notes ?? '']),
        )
      : docxPara('No pain reports recorded.', { sizeHalfPt: 20, spaceAfter: 100 }),
    docxPara('', { spaceAfter: 120 }),
    docxPara(`Coach Notes (${d.coachNotes.length})`, { bold: true, sizeHalfPt: 26, spaceAfter: 80 }),
    d.coachNotes.length
      ? docxTable(
          ['Date', 'Author', 'Pinned', 'Content'],
          d.coachNotes.map((n) => [n.date, n.author, n.pinned ? 'Yes' : 'No', n.content]),
        )
      : docxPara('No coach notes recorded.', { sizeHalfPt: 20, spaceAfter: 100 }),
  ];

  const docXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    `<w:body>${parts.join('')}<w:sectPr/></w:body>` +
    '</w:document>';

  return createZip([
    {
      name: '[Content_Types].xml',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '</Types>',
    },
    {
      name: '_rels/.rels',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        '</Relationships>',
    },
    { name: 'word/document.xml', content: docXml },
  ]);
}

// ------------------------------------------------------------------- PDF --

function pdfEsc(text: string): string {
  // Normalize to printable Latin-1 ASCII for standard Helvetica font
  const ascii = text.replace(/[^\x20-\x7E]/g, '?');
  return ascii.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function wrapLine(text: string, maxChars = 88): string[] {
  const clean = text.replace(/\r?\n/g, ' ').trim();
  if (!clean) return [''];
  const words = clean.split(/\s+/);
  const out: string[] = [];
  let cur = '';
  for (const w of words) {
    if (!cur) {
      cur = w;
    } else if (cur.length + 1 + w.length <= maxChars) {
      cur += ' ' + w;
    } else {
      out.push(cur);
      cur = w;
    }
  }
  if (cur) out.push(cur);
  return out;
}

function buildPdf(d: ClientExportData): Buffer {
  type PdfLine = { text: string; bold?: boolean; size?: number };
  const lines: PdfLine[] = [
    { text: `Fit N Track - Client Report: ${d.client.fullName}`, bold: true, size: 15 },
    { text: `Exported: ${d.exportedAt.slice(0, 10)} | Email: ${d.client.email}`, size: 9 },
    { text: '' },
    { text: 'CLIENT PROFILE', bold: true, size: 11 },
  ];
  for (const [k, v] of profilePairs(d)) {
    if (v) lines.push({ text: `${k}: ${v}`, size: 9.5 });
  }

  const addSection = (title: string, items: string[]) => {
    lines.push({ text: '' });
    lines.push({ text: title, bold: true, size: 11 });
    if (items.length === 0) {
      lines.push({ text: 'None recorded.', size: 9.5 });
      return;
    }
    for (const item of items) {
      for (const wrapped of wrapLine(item, 92)) {
        lines.push({ text: wrapped, size: 9.5 });
      }
    }
  };

  addSection(
    `WORKOUT SESSIONS (${d.sessions.length})`,
    d.sessions.map(
      (s) =>
        `- ${s.date} | ${s.title} | ${s.status}${s.durationMin != null ? ` | ${s.durationMin}m` : ''}${s.rating != null ? ` | ${s.rating}/5` : ''} | ${s.setsLogged} sets | ${s.volumeKg} kg${s.notes ? ` | Note: ${s.notes}` : ''}`,
    ),
  );
  addSection(
    `BODY MEASUREMENTS (${d.measurements.length})`,
    d.measurements.map(
      (m) =>
        `- ${m.date} | Weight: ${m.weightKg ?? '-'} kg | BF: ${m.bodyFatPct ?? '-'}% | Waist: ${m.waistCm ?? '-'} cm | Chest: ${m.chestCm ?? '-'} cm | Hips: ${m.hipsCm ?? '-'} cm`,
    ),
  );
  addSection(
    `DAILY LOGS (${d.dailyLogs.length})`,
    d.dailyLogs.map(
      (l) =>
        `- ${l.date} | Weight: ${l.weightKg ?? '-'} kg | Steps: ${l.steps ?? '-'} | Sleep: ${l.sleepHours ?? '-'}h | Water: ${l.waterLiters ?? '-'}L | Energy: ${l.energy ?? '-'} | Mood: ${l.mood ?? '-'}`,
    ),
  );
  addSection(
    `CHECK-INS (${d.checkins.length})`,
    d.checkins.map((c) => `- ${c.date} | ${c.templateName} | Reviewed: ${c.reviewed ? 'Yes' : 'No'}${c.coachReply ? ` | Reply: ${c.coachReply}` : ''}`),
  );
  addSection(
    `PAIN REPORTS (${d.painReports.length})`,
    d.painReports.map((p) => `- ${p.date} | ${p.bodyArea} (${p.severity}/10, ${p.status})${p.notes ? ` | ${p.notes}` : ''}`),
  );
  addSection(
    `COACH NOTES (${d.coachNotes.length})`,
    d.coachNotes.map((n) => `- ${n.date} | ${n.author}${n.pinned ? ' [Pinned]' : ''}: ${n.content}`),
  );

  // Paginate onto US Letter (612 x 792 pt)
  const linesPerPage = 48;
  const pages: PdfLine[][] = [];
  for (let i = 0; i < lines.length; i += linesPerPage) {
    pages.push(lines.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) pages.push([{ text: 'No data' }]);

  const objects: string[] = [];
  const addObj = (body: string) => {
    objects.push(body);
    return objects.length; // 1-based object id
  };

  const fontRegularId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const fontBoldId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  const pagesId = addObj(''); // placeholder filled below

  const pageIds: number[] = [];
  for (const pageLines of pages) {
    const streamCmds: string[] = ['BT'];
    let y = 748;
    for (const line of pageLines) {
      const sz = line.size ?? 10;
      const font = line.bold ? '/F2' : '/F1';
      streamCmds.push(`${font} ${sz} Tf 1 0 0 1 44 ${y} Tm (${pdfEsc(line.text)}) Tj`);
      y -= sz + 4.5;
    }
    streamCmds.push('ET');
    const stream = streamCmds.join('\n');
    const contentId = addObj(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }

  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
  const catalogId = addObj(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n', 'latin1')];
  const offsets: number[] = [0];
  let cursor = chunks[0].length;
  for (let i = 0; i < objects.length; i++) {
    offsets.push(cursor);
    const objStr = `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    const b = Buffer.from(objStr, 'latin1');
    chunks.push(b);
    cursor += b.length;
  }

  const xrefOffset = cursor;
  const xrefLines = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`];
  for (let i = 1; i <= objects.length; i++) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  chunks.push(Buffer.from(xrefLines.join('') + trailer, 'latin1'));

  return Buffer.concat(chunks);
}
