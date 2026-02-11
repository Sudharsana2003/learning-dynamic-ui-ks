import React, { useState, useMemo } from 'react';
import { View, StyleSheet, TouchableOpacity, Image, Platform, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import GlobalText from '../components/common/GlobalText';
import BottomSheet from '../components/common/BottomSheet';
import BackButton from '../components/StyledBackButton';
import { typography } from '../theme/typography';
import { scaleSize, scaleFontSize } from '../utils/responsiveUtils';
import { RootStackParamList } from '../types/navigation';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import { usePopup } from '../contexts/PopupContext';
import { showErrorPopup } from '../utils/popupUtils';
import CameraIcon from '../assets/profilePage/CameraIcon';
import PictureIcon from '../assets/profilePage/PictureIcon';
import DeleteIcon from '../assets/profilePage/DeleteIcon';
import EditIcon from '../assets/profilePage/EditIcon';
import CloseIcon from '../assets/CloseIcon';
import { trackEvent } from '@/services/posthog';
import { useTheme } from '../contexts/ThemeContext';
import { ThemeColors } from '../theme/colors';

type ProfilePictureScreenNavigationProp = NativeStackNavigationProp<RootStackParamList>;
type ProfilePictureScreenRouteProp = RouteProp<RootStackParamList, 'ProfilePictureScreen'>;

const ProfilePictureScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<ProfilePictureScreenNavigationProp>();
  const route = useRoute<ProfilePictureScreenRouteProp>();
  const { userProfile, updateProfileImage } = useUserPreferences();
  const { showPopupWithAutoClose } = usePopup();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [isBottomSheetVisible, setIsBottomSheetVisible] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);

  const imageUri = userProfile?.image || route.params?.imageUri;

  const handleBack = () => {
    navigation.goBack();
  };

  const handleEditPress = () => {
    setIsBottomSheetVisible(true);
  };

  const handleCloseBottomSheet = () => {
    setIsBottomSheetVisible(false);
  };

  const requestCameraPermission = async (): Promise<boolean> => {
    const ImagePicker = await import('expo-image-picker');
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      showPopupWithAutoClose({
        title: t('profile_picture.permission_required'),
        message: t('profile_picture.camera_permission_message'),
        type: 'normal',
        primaryAction: {
          text: t('common.ok'),
          onPress: () => {},
        },
      });
      return false;
    }
    return true;
  };

  const requestGalleryPermission = async (): Promise<boolean> => {
    const ImagePicker = await import('expo-image-picker');
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      showPopupWithAutoClose({
        title: t('profile_picture.permission_required'),
        message: t('profile_picture.gallery_permission_message'),
        type: 'normal',
        primaryAction: {
          text: t('common.ok'),
          onPress: () => {},
        },
      });
      return false;
    }
    return true;
  };

  const handleCameraPress = async () => {
    setIsBottomSheetVisible(false);

    // Wait for bottom sheet animation to complete on iOS
    if (Platform.OS === 'ios') {
      await new Promise((resolve) => setTimeout(resolve, 300));
    }

    const hasPermission = await requestCameraPermission();
    if (!hasPermission) return;

    try {
      const ImagePicker = await import('expo-image-picker');
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (!result.canceled && result.assets[0]) {
        await handleImageSelected(result.assets[0].uri);
      }
    } catch (error) {
      console.error('Camera error:', error);
      const errorOptions = showErrorPopup(
        t('profile_picture.error'),
        t('profile_picture.camera_error')
      );
      showPopupWithAutoClose(errorOptions);
    }
  };

  const handleGalleryPress = async () => {
    setIsBottomSheetVisible(false);

    // Wait for bottom sheet animation to complete on iOS
    if (Platform.OS === 'ios') {
      await new Promise((resolve) => setTimeout(resolve, 300));
    }

    const hasPermission = await requestGalleryPermission();
    if (!hasPermission) return;

    try {
      const ImagePicker = await import('expo-image-picker');
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (!result.canceled && result.assets[0]) {
        await handleImageSelected(result.assets[0].uri);
      }
    } catch (error) {
      console.error('Gallery error:', error);
      const errorOptions = showErrorPopup(
        t('profile_picture.error'),
        t('profile_picture.gallery_error')
      );
      showPopupWithAutoClose(errorOptions);
    }
  };

  const handleImageSelected = async (uri: string) => {
    setIsUpdating(true);
    try {
      await updateProfileImage(uri);
      await trackEvent('profile_picture_updated', {
        source: 'camera_or_gallery',
        platform: Platform.OS,
      });
    } catch (error) {
      console.error('Error updating profile image:', error);
      const errorOptions = showErrorPopup(
        t('profile_picture.error'),
        t('profile_picture.update_error')
      );
      showPopupWithAutoClose(errorOptions);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDeletePress = async () => {
    setIsBottomSheetVisible(false);

    // Wait for bottom sheet animation to complete before showing confirmation popup
    await new Promise((resolve) => setTimeout(resolve, 300));

    showPopupWithAutoClose({
      title: t('profile_picture.delete_title'),
      message: t('profile_picture.delete_message'),
      type: 'normal',
      primaryAction: {
        text: t('profile_picture.delete'),
        onPress: async () => {
          setIsUpdating(true);
          try {
            await updateProfileImage(null);
            await trackEvent('profile_picture_deleted', {
              platform: Platform.OS,
            });
            // Navigate back immediately after successful deletion
            navigation.goBack();
          } catch (error) {
            console.error('Error deleting profile image:', error);
            const errorOptions = showErrorPopup(
              t('profile_picture.error'),
              t('profile_picture.delete_error')
            );
            showPopupWithAutoClose(errorOptions);
          } finally {
            setIsUpdating(false);
          }
        },
      },
      secondaryAction: {
        text: t('profile_screen.cancel'),
        onPress: () => {},
      },
    });
  };

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right']}>
      <StatusBar
        barStyle={colors.background.primary === '#FFFFFF' ? 'dark-content' : 'light-content'}
        backgroundColor={colors.background.primary}
      />

      {/* Header */}
      <View style={styles.header}>
        <BackButton
          onPress={handleBack}
          color={colors.text.primary}
          label={t('profile_picture.title')}
          labelStyle={typography.heading2}
        />
        <TouchableOpacity onPress={handleEditPress} style={styles.editButton}>
          <EditIcon width={scaleSize(24)} height={scaleSize(24)} color={colors.text.primary} />
        </TouchableOpacity>
      </View>

      {/* Profile Picture */}
      <View style={styles.imageContainer}>
        {imageUri ? (
          <Image source={{ uri: imageUri }} style={styles.profileImage} />
        ) : (
          <View style={styles.placeholderContainer}>
            <GlobalText
              style={[
                typography.heading1,
                styles.placeholderText,
                { color: colors.background.primary },
              ]}
            >
              {userProfile?.full_name?.charAt(0).toUpperCase() || '?'}
            </GlobalText>
          </View>
        )}
      </View>

      {/* Bottom Sheet */}
      <BottomSheet
        visible={isBottomSheetVisible}
        onClose={handleCloseBottomSheet}
        height={scaleSize(260)}
        containerStyle={{
          // padding: scaleSize(16),
          gap: scaleSize(24),
        }}
      >
        {/* Header with close button and title */}
        <View style={styles.bottomSheetHeader}>
          <TouchableOpacity onPress={handleCloseBottomSheet} style={styles.closeButton}>
            <CloseIcon size={scaleSize(24)} color={colors.text.primary} />
          </TouchableOpacity>
          <GlobalText
            style={[typography.heading2, styles.bottomSheetTitle, { color: colors.text.primary }]}
          >
            {t('profile_picture.edit_photo')}
          </GlobalText>
        </View>

        {/* Menu Options */}
        <TouchableOpacity
          style={styles.menuOption}
          onPress={handleCameraPress}
          disabled={isUpdating}
        >
          <CameraIcon width={scaleSize(24)} height={scaleSize(24)} color={colors.text.primary} />
          <GlobalText
            style={[typography.bodyText, styles.menuOptionText, { color: colors.text.primary }]}
          >
            {t('profile_picture.camera')}
          </GlobalText>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.menuOption}
          onPress={handleGalleryPress}
          disabled={isUpdating}
        >
          <PictureIcon width={scaleSize(24)} height={scaleSize(24)} color={colors.text.primary} />
          <GlobalText
            style={[typography.bodyText, styles.menuOptionText, { color: colors.text.primary }]}
          >
            {t('profile_picture.gallery')}
          </GlobalText>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.menuOption}
          onPress={handleDeletePress}
          disabled={isUpdating}
        >
          <DeleteIcon width={scaleSize(24)} height={scaleSize(24)} color={colors.text.primary} />
          <GlobalText
            style={[typography.bodyText, styles.menuOptionText, { color: colors.text.primary }]}
          >
            {t('profile_picture.delete')}
          </GlobalText>
        </TouchableOpacity>
      </BottomSheet>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background.primary,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: scaleSize(16),
      paddingVertical: scaleSize(12),
    },
    editButton: {
      padding: scaleSize(8),
    },
    imageContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    profileImage: {
      width: '100%',
      aspectRatio: 1,
    },
    placeholderContainer: {
      width: scaleSize(250),
      height: scaleSize(250),
      borderRadius: scaleSize(125),
      backgroundColor: '#D4AF37',
      justifyContent: 'center',
      alignItems: 'center',
    },
    placeholderText: {
      color: '#000000',
      fontSize: scaleFontSize(80),
      fontWeight: 'bold',
    },
    bottomSheetHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleSize(12),
    },
    bottomSheetTitle: {},
    closeButton: {
      padding: scaleSize(4),
    },
    menuOption: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: scaleSize(4),
      gap: scaleSize(24),
    },
    menuOptionText: {},
  });

export default ProfilePictureScreen;
