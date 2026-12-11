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
import { useMemo } from 'react';
import { deriveInvoiceView, money, plain, fmtDate, round2 } from './invoiceView';

function NonGstBillPage({ v, copy }) {
  const {
    inv, cancelled, items, allCharges, qtyTotal, lineDisc, billDiscount,
    jobNum, sizeOf, lineNet, qr, co, bank, title, words,
  } = v;
  const totalLineDisc = round2(items.reduce((s, it) => s + lineDisc(it), 0));
  const itemsNetTotal = round2(items.reduce((s, it) => s + lineNet(it), 0));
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

      {/* Items table — clean MyBillBook / Vyapar style */}
      <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 14, fontSize: 9.5 }}>
        <thead>
          <tr style={{ background: '#e5e7eb' }}>
            <th style={{ padding: '6px 6px', textAlign: 'center', fontWeight: 700, width: 42 }}>S.NO.</th>
            <th style={{ padding: '6px 8px', textAlign: 'left', fontWeight: 700 }}>SERVICES</th>
            <th style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700, width: 78 }}>QTY.</th>
            <th style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700, width: 68 }}>RATE</th>
            <th style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700, width: 74 }}>DISC.</th>
            <th style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700, width: 84 }}>AMOUNT</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it, i) => {
            const disc = lineDisc(it);
            const rawAmt = Number(it.amount) || 0;
            const pct = disc > 0 && rawAmt > 0
              ? (it.discountType === 'percent' && Number(it.discountValue) > 0
                ? plain(it.discountValue)
                : plain((disc / rawAmt) * 100))
              : null;
            const sz = sizeOf(it);
            const hasArea = jobNum(it, 'area') > 0;
            return (
              <tr key={i} style={{ borderBottom: '1px solid #f1f5f9' }}>
                <td style={{ padding: '7px 6px', textAlign: 'center', verticalAlign: 'top' }}>{i + 1}</td>
                <td style={{ padding: '7px 8px', verticalAlign: 'top' }}>
                  <div style={{ fontWeight: 600 }}>{it.name}</div>
                  {it.description && <div style={{ fontSize: 8.5, color: '#555', marginTop: 1 }}>{it.description}</div>}
                  {(it.jobCategory || sz !== '—' || hasArea) && (
                    <div style={{ fontSize: 8.5, color: '#555', marginTop: 1 }}>
                      {[
                        it.jobCategory,
                        sz !== '—' ? `Size: ${sz}` : null,
                        hasArea ? `Area: ${plain(it.area)}${it.unit ? ' ' + it.unit : ''}` : null,
                      ].filter(Boolean).join(' · ')}
                    </div>
                  )}
                  {Array.isArray(it.extras) && it.extras.length > 0 && (
                    <div style={{ fontSize: 8.5, color: '#444', marginTop: 1 }}>
                      {it.extras.map((e, k) => (
                        <div key={k}>
                          {e.label ? <b>{e.label}:</b> : null}
                          {e.value ? ` ${e.value}` : ''}
                          {Number(e.amount) > 0 ? ` ${plain(e.amount)}` : ''}
                        </div>
                      ))}
                    </div>
                  )}
                </td>
                <td style={{ padding: '7px 8px', textAlign: 'right', verticalAlign: 'top' }}>
                  {plain(it.qty)}{it.unit ? ` ${it.unit}` : ''}
                </td>
                <td style={{ padding: '7px 8px', textAlign: 'right', verticalAlign: 'top' }}>{plain(it.rate)}</td>
                <td style={{ padding: '7px 8px', textAlign: 'right', verticalAlign: 'top' }}>
                  {disc > 0 ? (
                    <>
                      <div>{plain(disc)}</div>
                      {pct && <div style={{ fontSize: 8, color: '#666' }}>({pct}%)</div>}
                    </>
                  ) : '—'}
                </td>
                <td style={{ padding: '7px 8px', textAlign: 'right', verticalAlign: 'top', fontWeight: 600 }}>
                  {plain(lineNet(it))}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr style={{ background: '#e5e7eb', fontWeight: 700 }}>
            <td colSpan={2} style={{ padding: '6px 8px', textAlign: 'center' }}>SUBTOTAL</td>
            <td style={{ padding: '6px 8px', textAlign: 'right' }}>{plain(qtyTotal)}</td>
            <td style={{ padding: '6px 8px' }} />
            <td style={{ padding: '6px 8px', textAlign: 'right' }}>{totalLineDisc > 0 ? money(totalLineDisc) : '—'}</td>
            <td style={{ padding: '6px 8px', textAlign: 'right' }}>{money(itemsNetTotal)}</td>
          </tr>
        </tfoot>
      </table>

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
              {/* The running account, on non-GST bills only — see
                  previousBalance.js for why these are live and why they are
                  not on a tax invoice. Absent unless both were attached, so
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
    inv, isCash, cancelled, items, taxedCharges, plainCharges,
    lineRate, mixedRates, hsnRows, hsnTotals, discountBeforeTax, qtyTotal,
    lineDisc, hasLineDisc, billDiscount, discLabel, jobNum, hasJob, hasWeight,
    sizeOf, lineTax, lineNet, showGstCol, labelSpan, halfRate, qr, co, bank,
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
          isCash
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
                        <tr><th colSpan={3} style={{ textAlign: 'left' }}>Delivery Type</th></tr>
                        <tr><td colSpan={3}>{inv.deliveryType || '—'}</td></tr>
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
                  <th style={{ width: '50%', textAlign: 'left' }}>BILL TO</th>
                  <th style={{ textAlign: 'left' }}>SHIP TO</th>
                </tr>
                <tr>
                  <td>
                    <div style={{ fontWeight: 700 }}>{inv.clientName || '—'}</div>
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
                      {inv.placeOfSupply && <><b>Place of Supply:</b> {inv.placeOfSupply}</>}
                    </div>
                    <div>
                      {inv.clientPhone && <><b>Mobile:</b> {inv.clientPhone}&nbsp;&nbsp;</>}
                      {inv.clientPan && <><b>PAN Number:</b> {inv.clientPan}</>}
                    </div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 700 }}>{inv.shipToName || inv.clientName || '—'}</div>
                    {(inv.shipToAddress || inv.clientAddress) && <div>{inv.shipToAddress || inv.clientAddress}</div>}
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

            {/* Line items */}
            <table className="inv-t" style={{ marginTop: 6 }}>
              <thead>
                <tr>
                  <th style={{ width: 38 }}>S.NO.</th>
                  <th style={{ textAlign: 'left' }}>ITEMS</th>
                  {hasJob && <th style={{ width: 86 }}>CATEGORY</th>}
                  {hasJob && <th style={{ width: 62 }}>SIZE</th>}
                  {hasWeight && <th style={{ width: 48 }}>WT.</th>}
                  {hasJob && <th style={{ width: 62 }}>AREA</th>}
                  <th style={{ width: 72 }}>HSN</th>
                  <th style={{ width: 60 }}>QTY.</th>
                  <th style={{ width: 60 }}>RATE</th>
                  {hasLineDisc && <th style={{ width: 56 }}>DISC.</th>}
                  {showGstCol && <th style={{ width: 44 }}>GST</th>}
                  {hasJob && <th style={{ width: 62 }}>TAX AMT</th>}
                  <th style={{ width: 78 }}>AMOUNT</th>
                  {hasJob && <th style={{ width: 78 }}>G TOTAL</th>}
                </tr>
              </thead>
              <tbody>
                {items.map((it, i) => (
                  <tr key={i}>
                    <td className="inv-c">{i + 1}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{it.name}</div>
                      {it.description && <div className="inv-muted" style={{ fontSize: 8.5 }}>{it.description}</div>}
                      {/* This line's own extra fields — Transport, Installation,
                          a site or reference. They sit in the ITEMS column, so
                          they read before HSN without widening the table. */}
                      {Array.isArray(it.extras) && it.extras.length > 0 && (
                        <div style={{ fontSize: 8.5, marginTop: 1 }}>
                          {it.extras.map((e, k) => (
                            <div key={k}>
                              {e.label ? <b>{e.label}:</b> : null}
                              {e.value ? ` ${e.value}` : ''}
                              {/* A charge has to show its amount, or the line
                                  total cannot be checked against the parts. */}
                              {Number(e.amount) > 0 ? ` ${plain(e.amount)}` : ''}
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    {hasJob && <td className="inv-c">{it.jobCategory || '—'}</td>}
                    {hasJob && <td className="inv-c">{sizeOf(it)}</td>}
                    {hasWeight && <td className="inv-c">{jobNum(it, 'weight') > 0 ? plain(it.weight) : '—'}</td>}
                    {/* The area, in the line's own unit — an 8 × 5 inch job
                        and a 4 × 8 foot job each read in the unit they were
                        quoted in, so the unit is printed with the figure. */}
                    {hasJob && (
                      <td className="inv-c">
                        {jobNum(it, 'area') > 0
                          ? <>{plain(it.area)}{it.unit ? ' ' + it.unit : ''}</>
                          : '—'}
                      </td>
                    )}
                    <td className="inv-c">{it.hsn || '—'}</td>
                    <td className="inv-c">{plain(it.qty)}{it.unit ? ` ${it.unit}` : ''}</td>
                    {/* What the rate is per, when it is not the obvious one. */}
                    <td className="inv-r">
                      {plain(it.rate)}
                      {hasJob && it.rateOn === 'area' && (
                        <span className="inv-muted" style={{ display: 'block', fontSize: 7.5 }}>per area</span>
                      )}
                    </td>
                    {hasLineDisc && <td className="inv-c">{lineDisc(it) > 0 ? discLabel(it) : '—'}</td>}
                    {showGstCol && <td className="inv-c">{lineRate(it)}%</td>}
                    {hasJob && <td className="inv-r">{plain(lineTax(it))}</td>}
                    {/* Goods less discount, PLUS this line's own charges — the
                        same figure the subtotal is built from. */}
                    <td className="inv-r">{plain(lineNet(it))}</td>
                    {/* What this line comes to with its tax on — the figure a
                        customer checks a job against. */}
                    {hasJob && <td className="inv-r">{plain(round2(lineNet(it) + lineTax(it)))}</td>}
                  </tr>
                ))}

                {discountBeforeTax && billDiscount > 0 && (
                  <tr>
                    <td colSpan={labelSpan} className="inv-r"><i>Discount</i></td>
                    <td className="inv-r">− {plain(billDiscount)}</td>
                  </tr>
                )}

                {/* A charge GST was charged on has to be printed ABOVE the tax
                    rows: it is part of the value taxed, and a reader checking
                    the bill must be able to see what the tax was charged on. */}
                {taxedCharges.map((ch, i) => (
                  <tr key={`tch${i}`}>
                    <td colSpan={labelSpan} className="inv-r">
                      <i>{ch.label || 'Charge'}{mixedRates ? '' : ` (GST @${ch.taxRate}%)`}</i>
                    </td>
                    <td className="inv-r">{plain(ch.amount)}</td>
                  </tr>
                ))}

                {!isCash && (inv.interState ? (
                  <tr>
                    <td colSpan={labelSpan} className="inv-r"><i>IGST{mixedRates ? '' : `@${inv.gstRate || 0}%`}</i></td>
                    <td className="inv-r">{money(inv.igst)}</td>
                  </tr>
                ) : (
                  <>
                    <tr>
                      <td colSpan={labelSpan} className="inv-r"><i>CGST{mixedRates ? '' : `@${halfRate}%`}</i></td>
                      <td className="inv-r">{money(inv.cgst)}</td>
                    </tr>
                    <tr>
                      <td colSpan={labelSpan} className="inv-r"><i>SGST{mixedRates ? '' : `@${halfRate}%`}</i></td>
                      <td className="inv-r">{money(inv.sgst)}</td>
                    </tr>
                  </>
                ))}

                {!discountBeforeTax && billDiscount > 0 && (
                  <tr>
                    <td colSpan={labelSpan} className="inv-r"><i>Discount</i></td>
                    <td className="inv-r">− {plain(billDiscount)}</td>
                  </tr>
                )}

                {/* Freight, packing and the like that carry no GST — billed
                    after tax, printed where they were added so the total adds
                    up on inspection. */}
                {plainCharges.map((ch, i) => (
                  <tr key={`ch${i}`}>
                    <td colSpan={labelSpan} className="inv-r"><i>{ch.label || 'Charge'}</i></td>
                    <td className="inv-r">{plain(ch.amount)}</td>
                  </tr>
                ))}

                {/* Without this line the invoice doesn't add up: TOTAL is the
                    rounded figure, while the taxable value and tax above sum to
                    the exact one. Shown with its sign so the reader can check it. */}
                {Number(inv.roundOff) !== 0 && inv.roundOff != null && (
                  <tr>
                    <td colSpan={labelSpan} className="inv-r"><i>Round Off</i></td>
                    <td className="inv-r">
                      {Number(inv.roundOff) > 0 ? '+ ' : '− '}{plain(Math.abs(Number(inv.roundOff)))}
                    </td>
                  </tr>
                )}

                <tr style={{ background: '#e8f0e4', fontWeight: 700 }}>
                  {/* S.NO + ITEMS + HSN, plus the four job columns when they
                      are on, so TOTAL still sits beside the qty it totals. */}
                  <td colSpan={(hasJob ? 6 : 3) + (hasWeight ? 1 : 0)} className="inv-r">TOTAL</td>
                  <td className="inv-c">{plain(qtyTotal)}</td>
                  <td />
                  {hasLineDisc && <td />}
                  {showGstCol && <td />}
                  {hasJob && <td />}
                  {hasJob && <td />}
                  <td className="inv-r">{money(inv.total)}</td>
                </tr>
              </tbody>
            </table>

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

            {/* Amount in words */}
            <div className="inv-b" style={{ marginTop: 6, padding: '4px 6px' }}>
              <b>Total Amount (in words)</b>
              <div>{words}</div>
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
