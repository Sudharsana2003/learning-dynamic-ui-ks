import React from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
} from "react-native";
import CoinsPurchaseIcon from "../../assets/topBar/CoinsPurchaseIcon.svg";
import SearchIcon from "../../assets/topBar/Search.svg";
import Logo from "../../assets/topBar/Logo.svg";
import { typography } from "theme/typography";

type Props = {
  onPressSearch: () => void;
}

const Topbar = React.memo(
  ({ onPressSearch }: Props) => {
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
            <Text style={[styles.headerIconText, typography.smallText]}>Search </Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.coinBtn}>
            <CoinsPurchaseIcon width={32} height={32} />
          </TouchableOpacity>
        </View>
      </View>
    );
  }
);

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
  headerIconText: { color: "#fff", fontSize: 12 },
  coinBtn: {
    width: 32,
    height: 32,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
});

export default Topbar;
