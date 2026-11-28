// Per-button design: colours, shape, size and a trailing icon on one button
// block. A block that sets none of these renders with the theme's button
// tokens exactly as it always has; setting any of them switches the block to
// the designed renderer, which also draws the button in VML for Outlook.

import type { ButtonBlock, ButtonVariant, EmailDocumentSettings } from "./document";

export type ButtonShape = "pill" | "rounded" | "square";
export type ButtonSize = "sm" | "md" | "lg";
export type ButtonIcon = "arrow" | "chevron";

export const BUTTON_SIZES: Record<ButtonSize, { fontSize: number; paddingY: number; paddingX: number }> = {
  sm: { fontSize: 14, paddingY: 10, paddingX: 18 },
  md: { fontSize: 16, paddingY: 14, paddingX: 26 },
  lg: { fontSize: 18, paddingY: 18, paddingX: 34 },
};

const SHAPE_RADIUS: Record<ButtonShape, number> = { pill: 999, rounded: 8, square: 0 };

/** The glyph after the label; HTML entities, so they survive any charset. */
export const BUTTON_ICON_HTML: Record<ButtonIcon, string> = {
  arrow: "&rarr;",
  chevron: "&rsaquo;",
};
export const BUTTON_ICON_TEXT: Record<ButtonIcon, string> = { arrow: "→", chevron: "›" };

export function isDesignedButton(block: ButtonBlock): boolean {
  return (
    block.buttonColor !== undefined ||
    block.buttonTextColor !== undefined ||
    block.secondaryButtonColor !== undefined ||
    block.secondaryButtonTextColor !== undefined ||
    block.shape !== undefined ||
    block.size !== undefined ||
    block.icon !== undefined
  );
}

export type ButtonDesign = {
  background: string;
  color: string;
  border: string;
  radius: number;
  fontSize: number;
  paddingY: number;
  paddingX: number;
  icon?: ButtonIcon;
};

/**
 * What one button of a designed block looks like. `position` is which of the
 * block's two buttons it is; `variant` is that button's theme variant, used
 * for any colour the block does not set.
 */
export function resolveButtonDesign(
  block: ButtonBlock,
  position: "primary" | "secondary",
  variant: ButtonVariant,
  settings: EmailDocumentSettings,
): ButtonDesign {
  const themeBackground =
    variant === "secondary" ? settings.secondaryButtonBackgroundColor : settings.buttonBackgroundColor;
  const themeColor =
    variant === "secondary" ? settings.secondaryButtonTextColor : settings.buttonTextColor;
  const customBackground =
    position === "primary" ? block.buttonColor : block.secondaryButtonColor;
  const customColor =
    position === "primary" ? block.buttonTextColor : block.secondaryButtonTextColor;
  const background = customBackground ?? themeBackground;
  // An outlined secondary keeps its outline until it is given its own fill.
  const border =
    variant === "secondary" && customBackground === undefined
      ? settings.secondaryButtonTextColor
      : background;
  const size = block.size
    ? BUTTON_SIZES[block.size]
    : {
        fontSize: settings.buttonFontSize,
        paddingY: settings.buttonPaddingY,
        paddingX: settings.buttonPaddingX,
      };
  return {
    background,
    color: customColor ?? themeColor,
    border,
    radius: block.shape ? SHAPE_RADIUS[block.shape] : settings.buttonRadius,
    ...size,
    icon: block.icon,
  };
}
