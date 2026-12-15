import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import LessonChallenge from './LessonChallenge';
import { getCompletedLessons, markLessonComplete, resetLibraryTabForTests } from '@core/storage';

const LESSON_ID = 'reading-chord-diagrams';
const WRONG = 'Play it open';
const RIGHT = 'Do not play that string';

beforeEach(() => { localStorage.clear(); resetLibraryTabForTests(); });

describe('LessonChallenge', () => {
  it('reports an incorrect first attempt without completing the lesson', async () => {
    render(<LessonChallenge lessonId={LESSON_ID} />);
    fireEvent.click(screen.getByRole('button', { name: WRONG }));
    const feedback = await screen.findByRole('status');
    expect(feedback).toHaveTextContent(/not quite yet/i);
    expect(screen.getByText('1 question')).toBeInTheDocument();
    expect(getCompletedLessons()).toEqual([]);
  });

  it('completes the lesson on a correct answer and reports it consistently', async () => {
    render(<LessonChallenge lessonId={LESSON_ID} />);
    fireEvent.click(screen.getByRole('button', { name: RIGHT }));
    expect(await screen.findByText(/you got it/i)).toBeInTheDocument();
    expect(await screen.findByText('Completed')).toBeInTheDocument();
    await waitFor(() => expect(getCompletedLessons()).toEqual([LESSON_ID]));
  });

  it('completes the lesson after a wrong attempt followed by a correct one', async () => {
    render(<LessonChallenge lessonId={LESSON_ID} />);
    fireEvent.click(screen.getByRole('button', { name: WRONG }));
    expect(screen.getByRole('status')).toHaveTextContent(/not quite yet/i);
    fireEvent.click(screen.getByRole('button', { name: RIGHT }));
    expect(await screen.findByText(/you got it/i)).toBeInTheDocument();
    expect(await screen.findByText('Completed')).toBeInTheDocument();
    await waitFor(() => expect(getCompletedLessons()).toEqual([LESSON_ID]));
  });

  it('keeps a completed challenge complete when a later attempt is wrong', async () => {
    render(<LessonChallenge lessonId={LESSON_ID} />);
    fireEvent.click(screen.getByRole('button', { name: RIGHT }));
    await screen.findByText('Completed');
    fireEvent.click(screen.getByRole('button', { name: WRONG }));
    expect(screen.getByText('Completed')).toBeInTheDocument();
    const feedback = screen.getByRole('status');
    expect(feedback).toHaveTextContent(/already completed/i);
    expect(feedback).not.toHaveTextContent(/not quite yet/i);
    expect(getCompletedLessons()).toEqual([LESSON_ID]);
  });

  it('keeps a persisted completion consistent when a completed challenge is replayed', async () => {
    expect(await markLessonComplete(LESSON_ID)).toBe(true);
    render(<LessonChallenge lessonId={LESSON_ID} />);
    expect(screen.getByText('Completed')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: WRONG }));
    expect(screen.getByText('Completed')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/already completed/i);
    expect(getCompletedLessons()).toEqual([LESSON_ID]);
  });
});
