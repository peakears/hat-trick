// App entry: Expo Router as usual, plus the live score service and the home screen widget, registered at startup
// before any screen renders. Android can start the JS for the service, a notification event, the widget or its team
// picker with no screen open, so this cannot wait for a component to mount.
import "expo-router/entry";
import { registerLiveTracking } from "./src/ui/notifications/live-tracker-run";
import { registerWidgets } from "./src/ui/widget/widget-native";

registerLiveTracking();
registerWidgets();
