import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import { Platform } from "react-native";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

if (Platform.OS === "android") {
  Notifications.setNotificationChannelAsync("default", {
    name: "default",
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: "#FF231F7C",
  });

  // Low importance channel for "Now Playing" notifications (no sound/vibration)
  Notifications.setNotificationChannelAsync("video-playback", {
    name: "Now Playing",
    description: "Shows notification when video is playing",
    importance: Notifications.AndroidImportance.LOW,
    vibrationPattern: null,
    enableVibrate: false,
    sound: null,
  });
}

// iOS: Set up notification categories for rich notifications
// These categories must match the backend payload (SHOW_NOTIFICATION, GENERAL_NOTIFICATION)
if (Platform.OS === "ios") {
  Notifications.setNotificationCategoryAsync("SHOW_NOTIFICATION", [
    {
      identifier: "VIEW_SHOW",
      buttonTitle: "View",
      options: {
        opensAppToForeground: true,
      },
    },
  ]).catch((error) => {
    console.warn("[Notifications] Failed to set SHOW_NOTIFICATION category:", error);
  });

  Notifications.setNotificationCategoryAsync("GENERAL_NOTIFICATION", [
    {
      identifier: "VIEW",
      buttonTitle: "View",
      options: {
        opensAppToForeground: true,
      },
    },
  ]).catch((error) => {
    console.warn("[Notifications] Failed to set GENERAL_NOTIFICATION category:", error);
  });

  Notifications.setNotificationCategoryAsync("CHECKIN_REMINDER", [
    {
      identifier: "CLAIM_REWARD",
      buttonTitle: "Claim Now",
      options: {
        opensAppToForeground: true,
      },
    },
  ]).catch((error) => {
    console.warn("[Notifications] Failed to set CHECKIN_REMINDER category:", error);
  });
}

export async function registerForPushNotificationsAsync() {
  try {
    if (!Device.isDevice) {
      console.log("Must use physical device for Push Notifications");
      return { fcmToken: null, expoToken: null };
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== "granted") {
      console.log("Failed to get push token for push notification!");
      return { fcmToken: null, expoToken: null };
    }

    // Get FCM/Device push token (for Firebase Cloud Messaging)
    const deviceTokenData = await Notifications.getDevicePushTokenAsync();
    const fcmToken = deviceTokenData.data;

    // Get Expo push token (for Expo Push API)
    // Project ID is automatically detected from app config
    const expoTokenData = await Notifications.getExpoPushTokenAsync();
    const expoToken = expoTokenData.data;

    console.log("Push tokens obtained:", {
      fcm: fcmToken ? "✓" : "✗",
      expo: expoToken ? "✓" : "✗"
    });

    return { fcmToken, expoToken };
  } catch (e) {
    console.log("Error registering for push notifications", e);
    return { fcmToken: null, expoToken: null };
  }
}
