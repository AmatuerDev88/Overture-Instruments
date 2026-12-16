const clamp = (value, min, max) => Math.min(max, Math.max(min, Number(value) || 0));

/**
 * Find the nearest step on the Pro 3's swung quarter-note clock.
 * This mirrors Pro3Processor.advanceSequencer(), including its swing factor.
 */
export function quantizePro3Step(elapsedSeconds, {
  tempo = 120,
  swing = 0,
  length = 16,
  mode = 'forward',
} = {}) {
  if (!Number.isFinite(Number(elapsedSeconds))) throw new TypeError('Elapsed time must be finite.');

  const bpm = clamp(tempo, 30, 260);
  const count = Math.round(clamp(length, 1, 64));
  const swingAmount = clamp(swing, 0, 1) * 0.42;
  const clockCount = mode === 'forwardReverse' && count > 1 ? count * 2 - 2 : count;
  const quarterNote = 60 / bpm;
  const durations = Array.from({ length: clockCount }, (_, index) =>
    quarterNote / (index % 2 ? 1 - swingAmount : 1 + swingAmount));
  const cycleDuration = durations.reduce((sum, duration) => sum + duration, 0);
  const elapsed = Math.max(0, Number(elapsedSeconds));
  const position = elapsed % cycleDuration;

  let start = 0;
  let step = 0;
  let nearestDistance = Infinity;
  durations.forEach((duration, index) => {
    const center = start + duration / 2;
    const directDistance = Math.abs(position - center);
    const distance = Math.min(directDistance, cycleDuration - directDistance);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      step = index;
    }
    start += duration;
  });

  if (mode === 'reverse') return count - 1 - step;
  if (mode === 'forwardReverse' && count > 1 && step >= count) return clockCount - step;
  return step;
}

/**
 * Write a captured pitch into one of the Pro 3's three note lanes.
 * Lanes 4-16 are controller-automation tracks and must not receive MIDI notes.
 */
export function recordPro3Note(tracks, trackIndex, stepIndex, note) {
  const track = Math.round(Number(trackIndex));
  const step = Math.round(Number(stepIndex));
  const pitch = Number(note);
  if (!Number.isInteger(track) || !Number.isInteger(step)
    || !Array.isArray(tracks) || track < 0 || track > 2 || step < 0 || step > 63
    || !Array.isArray(tracks[track]) || step >= tracks[track].length
    || !Number.isFinite(pitch)) return false;

  tracks[track][step] = Math.round(clamp(pitch, 24, 108));
  return true;
}
