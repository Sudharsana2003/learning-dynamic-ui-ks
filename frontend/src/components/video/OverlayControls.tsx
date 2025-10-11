import React from "react";
import { View, TouchableOpacity, Text, Dimensions } from "react-native";

import SettingsIcon from "@assets/videoPlayer/settings.svg";
import AddToListIcon from "@assets/videoPlayer/AddToList.svg";
import AddToListFilledIcon from "@assets/videoPlayer/AddToListFilledIcon.svg";
import PlaylistIcon from "@assets/videoPlayer/episodPlayIcon.svg";
import ShareIcon from "@assets/videoPlayer/shareIcon.svg";
import { typography } from "theme/typography";
import { useTranslation } from "react-i18next";

const { height } = Dimensions.get("window");

const OverlayControls: React.FC<any> = ({
  onSettingsPress,
  onAddToList,
  isInList,
  onShare,
  onEpisodesPress,
}) => {
  const { t } = useTranslation();
  
  return (
  <View
    style={{
      position: "absolute",
      top: height * 0.46,
      right: 10,
      zIndex: 15,
      alignItems: "center",
    }}
  >
    {/* Settings */}
    <TouchableOpacity
      onPress={onSettingsPress}
      style={{ marginVertical: 12, alignItems: "center" }}
    >
      <SettingsIcon width={30} height={30} />
      <Text style={[typography.smallText, { fontSize: 12, marginTop: 4 }]}>
        {t("overlay_controls.settings")}
      </Text>
    </TouchableOpacity>

    {/* Add to List */}
    <TouchableOpacity
      onPress={onAddToList}
      style={{ marginVertical: 12, alignItems: "center", zIndex: 20 }}
    >
      {isInList ? (
        <AddToListFilledIcon width={30} height={30} />
      ) : (
        <AddToListIcon width={30} height={30} />
      )}
      <Text style={[typography.smallText, { fontSize: 12, marginTop: 4 }]}>
        {isInList ? t("overlay_controls.added") : t("overlay_controls.my_list")}
      </Text>
    </TouchableOpacity>

    {/* Episodes */}
    <TouchableOpacity
      onPress={onEpisodesPress}
      style={{ marginVertical: 12, alignItems: "center" }}
    >
      <PlaylistIcon width={30} height={30} />
      <Text style={[typography.smallText, { fontSize: 12, marginTop: 4 }]}>
        {t("overlay_controls.episodes")}
      </Text>
    </TouchableOpacity>

    {/* Share */}
    <TouchableOpacity
      onPress={onShare}
      style={{ marginVertical: 12, alignItems: "center" }}
    >
      <ShareIcon width={30} height={30} />
      <Text style={[typography.smallText, { fontSize: 12, marginTop: 4 }]}>
        {t("overlay_controls.share")}
      </Text>
    </TouchableOpacity>
  </View>
  );
};

export default OverlayControls;
