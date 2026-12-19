/**
 * Central community links for SECTOR 26.
 * Leave empty until the official invite/page URL is created so no broken links ship to production.
 */
export const COMMUNITY_LINKS = {
  discordUrl: "",
  itchUrl: "",
  gameUrl: "https://danielcreeklear.github.io/aerocar-minigame.github.io/prototype/",
  displayHost: "danielcreeklear.github.io/aerocar-minigame.github.io",
};

export function hasCommunityDiscord() {
  return /^https:\/\/(discord\.gg|discord\.com\/invite)\/[A-Za-z0-9-]+$/i.test(
    COMMUNITY_LINKS.discordUrl,
  );
}
