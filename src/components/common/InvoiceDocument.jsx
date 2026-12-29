/**
 * InvoiceDocument — the printable A4 GST tax invoice.
 *
 * Renders one <section class="inv-page"> per statutory copy (ORIGINAL FOR
 * RECIPIENT / DUPLICATE FOR TRANSPORTER / TRIPLICATE FOR SUPPLIER), each on its
 * own sheet. Print CSS hides the app chrome so Ctrl+P / Save-as-PDF produces the
 * document alone.
 *
 * Everything is read from the invoice's OWN stored snapshot (inv.company,
 * inv.bank, inv.terms, …) rather than current company settings, so reprinting an
 * old invoice shows the business exactly as it was when the invoice was issued.
 */
import { Fragment, useMemo } from 'react';
import { deriveInvoiceView, itemValue, money, plain, fmtDate, round2 } from './invoiceView';

function LineItemsTable({ v, children }) {
  const { columns, boxed, items, totalStart, totals } = v;
  return (
    <table className={`inv-t inv-items${boxed ? '' : ' inv-items-cash'}`}>
      <colgroup>
        {columns.map(({ key, width }) => <col key={key} style={width === '*' ? undefined : { width: `${width / 5.3}%` }} />)}
      </colgroup>
      <thead>
        <tr>
          {columns.map(({ key, head, align }) => <th key={key} scope="col" style={{ textAlign: align || 'center' }}>{head}</th>)}
        </tr>
      </thead>
      <tbody>
        {items.map((item, index) => (
          <tr key={index} className="inv-item-row">
            {columns.map(({ key, align }) => (
              <td key={key} style={{ textAlign: align || 'center' }}>
                {key === 'name' ? (
                  <>
                    <strong>{itemValue(v, key, item, index)}</strong>
                    {item.description && <div className="inv-item-note">{item.description}</div>}
                    {Array.isArray(item.extras) && item.extras.map((extra, extraIndex) => (
                      <div key={extraIndex} className="inv-item-note">
                        {extra.label && <strong>{extra.label}{extra.value || Number(extra.amount) > 0 ? ': ' : ''}</strong>}
                        {extra.value || ''}
                        {Number(extra.amount) > 0 && ` ${money(extra.amount)}`}
                      </div>
                    ))}
                  </>
                ) : (
                  <>
                    {itemValue(v, key, item, index)}
                    {key === 'rate' && item.rateOn === 'area' && <div className="inv-item-note">per area</div>}
                  </>
                )}
              </td>
            ))}
          </tr>
        ))}
        {children}
        <tr className="inv-items-total">
          <td colSpan={totalStart} className="inv-r">{boxed ? 'TOTAL' : 'SUBTOTAL'}</td>
          {columns.slice(totalStart).map(({ key, align }) => (
            <td key={key} style={{ textAlign: align || 'center' }}>{totals[key] || ''}</td>
          ))}
        </tr>
      </tbody>
    </table>
  );
}

function InvoiceAmountRow({ v, label, value }) {
  return (
    <tr>
      <td colSpan={v.amountIndex} className="inv-r"><i>{label}</i></td>
      <td className="inv-r">{value}</td>
      {v.columns.slice(v.amountIndex + 1).map(({ key }) => <td key={key} />)}
    </tr>
  );
}

function NonGstBillPage({ v, copy }) {
  const {
    inv, cancelled, allCharges, billDiscount, qr, co, bank, title, words,
  } = v;
  const received = round2(Number(inv.paidAmount) || 0);
  const balance = round2(Math.max(0, (Number(inv.total) || 0) - received));
  const hasBank = Boolean(bank.holderName || bank.ifsc || bank.accountNumber || bank.branch);

  return (
    <section className="inv-page" style={{ padding: '12mm' }}>
      {cancelled && <div className="inv-cancelled" data-testid="inv-cancelled">CANCELLED</div>}

      {/* Top header: Logo + Seller on left, BILL OF SUPPLY + Invoice Meta on right */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
        <div style={{ display: 'flex', gap: 12, flex: '1 1 56%' }}>
          {co.logo && (
            <img src={co.logo} alt="" style={{ height: 58, maxWidth: 96, objectFit: 'contain' }} />
          )}
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#111', lineHeight: 1.2 }}>{co.name || '—'}</div>
            {co.address && <div style={{ marginTop: 3, color: '#222', fontSize: 9.5, whiteSpace: 'pre-line' }}>{co.address}</div>}
            {co.phone && <div style={{ marginTop: 2, fontSize: 9.5 }}><b>Mobile :</b> {co.phone}</div>}
            {co.email && <div style={{ fontSize: 9.5 }}><b>Email :</b> {co.email}</div>}
          </div>
        </div>

        <div style={{ flex: '0 0 42%' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 700, letterSpacing: 0.3, color: '#111' }}>{title}</span>
            {copy && <span className="inv-copy">{copy}</span>}
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 9.5 }}>
            <tbody>
              <tr>
                <td style={{ padding: '2px 4px', color: '#333' }}>Invoice No.</td>
                <td style={{ padding: '2px 4px', color: '#333', width: 12 }}>:</td>
                <td style={{ padding: '2px 0', textAlign: 'right', fontWeight: 700 }}>{inv.invoiceNo || '—'}</td>
              </tr>
              <tr>
                <td style={{ padding: '2px 4px', color: '#333' }}>Invoice Date</td>
                <td style={{ padding: '2px 4px', color: '#333' }}>:</td>
                <td style={{ padding: '2px 0', textAlign: 'right', fontWeight: 700 }}>{fmtDate(inv.date)}</td>
              </tr>
              {inv.dueDate && (
                <tr>
                  <td style={{ padding: '2px 4px', color: '#333' }}>Due Date</td>
                  <td style={{ padding: '2px 4px', color: '#333' }}>:</td>
                  <td style={{ padding: '2px 0', textAlign: 'right', fontWeight: 700 }}>{fmtDate(inv.dueDate)}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* BILL TO */}
      <div style={{ marginTop: 14 }}>
        <div style={{ display: 'inline-block', minWidth: 140, background: '#e5e7eb', padding: '3px 8px', fontWeight: 700, fontSize: 9.5, letterSpacing: 0.3 }}>
          BILL TO
        </div>
        <div style={{ marginTop: 5, fontSize: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 11 }}>{inv.clientName || '—'}</div>
          {inv.clientAddress && <div style={{ marginTop: 2, color: '#222' }}>{inv.clientAddress}</div>}
          {inv.clientPhone && <div style={{ marginTop: 2 }}><b>Mobile :</b> {inv.clientPhone}</div>}
        </div>
      </div>

      <LineItemsTable v={v} />

      {/* Bottom 2-column section */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 24, marginTop: 16 }}>
        {/* Left: Terms, Bank Details, Payment QR */}
        <div style={{ flex: '1 1 54%', fontSize: 9.5 }}>
          {inv.terms && (
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontWeight: 700, fontSize: 9.5, textTransform: 'uppercase', marginBottom: 3 }}>TERMS AND CONDITIONS</div>
              <div style={{ whiteSpace: 'pre-line', color: '#222', lineHeight: 1.4 }}>{inv.terms}</div>
            </div>
          )}

          {hasBank && (
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontWeight: 700, fontSize: 9.5, textTransform: 'uppercase', marginBottom: 3 }}>BANK DETAILS</div>
              <table style={{ borderCollapse: 'collapse', fontSize: 9.5 }}>
                <tbody>
                  <tr><td style={{ padding: '1px 12px 1px 0', color: '#333' }}>Name:</td><td>{bank.holderName || co.name || '—'}</td></tr>
                  <tr><td style={{ padding: '1px 12px 1px 0', color: '#333' }}>IFSC Code:</td><td>{bank.ifsc || '—'}</td></tr>
                  <tr><td style={{ padding: '1px 12px 1px 0', color: '#333' }}>Account No:</td><td>{bank.accountNumber || '—'}</td></tr>
                  <tr><td style={{ padding: '1px 12px 1px 0', color: '#333' }}>Bank:</td><td>{bank.branch || '—'}</td></tr>
                </tbody>
              </table>
            </div>
          )}

          {qr && (
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontWeight: 700, fontSize: 9.5, textTransform: 'uppercase', marginBottom: 4 }}>PAYMENT QR CODE</div>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
                <div>
                  <div>UPI ID:</div>
                  <div style={{ fontWeight: 600 }}>{bank.upiId}</div>
                </div>
                <img src={qr} alt="UPI QR" style={{ width: 82, height: 82 }} />
              </div>
            </div>
          )}

          {inv.notes && (
            <div style={{ marginTop: 8 }}>
              <div style={{ fontWeight: 700, fontSize: 9.5, textTransform: 'uppercase', marginBottom: 2 }}>NOTES</div>
              <div style={{ whiteSpace: 'pre-line', color: '#222' }}>{inv.notes}</div>
            </div>
          )}
        </div>

        {/* Right: Totals, Words, Signature */}
        <div style={{ flex: '0 0 42%', fontSize: 9.5 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>
              {billDiscount > 0 && (
                <tr style={{ borderTop: '1px solid #d1d5db' }}>
                  <td style={{ padding: '4px 0', color: '#333' }}>Bill Discount</td>
                  <td style={{ padding: '4px 0', textAlign: 'right' }}>− {money(billDiscount)}</td>
                </tr>
              )}
              {allCharges.map((ch, k) => (
                <tr key={k} style={{ borderTop: '1px solid #d1d5db' }}>
                  <td style={{ padding: '4px 0', color: '#333' }}>{ch.label || 'Charge'}</td>
                  <td style={{ padding: '4px 0', textAlign: 'right' }}>{money(ch.amount)}</td>
                </tr>
              ))}
              {inv.roundOff != null && Number(inv.roundOff) !== 0 && (
                <tr style={{ borderTop: '1px solid #d1d5db' }}>
                  <td style={{ padding: '4px 0', color: '#333' }}>Round Off</td>
                  <td style={{ padding: '4px 0', textAlign: 'right' }}>
                    {Number(inv.roundOff) > 0 ? '+ ' : '− '}{money(Math.abs(Number(inv.roundOff)))}
                  </td>
                </tr>
              )}
              <tr style={{ borderTop: '1px solid #6b7280', borderBottom: '1px solid #d1d5db' }}>
                <td style={{ padding: '5px 0', fontWeight: 700 }}>Total Amount</td>
                <td style={{ padding: '5px 0', textAlign: 'right', fontWeight: 700 }}>{money(inv.total)}</td>
              </tr>
              <tr>
                <td style={{ padding: '4px 0', color: '#333' }}>Received Amount</td>
                <td style={{ padding: '4px 0', textAlign: 'right' }}>{money(received)}</td>
              </tr>
              <tr style={{ borderBottom: '1px solid #6b7280' }}>
                <td style={{ padding: '4px 0', fontWeight: 700 }}>Balance</td>
                <td style={{ padding: '4px 0', textAlign: 'right', fontWeight: 700 }}>{money(balance)}</td>
              </tr>
              {/* The running account — see previousBalance.js for why
                  these are live. Absent unless both were attached, so
                  a failed lookup prints the bill without them rather than
                  printing a zero the customer would read as "nothing owed". */}
              {inv.previousBalance != null && inv.currentBalance != null && (
                <>
                  <tr data-testid="inv-prev-balance">
                    <td style={{ padding: '4px 0', color: '#333' }}>Previous Balance</td>
                    <td style={{ padding: '4px 0', textAlign: 'right' }}>{money(inv.previousBalance)}</td>
                  </tr>
                  <tr data-testid="inv-current-balance" style={{ borderBottom: '1px solid #6b7280' }}>
                    <td style={{ padding: '4px 0', fontWeight: 700 }}>Current Balance</td>
                    <td style={{ padding: '4px 0', textAlign: 'right', fontWeight: 700 }}>{money(inv.currentBalance)}</td>
                  </tr>
                </>
              )}
            </tbody>
          </table>

          <div style={{ marginTop: 14, textAlign: 'right' }}>
            <div style={{ fontWeight: 700 }}>Total Amount (in words)</div>
            <div style={{ marginTop: 2, color: '#222' }}>{words}</div>
            {v.currentBalanceWords != null && (
              <div style={{ marginTop: 8 }} data-testid="inv-current-balance-words">
                <div style={{ fontWeight: 700 }}>Current Balance (in words)</div>
                <div style={{ marginTop: 2, color: '#222' }}>{v.currentBalanceWords}</div>
              </div>
            )}
          </div>

          <div style={{ marginTop: 22, textAlign: 'right' }}>
            {inv.signatureImage && (
              <img src={inv.signatureImage} alt="" style={{ height: 50, maxWidth: 140, objectFit: 'contain', display: 'block', marginLeft: 'auto', marginBottom: 4 }} />
            )}
            <div style={{ fontWeight: 700 }}>Authorised Signature for</div>
            <div style={{ fontWeight: 700 }}>{inv.authorizedSignatory || co.name || '—'}</div>
          </div>
        </div>
      </div>

      {(inv.panCardImage || inv.cancelledChequeImage) && (
        <div className="inv-page-break" style={{ marginTop: 10 }}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Enclosed with {inv.invoiceNo}</div>
          {inv.panCardImage && (
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 9, marginBottom: 2 }}><b>PAN Card</b></div>
              <img src={inv.panCardImage} alt="PAN card"
                style={{ maxWidth: '100%', maxHeight: 330, objectFit: 'contain', border: '1px solid #ddd' }} />
            </div>
          )}
          {inv.cancelledChequeImage && (
            <div>
              <div style={{ fontSize: 9, marginBottom: 2 }}><b>Cancelled Cheque</b></div>
              <img src={inv.cancelledChequeImage} alt="Cancelled cheque"
                style={{ maxWidth: '100%', maxHeight: 330, objectFit: 'contain', border: '1px solid #ddd' }} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default function InvoiceDocument({ invoice, copies: copiesWanted }) {
  // Every figure, flag and label on this page is derived once, in invoiceView,
  // and the PDF download derives its own from the same function — so the file
  // the customer is sent and the sheet they are handed cannot disagree about
  // the numbers. What is left here is the rendering.
  const v = useMemo(() => deriveInvoiceView(invoice, copiesWanted), [invoice, copiesWanted]);
  const {
    inv, isCash, cancelled, taxedCharges, plainCharges,
    mixedRates, hsnRows, hsnTotals, discountBeforeTax,
    billDiscount, halfRate, qr, co, bank,
    partyState, partyStateCode, title, copies, words,
  } = v;

  return (
    <>
      <style>{`
        .inv-doc { background: #eef1ee; padding: 16px 0; }
        .inv-page {
          width: 210mm; min-height: 297mm; margin: 0 auto 16px; padding: 10mm;
          background: #fff; color: #111; box-sizing: border-box;
          font-family: Arial, Helvetica, sans-serif; font-size: 10px; line-height: 1.35;
          box-shadow: 0 2px 10px rgba(0,0,0,.15);
        }
        .inv-page * { box-sizing: border-box; }
        .inv-page { position: relative; }
        .inv-cancelled {
          position: absolute; top: 42%; left: 50%; transform: translate(-50%, -50%) rotate(-24deg);
          font-size: 72px; font-weight: 800; letter-spacing: 6px; color: rgba(220,38,38,.22);
          border: 6px solid rgba(220,38,38,.22); padding: 4px 24px; pointer-events: none;
        }
        .inv-b { border: 1px solid #111; }
        .inv-t { width: 100%; border-collapse: collapse; }
        .inv-t th, .inv-t td { border: 1px solid #111; padding: 4px 6px; vertical-align: top; }
        .inv-t th { background: #e8f0e4; font-size: 9.5px; text-align: center; font-weight: 700; }
        .inv-items { table-layout: fixed; margin-top: 8px; font-size: 9.5px; overflow-wrap: anywhere; }
        .inv-items th, .inv-items td { padding: 4px 3px; }
        .inv-items th { font-size: 8.5px; }
        .inv-item-row { break-inside: avoid; }
        .inv-item-note { font-size: 8.5px; color: #555; margin-top: 1px; white-space: pre-line; }
        .inv-items-total { background: #e8f0e4; font-weight: 700; }
        .inv-items-cash { margin-top: 14px; }
        .inv-items-cash td, .inv-items-cash th { border: 0; }
        .inv-items-cash th, .inv-items-cash .inv-items-total { background: #e5e7eb; }
        .inv-items-cash .inv-item-row { border-bottom: 1px solid #e2e8f0; }
        .inv-r { text-align: right; }
        .inv-c { text-align: center; }
        .inv-muted { color: #555; }
        .inv-title { font-size: 13px; font-weight: 700; letter-spacing: .3px; }
        .inv-copy {
          font-size: 8.5px; border: 1px solid #999; color: #444;
          padding: 2px 8px; border-radius: 3px; text-transform: uppercase; letter-spacing: .4px;
        }
        .inv-co-name { color: #2e7d32; font-size: 15px; font-weight: 700; line-height: 1.15; }
        .inv-sec-h { background: #e8f0e4; font-weight: 700; padding: 3px 6px; border: 1px solid #111; border-bottom: none; }
        @media print {
          .inv-doc { background: #fff; padding: 0; }
          .inv-page { width: auto; min-height: auto; margin: 0; box-shadow: none; padding: 8mm; }
          .inv-page + .inv-page { page-break-before: always; }
          /* Enclosures (PAN card, cancelled cheque) start their own sheet so
             they can be filed apart from the bill and stay legible. */
          .inv-page-break { page-break-before: always; break-before: page; }
          .no-print { display: none !important; }
          @page { size: A4; margin: 0; }
        }
      `}</style>

      <div className="inv-doc">
        {copies.map((copy, ci) => (
          !v.boxed
            ? <NonGstBillPage key={ci} v={v} copy={copy} />
            : (
          <section className="inv-page" key={ci}>
            {cancelled && <div className="inv-cancelled" data-testid="inv-cancelled">CANCELLED</div>}
            {/* Title + copy designation */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <span className="inv-title">{title}</span>
              {copy && <span className="inv-copy">{copy}</span>}
            </div>
            {/* Statutory declaration — a composition dealer must state that it
                cannot collect tax; a reverse-charge supply must say the recipient
                pays it. Both are required wording on the document itself. */}
            {inv.taxNote && (
              <div style={{ fontSize: 9.5, fontWeight: 700, marginBottom: 6, textTransform: 'uppercase', letterSpacing: .2 }}>
                {inv.taxNote}
              </div>
            )}

            {/* Seller header + invoice meta */}
            <table className="inv-t">
              <tbody>
                <tr>
                  <td style={{ width: '58%' }}>
                    <div style={{ display: 'flex', gap: 10 }}>
                      {co.logo && <img src={co.logo} alt="" style={{ height: 46, maxWidth: 90, objectFit: 'contain' }} />}
                      <div>
                        <div className="inv-co-name">{co.name || '—'}</div>
                        {co.address && <div style={{ marginTop: 3 }}>{co.address}</div>}
                        <div style={{ marginTop: 3 }}>
                          {co.gstNo && <><b>GSTIN:</b> {co.gstNo}&nbsp;&nbsp;</>}
                          {co.phone && <><b>Mobile:</b> {co.phone}</>}
                        </div>
                        {co.pan && <div><b>PAN Number:</b> {co.pan}</div>}
                        {co.email && <div><b>Email:</b> {co.email}</div>}
                      </div>
                    </div>
                  </td>
                  <td style={{ padding: 0 }}>
                    <table className="inv-t" style={{ border: 'none' }}>
                      <tbody>
                        {v.quoteMeta ? v.quoteMeta.map((row) => (
                          <Fragment key={row[0][0]}>
                            <tr>{row.map(([label, , span]) => <th key={label} colSpan={span}>{label}</th>)}</tr>
                            <tr className="inv-c">{row.map(([label, value, span]) => <td key={label} colSpan={span}>{value}</td>)}</tr>
                          </Fragment>
                        )) : (inv.type === 'sales_return' || inv.type === 'credit_note' || inv.type === 'purchase_return' || inv.type === 'debit_note') ? (
                          <>
                            <tr>
                              <th colSpan={2}>{inv.type === 'credit_note' ? 'Credit Note No.' : inv.type === 'debit_note' ? 'Debit Note No.' : 'Return No.'}</th>
                              <th>{inv.type === 'credit_note' ? 'Credit Note Date' : inv.type === 'debit_note' ? 'Debit Note Date' : 'Return Date'}</th>
                            </tr>
                            <tr className="inv-c">
                              <td colSpan={2}>{inv.invoiceNo || '—'}</td>
                              <td>{fmtDate(inv.date)}</td>
                            </tr>
                            <tr>
                              <th>PO Number</th><th>Approved By</th><th>Sales Person</th>
                            </tr>
                            <tr className="inv-c">
                              <td>{inv.poNumber || '—'}</td>
                              <td>{inv.approvedBy || '—'}</td>
                              <td>{inv.salesPerson || '—'}</td>
                            </tr>
                          </>
                        ) : (
                          <>
                            <tr>
                              <th>Invoice No.</th><th>Invoice Date</th><th>Due Date</th>
                            </tr>
                            <tr className="inv-c">
                              <td>{inv.invoiceNo || '—'}</td>
                              <td>{fmtDate(inv.date)}</td>
                              <td>{fmtDate(inv.dueDate)}</td>
                            </tr>
                            <tr>
                              <th>Approved By</th><th>Event Type</th><th>Sales Person</th>
                            </tr>
                            <tr className="inv-c">
                              <td>{inv.approvedBy || '—'}</td>
                              <td>{inv.eventType || '—'}</td>
                              <td>{inv.salesPerson || '—'}</td>
                            </tr>
                            {(inv.ewayBillNo || inv.poNumber) && (
                              <>
                                <tr><th>E-Way Bill No.</th><th colSpan={2}>P.O. No.</th></tr>
                                <tr className="inv-c">
                                  <td>{inv.ewayBillNo || '—'}</td>
                                  <td colSpan={2}>{inv.poNumber || '—'}</td>
                                </tr>
                              </>
                            )}
                          </>
                        )}
                        {!v.isQuote && (
                          <>
                            <tr><th colSpan={3} style={{ textAlign: 'left' }}>Delivery Type</th></tr>
                            <tr><td colSpan={3}>{inv.deliveryType || '—'}</td></tr>
                          </>
                        )}
                      </tbody>
                    </table>
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Bill To / Ship To */}
            <table className="inv-t" style={{ marginTop: 6 }}>
              <tbody>
                <tr>
                  <th style={{ width: '50%', textAlign: 'left' }}>{(inv.type === 'purchase_return' || (inv.type === 'debit_note' && inv.partyType === 'vendor')) ? 'SUPPLIER NAME' : (inv.type === 'sales_return' || inv.type === 'credit_note' || inv.type === 'debit_note') ? 'PARTY NAME' : 'BILL TO'}</th>
                  <th style={{ textAlign: 'left' }}>{(inv.type === 'purchase_return' || (inv.type === 'debit_note' && inv.partyType === 'vendor')) ? 'SHIP TO' : (inv.type === 'sales_return' || inv.type === 'credit_note' || inv.type === 'debit_note') ? 'SHIP FROM' : 'SHIP TO'}</th>
                </tr>
                <tr>
                  <td>
                    <div style={{ fontWeight: 700 }}>{inv.clientName || '—'}</div>
                    {/* A quotation puts the mobile right under the name, on
                        both sides, and leaves Place of Supply out. */}
                    {v.isQuote && inv.clientPhone && <div><b>Mobile:</b> {inv.clientPhone}</div>}
                    {inv.clientAddress && <div><b>Address:</b> {inv.clientAddress}</div>}
                    <div>
                      {inv.clientGstNo && <><b>GSTIN:</b> {inv.clientGstNo}&nbsp;&nbsp;</>}
                      {/* The state and its GST code, which a GST document is
                          expected to carry. Derived from the GSTIN when the
                          invoice did not store a Place of Supply of its own. */}
                      {partyState && <><b>State:</b> {partyState}&nbsp;&nbsp;</>}
                      {partyStateCode && <><b>Code:</b> {partyStateCode}</>}
                    </div>
                    <div>
                      {!v.isQuote && inv.placeOfSupply && <><b>Place of Supply:</b> {inv.placeOfSupply}</>}
                    </div>
                    <div>
                      {!v.isQuote && inv.clientPhone && <><b>Mobile:</b> {inv.clientPhone}&nbsp;&nbsp;</>}
                      {inv.clientPan && <><b>PAN Number:</b> {inv.clientPan}</>}
                    </div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 700 }}>{inv.shipToName || inv.clientName || '—'}</div>
                    {v.isQuote && inv.clientPhone && <div><b>Mobile:</b> {inv.clientPhone}</div>}
                    {(inv.shipToAddress || inv.clientAddress) && <div>{v.isQuote && <b>Address: </b>}{inv.shipToAddress || inv.clientAddress}</div>}
                    {/* Same identity details on the consignee side — a shipment
                        to a different state is what decides IGST, so the state
                        has to be readable here too. */}
                    <div>
                      {inv.clientGstNo && <><b>GSTIN:</b> {inv.clientGstNo}&nbsp;&nbsp;</>}
                      {partyState && <><b>State:</b> {partyState}&nbsp;&nbsp;</>}
                      {partyStateCode && <><b>Code:</b> {partyStateCode}</>}
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>

            <LineItemsTable v={v}>
              {discountBeforeTax && billDiscount > 0 && (
                <InvoiceAmountRow v={v} label="Discount" value={`− ${plain(billDiscount)}`} />
              )}
              {taxedCharges.map((ch, i) => (
                <InvoiceAmountRow key={`tch${i}`} v={v}
                  label={`${ch.label || 'Charge'}${mixedRates ? '' : ` (GST @${ch.taxRate}%)`}`} value={plain(ch.amount)} />
              ))}
              {isCash ? null : inv.interState ? (
                <InvoiceAmountRow v={v} label={`IGST${mixedRates ? '' : `@${inv.gstRate || 0}%`}`} value={money(inv.igst)} />
              ) : (
                <>
                  <InvoiceAmountRow v={v} label={`CGST${mixedRates ? '' : `@${halfRate}%`}`} value={money(inv.cgst)} />
                  <InvoiceAmountRow v={v} label={`SGST${mixedRates ? '' : `@${halfRate}%`}`} value={money(inv.sgst)} />
                </>
              )}
              {!discountBeforeTax && billDiscount > 0 && (
                <InvoiceAmountRow v={v} label="Discount" value={`− ${plain(billDiscount)}`} />
              )}
              {plainCharges.map((ch, i) => (
                <InvoiceAmountRow key={`ch${i}`} v={v} label={ch.label || 'Charge'} value={plain(ch.amount)} />
              ))}
              {inv.roundOff != null && Number(inv.roundOff) !== 0 && (
                <InvoiceAmountRow v={v} label="Round Off"
                  value={`${Number(inv.roundOff) > 0 ? '+' : '−'} ${plain(Math.abs(Number(inv.roundOff)))}`} />
              )}
            </LineItemsTable>

            {/* HSN-wise tax summary — omitted on a non-GST bill. */}
            {!isCash && hsnRows.length > 0 && (
              <table className="inv-t" style={{ marginTop: 6 }}>
                <thead>
                  <tr>
                    <th rowSpan={2} style={{ width: 90 }}>HSN/SAC</th>
                    <th rowSpan={2} style={{ width: 90 }}>Taxable Value</th>
                    {inv.interState ? (
                      <th colSpan={2}>IGST</th>
                    ) : (
                      <>
                        <th colSpan={2}>CGST</th>
                        <th colSpan={2}>SGST</th>
                      </>
                    )}
                    <th rowSpan={2}>Total Tax Amount</th>
                  </tr>
                  <tr>
                    <th style={{ width: 50 }}>Rate</th>
                    <th style={{ width: 70 }}>Amount</th>
                    {!inv.interState && (<><th style={{ width: 50 }}>Rate</th><th style={{ width: 70 }}>Amount</th></>)}
                  </tr>
                </thead>
                <tbody>
                  {hsnRows.map((r, i) => (
                    <tr key={i} className="inv-c">
                      <td>{r.hsn}</td>
                      <td className="inv-r">{plain(r.taxable)}</td>
                      {inv.interState ? (
                        <><td>{r.igstRate}%</td><td className="inv-r">{plain(r.igst)}</td></>
                      ) : (
                        <>
                          <td>{r.cgstRate}%</td><td className="inv-r">{plain(r.cgst)}</td>
                          <td>{r.sgstRate}%</td><td className="inv-r">{plain(r.sgst)}</td>
                        </>
                      )}
                      <td className="inv-r">{money(r.totalTax)}</td>
                    </tr>
                  ))}
                  <tr style={{ fontWeight: 700 }} className="inv-c">
                    <td>Total</td>
                    <td className="inv-r">{plain(hsnTotals.taxable)}</td>
                    {inv.interState ? (
                      <><td /><td className="inv-r">{plain(hsnTotals.igst)}</td></>
                    ) : (
                      <>
                        <td /><td className="inv-r">{plain(hsnTotals.cgst)}</td>
                        <td /><td className="inv-r">{plain(hsnTotals.sgst)}</td>
                      </>
                    )}
                    <td className="inv-r">{money(hsnTotals.totalTax)}</td>
                  </tr>
                </tbody>
              </table>
            )}

            {v.currentBalanceWords != null && (
              <table className="inv-t" style={{ marginTop: 6 }}>
                <tbody>
                  <tr data-testid="inv-prev-balance">
                    <td>Previous Balance</td>
                    <td className="inv-r">{money(inv.previousBalance)}</td>
                  </tr>
                  <tr data-testid="inv-current-balance" style={{ fontWeight: 700 }}>
                    <td>Current Balance</td>
                    <td className="inv-r">{money(inv.currentBalance)}</td>
                  </tr>
                </tbody>
              </table>
            )}

            {/* Amount in words */}
            <div className="inv-b" style={{ marginTop: 6, padding: '4px 6px' }}>
              <b>Total Amount (in words)</b>
              <div>{words}</div>
              {v.currentBalanceWords != null && (
                <div style={{ marginTop: 5 }} data-testid="inv-current-balance-words">
                  <b>Current Balance (in words)</b>
                  <div>{v.currentBalanceWords}</div>
                </div>
              )}
            </div>

            {/* Bank details + payment QR */}
            <table className="inv-t" style={{ marginTop: 6 }}>
              <tbody>
                <tr>
                  <th style={{ width: '62%', textAlign: 'left' }}>Bank Details</th>
                  <th style={{ textAlign: 'left' }}>Payment QR Code</th>
                </tr>
                <tr>
                  <td>
                    <div><b>Name:</b> {bank.holderName || co.name || '—'}</div>
                    <div><b>IFSC Code:</b> {bank.ifsc || '—'}</div>
                    <div><b>Account No:</b> {bank.accountNumber || '—'}</div>
                    <div><b>Bank:</b> {bank.branch || '—'}</div>
                  </td>
                  <td className="inv-c">
                    {qr ? (
                      <>
                        <div style={{ textAlign: 'left' }}><b>UPI ID:</b> {bank.upiId}</div>
                        <img src={qr} alt="UPI QR" style={{ width: 96, height: 96, marginTop: 4 }} />
                      </>
                    ) : (
                      <span className="inv-muted">Set a UPI ID in Company Settings to show a payment QR.</span>
                    )}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Terms + signatory */}
            <table className="inv-t" style={{ marginTop: 6 }}>
              <tbody>
                <tr>
                  <th style={{ width: '62%', textAlign: 'left' }}>Terms and Conditions</th>
                  {/* rowSpan, not an empty header above the signature: the
                      border between the two printed as a rule across the
                      signing space. Merged, it is one tall box to sign in. */}
                  <td rowSpan={2} className="inv-c" style={{ verticalAlign: 'bottom', paddingTop: 10 }}>
                    {inv.signatureImage && (
                      <img src={inv.signatureImage} alt="" style={{ height: 54, maxWidth: 150, objectFit: 'contain' }} />
                    )}
                    <div style={{ marginTop: 4 }}>Authorised Signatory For</div>
                    <div><b>{inv.authorizedSignatory || co.name || '—'}</b></div>
                  </td>
                </tr>
                <tr>
                  <td style={{ whiteSpace: 'pre-line', fontSize: 8.5 }}>{inv.terms || '—'}</td>
                </tr>
              </tbody>
            </table>

            {inv.notes && (
              <div className="inv-b" style={{ marginTop: 6, padding: '4px 6px' }}>
                <b>Notes</b>
                <div style={{ whiteSpace: 'pre-line' }}>{inv.notes}</div>
              </div>
            )}

            {/* PAN card / cancelled cheque, when this bill was asked to carry
                them. On their own page: a customer's accounts team files these
                separately from the bill, and shrinking them to fit beside the
                totals would make the numbers on them unreadable. */}
            {(inv.panCardImage || inv.cancelledChequeImage) && (
              <div className="inv-page-break" style={{ marginTop: 10 }}>
                <div style={{ fontWeight: 700, marginBottom: 6 }}>
                  Enclosed with {inv.invoiceNo}
                </div>
                {inv.panCardImage && (
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ fontSize: 9, marginBottom: 2 }}><b>PAN Card</b></div>
                    <img src={inv.panCardImage} alt="PAN card"
                      style={{ maxWidth: '100%', maxHeight: 330, objectFit: 'contain', border: '1px solid #ddd' }} />
                  </div>
                )}
                {inv.cancelledChequeImage && (
                  <div>
                    <div style={{ fontSize: 9, marginBottom: 2 }}><b>Cancelled Cheque</b></div>
                    <img src={inv.cancelledChequeImage} alt="Cancelled cheque"
                      style={{ maxWidth: '100%', maxHeight: 330, objectFit: 'contain', border: '1px solid #ddd' }} />
                  </div>
                )}
              </div>
            )}
          </section>
            )
        ))}
      </div>
    </>
  );
}
