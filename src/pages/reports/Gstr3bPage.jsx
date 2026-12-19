import { useEffect, useMemo, useState } from 'react';
import { accountingApi } from '../../services/api';
import { showToast } from '../../components/common/toast';
import ReportShell, { usePeriod } from '../../components/common/ReportShell';

const TAX_COLUMNS = [
  ['igst', 'Integrated Tax'], ['cgst', 'Central Tax'], ['sgst', 'State / UT Tax'], ['cess', 'Cess'],
];
const SUPPLY_COLUMNS = [['taxable', 'Total Taxable Value'], ...TAX_COLUMNS];
const OUTWARD_ROWS = [
  ['3.1(a)', 'Outward taxable supplies (other than zero rated, nil rated and exempted)', 'outward'],
  ['3.1(b)', 'Outward taxable supplies (zero rated)', 'zeroRated'],
  ['3.1(c)', 'Other outward supplies (nil rated and exempted)', 'nilRated'],
  ['3.1(d)', 'Inward supplies (liable to reverse charge)', 'reverseCharge'],
  ['3.1(e)', 'Non-GST outward supplies', 'nonGst'],
];
const ITC_GROUPS = [
  { title: '(A) ITC Available (whether in full or part)', rows: [
    ['4(A)(1)', 'Import of goods', 'importGoods'],
    ['4(A)(2)', 'Import of services', 'importServices'],
    ['4(A)(3)', 'Inward supplies liable to reverse charge (other than imports)', 'reverseCharge'],
    ['4(A)(4)', 'Inward supplies from ISD', 'isd'],
    ['4(A)(5)', 'All other ITC', 'other'],
  ] },
  { title: '(B) ITC Reversed', rows: [
    ['4(B)(1)', 'Reversals under Rules 38, 42, 43 and ineligible ITC under Section 17(5)', 'permanentReversal'],
    ['4(B)(2)', 'Other reversals', 'otherReversal'],
  ] },
  { rows: [['4(C)', 'Net ITC available (A − B)', 'net']] },
  { title: '(D) Other Details / Ineligible ITC', rows: [
    ['4(D)(1)', 'ITC reclaimed after earlier reversal', 'reclaimed'],
    ['4(D)(2)', 'Ineligible ITC under Section 16(4) and place-of-supply restrictions', 'ineligible'],
  ] },
];
const INWARD_ROWS = [
  ['5(a)', 'Supplies from composition dealers, exempt and nil-rated supplies', 'exempt'],
  ['5(b)', 'Non-GST inward supplies', 'nonGst'],
];
const POS_GROUPS = [
  ['unregistered', 'Supplies to unregistered persons'],
  ['composition', 'Supplies to composition taxable persons'],
  ['uin', 'Supplies to UIN holders'],
];
const INWARD_COLUMNS = [['interState', 'Inter-state supplies'], ['intraState', 'Intra-state supplies']];
const money = (n) => n == null ? '—' : Number(n).toLocaleString('en-IN', {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
});
const right = { textAlign: 'right', whiteSpace: 'nowrap' };
const exportValue = (n) => n ?? 'Not recorded';

function Section({ title, children, note }) {
  return <section className="card" style={{ padding: 0, marginBottom: 16, overflow: 'auto' }}>
    <h3 style={{ margin: 0, padding: '12px 14px', fontSize: 14, borderBottom: '1px solid var(--border)' }}>{title}</h3>
    {children}
    {note && <div style={{ padding: '10px 14px', color: 'var(--text3)', fontSize: 12 }}>{note}</div>}
  </section>;
}

function AmountCells({ columns, value }) {
  return columns.map(([key]) => <td key={key} style={right}>{money(value?.[key])}</td>);
}

function AmountTable({ columns, label, groups }) {
  return <table className="crm-table" style={{ fontSize: 12.5 }}>
    <thead><tr>
      <th style={{ minWidth: 300 }}>{label}</th>
      {columns.map(([key, title]) => <th key={key} style={{ textAlign: 'right' }}>{title}</th>)}
    </tr></thead>
    <tbody>{groups.map((group, index) => <GroupRows key={group.title || index} group={group} columns={columns} />)}</tbody>
  </table>;
}

function GroupRows({ group, columns }) {
  return <>
    {group.title && <tr><td colSpan={columns.length + 1} style={{ fontWeight: 600 }}>{group.title}</td></tr>}
    {group.rows.map(([code, label, value]) => <tr key={code} data-testid="gstr3b-row">
      <td>{code.replace(/^[345](?:\.[12])?/, '')} {label}</td>
      <AmountCells columns={columns} value={value} />
    </tr>)}
  </>;
}

function PlaceOfSupplyTable({ entries }) {
  return <table className="crm-table" style={{ fontSize: 12.5 }}>
    <thead>
      <tr>
        <th rowSpan={2}>Place of Supply (State / UT)</th>
        {POS_GROUPS.map(([key, label]) => <th key={key} colSpan={2} style={{ textAlign: 'center' }}>{label}</th>)}
      </tr>
      <tr>{POS_GROUPS.flatMap(([key]) => [
        <th key={`${key}-value`} style={right}>Total Taxable Value</th>,
        <th key={`${key}-igst`} style={right}>Integrated Tax</th>,
      ])}</tr>
    </thead>
    <tbody>{entries.map(({ placeOfSupply, ...categories }) => <tr key={placeOfSupply} data-testid="gstr3b-pos-row">
      <td>{placeOfSupply}</td>
      {POS_GROUPS.map(([key]) => <AmountCells key={key} columns={[['taxable'], ['igst']]} value={categories[key]} />)}
    </tr>)}</tbody>
  </table>;
}

function reportRows(data) {
  const sections = data?.sections || {};
  const outward = OUTWARD_ROWS.map(([code, label, key]) => [code, label, sections.outward?.[key] ?? (key === 'outward' ? data?.outward : null)]);
  const itc = ITC_GROUPS.map(({ title, rows }) => ({ title, rows: rows.map(([code, label, key]) => [code, label, sections.itc?.[key] ?? (key === 'other' ? data?.itc : null)]) }));
  const inward = INWARD_ROWS.map(([code, label, key]) => [code, label, sections.inward?.[key]]);
  const categories = { unregistered: data?.interStateUnregistered || [], composition: null, uin: null, ...sections.interState };
  const places = [...new Set(POS_GROUPS.flatMap(([key]) => (categories[key] || []).map((p) => p.placeOfSupply)))].sort();
  const pos = (places.length ? places : ['No recorded place of supply']).map((placeOfSupply) => ({
    placeOfSupply,
    ...Object.fromEntries(POS_GROUPS.map(([key]) => [key, categories[key] == null ? null : (
      categories[key].find((p) => p.placeOfSupply === placeOfSupply) || { taxable: 0, igst: 0 }
    )])),
  }));
  return { outward, itc, inward, pos };
}

function makeGrid({ outward, itc, inward, pos }, { from, to }) {
  const taxRow = ([code, label, v], taxable) => [code, label, taxable ? exportValue(v?.taxable) : '', ...TAX_COLUMNS.map(([key]) => exportValue(v?.[key])), '', ''];
  const rows = [
    ...outward.map((row) => taxRow(row, true)),
    ...pos.flatMap((p) => POS_GROUPS.map(([key, label]) => ['3.2', `${p.placeOfSupply} / ${label}`, exportValue(p[key]?.taxable), exportValue(p[key]?.igst), '', '', '', '', ''])),
    ...itc.flatMap((group) => group.rows.map((row) => taxRow(row, false))),
    ...inward.map(([code, label, v]) => [code, label, '', '', '', '', '', exportValue(v?.interState), exportValue(v?.intraState)]),
  ];
  const headers = ['Table', 'Details / Place of Supply', 'Taxable Value', 'IGST', 'CGST', 'SGST / UTGST', 'Cess', 'Inter-state supplies', 'Intra-state supplies'];
  return { headers, rows, pdfDocument: () => ({
    pageSize: 'A4', pageOrientation: 'landscape', defaultStyle: { fontSize: 8 },
    content: [
      { text: 'GSTR-3B', fontSize: 16, bold: true, margin: [0, 0, 0, 8] },
      { text: `Period ${from || ''} to ${to || ''}`, margin: [0, 0, 0, 6] },
      { text: 'Recorded CRM figures. Not recorded indicates a classification or adjustment that must be reconciled.', margin: [0, 0, 0, 8] },
      { layout: 'lightHorizontalLines', table: { headerRows: 1, widths: [40, '*', 65, 58, 58, 58, 48, 64, 64], body: [headers.map((text) => ({ text, bold: true })), ...rows.map((row) => row.map(String))] } },
    ],
  }) };
}

export default function Gstr3bPage() {
  const period = usePeriod('lastMonth');
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const { from, to } = period.range;

  useEffect(() => {
    let active = true;
    setData(null);
    if (!from || !to || from > to) {
      setBusy(false);
      return undefined;
    }
    setBusy(true);
    accountingApi.gstr3b({ from, to })
      .then((result) => { if (active) setData(result); })
      .catch((e) => { if (active) showToast(e.response?.data?.error || 'Could not load the report', 'error'); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [from, to]);

  const rows = useMemo(() => reportRows(data), [data]);
  const grid = useMemo(() => data ? makeGrid(rows, data) : { headers: [], rows: [] }, [data, rows]);

  return <ReportShell reportKey="gstr3b" title="GSTR-3B" period={period} grid={grid} busy={busy}>
    {!data ? <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--text3)' }}>
      {busy ? 'Loading…' : 'No data for this period.'}
    </div> : <>
      <div style={{ color: 'var(--text3)', marginBottom: 12, fontSize: 12 }}>
        Amounts are in INR. A dash means the CRM does not have the classification or adjustment required for that field. Reconcile these amounts with the GST return before filing.
      </div>
      <Section title="3.1 Details of Outward Supplies and Inward Supplies Liable to Reverse Charge"
        note="The first row shows the recorded GST invoice totals. Review the classification of any zero-tax or reverse-charge supplies before filing.">
        <AmountTable columns={SUPPLY_COLUMNS} label="Nature of Supplies" groups={[{ rows: rows.outward }]} />
      </Section>
      <Section title="3.2 Details of Inter-State Supplies to Unregistered Persons, Composition Taxable Persons and UIN Holders">
        <PlaceOfSupplyTable entries={rows.pos} />
      </Section>
      <Section title="4. Details of Eligible Input Tax Credit"
        note="All other ITC shows GST recorded on purchase bills. Verify eligibility, imports, reverse charges and reversals against GSTR-2B before filing.">
        <AmountTable columns={TAX_COLUMNS} label="Details" groups={rows.itc} />
      </Section>
      <Section title="5. Details of Exempt, Nil-Rated and Non-GST Inward Supplies">
        <AmountTable columns={INWARD_COLUMNS} label="Nature of Supplies" groups={[{ rows: rows.inward }]} />
      </Section>
    </>}
  </ReportShell>;
}
