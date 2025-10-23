import React, { useMemo, useState, useEffect, useRef } from "react";
import {
  Modal,
  View,
  TouchableOpacity,
  Text,
  ScrollView,
  Animated,
} from "react-native";
import { typography } from "theme/typography";
import { useTranslation } from "react-i18next";
import {
  scaleSize,
  scaleFontSize,
  getResponsiveSpacing,
} from "../utils/responsiveUtils";

interface StyledCalendarProps {
  visible: boolean;
  value?: string; // DD/MM/YYYY
  onClose: () => void;
  onChange: (formattedDob: string) => void; // returns DD/MM/YYYY
  minYearsAgo?: number; // default 100
  minYearAbsolute?: number; // fallback if needed when calculating range
  maxYearsAgo?: number; // default 13 (i.e. must be at least 13)
}

const parseDob = (dob?: string): Date | null => {
  if (!dob) return null;
  const parts = dob.split("/");
  if (parts.length !== 3) return null;
  const [dd, mm, yyyy] = parts.map(Number);
  const d = new Date(yyyy, mm - 1, dd);
  return isNaN(d.getTime()) ? null : d;
};

const formatDob = (d: Date) => {
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
};

const StyledCalendar: React.FC<StyledCalendarProps> = ({
  visible,
  value,
  onClose,
  onChange,
  minYearsAgo = 100,
  maxYearsAgo = 13,
}) => {
  const { t } = useTranslation();
  const today = useMemo(() => new Date(), []);

  const maxSelectable = useMemo(
    () =>
      new Date(
        today.getFullYear() - maxYearsAgo,
        today.getMonth(),
        today.getDate()
      ),
    [today, maxYearsAgo]
  );

  const minSelectable = useMemo(
    () =>
      new Date(
        today.getFullYear() - minYearsAgo,
        today.getMonth(),
        today.getDate()
      ),
    [today, minYearsAgo]
  );

  const initial = parseDob(value) || maxSelectable;
  const [selectedMonth, setSelectedMonth] = useState<number>(
    initial.getMonth()
  );
  const [selectedDay, setSelectedDay] = useState<number>(initial.getDate());
  const [selectedYear, setSelectedYear] = useState<number>(
    initial.getFullYear()
  );

  useEffect(() => {
    const parsed = parseDob(value);
    if (parsed) {
      setSelectedMonth(parsed.getMonth());
      setSelectedDay(parsed.getDate());
      setSelectedYear(parsed.getFullYear());
    }
  }, [value]);

  const monthNames = [
    t("styled_calendar.months.january"),
    t("styled_calendar.months.february"),
    t("styled_calendar.months.march"),
    t("styled_calendar.months.april"),
    t("styled_calendar.months.may"),
    t("styled_calendar.months.june"),
    t("styled_calendar.months.july"),
    t("styled_calendar.months.august"),
    t("styled_calendar.months.september"),
    t("styled_calendar.months.october"),
    t("styled_calendar.months.november"),
    t("styled_calendar.months.december"),
  ];

  const years = useMemo(() => {
    const arr: number[] = [];
    for (
      let y = minSelectable.getFullYear();
      y <= maxSelectable.getFullYear();
      y++
    ) {
      arr.push(y);
    }
    return arr;
  }, [minSelectable, maxSelectable]);

  const getDaysInMonth = (month: number, year: number) => {
    return new Date(year, month + 1, 0).getDate();
  };

  const days = useMemo(() => {
    const daysInMonth = getDaysInMonth(selectedMonth, selectedYear);
    const arr: number[] = [];
    for (let d = 1; d <= daysInMonth; d++) {
      arr.push(d);
    }
    return arr;
  }, [selectedMonth, selectedYear]);

  const handleSetDate = () => {
    const newDate = new Date(selectedYear, selectedMonth, selectedDay);
    onChange(formatDob(newDate));
    onClose();
  };

  const SpinnerColumn = ({
    data,
    selectedValue,
    onSelect,
    renderItem,
  }: {
    data: any[];
    selectedValue: any;
    onSelect: (value: any) => void;
    renderItem: (
      item: any,
      isSelected: boolean,
      position: "top" | "center" | "bottom"
    ) => React.ReactNode;
  }) => {
    const selectedIndex = data.findIndex((item) => item === selectedValue);

    // Scaled values for consistent positioning
    const columnHeight = scaleSize(216);
    const rowHeight = scaleSize(48);
    const gapHeight = scaleSize(36);
    const totalRowHeight = rowHeight + gapHeight; // scaleSize(84)
    const verticalPadding = columnHeight / 2 - rowHeight / 2; // Center the selected item properly

    return (
      <View
        style={{
          flex: 1,
          height: columnHeight,
          marginHorizontal: scaleSize(8),
          overflow: "hidden", // Prevent content overflow
        }}
      >
        {/* Scrollable content */}
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingVertical: verticalPadding,
            paddingBottom: verticalPadding + scaleSize(10), // Extra padding at bottom
          }}
          snapToInterval={totalRowHeight}
          decelerationRate="fast"
          style={{ height: columnHeight }} // Explicit height constraint
          onMomentumScrollEnd={(event) => {
            const index = Math.round(
              event.nativeEvent.contentOffset.y / totalRowHeight
            );
            const clampedIndex = Math.max(0, Math.min(index, data.length - 1));
            onSelect(data[clampedIndex]);
          }}
          contentOffset={{ x: 0, y: selectedIndex * totalRowHeight }}
        >
          {data.map((item, index) => {
            const isSelected = item === selectedValue;
            const relativePosition = index - selectedIndex;
            let position: "top" | "center" | "bottom";

            if (relativePosition === -1) position = "top";
            else if (relativePosition === 0) position = "center";
            else if (relativePosition === 1) position = "bottom";
            else position = "center"; // fallback

            return (
              <View
                key={index}
                style={{
                  height: totalRowHeight,
                  justifyContent: "center",
                  alignItems: "center",
                  paddingBottom: scaleSize(4), // Prevent text clipping at bottom
                }}
              >
                <TouchableOpacity
                  style={{
                    height: rowHeight,
                    justifyContent: "center",
                    alignItems: "center",
                    opacity: isSelected ? 1 : 0.5,
                    paddingVertical: scaleSize(4), // Extra padding for text
                  }}
                  onPress={() => onSelect(item)}
                >
                  {renderItem(item, isSelected, position)}
                </TouchableOpacity>
              </View>
            );
          })}
        </ScrollView>

        {/* Fixed overlay with borders */}
        <View
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: columnHeight,
            pointerEvents: "none", // Allow touches to pass through
          }}
        >
          {/* First row border (under top visible row) */}
          <View
            style={{
              position: "absolute",
              top: totalRowHeight, // After first row
              left: 0,
              right: 0,
              height: 1,
              backgroundColor: "#FFFFFF",
            }}
          />

          {/* Second row border (under center/selected row) */}
          <View
            style={{
              position: "absolute",
              top: totalRowHeight * 2, // After second row
              left: 0,
              right: 0,
              height: 1,
              backgroundColor: "#FFFFFF",
            }}
          />
        </View>
      </View>
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <TouchableOpacity
        style={{
          flex: 1,
          backgroundColor: "rgba(0,0,0,0.8)",
          justifyContent: "center",
          padding: getResponsiveSpacing(20),
        }}
        activeOpacity={1}
        onPress={onClose}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={(e) => e.stopPropagation()}
        >
          <View
            style={{
              backgroundColor: "#000000",
              borderRadius: scaleSize(8),
              padding: getResponsiveSpacing(24),
              borderWidth: 0.3,
              borderColor: "#FFFFFF",
              minHeight: scaleSize(240),
            }}
          >
            {/* Title */}
            <Text
              style={[
                typography.heading1,
                {
                  color: "#fff",
                  marginBottom: getResponsiveSpacing(24),
                },
              ]}
            >
              Set date
            </Text>

            {/* Spinner Container */}
            <View
              style={{
                flexDirection: "row",
                height: scaleSize(216),
                marginBottom: getResponsiveSpacing(24),
                marginHorizontal: -scaleSize(8), // Compensate for column margins
              }}
            >
              {/* Month Spinner */}
              <SpinnerColumn
                data={monthNames}
                selectedValue={monthNames[selectedMonth]}
                onSelect={(monthName) => {
                  const monthIndex = monthNames.indexOf(monthName);
                  setSelectedMonth(monthIndex);
                  // Adjust day if it's invalid for the new month
                  const daysInNewMonth = getDaysInMonth(
                    monthIndex,
                    selectedYear
                  );
                  if (selectedDay > daysInNewMonth) {
                    setSelectedDay(daysInNewMonth);
                  }
                }}
                renderItem={(monthName, isSelected, position) => (
                  <Text
                    style={[
                      typography.heading2,
                      {
                        color: isSelected ? "#fff" : "#666",
                        fontSize: scaleFontSize(18),
                        fontWeight: isSelected ? "600" : "400",
                      },
                    ]}
                  >
                    {monthName.slice(0, 3)}
                  </Text>
                )}
              />

              {/* Day Spinner */}
              <SpinnerColumn
                data={days}
                selectedValue={selectedDay}
                onSelect={setSelectedDay}
                renderItem={(day, isSelected, position) => (
                  <Text
                    style={[
                      typography.heading2,
                      {
                        color: isSelected ? "#fff" : "#666",
                        fontSize: scaleFontSize(18),
                        fontWeight: isSelected ? "600" : "400",
                      },
                    ]}
                  >
                    {day}
                  </Text>
                )}
              />

              {/* Year Spinner */}
              <SpinnerColumn
                data={years}
                selectedValue={selectedYear}
                onSelect={(year) => {
                  setSelectedYear(year);
                  // Adjust day if it's invalid for the new year (leap year)
                  const daysInMonth = getDaysInMonth(selectedMonth, year);
                  if (selectedDay > daysInMonth) {
                    setSelectedDay(daysInMonth);
                  }
                }}
                renderItem={(year, isSelected, position) => (
                  <Text
                    style={[
                      typography.heading2,
                      {
                        color: isSelected ? "#fff" : "#666",
                        fontSize: scaleFontSize(18),
                        fontWeight: isSelected ? "600" : "400",
                      },
                    ]}
                  >
                    {year}
                  </Text>
                )}
              />
            </View>

            {/* Info Text */}
            <Text
              style={{
                color: "#666",
                fontSize: scaleFontSize(12),
                textAlign: "center",
                marginBottom: getResponsiveSpacing(24),
              }}
            >
              {t("styled_calendar.date_range_info", {
                minYear: minSelectable.getFullYear(),
                maxYear: maxSelectable.getFullYear(),
                maxYearsAgo,
              })}
            </Text>

            {/* Buttons */}
            <View
              style={{
                flexDirection: "row",
                justifyContent: "flex-end",
                gap: getResponsiveSpacing(24),
              }}
            >
              <TouchableOpacity onPress={onClose}>
                <Text
                  style={[
                    typography.bodyText,
                    {
                      color: "#929596",
                      fontSize: scaleFontSize(16),
                    },
                  ]}
                >
                  CANCEL
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleSetDate}>
                <Text
                  style={[
                    typography.bodyText,
                    {
                      color: "#CF2E4E",
                      fontSize: scaleFontSize(16),
                      fontWeight: "600",
                    },
                  ]}
                >
                  SET
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
};

export default StyledCalendar;
