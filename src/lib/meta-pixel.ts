/** The owner's Facebook ads pixel. The number is public: every visitor's browser gets it. */
export const META_PIXEL_ID = "29004374165908452";

/**
 * Facebook receives the whole address of the page, so the pixel runs only on pages named here. Sign-in, portals,
 * admin, password links, trial feedback, admission tracking and the study helper (its address can hold a child's
 * question) stay out, and so does every page added later until somebody names it.
 */
const PAGES = /^\/(?:(?:about|courses|teachers|results|gallery|notices|demo-classes|facilities|contact|trial-class|admission|alumni|privacy|terms)|(?:blog|achievements|lecture-sheets|practice-tests)(?:\/[^/]+)?)?\/?$/;
export const pixelAllowed = (path: string): boolean => PAGES.test(path.replace(/^\/(?:bn|en)(?=\/|$)/, "") || "/");
