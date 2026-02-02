import React from 'react';
import { StyleSheet, View, Text, TouchableOpacity, Modal, Dimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import CloudIcon from '../assets/PopUp/cloud.svg';
import RocketIcon from '../assets/PopUp/rocket.svg';
import CloseIcon from '../assets/PopUp/close.svg';
import { useThemeColors } from '../contexts/ThemeContext';
import { scaleFontSize, scaleSize } from '../utils/responsiveUtils';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const MODAL_WIDTH = Math.min(SCREEN_WIDTH * 0.9, 340);

interface AppUpdatePopupProps {
  visible: boolean;
  onClose: () => void;
  onUpdatePress: () => void;
}

const AppUpdatePopup: React.FC<AppUpdatePopupProps> = ({ visible, onClose, onUpdatePress }) => {
  const { t } = useTranslation();
  const colors = useThemeColors();

  const styles = getStyles(colors);

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent>
      <View style={styles.overlay}>
        <View style={styles.container}>
          {/* Close Button */}
          <TouchableOpacity style={styles.closeButton} onPress={onClose}>
            <CloseIcon width={24} height={24} />
          </TouchableOpacity>

          {/* Top Section */}
          <View style={styles.topSection}>
            <View style={styles.cloudWrapper}>
              <CloudIcon width={200} height={180} />
            </View>
          </View>

          {/* Bottom Section */}
          <View style={styles.bottomSection}>
            <View style={styles.textContainer}>
              <View style={styles.headerRow}>
                <Text style={styles.titleText}>{t('app_update_popup.title')}</Text>
                <RocketIcon width={24} height={24} style={styles.rocket} />
              </View>
              <Text style={styles.descriptionText}>{t('app_update_popup.description')}</Text>
            </View>

            {/* Buttons */}
            <View style={styles.buttonWrapper}>
              <TouchableOpacity
                style={styles.updateBtn}
                onPress={onUpdatePress}
                activeOpacity={0.8}
              >
                <Text style={styles.updateBtnText}>{t('app_update_popup.update_now')}</Text>
              </TouchableOpacity>

              <TouchableOpacity onPress={onClose} style={styles.remindBtn}>
                <Text style={styles.remindLaterText}>{t('app_update_popup.remind_later')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
};

// Themed styles factory
const getStyles = (colors: any) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.8)',
      justifyContent: 'center',
      alignItems: 'center',
    },
    container: {
      width: scaleSize(MODAL_WIDTH),
      height: scaleSize(429),
      borderRadius: scaleSize(16),
      overflow: 'hidden',
      backgroundColor: colors.background.primary,
      elevation: 10,
    },
    closeButton: {
      position: 'absolute',
      top: scaleSize(12),
      right: scaleSize(12),
      zIndex: 99,
    },
    topSection: {
      height: scaleSize(215),
      backgroundColor: colors.background.secondary,
      justifyContent: 'center',
      alignItems: 'center',
      paddingTop: scaleSize(17),
      paddingBottom: scaleSize(17),
    },
    cloudWrapper: {
      justifyContent: 'center',
      alignItems: 'center',
      marginTop: scaleSize(28),
    },
    bottomSection: {
      height: scaleSize(214),
      backgroundColor: colors.background.primary,
      padding: scaleSize(24),
      justifyContent: 'space-between',
    },
    textContainer: {
      width: '100%',
      alignItems: 'flex-start',
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: scaleSize(12),
    },
    titleText: {
      fontFamily: 'Roboto',
      fontSize: scaleFontSize(24),
      fontWeight: '700',
      lineHeight: scaleFontSize(24),
      color: colors.text.primary,
    },
    rocket: {
      marginLeft: scaleSize(8),
    },
    descriptionText: {
      fontFamily: 'Roboto',
      fontSize: scaleFontSize(16),
      fontWeight: '400',
      lineHeight: scaleFontSize(16),
      color: colors.text.secondary,
      marginBottom: scaleSize(16),
    },
    buttonWrapper: {
      width: '100%',
      alignItems: 'center',
    },
    updateBtn: {
      width: '100%',
      height: scaleSize(44),
      backgroundColor: '#CF2E4E',
      borderRadius: scaleSize(12),
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: scaleSize(16),
    },
    updateBtnText: {
      fontFamily: 'Roboto',
      color: colors.button.primaryText,
      fontSize: scaleFontSize(15),
      fontWeight: '500',
      lineHeight: scaleFontSize(15),
      textAlign: 'center',
    },
    remindBtn: {
      paddingVertical: scaleSize(6),
    },
    remindLaterText: {
      fontFamily: 'Roboto',
      fontSize: scaleFontSize(16),
      fontWeight: '400',
      lineHeight: scaleFontSize(16),
      color: colors.text.secondary,
      textAlign: 'center',
    },
  });

export default AppUpdatePopup;
