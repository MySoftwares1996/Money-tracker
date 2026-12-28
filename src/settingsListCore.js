/**
 * Small pure pieces of the iOS-style Settings list (src/SettingsHome.js), kept apart so tests can read them.
 *   SETTINGS_PAGE   how a page inside Settings slides in: from `from` dp to the right, with a soft spring.
 *   unusualWords    the grey value beside "Unusual charge alerts" for a level (off | big | all).
 *   everyWords      the grey value beside "Auto backup" for how often it runs (days between backups).
 */
export const SETTINGS_PAGE = { from: 40, tension: 110, friction: 19 };   // Softer ×3: was 48, 140 / 18

const UNUSUAL = { off: 'Off', big: 'Big ones', all: 'All' };
export const unusualWords = (level) => UNUSUAL[level] || UNUSUAL.off;

const EVERY = { 1: 'Daily', 3: 'Every 3 days', 7: 'Weekly', 14: 'Every 2 weeks', 30: 'Monthly' };
export const everyWords = (days) => EVERY[Number(days)] || (Number(days) > 0 ? `Every ${Number(days)} days` : '');

/** The name of each page inside Settings, shown in the screen's header beside the round back button. */
export const SETTINGS_PAGE_TITLES = { alerts: 'Unusual charge alerts', sms: 'Bank messages', look: 'Appearance', transfer: 'Import & export', about: 'About' };
