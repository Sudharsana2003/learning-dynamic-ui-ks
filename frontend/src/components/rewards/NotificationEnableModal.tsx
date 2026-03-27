import React from 'react';
import { View, StyleSheet, Text, Pressable, Linking, Platform, Dimensions } from 'react-native';
import Modal from 'react-native-modal';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '@/contexts/ThemeContext';
import GlobalText from '@/components/common/GlobalText';
import { scaleSize, scaleFontSize } from '@/utils/responsiveUtils';

const NOTIFICATION_STEPS =
  Platform.OS === 'ios'
    ? [
        'Open the Settings app on your iPhone',
        'Scroll down and tap "Kadhai Shorts"',
        'Tap "Notifications" and enable "Allow Notifications"',
      ]
    : [
        "Open your phone's Settings app",
        'Tap "Apps"',
        'Find and tap "Kadhai Shorts"',
        'Tap "Notifications" and turn them on',
      ];

interface NotificationEnableModalProps {
  visible: boolean;
  onClose: () => void;
}

const NotificationEnableModal: React.FC<NotificationEnableModalProps> = ({ visible, onClose }) => {
  const { colors } = useTheme();

  return (
    <Modal
      isVisible={visible}
      onBackdropPress={onClose}
      onBackButtonPress={onClose}
      backdropOpacity={0.8}
      style={styles.modal}
    >
      <View style={[styles.container, { backgroundColor: colors.background.secondary }]}>
        <GlobalText style={[styles.title, { color: colors.text.primary }]}>
          Enable Notifications
        </GlobalText>
        <GlobalText style={[styles.subtitle, { color: colors.text.secondary }]}>
          Notifications are turned off. Follow these steps to enable them:
        </GlobalText>

        {NOTIFICATION_STEPS.map((step, i) => (
          <View key={i} style={styles.stepRow}>
            <View style={[styles.stepBadge, { backgroundColor: colors.brand.primary }]}>
              <Text style={styles.stepBadgeText}>{i + 1}</Text>
            </View>
            <GlobalText style={[styles.stepText, { color: colors.text.primary }]}>
              {step}
            </GlobalText>
          </View>
        ))}

        <Pressable
          onPress={() => {
            onClose();
            Linking.openSettings();
          }}
        >
          <LinearGradient
            colors={[
              colors.brand.gradientStart,
              colors.brand.gradientMid,
              colors.brand.gradientEnd,
            ]}
            locations={[0, 0.3, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.openSettingsBtn}
          >
            <GlobalText style={styles.openSettingsBtnText}>Open Settings</GlobalText>
          </LinearGradient>
        </Pressable>

        <Pressable onPress={onClose} style={styles.cancelBtn}>
          <GlobalText style={[styles.cancelBtnText, { color: colors.text.secondary }]}>
            Cancel
          </GlobalText>
        </Pressable>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modal: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  container: {
    width: Dimensions.get('window').width - 48,
    borderRadius: scaleSize(12),
    padding: scaleSize(24),
    gap: scaleSize(12),
  },
  title: {
    fontSize: scaleFontSize(18),
    fontWeight: '700',
    fontFamily: 'Roboto',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: scaleFontSize(14),
    fontFamily: 'Roboto',
    textAlign: 'center',
    lineHeight: scaleFontSize(20),
    marginBottom: scaleSize(4),
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: scaleSize(10),
  },
  stepBadge: {
    width: scaleSize(22),
    height: scaleSize(22),
    borderRadius: scaleSize(11),
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginTop: scaleSize(1),
  },
  stepBadgeText: {
    color: '#fff',
    fontSize: scaleFontSize(12),
    fontWeight: '700',
    fontFamily: 'Roboto',
  },
  stepText: {
    flex: 1,
    fontSize: scaleFontSize(14),
    fontFamily: 'Roboto',
    lineHeight: scaleFontSize(20),
  },
  openSettingsBtn: {
    borderRadius: scaleSize(10),
    paddingVertical: scaleSize(12),
    alignItems: 'center',
    marginTop: scaleSize(4),
  },
  openSettingsBtnText: {
    color: '#fff',
    fontSize: scaleFontSize(15),
    fontWeight: '700',
    fontFamily: 'Roboto',
  },
  cancelBtn: {
    alignItems: 'center',
    paddingVertical: scaleSize(8),
  },
  cancelBtnText: {
    fontSize: scaleFontSize(14),
    fontFamily: 'Roboto',
  },
});

export default NotificationEnableModal;
