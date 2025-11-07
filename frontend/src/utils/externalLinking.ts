import { Linking } from "react-native";
import { showErrorPopup } from "./popupUtils";

/**
 * Open an external URL safely with basic validation and optional error alerting.
 * @param url Fully qualified URL (https://...)
 * @param options Optional configuration
 *  - alertOnFail (default true): show user-friendly alerts on failure
 *  - showPopupCallback: optional callback for styled popups instead of alerts
 */
export const openExternalLink = async (
  url: string,
  options: {
    alertOnFail?: boolean;
    showPopupCallback?: (options: any) => void;
  } = {}
): Promise<boolean> => {
  const { alertOnFail = true, showPopupCallback } = options;
  try {
    if (!url || typeof url !== "string") {
      if (alertOnFail) {
        if (showPopupCallback) {
          const popupOptions = showErrorPopup(
            "Invalid link",
            "The link is not available right now."
          );
          showPopupCallback(popupOptions);
        } else {
          console.warn("Invalid link: The link is not available right now.");
        }
      }
      return false;
    }

    // Basic sanity check – ensure it starts with http/https
    if (!/^https?:\/\//i.test(url)) {
      if (alertOnFail) {
        if (showPopupCallback) {
          const popupOptions = showErrorPopup(
            "Unsupported link",
            "This link format is not supported."
          );
          showPopupCallback(popupOptions);
        } else {
          console.warn("Unsupported link: This link format is not supported.");
        }
      }
      return false;
    }

    const supported = await Linking.canOpenURL(url);
    if (supported) {
      await Linking.openURL(url);
      return true;
    } else {
      if (alertOnFail) {
        if (showPopupCallback) {
          const popupOptions = showErrorPopup(
            "Unable to open link",
            "Your device cannot open this URL."
          );
          showPopupCallback(popupOptions);
        } else {
          console.warn(
            "Unable to open link: Your device cannot open this URL."
          );
        }
      }
      return false;
    }
  } catch (e) {
    if (alertOnFail) {
      if (showPopupCallback) {
        const popupOptions = showErrorPopup(
          "Error",
          "Something went wrong trying to open the link."
        );
        showPopupCallback(popupOptions);
      } else {
        console.warn("Error: Something went wrong trying to open the link.");
      }
    }
    return false;
  }
};

export default openExternalLink;
