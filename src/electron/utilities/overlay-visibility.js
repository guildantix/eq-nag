/** The program names that keep the overlays on screen unless the player changes the list. */
const defaultKeepVisibleProgramNames = 'eqgame.exe|Nag.exe';

/** How long the program must stay out of front before the overlays hide (no flicker on alt-tab). */
const overlayHideDelayMs = 1000;

/**
 * Only letters, digits and . _ - * are allowed in a name; the | character separates the names.
 * Example of a valid list: eqgame.exe|Nag.exe|eqgame*.exe
 */
const keepVisibleProgramNamesPattern = /^[A-Za-z0-9._*-]+(?:\|[A-Za-z0-9._*-]+)*$/;

/**
 * Most * a single name may hold, after runs of * count as one. For each * that it must retry, the
 * matcher below needs time in proportion to the name length times the text length. This runs on
 * the main process every 100 ms. The settings page (settings.component.ts) holds the same limit.
 */
const maxWildcardsPerProgramName = 3;

/** Most names a list may hold, so the work of one check stays small. Same on the settings page. */
const maxProgramNames = 20;

/**
 * The longest name, or name of the program in front, that is looked at: Windows MAX_PATH. A longer
 * list name is refused and a longer candidate can't match. Same limit on the settings page.
 */
const maxProgramNameLength = 260;










/**
 * Turns the list of program names into the lowercase names the matcher compares with, one per
 * name. A * stands for any run of characters. The list has plain characters only. It holds a
 * limited number of names, and each name has a limited length and number of wildcards. A check
 * can therefore not be slow.
 *
 * @param {string} programNames The names separated by |, for example `eqgame.exe|Nag.exe`.
 * @returns {{ isValid: boolean, matchers: string[] }} The names to match, and false for isValid
 *      when the list is empty, holds a character that isn't allowed or breaks one of the limits.
 */
function parseKeepVisibleProgramNames( programNames ) {
    if ( typeof programNames !== 'string' || !keepVisibleProgramNamesPattern.test( programNames.trim() ) ) {
        return { isValid: false, matchers: [] };
    }

    // A run such as ** matches the same text as one *, so it counts and is kept as one.
    const collapsedNames = programNames.trim().split( '|' ).map( programName => programName.replace( /\*+/g, '*' ) );
    const isOverLimit = collapsedNames.length > maxProgramNames || collapsedNames.some( programName =>
        programName.length > maxProgramNameLength || programName.split( '*' ).length - 1 > maxWildcardsPerProgramName );
    if ( isOverLimit ) {
        return { isValid: false, matchers: [] };
    }

    return { isValid: true, matchers: collapsedNames.map( programName => programName.toLowerCase() ) };
}










/**
 * Tells whether a name fits a lowercase name that may hold * for any run of characters. It walks
 * both texts once. After a mismatch, it backs up only to the latest *. It therefore never tries
 * the combinations that make a regular expression slow.
 *
 * Example: eqgame*.exe fits eqgame_dx.exe: the * takes _dx and the rest is compared as written.
 *
 * @param {string} matcherName The lowercase name from parseKeepVisibleProgramNames.
 * @param {string} lowercaseText The lowercase name of the program to check.
 * @returns {boolean} True when the whole text fits the name.
 */
function doesNameFitMatcher( matcherName, lowercaseText ) {
    let nameIndex = 0;
    let textIndex = 0;
    let starNameIndex = -1;
    let starTextIndex = 0;

    while ( textIndex < lowercaseText.length ) {
        if ( nameIndex < matcherName.length && matcherName.charAt( nameIndex ) === '*' ) {
            starNameIndex = nameIndex;
            starTextIndex = textIndex;
            nameIndex++;
        } else if ( nameIndex < matcherName.length && matcherName.charAt( nameIndex ) === lowercaseText.charAt( textIndex ) ) {
            nameIndex++;
            textIndex++;
        } else if ( starNameIndex !== -1 ) {
            // Let the latest * take one more character and try the rest of the name again.
            starTextIndex++;
            textIndex = starTextIndex;
            nameIndex = starNameIndex + 1;
        } else {
            return false;
        }
    }

    while ( nameIndex < matcherName.length && matcherName.charAt( nameIndex ) === '*' ) {
        nameIndex++;
    }
    return nameIndex === matcherName.length;
}










/**
 * Tells whether any of the names of the program in front is on the list.
 *
 * @param {string[]} matchers The names from parseKeepVisibleProgramNames.
 * @param {string[]} candidateNames The names of the program in front, for example its owner name
 *      and the file name of its path.
 * @returns {boolean} True when a name matches. A name longer than maxProgramNameLength never does.
 */
function isProgramKeptVisible( matchers, candidateNames ) {
    for ( const candidateName of candidateNames ) {
        if ( typeof candidateName !== 'string' || candidateName === '' || candidateName.length > maxProgramNameLength ) {
            continue;
        }
        const lowercaseName = candidateName.toLowerCase();
        for ( const matcher of matchers ) {
            if ( doesNameFitMatcher( matcher, lowercaseName ) ) {
                return true;
            }
        }
    }
    return false;
}










/**
 * Decides whether the overlays are hidden. They show again at once, and hide only after the
 * programs on the list have been out of front for the whole delay.
 *
 * @param {{ isHidden: boolean, notInFrontSinceMs: number | null }} state The result of the last
 *      call.
 * @param {{ isFeatureEnabled: boolean, isInFront: boolean, isForcedVisible: boolean, nowMs: number,
 *      hideDelayMs: number }} input The current situation. isForcedVisible is true while the
 *      player arranges the overlays or edits one.
 * @returns {{ isHidden: boolean, notInFrontSinceMs: number | null }} The new state. Compare
 *      isHidden with the old value to find out whether to hide or show the window.
 */
function decideOverlayVisibility( state, input ) {
    if ( input.isFeatureEnabled !== true || input.isInFront === true || input.isForcedVisible === true ) {
        return { isHidden: false, notInFrontSinceMs: null };
    }

    const notInFrontSinceMs = state.notInFrontSinceMs ?? input.nowMs;
    const isHidden = state.isHidden === true || input.nowMs - notInFrontSinceMs >= input.hideDelayMs;
    return { isHidden: isHidden, notInFrontSinceMs: notInFrontSinceMs };
}










module.exports = {
    defaultKeepVisibleProgramNames,
    overlayHideDelayMs,
    parseKeepVisibleProgramNames,
    isProgramKeptVisible,
    decideOverlayVisibility,
};
