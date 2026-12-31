import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useRowsOnScroll from '../src/hooks/useRowsOnScroll';

const all = Array.from({ length: 300 }, (_, i) => i);
function List({ rows = all, ...opts }) {
  const [shown, more] = useRowsOnScroll(rows, opts);
  return <>{shown.map((n) => <p key={n} data-testid="row">{n}</p>)}{more}</>;
}
const count = () => screen.queryAllByTestId('row').length;

let watchers;
const reachEnd = () => act(() => { watchers.filter((w) => w.on).forEach((w) => w.fn([{ isIntersecting: true }])); });

describe('a long list is drawn as it is scrolled', () => {
  beforeEach(() => {
    watchers = [];
    vi.stubGlobal('IntersectionObserver', class {
      constructor(fn) { this.fn = fn; this.on = false; watchers.push(this); }
      observe(el) { this.on = true; this.el = el; }
      disconnect() { this.on = false; }
    });
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it('starts with the first rows and reaches the last one, with none missed or repeated', () => {
    render(<List />);
    expect(count()).toBe(40);
    for (let i = 0; i < 10; i += 1) reachEnd();
    expect(screen.getAllByTestId('row').map((x) => Number(x.textContent))).toEqual(all);
    expect(screen.queryByTestId('more-rows')).toBeNull();
    expect(watchers.some((w) => w.on)).toBe(false);
  });

  it('goes back to the first rows when the filter changes, not when a row does', () => {
    const { rerender } = render(<List startOver="a" />);
    reachEnd();
    expect(count()).toBe(120);
    rerender(<List startOver="a" rows={[...all]} />);
    expect(count()).toBe(120);
    rerender(<List startOver="b" />);
    expect(count()).toBe(40);
  });

  it('goes on when the list moves to another box, as when a party is opened', () => {
    const Moving = ({ side }) => {
      const [shown, more] = useRowsOnScroll(all);
      const rows = <>{shown.map((n) => <p key={n} data-testid="row">{n}</p>)}{more}</>;
      return side ? <aside>{rows}</aside> : <main>{rows}</main>;
    };
    const { rerender } = render(<Moving />);
    rerender(<Moving side />);
    expect(watchers.filter((w) => w.on).map((w) => w.el.isConnected)).toEqual([true]);
    reachEnd();
    expect(count()).toBe(120);
  });

  it('draws as far as a linked row', () => {
    render(<List atLeast={200} />);
    expect(count()).toBe(200);
  });

  it('prints every row', () => {
    render(<List />);
    act(() => { window.dispatchEvent(new Event('beforeprint')); });
    expect(count()).toBe(300);
  });

  it('draws everything in a browser that cannot tell where the reader is', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    render(<List />);
    expect(count()).toBe(300);
  });
});
