/** A new party's details fill in from its GST number. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { fillParty, partyFromGstin, splitAddress } from '../src/pages/accounting/gstinDetails';

const m = vi.hoisted(() => ({ lookup: vi.fn(), create: vi.fn() }));
vi.mock('../src/services/api.js', async (load) => { const a = await load(); return { ...a, accountingApi: { ...a.accountingApi, gstinLookup: m.lookup, createParty: m.create, partyGroups: async () => [], invoiceDefaults: async () => ({ states: [{ code: '27', name: 'Maharashtra' }, { code: '29', name: 'Karnataka' }] }) } }; });
const { PartyFormModal } = await import('../src/pages/accounting/PartyFormModal.jsx');

const A = '27AAACR5055K1Z7', B = '29AAACR5055K1Z3';
const answer = (d) => ({ ok: true, valid: true, configured: true, data: { status: 'Active', registrationType: 'Regular', ...d } });
const SHARMA = answer({ tradeName: 'Sharma Traders', address: 'Shop 4, MG Road, Sitabuldi, Nagpur, Maharashtra, 440012', pincode: '440012' });
const box = (label) => screen.getByLabelText(label);
const gst = (v) => fireEvent.change(box('GST Number (GSTIN)'), { target: { value: v } });
const open = async () => { render(<PartyFormModal type="client" t={(k) => k} onClose={() => {}} onCreated={() => {}} />); await screen.findByRole('option', { name: 'Maharashtra' }); };
beforeEach(() => { m.lookup.mockReset().mockResolvedValue(SHARMA); m.create.mockReset().mockResolvedValue({ id: 'p1' }); });

describe('the address line', () => {
  it('goes into its own boxes without repeating the city, state or pincode', () => {
    expect(splitAddress('Shop 4, MG Road, Nagpur, Maharashtra, 440012', 'Maharashtra', '440012')).toEqual({ billingStreet: 'Shop 4, MG Road', billingCity: 'Nagpur', billingState: 'Maharashtra', billingPincode: '440012' });
    expect(splitAddress('Plot 9, MIDC, Pune - 411018, MAHARASHTRA, India', 'Maharashtra')).toMatchObject({ billingStreet: 'Plot 9, MIDC', billingCity: 'Pune', billingPincode: '411018' });
    expect(splitAddress('12, Karol Bagh, New Delhi, Delhi, 110005', 'Delhi')).toMatchObject({ billingStreet: '12, Karol Bagh', billingCity: 'New Delhi' });
    expect(splitAddress('Karol Bagh, Delhi, 110005', 'Delhi')).toMatchObject({ billingStreet: 'Karol Bagh', billingCity: 'Delhi' });
    expect(splitAddress('', 'Maharashtra')).toMatchObject({ billingStreet: '', billingCity: '' });
  });
  it('is never mixed with one typed by hand', () => {
    const found = partyFromGstin(A, SHARMA.data, 'Maharashtra');
    const form = { name: '', pan: '', billingStreet: 'My own street', billingCity: '', billingState: '', billingPincode: '' };
    expect(fillParty(form, found)).toMatchObject({ name: 'Sharma Traders', pan: 'AAACR5055K', billingStreet: 'My own street', billingCity: '' });
  });
});

describe('the new party form', () => {
  it('fills by itself once the number is complete, and saves what it filled', async () => {
    await open();
    gst(A.slice(0, 14)); expect(m.lookup).not.toHaveBeenCalled();
    gst(A.toLowerCase());
    await waitFor(() => expect(box(/Party \/ Company Name/).value).toBe('Sharma Traders'));
    expect(m.lookup).toHaveBeenCalledWith(A);
    expect([box('City').value, box('State').value, box('Pincode').value]).toEqual(['Nagpur', 'Maharashtra', '440012']);
    expect(screen.getByText(/Sharma Traders · Active · Regular/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save Party' }));
    await waitFor(() => expect(m.create).toHaveBeenCalledWith(expect.objectContaining({ gstNo: A, pan: 'AAACR5055K', address: 'Shop 4, MG Road, Sitabuldi, Nagpur, Maharashtra - 440012' })));
  });
  it('keeps a name typed by hand', async () => {
    await open();
    fireEvent.change(box(/Party \/ Company Name/), { target: { value: 'My Name' } });
    gst(A);
    await waitFor(() => expect(box('City').value).toBe('Nagpur'));
    expect(box(/Party \/ Company Name/).value).toBe('My Name');
  });
  it('does not pay twice for a number already answered', async () => {
    await open();
    gst(A); await waitFor(() => expect(box('City').value).toBe('Nagpur'));
    gst(A.slice(0, 14)); gst(A);
    await screen.findByText(/Sharma Traders · Active/);
    expect(m.lookup).toHaveBeenCalledTimes(1);
  });
  it('replaces the first company when the number is corrected, and ignores a late answer', async () => {
    let late; m.lookup.mockImplementationOnce(() => new Promise((ok) => { late = ok; }));
    await open();
    gst(A);
    m.lookup.mockResolvedValue(answer({ legalName: 'Rao Prints', address: '1, Brigade Road, Bengaluru, Karnataka, 560001' }));
    gst(B); await waitFor(() => expect(box('City').value).toBe('Bengaluru'));
    late(SHARMA); await new Promise((ok) => setTimeout(ok, 30));
    expect(box(/Party \/ Company Name/).value).toBe('Rao Prints');
    m.lookup.mockResolvedValue(SHARMA); gst(A);
    await waitFor(() => expect(box(/Party \/ Company Name/).value).toBe('Sharma Traders'));
    expect(box('State').value).toBe('Maharashtra');
  });
  it('says plainly when the service needs a recharge, a number is cancelled or mistyped', async () => {
    m.lookup.mockResolvedValueOnce({ ok: false, valid: true, configured: true, data: {}, error: 'Lookup service returned 402.' });
    await open();
    gst(A); expect(await screen.findByText(/ko recharge karna hoga/)).toBeTruthy();
    expect(screen.getByDisplayValue('AAACR5055K')).toBeTruthy();
    m.lookup.mockResolvedValue(answer({ ...SHARMA.data, status: 'Cancelled' }));
    fireEvent.click(screen.getByRole('button', { name: 'Phir se laayein' }));
    expect(await screen.findByText(/GST number hai Cancelled/)).toBeTruthy();
    m.lookup.mockClear();
    gst('ABCDEFGHIJKLMNO'); expect(await screen.findByText(/sahi nahi hai/)).toBeTruthy(); expect(m.lookup).not.toHaveBeenCalled();
  });
});
