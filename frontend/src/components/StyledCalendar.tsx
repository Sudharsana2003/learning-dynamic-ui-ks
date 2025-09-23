import React, { useMemo, useState, useEffect } from "react";
import { Modal, View, TouchableOpacity, Text, FlatList } from "react-native";
import { Calendar } from "react-native-calendars";
import { AntDesign } from "@expo/vector-icons";
import { typography } from "theme/typography";
import { useTranslation } from "react-i18next";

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

const localKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;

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
  const minYear = minSelectable.getFullYear();
  const maxYear = maxSelectable.getFullYear();

  const initial = parseDob(value) || maxSelectable;
  const [activeYear, setActiveYear] = useState<number>(initial.getFullYear());
  const [activeMonth, setActiveMonth] = useState<number>(initial.getMonth());
  const [selectedDate, setSelectedDate] = useState<Date | null>(
    parseDob(value)
  );
  const [showYearPicker, setShowYearPicker] = useState(false);
  const [showMonthPicker, setShowMonthPicker] = useState(false);

  useEffect(() => {
    const parsed = parseDob(value);
    if (parsed) {
      setSelectedDate(parsed);
      setActiveYear(parsed.getFullYear());
      setActiveMonth(parsed.getMonth());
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

  const years: number[] = useMemo(() => {
    const arr: number[] = [];
    for (let y = maxYear; y >= minYear; y--) arr.push(y);
    return arr;
  }, [minYear, maxYear]);

  const isDisabledDate = (d: Date) => d < minSelectable || d > maxSelectable;

  const onDayPress = (day: any) => {
    const [y, m, d] = day.dateString.split("-").map(Number);
    const picked = new Date(y, m - 1, d);
    if (isDisabledDate(picked)) return;
    setSelectedDate(picked);
    onChange(formatDob(picked));
    onClose();
  };

  const handleMonthChange = (dateString: string) => {
    const [y, m] = dateString.split("-").map(Number);
    setActiveYear(y);
    setActiveMonth(m - 1);
  };

  const markedDates = useMemo(() => {
    if (!selectedDate) return {};
    return {
      [localKey(selectedDate)]: {
        selected: true,
        selectedColor: "#5D3208",
        selectedTextColor: "#fff",
      },
    };
  }, [selectedDate]);

  const yearPicker = () => (
    <Modal
      visible={showYearPicker}
      transparent
      animationType="fade"
      onRequestClose={() => setShowYearPicker(false)}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: "rgba(0,0,0,0.7)",
          justifyContent: "center",
          padding: 24,
        }}
      >
        <View
          style={{
            backgroundColor: "#1E1E1E",
            borderRadius: 12,
            maxHeight: "70%",
            padding: 16,
          }}
        >
          <Text
            style={[typography.heading2, { color: "#fff", marginBottom: 12 }]}
          >
            {t("styled_calendar.select_year")}
          </Text>
          <FlatList
            data={years}
            keyExtractor={(item) => item.toString()}
            initialNumToRender={30}
            initialScrollIndex={
              years.indexOf(activeYear) > 5 ? years.indexOf(activeYear) - 3 : 0
            }
            getItemLayout={(_, index) => ({
              length: 48,
              offset: 48 * index,
              index,
            })}
            renderItem={({ item }) => {
              const selected = item === activeYear;
              return (
                <TouchableOpacity
                  style={{
                    paddingVertical: 12,
                    borderRadius: 6,
                    paddingHorizontal: 8,
                    backgroundColor: selected ? "#5D3208" : "transparent",
                  }}
                  onPress={() => {
                    setActiveYear(item);
                    if (selectedDate) {
                      const newDate = new Date(
                        item,
                        selectedDate.getMonth(),
                        selectedDate.getDate()
                      );
                      if (!isDisabledDate(newDate)) setSelectedDate(newDate);
                      else setSelectedDate(null);
                    }
                    setShowYearPicker(false);
                  }}
                >
                  <Text
                    style={{ color: "#fff", fontSize: 16, textAlign: "center" }}
                  >
                    {item}
                  </Text>
                </TouchableOpacity>
              );
            }}
          />
          <TouchableOpacity
            onPress={() => setShowYearPicker(false)}
            style={{ marginTop: 12, alignSelf: "flex-end" }}
          >
            <Text style={[typography.bodyText, { color: "#929596" }]}>
              {t("styled_calendar.close")}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );

  const monthPicker = () => (
    <Modal
      visible={showMonthPicker}
      transparent
      animationType="fade"
      onRequestClose={() => setShowMonthPicker(false)}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: "rgba(0,0,0,0.7)",
          justifyContent: "center",
          padding: 24,
        }}
      >
        <View
          style={{ backgroundColor: "#1E1E1E", borderRadius: 12, padding: 16 }}
        >
          <Text
            style={[typography.heading2, { color: "#fff", marginBottom: 12 }]}
          >
            {t("styled_calendar.select_month")}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {monthNames.map((mName, idx) => {
              const disabled =
                (activeYear === minYear && idx < minSelectable.getMonth()) ||
                (activeYear === maxYear && idx > maxSelectable.getMonth());
              const selected = idx === activeMonth;
              return (
                <TouchableOpacity
                  key={mName}
                  disabled={disabled}
                  onPress={() => {
                    setActiveMonth(idx);
                    if (selectedDate) {
                      const newDayMax = new Date(
                        activeYear,
                        idx + 1,
                        0
                      ).getDate();
                      const newDay = Math.min(
                        selectedDate.getDate(),
                        newDayMax
                      );
                      const newDate = new Date(activeYear, idx, newDay);
                      if (!isDisabledDate(newDate)) setSelectedDate(newDate);
                      else setSelectedDate(null);
                    }
                    setShowMonthPicker(false);
                  }}
                  style={{ width: "25%", padding: 8 }}
                >
                  <View
                    style={{
                      paddingVertical: 10,
                      borderRadius: 6,
                      backgroundColor: selected ? "#5D3208" : "#2A2A2A",
                      opacity: disabled ? 0.3 : 1,
                    }}
                  >
                    <Text
                      style={{
                        color: "#fff",
                        fontSize: 12,
                        textAlign: "center",
                      }}
                    >
                      {mName.slice(0, 3)}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
          <TouchableOpacity
            onPress={() => setShowMonthPicker(false)}
            style={{ marginTop: 16, alignSelf: "flex-end" }}
          >
            <Text style={[typography.bodyText, { color: "#929596" }]}>
              {t("styled_calendar.close")}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );

  const calendarHeader = (date: Date) => {
    const headerYear = date.getFullYear();
    const headerMonth = date.getMonth();
    const prevCalc = () => {
      let newMonth = headerMonth - 1;
      let newYear = headerYear;
      if (newMonth < 0) {
        newMonth = 11;
        newYear -= 1;
      }
      return { newMonth, newYear };
    };
    const nextCalc = () => {
      let newMonth = headerMonth + 1;
      let newYear = headerYear;
      if (newMonth > 11) {
        newMonth = 0;
        newYear += 1;
      }
      return { newMonth, newYear };
    };
    const { newMonth: prevMonth, newYear: prevYear } = prevCalc();
    const { newMonth: nextMonth, newYear: nextYear } = nextCalc();
    const canPrev = !(
      prevYear < minYear ||
      (prevYear === minYear && prevMonth < minSelectable.getMonth())
    );
    const canNext = !(
      nextYear > maxYear ||
      (nextYear === maxYear && nextMonth > maxSelectable.getMonth())
    );
    return (
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: 2,
          paddingBottom: 6,
          height: 38,
        }}
      >
        <TouchableOpacity
          disabled={!canPrev}
          onPress={() => {
            if (canPrev) {
              setActiveYear(prevYear);
              setActiveMonth(prevMonth);
            }
          }}
          style={{
            width: 38,
            height: 38,
            alignItems: "center",
            justifyContent: "center",
            opacity: canPrev ? 1 : 0.35,
          }}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        >
          <View
            style={{
              width: 28,
              height: 28,
              borderRadius: 14,
              backgroundColor: "#2F2F2F",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <AntDesign
              name="left"
              size={16}
              color={canPrev ? "#fff" : "#555"}
            />
          </View>
        </TouchableOpacity>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <TouchableOpacity
            onPress={() => setShowMonthPicker(true)}
            style={{ paddingHorizontal: 8, paddingVertical: 4 }}
          >
            <Text
              style={[typography.heading2, { color: "#fff", fontSize: 16 }]}
            >
              {monthNames[headerMonth]}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setShowYearPicker(true)}
            style={{ paddingHorizontal: 8, paddingVertical: 4 }}
          >
            <Text
              style={[typography.heading2, { color: "#D28B32", fontSize: 16 }]}
            >
              {headerYear}
            </Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity
          disabled={!canNext}
          onPress={() => {
            if (canNext) {
              setActiveYear(nextYear);
              setActiveMonth(nextMonth);
            }
          }}
          style={{
            width: 38,
            height: 38,
            alignItems: "center",
            justifyContent: "center",
            opacity: canNext ? 1 : 0.35,
          }}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        >
          <View
            style={{
              width: 28,
              height: 28,
              borderRadius: 14,
              backgroundColor: "#2F2F2F",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <AntDesign
              name="right"
              size={16}
              color={canNext ? "#fff" : "#555"}
            />
          </View>
        </TouchableOpacity>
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
      <View
        style={{
          flex: 1,
          backgroundColor: "rgba(0,0,0,0.6)",
          justifyContent: "center",
          padding: 20,
        }}
      >
        <View
          style={{ backgroundColor: "#1E1E1E", borderRadius: 12, padding: 16 }}
        >
          <Calendar
            initialDate={`${activeYear}-${String(activeMonth + 1).padStart(
              2,
              "0"
            )}-01`}
            current={`${activeYear}-${String(activeMonth + 1).padStart(
              2,
              "0"
            )}-01`}
            minDate={`${minYear}-01-01`}
            maxDate={`${maxYear}-12-31`}
            onDayPress={onDayPress}
            onMonthChange={(m) => handleMonthChange(m.dateString)}
            markedDates={markedDates}
            hideArrows
            renderHeader={calendarHeader}
            enableSwipeMonths
            hideExtraDays
            theme={{
              backgroundColor: "#1E1E1E",
              calendarBackground: "#1E1E1E",
              dayTextColor: "#fff",
              monthTextColor: "#fff",
              arrowColor: "#fff",
              todayTextColor: "#D28B32",
              selectedDayBackgroundColor: "#5D3208",
              selectedDayTextColor: "#fff",
            }}
          />
          <View
            style={{
              flexDirection: "row",
              justifyContent: "flex-end",
              marginTop: 8,
            }}
          >
            <TouchableOpacity
              onPress={onClose}
              style={{ paddingVertical: 6, paddingHorizontal: 14 }}
            >
              <Text style={[typography.bodyText, { color: "#929596" }]}>
                {t("styled_calendar.close")}
              </Text>
            </TouchableOpacity>
          </View>
          <Text
            style={{
              marginTop: 8,
              color: "#666",
              fontSize: 11,
              textAlign: "center",
            }}
          >
            {t("styled_calendar.date_range_info", {
              minYear,
              maxYear,
              maxYearsAgo,
            })}
          </Text>
        </View>
        {yearPicker()}
        {monthPicker()}
      </View>
    </Modal>
  );
};

export default StyledCalendar;
