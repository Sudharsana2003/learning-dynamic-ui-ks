import React, { useState, useContext } from 'react';
import { View, StyleSheet, Pressable, Dimensions, ActivityIndicator } from 'react-native';
import GlobalText from '../common/GlobalText';
import Modal from 'react-native-modal';
import { typography } from '../../theme/typography';
import { LinearGradient } from 'expo-linear-gradient';
import InfoIcon from '@assets/videoPlayer/episodeDrawerIcons/InfoIcon';
import { deleteUserAccount } from '../../api/user';
import { AuthContext } from '../../contexts/AuthContext';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../types/navigation';
import { CommonActions } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { usePopup } from '../../contexts/PopupContext';
import { showErrorPopup } from '../../utils/popupUtils';
import { useTheme } from '@/contexts/ThemeContext';

interface DeleteAccountModalProps {
  visible: boolean;
  onClose: () => void;
}

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

const DeleteAccountModal: React.FC<DeleteAccountModalProps> = ({ visible, onClose }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [isLoading, setIsLoading] = useState(false);
  const { signOut } = useContext(AuthContext);
  const navigation = useNavigation<NavigationProp>();
  const { showPopupWithAutoClose } = usePopup();

  const handleDeleteAccount = async () => {
    try {
      setIsLoading(true);
      await deleteUserAccount();
      await signOut();

      navigation.dispatch(
        CommonActions.reset({
          index: 0,
          routes: [{ name: 'PhoneNumber' }],
        })
      );
    } catch (error) {
      const options = showErrorPopup(
        t('delete_account_modal.error_title'),
        t('delete_account_modal.error_message')
      );
      showPopupWithAutoClose(options);
    } finally {
      setIsLoading(false);
      onClose();
    }
  };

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
          <GlobalText
            style={[
              typography.heading2,
              { textAlign: 'center', marginBottom: 16, color: colors.text.primary },
            ]}
          >
            {t('delete_account_modal.confirmation')}
          </GlobalText>
          <View style={styles.descriptionContainer}>
            <InfoIcon size={20} color={colors.text.muted} />
            <GlobalText
              style={[typography.smallText, styles.description, { color: colors.text.muted }]}
            >
              {t('delete_account_modal.warning')}
            </GlobalText>
          </View>
          <View style={styles.buttonContainer}>
            <Pressable
              onPress={onClose}
              style={[styles.cancelButton, { borderColor: colors.text.primary }]}
              disabled={isLoading}
            >
              <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
                {t('delete_account_modal.cancel')}
              </GlobalText>
            </Pressable>
            <Pressable onPress={handleDeleteAccount} disabled={isLoading}>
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
                {isLoading ? (
                  <ActivityIndicator size="small" color={colors.text.inverse} />
                ) : (
                  <GlobalText style={[typography.bodyText, { color: colors.text.inverse }]}>
                    {t('delete_account_modal.delete')}
                  </GlobalText>
                )}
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
    borderRadius: 8,
    alignItems: 'center',
    padding: 24,
  },
  descriptionContainer: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
    alignItems: 'flex-start',
    gap: 16,
    marginLeft: 8,
  },
  description: {
    textAlign: 'left',
    marginBottom: 24,
  },
  buttonContainer: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelButton: {
    paddingVertical: 8,
    paddingHorizontal: 40,
    borderWidth: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmButton: {
    paddingVertical: 8,
    paddingHorizontal: 40,
    borderWidth: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default DeleteAccountModal;
