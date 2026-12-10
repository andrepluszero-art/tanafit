import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { getExercise, getStretch } from '@/data';

import { ExercisePhoto } from './ExercisePhoto';
import { ExerciseViewer } from './ExerciseViewer';

/** The text of the pill over the photo. */
const pill = (container: HTMLElement) =>
  container.querySelector('[aria-hidden="true"]:not(svg)')?.textContent;

const frames = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('img')).map((img) => img.getAttribute('src'));

describe('ExercisePhoto', () => {
  it('a moving exercise keeps two photos with Start and End', () => {
    const { container } = render(<ExercisePhoto exercise={getExercise('Pushups')!} />);
    expect(frames(container)).toHaveLength(2);
    expect(pill(container)).toBe('StartEnd');
  });

  it('a mobility move keeps Start and End', () => {
    const { container } = render(<ExercisePhoto exercise={getStretch('Arm_Circles')!} />);
    expect(frames(container)).toHaveLength(2);
    expect(pill(container)).toBe('StartEnd');
  });

  it('a hold with one photo shows only Position, with the photo of the held position', () => {
    const { container } = render(<ExercisePhoto exercise={getExercise('Plank')!} />);
    expect(frames(container)).toEqual(['/exercises/Plank/1.webp']);
    expect(pill(container)).toBe('Position');
  });

  it('a hold with the same position twice shows its first photo', () => {
    const { container } = render(<ExercisePhoto exercise={getStretch('Childs_Pose')!} />);
    expect(frames(container)).toEqual(['/exercises/Childs_Pose/0.webp']);
  });

  it('a hold with another view shows both photos as Position and Other view', () => {
    const { container } = render(
      <ExercisePhoto exercise={getStretch('Calf_Stretch_Hands_Against_Wall')!} />,
    );
    expect(frames(container)).toHaveLength(2);
    expect(pill(container)).toBe('PositionOther view');
  });

  it('the full-screen viewer uses the same labels', async () => {
    const user = userEvent.setup();
    render(<ExercisePhoto exercise={getStretch('Calf_Stretch_Hands_Against_Wall')!} />);
    await user.click(screen.getByRole('button', { name: /full screen/i }));
    expect(screen.getByRole('button', { name: 'Position' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Other view' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument();
  });

  it('the viewer of a single-photo hold has no buttons for frames and shows one photo', async () => {
    const user = userEvent.setup();
    render(<ExercisePhoto exercise={getExercise('Plank')!} />);
    await user.click(screen.getByRole('button', { name: /full screen/i }));
    const img = screen.getByAltText('Position to hold');
    expect(img).toHaveAttribute('src', '/exercises/Plank/1.webp');
    expect(screen.queryByRole('button', { name: 'Other view' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Animate' })).not.toBeInTheDocument();
  });

  it('the viewer of a moving exercise keeps Start, End and the animation', async () => {
    const user = userEvent.setup();
    render(<ExercisePhoto exercise={getExercise('Pushups')!} />);
    await user.click(screen.getByRole('button', { name: /full screen/i }));
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'End' })).toBeInTheDocument();
  });

  it('an exercise without a photo draws nothing: no frame, no button', () => {
    const { container } = render(<ExercisePhoto exercise={getExercise('Towel_Row')!} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('the viewer of an exercise without a photo shows only the explanation', () => {
    const { container } = render(
      <ExerciseViewer exercise={getExercise('Towel_Row')!} onClose={vi.fn()} />,
    );
    expect(container.ownerDocument.querySelector('img')).toBeNull();
    expect(screen.getByText(/Squeeze your shoulder blades together and down/)).toBeInTheDocument();
  });
});
