import React from 'react';
import { View, StyleSheet, Pressable, Image, Alert, Platform } from 'react-native';
import { useTranslation } from 'react-i18next';
import GlobalText from '../common/GlobalText';
import { scaleSize } from '../../utils/responsiveUtils';
import UploadIcon from '@/assets/helpPage/uploadIcon.svg';
import { useTheme } from '@/contexts/ThemeContext';

interface ImageUploaderProps {
  label: string;
  images: string[];
  onImagesChange: (images: string[]) => void;
  maxImages?: number;
  maxSizeMB?: number;
}

const ImageUploader: React.FC<ImageUploaderProps> = ({
  label,
  images,
  onImagesChange,
  maxImages = 3,
  maxSizeMB = 10,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();

  const requestPermission = async () => {
    if (Platform.OS !== 'web') {
      const ImagePicker = await import('expo-image-picker');
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          t('image_uploader.permission_required', 'Permission Required'),
          t(
            'image_uploader.permission_message',
            'Please grant camera roll permissions to upload images.'
          )
        );
        return false;
      }
    }
    return true;
  };

  const handlePickImage = async () => {
    const hasPermission = await requestPermission();
    if (!hasPermission) return;

    try {
      const ImagePicker = await import('expo-image-picker');
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: false,
        quality: 0.8,
        allowsMultipleSelection: false,
      });

      if (!result.canceled && result.assets[0]) {
        const newImage = result.assets[0].uri;
        if (images.length < maxImages) {
          onImagesChange([...images, newImage]);
        } else {
          Alert.alert(
            t('image_uploader.max_images_title', 'Maximum Images'),
            t(
              'image_uploader.max_images_message',
              'You can only upload up to {{maxImages}} images.',
              { maxImages }
            )
          );
        }
      }
    } catch (error) {
      console.error('Error picking image:', error);
      Alert.alert(
        t('image_uploader.error_title', 'Error'),
        t('image_uploader.error_message', 'Failed to pick image. Please try again.')
      );
    }
  };

  const handleRemoveImage = (index: number) => {
    const newImages = images.filter((_, i) => i !== index);
    onImagesChange(newImages);
  };

  // Initial empty state - large tap to upload box
  if (images.length === 0) {
    return (
      <View style={styles.container}>
        <GlobalText style={[styles.label, { color: colors.text.primary }]}>{label}</GlobalText>

        <Pressable
          style={[
            styles.emptyUploadBox,
            { borderColor: colors.border.primary, backgroundColor: colors.background.input },
          ]}
          onPress={handlePickImage}
        >
          <UploadIcon width={scaleSize(32)} height={scaleSize(32)} />
          <GlobalText style={[styles.tapToUploadText, { color: colors.text.muted }]}>
            {t('image_uploader.tap_to_upload', 'Tap to upload')}
          </GlobalText>
          <GlobalText style={[styles.helperTextInside, { color: colors.brand.primary }]}>
            {t('image_uploader.file_format', 'PNG, JPG up to {{maxSizeMB}}MB', {
              maxSizeMB,
            })}
          </GlobalText>
        </Pressable>
      </View>
    );
  }

  // After images are uploaded - show thumbnails with add more option
  return (
    <View style={styles.container}>
      <GlobalText style={[styles.label, { color: colors.text.primary }]}>{label}</GlobalText>

      <View style={styles.imagesContainer}>
        {/* Display uploaded images */}
        {images.map((uri, index) => (
          <View key={index} style={styles.imageWrapper}>
            <Image source={{ uri }} style={styles.thumbnail} />
            <Pressable style={styles.removeButton} onPress={() => handleRemoveImage(index)}>
              <View style={styles.removeIcon}>
                <View style={[styles.removeLine1, { backgroundColor: colors.text.primary }]} />
                <View style={[styles.removeLine2, { backgroundColor: colors.text.primary }]} />
              </View>
            </Pressable>
          </View>
        ))}

        {/* Add image button */}
        {images.length < maxImages && (
          <Pressable
            style={[styles.uploadBox, { borderColor: colors.text.primary }]}
            onPress={handlePickImage}
          >
            <View style={styles.plusIcon}>
              <View style={[styles.plusHorizontal, { backgroundColor: colors.brand.primary }]} />
              <View style={[styles.plusVertical, { backgroundColor: colors.brand.primary }]} />
            </View>
            <GlobalText style={[styles.uploadText, { color: colors.text.muted }]}>
              {t('image_uploader.add_image', 'Add image')}
            </GlobalText>
          </Pressable>
        )}
      </View>

      <GlobalText style={[styles.helperText, { color: colors.brand.primary }]}>
        {t('image_uploader.file_format', 'PNG, JPG up to {{maxSizeMB}}MB', {
          maxSizeMB,
        })}
      </GlobalText>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginBottom: scaleSize(20),
  },
  label: {
    fontSize: scaleSize(14),
    fontFamily: 'Roboto_500Medium',
    marginBottom: scaleSize(12),
  },
  // Empty state - large upload box
  emptyUploadBox: {
    width: '100%',
    height: scaleSize(120),
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: scaleSize(8),
    justifyContent: 'center',
    alignItems: 'center',
  },
  tapToUploadText: {
    fontSize: scaleSize(14),
    fontFamily: 'Roboto_400Regular',
  },
  helperTextInside: {
    fontSize: scaleSize(12),
    fontFamily: 'Roboto_400Regular',
    marginTop: scaleSize(4),
  },
  // After images uploaded - thumbnail grid
  imagesContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: scaleSize(12),
  },
  imageWrapper: {
    position: 'relative',
    width: scaleSize(80),
    height: scaleSize(80),
    borderRadius: scaleSize(8),
    overflow: 'hidden',
  },
  thumbnail: {
    width: '100%',
    height: '100%',
    borderRadius: scaleSize(8),
  },
  removeButton: {
    position: 'absolute',
    top: scaleSize(4),
    right: scaleSize(4),
    width: scaleSize(20),
    height: scaleSize(20),
    borderRadius: scaleSize(10),
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  removeIcon: {
    width: scaleSize(10),
    height: scaleSize(10),
    justifyContent: 'center',
    alignItems: 'center',
  },
  removeLine1: {
    position: 'absolute',
    width: scaleSize(10),
    height: scaleSize(2),
    borderRadius: 1,
    transform: [{ rotate: '45deg' }],
  },
  removeLine2: {
    position: 'absolute',
    width: scaleSize(10),
    height: scaleSize(2),
    borderRadius: 1,
    transform: [{ rotate: '-45deg' }],
  },
  uploadBox: {
    width: scaleSize(80),
    height: scaleSize(80),
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: scaleSize(8),
    justifyContent: 'center',
    alignItems: 'center',
    gap: scaleSize(4),
  },
  plusIcon: {
    width: scaleSize(20),
    height: scaleSize(20),
    justifyContent: 'center',
    alignItems: 'center',
  },
  plusHorizontal: {
    position: 'absolute',
    width: scaleSize(16),
    height: scaleSize(2),
    borderRadius: 1,
  },
  plusVertical: {
    position: 'absolute',
    width: scaleSize(2),
    height: scaleSize(16),
    borderRadius: 1,
  },
  uploadText: {
    fontSize: scaleSize(10),
    fontFamily: 'Roboto_400Regular',
  },
  helperText: {
    fontSize: scaleSize(12),
    fontFamily: 'Roboto_400Regular',
    marginTop: scaleSize(8),
  },
});

export default ImageUploader;
