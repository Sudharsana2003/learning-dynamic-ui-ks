import { updateThemePreference as updateThemeAPI } from "@/api/user";

export type ThemePreference = "system" | "light" | "dark";

/**
 * Update theme preference on server
 */
export const updateThemePreference = async (
  theme: ThemePreference
): Promise<void> => {
  await updateThemeAPI(theme);
};
