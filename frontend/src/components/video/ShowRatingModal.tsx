import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Keyboard,
  Platform,
  Animated,
  Dimensions,
  Modal,
} from 'react-native';
import GlobalText from '../common/GlobalText';
import CloseIcon from '@assets/CloseIcon';
import { LinearGradient } from 'expo-linear-gradient';
import { typography } from 'theme/typography';
import { scaleSize } from '@/utils/responsiveUtils';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { getShowRatingStats, rateShow } from '../../api/rating';

interface ShowRatingModalProps {
  visible: boolean;
  showId: number;
  onClose: () => void;
  onSubmitSuccess?: () => void;
}

const STAR_COUNT = 5;
const SCREEN_HEIGHT = Dimensions.get('window').height;

const ShowRatingModal: React.FC<ShowRatingModalProps> = ({
  visible,
  showId,
  onClose,
  onSubmitSuccess,
}) => {
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();
  const [selectedRating, setSelectedRating] = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  // Smooth keyboard-aware animation
  const translateY = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  // Fade in on mount
  useEffect(() => {
    if (visible) {
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 250,
        useNativeDriver: true,
      }).start();
    } else {
      fadeAnim.setValue(0);
    }
  }, [visible, fadeAnim]);

  // Smooth keyboard shift
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const onKeyboardShow = (e: any) => {
      const keyboardHeight = e.endCoordinates.height;
      // Android keyboards are often taller (suggestion bar etc.), so shift more
      const factor = Platform.OS === 'android' ? 0.45 : 0.35;
      const cap = Platform.OS === 'android' ? 0.2 : 0.15;
      const shift = Math.min(keyboardHeight * factor, SCREEN_HEIGHT * cap);
      Animated.spring(translateY, {
        toValue: -shift,
        useNativeDriver: true,
        damping: 20,
        stiffness: 150,
      }).start();
    };

    const onKeyboardHide = () => {
      Animated.spring(translateY, {
        toValue: 0,
        useNativeDriver: true,
        damping: 20,
        stiffness: 150,
      }).start();
    };

    const showSub = Keyboard.addListener(showEvent, onKeyboardShow);
    const hideSub = Keyboard.addListener(hideEvent, onKeyboardHide);

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [translateY]);

  // Reset state and fetch existing rating when modal becomes visible
  useEffect(() => {
    if (!visible) return;

    // Always reset to clean state first
    setSelectedRating(0);
    setComment('');
    setSubmitted(false);
    setSubmitting(false);

    if (!showId) return;

    const fetchExistingRating = async () => {
      try {
        const response = await getShowRatingStats(showId);
        const data = response.data;
        if (data.user_rating) {
          setSelectedRating(data.user_rating);
        }
        if (data.user_comment) {
          setComment(data.user_comment);
        }
      } catch {
        // Silent fail - keep the clean state
      }
    };

    fetchExistingRating();
  }, [visible, showId]);

  // Reset state when modal closes
  useEffect(() => {
    if (!visible) {
      setSelectedRating(0);
      setComment('');
      setSubmitting(false);
      setSubmitted(false);
      translateY.setValue(0);
    }
  }, [visible, translateY]);

  const handleClose = useCallback(() => {
    Keyboard.dismiss();
    onClose();
  }, [onClose]);

  const handleSubmit = useCallback(async () => {
    if (submitting || submitted) return;

    Keyboard.dismiss();
    setSubmitting(true);

    try {
      await rateShow(showId, {
        rating: selectedRating > 0 ? selectedRating : undefined,
        comment: comment.trim() || undefined,
      });
      setSubmitting(false);
      setSubmitted(true);
      onSubmitSuccess?.();
      // Auto-close after showing "Submitted" state
      setTimeout(() => {
        onClose();
      }, 1500);
    } catch {
      setSubmitting(false);
      setSubmitted(true);
      // Still show submitted and close even on error
      setTimeout(() => {
        onClose();
      }, 1500);
    }
  }, [showId, selectedRating, comment, submitting, submitted, onClose, onSubmitSuccess]);

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="none"
      statusBarTranslucent={true}
      onRequestClose={handleClose}
    >
      <View style={styles.overlay}>
        <Animated.View style={[styles.backdrop, { opacity: fadeAnim }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
        </Animated.View>

        <Animated.View
          style={[
            styles.centerWrap,
            {
              opacity: fadeAnim,
              transform: [
                { translateY },
                {
                  scale: fadeAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.95, 1],
                  }),
                },
              ],
            },
          ]}
        >
          <LinearGradient
            colors={
              [
                isDark ? '#3D1A1A' : '#F5E0E0',
                colors.background.primary,
                colors.background.primary,
              ] as [string, string, string]
            }
            locations={[0, 0.3, 1]}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={[styles.container, { borderColor: colors.border.secondary, borderWidth: 1.5 }]}
          >
            {/* Close Button */}
            <TouchableOpacity
              style={styles.closeButton}
              onPress={handleClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <CloseIcon size={20} color={colors.text.muted} />
            </TouchableOpacity>

            {/* Title */}
            <GlobalText style={[typography.heading2, styles.title, { color: colors.text.primary }]}>
              {t('show_rating_modal.title', 'Loving the drama so far?')}
            </GlobalText>

            {/* Subtitle */}
            <GlobalText
              style={[typography.bodyText, styles.subtitle, { color: colors.text.muted }]}
            >
              {t('show_rating_modal.subtitle', 'Tap to rate and tell us what you think!')}
            </GlobalText>

            {/* Star Rating */}
            <View style={styles.starsRow}>
              {Array.from({ length: STAR_COUNT }, (_, i) => {
                const starNumber = i + 1;
                const isFilled = starNumber <= selectedRating;
                return (
                  <Pressable
                    key={starNumber}
                    onPress={() => setSelectedRating(starNumber)}
                    style={styles.starPressable}
                  >
                    <GlobalText style={[styles.starIcon, isFilled && styles.starFilled]}>
                      {isFilled ? '\u2605' : '\u2606'}
                    </GlobalText>
                  </Pressable>
                );
              })}
            </View>

            {/* Comment Input */}
            <TextInput
              style={[
                styles.commentInput,
                {
                  backgroundColor: colors.background.input,
                  borderColor: colors.border.primary,
                  color: colors.text.primary,
                },
              ]}
              placeholder={t(
                'show_rating_modal.comment_placeholder',
                'Share your thoughts on the story, subtitles, voice acting, or anything else'
              )}
              placeholderTextColor={colors.text.disabled}
              value={comment}
              onChangeText={setComment}
              multiline
              numberOfLines={4}
              textAlignVertical="top"
              maxLength={1000}
            />

            {/* Submit Button */}
            <TouchableOpacity
              onPress={handleSubmit}
              activeOpacity={0.8}
              disabled={submitting || submitted}
            >
              <LinearGradient
                colors={[
                  colors.brand.gradientStart,
                  colors.brand.gradientMid,
                  colors.brand.gradientEnd,
                ]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={[styles.submitButton, submitting && styles.disabledButton]}
              >
                {submitting ? (
                  <View style={styles.submitRow}>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                    <GlobalText
                      style={[
                        typography.bodyText,
                        { color: '#FFFFFF', fontWeight: '600', marginLeft: scaleSize(8) },
                      ]}
                    >
                      {t('show_rating_modal.submitting', 'Submitting...')}
                    </GlobalText>
                  </View>
                ) : submitted ? (
                  <GlobalText
                    style={[typography.bodyText, { color: '#FFFFFF', fontWeight: '600' }]}
                  >
                    {t('show_rating_modal.submit_success', 'Thanks for your feedback!')}
                  </GlobalText>
                ) : (
                  <GlobalText
                    style={[typography.bodyText, { color: '#FFFFFF', fontWeight: '600' }]}
                  >
                    {t('show_rating_modal.submit', 'Submit')}
                  </GlobalText>
                )}
              </LinearGradient>
            </TouchableOpacity>
          </LinearGradient>
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
  },
  centerWrap: {
    width: '85%',
    maxWidth: scaleSize(340),
  },
  container: {
    borderRadius: scaleSize(16),
    padding: scaleSize(24),
    paddingTop: scaleSize(32),
  },
  closeButton: {
    position: 'absolute',
    top: scaleSize(12),
    right: scaleSize(12),
    zIndex: 1,
  },
  title: {
    textAlign: 'center',
    marginBottom: scaleSize(8),
  },
  subtitle: {
    textAlign: 'center',
    marginBottom: scaleSize(20),
    lineHeight: 20,
  },
  starsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: scaleSize(8),
    marginBottom: scaleSize(20),
  },
  starPressable: {
    padding: scaleSize(4),
  },
  starIcon: {
    fontSize: scaleSize(32),
    color: '#5C5C5C',
  },
  starFilled: {
    color: '#ffcc00eb',
  },
  commentInput: {
    borderWidth: 1,
    borderRadius: scaleSize(8),
    paddingHorizontal: scaleSize(14),
    paddingVertical: scaleSize(12),
    fontSize: scaleSize(14),
    fontFamily: 'Roboto_400Regular',
    minHeight: scaleSize(100),
    marginBottom: scaleSize(20),
  },
  submitButton: {
    borderRadius: scaleSize(25),
    paddingVertical: scaleSize(12),
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledButton: {
    opacity: 0.6,
  },
  submitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  greenTick: {
    width: scaleSize(20),
    height: scaleSize(20),
    borderRadius: scaleSize(10),
    backgroundColor: '#22C55E',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: scaleSize(8),
  },
});

export default ShowRatingModal;
