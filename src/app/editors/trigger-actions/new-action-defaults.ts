import { actionOverlayMap, ActionTypes, OverlayWindowModel, TriggerAction } from 'src/app/core.model';










/**
 * The duration, in seconds, that a new action with a duration starts with. Forgetting to set one
 * made triggers silently show nothing.
 */
export const defaultNewActionDurationSeconds: number = 6;










/**
 * The overlay ids the user picked as defaults in Settings. A missing id means no default.
 */
export interface DefaultOverlayIds {
    alertOverlayId?: string | null;
    detrimentalOverlayId?: string | null;
    beneficialOverlayId?: string | null;
}










/**
 * Returns whether an action of the given type has a duration that is entered in seconds.
 * Stopwatch counts up, so it has none.
 *
 * @param actionType The type of the action.
 */
export function hasActionDuration( actionType: ActionTypes ): boolean {
    return actionType === ActionTypes.DisplayText
        || actionType === ActionTypes.Timer
        || actionType === ActionTypes.Countdown
        || actionType === ActionTypes.DotTimer
        || actionType === ActionTypes.BeneficialTimer;
}










/**
 * Picks the overlay a new action of the given type starts with. It is the default overlay from
 * Settings when that overlay exists and has the right type. Otherwise it is the first overlay of
 * that type.
 * Returns null when the action type uses no overlay or the user has none of the right type.
 *
 * @param actionType The type of the action.
 * @param overlays All overlays the user has.
 * @param defaultOverlayIds The default overlay ids from Settings.
 */
export function pickDefaultOverlayId(
    actionType: ActionTypes,
    overlays: OverlayWindowModel[],
    defaultOverlayIds: DefaultOverlayIds
): string | null {
    const overlayType = actionOverlayMap[ actionType ];
    if ( !overlayType ) {
        return null;
    }

    let preferredOverlayId: string | null | undefined = null;
    if ( overlayType === 'Alert' ) {
        preferredOverlayId = defaultOverlayIds.alertOverlayId;
    } else if ( overlayType === 'Timer' ) {
        preferredOverlayId = actionType === ActionTypes.BeneficialTimer
            ? defaultOverlayIds.beneficialOverlayId
            : defaultOverlayIds.detrimentalOverlayId;
    }

    const overlaysOfType = overlays.filter( overlay => overlay.overlayType === overlayType );
    const preferredOverlay = overlaysOfType.find( overlay => overlay.overlayId === preferredOverlayId );
    if ( preferredOverlay ) {
        return preferredOverlay.overlayId;
    }

    return overlaysOfType.length > 0 ? overlaysOfType[ 0 ].overlayId : null;
}










/**
 * Fills the overlay and duration of an action that was just added or just got its type.
 * Only empty fields, and an overlay that no longer fits, are filled; a usable value the user
 * set stays. Call it only from the editor's add and pick-a-type steps, never for a saved or
 * imported action.
 *
 * A duration that this function filled earlier is taken back when the new type has no duration.
 * It then does not turn into a counter's reset delay or a spoken "6 seconds". A duration that the
 * user typed is never removed.
 *
 * @param action The action to fill.
 * @param overlays All overlays the user has.
 * @param defaultOverlayIds The default overlay ids from Settings.
 * @param wasDurationAutoFilled Whether the action's current duration came from an earlier call.
 * @returns Whether the action's duration is now one this function filled.
 */
export function applyNewActionDefaults(
    action: TriggerAction,
    overlays: OverlayWindowModel[],
    defaultOverlayIds: DefaultOverlayIds,
    wasDurationAutoFilled: boolean = false
): boolean {
    // An overlay that was deleted, or that has the wrong type for this action, shows nothing,
    // so it counts as empty. Types without an overlay keep whatever id they have. An empty list
    // usually means the overlays have not loaded yet, so a saved id is not judged against it.
    const overlayType = actionOverlayMap[ action.actionType ];
    const hasUsableOverlay = overlays.some( overlay => overlay.overlayId === action.overlayId && overlay.overlayType === overlayType );
    if ( overlayType && overlays.length > 0 && !hasUsableOverlay ) {
        action.overlayId = pickDefaultOverlayId( action.actionType, overlays, defaultOverlayIds );
    }

    if ( !hasActionDuration( action.actionType ) ) {
        if ( wasDurationAutoFilled ) {
            action.duration = null;
        }
        return false;
    }

    if ( !( action.duration > 0 ) ) {
        action.duration = defaultNewActionDurationSeconds;
        return true;
    }

    return wasDurationAutoFilled;
}
