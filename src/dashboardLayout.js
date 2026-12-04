/**
 * What the home screen shows and how it is arranged. Pure, so it is tested; screens/Dashboard.js draws it.
 * Each group takes one of the logo's colours (`color` is a key of BRAND), shown only as a very pale tint:
 * violet for work, teal for money, sky blue for health, navy (a calm slate) for tools.
 */
export const SECTIONS = [
  { title: 'Work', color: 'violet', items: [
    { key: 'Notes', icon: '📝', label: 'Note Pad', hint: 'Notes, key points, learning' },
    { key: 'Scanner', icon: '📄', label: 'Scanner', hint: 'Pictures to PDF' },
    { key: 'Reader', icon: '🔎', label: 'Reader', hint: 'Text from PDFs, photos and files' },
    { key: 'Shopkeeper', icon: '🏪', label: 'Shopkeeper', hint: 'Customer and vendor udhar ledger' },
    { key: 'CalendarView', icon: '🗓️', label: 'Calendar', hint: 'Every date in one month, your own events and India\'s holidays' },
    { key: 'Alarms', icon: '⏰', label: 'Alarm Clock', hint: 'Alarms, timers and a stopwatch, sleep' },
    { key: 'Calculator', icon: '🧮', label: 'Calculator', hint: 'Scientific, GST, units and more' },
  ] },
  { title: 'Money', color: 'teal', items: [
    { key: 'Expenses', icon: '💸', label: 'Daily Expenses', hint: 'Money in / out' },
    { key: 'Cards', icon: '💳', label: 'Cards', hint: 'Card numbers, kept locked' },
    { key: 'Loans', icon: '🤝', label: 'Loans', hint: 'Money you gave or took' },
    { key: 'Investment', icon: '📈', label: 'Investments', hint: 'Portfolio log' },
    { key: 'Epfo', icon: '🏛️', label: 'EPFO Passbook', hint: 'PF ledger' },
    { key: 'Insurance', icon: '🛡️', label: 'Insurance', hint: 'Policies, renewals, best cover' },
    { key: 'NetWorth', icon: '💰', label: 'Net worth', hint: 'Everything you own less what you owe' },
    { key: 'Goals', icon: '🏁', label: 'Savings goals', hint: 'Target, date, how much a month' },
    { key: 'GoldSilver', icon: '🥇', label: 'Gold & Silver', hint: 'Gold, silver, jewellery, bullion: value at today\'s rate' },
    { key: 'Interest', icon: '％', label: 'Interest Calculator', hint: 'EMI, flat, simple, compound, RD' },
  ] },
  { title: 'Health', color: 'sky', items: [
    { key: 'HealthDashboard', icon: '📊', label: 'Health Dashboard', hint: 'Weekly trends, weight, BP, sleep' },
    { key: 'Steps', icon: '👟', label: 'Steps', hint: 'Daily activity' },
    { key: 'Water', icon: '💧', label: 'Water', hint: 'Hydration & reminders' },
    { key: 'WalkReminders', icon: '🚶', label: 'Walking reminders', hint: 'Reminders to get up and walk, and an alert when you sit too long' },
    { key: 'Medicines', icon: '💊', label: 'Medicines', hint: 'Dose reminders, stock, refills' },
    { key: 'HealthRecords', icon: '🩺', label: 'Health Records', hint: 'Patient-wise records' },
    { key: 'HealthMeasures', icon: '❤️', label: 'Health Measures', hint: 'Vitals vs age-based ranges' },
    { key: 'Habits', icon: '🎯', label: 'Habit Tracker', hint: 'Quit or build habits, place alerts' },
    { key: 'ScreenTime', icon: '📱', label: 'Screen Time', hint: 'Time on your phone, by app' },
    { key: 'EmergencyCard', icon: '🚑', label: 'Emergency Card', hint: 'Blood group, allergies, who to call' },
    { key: 'Family', icon: '👪', label: 'Family', hint: 'Each person: medicines, records, documents, insurance' },
  ] },
  { title: 'Tools', color: 'navy', items: [
    { key: 'Passwords', icon: '🔐', label: 'Password Manager', hint: 'Portal logins, locked' },
    { key: 'Documents', icon: '🪪', label: 'Documents', hint: 'Passport, licence, PUC expiry' },
    { key: 'Warranty', icon: '📦', label: 'Warranty Vault', hint: 'Receipts, warranty end dates, reminders' },
    { key: 'ExpiringSoon', icon: '⏳', label: 'Expiring Soon', hint: 'Everything that runs out, in one list' },
    { key: 'Vehicles', icon: '🚗', label: 'Vehicles', hint: 'Fuel, mileage, service due' },
    { key: 'Occasions', icon: '🎂', label: 'Birthdays & Anniversaries', hint: 'Reminders and one-tap wishes' },
    { key: 'Deliveries', icon: '🥛', label: 'Milk & Water Delivery', hint: 'Daily deliveries, skips, month-end bill' },
    { key: 'Settings', icon: '⚙️', label: 'Settings', hint: 'Themes & backup' },
  ] },
];
