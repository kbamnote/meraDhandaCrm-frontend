/**
 * What kind of work a line is, and who may add a kind.
 *
 * The built-in production types cover most of it, but no two print shops
 * carve the work up the same way — this one wants CNC Cutting split into 2D
 * and 3D, and a catch-all called Job Work. Production types cannot be
 * extended (each carries a department and its steps), so a shop's own
 * categories sit beside them.
 *
 * Adding one is small but shop-wide, so the SERVER says who may: the client
 * shows "+ Add" only when told, and never works the rule out for itself.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const listed = vi.fn();
const added = vi.fn();

vi.mock('../src/services/api.js', () => ({
  ordersApi: {
    jobCategories: (...a) => listed(...a),
    addJobCategory: (...a) => added(...a),
  },
  describeError: (e, f) => f,
}));

const { default: JobCategorySelect, resetCategoryCache } =
  await import('../src/components/common/JobCategorySelect.jsx');

const show = (value = '', onChange = () => {}) =>
  render(<JobCategorySelect value={value} onChange={onChange} />);
const box = () => screen.getByTestId('category-select');
const options = () => [...box().options].map((o) => o.textContent);

const LIST = {
  categories: [
    { name: 'Offset Printing', builtIn: true },
    { name: 'Flex Printing', builtIn: true },
    { name: 'CNC Cutting 2D', builtIn: false },
    { name: 'Other', builtIn: true },
  ],
  canAdd: true,
};

beforeEach(() => {
  resetCategoryCache();
  listed.mockReset().mockResolvedValue(LIST);
  added.mockReset().mockImplementation((name) => Promise.resolve({ name, added: true }));
});
afterEach(() => resetCategoryCache());

describe('the category picker', () => {
  it('offers the production types, the shop’s own, and Other', async () => {
    show();
    await waitFor(() => expect(options()).toContain('CNC Cutting 2D'));
    expect(options()).toEqual(expect.arrayContaining(['Offset Printing', 'Flex Printing', 'CNC Cutting 2D', 'Other']));
  });

  it('keeps a category the line already carries, even if it is off the list', async () => {
    // A document written before somebody removed it, or on another device.
    // Blanking it would change what the line says it is.
    show('Screen Printing');
    await waitFor(() => expect(listed).toHaveBeenCalled());
    expect(options()).toContain('Screen Printing');
    expect(box().value).toBe('Screen Printing');
  });

  it('asks only once however many lines a document has', async () => {
    render(<><JobCategorySelect value="" onChange={() => {}} /><JobCategorySelect value="" onChange={() => {}} /><JobCategorySelect value="" onChange={() => {}} /></>);
    await waitFor(() => expect(listed).toHaveBeenCalled());
    expect(listed).toHaveBeenCalledTimes(1);
  });

  it('still lets a line be written when the list cannot be fetched', async () => {
    listed.mockRejectedValue(new Error('offline'));
    show();
    await waitFor(() => expect(screen.getByTestId('category-select')).toBeTruthy());
    expect(box().value).toBe('');
  });
});

describe('who may add one', () => {
  it('offers + Add to somebody the server says may', async () => {
    show();
    await waitFor(() => expect(options()).toContain('+ Add category…'));
  });

  it('does NOT offer it to somebody who may not', async () => {
    // The rule lives on the server; the client is told, it does not decide.
    listed.mockResolvedValue({ ...LIST, canAdd: false });
    show();
    await waitFor(() => expect(options()).toContain('Offset Printing'));
    expect(options()).not.toContain('+ Add category…');
  });

  it('saves a new one, selects it, and keeps it for next time', async () => {
    const onChange = vi.fn();
    show('', onChange);
    await waitFor(() => expect(options()).toContain('+ Add category…'));
    fireEvent.change(box(), { target: { value: '__add_category__' } });
    const input = await screen.findByTestId('category-select-new');
    fireEvent.change(input, { target: { value: 'CNC Cutting 3D' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(added).toHaveBeenCalledWith('CNC Cutting 3D'));
    expect(onChange).toHaveBeenCalledWith('CNC Cutting 3D');
    await waitFor(() => expect(options()).toContain('CNC Cutting 3D'));
  });

  it('puts it on every other line too', async () => {
    render(<><JobCategorySelect value="" onChange={() => {}} testId="a" /><JobCategorySelect value="" onChange={() => {}} testId="b" /></>);
    await waitFor(() => expect(listed).toHaveBeenCalled());
    fireEvent.change(screen.getByTestId('a'), { target: { value: '__add_category__' } });
    const input = await screen.findByTestId('a-new');
    fireEvent.change(input, { target: { value: 'Job Work' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(added).toHaveBeenCalled());
    const other = () => [...screen.getByTestId('b').options].map((o) => o.textContent);
    await waitFor(() => expect(other()).toContain('Job Work'));
  });

  it('a refusal from the server leaves what was typed on screen', async () => {
    const onChange = vi.fn();
    added.mockRejectedValue(new Error('Ask an admin'));
    show('', onChange);
    await waitFor(() => expect(options()).toContain('+ Add category…'));
    fireEvent.change(box(), { target: { value: '__add_category__' } });
    const input = await screen.findByTestId('category-select-new');
    fireEvent.change(input, { target: { value: 'Nope' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(added).toHaveBeenCalled());
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByTestId('category-select-new')).toBeTruthy();
  });

  it('Escape abandons it, and an empty name saves nothing', async () => {
    show();
    await waitFor(() => expect(options()).toContain('+ Add category…'));
    fireEvent.change(box(), { target: { value: '__add_category__' } });
    let input = await screen.findByTestId('category-select-new');
    fireEvent.change(input, { target: { value: 'Oops' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    await waitFor(() => expect(screen.getByTestId('category-select')).toBeTruthy());

    fireEvent.change(box(), { target: { value: '__add_category__' } });
    input = await screen.findByTestId('category-select-new');
    fireEvent.blur(input);
    await waitFor(() => expect(screen.getByTestId('category-select')).toBeTruthy());
    expect(added).not.toHaveBeenCalled();
  });
});
