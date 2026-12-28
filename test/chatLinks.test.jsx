import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import LinkedText from '../src/components/common/LinkedText.jsx';
import { linkParts } from '../src/utils/linkParts.js';

describe('links in a chat message', () => {
  const urls = (s) => linkParts(s).filter((p) => p.url).map((p) => p.url);
  const is = {
    'see https://a.com/x?y=1, ok': ['https://a.com/x?y=1'],
    'www.a.com and b.in/offer.': ['https://www.a.com', 'https://b.in/offer'],
    '(https://a.com) https://a.com/b_(c) wa.me/919000000000': ['https://a.com', 'https://a.com/b_(c)', 'https://wa.me/919000000000'],
    'link:http://a.com\nhttps://b.com': ['http://a.com', 'https://b.com'],
    'mail abc@gmail.com, Rs.500/pc, approx.size/qty, bill.pdf, 10.30, ok.done': [],
    'javascript:alert(1) file:///etc https:// data:text/html,x': [],
  };
  it.each(Object.entries(is))('%s', (message, want) => {
    expect(urls(message)).toEqual(want);
    expect(linkParts(message).map((p) => p.text).join('')).toBe(message);
  });

  it('opens in a new tab and leaves the other words alone', () => {
    const { container } = render(<LinkedText text="Look at www.a.com today" />);
    const link = screen.getByRole('link', { name: 'www.a.com' });
    expect(link.getAttribute('href')).toBe('https://www.a.com');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.rel).toContain('noopener');
    expect(container.textContent).toBe('Look at www.a.com today');
  });
});
