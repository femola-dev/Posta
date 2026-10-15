// The icons Insert > Icons shows before a search, in categories. All are
// Phosphor icons (https://phosphoricons.com, MIT) from Iconify, because every
// Phosphor icon comes in line, fill and duotone under one name ("heart",
// "heart-fill", "heart-duotone"), so the style switch is exact.

import type { IconStyle } from "./iconify";

export type IconCategory = Readonly<{ id: string; label: string; names: readonly string[] }>;

export const iconCategories: readonly IconCategory[] = [
  { id: "popular", label: "Popular", names: ["heart", "star", "sparkle", "fire", "check-circle", "arrow-right", "play-circle", "lightning", "map-pin", "camera", "music-note", "smiley", "bell", "gift", "crown", "tag", "shopping-cart", "calendar-blank", "clock", "globe"] },
  { id: "social", label: "Social", names: ["instagram-logo", "tiktok-logo", "youtube-logo", "whatsapp-logo", "facebook-logo", "x-logo", "linkedin-logo", "pinterest-logo", "threads-logo", "spotify-logo", "snapchat-logo", "discord-logo", "telegram-logo", "twitch-logo", "behance-logo", "dribbble-logo", "github-logo", "apple-logo", "google-logo", "link"] },
  { id: "arrows", label: "Arrows", names: ["arrow-right", "arrow-left", "arrow-up", "arrow-down", "arrow-up-right", "arrow-circle-right", "arrow-fat-right", "arrow-bend-up-right", "arrows-clockwise", "arrow-u-up-left", "caret-right", "caret-double-right", "arrow-line-right", "arrow-square-out", "arrows-out", "arrows-in", "arrow-elbow-down-right", "swap", "shuffle", "repeat"] },
  { id: "shapes", label: "Shapes", names: ["circle", "square", "triangle", "diamond", "hexagon", "octagon", "pentagon", "star", "heart", "cross", "plus", "minus", "x", "check", "seal", "shield", "rectangle", "polygon", "spiral", "infinity"] },
  { id: "business", label: "Business", names: ["briefcase", "chart-bar", "chart-line-up", "chart-pie", "currency-dollar", "money", "wallet", "credit-card", "bank", "storefront", "receipt", "handshake", "presentation", "target", "trophy", "rocket-launch", "lightbulb", "users-three", "buildings", "percent"] },
  { id: "communication", label: "Communication", names: ["chat-circle", "chat-dots", "envelope", "phone", "paper-plane-tilt", "megaphone", "bell-ringing", "at", "share-network", "chats", "video-camera", "microphone", "broadcast", "info", "question", "warning", "quotes", "hand-waving", "thumbs-up", "link-simple"] },
  { id: "media", label: "Media", names: ["play", "pause", "image", "video", "film-strip", "music-notes", "headphones", "microphone-stage", "speaker-high", "record", "monitor-play", "aperture", "palette", "paint-brush", "pencil-simple", "scissors", "magic-wand", "book-open", "camera", "sparkle"] },
  { id: "nature", label: "Nature & weather", names: ["sun", "moon", "cloud", "cloud-rain", "snowflake", "rainbow", "wind", "leaf", "tree", "flower", "flower-lotus", "plant", "drop", "mountains", "wave-sine", "globe-hemisphere-west", "butterfly", "paw-print", "lightning", "fire"] },
  { id: "food", label: "Food & drink", names: ["coffee", "pizza", "hamburger", "cake", "cookie", "ice-cream", "wine", "beer-bottle", "martini", "bowl-food", "fork-knife", "carrot", "orange-slice", "egg", "bread", "champagne", "popcorn", "cooking-pot", "avocado"] },
  { id: "travel", label: "Travel & places", names: ["airplane", "car", "bus", "train", "bicycle", "boat", "map-trifold", "compass", "house", "tent", "suitcase", "island", "ticket", "bed", "signpost", "gas-pump", "anchor", "map-pin", "globe", "buildings"] },
];

// Before a search: five from each category, 50 icons in all.
export const overviewPerCategory = 5;

/** A catalog name in a style, as an Iconify name: "heart" → "ph:heart-fill". */
export function catalogIcon(name: string, style: IconStyle): string {
  return `ph:${name}${style === "line" ? "" : `-${style}`}`;
}
