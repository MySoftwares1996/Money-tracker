import React from 'react';
import Svg, { Path } from 'react-native-svg';

/**
 * One clean line icon per tool (24 x 24, rounded strokes), drawn on the gradient tiles instead of the phone's colourful emoji.
 * `ToolIcon name="Expenses"` takes a tool key from src/dashboardLayout.js; an unknown name draws a plain grid mark.
 */
const PATHS = {
  wallet: 'M3 7a2 2 0 0 1 2-2h13v4M3 7v10a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2zM16 14h2',
  chart: 'M4 19V5M4 19h16M8 15l4-5 3 3 5-7',
  bank: 'M3 10l9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 20h18',
  bill: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  bottle: 'M9 3h6v3l2 3v11a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V9l2-3zM7 13h10',
  loan: 'M8 12h8M12 8v8M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  calc: 'M6 3h12v18H6zM9 7h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  vital: 'M3 12h4l2-5 4 10 2-5h6',
  steps: 'M7 17c-1.5 0-2.5-1-2.5-2.5S6 9 7.5 9 10 10.5 10 12.5 8.5 17 7 17zM17 15c-1.5 0-2.5-1-2.5-2.5S16 7 17.5 7 20 8.5 20 10.5 18.5 15 17 15z',
  drop: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z',
  phone: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2',
  heart: 'M12 20s-7-4.4-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.6-9 9-9 9z',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01',
  pill: 'M10.5 3.5a4.2 4.2 0 0 1 6 6l-7 7a4.2 4.2 0 0 1-6-6zM8 9l7 7',
  cake: 'M4 20h16v-7H4zM4 13c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2M12 8V5M12 5c-1 0-1-1 0-2 1 1 1 2 0 2z',
  id: 'M3 6h18v12H3zM7 11a2 2 0 1 0 0-.01M12 10h6M12 14h5',
  store: 'M4 9l1-5h14l1 5M4 9h16M5 9v11h14V9M10 20v-6h4v6',
  car: 'M4 15v-4l2-5h12l2 5v4zM4 15v3h3v-3M17 15v3h3v-3M7 12h.01M17 12h.01',
  alarm: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2 2M4 5l3-2M20 5l-3-2',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5',
  lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-1-3-2 .5-1.5-1.5L17 5l-3-1-1 2h-2L10 4 7 5l.5 2.5L6 9l-2-.5-1 3 2 1v2l-2 1 1 3 2-.5L7.5 18 7 20.5 10 22l1-2h2l1 2 3-1.5-.5-2.5 1.5-1.5 2 .5 1-3-2-1z',
  check: 'M5 12l5 5 9-10',
  note: 'M5 4h14v16H5zM8 9h8M8 13h8M8 17h5',
  scan: 'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  camera: 'M4 7h3l2-2.5h6L17 7h3v12H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  pencil: 'M4 20l1-4L16.5 4.5a1.5 1.5 0 0 1 2 0l1 1a1.5 1.5 0 0 1 0 2L8 19zM14 7l3 3',
  tickList: 'M4 6l1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17M11 6.5h9M11 12.5h9M11 18.5h9',
  walk: 'M13.5 4.5a1.5 1.5 0 1 0 0 .01zM10 21l2.2-5.5-2.7-2.3 1-4.5 2.5 1.6 2.5.4M8.5 11.5l1-3.5 3-.5M14.2 15.5l1.8 5.5',
  hourglass: 'M6 3h12M6 21h12M7 3c0 5 3 7 5 9-2 2-5 4-5 9M17 3c0 5-3 7-5 9 2 2 5 4 5 9',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1',
  clip: 'M20 11l-8.5 8.5a5 5 0 0 1-7-7L13 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L14 7',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v6M14 11v6',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  people: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20v-1a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v1M17 11a2.5 2.5 0 1 0 0-5M17.5 14a4.5 4.5 0 0 1 3.5 4.5V20',
  card: 'M3 6h18v12H3zM3 10h18M6 15h4',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01',
};

/** Which line icon each tool key uses. */
export const TOOL_ICON = {
  Notes: 'note', Scanner: 'scan',
  Expenses: 'wallet', Investment: 'chart', Epfo: 'bank', Deliveries: 'bottle', Loans: 'loan', Interest: 'calc', Insurance: 'shield',
  HealthDashboard: 'vital', Steps: 'steps', Water: 'drop', ScreenTime: 'phone', HealthRecords: 'heart', HealthMeasures: 'vital', Habits: 'target', Medicines: 'pill',
  Occasions: 'cake', Documents: 'id', Shopkeeper: 'store', Vehicles: 'car', Alarms: 'alarm', Reader: 'search', Calculator: 'calc',
  Passwords: 'lock', Settings: 'gear', AllTools: 'grid', Family: 'people', CalendarView: 'calendar',
  ExpiringSoon: 'clock', Warranty: 'bill', EmergencyCard: 'heart',
  NetWorth: 'chart', Goals: 'target', Cards: 'card', Timer: 'hourglass', GoldSilver: 'loan', WalkReminders: 'walk',
};

/** Which solid tile colour (a TILE key, src/themeData.js) each tool wears. */
export const TOOL_TILE = {
  Expenses: 'orange', Investment: 'green', Deliveries: 'blue', Epfo: 'teal', Loans: 'brown', Interest: 'indigo',
  Alarms: 'indigo', Notes: 'amber', Scanner: 'grey', Occasions: 'pink', Documents: 'navyBlue',
  Shopkeeper: 'brown', Vehicles: 'teal', Reader: 'violet', Calculator: 'ink', Passwords: 'green',
  Insurance: 'teal', HealthDashboard: 'pink', Steps: 'indigo', Water: 'blue', ScreenTime: 'grey', HealthRecords: 'pink',
  HealthMeasures: 'indigo', Habits: 'green', Medicines: 'blue', Settings: 'grey', AllTools: 'indigo', Family: 'pink', CalendarView: 'violet',
  ExpiringSoon: 'orange', Warranty: 'purple', EmergencyCard: 'pink',
  NetWorth: 'green', Goals: 'pink', Cards: 'navyBlue', Timer: 'amber', GoldSilver: 'amber', WalkReminders: 'green',
};

export default function ToolIcon({ name, color, size = 24, stroke = 1.9 }) {
  const d = PATHS[TOOL_ICON[name] || name] || PATHS.grid;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={d} stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}
