import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import SearchModal from './SearchModal';

function LocationProbe() {
  const location = useLocation();
  return <span data-testid="location">{location.pathname}</span>;
}

function renderSearch(onClose: () => void = () => {}) {
  return render(
    <MemoryRouter initialEntries={['/fretboard']}>
      <Routes>
        <Route path="*" element={<><SearchModal open onClose={onClose} /><LocationProbe /></>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('SearchModal', () => {
  it('exposes a combobox whose active result is the highlighted option', async () => {
    renderSearch();
    const input = screen.getByRole('combobox');
    await waitFor(() => expect(input).toHaveFocus());
    const options = screen.getAllByRole('option');
    expect(options.length).toBeGreaterThan(0);
    expect(input).toHaveAttribute('aria-expanded', 'true');
    expect(input).toHaveAttribute('aria-activedescendant', options[0].id);
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    expect(options[1]).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });

  it('moves the highlight with the arrow keys and opens the highlighted result', async () => {
    const onClose = vi.fn();
    renderSearch(onClose);
    const input = screen.getByRole('combobox');
    await waitFor(() => expect(input).toHaveFocus());
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    const options = screen.getAllByRole('option');
    expect(input).toHaveAttribute('aria-activedescendant', options[1].id);
    expect(options[1]).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(await screen.findByTestId('location')).toHaveTextContent('/chords/C/major');
  });

  it('keeps Tab inside the palette and wraps at both edges', async () => {
    renderSearch();
    const input = screen.getByRole('combobox');
    await waitFor(() => expect(input).toHaveFocus());
    const options = screen.getAllByRole('option');
    const last = options[options.length - 1];

    last.focus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(document.activeElement).toBe(input);

    input.focus();
    fireEvent.keyDown(input, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it('closes on Escape and restores focus to the element that opened it', async () => {
    const onClose = vi.fn();
    const ToggleHarness = () => {
      const [open, setOpen] = useState(false);
      return (
        <MemoryRouter>
          <button type="button" onClick={() => setOpen(true)}>Open search</button>
          {open && <SearchModal open onClose={() => { onClose(); setOpen(false); }} />}
        </MemoryRouter>
      );
    };
    render(<ToggleHarness />);
    const trigger = screen.getByRole('button', { name: 'Open search' });
    trigger.focus();
    fireEvent.click(trigger);
    const input = screen.getByRole('combobox');
    await waitFor(() => expect(input).toHaveFocus());
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveFocus();
  });

  it('drops the active-result reference when nothing matches', async () => {
    renderSearch();
    const input = screen.getByRole('combobox');
    await waitFor(() => expect(input).toHaveFocus());
    fireEvent.change(input, { target: { value: 'zzzznotachord' } });
    expect(await screen.findByText(/no matches/i)).toBeInTheDocument();
    expect(input).not.toHaveAttribute('aria-activedescendant');
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('keeps pointer selection and keyboard selection consistent', async () => {
    const onClose = vi.fn();
    renderSearch(onClose);
    const input = screen.getByRole('combobox');
    await waitFor(() => expect(input).toHaveFocus());
    const options = screen.getAllByRole('option');
    fireEvent.mouseEnter(options[1]);
    expect(options[1]).toHaveAttribute('aria-selected', 'true');
    expect(input).toHaveAttribute('aria-activedescendant', options[1].id);
    fireEvent.click(options[1]);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('location')).toHaveTextContent('/chords/C/major');
  });
});
