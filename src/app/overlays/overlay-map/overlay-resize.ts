import { AxisMatch, findEdgeMatch, SnapGuide, SnapRectangle } from './overlay-snap';










/**
 * The edge or corner of a box that is being dragged. The letters are compass points: "n" is the top
 * edge, "se" the bottom right corner.
 */
export type ResizeHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';










/**
 * Every handle a box offers, edges and corners.
 */
export const resizeHandles: ResizeHandle[] = [ 'n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw' ];










/**
 * Where a box ends up after a resize drag, and the snap guides to draw for it.
 */
export interface ResizeResult {
    rectangle: SnapRectangle;
    verticalGuide: SnapGuide | null;
    horizontalGuide: SnapGuide | null;
}










/**
 * The smallest rendered size, in pixels, a box needs in a direction before its handles for that
 * direction are drawn. Below it the handles would cover the whole box, and it could no longer be
 * grabbed to move it.
 */
export const minimumRenderedSizeForHandles = 24;










/**
 * Whether a handle is offered for a box of this rendered size. An edge needs room in its own
 * direction, a corner in both, so a thin box is still moved by grabbing it anywhere. The editor's
 * Position and size fields can still resize such a box.
 *
 * @param handle The handle to check.
 * @param renderedWidth The width of the box on screen, in pixels.
 * @param renderedHeight The height of the box on screen, in pixels.
 */
export function isResizeHandleAvailable( handle: ResizeHandle, renderedWidth: number, renderedHeight: number ): boolean {
    const needsWidth = handle.includes( 'e' ) || handle.includes( 'w' );
    const needsHeight = handle.includes( 'n' ) || handle.includes( 's' );

    return ( !needsWidth || renderedWidth >= minimumRenderedSizeForHandles )
        && ( !needsHeight || renderedHeight >= minimumRenderedSizeForHandles );
}










/**
 * Reads a handle name from text such as an element's data attribute.
 *
 * @param value The text to check.
 * @returns The handle, or null when the text is not a handle name.
 */
export function parseResizeHandle( value: string | undefined | null ): ResizeHandle | null {
    return resizeHandles.find( handle => handle === value ) ?? null;
}










/**
 * Works out the rectangle of a box while one of its edges or corners is dragged. All values are
 * in screen units (the units that overlay positions are saved in). The caller first turns pointer
 * movement into screen units, the same way it does for a move. A monitor at 125% scaling then
 * needs nothing extra here. Kept free of Angular so it can be tested.
 *
 * Example: a box is at x 100, with width 400, on a monitor 1920 wide. Its "e" handle is dragged
 * with a delta of +50. The box gets a right edge of 550. Its width becomes 450. Snapping then pulls
 * that edge to a line within the threshold. Last, the monitor limit and then the minimum size hold
 * the edge. They win over snapping.
 *
 * @param start The box where the drag began, in screen units.
 * @param handle The edge or corner that is dragged.
 * @param deltaX How far the pointer moved horizontally, in screen units.
 * @param deltaY How far the pointer moved vertically, in screen units.
 * @param monitor The monitor the box is on; the box never grows past it.
 * @param minimumSize The smallest width and height the box may get.
 * @param snapTargets The other overlays and the monitors to snap to; empty when snapping is off.
 * @param snapThreshold The farthest distance, in screen units, that still snaps.
 */
export function resizeRectangle(
    start: SnapRectangle,
    handle: ResizeHandle,
    deltaX: number,
    deltaY: number,
    monitor: SnapRectangle,
    minimumSize: number,
    snapTargets: SnapRectangle[],
    snapThreshold: number,
): ResizeResult {
    const movesLeft = handle.includes( 'w' );
    const movesRight = handle.includes( 'e' );
    const movesTop = handle.includes( 'n' );
    const movesBottom = handle.includes( 's' );

    let left = start.x + ( movesLeft ? deltaX : 0 );
    let right = start.x + start.width + ( movesRight ? deltaX : 0 );
    let top = start.y + ( movesTop ? deltaY : 0 );
    let bottom = start.y + start.height + ( movesBottom ? deltaY : 0 );

    // Only the edges under the pointer snap; the opposite edges stay where they are.
    let matchX: AxisMatch | null = null;
    let matchY: AxisMatch | null = null;
    if ( snapTargets.length > 0 ) {
        if ( movesLeft || movesRight ) {
            matchX = findEdgeMatch( movesLeft ? left : right, snapTargets, 'x', 'width', snapThreshold );
        }
        if ( movesTop || movesBottom ) {
            matchY = findEdgeMatch( movesTop ? top : bottom, snapTargets, 'y', 'height', snapThreshold );
        }
    }

    left = Math.round( left + ( movesLeft && matchX !== null ? matchX.adjustment : 0 ) );
    right = Math.round( right + ( movesRight && matchX !== null ? matchX.adjustment : 0 ) );
    top = Math.round( top + ( movesTop && matchY !== null ? matchY.adjustment : 0 ) );
    bottom = Math.round( bottom + ( movesBottom && matchY !== null ? matchY.adjustment : 0 ) );

    // The monitor limit comes first and the minimum size last. A box can already reach past the
    // monitor edge (x 1900, width 400 on a 1920 monitor). Such a box does not shrink when its edge
    // is dragged outward, and it does not drop below the minimum. It may stay past the edge, as
    // it started.
    if ( movesLeft ) {
        left = Math.min( Math.max( Math.min( monitor.x, start.x ), left ), right - minimumSize );
    }
    if ( movesRight ) {
        right = Math.max( Math.min( Math.max( monitor.x + monitor.width, start.x + start.width ), right ), left + minimumSize );
    }
    if ( movesTop ) {
        top = Math.min( Math.max( Math.min( monitor.y, start.y ), top ), bottom - minimumSize );
    }
    if ( movesBottom ) {
        bottom = Math.max( Math.min( Math.max( monitor.y + monitor.height, start.y + start.height ), bottom ), top + minimumSize );
    }

    const rectangle = { x: left, y: top, width: right - left, height: bottom - top };

    // A guide is only drawn when the edge really sits on the line, not when the monitor or the
    // minimum size held it back. A center line can be a half pixel off after rounding.
    const movedEdgeX = movesLeft ? rectangle.x : rectangle.x + rectangle.width;
    const movedEdgeY = movesTop ? rectangle.y : rectangle.y + rectangle.height;
    const verticalGuide = matchX === null || Math.abs( movedEdgeX - matchX.position ) > 0.5 ? null : {
        position: matchX.position,
        start: Math.min( rectangle.y, matchX.target.y ),
        end: Math.max( rectangle.y + rectangle.height, matchX.target.y + matchX.target.height ),
    };
    const horizontalGuide = matchY === null || Math.abs( movedEdgeY - matchY.position ) > 0.5 ? null : {
        position: matchY.position,
        start: Math.min( rectangle.x, matchY.target.x ),
        end: Math.max( rectangle.x + rectangle.width, matchY.target.x + matchY.target.width ),
    };

    return { rectangle: rectangle, verticalGuide: verticalGuide, horizontalGuide: horizontalGuide };
}
