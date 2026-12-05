/** Opens a video page in a browser tab over the app (common/browser-native.ts), only an nhl.com video link. */

import { openInBrowserTab } from "../common/browser-native";
import { isOpenableVideoUrl } from "./videos";

export async function openVideo(url: string, toolbarColor?: string): Promise<void> {
  if (!isOpenableVideoUrl(url)) return;
  await openInBrowserTab(url, toolbarColor);
}
