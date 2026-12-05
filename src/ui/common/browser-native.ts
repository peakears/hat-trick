/**
 * The only `expo-web-browser` code: opens a page (a game video, a news article) in a browser tab over the app (a
 * Chrome Custom Tab on Android), so Back returns to Hat Trick. Falls back to the default browser if no tab can be
 * shown. Callers check the link first (`isOpenableVideoUrl`, news's `isArticleUrl`).
 */

import { Linking } from "react-native";
import * as WebBrowser from "expo-web-browser";

export async function openInBrowserTab(url: string, toolbarColor?: string): Promise<void> {
  try {
    await WebBrowser.openBrowserAsync(url, { toolbarColor, showTitle: true, enableBarCollapsing: true });
  } catch {
    await Linking.openURL(url).catch(() => {});
  }
}
