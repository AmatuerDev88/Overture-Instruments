import test from 'node:test';
import assert from 'node:assert/strict';
import { quantizePro3Step, recordPro3Note } from '../js/shared/pro3Sequencer.js';

test('Pro 3 recording quantizes notes to the nearest forward step', () => {
  assert.equal(quantizePro3Step(0.25, { tempo: 120, length: 16 }), 0);
  assert.equal(quantizePro3Step(0.75, { tempo: 120, length: 16 }), 1);
  assert.equal(quantizePro3Step(8.25, { tempo: 120, length: 16 }), 0);
});

test('Pro 3 recording honours swing timing', () => {
  const swing = 1;
  const firstDuration = 0.5 / (1 + 0.42);
  const secondDuration = 0.5 / (1 - 0.42);
  assert.equal(quantizePro3Step(firstDuration / 2, { tempo: 120, swing, length: 16 }), 0);
  assert.equal(quantizePro3Step(firstDuration + secondDuration / 2, { tempo: 120, swing, length: 16 }), 1);
});

test('Pro 3 recording maps reverse and forward-reverse playback to pattern steps', () => {
  assert.equal(quantizePro3Step(0.25, { tempo: 120, length: 4, mode: 'reverse' }), 3);
  assert.equal(quantizePro3Step(2.25, { tempo: 120, length: 4, mode: 'forwardReverse' }), 2);
  assert.equal(quantizePro3Step(2.75, { tempo: 120, length: 4, mode: 'forwardReverse' }), 1);
});

test('Pro 3 live recording writes MIDI pitches only to the three note lanes', () => {
  const tracks = Array.from({ length: 16 }, () => Array(64).fill(null));
  assert.equal(recordPro3Note(tracks, 0, 4, 64), true);
  assert.equal(recordPro3Note(tracks, 2, 63, 127), true);
  assert.equal(tracks[0][4], 64);
  assert.equal(tracks[2][63], 108);
  assert.equal(recordPro3Note(tracks, 3, 4, 64), false);
  assert.equal(recordPro3Note(tracks, 0, 64, 64), false);
  assert.equal(recordPro3Note(tracks, 0, 4, Number.NaN), false);
});

test('Sequential Pro 3 performance handlers route keyboard and MIDI note-ons to the recorder', async () => {
  const { readFile } = await import('node:fs/promises');
  const { fileURLToPath } = await import('node:url');
  const source = await readFile(fileURLToPath(new URL('../js/sequential-pro-3.js', import.meta.url)), 'utf8');
  assert.match(source, /noteOn:\(n,v\)=>\{this\.hwKeyboard\?\.setActive\(n,true\);this\.recordSequencerNote\(n\);this\.engine\.noteOn\(n,v\);\}/);
  assert.match(source, /this\.hwRecord=b\(seqTop,'seqRecord','Record'/);
  assert.match(source, /updateSequencerRecording\(!!v\)/);
  assert.match(source, /quantizePro3Step\(context\.currentTime-this\.seqRecordStartedAt/);
  assert.match(source, /track>0&&this\.patch\.mode!=='paraphonic'/);

  const processor = await readFile(fileURLToPath(new URL('../js/engine/Pro3Processor.js', import.meta.url)), 'utf8');
  assert.match(processor, /this\.seqTrackNotes=\[-1,-1\]/);
  assert.match(processor, /releaseSequencerTrackNotes\(\)/);
  assert.match(processor, /const period=mode==="forwardReverse"&&len>1\?len\*2-2:len/);
  assert.match(processor, /this\.seqStep=\(this\.seqStep\+1\)%period/);
});
