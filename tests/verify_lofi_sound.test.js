const fs = require('fs');
const path = require('path');

let oscCount = 0;
let bufferSourceCount = 0;
let stoppedCount = 0;
let disconnectedCount = 0;

function makeAudioParam() {
  return {
    value: 0,
    setValueAtTime: () => {},
    linearRampToValueAtTime: () => {},
    exponentialRampToValueAtTime: () => {}
  };
}

class MockAudioContext {
  constructor() {
    this.state = 'running';
    this.sampleRate = 44100;
    this.currentTime = 10;
    this.destination = {};
  }
  resume() { this.state = 'running'; }
  createGain() {
    return {
      gain: makeAudioParam(),
      connect: () => {},
      disconnect: () => { disconnectedCount++; }
    };
  }
  createBiquadFilter() {
    return {
      type: 'lowpass',
      frequency: makeAudioParam(),
      Q: makeAudioParam(),
      connect: () => {}
    };
  }
  createOscillator() {
    oscCount++;
    return {
      type: 'sine',
      frequency: makeAudioParam(),
      detune: makeAudioParam(),
      connect: () => {},
      start: () => {},
      stop: () => {}
    };
  }
  createBuffer(channels, length, rate) {
    return {
      getChannelData: () => new Float32Array(length)
    };
  }
  createBufferSource() {
    bufferSourceCount++;
    return {
      buffer: null,
      loop: false,
      connect: () => {},
      start: () => {},
      stop: () => { stoppedCount++; }
    };
  }
}

global.window = {
  AudioContext: MockAudioContext,
  addEventListener: () => {},
  dispatchEvent: () => {},
  CustomEvent: function() {}
};
global.document = {
  addEventListener: () => {},
  getElementById: () => null,
  querySelectorAll: () => []
};
global.Storage = {
  getSettings: () => ({ sound: true }),
  getTimerState: () => null,
  saveTimerState: () => {},
  clearTimerState: () => {}
};

const timerCode = fs.readFileSync(path.join(__dirname, '../js/timer.js'), 'utf8');
eval(timerCode.replace('const Timer =', 'global.Timer ='));

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function runTests() {
  console.log('Running Lo-Fi Ambient Sound Tests...');

  const started = global.Timer.toggleAmbientSound('lofi');
  assert(started === true, 'toggleAmbientSound("lofi") should return true');
  assert(oscCount > 0, 'Lo-Fi sound should create oscillators for chords/kick');
  assert(bufferSourceCount > 0, 'Lo-Fi sound should create buffer sources for vinyl/drums');

  const stopped = global.Timer.toggleAmbientSound(null);
  assert(stopped === false, 'toggleAmbientSound(null) should return false');
  assert(stoppedCount > 0, 'Stopping Lo-Fi should stop vinyl buffer source');
  assert(disconnectedCount > 0, 'Stopping Lo-Fi should disconnect masterGain');

  console.log('  Passed: Lo-Fi ambient sound starts and stops cleanly.');
}

try {
  runTests();
} catch (e) {
  console.error('\nTest failed!');
  console.error(e.stack || e.message);
  process.exit(1);
}
