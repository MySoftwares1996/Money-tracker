/** The one place the snooze length is decided. Every alarm that does not say otherwise uses the default. */
export const DEFAULT_SNOOZE_MIN = 15;
export const SNOOZE_CHOICES = [5, 10, 15, 20, 30];

/** An alarm's snooze length in minutes (its own choice, else the default). */
export const snoozeMinOf = (alarm) => (SNOOZE_CHOICES.includes(Number(alarm?.snoozeMin)) ? Number(alarm.snoozeMin) : DEFAULT_SNOOZE_MIN);
