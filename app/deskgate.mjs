// The Windows app is hidden while HIDDEN is true: the download page, the installer, the floating bar, its line in Updates, the card on the
// account page and the reviewers' sign-in only exist for TESTERS (Discord user IDs). Everyone else gets the ordinary "not found" page.
// To open it to everyone: set HIDDEN to false and publish the draft release on GitHub.
export const HIDDEN = true;
const TESTERS = new Set(['787136885054111784']);
export const canSee = u => !HIDDEN || (!!u?.discord_id && TESTERS.has(String(u.discord_id)));
export const PATHS = /^\/(download(\/.*)?|desk|desk\.js|deskwin\.js|desklap\.js|deskfd\.js|phone(-icons|-pull|-home|-keys|-apps|-maps|-wallet|-homes|-store|-talk|-life|-squawk|-weather|-clock|-notes|-lang|-setup|-time)?\.js|phone\.css|lang\/[a-z]+\.json|store\/[a-z]+\.webp|phone-frame\.svg|desk-[a-z]+\.webp|desktop-app\.webp|demo|auth\/demo)$/;
// while it's hidden the release on GitHub is a draft, so the site hands out its own copy of the newest build (app/deskfiles.mjs)
