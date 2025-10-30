import React from "react";
import { View, StyleSheet, TouchableOpacity } from "react-native";
import GlobalText from '../common/GlobalText';
import CoinsPurchaseIcon from "../../assets/topBar/CoinsPurchaseIcon.svg";
import SearchIcon from "../../assets/topBar/Search.svg";
import Logo from "../../assets/topBar/Logo.svg";
import { typography } from "theme/typography";
import { useTranslation } from "react-i18next";
import { scaleSize, getResponsiveSpacing } from "../../utils/responsiveUtils";

type Props = {
  onPressSearch: () => void;
  onPressCoinPurchase: () => void;
};

const Topbar = React.memo(({ onPressSearch, onPressCoinPurchase }: Props) => {
  const { t } = useTranslation();
  return (
    <View style={styles.header}>
      <Logo width={26} height={36} />
      <View style={styles.headerActions}>
        <TouchableOpacity
          style={styles.headerIconBtn}
          onPress={onPressSearch}
          hitSlop={8}
        >
          <SearchIcon width={16} height={16} fill="#fff" />
          <GlobalText style={typography.smallText}>{t("topbar.search")} </GlobalText>
        </TouchableOpacity>
        <TouchableOpacity style={styles.coinBtn} onPress={onPressCoinPurchase}>
          <CoinsPurchaseIcon width={32} height={32} />
        </TouchableOpacity>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: getResponsiveSpacing(16),
    paddingTop: scaleSize(12),
    paddingBottom: scaleSize(8),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerActions: { 
    flexDirection: "row", 
    alignItems: "center", 
    gap: getResponsiveSpacing(16) 
  },
  headerIconBtn: { 
    flexDirection: "row", 
    alignItems: "center", 
    gap: scaleSize(6) 
  },
  coinBtn: {
    width: scaleSize(32),
    height: scaleSize(32),
    borderRadius: scaleSize(14),
    alignItems: "center",
    justifyContent: "center",
  },
});

export default Topbar;
