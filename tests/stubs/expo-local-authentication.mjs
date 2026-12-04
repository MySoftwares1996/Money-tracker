// Controllable stand-in for the device's fingerprint/face sensor.
let hardware = true, enrolled = true, nextResult = true;
export const __set = (h, e, result = true) => { hardware = h; enrolled = e; nextResult = result; };

export async function hasHardwareAsync() { return hardware; }
export async function isEnrolledAsync() { return enrolled; }
// A prompt that stays open for `delay` ms (0: answers at once), and how many prompts were opened.
let delay = 0; let calls = 0;
export const __setDelay = (ms) => { delay = ms; };
export const __calls = () => calls;
let nextError;
export const __setError = (e) => { nextError = e; };
export async function authenticateAsync() { calls += 1; if (delay) await new Promise((r) => setTimeout(r, delay)); return nextResult ? { success: true } : { success: false, error: nextError }; }
// 0 = no screen lock enrolled at all, 1 = PIN / pattern, 2+ = biometric.
let level = 2;
export const __setLevel = (n) => { level = n; };
let levelThrows = false;
export const __setLevelThrows = (b) => { levelThrows = b; };
export async function getEnrolledLevelAsync() { if (levelThrows) throw new Error('Call to function getEnrolledLevelAsync has been rejected'); return level; }
