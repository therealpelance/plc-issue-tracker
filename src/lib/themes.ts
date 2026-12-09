export type ThemeId =
  | "shop"
  | "night"
  | "ember"
  | "signal"
  | "blueprint"
  | "contrast"
  | "copper"

export type ThemeOption = {
  id: ThemeId
  name: string
  description: string
  swatches: [string, string, string]
}

export const THEMES: ThemeOption[] = [
  {
    id: "shop",
    name: "Shop floor",
    description: "Warm paper with a green sidebar.",
    swatches: ["#2c4036", "#efe8db", "#e0a04a"],
  },
  {
    id: "night",
    name: "Night shift",
    description: "Dark green with amber controls.",
    swatches: ["#1a2420", "#242e2a", "#e0a04a"],
  },
  {
    id: "ember",
    name: "Ember",
    description: "Dark mode in red.",
    swatches: ["#2a1214", "#24181a", "#e06060"],
  },
  {
    id: "signal",
    name: "Signal",
    description: "Dark mode in blue.",
    swatches: ["#12182c", "#161c2e", "#7eb6f0"],
  },
  {
    id: "blueprint",
    name: "Blueprint",
    description: "Cool paper with a navy sidebar.",
    swatches: ["#243656", "#e7eef8", "#8ec4f0"],
  },
  {
    id: "contrast",
    name: "High contrast",
    description: "Black and white for a bright plant floor.",
    swatches: ["#111111", "#ffffff", "#f0c41a"],
  },
  {
    id: "copper",
    name: "Copper",
    description: "Cream paper with a brown sidebar.",
    swatches: ["#4a3428", "#f6efe6", "#d3925a"],
  },
]

const STORAGE_KEY = "issuehub-theme"

export function isThemeId(value: string | null): value is ThemeId {
  return THEMES.some((theme) => theme.id === value)
}

export function storedTheme(): ThemeId {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (isThemeId(saved)) return saved
  } catch {
    // This computer has no stored choice yet.
  }
  return "shop"
}

export function applyTheme(id: string): ThemeId {
  const theme = isThemeId(id) ? id : "shop"
  document.documentElement.dataset.theme = theme
  try {
    if (localStorage.getItem(STORAGE_KEY) !== theme) {
      localStorage.setItem(STORAGE_KEY, theme)
    }
  } catch {
    // The choice still applies for this session.
  }
  return theme
}
