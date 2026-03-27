import React from 'react';
import { View, StyleSheet, Pressable, Dimensions } from 'react-native';
import GlobalText from '../common/GlobalText';
import Modal from 'react-native-modal';
import { typography } from '../../theme/typography';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { scaleSize } from '../../utils/responsiveUtils';
import { ThemePreference } from '../../utils/themeUtils';
import { useTheme } from '../../contexts/ThemeContext';

// Theme icons
import DarkModeIcon from '../../assets/settingsPage/dark-mode.svg';
import LightModeIcon from '../../assets/settingsPage/light-mode.svg';
import SystemThemeIcon from '../../assets/settingsPage/theme.svg';

interface ThemeSelectionModalProps {
  visible: boolean;
  onClose: () => void;
  selectedTheme: ThemePreference;
  onSelectTheme: (theme: ThemePreference) => void;
}

const ThemeSelectionModal: React.FC<ThemeSelectionModalProps> = ({
  visible,
  onClose,
  selectedTheme,
  onSelectTheme,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [tempSelectedTheme, setTempSelectedTheme] = React.useState<ThemePreference>(selectedTheme);

  // Reset temp selection when modal opens
  React.useEffect(() => {
    if (visible) {
      setTempSelectedTheme(selectedTheme);
    }
  }, [visible, selectedTheme]);

  const handleConfirm = () => {
    onSelectTheme(tempSelectedTheme);
    onClose();
  };

  const themeOptions: {
    value: ThemePreference;
    label: string;
    icon: React.ReactNode;
  }[] = [
    {
      value: 'system',
      label: t('settings_screen.theme_system', 'System Default'),
      icon: (
        <SystemThemeIcon width={scaleSize(24)} height={scaleSize(24)} color={colors.text.primary} />
      ),
    },
    {
      value: 'dark',
      label: t('settings_screen.theme_dark', 'Dark'),
      icon: <DarkModeIcon width={scaleSize(24)} height={scaleSize(24)} />,
    },
    {
      value: 'light',
      label: t('settings_screen.theme_light', 'Light'),
      icon: <LightModeIcon width={scaleSize(24)} height={scaleSize(24)} />,
    },
  ];

  return (
    <Modal
      isVisible={visible}
      onBackdropPress={onClose}
      onBackButtonPress={onClose}
      backdropOpacity={0.8}
      style={styles.modal}
    >
      <View style={styles.modalContainer}>
        <View style={[styles.modalContent, { backgroundColor: colors.background.secondary }]}>
          {/* Title */}
          <GlobalText style={[typography.heading2, styles.title, { color: colors.text.primary }]}>
            {t('theme_modal.title', 'Choose Theme')}
          </GlobalText>

          {/* Theme Options */}
          <View style={styles.optionsContainer}>
            {themeOptions.map((option) => (
              <Pressable
                key={option.value}
                style={styles.optionRow}
                onPress={() => setTempSelectedTheme(option.value)}
              >
                <View style={styles.optionLeft}>
                  {option.icon}
                  <GlobalText
                    style={[
                      typography.bodyText,
                      styles.optionLabel,
                      { color: colors.text.primary },
                    ]}
                  >
                    {option.label}
                  </GlobalText>
                </View>
                <View
                  style={[
                    styles.radioOuter,
                    {
                      borderColor:
                        tempSelectedTheme === option.value
                          ? colors.text.primary
                          : colors.text.muted,
                    },
                  ]}
                >
                  {tempSelectedTheme === option.value && (
                    <View style={[styles.radioInner, { backgroundColor: colors.text.primary }]} />
                  )}
                </View>
              </Pressable>
            ))}
          </View>

          {/* Buttons */}
          <View style={styles.buttonContainer}>
            <Pressable
              onPress={onClose}
              style={[styles.cancelButton, { borderColor: colors.text.primary }]}
            >
              <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
                {t('clear_cache_modal.cancel', 'Cancel')}
              </GlobalText>
            </Pressable>
            <Pressable onPress={handleConfirm}>
              <LinearGradient
                colors={[
                  colors.brand.gradientStart,
                  colors.brand.gradientMid,
                  colors.brand.gradientEnd,
                ]}
                locations={[0, 0.3, 1]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.confirmButton, { borderColor: colors.brand.primary }]}
              >
                <GlobalText style={[typography.bodyText, { color: colors.text.inverse }]}>
                  {t('common.ok', 'OK')}
                </GlobalText>
              </LinearGradient>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modal: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContainer: {
    width: Dimensions.get('window').width - 70,
    maxWidth: 350,
  },
  modalContent: {
    borderRadius: scaleSize(8),
    alignItems: 'flex-start',
    padding: scaleSize(24),
  },
  title: {
    textAlign: 'left',
    marginBottom: scaleSize(24),
  },
  optionsContainer: {
    width: '100%',
    gap: scaleSize(16),
    marginBottom: scaleSize(24),
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: scaleSize(8),
  },
  optionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scaleSize(12),
  },
  optionLabel: {},
  radioOuter: {
    width: scaleSize(22),
    height: scaleSize(22),
    borderRadius: scaleSize(11),
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioInner: {
    width: scaleSize(12),
    height: scaleSize(12),
    borderRadius: scaleSize(6),
  },
  buttonContainer: {
    flexDirection: 'row',
    gap: scaleSize(10),
    width: '100%',
    justifyContent: 'flex-end',
  },
  cancelButton: {
    paddingVertical: scaleSize(8),
    paddingHorizontal: scaleSize(10),
    borderWidth: 1,
    borderRadius: scaleSize(10),
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmButton: {
    paddingVertical: scaleSize(8),
    paddingHorizontal: scaleSize(30),
    borderWidth: 1,
    borderRadius: scaleSize(10),
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default ThemeSelectionModal;
