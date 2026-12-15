import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ProgressionsPage from './ProgressionsPage';

interface ScheduledNote { midi: number; when?: number; duration?: number }
const audio = vi.hoisted(() => ({ notes: [] as ScheduledNote[], currentTime: 10 }));

vi.mock('@core/audio', () => ({
  isAudioSupported: () => true,
  getAudioContext: () => ({ currentTime: audio.currentTime }),
  playMidi: (midi: number, options: { when?: number; duration?: number }) => {
    audio.notes.push({ midi, when: options.when, duration: options.duration });
    return Promise.resolve();
  },
}));

function renderPage() {
  return render(<MemoryRouter><ProgressionsPage /></MemoryRouter>);
}

describe('ProgressionsPage playback', () => {
  it('schedules every chord against the audio clock instead of wall-clock waits', () => {
    audio.notes = [];
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /Play progression/ }));

    // The default I–V–vi–IV template schedules all four chords in one pass.
    expect(audio.notes.length).toBeGreaterThanOrEqual(12);
    expect(audio.notes.every((note) => note.duration === 1.8)).toBe(true);
    expect(audio.notes.every((note) => (note.when ?? 0) >= 10.02)).toBe(true);

    // Four chord onsets, each 2.9 s apart; notes inside a chord strum 35 ms apart.
    const onsets = [...new Set(audio.notes.map((note) => Math.round(((note.when ?? 0) - 10.02) / 2.9)))];
    expect(onsets).toEqual([0, 1, 2, 3]);
    for (const onset of onsets) {
      const chordNotes = audio.notes.filter((note) => Math.round(((note.when ?? 0) - 10.02) / 2.9) === onset);
      expect(chordNotes.length).toBeGreaterThan(0);
      for (let i = 1; i < chordNotes.length; i++) {
        expect((chordNotes[i].when ?? 0) - (chordNotes[i - 1].when ?? 0)).toBeCloseTo(0.035, 6);
      }
    }
  });

  it('schedules a custom sequence with the same chord spacing', () => {
    audio.notes = [];
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'ii' }));
    fireEvent.click(screen.getByRole('button', { name: 'V7' }));
    fireEvent.click(screen.getByRole('button', { name: /Play sequence/ }));
    const onsets = [...new Set(audio.notes.map((note) => Math.round(((note.when ?? 0) - 10.02) / 2.9)))];
    expect(onsets).toEqual([0, 1]);
  });
});

describe('ProgressionsPage custom numerals', () => {
  it('renders the diatonic chords the picker adds', () => {
    const { container } = renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'ii' }));
    fireEvent.click(screen.getByRole('button', { name: 'V7' }));
    const cards = container.querySelectorAll('.progression-grid')[1].querySelectorAll('.progression-card');
    expect(cards).toHaveLength(2);
    expect(cards[0].textContent).toContain('ii');
    expect(cards[0].textContent).toContain('Dm');
    expect(cards[1].textContent).toContain('V7');
    expect(cards[1].textContent).toContain('G7');
  });
});
