/**
 * ExpenseVoucher — the printable A5 slip for one expense.
 *
 * Laid out landscape on A5, which is what a voucher book is: half a sheet,
 * two to a page, signed at the bottom by whoever took the money and whoever
 * authorised it.
 *
 * The company name across the top is read from company settings, so the slip
 * carries the business that actually paid.
 */
import { deriveExpenseVoucher, vMoney } from './expenseVoucherView';

export default function ExpenseVoucher({ expense, company, bankNames }) {
  const v = deriveExpenseVoucher(expense, company, { bankNames });

  const field = (label, value) => (
    <>
      <div style={{ fontWeight: 700 }}>{label}</div>
      <div>{value || '—'}</div>
    </>
  );

  return (
    <>
      <style>{`
        .ev-doc { background: #eef1ee; padding: 14px 0; }
        .ev-page {
          width: 210mm; min-height: 148mm; margin: 0 auto; padding: 10mm 12mm;
          background: #fff; color: #111; box-sizing: border-box;
          font-family: Arial, Helvetica, sans-serif; font-size: 12px; line-height: 1.45;
          border: 1px solid #111; display: flex; flex-direction: column;
        }
        .ev-page * { box-sizing: border-box; }
        .ev-co { text-align: center; font-size: 22px; font-weight: 700; letter-spacing: .5px; }
        .ev-title { text-align: center; font-size: 13px; font-weight: 700; margin-top: 2px; }
        .ev-rule { border-bottom: 1.5px solid #111; margin: 8px 0 10px; }
        .ev-fields {
          display: grid; grid-template-columns: 110px 1fr 90px 1fr;
          row-gap: 5px; column-gap: 8px; align-items: baseline;
        }
        .ev-notes { grid-column: 2 / -1; }
        .ev-t { width: 100%; border-collapse: collapse; margin-top: 12px; }
        .ev-t th, .ev-t td { border: 1px solid #111; padding: 5px 8px; }
        .ev-t th { background: #e8e8e8; text-align: left; font-weight: 700; }
        .ev-r { text-align: right; }
        .ev-c { text-align: center; }
        .ev-total { text-align: right; font-size: 16px; font-weight: 700; margin-top: 10px; }
        .ev-foot { display: flex; justify-content: space-between; margin-top: 6px; }
        .ev-signs { display: flex; justify-content: space-between; margin-top: auto; padding-top: 28px; }
        .ev-sign { width: 42%; }
        .ev-sign-line { border-top: 1px solid #111; padding-top: 3px; text-align: center; font-size: 11px; }
        @media print {
          .ev-doc { background: #fff; padding: 0; }
          .ev-page { width: auto; min-height: auto; margin: 0; border: none; padding: 8mm; }
          .no-print { display: none !important; }
          /* The slip is shown in a modal, and a modal prints as a grey box
             floating over a cropped page unless it is flattened back into
             ordinary flow first. */
          .ev-overlay {
            position: static !important; inset: auto !important;
            background: none !important; padding: 0 !important;
            overflow: visible !important; z-index: auto !important;
          }
          .ev-overlay > div { max-width: none !important; margin: 0 !important; }
          @page { size: A5 landscape; margin: 0; }
        }
      `}</style>

      <div className="ev-doc">
        <section className="ev-page" data-testid="ev-page">
          <div className="ev-co" data-testid="ev-company">{v.companyName}</div>
          <div className="ev-title">{v.title}</div>
          <div className="ev-rule" />

          <div className="ev-fields">
            {field('Voucher No.', v.voucherNo)}
            {field('Date', v.date)}
            {field('Party Name', v.partyName)}
            {field('Supply', v.supply)}
            {field('Category', v.category)}
            {field('Payment', v.payment)}
            <div style={{ fontWeight: 700 }}>Notes</div>
            <div className="ev-notes">{v.notes || '—'}</div>
            {v.ref && (
              <>
                <div style={{ fontWeight: 700 }}>Ref</div>
                <div className="ev-notes">{v.ref}</div>
              </>
            )}
          </div>

          <table className="ev-t">
            <thead>
              <tr>
                <th>Item</th>
                <th className="ev-c" style={{ width: 54 }}>Qty</th>
                <th className="ev-r" style={{ width: 96 }}>Price (₹)</th>
                <th className="ev-r" style={{ width: 90 }}>Disc. (₹)</th>
                <th className="ev-r" style={{ width: 110 }}>Amount (₹)</th>
              </tr>
            </thead>
            <tbody>
              {v.items.map((it, i) => (
                <tr key={i}>
                  <td>{it.name}</td>
                  <td className="ev-c">{it.qty}</td>
                  <td className="ev-r">{vMoney(it.price)}</td>
                  <td className="ev-r">{vMoney(it.disc)}</td>
                  <td className="ev-r">{vMoney(it.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="ev-total" data-testid="ev-total">Total: ₹ {vMoney(v.total)}</div>
          <div className="ev-foot">
            <span>{v.words}</span>
            <span>Discount: ₹ {vMoney(v.discount)}</span>
          </div>

          <div className="ev-signs">
            <div className="ev-sign"><div className="ev-sign-line">Received By</div></div>
            <div className="ev-sign"><div className="ev-sign-line">Authorised Sign</div></div>
          </div>
        </section>
      </div>
    </>
  );
}
