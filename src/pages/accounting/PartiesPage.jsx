import Icon from '../../components/common/Icon';
/**
 * Parties — unified Customers + Suppliers on /accounting/parties.
 *
 * Master–detail: the left rail lists every party with its running balance; the
 * right pane is the party's full record, opened by selecting one from the list
 * OR automatically right after you create one. Four tabs:
 *
 *   Transactions      — document feed (invoices, receipts, notes / POs, expenses)
 *   Profile           — the stored party record
 *   Ledger (Statement)— the double-entry view from /api/ledger/party/:id
 *   Item Wise Report  — what this party actually buys, rolled up
 *
 * Reads the SAME clients and vendors collections the rest of the CRM uses (no
 * duplication). Balances come from the ledger, not from re-adding invoices here.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { documentReturnState } from '../../utils/documentNavigation';
import { ref, onValue, db, socket } from '../../services/realtime';
import { accountingApi, dbApi, ordersApi, describeError } from '../../services/api';
import { useT } from '../../i18n/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { showToast } from '../../components/common/toast';
import { inr } from '../../components/common/DashboardCharts';
import CreateInvoiceFlow from '../../components/common/CreateInvoiceFlow';
import PartyBulkUpload from '../../components/common/PartyBulkUpload';
import CreatePurchaseFlow from '../../components/common/CreatePurchaseFlow';
// Reuse the report exporters so a party statement downloads in the same shapes
// as every other report, instead of a second CSV/PDF implementation.
import ExportButtons from '../../components/common/reportExport';
import { PaymentForm } from './RecordPaymentPage';

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export const S = {
  title:    { en: 'Parties', hi: 'पार्टी', hinglish: 'Parties' },
  all:      { en: 'All', hi: 'सभी', hinglish: 'All', gu: 'બધા', mr: 'सर्व' },
  customers:{ en: 'Customers', hi: 'ग्राहक', hinglish: 'Customers' },
  suppliers:{ en: 'Suppliers', hi: 'आपूर्तिकर्ता', hinglish: 'Suppliers' },
  customer: { en: 'Customer', hi: 'ग्राहक', hinglish: 'Customer', gu: 'ગ્રાહક', mr: 'ग्राहक' },
  supplier: { en: 'Supplier', hi: 'आपूर्तिकर्ता', hinglish: 'Supplier', gu: 'સપ્લાયર', mr: 'पुरवठादार' },
  newCustomer: { en: '+ New customer', hi: '+ नया ग्राहक', hinglish: '+ Naya customer' },
  newSupplier: { en: '+ New supplier', hi: '+ नया आपूर्तिकर्ता', hinglish: '+ Naya supplier' },
  importExcel: { en: '⬆️ Import from Excel', hi: 'Excel से इम्पोर्ट', hinglish: 'Excel se import' },
  searchParty: { en: 'Search Party', hi: 'पार्टी खोजें', hinglish: 'Search Party' },
  none:     { en: 'No parties yet.', hi: 'अभी कोई पार्टी नहीं।', hinglish: 'Abhi koi party nahi.' },
  pickOne:  { en: 'Select a party to see its details', hi: 'विवरण देखने के लिए पार्टी चुनें', hinglish: 'Details dekhne ke liye party chunein' },
  // Detail header
  sendReminder: { en: 'Send Reminder', hi: 'रिमाइंडर भेजें', hinglish: 'Send Reminder' },
  createInvoice:{ en: 'Create Sales Invoice', hi: 'सेल्स इनवॉइस बनाएं', hinglish: 'Create Sales Invoice' },
  createQuotation:{ en: 'Create Quotation', hi: 'कोटेशन बनाएं', hinglish: 'Create Quotation' },
  salesReturn:  { en: 'Sales Return', hi: 'सेल्स रिटर्न', hinglish: 'Sales Return' },
  creditNote:   { en: 'Credit Note', hi: 'क्रेडिट नोट', hinglish: 'Credit Note' },
  createPurchase:{ en: 'Create Purchase', hi: 'खरीद दर्ज करें', hinglish: 'Purchase banayein' },
  createPurchaseOrder:{ en: 'Create Purchase Order', hi: 'खरीद आदेश बनाएँ', hinglish: 'Create Purchase Order' },
  paymentIn:    { en: 'Payment In', hi: 'भुगतान प्राप्त', hinglish: 'Payment In' },
  onAccountTile:{ en: 'On Account', hi: 'खाते में जमा', hinglish: 'On Account' },
  paymentOut:   { en: 'Payment Out', hi: 'भुगतान किया', hinglish: 'Payment Out' },
  recordPayment:{ en: 'Record Payment', hi: 'भुगतान दर्ज करें', hinglish: 'Payment record karein' },
  amountRecv:   { en: 'Amount received', hi: 'प्राप्त राशि', hinglish: 'Amount received' },
  amountPaid:   { en: 'Amount paid', hi: 'दी गई राशि', hinglish: 'Amount paid' },
  payMode:      { en: 'Payment mode', hi: 'भुगतान माध्यम', hinglish: 'Payment mode' },
  reference:    { en: 'Reference / UTR', hi: 'रेफरेंस / UTR', hinglish: 'Reference / UTR' },
  againstInv:   { en: 'Settle against', hi: 'किसके विरुद्ध', hinglish: 'Settle against' },
  oldestFirst:  { en: 'Oldest unpaid invoices (recommended)', hi: 'सबसे पुराने बिल पहले', hinglish: 'Sabse purane bill pehle' },
  currentDue:   { en: 'Currently outstanding', hi: 'अभी बकाया', hinglish: 'Currently outstanding' },
  willSettle:   { en: 'This will settle', hi: 'यह निपटाएगा', hinglish: 'Yeh settle karega' },
  onAccount:    { en: 'held on account', hi: 'खाते में जमा', hinglish: 'account mein jama' },
  saveReceipt:  { en: 'Save', hi: 'सेव', hinglish: 'Save', gu: 'સાચવો', mr: 'जतन करा', mwr: 'सेव करो' },
  amountGt0:    { en: 'Enter an amount greater than 0', hi: '0 से बड़ी राशि दें', hinglish: 'Amount 0 se bada dein' },
  // Tabs
  tabTxns:   { en: 'Transactions', hi: 'लेन-देन', hinglish: 'Transactions' },
  tabProfile:{ en: 'Profile', hi: 'प्रोफ़ाइल', hinglish: 'Profile' },
  tabLedger: { en: 'Ledger (Statement)', hi: 'लेजर (स्टेटमेंट)', hinglish: 'Ledger (Statement)' },
  tabItems:  { en: 'Item Wise Report', hi: 'आइटम वाइज रिपोर्ट', hinglish: 'Item Wise Report' },
  // Filters
  dateRange:{ en: 'Select Date Range', hi: 'तारीख सीमा चुनें', hinglish: 'Select Date Range' },
  txnType:  { en: 'Select Transaction Type', hi: 'लेन-देन प्रकार', hinglish: 'Select Transaction Type' },
  status:   { en: 'Select Status', hi: 'स्थिति चुनें', hinglish: 'Select Status' },
  thisMonth:{ en: 'This Month', hi: 'इस महीने', hinglish: 'This Month' },
  lastMonth:{ en: 'Last Month', hi: 'पिछले महीने', hinglish: 'Last Month' },
  thisFy:   { en: 'This Financial Year', hi: 'इस वित्त वर्ष', hinglish: 'This Financial Year' },
  allTime:  { en: 'All Time', hi: 'सभी समय', hinglish: 'All Time' },
  // Table
  date:     { en: 'Date', hi: 'दिनांक', hinglish: 'Date', gu: 'તારીખ', mr: 'तारीख' },
  type:     { en: 'Transaction Type', hi: 'लेन-देन प्रकार', hinglish: 'Transaction Type' },
  number:   { en: 'Transaction Number', hi: 'नंबर', hinglish: 'Transaction Number' },
  amount:   { en: 'Amount', hi: 'राशि', hinglish: 'Amount', gu: 'રકમ', mr: 'रक्कम' },
  statusCol:{ en: 'Status', hi: 'स्थिति', hinglish: 'Status', gu: 'સ્થિતિ', mr: 'स्थिती' },
  unpaid:   { en: 'unpaid', hi: 'बकाया', hinglish: 'unpaid' },
  noTxns:   { en: 'No transactions in this range.', hi: 'इस अवधि में कोई लेन-देन नहीं।', hinglish: 'Is range mein koi transaction nahi.' },
  // Profile fields
  name:     { en: 'Name', hi: 'नाम', hinglish: 'Name', gu: 'નામ', mr: 'नाव' },
  phone:    { en: 'Phone', hi: 'फोन', hinglish: 'Phone', gu: 'ફોન', mr: 'फोन' },
  altMobile:{ en: 'Alternate Mobile', hi: 'वैकल्पिक मोबाइल', hinglish: 'Alternate Mobile' },
  email:    { en: 'Email', hi: 'ईमेल', hinglish: 'Email', gu: 'ઇમેઇલ', mr: 'ईमेल' },
  address:  { en: 'Address', hi: 'पता', hinglish: 'Address', gu: 'સરનામું', mr: 'पत्ता' },
  gst:      { en: 'GST No', hi: 'GST नंबर', hinglish: 'GST No' },
  pan:      { en: 'PAN', hi: 'पैन', hinglish: 'PAN' },
  partyType:{ en: 'Party Type', hi: 'पार्टी प्रकार', hinglish: 'Party Type' },
  openingBal:{ en: 'Opening Balance', hi: 'शुरुआती बैलेंस', hinglish: 'Opening Balance', gu: 'શરૂઆતની બાકી', mr: 'सुरुवातीची शिल्लक' },
  createdOn:{ en: 'Created On', hi: 'बनाया गया', hinglish: 'Created On' },
  notField: { en: 'Not set', hi: 'नहीं दिया', hinglish: 'Not set' },
  // Summary tiles
  balance:  { en: 'Balance', hi: 'बैलेंस', hinglish: 'Balance', gu: 'બેલેન્સ', mr: 'शिल्लक' },
  receivable:{ en: 'You will get', hi: 'आपको मिलेंगे', hinglish: 'Aapko milenge' },
  payable:  { en: 'You will pay', hi: 'आपको देने हैं', hinglish: 'Aapko dene hain' },
  settled:  { en: 'Settled', hi: 'निपटा', hinglish: 'Settled' },
  advanceHeld: { en: 'Advance held', hi: 'जमा अग्रिम', hinglish: 'Advance held', gu: 'એડવાન્સ જમા', mr: 'आगाऊ रक्कम', mwr: 'पेशगी' },
  overpaid: { en: 'Overpaid', hi: 'अधिक भुगतान', hinglish: 'Overpaid', gu: 'વધુ ચૂકવ્યું', mr: 'जास्त दिले', mwr: 'ज्यादा दियो' },
  advances: { en: 'Advances held', hi: 'कुल अग्रिम', hinglish: 'Advances held', gu: 'કુલ એડવાન્સ', mr: 'एकूण आगाऊ', mwr: 'कुल पेशगी' },
  totalSales:{ en: 'Total Sales', hi: 'कुल बिक्री', hinglish: 'Total Sales' },
  totalPaid:{ en: 'Received', hi: 'प्राप्त', hinglish: 'Received' },
  totalPurchased:{ en: 'Total Purchases', hi: 'कुल खरीद', hinglish: 'Total Purchases' },
  recvdFromParty:{ en: 'Received from them', hi: 'उनसे प्राप्त', hinglish: 'Unse Received' },
  totalExpensed:{ en: 'Paid', hi: 'भुगतान', hinglish: 'Paid' },
  // Ledger tab
  ref:      { en: 'Reference', hi: 'रेफ', hinglish: 'Reference' },
  debit:    { en: 'Debit', hi: 'डेबिट', hinglish: 'Debit', gu: 'ઉધાર', mr: 'नावे' },
  tdsParty: { en: 'TDS (Party)', hi: 'टीडीएस (पार्टी)', hinglish: 'TDS (Party)' },
  credit:   { en: 'Credit', hi: 'क्रेडिट', hinglish: 'Credit', gu: 'જમા', mr: 'जमा' },
  empty:    { en: 'No ledger activity yet.', hi: 'कोई लेन-देन नहीं।', hinglish: 'No activity yet.' },
  statement:      { en: 'Statement', hi: 'स्टेटमेंट', hinglish: 'Statement' },
  voucher:        { en: 'Voucher', hi: 'वाउचर', hinglish: 'Voucher' },
  vchNo:          { en: 'Voucher No', hi: 'वाउचर नं', hinglish: 'Voucher No' },
  srNo:           { en: 'Sr No', hi: 'क्र.सं.', hinglish: 'Sr No' },
  origInvNo:      { en: 'Original invoice no', hi: 'मूल इनवॉइस नं.', hinglish: 'Original invoice no' },
  mode:           { en: 'Mode', hi: 'माध्यम', hinglish: 'Mode' },
  paymentMode:    { en: 'Payment Mode', hi: 'भुगतान माध्यम', hinglish: 'Payment Mode' },
  dueDate:        { en: 'Due Date', hi: 'देय तिथि', hinglish: 'Due Date' },
  dueOverdue:     { en: 'Due Date (Overdue by)', hi: 'देय तिथि (बकाया)', hinglish: 'Due Date (Overdue by)' },
  overdue:        { en: 'overdue', hi: 'विलंबित', hinglish: 'overdue' },
  closingBalance: { en: 'Closing Balance', hi: 'अंतिम बैलेंस', hinglish: 'Closing Balance', gu: 'આખરી બાકી', mr: 'अखेरची शिल्लक' },
  totalReceivable:{ en: 'Total Receivable Amount', hi: 'कुल प्राप्य राशि', hinglish: 'Total Receivable Amount' },
  totalPayable:   { en: 'Total Payable Amount', hi: 'कुल देय राशि', hinglish: 'Total Payable Amount' },
  overdueAmount:  { en: 'Overdue Amount', hi: 'विलंबित राशि', hinglish: 'Overdue Amount' },
  totalInvoiced:  { en: 'Total Sales Amount', hi: 'कुल बिक्री राशि', hinglish: 'Total Sales Amount' },
  totalReceived:  { en: 'Total Received Amount', hi: 'कुल प्राप्त राशि', hinglish: 'Total Received Amount' },
  totalPurchaseAmt:{ en: 'Total Purchase Amount', hi: 'कुल खरीद राशि', hinglish: 'Total Purchase Amount' },
  totalPaidAmt:   { en: 'Total Paid Amount', hi: 'कुल भुगतान राशि', hinglish: 'Total Paid Amount' },
  last365:        { en: 'Last 365 days', hi: 'पिछले 365 दिन', hinglish: 'Last 365 days' },
  print:          { en: 'Print', hi: 'प्रिंट', hinglish: 'Print' },
  // Item wise
  item:     { en: 'Item', hi: 'आइटम', hinglish: 'Item' },
  qty:      { en: 'Qty', hi: 'मात्रा', hinglish: 'Qty' },
  times:    { en: 'Times', hi: 'बार', hinglish: 'Times' },
  lastOn:   { en: 'Last On', hi: 'अंतिम', hinglish: 'Last On' },
  noItems:  { en: 'No items billed to this party yet.', hi: 'अभी कोई आइटम नहीं।', hinglish: 'Abhi koi item nahi.' },
  itemName:       { en: 'Item Name', hi: 'आइटम नाम', hinglish: 'Item Name' },
  itemCode:       { en: 'Item Code', hi: 'आइटम कोड', hinglish: 'Item Code' },
  salesQty:       { en: 'Sales Quantity', hi: 'बिक्री मात्रा', hinglish: 'Sales Quantity' },
  salesAmount:    { en: 'Sales Amount', hi: 'बिक्री राशि', hinglish: 'Sales Amount' },
  purchaseQty:    { en: 'Purchase Quantity', hi: 'खरीद मात्रा', hinglish: 'Purchase Quantity' },
  purchaseAmount: { en: 'Purchase Amount', hi: 'खरीद राशि', hinglish: 'Purchase Amount' },
  total:          { en: 'Total', hi: 'कुल', hinglish: 'Total', gu: 'કુલ', mr: 'एकूण' },
  // Misc
  loading:  { en: 'Loading…', hi: '…', hinglish: 'Loading…', gu: 'લોડ થઈ રહ્યું છે…', mr: 'लोड होत आहे…' },
  failed:   { en: 'Failed', hi: 'नहीं हुआ', hinglish: 'Fail hua', gu: 'અસફળ', mr: 'अयशस्वी' },
  save:     { en: 'Save', hi: 'सेव', hinglish: 'Save', gu: 'સાચવો', mr: 'जतन करा', mwr: 'सेव करो' },
  cancel:   { en: 'Cancel', hi: 'रद्द', hinglish: 'Cancel', gu: 'રદ કરો', mr: 'रद्द करा', mwr: 'रद्द करो' },
  adding:   { en: 'Saving…', hi: '…', hinglish: 'Saving…' },
  nameReq:  { en: 'Name is required', hi: 'नाम जरूरी है', hinglish: 'Naam required' },
  addCustomer: { en: 'New Customer', hi: 'नया ग्राहक', hinglish: 'Naya Customer' },
  addSupplier: { en: 'New Supplier', hi: 'नया आपूर्तिकर्ता', hinglish: 'Naya Supplier' },
  back:     { en: 'Back', hi: 'वापस', hinglish: 'Back', gu: 'પાછા', mr: 'मागे' },
  // ── Create Party form ──
  createParty:  { en: 'Create Party', hi: 'पार्टी बनाएं', hinglish: 'Create Party' },
  editParty:    { en: 'Edit Party', hi: 'पार्टी संपादित करें', hinglish: 'Party Edit karein' },
  editDetails:  { en: 'Edit details', hi: 'विवरण बदलें', hinglish: 'Edit details' },
  partySaved:   { en: 'Party updated', hi: 'पार्टी अपडेट हुई', hinglish: 'Party update hui' },
  getDetails:   { en: 'Get Details', hi: 'विवरण लाएं', hinglish: 'Get Details' },
  fetching:     { en: 'Fetching…', hi: 'ला रहे हैं…', hinglish: 'Fetching…' },
  generalDetails:{ en: 'General Details', hi: 'सामान्य विवरण', hinglish: 'General Details' },
  partyName:    { en: 'Party Name', hi: 'पार्टी का नाम', hinglish: 'Party Name' },
  mobile:       { en: 'Mobile Number', hi: 'मोबाइल नंबर', hinglish: 'Mobile Number' },
  openingBalance:{ en: 'Opening Balance', hi: 'शुरुआती बैलेंस', hinglish: 'Opening Balance', gu: 'શરૂઆતની બાકી', mr: 'सुरुवातीची शिल्लक' },
  toCollect:    { en: 'To Collect', hi: 'लेने हैं', hinglish: 'To Collect' },
  toPay:        { en: 'To Pay', hi: 'देने हैं', hinglish: 'To Pay' },
  allParties:   { en: 'All Parties', hi: 'सभी पार्टियां', hinglish: 'All Parties', gu: 'બધી પાર્ટીઓ', mr: 'सर्व पार्टी', mwr: 'सगळी पार्टी' },
  colName:      { en: 'Party Name', hi: 'पार्टी का नाम', hinglish: 'Party Name', gu: 'પાર્ટીનું નામ', mr: 'पार्टीचे नाव', mwr: 'पार्टी रो नाम' },
  colCategory:  { en: 'Category', hi: 'श्रेणी', hinglish: 'Category', gu: 'શ્રેણી', mr: 'श्रेणी', mwr: 'श्रेणी' },
  colMobile:    { en: 'Mobile Number', hi: 'मोबाइल नंबर', hinglish: 'Mobile Number', gu: 'મોબાઇલ નંબર', mr: 'मोबाइल नंबर', mwr: 'मोबाइल नंबर' },
  colType:      { en: 'Party type', hi: 'पार्टी प्रकार', hinglish: 'Party type', gu: 'પાર્ટી પ્રકાર', mr: 'पार्टी प्रकार', mwr: 'पार्टी किसम' },
  colBalance:   { en: 'Balance', hi: 'बैलेंस', hinglish: 'Balance', gu: 'બેલેન્સ', mr: 'शिल्लक', mwr: 'बैलेंस' },
  allCategories:{ en: 'All categories', hi: 'सभी श्रेणियां', hinglish: 'All categories', gu: 'બધી શ્રેણીઓ', mr: 'सर्व श्रेणी', mwr: 'सगळी श्रेणी' },
  remindWa:     { en: 'Remind on WhatsApp', hi: 'व्हाट्सएप पर याद दिलाएं', hinglish: 'WhatsApp par yaad dilayein' },
  gstin:        { en: 'GSTIN', hi: 'GSTIN', hinglish: 'GSTIN' },
  panNumber:    { en: 'PAN Number', hi: 'पैन नंबर', hinglish: 'PAN Number' },
  category:     { en: 'Party Category', hi: 'पार्टी श्रेणी', hinglish: 'Party Category' },
  accountGroup: { en: 'Account Group', hi: 'खाता समूह', hinglish: 'Account Group' },
  groupHint:    {
    en: 'Decides where this party sits on the Balance Sheet. Leave as Sundry Debtors/Creditors for ordinary customers and suppliers.',
    hi: 'यह तय करता है कि पार्टी बैलेंस शीट में कहाँ दिखेगी।',
    hinglish: 'Yeh decide karta hai ki party Balance Sheet mein kahan dikhegi.',
  },
  categoryHint: { en: 'e.g. Wholesale, Retail, Corporate', hi: 'जैसे थोक, खुदरा', hinglish: 'e.g. Wholesale, Retail' },
  addressSec:   { en: 'Address', hi: 'पता', hinglish: 'Address', gu: 'સરનામું', mr: 'पत्ता' },
  billingAddress:{ en: 'Billing Address', hi: 'बिलिंग पता', hinglish: 'Billing Address' },
  shippingAddress:{ en: 'Shipping Address', hi: 'शिपिंग पता', hinglish: 'Shipping Address' },
  sameAsBilling:{ en: 'Same as billing address', hi: 'बिलिंग पते जैसा', hinglish: 'Same as billing address' },
  shippingAddresses:{ en: 'Shipping Addresses', hi: 'शिपिंग पते', hinglish: 'Shipping Addresses' },
  addAddress:   { en: '+ Add another address', hi: '+ और पता जोड़ें', hinglish: '+ Aur address jodein' },
  addrLabel:    { en: 'Label', hi: 'नाम', hinglish: 'Label' },
  addrLabelHint:{ en: 'e.g. Warehouse, Site 2, Andheri branch', hi: 'जैसे गोदाम, साइट 2', hinglish: 'e.g. Warehouse, Site 2' },
  setDefault:   { en: 'Default', hi: 'डिफ़ॉल्ट', hinglish: 'Default' },
  defaultAddrHint:{
    en: 'The default is the one filled in on a new invoice; the others can be picked on the bill.',
    hi: 'डिफ़ॉल्ट पता नए इनवॉइस में आता है; बाकी बिल पर चुने जा सकते हैं।',
    hinglish: 'Default address naye invoice mein aata hai; baaki bill par choose kar sakte hain.',
  },
  creditPeriod: { en: 'Credit Period', hi: 'क्रेडिट अवधि', hinglish: 'Credit Period' },
  days:         { en: 'Days', hi: 'दिन', hinglish: 'Days' },
  creditLimit:  { en: 'Credit Limit', hi: 'क्रेडिट सीमा', hinglish: 'Credit Limit' },
  contactSec:   { en: 'Contact Person Details', hi: 'संपर्क व्यक्ति', hinglish: 'Contact Person Details' },
  contactName:  { en: 'Contact Person Name', hi: 'संपर्क व्यक्ति का नाम', hinglish: 'Contact Person Name' },
  dob:          { en: 'Date of Birth', hi: 'जन्म तिथि', hinglish: 'Date of Birth' },
  bankSec:      { en: 'Party Bank Account', hi: 'पार्टी बैंक खाता', hinglish: 'Party Bank Account' },
  bankHint:     { en: 'Add party bank information to manage transactions', hi: 'लेन-देन के लिए बैंक जानकारी जोड़ें', hinglish: 'Bank info add karein' },
  addBank:      { en: '+ Add Bank Account', hi: '+ बैंक खाता जोड़ें', hinglish: '+ Add Bank Account' },
  holderName:   { en: 'Account Holder Name', hi: 'खाताधारक का नाम', hinglish: 'Account Holder Name' },
  accountNumber:{ en: 'Account Number', hi: 'खाता संख्या', hinglish: 'Account Number' },
  ifsc:         { en: 'IFSC Code', hi: 'IFSC कोड', hinglish: 'IFSC Code' },
  bankName:     { en: 'Bank Name', hi: 'बैंक का नाम', hinglish: 'Bank Name' },
  branch:       { en: 'Branch', hi: 'शाखा', hinglish: 'Branch' },
  customSec:    { en: 'Custom Field', hi: 'कस्टम फ़ील्ड', hinglish: 'Custom Field' },
  customHint:   { en: 'Store more information about your parties by adding custom fields', hi: 'अतिरिक्त जानकारी के लिए कस्टम फ़ील्ड जोड़ें', hinglish: 'Extra info ke liye custom fields add karein' },
  addCustom:    { en: '+ Add Custom Field', hi: '+ कस्टम फ़ील्ड जोड़ें', hinglish: '+ Add Custom Field' },
  fieldName:    { en: 'Field Name', hi: 'फ़ील्ड नाम', hinglish: 'Field Name' },
  fieldValue:   { en: 'Field Value', hi: 'फ़ील्ड मान', hinglish: 'Field Value' },
  saveAndNew:   { en: 'Save & New', hi: 'सेव और नया', hinglish: 'Save & New' },
  remove:       { en: 'Remove', hi: 'हटाएं', hinglish: 'Remove', gu: 'હટાવો', mr: 'हटवा' },
  stateFromGst: { en: 'State', hi: 'राज्य', hinglish: 'State', gu: 'રાજ્ય', mr: 'राज्य' },
  savedNew:     { en: 'Saved — add the next one', hi: 'सेव हुआ — अगला जोड़ें', hinglish: 'Save hua — agla add karein' },
  customRange:  { en: 'Custom date…', hi: 'कस्टम तारीख…', hinglish: 'Custom date…' },
  rangeFrom:    { en: 'From', hi: 'से', hinglish: 'From' },
  rangeTo:      { en: 'To', hi: 'तक', hinglish: 'To' },
};

// A LOCAL calendar date as 'YYYY-MM-DD'. (toISOString() is UTC: in IST it
// turns the 1st of a month into the last day of the previous one, so "This
// month" started a day early and "Last month" lost its last day.)
const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fyStartDate = () => { const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-04-01`; };

// Choosing "Custom date…" starts from this month so far rather than two blank
// boxes; a range already typed is kept.
function pickRange(value, setRange, custom, setCustom) {
  if (value === 'custom' && !custom.from && !custom.to) {
    const d = new Date();
    setCustom({ from: isoDate(new Date(d.getFullYear(), d.getMonth(), 1)), to: isoDate(d) });
  }
  setRange(value);
}

// From / To pickers shown when a tab's period dropdown is on "Custom date…".
// Either end may be left empty (open-ended). `value` is { from, to }, both
// 'YYYY-MM-DD' or ''.
function CustomRange({ value, onChange, t }) {
  const box = { padding: '6px 8px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 12.5 };
  return (
    <span className="flex items-center" style={{ gap: 6 }} data-testid="custom-range">
      <input type="date" style={box} aria-label={t('rangeFrom')} title={t('rangeFrom')} data-testid="range-from"
        value={value.from} max={value.to || undefined}
        onChange={(e) => onChange({ ...value, from: e.target.value })} />
      <span style={{ color: 'var(--text3)' }}>→</span>
      <input type="date" style={box} aria-label={t('rangeTo')} title={t('rangeTo')} data-testid="range-to"
        value={value.to} min={value.from || undefined}
        onChange={(e) => onChange({ ...value, to: e.target.value })} />
    </span>
  );
}

const partyName = (p) => p.name || p.company || p.title || '—';
const partyPhone = (p) => p.phone || p.mobile || p.contact || p.email || '';
const fmtDate = (d) => {
  if (!d) return '—';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d);
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

// Status pill colours, keyed by the label the API returns.
const STATUS_STYLE = {
  'Paid':         { bg: 'rgba(16,185,129,.14)', fg: 'var(--green, #059669)' },
  'Partial Paid': { bg: 'rgba(245,158,11,.16)', fg: 'var(--amber, #B45309)' },
  'Unpaid':       { bg: 'rgba(239,68,68,.14)',  fg: 'var(--red, #DC2626)' },
  'Cancelled':    { bg: 'var(--surface2)',      fg: 'var(--text3)' },
  // Offers. Blue, not red or green: nothing is owed and nothing is settled,
  // the document is simply an offer until it becomes a bill.
  'Open':             { bg: 'rgba(37,99,235,.12)', fg: 'var(--blue, #2563EB)' },
  'Invoiced':         { bg: 'rgba(16,185,129,.14)', fg: 'var(--green, #059669)' },
};

/**
 * Which way the money moves, and how to show it.
 *
 * A balance alone does not say who owes whom: ₹19,000 against a customer
 * means they owe us, the same ₹19,000 against a supplier means we owe them,
 * and a NEGATIVE balance means the opposite again — a customer sitting on
 * an advance is money we are holding, not money we are owed.
 *
 * So the sign and the party type together decide the direction, and the
 * direction decides the arrow and the colour: ↓ green for money coming to
 * us, ↑ red for money going out. The figure itself is always shown as a
 * plain positive amount, because "−₹19,000" tells a shopkeeper nothing that
 * "₹19,000 ↑ Advance" does not tell them faster.
 *
 * One function, used by the table and by the rail, so the two can never
 * show the same party differently.
 */
export function balanceView(type, balance) {
  const bal = Number(balance) || 0;
  if (!bal) return { amount: 0, arrow: '', color: 'var(--text3)', note: '', incoming: null };
  const incoming = type === 'client' ? bal > 0 : bal < 0;
  return {
    amount: Math.abs(bal),
    arrow: incoming ? '↓' : '↑',
    color: incoming ? 'var(--green, #059669)' : 'var(--red, #DC2626)',
    // Why the balance runs the other way, said in a word.
    note: bal < 0 ? (type === 'client' ? 'Advance' : 'Overpaid') : '',
    incoming,
  };
}

/** One of the figures at the top of the parties book. */
function SummaryCard({ icon, label, value, tone, testId }) {
  return (
    <div className="card" data-testid={testId} style={{ padding: '14px 16px' }}>
      <div className="crm-stat-label crm-icon-label">
        <Icon glyph={icon} />{label}
      </div>
      <div className="crm-stat-value" data-testid={testId ? `${testId}-value` : undefined}
        style={{ marginTop: 4, color: tone }}>
        {value}
      </div>
    </div>
  );
}

export default function PartiesPage() {
  const t = useT(S);
  const location = useLocation();
  const restoredList = location.state?.accountingFilters?.partyList || {};
  const [clients, setClients] = useState(null);
  const [vendors, setVendors] = useState(null);
  const [vendorLedger, setVendorLedger] = useState([]);
  const [clientLedger, setClientLedger] = useState([]);
  const [tab, setTab] = useState(restoredList.tab ?? 'all');
  const [q, setQ] = useState(restoredList.q ?? '');
  const [params, setParams] = useSearchParams();
  const [partyForm, setPartyForm] = useState(null);
  const [showImport, setShowImport] = useState(false);
  const [showInactive, setShowInactive] = useState(restoredList.showInactive ?? false);
  const [cat, setCat] = useState(restoredList.cat ?? 'all');
  const [balanceRevision, setBalanceRevision] = useState(0);

  const refreshBalances = useCallback(() => {
    accountingApi.ledger({ view: 'statement' }).then(setClientLedger).catch(() => setClientLedger([]));
    accountingApi.vendorLedger({ view: 'statement' }).then(setVendorLedger).catch(() => setVendorLedger([]));
    setBalanceRevision((n) => n + 1);
  }, []);

  useEffect(() => {
    const a = onValue(ref(db, 'mpw/clients'), (s) => setClients(s.val() || {}));
    const b = onValue(ref(db, 'mpw/vendors'), (s) => setVendors(s.val() || {}));
    refreshBalances();

    // The summary endpoints are derived from several collections, so they
    // cannot be kept current by watching clients/vendors alone. Refresh them
    // whenever a book entry changes anywhere in this tenant.
    const balanceCollections = new Set([
      'invoices', 'payments', 'purchaseOrders', 'creditNotes', 'debitNotes',
      'expenses', 'journalEntries', 'clients', 'vendors',
    ]);
    let timer = null;
    const onChange = (event) => {
      const collection = String(event?.path || '').replace(/^mpw\//, '').split('/')[0];
      if (!balanceCollections.has(collection)) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(refreshBalances, 80);
    };
    socket.on('data:change', onChange);
    return () => {
      a(); b();
      if (timer) clearTimeout(timer);
      socket.off('data:change', onChange);
    };
  }, [refreshBalances]);

  const clientOut = useMemo(() => {
    const m = {};
    clientLedger.forEach((r) => { if (r.clientId) m[r.clientId] = r.statementClosing ?? r.outstanding; });
    return m;
  }, [clientLedger]);

  /**
   * What each supplier is still owed.
   *
   * This used to be worked out here, from the purchase orders: add up every
   * RECEIVED one and stop. It never subtracted the payments, so a supplier
   * billed ₹35,276 and paid ₹25,276 sat in this list at ₹35,276 while their
   * own detail pane — two inches to the right — said ₹10,000. Across the
   * book it overstated payables by about ₹1.15 crore.
   *
   * The server now returns the same figure the detail pane computes, so the
   * two cannot drift apart again. Keyed by id AND name because an expense
   * records only the supplier's name.
   */
  const vendorOut = useMemo(() => {
    const m = {};
    vendorLedger.forEach((r) => {
      const payable = r.statementClosing == null ? r.outstanding : -r.statementClosing;
      if (r.vendorId) m[r.vendorId] = payable;
      if (r.vendorName) m[r.vendorName] = payable;
    });
    return m;
  }, [vendorLedger]);

  const customerRows = useMemo(() => Object.entries(clients || {})
    .map(([id, c]) => ({ id, type: 'client', name: partyName(c), phone: partyPhone(c), gstNo: c.gstNo || c.gstin || '', category: c.category || c.accountGroup || '', balance: clientOut[id] || 0, archived: !!c.archived }))
    .filter((r) => r.name !== '—')
    .sort((a, b) => a.name.localeCompare(b.name)), [clients, clientOut]);

  const supplierRows = useMemo(() => Object.entries(vendors || {})
    .map(([id, v]) => ({ id, type: 'vendor', name: partyName(v), phone: partyPhone(v), gstNo: v.gstNo || v.gstin || '', category: v.category || v.accountGroup || '', balance: vendorOut[id] ?? vendorOut[v.name] ?? 0, archived: !!v.archived }))
    .filter((r) => r.name !== '—')
    .sort((a, b) => a.name.localeCompare(b.name)), [vendors, vendorOut]);

  const allRows = tab === 'customers' ? customerRows : tab === 'suppliers' ? supplierRows : [...customerRows, ...supplierRows];

  // Keep the party in the history entry even if the other list loads first.
  // Only an explicit selection or Back to the list changes this parameter.
  const partyParam = params.get('party');
  const sel = partyParam && (customerRows.find((r) => r.id === partyParam)
    || supplierRows.find((r) => r.id === partyParam));
  const restoringParty = partyParam && !sel && (clients === null || vendors === null);
  const selectParty = (id) => {
    const next = new URLSearchParams(params);
    if (id) next.set('party', id); else next.delete('party');
    if (id !== partyParam) {
      ['tab', 'ledgerRange', 'ledgerFrom', 'ledgerTo'].forEach((key) => next.delete(key));
    }
    setParams(next, { replace: true });
  };
  // Inactive parties are retired, not gone: their history is still in the
  // books, so they stay one toggle away rather than disappearing.
  const inactiveCount = allRows.filter((r) => r.archived).length;
  const rows = showInactive ? allRows : allRows.filter((r) => !r.archived);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (cat !== 'all' && (r.category || '') !== cat) return false;
      if (!s) return true;
      return r.name.toLowerCase().includes(s)
        || r.phone.toLowerCase().includes(s)
        || r.gstNo.toLowerCase().includes(s);
    });
  }, [rows, q, cat]);

  // Only the categories parties actually have — an empty dropdown entry is a
  // filter that returns nothing and tells you nothing.
  const categories = useMemo(() => (
    [...new Set(rows.map((r) => r.category).filter(Boolean))].sort((a, b) => a.localeCompare(b))
  ), [rows]);

  /**
   * The three figures at the top.
   *
   * To Collect is what customers owe US; To Pay is what we owe SUPPLIERS.
   * Only positive balances count towards either: a customer sitting on an
   * advance is money we hold, not money to collect, and netting it off here
   * would quietly understate the debt that is actually chaseable.
   *
   * They follow the same rows the table lists, so a filtered view and its
   * cards can never disagree.
   */
  const summary = useMemo(() => {
    let collect = 0;
    let pay = 0;
    // Customers' money sitting with us against no bill. It is not "to pay"
    // — we owe them goods, not cash — so it gets its own figure rather than
    // being folded into either of the other two.
    let advances = 0;
    filtered.forEach((r) => {
      const b = Number(r.balance) || 0;
      if (b < 0) { if (r.type === 'client') advances -= b; return; }
      if (!b) return;
      if (r.type === 'client') collect += b; else pay += b;
    });
    return {
      count: filtered.length,
      collect: round2(collect),
      pay: round2(pay),
      advances: round2(advances),
    };
  }, [filtered]);

  /**
   * Open WhatsApp with a reminder for what this party owes.
   *
   * Nothing is sent: it opens the chat with the text ready, so whoever is
   * chasing reads it and presses send. An automated dun to a customer is
   * not a thing this screen should be able to do by accident.
   */
  const remindOnWhatsApp = (r) => {
    const digits = String(r.phone || '').replace(/\D/g, '');
    if (!digits) return;
    const withCode = digits.length === 10 ? `91${digits}` : digits;
    const msg = r.type === 'client'
      ? `Namaste ${r.name}, ${inr(r.balance)} ka payment pending hai. Kripya dekh lijiye. Dhanyawad.`
      : `Namaste ${r.name}, aapka ${inr(r.balance)} pending hai. Hum jaldi settle kar denge.`;
    window.open(`https://wa.me/${withCode}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
  };

  // Creating a party drops you straight into its detail pane — the whole point
  // of the request: "after creating any party it should show its details".
  const onPartyCreated = (created, type) => {
    setPartyForm(null);
    // The create response can arrive before the realtime list update.
    const updateList = type === 'client' ? setClients : setVendors;
    updateList((list) => ({ ...list, [created.id]: created }));
    selectParty(created.id);
    setTab(type === 'client' ? 'customers' : 'suppliers');
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4" style={{ flexWrap: 'wrap', gap: 8 }}>
        <h2 className="crm-page-title">{t('title')}</h2>
        <div className="flex" style={{ gap: 6 }}>
          <button className="btn btn-primary btn-sm" onClick={() => setPartyForm({ type: 'client' })}>{t('newCustomer')}</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setPartyForm({ type: 'vendor' })}>{t('newSupplier')}</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setShowImport((v) => !v)}>{t('importExcel')}</button>
        </div>
      </div>

      {showImport && (
        <div className="card" style={{ padding: 14, marginBottom: 12 }}>
          <div className="flex items-center justify-between" style={{ marginBottom: 8 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, margin: 0 }}>{t('importExcel')}</h3>
            <button aria-label="Close" className="btn btn-xs btn-ghost" onClick={() => setShowImport(false)}><Icon name="X" size={14} /></button>
          </div>
          <PartyBulkUpload onImported={() => setShowImport(false)} />
        </div>
      )}

      {/* ── What the whole book comes to ──────────────────────────────
          Three figures, following whatever is filtered below, so the cards
          and the rows can never tell different stories. */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginBottom: 14 }}>
        <SummaryCard icon="👥" label={t('allParties')} value={String(summary.count)} tone="var(--blue, #2563EB)" testId="party-kpi-count" />
        <SummaryCard icon="💰" label={t('toCollect')} value={inr(summary.collect)} tone="var(--green, #059669)" testId="party-kpi-collect" />
        <SummaryCard icon="💸" label={t('toPay')} value={inr(summary.pay)} tone="var(--red, #DC2626)" testId="party-kpi-pay" />
        {/* Only when there is any. A card reading ₹0 every day teaches
            people to stop reading the row. */}
        {summary.advances > 0 && (
          <SummaryCard icon="🤝" label={t('advances')} value={inr(summary.advances)}
            tone="var(--blue, #2563EB)" testId="party-kpi-advances" />
        )}
      </div>

      {/* ── The book itself ───────────────────────────────────────────────
          A full-width table while nothing is open, because the party list IS
          the page: name, what they are, how to reach them and what they owe,
          all readable at a glance. Opening one swaps to the list-and-detail
          split below, where the narrow rail earns its place by keeping the
          other parties one click away. */}
      {restoringParty && <div role="status">{t('loading')}</div>}
      {!sel && !restoringParty && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="flex items-center" style={{ gap: 8, padding: 12, borderBottom: '1px solid var(--border)', flexWrap: 'wrap' }}>
            <input className="input" style={{ maxWidth: 260 }} data-testid="party-search"
              placeholder={'🔍  ' + t('searchParty')} value={q} onChange={(e) => setQ(e.target.value)} />
            <select className="input" style={{ maxWidth: 200 }} value={cat} data-testid="party-category"
              onChange={(e) => setCat(e.target.value)} disabled={!categories.length}>
              <option value="all">{t('allCategories')}</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            {['all', 'customers', 'suppliers'].map((k) => (
              <button key={k} className="btn btn-xs" onClick={() => setTab(k)} data-testid={`party-tab-${k}`}
                style={{ background: tab === k ? 'var(--blue, #C05621)' : 'var(--surface2)', color: tab === k ? '#fff' : 'var(--text2)', border: 'none', borderRadius: 14 }}>
                {t(k)}
              </button>
            ))}
            {inactiveCount > 0 && (
              <button className="btn btn-xs" data-testid="toggle-inactive"
                onClick={() => setShowInactive((v) => !v)}
                title="Parties retired because they still have history"
                style={{ background: showInactive ? 'var(--blue, #C05621)' : 'var(--surface2)', color: showInactive ? '#fff' : 'var(--text2)', border: 'none', borderRadius: 14 }}>
                Inactive ({inactiveCount})
              </button>
            )}
          </div>

          <div style={{ overflowX: 'auto' }}>
            {!filtered.length ? (
              <div style={{ textAlign: 'center', padding: 40, color: 'var(--text3)', fontSize: 13 }}>{t('none')}</div>
            ) : (
              <table className="crm-table" style={{ minWidth: 720 }}>
                <thead><tr>
                  <th>{t('colName')}</th><th>{t('colCategory')}</th><th>{t('colMobile')}</th>
                  <th>{t('colType')}</th><th style={{ textAlign: 'right' }}>{t('colBalance')}</th><th />
                </tr></thead>
                <tbody>
                  {filtered.map((r) => {
                    const bv = balanceView(r.type, r.balance);
                    return (
                      <tr key={r.type + r.id} data-testid="party-row"
                        onClick={() => selectParty(r.id)} style={{ cursor: 'pointer' }}>
                        <td>
                          <span style={{ fontWeight: 600, color: r.archived ? 'var(--text3)' : 'var(--text)' }}>{r.name}</span>
                          {r.archived && <span style={{ fontSize: 11, color: 'var(--text3)' }}> · Inactive</span>}
                        </td>
                        <td style={{ color: 'var(--text2)' }}>{r.category || '—'}</td>
                        <td style={{ fontFamily: 'monospace', fontSize: 12.5 }}>{r.phone || '—'}</td>
                        <td style={{ color: 'var(--text2)' }}>{r.type === 'client' ? t('customer') : t('supplier')}</td>
                        {/* Down means money coming in, up means money going
                            out — the arrow carries the direction so the
                            colour is not doing that job alone. */}
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 700, color: bv.color }}
                          data-testid="party-balance">
                          {bv.arrow && `${bv.arrow} `}{inr(bv.amount)}
                          {bv.note && (
                            <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--text3)' }}>{bv.note}</div>
                          )}
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          {/* Only where there is both a debt and a number to
                              send it to. A reminder button that opens an
                              empty chat is worse than no button. */}
                          {r.balance > 0 && r.phone && (
                            <button type="button" className="btn btn-xs btn-ghost" data-testid="party-wa"
                              title={t('remindWa')}
                              onClick={(e) => { e.stopPropagation(); remindOnWhatsApp(r); }}>💬</button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {sel && (
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 300px) minmax(0, 1fr)', gap: 14, alignItems: 'start' }} className="parties-split">
        {/* ── Left rail: party list ─────────────────────────────────────── */}
        <div className="card" style={{ padding: 0, overflow: 'hidden', display: sel ? undefined : undefined }}>
          <div style={{ padding: 10, borderBottom: '1px solid var(--border)' }}>
            <input className="input" style={{ width: '100%' }} placeholder={'🔍  ' + t('searchParty')} value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="flex" style={{ gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
              {['all', 'customers', 'suppliers'].map((k) => (
                <button key={k} className="btn btn-xs" onClick={() => setTab(k)}
                  style={{ background: tab === k ? 'var(--blue, #C05621)' : 'var(--surface2)', color: tab === k ? '#fff' : 'var(--text2)', border: 'none', borderRadius: 14 }}>
                  {t(k)}
                </button>
              ))}
              {/* Only offered when there is something to show. A permanent
                  toggle for an empty set is noise. */}
              {inactiveCount > 0 && (
                <button className="btn btn-xs" data-testid="toggle-inactive"
                  onClick={() => setShowInactive((v) => !v)}
                  title="Parties retired because they still have history"
                  style={{ background: showInactive ? 'var(--blue, #C05621)' : 'var(--surface2)', color: showInactive ? '#fff' : 'var(--text2)', border: 'none', borderRadius: 14 }}>
                  Inactive ({inactiveCount})
                </button>
              )}
            </div>
          </div>
          <div style={{ maxHeight: '64vh', overflowY: 'auto' }}>
            {!filtered.length && <div style={{ textAlign: 'center', padding: 30, color: 'var(--text3)', fontSize: 13 }}>{t('none')}</div>}
            {filtered.map((r) => {
              const active = sel && sel.id === r.id && sel.type === r.type;
              const bv = balanceView(r.type, r.balance);
              return (
                <button key={r.type + r.id} type="button" onClick={() => selectParty(r.id)}
                  style={{
                    display: 'flex', width: '100%', textAlign: 'left', alignItems: 'center', justifyContent: 'space-between',
                    gap: 8, padding: '10px 12px', border: 'none', borderBottom: '1px solid var(--border)', cursor: 'pointer',
                    background: active ? 'var(--surface2)' : 'none',
                    borderLeft: active ? '3px solid var(--blue, #C05621)' : '3px solid transparent',
                  }}>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontWeight: 600, fontSize: 13, color: r.archived ? 'var(--text3)' : 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
                    <span style={{ fontSize: 11.5, color: 'var(--text3)' }}>
                      {r.type === 'client' ? t('customer') : t('supplier')}
                      {r.archived && ' · Inactive'}
                    </span>
                  </span>
                  {/* The rail used to print "₹0 ↑" for a customer holding a
                      ₹19,000 advance: a zero, and an arrow pointing the wrong
                      way, beside a detail pane showing the 19,000. */}
                  <span style={{ whiteSpace: 'nowrap', textAlign: 'right', fontSize: 13, fontWeight: 700, color: bv.color }}
                    data-testid="rail-balance">
                    {inr(bv.amount)} {bv.arrow}
                    {bv.note && (
                      <span style={{ display: 'block', fontSize: 10.5, fontWeight: 500, color: 'var(--text3)' }}>{bv.note}</span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ── Right: party detail ───────────────────────────────────────── */}
        {/* The split only renders with a party open, so there is no
            "pick one" state to show here any more — the table is that. */}
        <PartyDetail key={sel.type + sel.id} party={sel} t={t} onBack={() => selectParty(null)}
          balanceRevision={balanceRevision} onAmountsChanged={refreshBalances}
          partyListFilters={{ tab, q, showInactive, cat }} />
      </div>
      )}

      {partyForm && <PartyFormModal type={partyForm.type} t={t} onClose={() => setPartyForm(null)} onCreated={onPartyCreated} />}
    </div>
  );
}

/* ─────────────────────────── Party detail pane ─────────────────────────── */

function PartyDetail({ party, t, onBack, balanceRevision, onAmountsChanged, partyListFilters }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [params, setParams] = useSearchParams();
  const requestedTab = params.get('tab');
  const tab = ['profile', 'ledger', 'items'].includes(requestedTab) ? requestedTab : 'txns';
  const setTab = (value) => {
    const next = new URLSearchParams(params);
    if (value === 'txns') next.delete('tab'); else next.set('tab', value);
    setParams(next, { replace: true });
  };
  const [invoiceFor, setInvoiceFor] = useState(null);
  const [creditModalMode, setCreditModalMode] = useState(null);
  const [editingParty, setEditingParty] = useState(null);
  const [paying, setPaying] = useState(false);
  const [purchasing, setPurchasing] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [removing, setRemoving] = useState(false);
  // Advance held by this party, surfaced so an unapplied receipt is visible
  // rather than just quietly lowering the balance.
  // A refund carries the same onAccount figure as the receipt it reverses, so
  // adding every row counted the money twice: AVINASH, refunded in full, read
  // ₹75,520 on account against a settled ledger. Money going back out unwinds
  // the advance rather than adding to it.
  const advance = useMemo(
    () => round2((data?.transactions || []).reduce((s, r) => {
      const amt = Number(r.onAccount) || 0;
      return s + (r.docType === 'payment_out' ? -amt : amt);
    }, 0)),
    [data]
  );

  // NOTE: `t` is a fresh reference on every render (useT), so it must never be a
  // dependency here — that turns this into an infinite fetch loop.
  const load = () => {
    setErr('');
    accountingApi.party(party.id, party.type)
      .then(setData)
      .catch((e) => { setData(null); setErr(describeError(e, t('failed'))); });
  };
  useEffect(load, [party.id, party.type, balanceRevision]); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshAfterEntry = () => {
    onAmountsChanged();
  };

  const p = data?.party;
  const sum = data?.summary;
  const isClient = party.type === 'client';
  const balance = useMemo(() => {
    if (Array.isArray(data?.transactions)) {
      const openBal = p && p.openingBalanceType === 'to_pay'
        ? -round2(p.openingBalance || 0)
        : round2((p && p.openingBalance) || 0);
      const debitTypes = isClient ? ['invoice', 'cash', 'debit_note', 'payment_out'] : ['payment_out', 'expense'];
      const closing = data.transactions
        .filter((r) => r.docType !== 'quotation' && r.docType !== 'challan')
        .reduce((bal, r) => {
          const amt = round2(r.relief ?? r.amount);
          return round2(bal + (debitTypes.includes(r.docType) ? amt : -amt));
        }, openBal);
      return isClient ? closing : -closing;
    }
    return sum ? (sum.statementClosing == null ? sum.outstanding : (isClient ? sum.statementClosing : -sum.statementClosing)) : 0;
  }, [data, p, sum, isClient]);

  /**
   * Delete, or retire.
   *
   * The server decides which: a party that was never used is deleted outright,
   * one with invoices or payments behind it is marked inactive instead, and it
   * says which it did. The confirmation therefore promises neither — it says
   * what will be attempted and lets the result speak.
   */
  const removeParty = async () => {
    const name = (p && p.name) || party.name;
    if (!window.confirm(
      `Remove ${name}?\n\n`
      + 'If this party has never been billed it is deleted. If it has any history '
      + 'it is marked inactive instead — the books keep it, and it stops appearing '
      + 'when you raise a bill.',
    )) return;
    setRemoving(true);
    try {
      const r = await accountingApi.deleteParty(party.id, party.type);
      if (r.removed) {
        showToast(`${name} deleted`, 'success');
        onBack();                       // nothing left to show
      } else {
        showToast(r.reason || `${name} marked inactive`, 'success');
        load();
      }
    } catch (e) {
      showToast(describeError(e, 'Could not remove this party'), 'error');
    } finally { setRemoving(false); }
  };

  const reactivate = async () => {
    setRemoving(true);
    try {
      await accountingApi.updateParty(party.id, party.type, { archived: false });
      showToast('Made active', 'success');
      load();
    } catch (e) {
      showToast(describeError(e, 'Could not reactivate'), 'error');
    } finally { setRemoving(false); }
  };

  const remind = () => {
    // The alternate number is a fallback, not a second message: a party whose
    // main number is blank (or was never collected) is still reachable.
    const phone = String(p?.phone || p?.altPhone || '').replace(/\D/g, '');
    const due = inr(balance);
    const msg = `Hello ${p?.name || ''}, a gentle reminder: ${due} is outstanding on your account. Please arrange the payment. Thank you.`;
    const url = phone
      ? `https://wa.me/${phone.length === 10 ? '91' + phone : phone}?text=${encodeURIComponent(msg)}`
      : null;
    if (!url) return showToast('No phone number on this party', 'error');
    window.open(url, '_blank', 'noopener');
  };

  const TABS = [
    ['txns', '📄 ' + t('tabTxns')],
    ['profile', '👤 ' + t('tabProfile')],
    ['ledger', '📊 ' + t('tabLedger')],
    ['items', '🧾 ' + t('tabItems')],
  ];

  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      {/* Header */}
      <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
        <div className="flex items-center justify-between" style={{ gap: 10, flexWrap: 'wrap' }}>
          <div className="flex items-center" style={{ gap: 10, minWidth: 0 }}>
            <button className="btn btn-ghost btn-sm" onClick={onBack} title={t('back')} style={{ padding: '2px 8px' }}>←</button>
            <h3 style={{ fontSize: 18, fontWeight: 700, margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {p?.name || party.name}
            </h3>
          </div>
          <div className="flex" style={{ gap: 8, flexWrap: 'wrap' }}>
            {isClient && balance > 0 && (
              <button className="btn btn-sm" onClick={remind}
                style={{ background: 'rgba(16,185,129,.12)', color: 'var(--green, #059669)', border: '1px solid rgba(16,185,129,.35)' }}>
               <Icon name="MessageSquare" />  {t('sendReminder')}
              </button>
            )}
            <button className="btn btn-sm" onClick={() => setPaying(true)}
              style={{ background: 'rgba(37,99,235,.12)', color: 'var(--blue, #2563EB)', border: '1px solid rgba(37,99,235,.35)' }}>
             <Icon name="Wallet" />  {isClient ? t('paymentIn') : t('paymentOut')}
            </button>
            <button className="btn btn-sm btn-ghost" onClick={() => setEditingParty(p)}>
             <Icon name="Pencil" />  {t('editDetails')}
            </button>
            {p && p.archived ? (
              <button className="btn btn-sm btn-ghost" onClick={reactivate} disabled={removing}
                data-testid="party-reactivate"><Icon name="CornerUpLeft" /> Make active</button>
            ) : (
              <button className="btn btn-sm btn-ghost" style={{ color: 'var(--red)' }}
                onClick={removeParty} disabled={removing} data-testid="party-delete">
                {removing ? '…' : '🗑 Delete'}
              </button>
            )}
            {isClient ? (
              <>
                <button className="btn btn-sm" data-testid="party-sales-return"
                  onClick={() => setInvoiceFor({ party: p, forceType: 'sales_return' })}
                  style={{ background: 'rgba(220,38,38,.08)', color: '#b91c1c', border: '1px solid rgba(220,38,38,.28)' }}>
                 ↩️ {t('salesReturn')}
                </button>
                <button className="btn btn-sm" data-testid="party-credit-note"
                  onClick={() => setInvoiceFor({ party: p, forceType: 'credit_note' })}
                  style={{ background: 'rgba(37,99,235,.08)', color: '#1d4ed8', border: '1px solid rgba(37,99,235,.28)' }}>
                 📝 {t('creditNote')}
                </button>
                <button className="btn btn-sm" data-testid="party-create-quotation"
                  onClick={() => setInvoiceFor({ party: p, forceType: 'quotation' })}
                  style={{ background: 'rgba(192,86,33,.12)', color: 'var(--blue, #C05621)', border: '1px solid rgba(192,86,33,.35)' }}>
                 <Icon name="FileText" />  {t('createQuotation')}
                </button>
                <button className="btn btn-primary btn-sm" data-testid="party-create-invoice"
                  onClick={() => setInvoiceFor({ party: p })}>
                 <Icon name="ReceiptText" />  {t('createInvoice')}
                </button>
              </>
            ) : (
              <>
                <button className="btn btn-sm" data-testid="party-purchase-return"
                  onClick={() => setInvoiceFor({ party: { ...p, type: 'vendor' }, forceType: 'purchase_return' })}
                  style={{ background: 'rgba(220,38,38,.08)', color: '#b91c1c', border: '1px solid rgba(220,38,38,.28)' }}>
                 ↩️ Purchase Return
                </button>
                <button className="btn btn-sm" data-testid="party-debit-note"
                  onClick={() => setInvoiceFor({ party: { ...p, type: 'vendor' }, forceType: 'debit_note' })}
                  style={{ background: 'rgba(37,99,235,.08)', color: '#1d4ed8', border: '1px solid rgba(37,99,235,.28)' }}>
                 📝 Debit Note
                </button>
                <button className="btn btn-ghost btn-sm" data-testid="party-create-purchase-order"
                  onClick={() => setOrdering(true)}>
                 <Icon name="FilePenLine" />  {t('createPurchaseOrder')}
                </button>
                <button className="btn btn-primary btn-sm" onClick={() => setPurchasing(true)}>
                 <Icon name="Package" />  {t('createPurchase')}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Summary tiles */}
        {sum && (
          <div style={{ display: 'flex', gap: 18, marginTop: 12, flexWrap: 'wrap' }}>
{/* This tile printed "Settled ₹19,000" for a customer holding a
              ₹19,000 advance: it took the absolute value of a NEGATIVE
              balance and then labelled it with the word for a balance of
              nought. Settled means nothing is outstanding, so it may only
              be said when the figure really is zero. */}
            <Tile
              label={balance === 0 ? t('settled')
                : balance > 0 ? (isClient ? t('receivable') : t('payable'))
                  : (isClient ? t('advanceHeld') : t('overpaid'))}
              value={inr(Math.abs(balance))}
              color={balance === 0 ? 'var(--text2)'
                : balance > 0
                  ? (isClient ? 'var(--green, #059669)' : 'var(--red, #DC2626)')
                  : (isClient ? 'var(--red, #DC2626)' : 'var(--green, #059669)')}
            />
            <Tile label={isClient ? t('totalSales') : t('totalPurchased')} value={inr(isClient ? sum.invoiced : sum.purchased)} />
            <Tile label={isClient ? t('totalPaid') : t('totalExpensed')} value={inr(isClient ? sum.paid : sum.expensed)} />
            {isClient && advance > 0 && (
              <Tile label={t('onAccountTile')} value={inr(advance)} color="var(--blue, #2563EB)" />
            )}
            {!isClient && sum.received > 0 && (
              <Tile label={t('recvdFromParty')} value={inr(sum.received)} color="var(--blue, #2563EB)" />
            )}
            {!isClient && sum.purchaseReturned > 0 && (
              <Tile label="Purchase Returns" value={inr(sum.purchaseReturned)} />
            )}
            {!isClient && sum.vendorDebited > 0 && (
              <Tile label="Debit Notes" value={inr(sum.vendorDebited)} />
            )}
            {isClient && (() => {
              const srTotal = round2((data?.transactions || []).filter((r) => r.docType === 'sales_return').reduce((s, r) => s + (Number(r.amount) || 0), 0));
              const cnTotal = round2((data?.transactions || []).filter((r) => r.docType === 'credit_note').reduce((s, r) => s + (Number(r.amount) || 0), 0));
              return (
                <>
                  {srTotal > 0 && <Tile label="Sales Returns" value={inr(srTotal)} />}
                  {cnTotal > 0 && <Tile label="Credit Notes" value={inr(cnTotal)} />}
                  {srTotal === 0 && cnTotal === 0 && sum.credited > 0 && <Tile label="Credit Notes" value={inr(sum.credited)} />}
                </>
              );
            })()}
            {isClient && sum.debited > 0 && <Tile label="Debit Notes" value={inr(sum.debited)} />}
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex" style={{ gap: 2, borderBottom: '1px solid var(--border)', padding: '0 8px', overflowX: 'auto' }}>
        {TABS.map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)}
            style={{
              background: 'none', border: 'none', cursor: 'pointer', padding: '11px 12px', fontSize: 13,
              whiteSpace: 'nowrap',
              fontWeight: tab === k ? 700 : 500,
              color: tab === k ? 'var(--blue, #C05621)' : 'var(--text2)',
              borderBottom: tab === k ? '2px solid var(--blue, #C05621)' : '2px solid transparent',
            }}>
            {label}
          </button>
        ))}
      </div>

      <div style={{ padding: 14 }}>
        {err && <div style={{ color: 'var(--red)', fontSize: 13, padding: 10 }}>{err}</div>}
        {!data && !err && <div style={{ color: 'var(--text3)', fontSize: 13, padding: 24 }}>{t('loading')}</div>}
        {data && tab === 'txns' && (
          <TransactionsTab rows={data.transactions} t={t} party={party} onChanged={refreshAfterEntry}
            partyListFilters={partyListFilters} />
        )}
        {data && tab === 'profile' && <ProfileTab p={p} t={t} />}
        {data && tab === 'ledger' && (
          <LedgerTab
            party={party} t={t}
            partyDetails={p}
            partyListFilters={partyListFilters}
            feed={data.transactions}
            openingBalance={p && p.openingBalanceType === 'to_pay'
              ? -round2(p.openingBalance || 0)
              : round2((p && p.openingBalance) || 0)}
          />
        )}
        {data && tab === 'items' && <ItemsTab party={party} t={t} />}
      </div>

      {purchasing && p && (
        <CreatePurchaseFlow
          vendor={{
            id: p.id, name: p.name, phone: p.phone,
            address: p.billingAddress || p.address, gstNo: p.gstNo,
          }}
          onClose={() => { setPurchasing(false); refreshAfterEntry(); }}
        />
      )}
      {ordering && p && (
        <CreatePurchaseFlow
          asOrder
          vendor={{
            id: p.id, name: p.name, phone: p.phone,
            address: p.billingAddress || p.address, gstNo: p.gstNo,
          }}
          onClose={() => { setOrdering(false); refreshAfterEntry(); }}
        />
      )}
      {paying && (
        <PartyPaymentModal
          party={{ id: party.id, name: (p && p.name) || party.name, type: party.type }}
          isClient={isClient}
          onClose={() => setPaying(false)}
          onDone={() => { setPaying(false); refreshAfterEntry(); }}
        />
      )}
      {editingParty && (
        <PartyFormModal
          t={t}
          type={editingParty.type === 'vendor' ? 'vendor' : 'client'}
          party={editingParty}
          onClose={() => setEditingParty(null)}
          onCreated={() => { setEditingParty(null); refreshAfterEntry(); }}
        />
      )}
      {invoiceFor && (
        <CreateInvoiceFlow
          party={invoiceFor.party || invoiceFor}
          forceType={invoiceFor.forceType}
          onClose={() => setInvoiceFor(null)}
          onCreated={() => { setInvoiceFor(null); refreshAfterEntry(); }}
        />
      )}
      {creditModalMode && (
        <PartyCreditOrReturnModal
          partyName={p.name}
          invoices={(data?.transactions || []).filter((r) => ['invoice', 'cash'].includes(r.docType) && !r.voided)}
          mode={creditModalMode}
          onClose={() => setCreditModalMode(null)}
          onSaved={() => { setCreditModalMode(null); refreshAfterEntry(); }}
        />
      )}
    </div>
  );
}

function Tile({ label, value, color }) {
  return (
    <div>
      <div style={{ fontSize: 11, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: .3, fontWeight: 700 }}>{label}</div>
      <div style={{ fontSize: 19, fontWeight: 800, color: color || 'var(--text)' }}>{value}</div>
    </div>
  );
}

/* ───────────────────────────── Transactions ───────────────────────────── */

// Financial year starts 1 April in India.
function fyStart(now = new Date()) {
  const y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return `${y}-04-01`;
}
function monthRange(offset = 0) {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const to = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0);
  return [isoDate(from), isoDate(to)];
}

// Which feed rows lead somewhere, and where.
//
// Both sales invoices and purchase bills have their own document page, so a
// row opens the document itself — the same thing it opens from its own list.
//
// Receipts and payments use their voucher view. Entries without their own
// document page stay static.
export const txnTarget = (r) => {
  if (!r || !r.id) return null;
  if (r.collectionName === 'invoices') return `/invoice-view?id=${encodeURIComponent(r.id)}`;
  if (r.collectionName === 'purchaseOrders') return `/purchase-view?id=${encodeURIComponent(r.id)}`;
  // A receipt has its own voucher now — the bills it settled, what was
  // written off, and what each one still owes.
  if (r.collectionName === 'payments') return `/payment-view?id=${encodeURIComponent(r.id)}`;
  if (r.collectionName === 'creditNotes') {
    return r.docType === 'sales_return'
      ? `/accounting/sales-returns?view=${encodeURIComponent(r.id)}`
      : `/accounting/credit-notes?view=${encodeURIComponent(r.id)}`;
  }
  if (r.collectionName === 'purchaseReturns') {
    return `/accounting/purchase-returns?view=${encodeURIComponent(r.id)}`;
  }
  if (r.collectionName === 'debitNotes') {
    return `/accounting/debit-notes?view=${encodeURIComponent(r.id)}`;
  }
  return null;
};

export const canOpenTxn = (r) => txnTarget(r) !== null;

// Exported for the regression test — clicking a bill here was dead, and a
// source-level check could not tell a live handler from a commented-out one.
/**
 * @param party     when given, invoice rows offer "move to another party".
 *                  Optional because this tab is reused on screens where
 *                  re-addressing a bill makes no sense.
 * @param onChanged called after a successful move, to reload the party.
 */
export function TransactionsTab({ rows, t, party, onChanged, partyListFilters }) {
  const navigate = useNavigate();
  const location = useLocation();
  const saved = location.state?.accountingFilters?.transactions;
  const restored = saved?.partyId === party?.id ? saved : {};
  const [range, setRange] = useState(restored?.range ?? 'all');
  const [custom, setCustom] = useState(restored?.custom ?? { from: '', to: '' });
  const [docType, setDocType] = useState(restored?.docType ?? 'all');
  const [status, setStatus] = useState(restored?.status ?? 'all');
  const returnState = documentReturnState(location, {
    partyList: partyListFilters,
    transactions: { partyId: party?.id, range, custom, docType, status },
  });
  const [moving, setMoving] = useState(null);   // the invoice row being moved
  const [busyId, setBusyId] = useState(null);
  // The draft for an offer being turned into a tax invoice.
  const [converting, setConverting] = useState(null);
  // Held apart from `converting` because a purchase order becomes a
  // purchase bill, which is a different flow from a sales invoice.
  const [billingPo, setBillingPo] = useState(null);
  const [editingNote, setEditingNote] = useState(null);

  const editNoteTxn = async (r) => {
    setBusyId(r.id);
    try {
      const rec = await dbApi.get(r.collectionName, r.id);
      if (!rec) throw new Error('Document not found');
      const forceType = r.collectionName === 'purchaseReturns'
        ? 'purchase_return'
        : r.collectionName === 'debitNotes'
          ? 'debit_note'
          : (rec.kind === 'sales_return' ? 'sales_return' : 'credit_note');
      const isVendorSide = forceType === 'purchase_return' || (forceType === 'debit_note' && (rec.partyType === 'vendor' || !!rec.purchaseId || party?.type === 'vendor'));
      const docNo = rec.returnNo || rec.debitNo || rec.creditNo || r.number || '';
      const parts = String(docNo).match(/^(.*)-(\d+)$/);
      const items = (Array.isArray(rec.items) ? rec.items : []).map((it) => {
        const qty = Number(it.qty) || 1;
        const rate = Number(it.rate ?? it.amount) || 0;
        const amt = it.amount != null ? Number(it.amount) : round2(qty * rate);
        return { ...it, qty, rate, amount: amt, taxRate: Number(it.taxRate ?? it.gstRate ?? 0) };
      });
      setEditingNote({
        forceType,
        party: isVendorSide ? { ...party, type: 'vendor' } : party,
        doc: {
          ...rec,
          id: rec.id || r.id,
          type: forceType,
          partyType: isVendorSide ? 'vendor' : 'client',
          invoiceNo: docNo,
          invoicePrefix: parts ? parts[1] : undefined,
          invoiceNumber: parts ? parts[2] : docNo,
          poNumber: rec.referenceNo || rec.purchaseNo || rec.invoiceNo || '',
          notes: rec.notes || rec.reason || '',
          clientId: (isVendorSide ? rec.vendorId : rec.clientId) || party?.id || null,
          clientName: (isVendorSide ? rec.vendorName : rec.clientName) || party?.name || '',
          items,
          nonGst: rec.nonGst === true || (round2((rec.cgst || 0) + (rec.sgst || 0) + (rec.igst || 0)) === 0),
        },
      });
    } catch (e) {
      showToast(describeError(e, 'Could not load document for editing'), 'error');
    } finally {
      setBusyId(null);
    }
  };
  // Only a sales invoice moves. A payment follows the bill it settles, and a
  // purchase belongs to the supplier who sent it.
  const canMove = (r) => !!party && party.type === 'client' && r.collectionName === 'invoices' && !r.voided;

  /**
   * What can be removed from here.
   *
   * Invoices and payments only. A purchase bill is always stored as
   * `received`, and the purchase route refuses to delete a received one — a
   * button there would error every time it was pressed. Credit and debit
   * notes are corrections to a bill, so they are undone where they were
   * raised.
   */
  const canDelete = (r) => !!party && ['invoices', 'payments', 'creditNotes', 'purchaseReturns', 'debitNotes'].includes(r.collectionName);

  /**
   * A proforma or quotation that has not become a bill yet.
   *
   * This is the one action an offer has and a bill does not, and this is
   * where people look for it: the customer is in front of you, their
   * proforma is on the row, and the money cannot be received against it
   * until it is a tax invoice.
   */
  const canConvert = (r) => !!party && party.type === 'client' && r.offer
    && !r.convertedToInvoiceNo && !r.voided;

  /*
   * A purchase order can be billed from the supplier's ledger too.
   *
   * Gated on `open` for the same reason the Purchase Orders page is:
   * billing an order is an ALTERNATIVE to receiving it, not a step
   * after it. Receiving posts the ledger and moves stock, and the bill
   * does both again — so an order already received must not offer it.
   * The server refuses it anyway; this stops us showing a button whose
   * only outcome is an error.
   */
  const canBillPo = (r) => !!r
    && r.collectionName === 'purchaseOrders'
    && String(r.status || '').toLowerCase() === 'open';

  const billPo = async (r, to) => {
    setBusyId(r.id);
    try {
      const res = await accountingApi.poBillDraft(r.id, to);
      // A purchase order becomes a PURCHASE bill, so this opens the
      // purchase flow — not the sales flow the offers above use.
      setBillingPo({ to, draft: res.draft });
    } catch (e) {
      showToast(describeError(e, e.response?.data?.error || 'Could not convert'), 'error');
    } finally { setBusyId(null); }
  };

  const convertTxn = async (r, to = 'invoice') => {
    setBusyId(r.id);
    try {
      setConverting({ to, draft: await accountingApi.offerDraft(r.id, to) });
    } catch (e) {
      showToast(describeError(e, e.response?.data?.error || 'Could not convert'), 'error');
    } finally { setBusyId(null); }
  };

  const removeTxn = async (r) => {
    const isInvoice = r.collectionName === 'invoices';
    const isCreditNote = r.collectionName === 'creditNotes';
    const isPurchaseReturn = r.collectionName === 'purchaseReturns';
    const isDebitNote = r.collectionName === 'debitNotes';
    const isSalesReturn = isCreditNote && r.docType === 'sales_return';
    const what = isInvoice
      ? `invoice ${r.number || ''}`.trim()
      : isPurchaseReturn
        ? `purchase return ${r.number || ''}`.trim()
        : isDebitNote
          ? `debit note ${r.number || ''}`.trim()
          : isCreditNote
            ? `${isSalesReturn ? 'sales return' : 'credit note'} ${r.number || ''}`.trim()
            : `payment of ${inr(r.amount)}`;
    const note = isInvoice
      // unwindInvoice puts the stock back and reverses the ledger.
      ? '\n\nAny stock it consumed goes back and its ledger entries are reversed.'
      : (isCreditNote || isPurchaseReturn || isDebitNote)
        ? '\n\nIts ledger entries and any stock movements will be reversed.'
        : '\n\nThe bill it settled gets its balance back and may stop showing as paid.';
    if (!window.confirm(`Delete this ${what}?${note}\n\nThis cannot be undone.`)) return;

    setBusyId(r.id);
    try {
      if (isInvoice) await accountingApi.deleteInvoice(r.id);
      else if (isPurchaseReturn) await accountingApi.deletePurchaseReturn(r.id);
      else if (isDebitNote) await accountingApi.deleteDebitNote(r.id);
      else if (isCreditNote) await accountingApi.deleteCreditNote(r.id);
      else await accountingApi.undoPayment(r.id);
      showToast('Deleted', 'success');
      if (onChanged) onChanged();
    } catch (e) {
      // The server's refusals are instructions, not failures — it says which
      // payment or note is in the way, so show it rather than a generic error.
      showToast(describeError(e, 'Could not delete this'), 'error');
    } finally { setBusyId(null); }
  };

  // The full standard list, in the order a shopkeeper thinks about them, with a
  // count beside each. Types the party has no history of are shown DISABLED
  // rather than hidden: "Payment Out (0)" answers "did I pay them?" in one
  // glance, where a missing option leaves you wondering if the filter is broken.
  const typeOptions = useMemo(() => {
    const counts = new Map();
    rows.forEach((r) => counts.set(r.docType, (counts.get(r.docType) || 0) + 1));
    return [
      ['invoice', 'Sales'],
      ['purchase_order', 'Purchase'],
      ['purchase_return', 'Purchase Return'],
      ['payment_in', 'Payment In'],
      ['payment_out', 'Payment Out'],
      ['quotation', 'Quotation'],
      ['proforma', 'Proforma Invoice'],
      ['sales_return', 'Sales Return'],
      ['credit_note', 'Credit Note'],
      ['debit_note', 'Debit Note'],
      ['cash', 'Cash Bill'],
      ['expense', 'Expense'],
    ].map(([k, label]) => ({ key: k, label, count: counts.get(k) || 0 }));
  }, [rows]);

  const statusOptions = useMemo(() => {
    const seen = new Set();
    rows.forEach((r) => { if (r.status) seen.add(r.status); });
    if (status !== 'all') seen.add(status);
    return [...seen];
  }, [rows, status]);

  const filtered = useMemo(() => {
    let from = null; let to = null;
    if (range === 'thisMonth') [from, to] = monthRange(0);
    else if (range === 'lastMonth') [from, to] = monthRange(-1);
    else if (range === 'thisFy') { from = fyStart(); to = null; }
    else if (range === 'custom') { from = custom.from || null; to = custom.to || null; }
    return rows.filter((r) => {
      if (docType !== 'all' && r.docType !== docType) return false;
      if (status !== 'all' && r.status !== status) return false;
      if (from && (!r.date || r.date < from)) return false;
      if (to && (!r.date || r.date > to)) return false;
      return true;
    });
  }, [rows, range, custom.from, custom.to, docType, status]);

  const sel = { padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 12.5 };
  const COLS = '105px minmax(110px, 1fr) minmax(130px, 1.1fr) minmax(105px, 0.9fr) 90px minmax(220px, auto)';

  return (
    <>
      <div className="flex" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <select style={sel} value={range} onChange={(e) => pickRange(e.target.value, setRange, custom, setCustom)}>
          <option value="all">📅 {t('allTime')}</option>
          <option value="thisMonth">{t('thisMonth')}</option>
          <option value="lastMonth">{t('lastMonth')}</option>
          <option value="thisFy">{t('thisFy')}</option>
          <option value="custom">{t('customRange')}</option>
        </select>
        {range === 'custom' && <CustomRange value={custom} onChange={setCustom} t={t} />}
        <select style={sel} value={docType} onChange={(e) => setDocType(e.target.value)}>
          <option value="all">{t('txnType')}</option>
          {typeOptions.map((o) => (
            <option key={o.key} value={o.key} disabled={!o.count}>
              {o.label}{o.count ? ` (${o.count})` : ' (0)'}
            </option>
          ))}
        </select>
        <select style={sel} value={status} onChange={(e) => setStatus(e.target.value)} disabled={!statusOptions.length}>
          <option value="all">{t('status')}</option>
          {statusOptions.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <div style={{ minWidth: 760 }}>
          <div style={{ display: 'grid', gridTemplateColumns: COLS, gap: 8, padding: '9px 10px', fontSize: 11, textTransform: 'uppercase', color: 'var(--text3)', fontWeight: 700, borderBottom: '1px solid var(--border)' }}>
            <div>{t('date')}</div><div>{t('type')}</div><div>{t('number')}</div>
            <div style={{ textAlign: 'right' }}>{t('amount')}</div><div>{t('statusCol')}</div><div>Actions</div>
          </div>
          {!filtered.length && <div style={{ padding: 30, textAlign: 'center', color: 'var(--text3)', fontSize: 13 }}>{t('noTxns')}</div>}
          {filtered.map((r) => {
            const st = r.status ? STATUS_STYLE[r.status] : null;
            const target = txnTarget(r);
            const openable = !!target;
            const open = () => navigate(target, { state: returnState });
            return (
              <div
                key={r.collectionName + r.id}
                {...(openable ? {
                  role: 'button',
                  tabIndex: 0,
                  title: `Open ${r.number || 'this document'}`,
                  onClick: open,
                  // Reachable without a mouse: the row is the control, so it
                  // has to answer Enter and Space like a button would.
                  onKeyDown: (e) => {
                    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
                  },
                } : {})}
                style={{
                  display: 'grid', gridTemplateColumns: COLS, gap: 8, padding: '10px',
                  borderBottom: '1px solid var(--border)', fontSize: 12.5, alignItems: 'center',
                  cursor: openable ? 'pointer' : 'default',
                }}
                onMouseEnter={openable ? (e) => { e.currentTarget.style.background = 'var(--surface2)'; } : undefined}
                onMouseLeave={openable ? (e) => { e.currentTarget.style.background = 'transparent'; } : undefined}
              >
                <div style={{ color: 'var(--text2)' }}>{fmtDate(r.date)}</div>
                <div style={{ fontWeight: 600 }}>
                  {r.label}
                  {r.mode && <span style={{ color: 'var(--text3)', fontWeight: 400 }}> · {r.mode}</span>}
                </div>
                <div style={{ color: 'var(--text2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  <span style={openable ? { color: 'var(--primary, #2563EB)', fontWeight: 600 } : undefined}>
                    {r.number || '—'}
                  </span>
                  {r.againstInvoiceNo && r.number !== r.againstInvoiceNo && (
                    <span style={{ color: 'var(--text3)' }}> ({r.againstInvoiceNo})</span>
                  )}
                </div>
                <div style={{ textAlign: 'right', fontWeight: 700 }}>
                  {inr(r.amount)}
                  {r.voided && r.originalAmount > 0 && (
                    <span style={{ display: 'block', fontSize: 11, fontWeight: 500, color: 'var(--text3)' }}>
                      was <s>{inr(r.originalAmount)}</s>
                    </span>
                  )}
                  {r.unpaid > 0 && (
                    <span style={{ display: 'block', fontSize: 11, fontWeight: 500, color: 'var(--red, #DC2626)' }}>
                      ({inr(r.unpaid)} {t('unpaid')})
                    </span>
                  )}
                </div>
                <div className="flex items-center">
                  {r.status ? (
                    <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 20, background: st ? st.bg : 'var(--surface2)', color: st ? st.fg : 'var(--text2)' }}>
                      {r.status}
                    </span>
                  ) : <span />}
                </div>
                <div className="flex items-center" style={{ gap: 4, flexWrap: 'wrap' }}>
                  {/* The row itself opens the document, so these have to stop
                      the click before it gets there. */}
                  {canConvert(r) && (
                    <>
                      <button type="button" className="btn btn-xs btn-ghost" data-testid="txn-convert"
                        title="Convert to GST Tax Invoice"
                        disabled={busyId === r.id}
                        onClick={(e) => { e.stopPropagation(); convertTxn(r, 'invoice'); }}
                        onKeyDown={(e) => e.stopPropagation()}
                        style={{ padding: '2px 7px', color: 'var(--green, #16A34A)', border: '1px solid var(--border)', borderRadius: 6, fontWeight: 600, fontSize: 11 }}>
                        {busyId === r.id ? '…' : '🧾 GST Bill'}
                      </button>
                      {/* Not every customer is registered. The cash bill
                          charges no GST and stays out of the returns, but
                          it is still a real sale that can be paid. */}
                      <button type="button" className="btn btn-xs btn-ghost" data-testid="txn-to-cash"
                        title="Convert to Non-GST / Cash Bill"
                        disabled={busyId === r.id}
                        onClick={(e) => { e.stopPropagation(); convertTxn(r, 'cash'); }}
                        onKeyDown={(e) => e.stopPropagation()}
                        style={{ padding: '2px 7px', border: '1px solid var(--border)', borderRadius: 6, fontWeight: 600, fontSize: 11 }}>
                        {busyId === r.id ? '…' : '💵 Non-GST'}
                      </button>
                      {r.docType === 'quotation' && (
                        <button type="button" className="btn btn-xs btn-ghost" data-testid="txn-to-proforma"
                          title="Convert to Proforma Invoice"
                          disabled={busyId === r.id}
                          onClick={(e) => { e.stopPropagation(); convertTxn(r, 'proforma'); }}
                          onKeyDown={(e) => e.stopPropagation()}
                          style={{ padding: '2px 7px', color: 'var(--blue, #2563EB)', border: '1px solid var(--border)', borderRadius: 6, fontWeight: 600, fontSize: 11 }}>
                          {busyId === r.id ? '…' : '📄 Proforma'}
                        </button>
                      )}
                    </>
                  )}
                  {canBillPo(r) && (
                    <>
                      <button type="button" className="btn btn-xs btn-ghost" data-testid="txn-po-to-gst"
                        title="Bill this purchase order with GST"
                        disabled={busyId === r.id}
                        onClick={(e) => { e.stopPropagation(); billPo(r, 'gst'); }}
                        onKeyDown={(e) => e.stopPropagation()}
                        style={{ padding: '2px 7px', color: 'var(--green, #16A34A)', border: '1px solid var(--border)', borderRadius: 6, fontWeight: 600, fontSize: 11 }}>
                        {busyId === r.id ? '…' : '🧾 GST Bill'}
                      </button>
                      <button type="button" className="btn btn-xs btn-ghost" data-testid="txn-po-to-nongst"
                        title="Bill this purchase order without GST"
                        disabled={busyId === r.id}
                        onClick={(e) => { e.stopPropagation(); billPo(r, 'nonGst'); }}
                        onKeyDown={(e) => e.stopPropagation()}
                        style={{ padding: '2px 7px', border: '1px solid var(--border)', borderRadius: 6, fontWeight: 600, fontSize: 11 }}>
                        {busyId === r.id ? '…' : '💵 Non-GST'}
                      </button>
                    </>
                  )}
                  {canMove(r) && (
                    <button type="button" className="btn btn-xs btn-ghost" data-testid="txn-move"
                      title="Move this invoice to another party"
                      onClick={(e) => { e.stopPropagation(); setMoving(r); }}
                      onKeyDown={(e) => e.stopPropagation()}
                      style={{ padding: '2px 6px' }}>⇄</button>
                  )}
                  {['purchaseReturns', 'debitNotes', 'creditNotes'].includes(r.collectionName) && (
                    <button type="button" className="btn btn-xs btn-ghost" data-testid="txn-edit"
                      title="Edit"
                      disabled={busyId === r.id}
                      onClick={(e) => { e.stopPropagation(); editNoteTxn(r); }}
                      onKeyDown={(e) => e.stopPropagation()}
                      style={{ padding: '2px 6px' }}>
                      ✏️
                    </button>
                  )}
                  {canDelete(r) && (
                    <button type="button" className="btn btn-xs btn-ghost" data-testid="txn-delete"
                      title={r.collectionName === 'invoices'
                        ? 'Delete this invoice'
                        : r.collectionName === 'purchaseReturns'
                          ? 'Delete this purchase return'
                          : r.collectionName === 'debitNotes'
                            ? 'Delete this debit note'
                            : r.collectionName === 'creditNotes'
                              ? (r.docType === 'sales_return' ? 'Delete this sales return' : 'Delete this credit note')
                              : 'Delete this payment'}
                      disabled={busyId === r.id}
                      onClick={(e) => { e.stopPropagation(); removeTxn(r); }}
                      onKeyDown={(e) => e.stopPropagation()}
                      style={{ padding: '2px 6px', color: 'var(--red)' }}>
                      {busyId === r.id ? '…' : '🗑'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {billingPo && (
        <CreatePurchaseFlow
          purchase={billingPo.draft}
          onClose={() => setBillingPo(null)}
          onCreated={() => {
            setBillingPo(null);
            // The order is now a bill, so the ledger it sits in has
            // changed — reload rather than leave a stale Open row.
            if (onChanged) onChanged();
          }}
        />
      )}
      {editingNote && (
        <CreateInvoiceFlow
          invoice={editingNote.doc}
          forceType={editingNote.forceType}
          party={editingNote.party}
          onClose={() => setEditingNote(null)}
          onCreated={() => {
            setEditingNote(null);
            if (onChanged) onChanged();
          }}
        />
      )}

      {converting && (
        <CreateInvoiceFlow
          forceType={converting.to}
          prefill={converting.draft}
          onClose={() => setConverting(null)}
          onCreated={(inv) => {
            setConverting(null);
            if (onChanged) onChanged();
            if (inv && inv.id) navigate(`/invoice-view?id=${encodeURIComponent(inv.id)}`, { state: returnState });
          }}
        />
      )}

      {moving && (
        <TransferInvoiceModal
          invoice={moving}
          fromParty={party}
          onClose={() => setMoving(null)}
          onDone={() => { setMoving(null); if (onChanged) onChanged(); }}
        />
      )}
    </>
  );
}

/**
 * Move one invoice to a different customer.
 *
 * Everything hanging off the bill goes with it — its receipts and its credit
 * and debit notes — because a payment left behind on the old party is a
 * receipt against an invoice that is no longer there.
 *
 * The server refuses the move when it would change the tax (a customer in
 * another state turns CGST+SGST into IGST), and says so; that case needs a
 * credit note, not a re-addressing.
 */
function TransferInvoiceModal({ invoice, fromParty, onClose, onDone }) {
  const [q, setQ] = useState('');
  const [matches, setMatches] = useState([]);
  const [to, setTo] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setMatches([]); return undefined; }
    const id = setTimeout(() => {
      ordersApi.searchClients(term)
        .then((r) => setMatches((Array.isArray(r) ? r : []).filter((c) => c.id !== fromParty.id)))
        .catch(() => setMatches([]));
    }, 250);
    return () => clearTimeout(id);
  }, [q, fromParty.id]);

  const move = async () => {
    if (!to) return;
    setBusy(true);
    try {
      const r = await accountingApi.transferInvoiceParty(invoice.id, to.id);
      const extra = r.moved && (r.moved.payments || r.moved.creditNotes || r.moved.debitNotes)
        ? ` (${[
          r.moved.payments && `${r.moved.payments} payment${r.moved.payments > 1 ? 's' : ''}`,
          r.moved.creditNotes && `${r.moved.creditNotes} credit note${r.moved.creditNotes > 1 ? 's' : ''}`,
          r.moved.debitNotes && `${r.moved.debitNotes} debit note${r.moved.debitNotes > 1 ? 's' : ''}`,
        ].filter(Boolean).join(', ')} moved too)`
        : '';
      showToast(`${r.invoiceNo} moved to ${r.to.name}${extra}`, 'success');
      onDone();
    } catch (e) {
      showToast(describeError(e, 'Could not move this invoice'), 'error');
      setBusy(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px 24px', overflowY: 'auto' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="card" onClick={(e) => e.stopPropagation()} style={{ width: 460, maxWidth: '100%', maxHeight: 'calc(100vh - 80px)', overflowY: 'auto', padding: 16, boxShadow: '0 20px 25px -5px rgba(0,0,0,0.35)' }}>
        <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 4px' }}>Move invoice</h3>
        <div style={{ fontSize: 12.5, color: 'var(--text3)', marginBottom: 12 }}>
          {invoice.number || 'This invoice'} · {inr(invoice.amount)} — currently billed to{' '}
          <b style={{ color: 'var(--text2)' }}>{fromParty.name}</b>
        </div>

        <div className="form-group">
          <label>Move to</label>
          <input className="input" autoFocus placeholder="Search customer by name or number"
            value={to ? to.name : q} data-testid="transfer-search"
            onChange={(e) => { setTo(null); setQ(e.target.value); }} />
        </div>

        {!to && matches.length > 0 && (
          <div style={{ border: '1px solid var(--border)', borderRadius: 8, maxHeight: 180, overflowY: 'auto', marginBottom: 10 }}>
            {matches.map((c) => (
              <button key={c.id} type="button" className="btn btn-ghost" data-testid="transfer-match"
                onClick={() => { setTo(c); setMatches([]); }}
                style={{ display: 'block', width: '100%', textAlign: 'left', borderRadius: 0, padding: '8px 10px' }}>
                <span style={{ fontWeight: 600, fontSize: 13 }}>{c.name}</span>
                {c.phone && <span style={{ color: 'var(--text3)', fontSize: 11.5 }}> · {c.phone}</span>}
              </button>
            ))}
          </div>
        )}

        <div style={{ fontSize: 11.5, color: 'var(--text3)', marginBottom: 12 }}>
          Its payments and any credit or debit notes move with it. If the new
          customer is in a different state the tax would change, and the move is
          refused — raise a credit note and bill again instead.
        </div>

        <div className="flex" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn btn-sm btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn btn-sm btn-primary" onClick={move} disabled={busy || !to} data-testid="transfer-confirm">
            {busy ? '…' : 'Move invoice'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────── Profile ─────────────────────────────── */

function ProfileTab({ p, t }) {
  if (!p) return null;
  const openingBal = p.openingBalance
    ? `${inr(p.openingBalance)}${p.openingBalanceType ? ` · ${p.openingBalanceType === 'to_pay' ? t('toPay') : t('toCollect')}` : ''}`
    : null;
  const groups = [
    [t('generalDetails'), [
      [t('partyName'), p.name],
      [t('partyType'), p.type === 'client' ? t('customer') : t('supplier')],
      [t('category'), p.category],
      [t('accountGroup'), p.accountGroup ? p.accountGroup.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase()) : null],
      [t('mobile'), p.phone],
      [t('altMobile'), p.altPhone],
      [t('email'), p.email],
      [t('gstin'), p.gstNo],
      [t('stateFromGst'), p.gstState],
      [t('panNumber'), p.pan],
      [t('openingBalance'), openingBal],
      [t('createdOn'), p.createdAt ? fmtDate(p.createdAt) : null],
    ]],
    [t('addressSec'), [
      [t('billingAddress'), p.billingAddress],
      // Every delivery address, not just the default — the whole point of
      // keeping more than one is being able to see them.
      [t('shippingAddresses'), Array.isArray(p.shippingAddresses) && p.shippingAddresses.length
        ? p.shippingAddresses.map((a) => [
          (a.label ? `${a.label}${a.isDefault ? ' (default)' : ''}` : (a.isDefault ? 'Default' : '')),
          a.address,
          [a.contactName, a.phone].filter(Boolean).join(' · '),
        ].filter(Boolean).join('\n')).join('\n' + '\n')
        : p.shippingAddress],
      [t('creditPeriod'), p.creditPeriodDays != null ? `${p.creditPeriodDays} ${t('days')}` : null],
      [t('creditLimit'), p.creditLimit != null ? inr(p.creditLimit) : null],
    ]],
    [t('contactSec'), [
      [t('contactName'), p.contactPersonName],
      [t('dob'), p.dateOfBirth ? fmtDate(p.dateOfBirth) : null],
    ]],
  ];

  const Field = ({ label, val }) => (
    <div style={{ borderBottom: '1px solid var(--border)', paddingBottom: 8 }}>
      <div style={{ fontSize: 11, color: 'var(--text3)', textTransform: 'uppercase', fontWeight: 700, letterSpacing: .3 }}>{label}</div>
      <div style={{ fontSize: 13.5, marginTop: 3, color: val ? 'var(--text)' : 'var(--text3)', whiteSpace: 'pre-wrap' }}>{val || t('notField')}</div>
    </div>
  );

  return (
    <div>
      {groups.map(([title, fields], gi) => (
        <div key={title} style={gi ? { borderTop: '1px solid var(--border)', paddingTop: 14, marginTop: 16 } : undefined}>
          <h4 style={{ fontSize: 12.5, fontWeight: 700, margin: '0 0 10px', color: 'var(--text2)' }}>{title}</h4>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
            {fields.map(([label, val]) => <Field key={label} label={label} val={val} />)}
          </div>
        </div>
      ))}

      {!!(p.bankAccounts || []).length && (
        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, marginTop: 16 }}>
          <h4 style={{ fontSize: 12.5, fontWeight: 700, margin: '0 0 10px', color: 'var(--text2)' }}>{t('bankSec')}</h4>
          {p.bankAccounts.map((b, i) => (
            <div key={i} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 12, marginBottom: 8, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
              <Field label={t('holderName')} val={b.holderName} />
              <Field label={t('accountNumber')} val={b.accountNumber} />
              <Field label={t('ifsc')} val={b.ifsc} />
              <Field label={t('bankName')} val={b.bankName} />
              <Field label={t('branch')} val={b.branch} />
            </div>
          ))}
        </div>
      )}

      {!!(p.customFields || []).length && (
        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, marginTop: 16 }}>
          <h4 style={{ fontSize: 12.5, fontWeight: 700, margin: '0 0 10px', color: 'var(--text2)' }}>{t('customSec')}</h4>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
            {p.customFields.map((c, i) => <Field key={i} label={c.name} val={c.value} />)}
          </div>
        </div>
      )}
    </div>
  );
}

/* ──────────────────────── Ledger (double entry) ──────────────────────── */

export function LedgerTab({ party, partyDetails, t, feed, openingBalance, partyListFilters }) {
  const { tenant } = useAuth() || {};
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const requestedRange = params.get('ledgerRange');
  const range = ['last365', 'thisMonth', 'thisFy', 'custom'].includes(requestedRange) ? requestedRange : 'all';
  const customFrom = params.get('ledgerFrom') || '';
  const customTo = params.get('ledgerTo') || '';
  const custom = { from: customFrom, to: customTo };
  const setLedgerRange = (value, dates = custom) => {
    const next = new URLSearchParams(params);
    if (value === 'all') next.delete('ledgerRange'); else next.set('ledgerRange', value);
    if (dates.from) next.set('ledgerFrom', dates.from); else next.delete('ledgerFrom');
    if (dates.to) next.set('ledgerTo', dates.to); else next.delete('ledgerTo');
    setParams(next, { replace: true });
  };
  const changeRange = (value) => {
    if (value === 'custom' && !customFrom && !customTo) {
      const d = new Date();
      setLedgerRange(value, { from: isoDate(new Date(d.getFullYear(), d.getMonth(), 1)), to: isoDate(d) });
    } else {
      setLedgerRange(value);
    }
  };
  const returnState = documentReturnState(location, {
    ...location.state?.accountingFilters,
    partyList: partyListFilters,
  });

  // Built from the DOCUMENT feed rather than the journal, because a customer
  // statement has to show voucher numbers and payment modes — a journal line
  // knows only which account it hit. The double-entry view of the same facts is
  // the Reports > Ledger page; this is what you hand a customer who asks
  // "what do I owe you?".
  const isClient = party.type !== 'vendor';

  const rows = useMemo(() => {
    let from = null;
    if (range === 'thisMonth') { const d = new Date(); from = isoDate(new Date(d.getFullYear(), d.getMonth(), 1)); }
    else if (range === 'thisFy') from = fyStartDate();
    else if (range === 'last365') { const d = new Date(); d.setDate(d.getDate() - 365); from = isoDate(d); }
    else if (range === 'custom') from = customFrom || null;
    const to = range === 'custom' ? (customTo || null) : null;

    // Quotations & Delivery Challans (GST and non-GST) belong to Transactions, not the financial statement.
    // Oldest first — a running balance only reads correctly forwards.
    const list = [...(feed || [])]
      .filter((r) => r.docType !== 'quotation' && r.docType !== 'challan')
      .filter((r) => !from || (r.date && r.date >= from))
      .filter((r) => !to || (r.date && r.date <= to))
      .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

    // For a customer an invoice or debit note DEBITS them (they owe more) and a
    // receipt or credit note CREDITS them. A supplier is the mirror: purchases
    // CREDIT them (we owe more) and payment_out / expense DEBITS them.
    //
    // payment_in is a CREDIT here, with the purchases. Money the supplier sent
    // back — a refund, or an advance — is not a bill of theirs we settled; it
    // is theirs and still ours to account for, so it RAISES what we owe. Sat
    // among the debits it cancelled against the bills instead, and this party
    // read lakhs "overpaid" against a real payable.
    const debitTypes = isClient ? ['invoice', 'cash', 'debit_note', 'payment_out'] : ['payment_out', 'expense'];
    const today = isoDate(new Date());

    // Fallback for older backends that don't yet send `invoiceTds`/`paymentTds`
    // on invoice rows: roll Payment In TDS onto the matching Sales Invoice row
    // using the full feed (so date filters don't lose cross-period allocations).
    const fallbackPaymentTdsByNo = new Map();
    if (isClient) {
      feed.forEach((r) => {
        if (r.docType !== 'payment_in') return;
        const pTds = round2(r.tds || 0);
        if (pTds <= 0 || !r.againstInvoiceNo) return;
        const key = String(r.againstInvoiceNo);
        fallbackPaymentTdsByNo.set(key, round2((fallbackPaymentTdsByNo.get(key) || 0) + pTds));
      });
    }

    let balance = round2(openingBalance || 0);
    const out = list.map((r) => {
      const isDebit = debitTypes.includes(r.docType);
      const amt = round2(r.relief ?? r.amount);
      const isBill = ['invoice', 'cash', 'purchase_order', 'purchase', 'purchase_bill'].includes(r.docType);
      const isSaleBill = isClient && ['invoice', 'cash'].includes(r.docType);
      // Only TDS entered directly on the invoice reduces the balance here;
      // TDS withheld on a Payment In is already inside `payment.relief`.
      const billTds = isSaleBill
        ? round2(r.invoiceTds !== undefined ? r.invoiceTds : (r.tds || 0))
        : 0;
      balance = round2(balance + (isDebit ? amt - billTds : -amt));
      const fallbackTds = isSaleBill && r.invoiceTds === undefined
        ? (fallbackPaymentTdsByNo.get(String(r.number || '')) || 0)
        : 0;
      const displayTds = isSaleBill ? round2((r.tds || 0) + fallbackTds) : 0;
      const overdueBy = r.dueDate && r.unpaid > 0 && r.dueDate < today
        ? Math.floor((new Date(today) - new Date(r.dueDate)) / 86400000)
        : 0;
      const isPaid = String(r.status || '').toLowerCase() === 'paid' || (isBill && r.countsToBalance !== false && Number(r.unpaid) === 0);
      const origNo = r.originalInvoiceNo || r.supplierInvoiceNo || (isBill ? (r.number || '-') : '-');
      return { ...r, debit: isDebit ? amt : 0, credit: isDebit ? 0 : amt, tds: displayTds, balance, overdueBy, isPaid, origNo };
    });
    return { list: out, closing: balance, from, to };
  }, [feed, range, customFrom, customTo, openingBalance, isClient]);

  const totals = useMemo(() => ({
    invoiced: round2(rows.list.filter((r) => ['invoice', 'cash'].includes(r.docType)).reduce((s, r) => s + r.amount, 0)),
    received: round2(rows.list.filter((r) => r.docType === 'payment_in').reduce((s, r) => s + r.amount, 0)),
    purchased: round2(rows.list.filter((r) => ['purchase_order', 'purchase', 'purchase_bill'].includes(r.docType)).reduce((s, r) => s + r.amount, 0)),
    paidOut: round2(rows.list.filter((r) => ['payment_out', 'expense'].includes(r.docType)).reduce((s, r) => s + r.amount, 0)),
    overdue: round2(rows.list.reduce((s, r) => s + (r.overdueBy > 0 ? r.unpaid : 0), 0)),
    receivable: round2(Math.max(0, rows.closing)),
    payable: round2(Math.max(0, -rows.closing)),
  }), [rows]);

  const fmtBal = (v) => (v < 0 ? `- ${inr(Math.abs(v))}` : inr(v));
  const openAmt = round2(openingBalance || 0);
  const openCredit = openAmt < 0 ? inr(Math.abs(openAmt)) : '-';
  const openDebit = openAmt > 0 ? inr(openAmt) : '-';
  const dueText = (r) => {
    if (r.isPaid) return 'Paid';
    if (r.dueDate && r.overdueBy > 0) return `${fmtDate(r.dueDate)} (${r.overdueBy}d ${t('overdue')})`;
    if (r.dueDate) return fmtDate(r.dueDate);
    return '-';
  };

  // The exact grid handed to the export helpers, so what downloads is what is on
  // screen rather than a second implementation that can drift from it.
  const grid = useMemo(() => ({
    headers: [t('date'), t('voucher'), t('srNo'), t('origInvNo'), t('paymentMode'), t('credit'), t('debit'), t('tdsParty'), t('balance'), t('dueOverdue')],
    rows: [
      ['-', t('openingBalance'), '-', '-', '-', openCredit, openDebit, '-', fmtBal(openAmt), '-'],
      ...rows.list.map((r) => [
        fmtDate(r.date) || '-', r.label, r.number || '-', r.origNo || '-', r.mode || '-',
        r.credit ? inr(r.credit) : '-', r.debit ? inr(r.debit) : '-',
        isClient && ['invoice', 'cash'].includes(r.docType) ? inr(r.tds || 0) : '-',
        fmtBal(r.balance),
        dueText(r),
      ]),
      ['-', t('closingBalance'), '-', '-', '-', '-', '-', '-', fmtBal(rows.closing), '-'],
    ],
  }), [rows, openingBalance]); // eslint-disable-line react-hooks/exhaustive-deps

  const fileBase = `statement-${String(party.name || 'party').replace(/[^a-zA-Z0-9]+/g, '-')}`;
  const docTitle = `${t('statement')} - ${party.name || ''}`;
  const exportGrid = {
    ...grid,
    pdfDocument: async () => {
      const [{ company }, { partyLedgerPdfDocument }] = await Promise.all([
        accountingApi.invoiceDefaults('invoice'),
        import('../../components/common/partyLedgerPdf'),
      ]);
      const today = isoDate(new Date());
      const lastDate = rows.list.at(-1)?.date || '';
      const end = rows.to || (range !== 'all' && range !== 'custom' ? (lastDate > today ? lastDate : today) : null);
      return partyLedgerPdfDocument({
        company: { ...company, name: company?.name || tenant?.name || '' },
        party: { ...party, ...partyDetails },
        from: rows.from, to: end, opening: openAmt, closing: rows.closing, totals,
        rows: rows.list.map((row) => ({ ...row, displayDate: row.date ? fmtDate(row.date) : '', dueText: dueText(row) })),
      }, tenant?.settings?.branding?.logo);
    },
  };
  const sel = { padding: '6px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 12.5 };
  const COL_WIDTHS = ['8.5%', '11.5%', '10%', '11%', '10%', '9.5%', '9.5%', '9%', '10.5%', '10.5%'];
  const cellLine = (i, right = false) => ({
    padding: '8px 8px',
    borderBottom: '1px solid var(--border)',
    borderRight: i < 8 ? '1px solid var(--border)' : 'none',
    textAlign: right ? 'right' : 'left',
    wordBreak: 'break-word',
    verticalAlign: 'middle',
  });

  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 16, marginBottom: 14 }}>
        <Tile
          label={isClient ? t('totalReceivable') : t('totalPayable')}
          value={inr(isClient ? totals.receivable : totals.payable)}
          color={(isClient ? totals.receivable : totals.payable) > 0 ? (isClient ? 'var(--green, #059669)' : 'var(--red, #DC2626)') : 'var(--text2)'}
        />
        <Tile label={t('overdueAmount')} value={inr(totals.overdue)}
          color={totals.overdue > 0 ? 'var(--red, #DC2626)' : 'var(--text2)'} />
        <Tile label={isClient ? t('totalInvoiced') : t('totalPurchaseAmt')} value={inr(isClient ? totals.invoiced : totals.purchased)} />
        <Tile label={isClient ? t('totalReceived') : t('totalPaidAmt')} value={inr(isClient ? totals.received : totals.paidOut)} />
      </div>

      <div className="flex items-center" style={{ gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
        <select style={sel} value={range} onChange={(e) => changeRange(e.target.value)}>
          <option value="all">{t('allTime')}</option>
          <option value="last365">{t('last365')}</option>
          <option value="thisMonth">{t('thisMonth')}</option>
          <option value="thisFy">{t('thisFy')}</option>
          <option value="custom">{t('customRange')}</option>
        </select>
        {range === 'custom' && <CustomRange value={custom} onChange={(dates) => setLedgerRange(range, dates)} t={t} />}
        <div style={{ marginLeft: 'auto' }}>
          <ExportButtons title={docTitle} grid={exportGrid} fileBase={fileBase} size="xs"
            labels={{ excel: 'Download Excel', pdf: 'Download PDF', print: `🖨 Print PDF` }} />
        </div>
      </div>

      <div style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, tableLayout: 'fixed' }}>
          <colgroup>
            {COL_WIDTHS.map((w, i) => <col key={i} style={{ width: w }} />)}
          </colgroup>
          <thead>
            <tr style={{ background: 'var(--surface2, #f8fafc)', color: 'var(--text2)', fontSize: 11.5, fontWeight: 700 }}>
              <th style={cellLine(0)}>{t('date')}</th>
              <th style={cellLine(1)}>{t('voucher')}</th>
              <th style={cellLine(2)}>{t('srNo')}</th>
              <th style={cellLine(3)}>{t('origInvNo')}</th>
              <th style={cellLine(4)}>{t('paymentMode')}</th>
              <th style={cellLine(5, true)}>{t('credit')}</th>
              <th style={cellLine(6, true)}>{t('debit')}</th>
              <th style={cellLine(7, true)}>{t('tdsParty')}</th>
              <th style={cellLine(8, true)}>{t('balance')}</th>
              <th style={cellLine(9)}>{t('dueOverdue')}</th>
            </tr>
          </thead>
          <tbody>
            <StatementRow bold muted cellLine={cellLine}
              cells={['-', t('openingBalance'), '-', '-', '-', openCredit, openDebit, '-', fmtBal(openAmt), '-']} />

            {!rows.list.length && (
              <tr>
                <td colSpan={10} style={{ padding: 26, textAlign: 'center', color: 'var(--text3)', fontSize: 13, borderBottom: '1px solid var(--border)' }}>
                  {t('empty')}
                </td>
              </tr>
            )}

            {rows.list.map((r) => {
              const target = txnTarget(r);
              return (
                <tr key={r.collectionName + r.id}
                  className={target ? 'party-ledger-link-row' : undefined}
                  onClick={target ? () => navigate(target, { state: returnState }) : undefined}>
                  <td style={{ ...cellLine(0), color: 'var(--text2)' }}>{fmtDate(r.date) || '-'}</td>
                  <td style={{ ...cellLine(1), fontWeight: 600 }}>{r.label}</td>
                  <td style={{ ...cellLine(2), color: 'var(--text2)' }}>
                    {target ? (
                      <Link to={target} state={returnState} aria-label={`Open ${r.label} ${r.number || ''}`.trim()}
                        onClick={(event) => event.stopPropagation()} style={{ color: 'var(--blue)', textDecoration: 'underline' }}>
                        {r.number || '-'}
                      </Link>
                    ) : (r.number || '-')}
                  </td>
                  <td style={{ ...cellLine(3), color: 'var(--text2)' }}>{r.origNo || '-'}</td>
                  <td style={{ ...cellLine(4), color: 'var(--text3)' }}>{r.mode || '-'}</td>
                  <td style={{ ...cellLine(5, true), fontWeight: r.credit ? 600 : 400, color: r.credit ? 'var(--green, #059669)' : 'var(--text3)' }}>
                    {r.credit ? inr(r.credit) : '-'}
                  </td>
                  <td style={{ ...cellLine(6, true), fontWeight: r.debit ? 600 : 400, color: r.debit ? undefined : 'var(--text3)' }}>
                    {r.debit ? inr(r.debit) : '-'}
                  </td>
                  <td style={{ ...cellLine(7, true), color: r.tds > 0 ? undefined : 'var(--text3)' }}>
                    {isClient && ['invoice', 'cash'].includes(r.docType) ? inr(r.tds || 0) : '-'}
                  </td>
                  <td style={{ ...cellLine(8, true), fontWeight: 700 }}>{fmtBal(r.balance)}</td>
                  <td style={{ ...cellLine(9), fontSize: 11.5 }}>
                    {r.isPaid ? (
                      <span style={{ color: 'var(--green, #059669)', fontWeight: 600 }}>Paid</span>
                    ) : r.dueDate && r.overdueBy > 0 ? (
                      <span style={{ color: 'var(--red, #DC2626)' }}>{fmtDate(r.dueDate)} · {r.overdueBy}d {t('overdue')}</span>
                    ) : r.dueDate ? (
                      <span style={{ color: 'var(--text3)' }}>{fmtDate(r.dueDate)}</span>
                    ) : (
                      <span style={{ color: 'var(--text3)' }}>-</span>
                    )}
                  </td>
                </tr>
              );
            })}

            <StatementRow bold cellLine={cellLine}
              cells={['-', t('closingBalance'), '-', '-', '-', '-', '-', '-', fmtBal(rows.closing), '-']} />
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Opening / Closing lines, rendered from the same plain arrays the export grid
// uses so the two cannot drift apart.
function StatementRow({ cells, bold, muted, cellLine }) {
  return (
    <tr style={{
      fontWeight: bold ? 700 : 400,
      background: muted ? 'var(--surface2, #f8fafc)' : undefined,
    }}>
      {cells.map((c, i) => (
        <td key={i} style={cellLine(i, i >= 5 && i <= 7)}>{c}</td>
      ))}
    </tr>
  );
}

/* ───────────────────────────── Item wise ─────────────────────────────── */

function ItemsTab({ party, t }) {
  const [range, setRange] = useState('last365');
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [data, setData] = useState(null);

  // Fetched per range rather than filtered client-side: the totals have to be
  // aggregated over the documents in that window, and doing it on the server
  // keeps this report agreeing with every other figure on the page.
  // `t` is a fresh reference each render (useT) and must never be a dependency.
  useEffect(() => {
    let cancelled = false;
    setData(null);
    const params = {};
    if (range === 'last365') { const d = new Date(); d.setDate(d.getDate() - 365); params.from = isoDate(d); }
    else if (range === 'thisMonth') { const d = new Date(); params.from = isoDate(new Date(d.getFullYear(), d.getMonth(), 1)); }
    else if (range === 'thisFy') params.from = fyStartDate();
    else if (range === 'custom') {
      if (custom.from) params.from = custom.from;
      if (custom.to) params.to = custom.to;
    }
    accountingApi.partyItems(party.id, params)
      .then((r) => { if (!cancelled) setData(r); })
      .catch(() => { if (!cancelled) setData({ items: [], totals: {} }); });
    return () => { cancelled = true; };
  }, [party.id, range, custom.from, custom.to]);

  const qty = (n, unit) => (n ? `${n} ${unit || 'PCS'}` : '-');
  const amt = (n) => (n ? inr(n) : '-');

  const grid = useMemo(() => ({
    headers: [t('itemName'), t('itemCode'), t('salesQty'), t('salesAmount'), t('purchaseQty'), t('purchaseAmount')],
    rows: [
      ...((data && data.items) || []).map((r) => [
        r.name, r.sku || '-',
        qty(r.salesQty, r.unit), amt(r.salesAmount),
        qty(r.purchaseQty, r.unit), amt(r.purchaseAmount),
      ]),
      ...(data && data.items && data.items.length ? [[
        t('total'), '',
        qty(data.totals.salesQty, ''), amt(data.totals.salesAmount),
        qty(data.totals.purchaseQty, ''), amt(data.totals.purchaseAmount),
      ]] : []),
    ],
  }), [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const fileBase = `items-${String(party.name || 'party').replace(/[^a-zA-Z0-9]+/g, '-')}`;
  const docTitle = `${t('tabItems')} - ${party.name || ''}`;
  const sel = { padding: '6px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 12.5 };
  const COLS = 'minmax(150px, 1.6fr) 110px 110px 120px 120px 130px';

  return (
    <div>
      <div className="flex items-center" style={{ gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        <select style={sel} value={range} onChange={(e) => pickRange(e.target.value, setRange, custom, setCustom)}>
          <option value="last365">{t('last365')}</option>
          <option value="thisMonth">{t('thisMonth')}</option>
          <option value="thisFy">{t('thisFy')}</option>
          <option value="all">{t('allTime')}</option>
          <option value="custom">{t('customRange')}</option>
        </select>
        {range === 'custom' && <CustomRange value={custom} onChange={setCustom} t={t} />}
        <div style={{ marginLeft: 'auto' }}>
          <ExportButtons title={docTitle} grid={grid} fileBase={fileBase} size="xs"
            labels={{ excel: 'Excel', print: `🖨 ${t('print')}` }} />
        </div>
      </div>

      {!data && <div style={{ color: 'var(--text3)', fontSize: 13, padding: 20 }}>{t('loading')}</div>}
      {data && !data.items.length && <div style={{ color: 'var(--text3)', fontSize: 13, padding: 20 }}>{t('noItems')}</div>}

      {data && !!data.items.length && (
        <div style={{ overflowX: 'auto' }}>
          <div style={{ minWidth: 760 }}>
            <div style={{ display: 'grid', gridTemplateColumns: COLS, gap: 8, padding: '9px 10px', fontSize: 11, textTransform: 'uppercase', color: 'var(--text3)', fontWeight: 700, borderBottom: '1px solid var(--border)' }}>
              <div>{t('itemName')}</div><div>{t('itemCode')}</div>
              <div style={{ textAlign: 'right' }}>{t('salesQty')}</div>
              <div style={{ textAlign: 'right' }}>{t('salesAmount')}</div>
              <div style={{ textAlign: 'right' }}>{t('purchaseQty')}</div>
              <div style={{ textAlign: 'right' }}>{t('purchaseAmount')}</div>
            </div>

            {data.items.map((r, i) => (
              <div key={(r.itemId || r.name) + i} style={{ display: 'grid', gridTemplateColumns: COLS, gap: 8, padding: '9px 10px', borderBottom: '1px solid var(--border)', fontSize: 12.5, alignItems: 'center' }}>
                <div style={{ fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {r.name}
                  {r.lastDate && <span style={{ display: 'block', fontSize: 11, fontWeight: 400, color: 'var(--text3)' }}>{t('lastOn')} {fmtDate(r.lastDate)}</span>}
                </div>
                <div style={{ color: 'var(--text2)' }}>{r.sku || '-'}</div>
                <div style={{ textAlign: 'right' }}>{qty(r.salesQty, r.unit)}</div>
                <div style={{ textAlign: 'right', fontWeight: r.salesAmount ? 700 : 400 }}>{amt(r.salesAmount)}</div>
                <div style={{ textAlign: 'right', color: 'var(--text2)' }}>{qty(r.purchaseQty, r.unit)}</div>
                <div style={{ textAlign: 'right', fontWeight: r.purchaseAmount ? 700 : 400, color: r.purchaseAmount ? 'var(--amber, #B45309)' : undefined }}>{amt(r.purchaseAmount)}</div>
              </div>
            ))}

            <div style={{ display: 'grid', gridTemplateColumns: COLS, gap: 8, padding: '10px', fontSize: 13, fontWeight: 800 }}>
              <div style={{ gridColumn: '1 / 3' }}>{t('total')}</div>
              <div style={{ textAlign: 'right' }}>{data.totals.salesQty || '-'}</div>
              <div style={{ textAlign: 'right' }}>{amt(data.totals.salesAmount)}</div>
              <div style={{ textAlign: 'right' }}>{data.totals.purchaseQty || '-'}</div>
              <div style={{ textAlign: 'right' }}>{amt(data.totals.purchaseAmount)}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ──────────────────────── Add customer / supplier ─────────────────────── */

const BLANK_BANK = { holderName: '', accountNumber: '', ifsc: '', bankName: '', branch: '' };

// One delivery address. `id` is only for React keys and for the server to keep
// rows apart; the address itself is what matters.
const blankShipAddr = () => ({
  id: `sa${Math.random().toString(36).slice(2, 9)}`,
  label: '', address: '', contactName: '', phone: '', isDefault: false,
});

const blankPartyForm = (type) => ({
  name: '', phone: '', altPhone: '', email: '',
  openingBalance: '', openingBalanceType: 'to_collect',
  gstNo: '', pan: '',
  partyType: type,
  accountGroup: type === 'vendor' ? 'sundry_creditors' : 'sundry_debtors',
  category: '',
  billingAddress: '', shippingAddress: '', shippingSameAsBilling: true,
  shippingAddresses: [],
  creditPeriodDays: '', creditLimit: '',
  contactPersonName: '', dateOfBirth: '',
  bankAccounts: [],
  customFields: [],
});

function Section({ title, children, right }) {
  return (
    <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, marginTop: 16 }}>
      <div className="flex items-center justify-between" style={{ marginBottom: 10 }}>
        <h4 style={{ fontSize: 13, fontWeight: 700, margin: 0, color: 'var(--text2)' }}>{title}</h4>
        {right}
      </div>
      {children}
    </div>
  );
}

const gridCols = (min = 200) => ({ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(${min}px, 1fr))`, gap: 12 });

/* ───────────────────────── Record a payment ──────────────────────────── */

// Money arriving against a PARTY rather than one invoice — which is how it
// actually arrives. Shows exactly which bills the amount will clear before it
// is saved, because an allocation the user cannot see is one they cannot check.
/**
 * Payment In / Payment Out from a party's own page.
 *
 * This used to carry its own, smaller form: an amount, a mode and a single
 * invoice picker. It now shows the SAME form as the Payment In screen — the
 * voucher number, the settlement discount, the bill-by-bill split and the
 * per-bill TDS — because two forms for one job drift apart, and the one that
 * gets the attention is never the one you happen to be looking at.
 *
 * The party is fixed here, so its picker is hidden and its bills load
 * straight away.
 */
function PartyPaymentModal({ party, isClient, onClose, onDone }) {
  return (
    <div
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 250, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 16, overflowY: 'auto' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="card" style={{ width: 980, maxWidth: '100%', margin: '24px 0', padding: 18 }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 14, gap: 10 }}>
          <h3 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>
            {isClient ? 'Payment In' : 'Payment Out'}
            <span style={{ color: 'var(--text3)', fontWeight: 400, fontSize: 13 }}>
              {' \u00b7 '}{party.name}
            </span>
          </h3>
          <button type="button" className="btn btn-xs btn-ghost" onClick={onClose}>\u2715</button>
        </div>

        <PaymentForm
          direction={isClient ? 'in' : 'out'}
          lockedParty={party}
          embedded
          onCancel={onClose}
          onSaved={onDone}
        />
      </div>
    </div>
  );
}

export function PartyFormModal({ type, t, onClose, onCreated, party: editing }) {
  const isEdit = !!editing;
  const [form, setForm] = useState(() => (editing
    ? {
      ...blankPartyForm(editing.type === 'vendor' ? 'vendor' : 'client'),
      name: editing.name || '', phone: editing.phone || '', altPhone: editing.altPhone || '',
      email: editing.email || '',
      openingBalance: editing.openingBalance != null ? String(editing.openingBalance) : '',
      openingBalanceType: editing.openingBalanceType || 'to_collect',
      gstNo: editing.gstNo || '', pan: editing.pan || '',
      partyType: editing.type === 'vendor' ? 'vendor' : 'client',
      accountGroup: editing.accountGroup || (editing.type === 'vendor' ? 'sundry_creditors' : 'sundry_debtors'),
      category: editing.category || '',
      billingAddress: editing.billingAddress || editing.address || '',
      shippingAddress: editing.shippingAddress || '',
      // Only "same as billing" when they genuinely match — otherwise editing
      // would tick the box and overwrite a real shipping address on save.
      shippingSameAsBilling: !editing.shippingAddress
        || editing.shippingAddress === (editing.billingAddress || editing.address),
      // Parties saved before this existed have one address in `shippingAddress`
      // and no list; it becomes the first row so nothing is lost on the next save.
      shippingAddresses: Array.isArray(editing.shippingAddresses) && editing.shippingAddresses.length
        ? editing.shippingAddresses.map((a, i) => ({ ...blankShipAddr(), ...a, isDefault: a.isDefault || (i === 0 && !editing.shippingAddresses.some((x) => x.isDefault)) }))
        : (editing.shippingAddress && editing.shippingAddress !== (editing.billingAddress || editing.address)
          ? [{ ...blankShipAddr(), address: editing.shippingAddress, isDefault: true }]
          : []),
      creditPeriodDays: editing.creditPeriodDays ?? '',
      creditLimit: editing.creditLimit ?? '',
      contactPersonName: editing.contactPersonName || '',
      dateOfBirth: editing.dateOfBirth || '',
      bankAccounts: Array.isArray(editing.bankAccounts) ? editing.bankAccounts : [],
      customFields: Array.isArray(editing.customFields) ? editing.customFields : [],
    }
    : blankPartyForm(type)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [gstBusy, setGstBusy] = useState(false);
  const [gstNote, setGstNote] = useState(null);
  const [states, setStates] = useState([]);
  const [groups, setGroups] = useState([]);

  // Reuse the invoice module's GST state list rather than duplicating it here.
  // There is no GSTIN lookup service wired up, so instead of a "Get Details"
  // button that can't fetch anything, the state encoded in the GSTIN's first two
  // digits is shown as live confirmation that the number was typed correctly.
  useEffect(() => {
    accountingApi.invoiceDefaults('invoice')
      .then((d) => setStates(d?.states || []))
      .catch(() => setStates([]));
    accountingApi.partyGroups()
      .then((g) => setGroups(Array.isArray(g) ? g : []))
      .catch(() => setGroups([]));
  }, []);
  const stateMap = useMemo(() => Object.fromEntries(states.map((s) => [s.code, s.name])), [states]);
  const gstState = stateMap[String(form.gstNo || '').slice(0, 2)] || null;

  const isClient = form.partyType === 'client';
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  // Pull the party's details from their GSTIN. Only fills fields that are still
  // EMPTY — a lookup must never overwrite something the user typed, and on an
  // edit it must not quietly replace details they corrected by hand.
  const fetchGstin = async () => {
    setGstBusy(true); setGstNote(null);
    try {
      const r = await accountingApi.gstinLookup(form.gstNo.trim().toUpperCase());
      const d = r.data || {};
      if (r.ok && d._matched === false) {
        // The provider answered, but nothing in its payload looked like a name
        // or an address. Say so and name the fields it DID send — a silent
        // "success" with an empty form is the most confusing outcome possible,
        // and those key names are exactly what's needed to fix the mapping.
        setGstNote({
          ok: false,
          text: `Provider replied but sent no recognisable name or address. Fields received: ${(d._keys || []).join(', ') || 'none'}`,
        });
      } else if (r.ok) {
        setForm((f) => ({
          ...f,
          name: f.name.trim() || d.tradeName || d.legalName || '',
          billingAddress: f.billingAddress.trim() || d.address || '',
          pan: f.pan.trim() || (form.gstNo.slice(2, 12) || ''),
        }));
        setGstNote({
          ok: true,
          text: `${d.tradeName || d.legalName || 'Found'}`
            + (d.status ? ` · ${d.status}` : '')
            + (d.registrationType ? ` · ${d.registrationType}` : '')
            + (d._unmapped && d._unmapped.length ? ` · unused fields: ${d._unmapped.join(', ')}` : ''),
        });
      } else if (!r.configured) {
        // Not an error the user caused — say what's missing and move on.
        setGstNote({ ok: false, text: 'Auto-fetch is not set up yet — enter the details below.' });
      } else {
        setGstNote({ ok: false, text: r.error || 'Could not fetch details.' });
      }
      // The PAN sits inside the GSTIN whether or not a provider answered.
      if (r.valid) setForm((f) => ({ ...f, pan: f.pan.trim() || form.gstNo.slice(2, 12) }));
    } catch (e) {
      setGstNote({ ok: false, text: describeError(e, 'Could not fetch details.') });
    } finally { setGstBusy(false); }
  };

  const setBank = (i, k, v) => setForm((f) => ({
    ...f, bankAccounts: f.bankAccounts.map((b, idx) => (idx === i ? { ...b, [k]: v } : b)),
  }));
  const setCustom = (i, k, v) => setForm((f) => ({
    ...f, customFields: f.customFields.map((c, idx) => (idx === i ? { ...c, [k]: v } : c)),
  }));

  const setShipAddr = (i, k, v) => setForm((f) => ({
    ...f, shippingAddresses: f.shippingAddresses.map((a, idx) => (idx === i ? { ...a, [k]: v } : a)),
  }));
  const addShipAddr = () => setForm((f) => ({
    ...f,
    shippingSameAsBilling: false,
    shippingAddresses: [...f.shippingAddresses, { ...blankShipAddr(), isDefault: !f.shippingAddresses.length }],
  }));
  const removeShipAddr = (i) => setForm((f) => {
    const rest = f.shippingAddresses.filter((_, idx) => idx !== i);
    // Removing the default promotes the first one left — a list with no default
    // would leave new invoices with no address to prefill.
    if (rest.length && !rest.some((a) => a.isDefault)) rest[0] = { ...rest[0], isDefault: true };
    return { ...f, shippingAddresses: rest };
  });
  const makeDefaultShipAddr = (i) => setForm((f) => ({
    ...f, shippingAddresses: f.shippingAddresses.map((a, idx) => ({ ...a, isDefault: idx === i })),
  }));

  const build = () => {
    const billing = form.billingAddress.trim();
    // Rows the user opened but never typed an address into are not addresses.
    const addrs = form.shippingSameAsBilling
      ? []
      : form.shippingAddresses.filter((a) => a.address.trim());
    const defaultAddr = (addrs.find((a) => a.isDefault) || addrs[0] || {}).address || '';
    // `shippingAddress` keeps holding the DEFAULT one, because the invoice form,
    // the printed document and every report read that single field.
    const shipping = form.shippingSameAsBilling ? billing : defaultAddr.trim();
    return {
      partyType: form.partyType, // decides clients vs vendors, server-side
      name: form.name.trim(),
      phone: form.phone.trim(),
      altPhone: form.altPhone.trim(),
      email: form.email.trim(),
      openingBalance: round2(Number(form.openingBalance) || 0),
      openingBalanceType: form.openingBalanceType,
      gstNo: form.gstNo.trim().toUpperCase(),
      gstState: gstState || null,
      pan: form.pan.trim().toUpperCase(),
      accountGroup: form.accountGroup,
      category: form.category.trim(),
      // `address` stays the canonical single-line field the invoice form, the
      // party list and every existing screen already read — billingAddress is
      // the new explicit name, kept in sync so nothing downstream breaks.
      address: billing,
      billingAddress: billing,
      shippingAddress: shipping,
      shippingAddresses: addrs.map((a) => ({
        id: a.id, label: a.label.trim(), address: a.address.trim(),
        contactName: (a.contactName || '').trim(), phone: (a.phone || '').trim(),
        isDefault: !!a.isDefault,
      })),
      shippingSameAsBilling: !!form.shippingSameAsBilling,
      creditPeriodDays: form.creditPeriodDays === '' ? null : Number(form.creditPeriodDays),
      creditLimit: form.creditLimit === '' ? null : round2(Number(form.creditLimit) || 0),
      contactPersonName: form.contactPersonName.trim(),
      dateOfBirth: form.dateOfBirth || null,
      // Drop rows the user opened but never filled in.
      bankAccounts: form.bankAccounts.filter((b) => b.accountNumber.trim() || b.bankName.trim()),
      customFields: form.customFields.filter((c) => c.name.trim()),
      // status / createdAt / createdBy are stamped server-side.
    };
  };

  const save = async (andNew) => {
    if (!form.name.trim()) { setError(t('nameReq')); return; }
    setSaving(true);
    setError('');
    try {
      const created = isEdit
        ? await accountingApi.updateParty(editing.id, form.partyType, build())
        : await accountingApi.createParty(build());
      if (created && created.groupChangeBlocked) showToast(created.groupChangeBlocked, 'error');
      if (andNew) {
        showToast('✅ ' + t('savedNew'), 'success');
        setForm(blankPartyForm(form.partyType));
      } else {
        showToast('✅ ' + (isEdit ? t('partySaved') : (isClient ? t('addCustomer') : t('addSupplier'))), 'success');
        onCreated(created, form.partyType);
      }
    } catch (err) {
      const msg = describeError(err, t('failed'));
      setError(msg);
      showToast(msg, 'error');
    } finally { setSaving(false); }
  };

  const lbl = { fontSize: 11.5, color: 'var(--text3)', fontWeight: 600, display: 'block', marginBottom: 4 };

  return (
    <div style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', zIndex: 1000, padding: '40px 16px 24px', overflowY: 'auto' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="card" onSubmit={(e) => { e.preventDefault(); save(false); }}
        onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 1000, padding: 0, maxHeight: 'calc(100vh - 80px)', overflowY: 'auto', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.35)' }}>

        {/* Sticky header with the actions, like the reference screen */}
        <div className="flex items-center justify-between"
          style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', position: 'sticky', top: 0, background: 'var(--surface)', zIndex: 2, flexWrap: 'wrap', gap: 8 }}>
          <div className="flex items-center" style={{ gap: 10 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} style={{ padding: '2px 8px' }}>←</button>
            <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>{isEdit ? t('editParty') : t('createParty')}</h3>
          </div>
          <div className="flex" style={{ gap: 8 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>{t('cancel')}</button>
            {!isEdit && (
              <button type="button" className="btn btn-sm" onClick={() => save(true)} disabled={saving}
                style={{ border: '1px solid var(--border)' }}>{t('saveAndNew')}</button>
            )}
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>{saving ? t('adding') : t('save')}</button>
          </div>
        </div>

        <div style={{ padding: 16 }}>
          {error && (
            <div style={{ color: 'var(--red)', background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.3)', borderRadius: 8, padding: '8px 12px', fontSize: 12.5, marginBottom: 12 }}>
              {error}
            </div>
          )}
          {/* ── General Details ── */}
          <h4 style={{ fontSize: 13, fontWeight: 700, margin: '0 0 10px', color: 'var(--text2)' }}>{t('generalDetails')}</h4>
          <div style={gridCols()}>
            <div>
              <label style={lbl}>{t('partyName')} *</label>
              <input className="input" autoFocus value={form.name} onChange={(e) => set('name', e.target.value)}
                placeholder={isClient ? 'e.g. Sharma Traders' : 'e.g. Jain Paper House'} />
            </div>
            <div>
              <label style={lbl}>{t('mobile')}</label>
              <input className="input" value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="e.g. 98765 43210" />
            </div>
            <div>
              <label style={lbl}>{t('altMobile')}</label>
              <input className="input" value={form.altPhone} onChange={(e) => set('altPhone', e.target.value)}
                placeholder="e.g. 98765 43211" />
            </div>
            <div>
              <label style={lbl}>{t('email')}</label>
              <input className="input" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} placeholder="name@company.com" />
            </div>
            <div>
              <label style={lbl}>{t('openingBalance')}</label>
              <div className="flex" style={{ gap: 6 }}>
                <input className="input" type="number" step="0.01" style={{ flex: 1, minWidth: 0 }} value={form.openingBalance}
                  onChange={(e) => set('openingBalance', e.target.value)} placeholder="0" />
                <select className="input" style={{ width: 120 }} value={form.openingBalanceType} onChange={(e) => set('openingBalanceType', e.target.value)}>
                  <option value="to_collect">{t('toCollect')}</option>
                  <option value="to_pay">{t('toPay')}</option>
                </select>
              </div>
            </div>
            <div>
              <label style={lbl}>{t('gstin')}</label>
              <div className="flex" style={{ gap: 6 }}>
                <input className="input" style={{ flex: 1, minWidth: 0 }} value={form.gstNo}
                  onChange={(e) => set('gstNo', e.target.value.toUpperCase())} placeholder="ex. 29XXXXXXXXXXXZX" />
                <button type="button" className="btn btn-sm" style={{ border: '1px solid var(--border)', whiteSpace: 'nowrap' }}
                  onClick={fetchGstin} disabled={gstBusy || form.gstNo.length !== 15}>
                  {gstBusy ? t('fetching') : t('getDetails')}
                </button>
              </div>
              {gstState && <div style={{ fontSize: 11, color: 'var(--green, #059669)', marginTop: 3 }}>✓ {t('stateFromGst')}: {gstState}</div>}
              {gstNote && (
                <div style={{ fontSize: 11, marginTop: 3, color: gstNote.ok ? 'var(--green, #059669)' : 'var(--amber, #B45309)' }}>
                  {gstNote.text}
                </div>
              )}
            </div>
            <div>
              <label style={lbl}>{t('panNumber')}</label>
              <input className="input" value={form.pan} onChange={(e) => set('pan', e.target.value.toUpperCase())} placeholder="e.g. AABCU9603R" />
            </div>
            <div>
              <label style={lbl}>{t('partyType')} *</label>
              <select className="input" value={form.partyType} onChange={(e) => {
                const nextType = e.target.value;
                setForm((f) => ({
                  ...f,
                  partyType: nextType,
                  // Only re-default the group if it is still the other type's
                  // default — never clobber a deliberate choice.
                  accountGroup: (f.accountGroup === 'sundry_debtors' || f.accountGroup === 'sundry_creditors')
                    ? (nextType === 'vendor' ? 'sundry_creditors' : 'sundry_debtors')
                    : f.accountGroup,
                }));
              }}>
                <option value="client">{t('customer')}</option>
                <option value="vendor">{t('supplier')}</option>
              </select>
            </div>
            <div>
              <label style={lbl}>{t('accountGroup')} *</label>
              <select className="input" value={form.accountGroup} onChange={(e) => set('accountGroup', e.target.value)}>
                {groups
                  .filter((g) => g.for === 'both' || g.for === form.partyType)
                  .map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
              </select>
              <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 3 }}>{t('groupHint')}</div>
            </div>
            <div>
              <label style={lbl}>{t('category')}</label>
              <input className="input" value={form.category} onChange={(e) => set('category', e.target.value)} placeholder={t('categoryHint')} />
            </div>
          </div>

          {/* ── Address ── */}
          <Section title={t('addressSec')}>
            <div style={gridCols(260)}>
              <div>
                <label style={lbl}>{t('billingAddress')}</label>
                <textarea className="input" rows={3} value={form.billingAddress}
                  onChange={(e) => set('billingAddress', e.target.value)} placeholder="Street, city, PIN" />
              </div>
              <div>
                <div className="flex items-center justify-between" style={{ marginBottom: 4 }}>
                  <label style={{ ...lbl, marginBottom: 0 }}>{t('shippingAddresses')}</label>
                  <label style={{ fontSize: 11.5, color: 'var(--text2)', display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                    <input type="checkbox" checked={form.shippingSameAsBilling}
                      onChange={(e) => {
                        const same = e.target.checked;
                        // Unticking with nothing in the list opens one row, so
                        // there is somewhere to type instead of an empty panel.
                        setForm((f) => ({
                          ...f,
                          shippingSameAsBilling: same,
                          shippingAddresses: same || f.shippingAddresses.length
                            ? f.shippingAddresses
                            : [{ ...blankShipAddr(), isDefault: true }],
                        }));
                      }} />
                    {t('sameAsBilling')}
                  </label>
                </div>
                {form.shippingSameAsBilling ? (
                  <textarea className="input" rows={3} value={form.billingAddress} disabled
                    placeholder="Street, city, PIN" style={{ opacity: .6 }} />
                ) : (
                  <div data-testid="ship-addr-list">
                    {form.shippingAddresses.map((a, i) => (
                      <div key={a.id} data-testid="ship-addr" className="card"
                        style={{ padding: 10, marginBottom: 8, background: 'var(--surface2)' }}>
                        <div className="flex" style={{ gap: 6, alignItems: 'center', marginBottom: 6 }}>
                          <input className="input" style={{ flex: 1, minWidth: 0 }} value={a.label}
                            placeholder={t('addrLabelHint')}
                            onChange={(e) => setShipAddr(i, 'label', e.target.value)} />
                          <label style={{ fontSize: 11.5, color: 'var(--text2)', display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                            <input type="radio" name="defaultShipAddr" checked={!!a.isDefault}
                              onChange={() => makeDefaultShipAddr(i)} />
                            {t('setDefault')}
                          </label>
                          <button type="button" className="btn btn-ghost btn-xs" style={{ color: 'var(--red)' }}
                            title="Remove this address" onClick={() => removeShipAddr(i)}>×</button>
                        </div>
                        <textarea className="input" rows={2} value={a.address} placeholder="Street, city, PIN"
                          onChange={(e) => setShipAddr(i, 'address', e.target.value)} />
                        <div className="flex" style={{ gap: 6, marginTop: 6 }}>
                          <input className="input" style={{ flex: 1, minWidth: 0 }} value={a.contactName}
                            placeholder={t('contactName')} onChange={(e) => setShipAddr(i, 'contactName', e.target.value)} />
                          <input className="input" style={{ flex: 1, minWidth: 0 }} value={a.phone}
                            placeholder={t('phone')} onChange={(e) => setShipAddr(i, 'phone', e.target.value)} />
                        </div>
                      </div>
                    ))}
                    <button type="button" className="btn btn-ghost btn-sm" onClick={addShipAddr}>{t('addAddress')}</button>
                    <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 4 }}>{t('defaultAddrHint')}</div>
                  </div>
                )}
              </div>
            </div>
            <div style={{ ...gridCols(), marginTop: 12 }}>
              <div>
                <label style={lbl}>{t('creditPeriod')}</label>
                <div className="flex" style={{ gap: 6, alignItems: 'center' }}>
                  <input className="input" type="number" min="0" style={{ flex: 1, minWidth: 0 }} value={form.creditPeriodDays}
                    onChange={(e) => set('creditPeriodDays', e.target.value)} placeholder="30" />
                  <span style={{ fontSize: 12, color: 'var(--text3)' }}>{t('days')}</span>
                </div>
              </div>
              <div>
                <label style={lbl}>{t('creditLimit')}</label>
                <input className="input" type="number" step="0.01" min="0" value={form.creditLimit}
                  onChange={(e) => set('creditLimit', e.target.value)} placeholder="₹ 0" />
              </div>
            </div>
          </Section>

          {/* ── Contact Person ── */}
          <Section title={t('contactSec')}>
            <div style={gridCols()}>
              <div>
                <label style={lbl}>{t('contactName')}</label>
                <input className="input" value={form.contactPersonName}
                  onChange={(e) => set('contactPersonName', e.target.value)} placeholder="e.g. Rahul Mehta" />
              </div>
              <div>
                <label style={lbl}>{t('dob')}</label>
                <input className="input" type="date" value={form.dateOfBirth} onChange={(e) => set('dateOfBirth', e.target.value)} />
              </div>
            </div>
          </Section>

          {/* ── Bank accounts ── */}
          <Section title={t('bankSec')}
            right={<button type="button" className="btn btn-xs btn-ghost"
              onClick={() => setForm((f) => ({ ...f, bankAccounts: [...f.bankAccounts, { ...BLANK_BANK }] }))}>{t('addBank')}</button>}>
            {!form.bankAccounts.length && (
              <div style={{ textAlign: 'center', padding: '18px 10px', color: 'var(--text3)', fontSize: 12.5 }}>
                🏦 {t('bankHint')}
              </div>
            )}
            {form.bankAccounts.map((b, i) => (
              <div key={i} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 12, marginBottom: 10 }}>
                <div style={gridCols(170)}>
                  <div><label style={lbl}>{t('holderName')}</label>
                    <input className="input" value={b.holderName} onChange={(e) => setBank(i, 'holderName', e.target.value)} /></div>
                  <div><label style={lbl}>{t('accountNumber')}</label>
                    <input className="input" value={b.accountNumber} onChange={(e) => setBank(i, 'accountNumber', e.target.value)} /></div>
                  <div><label style={lbl}>{t('ifsc')}</label>
                    <input className="input" value={b.ifsc} onChange={(e) => setBank(i, 'ifsc', e.target.value.toUpperCase())} /></div>
                  <div><label style={lbl}>{t('bankName')}</label>
                    <input className="input" value={b.bankName} onChange={(e) => setBank(i, 'bankName', e.target.value)} /></div>
                  <div><label style={lbl}>{t('branch')}</label>
                    <input className="input" value={b.branch} onChange={(e) => setBank(i, 'branch', e.target.value)} /></div>
                </div>
                <button type="button" className="btn btn-xs btn-ghost" style={{ marginTop: 8, color: 'var(--red)' }}
                  onClick={() => setForm((f) => ({ ...f, bankAccounts: f.bankAccounts.filter((_, idx) => idx !== i) }))}>
                 <Icon name="Trash2" />  {t('remove')}
                </button>
              </div>
            ))}
          </Section>

          {/* ── Custom fields ── */}
          <Section title={t('customSec')}
            right={<button type="button" className="btn btn-xs btn-ghost"
              onClick={() => setForm((f) => ({ ...f, customFields: [...f.customFields, { name: '', value: '' }] }))}>{t('addCustom')}</button>}>
            {!form.customFields.length && (
              <div style={{ textAlign: 'center', padding: '18px 10px', color: 'var(--text3)', fontSize: 12.5 }}>
                {t('customHint')}
              </div>
            )}
            {form.customFields.map((c, i) => (
              <div key={i} className="flex" style={{ gap: 8, marginBottom: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 180px' }}>
                  <label style={lbl}>{t('fieldName')}</label>
                  <input className="input" value={c.name} onChange={(e) => setCustom(i, 'name', e.target.value)} placeholder="e.g. Referred By" />
                </div>
                <div style={{ flex: '1 1 180px' }}>
                  <label style={lbl}>{t('fieldValue')}</label>
                  <input className="input" value={c.value} onChange={(e) => setCustom(i, 'value', e.target.value)} />
                </div>
                <button type="button" className="btn btn-xs btn-ghost" style={{ color: 'var(--red)' }}
                  onClick={() => setForm((f) => ({ ...f, customFields: f.customFields.filter((_, idx) => idx !== i) }))}>🗑</button>
              </div>
            ))}
          </Section>

          {error && <div style={{ color: 'var(--red)', fontSize: 12.5, marginTop: 12 }}>{error}</div>}
        </div>
      </form>
    </div>
  );
}

function PartyCreditOrReturnModal({ partyName, invoices, mode, onClose, onSaved }) {
  const isReturn = mode === 'sales_return';
  const [selectedId, setSelectedId] = useState(invoices[0]?.id || '');
  const [loadingInv, setLoadingInv] = useState(false);
  const [returnItems, setReturnItems] = useState([]);
  const [amount, setAmount] = useState(() => {
    const first = invoices[0];
    return first ? String(Math.max(0, Number(first.unpaid ?? first.amount ?? 0))) : '';
  });
  const [reason, setReason] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!selectedId) {
      setReturnItems([]);
      return;
    }
    const row = invoices.find((inv) => inv.id === selectedId);
    if (!isReturn) {
      if (row) setAmount(String(Math.max(0, Number(row.unpaid ?? row.amount ?? 0))));
      return;
    }
    let cancelled = false;
    setLoadingInv(true);
    setError('');
    dbApi.get('invoices', selectedId)
      .then((inv) => {
        if (cancelled) return;
        const rows = Array.isArray(inv?.items) ? inv.items : [];
        setReturnItems(rows.map((it) => ({
          itemId: it.itemId || '',
          sku: it.sku || '',
          name: it.name || 'Item',
          hsn: it.hsn || '',
          unit: it.unit || 'PCS',
          billedQty: Number(it.qty || 1),
          returnQty: 0,
          rate: Number(it.rate ?? it.price ?? 0),
          gstRate: Number(it.gstRate ?? it.taxRate ?? 0),
        })));
      })
      .catch((e) => {
        if (!cancelled) {
          setReturnItems([]);
          setError(describeError(e, 'Failed to load invoice items'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingInv(false);
      });
    return () => { cancelled = true; };
  }, [selectedId, isReturn]); // eslint-disable-line react-hooks/exhaustive-deps

  const computed = useMemo(() => {
    let sub = 0;
    let tax = 0;
    for (const it of returnItems) {
      const q = Number(it.returnQty) || 0;
      if (q <= 0) continue;
      const lineSub = q * (Number(it.rate) || 0);
      sub += lineSub;
      tax += lineSub * ((Number(it.gstRate) || 0) / 100);
    }
    return {
      sub: Math.round(sub * 100) / 100,
      tax: Math.round(tax * 100) / 100,
      total: Math.round((sub + tax) * 100) / 100,
    };
  }, [returnItems]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedId) {
      setError('Please select a sales invoice or cash bill.');
      return;
    }
    setError('');
    if (isReturn) {
      const chosen = returnItems
        .filter((it) => Number(it.returnQty) > 0)
        .map((it) => {
          const q = Number(it.returnQty);
          const lineSub = Math.round(q * it.rate * 100) / 100;
          const lineTax = Math.round(lineSub * (it.gstRate / 100) * 100) / 100;
          return {
            itemId: it.itemId || undefined,
            sku: it.sku || undefined,
            name: it.name,
            hsn: it.hsn || undefined,
            unit: it.unit || 'PCS',
            qty: q,
            rate: it.rate,
            gstRate: it.gstRate,
            taxAmount: lineTax,
            amount: Math.round((lineSub + lineTax) * 100) / 100,
          };
        });
      if (!chosen.length || computed.total <= 0) {
        setError('Enter return quantity for at least one item.');
        return;
      }
      setSaving(true);
      try {
        await accountingApi.creditNote({
          invoiceId: selectedId,
          kind: 'sales_return',
          items: chosen,
          total: computed.total,
          reason: reason.trim() || 'Sales return',
          date,
        });
        showToast('Sales Return recorded');
        onSaved();
      } catch (err) {
        setError(describeError(err, 'Failed to record sales return'));
      } finally {
        setSaving(false);
      }
    } else {
      const amt = Number(amount);
      if (!amt || amt <= 0) {
        setError('Enter a valid credit amount.');
        return;
      }
      setSaving(true);
      try {
        await accountingApi.creditNote({
          invoiceId: selectedId,
          kind: 'credit_note',
          total: amt,
          reason: reason.trim() || 'Credit note',
          date,
        });
        showToast('Credit Note issued');
        onSaved();
      } catch (err) {
        setError(describeError(err, 'Failed to issue credit note'));
      } finally {
        setSaving(false);
      }
    }
  };

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(15,23,42,.52)',
      zIndex: 1000, display: 'grid', placeItems: 'center', padding: 16,
    }} onClick={onClose}>
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        style={{
          background: 'var(--surface)', borderRadius: 12, width: isReturn ? 720 : 500, maxWidth: '100%',
          maxHeight: '90vh', display: 'flex', flexDirection: 'column',
          border: '1px solid var(--border)', boxShadow: '0 24px 60px rgba(0,0,0,.25)',
        }}>
        <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>
              {isReturn ? '↩️ Sales Return' : '📝 Issue Credit Note'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 2 }}>{partyName}</div>
          </div>
          <button aria-label="Close" type="button" className="btn btn-ghost btn-sm" onClick={onClose}><Icon name="X" size={14} /></button>
        </div>

        <div style={{ padding: 18, overflowY: 'auto', display: 'grid', gap: 12 }}>
          {!invoices.length ? (
            <div style={{ padding: 16, textAlign: 'center', color: 'var(--text3)', fontSize: 13 }}>
              No sales invoices or cash bills found for this party yet.
            </div>
          ) : (
            <>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                  Against Invoice / Bill *
                </label>
                <select className="input" value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
                  {invoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.number || inv.id} · {inv.date || ''} · Total {inr(inv.amount || 0)}
                      {Number(inv.unpaid) > 0 ? ` (Due ${inr(inv.unpaid)})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {isReturn ? (
                loadingInv ? (
                  <div style={{ padding: 16, color: 'var(--text3)', fontSize: 13 }}>Loading invoice items…</div>
                ) : (
                  <div style={{ border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
                    <table className="crm-table" style={{ width: '100%', fontSize: 12.5 }}>
                      <thead>
                        <tr>
                          <th>Item</th>
                          <th style={{ textAlign: 'right' }}>Billed Qty</th>
                          <th style={{ textAlign: 'right' }}>Rate</th>
                          <th style={{ textAlign: 'right' }}>GST %</th>
                          <th style={{ textAlign: 'right', width: 110 }}>Return Qty</th>
                        </tr>
                      </thead>
                      <tbody>
                        {returnItems.map((it, idx) => (
                          <tr key={idx}>
                            <td>
                              <div style={{ fontWeight: 600 }}>{it.name}</div>
                              {it.sku && <div style={{ fontSize: 11, color: 'var(--text3)' }}>{it.sku}</div>}
                            </td>
                            <td style={{ textAlign: 'right' }}>{it.billedQty} {it.unit}</td>
                            <td style={{ textAlign: 'right' }}>{inr(it.rate)}</td>
                            <td style={{ textAlign: 'right' }}>{it.gstRate}%</td>
                            <td style={{ textAlign: 'right' }}>
                              <input
                                type="number"
                                className="input"
                                min={0}
                                max={it.billedQty}
                                step="any"
                                style={{ width: 90, textAlign: 'right', padding: '4px 8px' }}
                                value={it.returnQty}
                                onChange={(e) => {
                                  const v = Math.max(0, Math.min(it.billedQty, Number(e.target.value) || 0));
                                  setReturnItems((prev) => prev.map((r, i) => (i === idx ? { ...r, returnQty: v } : r)));
                                }}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div style={{ padding: '10px 14px', background: 'var(--bg)', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end', gap: 18, fontSize: 13 }}>
                      <span>Subtotal: <b>{inr(computed.sub)}</b></span>
                      <span>GST: <b>{inr(computed.tax)}</b></span>
                      <span>Return Total: <b style={{ color: '#b91c1c' }}>{inr(computed.total)}</b></span>
                    </div>
                  </div>
                )
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                      Credit Amount (₹) *
                    </label>
                    <input
                      type="number"
                      className="input"
                      min="0.01"
                      step="any"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                      Date
                    </label>
                    <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
                  </div>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: isReturn ? '2fr 1fr' : '1fr', gap: 10 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                    Reason / Notes
                  </label>
                  <input
                    className="input"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder={isReturn ? 'e.g. Damaged goods, wrong size returned' : 'e.g. Rate difference, discount adjustment'}
                  />
                </div>
                {isReturn && (
                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                      Return Date
                    </label>
                    <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
                  </div>
                )}
              </div>
            </>
          )}
          {error && <div style={{ color: 'var(--red)', fontSize: 12.5 }}>{error}</div>}
        </div>

        <div style={{ padding: '12px 18px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          {invoices.length > 0 && (
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : (isReturn ? 'Save Sales Return' : 'Issue Credit Note')}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
