import { Linking, Alert } from 'react-native';

/**
 * Open an external URL safely with basic validation and optional error alerting.
 * @param url Fully qualified URL (https://...)
 * @param options Optional configuration
 *  - alertOnFail (default true): show user-friendly alerts on failure
 */
export const openExternalLink = async (
  url: string,
  options: { alertOnFail?: boolean } = {}
): Promise<boolean> => {
  const { alertOnFail = true } = options;
  try {
    if (!url || typeof url !== 'string') {
      if (alertOnFail) {
        Alert.alert('Invalid link', 'The link is not available right now.');
      }
      return false;
    }

    // Basic sanity check – ensure it starts with http/https
    if (!/^https?:\/\//i.test(url)) {
      if (alertOnFail) {
        Alert.alert('Unsupported link', 'This link format is not supported.');
      }
      return false;
    }

    const supported = await Linking.canOpenURL(url);
    if (supported) {
      await Linking.openURL(url);
      return true;
    } else {
      if (alertOnFail) {
        Alert.alert('Unable to open link', 'Your device cannot open this URL.');
      }
      return false;
    }
  } catch (e) {
    if (alertOnFail) {
      Alert.alert('Error', 'Something went wrong trying to open the link.');
    }
    return false;
  }
};

export default openExternalLink;
