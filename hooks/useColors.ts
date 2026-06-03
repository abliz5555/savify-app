import { useSettings } from "@/contexts/SettingsContext";
import colors from "@/constants/colors";

export function useColors() {
  const { isDark } = useSettings();
  const theme = isDark ? colors.dark : colors.light;
  return { ...theme, radius: colors.radius, isDark };
}
