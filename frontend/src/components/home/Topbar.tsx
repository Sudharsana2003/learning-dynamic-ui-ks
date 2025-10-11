import React from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import CoinsPurchaseIcon from "../../assets/topBar/CoinsPurchaseIcon.svg";
import SearchIcon from "../../assets/topBar/Search.svg";
import Logo from "../../assets/topBar/Logo.svg";
import { typography } from "theme/typography";
import { useTranslation } from "react-i18next";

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
          <Text style={typography.smallText}>{t("topbar.search")} </Text>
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
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 16 },
  headerIconBtn: { flexDirection: "row", alignItems: "center", gap: 6 },
  coinBtn: {
    width: 32,
    height: 32,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
});

export default Topbar;
