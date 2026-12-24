import { getFontWeights } from '../core.model';

/**
 * The plain-English name of an overlay type, shared so the tab, the map and the
 * editor never disagree.
 *
 * @param overlayType The overlay type value.
 * @param fallback What to return for a type Nag has no name for.
 */
export function getOverlayTypeLabel( overlayType: string, fallback: string = overlayType ?? '' ): string {
    if ( overlayType === 'Log' ) {
        return 'Debug log';
    }

    if ( overlayType === 'Alert' ) {
        return 'Text';
    }

    if ( overlayType === 'Timer' ) {
        return 'Timer';
    }

    if ( overlayType === 'FCT' ) {
        return 'Floating combat text';
    }

    if ( overlayType === 'Chart' ) {
        return 'Chart';
    }

    return fallback;
}










/**
 * The css class that colors an overlay type on the map, the table and the editor.
 *
 * @param overlayType The overlay type value.
 * @param fallback The class for a type that has no color.
 */
export function getOverlayTypeClass( overlayType: string, fallback: string = '' ): string {
    if ( overlayType === 'Timer' ) {
        return 'type-timer';
    }

    if ( overlayType === 'Alert' ) {
        return 'type-text';
    }

    if ( overlayType === 'FCT' ) {
        return 'type-fct';
    }

    return fallback;
}










/**
 * Whether the font is one of the fonts Nag lists. Unknown fonts are kept as they
 * are, so the editor can show them as "not in list".
 *
 * @param fontFamily The font family name, which may be missing or unknown.
 */
export function isListedFont( fontFamily: string | null | undefined ): boolean {
    return getFontWeights( fontFamily ) !== undefined;
}










/**
 * The font name as a quoted CSS font-family value. Unquoted, every word must be a
 * valid identifier, so a name like "Press Start 2P" (the "2P" starts with a digit)
 * makes the whole declaration invalid and the browser falls back to the default font.
 *
 * @param fontFamily The font family name, which may be missing or empty.
 * @returns The quoted name, or null for an empty name so the binding is dropped.
 */
export function toCssFontFamily( fontFamily: string | null | undefined ): string | null {
    if ( fontFamily === null || fontFamily === undefined || fontFamily === '' ) {
        return null;
    }

    const escapedFontFamily = fontFamily.replace( /\\/g, '\\\\' ).replace( /"/g, '\\"' );

    return `"${escapedFontFamily}"`;
}










/**
 * Where a stored weight sits in the weight list of its font.
 *
 * @param weights The weights of the font, or undefined when the font has no list.
 * @param storedWeight The weight saved on the overlay.
 * @returns The slider index, or -1 when the font has no list or the weight is not in it,
 *     so the stored weight can be kept as it is.
 */
export function getWeightSliderIndex( weights: number[] | undefined, storedWeight: number ): number {
    if ( weights === undefined ) {
        return -1;
    }

    return weights.indexOf( storedWeight );
}










/**
 * The weight to save after the slider moved.
 *
 * @param weights The weights of the font, or undefined when the font has no list.
 * @param sliderIndex The slider position; -1 means nothing was picked.
 * @param storedWeight The weight saved on the overlay.
 * @returns The picked weight, or the stored weight when nothing valid was picked, so an
 *     unknown weight is never overwritten.
 */
export function resolveWeightToSave( weights: number[] | undefined, sliderIndex: number, storedWeight: number ): number {
    if ( weights === undefined || sliderIndex < 0 || sliderIndex >= weights.length ) {
        return storedWeight;
    }

    return weights[ sliderIndex ];
}
