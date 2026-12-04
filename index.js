import { registerRootComponent } from 'expo';
import { registerWidgetTaskHandler } from 'react-native-android-widget';
import App from './App';
import { widgetTaskHandler } from './src/widgets';
import { installErrorLog } from './src/errorLog';

// Uncaught errors and unhandled promise rejections are kept for Recent problems.
installErrorLog();
registerRootComponent(App);
// The home-screen Expenses widget is drawn by this handler, also with the app closed.
registerWidgetTaskHandler(widgetTaskHandler);
