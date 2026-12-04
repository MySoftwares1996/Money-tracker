let counter = 0, bootAt = 1000, available = true, days = {}, inbox = [], smsQueue = [], smsPermission = true;
let scheduledAlarms = {}, fullScreenAllowed = true, initialAlarmAction = null;
export const __setInbox = (msgs) => { inbox = msgs; };
export const __setSmsQueue = (msgs) => { smsQueue = msgs; };
export const __setSmsPermission = (v) => { smsPermission = v; };
export const __set = (c, b, a = true) => { counter = c; bootAt = b; available = a; };
export const __setDays = (d) => { days = d; };
let hours = {}, lastAt = 0;
export const __setHours = (h) => { hours = h; };
export const __setLastAt = (ms) => { lastAt = ms; };
export const __setFullScreenIntentAllowed = (v) => { fullScreenAllowed = v; };
export const __setInitialAlarmAction = (v) => { initialAlarmAction = v; };
export const __scheduledAlarms = () => scheduledAlarms;
let forgotOffice = 0;
export const __forgotOffice = () => forgotOffice;
export default {
  getStepCounter: async () => ({ available, steps: counter, bootAt, ...(lastAt ? { at: lastAt } : {}) }),
  hasStepCounter: async () => available,
  drainStepDays: async () => { const d = days; days = {}; hours = {}; return d; },
  drainSteps: async () => { const out = { days, hours }; days = {}; hours = {}; return out; },
  getRecentSms: async () => (smsPermission ? inbox : []),
  drainSmsQueue: async () => { const q = smsQueue; smsQueue = []; return smsPermission ? q : []; },
  hasSmsPermission: async () => smsPermission,
  isTracking: async () => false,
  forgetOffice: async () => { forgotOffice++; return true; },

  scheduleFullScreenAlarm: async (taskId, atMs, title, body) => { scheduledAlarms[taskId] = { atMs, title, body }; return true; },
  cancelFullScreenAlarm: async (taskId) => { delete scheduledAlarms[taskId]; return true; },
  stopAlarmRinging: async () => true,
  setAlarmSound: async () => true,
  listFullScreenAlarms: async () => Object.keys(scheduledAlarms),
  isFullScreenIntentAllowed: async () => fullScreenAllowed,
  requestFullScreenIntentPermission: async () => true,
  consumeInitialAlarmAction: async () => {
    const v = initialAlarmAction;
    initialAlarmAction = null;
    return v;
  },
};
