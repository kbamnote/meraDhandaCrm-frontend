import { loadPdfMake } from './pdfMakeLoader.js';

const headers = ['No.', 'Person ID', 'Name', 'Department', 'Position', 'Gender', 'Date', 'Day Of Week', 'Timetable', 'First-In', 'Last-Out'];
const weekdays = ['Sun.', 'Mon.', 'Tue.', 'Wed.', 'Thu.', 'Fri.', 'Sat.'];
const punchTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

function timestamp(value) {
  if (value == null || value === '') return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function punchKey(userId, date) {
  return JSON.stringify([String(userId), date]);
}

function display(value) {
  return String(value ?? '').trim() || '-';
}

export function buildAttendanceAccessPdf({ from, to, employees, records }) {
  const punches = new Map();
  for (const record of records) {
    const key = punchKey(record.userId, record.date);
    const current = punches.get(key) || { first: null, last: null };
    const checkIn = timestamp(record.checkIn);
    const checkOut = timestamp(record.checkOut);
    if (checkIn !== null && (current.first === null || checkIn < current.first)) current.first = checkIn;
    if (checkOut !== null && (current.last === null || checkOut > current.last)) current.last = checkOut;
    punches.set(key, current);
  }

  const days = [];
  const end = Date.parse(`${to}T00:00:00Z`);
  for (let ms = Date.parse(`${from}T00:00:00Z`); ms <= end; ms += 86400000) {
    const date = new Date(ms);
    days.push({ date: date.toISOString().slice(0, 10), weekday: weekdays[date.getUTCDay()] });
  }

  const body = [headers.map((text) => ({ text, bold: true, fontSize: 9.5 }))];
  for (const employee of employees) {
    for (const { date, weekday } of days) {
      const { first, last } = punches.get(punchKey(employee.userId, date)) || {};
      body.push([
        String(body.length), display(employee.employeeId), display(employee.name), display(employee.department),
        display(employee.position), display(employee.gender), date, weekday, display(employee.timetable),
        first == null ? '-' : punchTime.format(first), last == null ? '-' : punchTime.format(last),
      ]);
    }
  }

  return {
    pageSize: 'A4',
    pageOrientation: 'landscape',
    pageMargins: [14, 14, 14, 16],
    info: { title: 'First/Last Access Records Report' },
    defaultStyle: { fontSize: 8.5, alignment: 'center', color: '#111111' },
    content: [
      { text: 'First/Last Access Records Report', bold: true, fontSize: 11, margin: [0, 8, 0, 2] },
      { text: `${from} 00:00:00 - ${to} 23:59:59`, bold: true, fontSize: 10, margin: [0, 0, 0, 4] },
      {
        table: {
          headerRows: 1,
          dontBreakRows: true,
          widths: [36, 64, '*', '*', 74, 36, 60, 66, 103, 60, 60],
          body,
        },
        layout: {
          hLineWidth: () => 0.4,
          vLineWidth: () => 0.4,
          hLineColor: () => '#999999',
          vLineColor: () => '#999999',
          paddingLeft: () => 4,
          paddingRight: () => 4,
          paddingTop: () => 5,
          paddingBottom: () => 5,
        },
      },
    ],
  };
}

export async function downloadAttendanceAccessPdf(report, filename) {
  const pdfMake = await loadPdfMake();
  pdfMake.createPdf(buildAttendanceAccessPdf(report)).download(filename);
}
