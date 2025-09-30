# FCM Push Notifications Implementation Guide

## 1. Overview

This document outlines the implementation of Firebase Cloud Messaging (FCM) for push notifications in the Kadhai Shorts application. The system is designed to register user devices with our backend when they log in, allowing us to send targeted push notifications from the Firebase console.

The implementation spans both the Expo (React Native) frontend and the Django backend.

---

## 2. Frontend Implementation

The frontend is responsible for obtaining a unique push token for the device and sending it to the backend to be associated with the authenticated user.

### Key Changes & Files

#### a. Dependencies (`package.json`)

The following dependencies were added to support push notifications:
- `expo-notifications`: The core Expo library for handling push notifications (permissions, receiving, sending).
- `expo-device`: Used to check if the app is running on a physical device, as push notifications do not work on simulators.

#### b. Configuration (`app.json`)

The `app.json` file was configured to enable and set up push notifications:
- **`plugins`**: The `expo-notifications` plugin was added to integrate the native notification libraries during the build process.
- **`android.googleServicesFile`**: Specifies the path to the `google-services.json` file downloaded from Firebase, which is essential for connecting the app to the Firebase project.
- **`ios.googleServicesFile`**: Specifies the path to the `GoogleService-Info.plist` for the iOS app.
- **`notification`**: This block was added to define the appearance of the notification on Android, including the small icon and its color.

#### c. Code Implementation

- **`frontend/utils/notificationUtils.js`**:
  - This file contains the core logic for registering a device for push notifications.
  - `registerForPushNotificationsAsync()`:
    1.  Checks if the app is on a physical device.
    2.  Requests notification permissions from the user.
    3.  If permission is granted, it calls `Notifications.getExpoPushTokenAsync()` to get a unique token from Expo's push notification service. This token is the identifier for the device.
  - It also sets up a default **Notification Channel** for Android, which is a mandatory step for notifications to be displayed on Android 8.0+.

- **`frontend/services/notificationsAPI.js`**:
  - This file defines the API call to our backend.
  - `registerFCMTokenAPI()`: A simple function that makes a POST request to the `/api/notifications/register/` endpoint, sending the push token and the device platform (`android` or `ios`).

- **`frontend/App.tsx`**:
  - A `useEffect` hook was added to orchestrate the notification registration process.
  - This hook runs whenever the user's authentication status changes to `true` (i.e., after they log in).
  - It calls `registerForPushNotificationsAsync()` to get the token and then `registerFCMTokenAPI()` to send it to the backend.
  - It also includes a listener (`Notifications.addNotificationReceivedListener`) to log any incoming notifications while the app is open.

---

## 3. Backend Implementation

The Django backend is responsible for receiving the push token from the frontend, associating it with the logged-in user, and storing it in the database.

### Key Changes & Files

#### a. Dependency (`requirements.txt`)

- `firebase-admin`: The official Firebase Admin Python SDK was added. This SDK is used to interact with Firebase services from a trusted backend environment. While we are not sending notifications from our backend *yet*, this is a standard part of a Firebase setup.

#### b. Configuration (`core/__init__.py`)

- Firebase Admin SDK Initialization: Code was added to initialize the `firebase-admin` SDK when the Django application starts. It looks for an environment variable `FIREBASE_SERVICE_ACCOUNT_KEY_PATH` which should point to the service account JSON file from Firebase. This ensures our backend can securely communicate with our Firebase project.

#### c. Database Model (`notification/models.py`)

- **`FCMDeviceToken` Model**: A new Django model was created to store the device tokens.
  - `user`: A foreign key to the `CustomUser` model, linking the token to a specific user.
  - `token`: The actual push token string.
  - `platform`: The OS of the device (`android` or `ios`).
  - `is_active`: A boolean to easily enable or disable notifications for a specific token.
  - A `unique_together` constraint on `user` and `token` prevents duplicate entries.

#### d. API Endpoint

- **`notification/serializers.py`**:
  - `FCMTokenSerializer`: This serializer validates the incoming `token` and `platform` from the request. Its `create` method uses `update_or_create` to gracefully handle token registration: if the token already exists for the user, it simply updates it; otherwise, it creates a new record.

- **`notification/views.py`**:
  - `NotificationViewSet`: A simple ViewSet with a custom action.
  - `register_fcm_token`: This is the actual API endpoint at `POST /api/notifications/register/`. It requires the user to be authenticated, uses the `FCMTokenSerializer` to process the request, and saves the token to the database.

- **URL Routing (`core/urls.py` & `notification/urls.py`)**:
  - The `NotificationViewSet` was registered with the Django REST Framework router, making the `register` endpoint available at the correct URL.

---

## 4. End-to-End Flow

1.  **User Opens App & Logs In**: The user authenticates successfully.
2.  **Frontend Registers Token**: The `useEffect` in `App.tsx` is triggered. It calls `registerForPushNotificationsAsync()`.
3.  **Permission & Token Generation**: The app asks the user for notification permissions (if not already granted). An Expo Push Token is generated for the device.
4.  **API Call to Backend**: The frontend sends this token and the device's OS to the `/api/notifications/register/` endpoint.
5.  **Backend Stores Token**: The Django backend receives the request, validates the data, and saves the `FCMDeviceToken` in the database, linking it to the authenticated user.
6.  **Sending a Notification**: You can now go to the Firebase Console, compose a message, and Firebase will send it to all registered devices for your app.

---

## 5. How to Test

To test the entire notification pipeline, follow these steps precisely.

### Prerequisites

- A Firebase account.
- A physical Android or iOS device (simulators cannot receive push notifications).
- Node.js and Python environments set up.

### Step 1: Firebase Project Setup

1.  Go to the [Firebase Console](https://console.firebase.google.com/).
2.  Create a new project or use an existing one.
3.  Inside your project, add a new **Android app**. Follow the on-screen instructions.
    -   The **Android package name** must be `com.victopialabs.kadhaishorts` (as defined in `app.json`).
4.  Download the generated `google-services.json` file.
5.  **Replace the existing `frontend/google-services.json` file with the one you just downloaded.**
6.  (For iOS) Repeat the process for an iOS app, using the bundle ID `com.victopialabs.kadhaishorts`, and replace the `frontend/GoogleService-Info.plist` file.
7.  In the Firebase Console, go to **Project Settings** > **Service Accounts**. Click **"Generate new private key"** and download the JSON file.

### Step 2: Backend Setup

1.  **Set Environment Variable**: Store the path to the service account key you just downloaded in an environment variable named `FIREBASE_SERVICE_ACCOUNT_KEY_PATH`. You can do this by creating a `.env` file in the `backend/` directory with the following content:
    ```
    FIREBASE_SERVICE_ACCOUNT_KEY_PATH=/path/to/your/service-account-file.json
    ```
2.  **Install Dependencies**:
    ```bash
    cd backend
    pip install -r requirements.txt
    ```
3.  **Run Migrations**:
    ```bash
    python manage.py migrate
    ```
4.  **Run the Backend Server**:
    ```bash
    python manage.py runserver
    ```

### Step 3: Frontend Setup

1.  **Install Dependencies**:
    ```bash
    cd frontend
    npm install
    ```
2.  **Create a Development Build**: This step is crucial as it bundles the native notification code into your app.
    ```bash
    # For Android
    npx expo run:android

    # For iOS
    npx expo run:ios
    ```
    This will create a new build and install it on your connected physical device.

### Step 4: Run the Application

1.  With the backend server still running, start the frontend Metro server:
    ```bash
    cd frontend
    npm run dev
    ```
2.  Open the **Kadhai Shorts (Dev)** app on your physical device.
3.  Log in to your account.
4.  Check the backend server logs. You should see a `POST` request to `/api/notifications/register/` with a `201 CREATED` status. This confirms your device token was successfully registered.

### Step 5: Send a Test Notification

1.  Go back to the **Firebase Console**.
2.  In the left-hand menu, navigate to **Engage** > **Messaging**.
3.  Click **"Create your first campaign"** or **"New campaign"**.
4.  Select **"Firebase Notification messages"**.
5.  Enter a **Notification title** and **Notification text**.
6.  On the right side, click **"Send test message"**.
7.  You will be prompted for an FCM registration token. You can get this from your application's console logs (look for "Obtained push token:") or by querying your backend database for the token you just registered.
8.  Add the token and click **"Test"**.
9.  Alternatively, proceed to the **"Target"** step, select the app (`com.victopialabs.kadhaishorts`), review, and publish the campaign.
10. You should receive the push notification on your physical device.

Congratulations, the setup is complete and tested!
