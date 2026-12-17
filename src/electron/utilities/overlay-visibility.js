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
 * Turns the list of program names into case-insensitive matchers, one per name. A * stands for
 * any run of characters. The list is built from plain characters only, so it can't hold a
 * pattern that is slow or that breaks out of the name.
 *
 * @param {string} programNames The names separated by |, for example `eqgame.exe|Nag.exe`.
 * @returns {{ isValid: boolean, matchers: RegExp[] }} The matchers, and false for isValid when the
 *      list is empty or holds a character that isn't allowed.
 */
function parseKeepVisibleProgramNames( programNames ) {
    if ( typeof programNames !== 'string' || !keepVisibleProgramNamesPattern.test( programNames.trim() ) ) {
        return { isValid: false, matchers: [] };
    }

    try {
        const matchers = programNames.trim().split( '|' ).map( programName => {
            // Example: eqgame*.exe becomes ^eqgame.*\.exe$ after the dot is escaped.
            const escapedName = programName.replace( /[.]/g, '\\.' ).replace( /\*/g, '.*' );
            return new RegExp( `^${escapedName}$`, 'i' );
        } );
        return { isValid: true, matchers: matchers };
    } catch ( error ) {
        return { isValid: false, matchers: [] };
    }
}










/**
 * Tells whether any of the names of the program in front is on the list.
 *
 * @param {RegExp[]} matchers The matchers from parseKeepVisibleProgramNames.
 * @param {string[]} candidateNames The names of the program in front, for example its owner name
 *      and the file name of its path.
 * @returns {boolean} True when a name matches.
 */
function isProgramKeptVisible( matchers, candidateNames ) {
    for ( const candidateName of candidateNames ) {
        if ( typeof candidateName !== 'string' || candidateName === '' ) {
            continue;
        }
        for ( const matcher of matchers ) {
            if ( matcher.test( candidateName ) ) {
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
