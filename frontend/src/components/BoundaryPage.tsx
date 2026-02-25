import React from 'react';
import { View, StyleSheet } from 'react-native';
import GlobalText from './common/GlobalText';

interface BoundaryPageProps {
  height: number;
  message: string;
  /** 'header' puts text in bottom quarter, 'footer' puts text in top quarter */
  position: 'header' | 'footer';
}

const BoundaryPage: React.FC<BoundaryPageProps> = ({ height, message, position }) => (
  <View style={[styles.container, { height }]}>
    {/* Spacer (2/3 — user can never scroll here) */}
    {position === 'header' && <View style={styles.spacer} />}
    {/* Visible third with centered text */}
    <View style={styles.textSection}>
      <GlobalText style={styles.text}>{message}</GlobalText>
    </View>
    {position === 'footer' && <View style={styles.spacer} />}
  </View>
);

const styles = StyleSheet.create({
  container: {
    backgroundColor: 'black',
  },
  spacer: {
    flex: 3,
  },
  textSection: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  text: {
    color: 'white',
    fontSize: 16,
    opacity: 0.7,
  },
});

export default BoundaryPage;
