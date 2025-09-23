const { withAppBuildGradle } = require("@expo/config-plugins");

/**
 * Insert flavorDimensions + missingDimensionStrategy into android/app/build.gradle
 */
function addCaptureProtection(contents) {
  return (
    contents
      // after the top-level "android {"
      .replace(
        /\bandroid\s*\{/,
        `android {
          flavorDimensions "react-native-capture-protection"`
      )
      // inside defaultConfig {
      .replace(
        /\bdefaultConfig\s*\{/,
        `defaultConfig {
            missingDimensionStrategy "react-native-capture-protection", "fullMediaCapture"`
      )
  );
}

module.exports = function withCaptureProtection(config) {
  return withAppBuildGradle(config, (config) => {
    config.modResults.contents = addCaptureProtection(
      config.modResults.contents
    );
    return config;
  });
};
