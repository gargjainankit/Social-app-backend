import { Controller, Get } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";

@ApiTags("design-system")
@Controller("design-system")
export class DesignSystemController {
  @Get("tokens")
  tokens() {
    return {
      brand: "CentralHub AI",
      phase: 1,
      themes: ["light", "dark"],
      colors: {
        primary: "#7C3AED",
        primaryDark: "#5B2D9E",
        ink: "#1E1630",
        muted: "#6B6280",
        surface: "#F7F5FB",
        success: "#22C55E",
        warning: "#F59E0B",
        danger: "#EF4444",
      },
      radius: { sm: 8, md: 12, lg: 16 },
      components: [
        "Button",
        "Input",
        "Card",
        "Badge",
        "Table",
        "MetricCard",
        "Sidebar",
        "Topbar",
        "EmptyState",
        "Skeleton",
      ],
    };
  }
}
