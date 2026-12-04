import Svg, { Circle, Path, Rect } from 'react-native-svg';

/**
 * Line icons for the bottom tab bar, drawn with SVG so no icon font (and no extra native
 * code) is needed. Names must match TAB_ICONS in src/categories.js.
 */
export default function TabIcon({ name, color, size = 24 }) {
  const line = { stroke: color, strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' };
  let body;
  switch (name) {
    case 'dashboard': // four tiles
      body = (
        <>
          <Rect x="3.5" y="3.5" width="7" height="7" rx="1.8" {...line} />
          <Rect x="13.5" y="3.5" width="7" height="7" rx="1.8" {...line} />
          <Rect x="3.5" y="13.5" width="7" height="7" rx="1.8" {...line} />
          <Rect x="13.5" y="13.5" width="7" height="7" rx="1.8" {...line} />
        </>
      );
      break;
    case 'appHome': // gauge: back to the Money Hub Dashboard
      body = (
        <>
          <Path d="M6.2 18.8A8.2 8.2 0 1 1 17.8 18.8Z" {...line} />
          <Path d="M12 13.2 15.6 8.8" {...line} />
          <Circle cx="12" cy="13.2" r="1.3" fill={color} stroke="none" />
          <Path d="M12 6.4v1.4M6.6 9.2l1 1M17.4 9.2l-1 1" {...line} strokeWidth={1.6} />
        </>
      );
      break;
    case 'stocks': // rising line with arrow head
      body = (
        <>
          <Path d="M3 17l6-6 4 4 8-8" {...line} />
          <Path d="M15 7h6v6" {...line} />
        </>
      );
      break;
    case 'funds': // pie with a slice pulled out
      body = (
        <>
          <Path d="M21 12A9 9 0 1 1 12 3v9z" {...line} />
          <Path d="M15.5 3.6A9 9 0 0 1 20.4 8.5H15.5V3.6z" {...line} />
        </>
      );
      break;
    case 'gold': // gem
      body = (
        <>
          <Path d="M6 3h12l4 6-10 13L2 9z" {...line} />
          <Path d="M11 3L8 9l4 13 4-13-3-6" {...line} />
          <Path d="M2 9h20" {...line} />
        </>
      );
      break;
    case 'property': // house
      body = (
        <>
          <Path d="M3 11l9-8 9 8" {...line} />
          <Path d="M5 9.5V20h14V9.5" {...line} />
          <Path d="M10 20v-5.5h4V20" {...line} />
        </>
      );
      break;
    case 'epf': // briefcase
      body = (
        <>
          <Rect x="3" y="7" width="18" height="13" rx="2.2" {...line} />
          <Path d="M8.5 7V5.2a1.7 1.7 0 0 1 1.7-1.7h3.6a1.7 1.7 0 0 1 1.7 1.7V7" {...line} />
          <Path d="M3 13h18" {...line} />
        </>
      );
      break;
    case 'plus':
      body = <Path d="M12 5v14M5 12h14" {...line} />;
      break;
    case 'restore': // arrow into a tray
      body = (
        <>
          <Path d="M12 3v12" {...line} />
          <Path d="M7 10l5 5 5-5" {...line} />
          <Path d="M4 19h16" {...line} />
        </>
      );
      break;
    case 'camera':
      body = (
        <>
          <Path d="M4 8h3l2-3h6l2 3h3v11H4z" {...line} />
          <Circle cx="12" cy="13" r="3.5" {...line} />
        </>
      );
      break;
    default: // 'others': three dots
      body = (
        <>
          <Circle cx="5.5" cy="12" r="1.9" fill={color} />
          <Circle cx="12" cy="12" r="1.9" fill={color} />
          <Circle cx="18.5" cy="12" r="1.9" fill={color} />
        </>
      );
  }
  return <Svg width={size} height={size} viewBox="0 0 24 24">{body}</Svg>;
}
