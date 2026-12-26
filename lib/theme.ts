/**
 * Look switches. Both are presentation-only and OFF unless a build sets them, in which case the
 * site renders exactly as it did before they existed.
 *
 *   NEXT_PUBLIC_UI_CARDS=true  the permanent card design (styles/cards.css)
 *   NEXT_PUBLIC_UI_SNOW=true   the winter layer on top: falling snow, snow edges and the snowy hero
 *                              (styles/snow.css, SnowFall, WinterHero). Needs UI_CARDS.
 *
 * To end the season: rebuild with NEXT_PUBLIC_UI_SNOW=false. Nothing else changes.
 */
export const uiCards = process.env.NEXT_PUBLIC_UI_CARDS === 'true';
export const uiSnow = uiCards && process.env.NEXT_PUBLIC_UI_SNOW === 'true';
