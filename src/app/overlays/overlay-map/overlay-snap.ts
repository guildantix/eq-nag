/**
 * A rectangle in screen units that a dragged box can snap to, such as another overlay or a monitor.
 */
export interface SnapRectangle {
    x: number;
    y: number;
    width: number;
    height: number;
}










/**
 * A guide line to draw while a box is snapped. A vertical guide sits at an x position and runs from
 * start to end in y; a horizontal guide sits at a y position and runs from start to end in x.
 */
export interface SnapGuide {
    position: number;
    start: number;
    end: number;
}










/**
 * What a drag snapped to: how far to move the box to land on the lines, and the guides to draw.
 */
export interface SnapResult {
    adjustmentX: number;
    adjustmentY: number;
    verticalGuide: SnapGuide | null;
    horizontalGuide: SnapGuide | null;
}










/**
 * The best line match on one axis.
 */
export interface AxisMatch {
    adjustment: number;
    position: number;
    target: SnapRectangle;
}










/**
 * Finds the closest pair of lines on one axis, where the dragged box offers its start, middle and
 * end and each target offers the same three, so any edge or center can meet any other.
 *
 * @param draggedStart Where the dragged box starts on this axis.
 * @param draggedSize How long the dragged box is on this axis.
 * @param targets The rectangles to snap to.
 * @param targetsStartKey Which property of a target holds its start on this axis.
 * @param targetsSizeKey Which property of a target holds its length on this axis.
 * @param threshold The farthest distance, in screen units, that still snaps.
 * @returns The closest match, or null when nothing is within the threshold.
 */
function findAxisMatch(
    draggedStart: number,
    draggedSize: number,
    targets: SnapRectangle[],
    targetsStartKey: 'x' | 'y',
    targetsSizeKey: 'width' | 'height',
    threshold: number,
): AxisMatch | null {
    const draggedLines = [ draggedStart, draggedStart + draggedSize / 2, draggedStart + draggedSize ];
    let best: AxisMatch | null = null;
    let bestDistance = Infinity;

    for ( const target of targets ) {
        const targetStart = target[ targetsStartKey ];
        const targetSize = target[ targetsSizeKey ];
        const targetLines = [ targetStart, targetStart + targetSize / 2, targetStart + targetSize ];
        for ( const draggedLine of draggedLines ) {
            for ( const targetLine of targetLines ) {
                const distance = Math.abs( targetLine - draggedLine );
                if ( distance <= threshold && distance < bestDistance ) {
                    bestDistance = distance;
                    best = { adjustment: targetLine - draggedLine, position: targetLine, target: target };
                }
            }
        }
    }

    return best;
}










/**
 * Finds the target line closest to one edge that is being resized. Unlike a moved box, a resized
 * box only has the edge under the pointer to align, and that edge can meet any start, middle or
 * end line of a target.
 *
 * @param edgePosition Where the resized edge is on this axis, in screen units.
 * @param targets The rectangles to snap to.
 * @param targetsStartKey Which property of a target holds its start on this axis.
 * @param targetsSizeKey Which property of a target holds its length on this axis.
 * @param threshold The farthest distance, in screen units, that still snaps.
 * @returns The closest match, or null when nothing is within the threshold.
 */
export function findEdgeMatch(
    edgePosition: number,
    targets: SnapRectangle[],
    targetsStartKey: 'x' | 'y',
    targetsSizeKey: 'width' | 'height',
    threshold: number,
): AxisMatch | null {
    let best: AxisMatch | null = null;
    let bestDistance = Infinity;

    for ( const target of targets ) {
        const targetStart = target[ targetsStartKey ];
        const targetSize = target[ targetsSizeKey ];
        for ( const targetLine of [ targetStart, targetStart + targetSize / 2, targetStart + targetSize ] ) {
            const distance = Math.abs( targetLine - edgePosition );
            if ( distance <= threshold && distance < bestDistance ) {
                bestDistance = distance;
                best = { adjustment: targetLine - edgePosition, position: targetLine, target: target };
            }
        }
    }

    return best;
}










/**
 * Works out where a dragged box snaps. Each axis snaps on its own, so a box can align to one
 * neighbor horizontally and a different one vertically. Kept free of Angular so it can be tested.
 *
 * @param dragged The dragged box where the pointer currently holds it, in screen units.
 * @param targets The other overlays and the monitors, in screen units.
 * @param threshold The farthest distance, in screen units, that still snaps.
 * @returns The adjustment to add to the box and the guides to draw; zeros and no guides when
 *     nothing is close enough.
 */
export function findSnap( dragged: SnapRectangle, targets: SnapRectangle[], threshold: number ): SnapResult {
    const matchX = findAxisMatch( dragged.x, dragged.width, targets, 'x', 'width', threshold );
    const matchY = findAxisMatch( dragged.y, dragged.height, targets, 'y', 'height', threshold );
    const adjustmentX = matchX?.adjustment ?? 0;
    const adjustmentY = matchY?.adjustment ?? 0;
    const snappedTop = dragged.y + adjustmentY;
    const snappedLeft = dragged.x + adjustmentX;

    // The guides span both rectangles, so the eye can see what the box lined up with.
    const verticalGuide = matchX === null ? null : {
        position: matchX.position,
        start: Math.min( snappedTop, matchX.target.y ),
        end: Math.max( snappedTop + dragged.height, matchX.target.y + matchX.target.height ),
    };
    const horizontalGuide = matchY === null ? null : {
        position: matchY.position,
        start: Math.min( snappedLeft, matchY.target.x ),
        end: Math.max( snappedLeft + dragged.width, matchY.target.x + matchY.target.width ),
    };

    return { adjustmentX: adjustmentX, adjustmentY: adjustmentY, verticalGuide: verticalGuide, horizontalGuide: horizontalGuide };
}
