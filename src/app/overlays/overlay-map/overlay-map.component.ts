import { Component, ElementRef, EventEmitter, Input, NgZone, OnDestroy, OnInit, Output, ViewChild } from '@angular/core';
import { Subscription } from 'rxjs';
import { DialogEventArgs, OverlayWindowModel } from '../../core.model';
import { IpcService } from '../../ipc.service';
import { getOverlayTypeClass } from '../overlay-types';
import { buildMonitorName, buildMonitorResolution } from './monitor-label';
import { isResizeHandleAvailable, parseResizeHandle, ResizeHandle, resizeHandles, resizeRectangle } from './overlay-resize';
import { findSnap, SnapGuide, SnapRectangle } from './overlay-snap';

/**
 * A monitor drawn on the map.
 */
interface MapDisplay {
    id: number;
    label: string;
    bounds: Electron.Rectangle;
    size: Electron.Size;
    /** Windows display scaling, 1 for 100%. The bounds are in scaled units, not native pixels. */
    scaleFactor: number;
}










/**
 * An overlay drawn on the map, placed relative to its monitor.
 */
interface MapBox {
    overlay: OverlayWindowModel;
    display: MapDisplay;
    x: number;
    y: number;
    width: number;
    height: number;
}










/**
 * Where an overlay was dropped after a drag. The size is only set after a resize.
 */
interface OverlayMove {
    overlayId: string;
    displayId: number;
    x: number;
    y: number;
    width?: number;
    height?: number;
}










/**
 * Used for overlays saved without a size, so they still show up on the map.
 */
const defaultOverlayWidth = 500;
const defaultOverlayHeight = 400;










/**
 * Pixels the pointer has to travel before a press counts as a drag, so a plain
 * click only selects the overlay.
 */
const dragThreshold = 3;










/**
 * The smallest width and height, in screen units, a box can be resized to, so an overlay can't be
 * dragged down to nothing and lost.
 */
const minimumResizeSize = 50;










/**
 * Pixels a box moves per arrow key press; Shift moves it ten times as far.
 */
const keyboardStep = 10;










/**
 * How often, at most, the monitors are read again while the overlay list keeps updating, so a
 * monitor that was docked or changed resolution shows up without asking for it every second.
 */
const displayReloadMilliseconds = 5000;










/**
 * The room, in pixels, that the map leaves below it inside the tab. It holds the legend line
 * (about 60) and the overlay list header with its first three or four rows (about 280). The list
 * is then in view without scrolling. Without it, a 16:9 monitor at full width made a map about
 * 790 pixels tall.
 */
const spaceKeptBelowMap = 340;

/**
 * The smallest share of the tab's visible height that the map may use, however little room is
 * left below it. A small window then still shows a map you can work with. The list is then
 * reached by scrolling.
 */
const minimumMapHeightShare = 0.5;










/**
 * The width the map keeps in a small window, per unit of its width over height; the map never
 * gets smaller than this unless the tab itself is narrower.
 */
const minimumMapWidthPerRatio = 240;










/**
 * Bounds for the box label size in pixels, so names stay readable on a small map and don't
 * grow absurd on a large one.
 */
const minimumLabelSize = 11;
const maximumLabelSize = 16;










/**
 * How close, in rendered pixels, a dragged box has to get to a line before it snaps. Measured on
 * the screen rather than in screen units, so the pull feels the same at any map size.
 */
const snapThresholdPixels = 7;










/**
 * Where the Snap toggle is remembered between sessions.
 */
const snapStorageKey = 'nagOverlayMapSnap';










/**
 * Draws every monitor with a box for each overlay, so overlays can be found
 * and dragged between monitors without opening the Arrange window.
 */
@Component( {
    selector: 'app-overlay-map',
    templateUrl: 'overlay-map.component.html',
    styleUrls: [ 'overlay-map.component.scss' ],
} )
export class OverlayMapComponent implements OnInit, OnDestroy {

    @ViewChild( 'mapArea' ) public mapArea: ElementRef<HTMLElement>;
    /** The width of the map in pixels; null until measured, when it simply fills the tab. */
    public mapWidth: number = null;
    /** The font size of the box labels in pixels, following the size of the map. */
    public labelFontSize: number = minimumLabelSize;
    private mapWrapElement: HTMLElement = null;
    private layoutObserver: ResizeObserver = null;

    /**
     * Starts watching the size of the map's container and of the tab it scrolls in, so the map
     * follows the window. Runs when the map first appears or is removed.
     *
     * @param value The container of the map, or undefined while there are no monitors.
     */
    @ViewChild( 'mapWrap' ) public set mapWrap( value: ElementRef<HTMLElement> ) {
        this.layoutObserver?.disconnect();
        this.mapWrapElement = value?.nativeElement ?? null;
        if ( this.mapWrapElement === null ) {
            return;
        }

        // The observer reports once when it starts, which also does the first measurement.
        this.ngZone.runOutsideAngular( () => {
            this.layoutObserver = new ResizeObserver( () => this.updateLayout() );
            this.layoutObserver.observe( this.mapWrapElement );
            const tabContent = this.mapWrapElement.closest( '.tab-content' );
            if ( tabContent !== null ) {
                this.layoutObserver.observe( tabContent );
            }
        } );
    }

    @Input() public selectedOverlayId: string = null;
    @Output() public overlaySelected: EventEmitter<string> = new EventEmitter<string>();
    @Output() public overlayMoved: EventEmitter<OverlayMove> = new EventEmitter<OverlayMove>();

    public displays: MapDisplay[] = [];
    public space: Electron.Rectangle = { x: 0, y: 0, width: 1920, height: 1080 };
    public boxes: MapBox[] = [];
    public dragId: string = null;
    /** Every edge and corner handle a box offers. */
    public readonly resizeHandles: ResizeHandle[] = resizeHandles;
    /** Whether a dragged box snaps to other overlays and to monitor edges and centers. */
    public snapEnabled: boolean = true;
    /** The guide lines drawn while the dragged box is snapped; null when not snapped. */
    public verticalGuide: SnapGuide = null;
    public horizontalGuide: SnapGuide = null;

    private overlayList: OverlayWindowModel[] = [];
    private dragStart: {
        pointerX: number, pointerY: number, boxX: number, boxY: number, boxWidth: number, boxHeight: number,
        /** The other overlays and the monitors, collected once when the drag starts. */
        snapTargets: SnapRectangle[], moved: boolean,
        /** The edge or corner being dragged; null when the whole box is moved. */
        handle: ResizeHandle | null,
        /** The monitor the box is on, which a resize keeps it inside. */
        monitor: SnapRectangle,
    } = null;
    /** Where the box being resized currently is, in screen units; null when none is resized. */
    private resizePreview: SnapRectangle = null;
    private dragOffset: { x: number, y: number } = { x: 0, y: 0 };
    /** True when the overlay list changed during a drag, so the boxes are rebuilt once it ends. */
    private rebuildPending: boolean = false;
    /** A fingerprint of the monitors last drawn, so unchanged monitors don't redraw the map. */
    private displaySignature: string = null;
    private lastDisplayReload: number = 0;
    private readonly subscriptions: Subscription = new Subscription();

    /**
     * The overlays to draw; the boxes are rebuilt whenever the list changes, except during a
     * drag, which would otherwise be cut off by the next update.
     */
    @Input() public set overlays( value: OverlayWindowModel[] ) {
        this.overlayList = value ?? [];
        if ( this.dragStart !== null ) {
            this.rebuildPending = true;
            return;
        }

        this.buildBoxes();
    }

    constructor(
        private readonly ipcService: IpcService,
        private readonly ngZone: NgZone,
    ) { }

    ngOnInit() {
        // Storage can be unavailable; snapping then stays on for the session.
        try {
            this.snapEnabled = JSON.parse( localStorage.getItem( snapStorageKey ) ) !== false;
        } catch ( error ) { }
        this.loadDisplays();
        this.subscriptions.add( this.ipcService.displayWarningDialog().subscribe( event => this.onDisplayWarning( event ) ) );
        this.subscriptions.add( this.ipcService.warningResolved().subscribe( event => this.onDisplayWarning( event ) ) );
        this.subscriptions.add( this.ipcService.tickReceived().subscribe( () => this.reloadDisplaysWhenDue() ) );
    }

    ngOnDestroy() {
        this.layoutObserver?.disconnect();
        this.subscriptions.unsubscribe();
    }










    /**
     * The width over the height of the map.
     */
    public get ratio(): number {
        return this.space.width / this.space.height;
    }










    /**
     * Keeps a box's element across list updates, so a drag in progress isn't cut off.
     *
     * @param index The position of the box in the list.
     * @param box The box to identify.
     */
    public trackBoxById( index: number, box: MapBox ): string {
        return box.overlay.overlayId;
    }










    /**
     * The css class for the color of an overlay type.
     *
     * @param overlayType The overlay type value.
     */
    public typeClass( overlayType: string ): string {
        return getOverlayTypeClass( overlayType, 'type-other' );
    }










    /**
     * The left edge of a box, as a percentage of the map.
     *
     * @param box The box to measure.
     */
    public leftPercent( box: MapBox ): number {
        if ( this.isResizing( box ) ) {
            return ( this.resizePreview.x - this.space.x ) / this.space.width * 100;
        }

        return ( box.display.bounds.x + box.x + this.dragOffsetFor( box ).x - this.space.x ) / this.space.width * 100;
    }










    /**
     * The top edge of a box, as a percentage of the map.
     *
     * @param box The box to measure.
     */
    public topPercent( box: MapBox ): number {
        if ( this.isResizing( box ) ) {
            return ( this.resizePreview.y - this.space.y ) / this.space.height * 100;
        }

        return ( box.display.bounds.y + box.y + this.dragOffsetFor( box ).y - this.space.y ) / this.space.height * 100;
    }










    /**
     * The width of a box, as a percentage of the map.
     *
     * @param box The box to measure.
     */
    public widthPercent( box: MapBox ): number {
        if ( this.isResizing( box ) ) {
            return this.resizePreview.width / this.space.width * 100;
        }

        return box.width / this.space.width * 100;
    }










    /**
     * The height of a box, as a percentage of the map.
     *
     * @param box The box to measure.
     */
    public heightPercent( box: MapBox ): number {
        if ( this.isResizing( box ) ) {
            return this.resizePreview.height / this.space.height * 100;
        }

        return box.height / this.space.height * 100;
    }










    /**
     * Selects a box and starts dragging it, or resizing it when an edge or corner was pressed.
     *
     * @param event The pointer event. The box captures the pointer, so the drag keeps
     *     going outside it.
     * @param box The box that was pressed.
     */
    public onPointerDown( event: PointerEvent, box: MapBox ): void {
        if ( event.button !== 0 ) {
            return;
        }

        ( event.currentTarget as HTMLElement ).setPointerCapture( event.pointerId );
        this.dragId = box.overlay.overlayId;
        this.dragOffset = { x: 0, y: 0 };
        this.resizePreview = null;
        this.dragStart = {
            pointerX: event.clientX,
            pointerY: event.clientY,
            boxX: box.display.bounds.x + box.x,
            boxY: box.display.bounds.y + box.y,
            boxWidth: box.width,
            boxHeight: box.height,
            snapTargets: this.snapEnabled ? this.collectSnapTargets( box ) : [],
            moved: false,
            // The handles are children of the box, so the press reaches this handler with the
            // handle as its target.
            handle: parseResizeHandle( ( event.target as HTMLElement ).dataset?.handle ),
            monitor: {
                x: box.display.bounds.x,
                y: box.display.bounds.y,
                width: box.display.size.width,
                height: box.display.size.height,
            },
        };
        this.overlaySelected.emit( box.overlay.overlayId );
        event.preventDefault();
    }










    /**
     * Moves the dragged box, or resizes it when a handle is dragged, once the pointer has
     * travelled past the drag threshold.
     *
     * @param event The pointer event.
     */
    public onPointerMove( event: PointerEvent ): void {
        if ( this.dragStart === null ) {
            return;
        }

        const renderedScale = this.renderedPixelsPerScreenPixel();
        const pointerDeltaX = event.clientX - this.dragStart.pointerX;
        const pointerDeltaY = event.clientY - this.dragStart.pointerY;

        if ( !this.dragStart.moved && Math.abs( pointerDeltaX ) < dragThreshold && Math.abs( pointerDeltaY ) < dragThreshold ) {
            return;
        }

        this.dragStart.moved = true;
        this.dragOffset = { x: pointerDeltaX / renderedScale, y: pointerDeltaY / renderedScale };

        if ( this.dragStart.handle !== null ) {
            this.resizeWithPointer( event, renderedScale );
            return;
        }

        // Alt places the box freely, for the rare case a snap line is in the way.
        if ( !this.snapEnabled || event.altKey || this.dragStart.snapTargets.length === 0 ) {
            this.clearSnapGuides();
            return;
        }

        const snap = findSnap(
            {
                x: this.dragStart.boxX + this.dragOffset.x,
                y: this.dragStart.boxY + this.dragOffset.y,
                width: this.dragStart.boxWidth,
                height: this.dragStart.boxHeight,
            },
            this.dragStart.snapTargets,
            snapThresholdPixels / renderedScale );
        this.dragOffset = { x: this.dragOffset.x + snap.adjustmentX, y: this.dragOffset.y + snap.adjustmentY };
        this.verticalGuide = snap.verticalGuide;
        this.horizontalGuide = snap.horizontalGuide;
    }










    /**
     * Drops the dragged box on the monitor under its center and reports the new position, or
     * reports the new size after a resize.
     *
     * @param event The pointer event.
     * @param box The box that was released.
     */
    public onPointerUp( event: PointerEvent, box: MapBox ): void {
        const start = this.dragStart;
        this.dragStart = null;
        this.dragId = null;
        const offset = this.dragOffset;
        const resizedTo = this.resizePreview;
        this.dragOffset = { x: 0, y: 0 };
        this.resizePreview = null;
        this.clearSnapGuides();

        if ( start === null || !start.moved ) {
            this.applyPendingRebuild();
            return;
        }

        // The next update brings the saved position, so the list that arrived mid-drag is stale.
        this.rebuildPending = false;

        if ( start.handle !== null ) {
            this.finishResize( box, resizedTo );
            return;
        }

        const absoluteX = start.boxX + offset.x;
        const absoluteY = start.boxY + offset.y;
        const centerX = absoluteX + box.width / 2;
        const centerY = absoluteY + box.height / 2;
        const target = this.displays.find( display => centerX >= display.bounds.x
            && centerX < display.bounds.x + display.bounds.width
            && centerY >= display.bounds.y
            && centerY < display.bounds.y + display.bounds.height ) ?? box.display;

        const x = Math.min( Math.max( 0, absoluteX - target.bounds.x ), Math.max( 0, target.size.width - box.width ) );
        const y = Math.min( Math.max( 0, absoluteY - target.bounds.y ), Math.max( 0, target.size.height - box.height ) );

        // Show the box where it landed until the next update arrives.
        box.display = target;
        box.x = x;
        box.y = y;
        box.overlay.displayId = target.id;
        box.overlay.displayBounds = target.bounds;
        box.overlay.x = Math.round( x );
        box.overlay.y = Math.round( y );
        this.overlayMoved.emit( { overlayId: box.overlay.overlayId, displayId: target.id, x: x, y: y } );
    }










    /**
     * Puts the box back and forgets the drag when the browser cancels the pointer.
     */
    public onPointerCancel(): void {
        this.dragStart = null;
        this.dragId = null;
        this.dragOffset = { x: 0, y: 0 };
        this.resizePreview = null;
        this.clearSnapGuides();
        this.applyPendingRebuild();
    }










    /**
     * Turns snapping on or off and remembers the choice for the next session.
     *
     * @param enabled Whether the Snap toggle is on.
     */
    public onSnapToggled( enabled: boolean ): void {
        this.snapEnabled = enabled;
        try {
            localStorage.setItem( snapStorageKey, JSON.stringify( enabled ) );
        } catch ( error ) { }
    }










    /**
     * Moves the focused box with the arrow keys, so the map works without a mouse, and selects
     * it with Enter or Space.
     *
     * @param event The keyboard event.
     * @param box The box that has the focus.
     */
    public onKeyDown( event: KeyboardEvent, box: MapBox ): void {
        if ( event.key === 'Enter' || event.key === ' ' ) {
            this.overlaySelected.emit( box.overlay.overlayId );
            event.preventDefault();
            return;
        }

        const step = event.shiftKey ? keyboardStep * 10 : keyboardStep;
        const stepX = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
        const stepY = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
        if ( stepX === 0 && stepY === 0 ) {
            return;
        }

        event.preventDefault();
        const x = Math.min( Math.max( 0, box.x + stepX ), Math.max( 0, box.display.size.width - box.width ) );
        const y = Math.min( Math.max( 0, box.y + stepY ), Math.max( 0, box.display.size.height - box.height ) );
        box.x = x;
        box.y = y;
        box.overlay.x = Math.round( x );
        box.overlay.y = Math.round( y );
        this.overlaySelected.emit( box.overlay.overlayId );
        this.overlayMoved.emit( { overlayId: box.overlay.overlayId, displayId: box.display.id, x: x, y: y } );
    }










    /**
     * The size of the box being resized as text such as "460 × 560", shown in place of its name
     * while a handle is dragged.
     *
     * @param box The box to describe.
     * @returns The size, or an empty text when the box isn't being resized.
     */
    public resizeReadout( box: MapBox ): string {
        if ( !this.isResizing( box ) ) {
            return '';
        }

        return `${Math.round( this.resizePreview.width )} \u00d7 ${Math.round( this.resizePreview.height )}`;
    }










    /**
     * Whether a handle is drawn for a box. A box that is tiny on the map gets no handles in the
     * directions where they would cover all of it. You can then still grab and move it. The
     * stored size is used, not the one while dragging, so handles don't vanish mid-resize.
     *
     * @param box The box to check.
     * @param handle The handle to check.
     */
    public hasResizeHandle( box: MapBox, handle: ResizeHandle ): boolean {
        const renderedScale = this.renderedPixelsPerScreenPixel();

        return isResizeHandleAvailable( handle, box.width * renderedScale, box.height * renderedScale );
    }










    /**
     * The css class that gives the pointer the right resize shape while a handle is dragged. It is
     * needed because the box holds the pointer, so the box's own cursor applies.
     *
     * @param box The box to check.
     */
    public resizeCursorClass( box: MapBox ): string {
        return this.isResizing( box ) ? `resizing-${this.dragStart.handle}` : '';
    }










    /**
     * Sizes the map to the width of its tab, keeping the monitors' real proportions, but no
     * taller than the tab's visible height less the room kept for the overlay list. A map held
     * back by the height is centered. The box labels get a size that follows the map.
     */
    private updateLayout(): void {
        const wrap = this.mapWrapElement;
        if ( wrap === null || !( this.space.width > 0 ) ) {
            return;
        }

        const available = wrap.clientWidth;
        const visibleHeight = wrap.closest( '.tab-content' )?.clientHeight ?? window.innerHeight;
        const mapHeightAllowed = Math.max( visibleHeight * minimumMapHeightShare, visibleHeight - spaceKeptBelowMap );
        const widthAllowedByHeight = mapHeightAllowed * this.ratio;
        const minimumWidth = Math.min( this.ratio * minimumMapWidthPerRatio, available );
        const width = Math.floor( Math.max( minimumWidth, Math.min( available, widthAllowedByHeight ) ) );
        const labelSize = Math.round( Math.min( maximumLabelSize, Math.max( minimumLabelSize, width / this.space.width * 45 ) ) );
        if ( width !== this.mapWidth || labelSize !== this.labelFontSize ) {
            this.ngZone.run( () => {
                this.mapWidth = width;
                this.labelFontSize = labelSize;
            } );
        }
    }










    /**
     * Whether this box is the one being resized right now.
     *
     * @param box The box to check.
     */
    private isResizing( box: MapBox ): boolean {
        return this.resizePreview !== null && this.dragId === box.overlay.overlayId;
    }










    /**
     * Resizes the dragged box to follow the pointer. The pointer movement is turned into screen
     * units the same way a move does. This keeps the result right on a monitor with 125% scaling.
     * Example: the map is drawn at 0.2 rendered pixels per screen unit. A 20 pixel drag then
     * changes the box by 100 screen units, whatever the monitor's own scaling. Alt turns snapping
     * off.
     *
     * @param event The pointer event.
     * @param renderedScale Rendered pixels per screen unit.
     */
    private resizeWithPointer( event: PointerEvent, renderedScale: number ): void {
        const start = this.dragStart;
        const snapActive = this.snapEnabled && !event.altKey;
        const result = resizeRectangle(
            { x: start.boxX, y: start.boxY, width: start.boxWidth, height: start.boxHeight },
            start.handle,
            this.dragOffset.x,
            this.dragOffset.y,
            start.monitor,
            minimumResizeSize,
            snapActive ? start.snapTargets : [],
            snapThresholdPixels / renderedScale );
        this.resizePreview = result.rectangle;
        this.verticalGuide = result.verticalGuide;
        this.horizontalGuide = result.horizontalGuide;
    }










    /**
     * Keeps the new size of a resized box and reports it. The box stays on its monitor.
     *
     * @param box The box that was resized.
     * @param rectangle The final rectangle in screen units, or null when nothing was drawn yet.
     */
    private finishResize( box: MapBox, rectangle: SnapRectangle | null ): void {
        if ( rectangle === null ) {
            return;
        }

        // Show the box as it landed until the next update arrives.
        box.x = rectangle.x - box.display.bounds.x;
        box.y = rectangle.y - box.display.bounds.y;
        box.width = rectangle.width;
        box.height = rectangle.height;
        box.overlay.x = Math.round( box.x );
        box.overlay.y = Math.round( box.y );
        box.overlay.windowWidth = rectangle.width;
        box.overlay.windowHeight = rectangle.height;
        this.overlayMoved.emit( {
            overlayId: box.overlay.overlayId,
            displayId: box.display.id,
            x: box.x,
            y: box.y,
            width: rectangle.width,
            height: rectangle.height,
        } );
    }










    /**
     * Collects the rectangles a dragged box can snap to: every other overlay and every monitor,
     * in screen units. Done once per drag, since none of them move while it lasts.
     *
     * @param draggedBox The box being dragged, which doesn't snap to itself.
     */
    private collectSnapTargets( draggedBox: MapBox ): SnapRectangle[] {
        const boxTargets = this.boxes
            .filter( box => box !== draggedBox )
            .map( box => ( {
                x: box.display.bounds.x + box.x,
                y: box.display.bounds.y + box.y,
                width: box.width,
                height: box.height,
            } ) );
        const monitorTargets = this.displays.map( display => ( {
            x: display.bounds.x,
            y: display.bounds.y,
            width: display.bounds.width,
            height: display.bounds.height,
        } ) );

        return [ ...boxTargets, ...monitorTargets ];
    }










    /**
     * Removes the snap guide lines from the map.
     */
    private clearSnapGuides(): void {
        this.verticalGuide = null;
        this.horizontalGuide = null;
    }










    /**
     * Rebuilds the boxes from the overlay list that arrived while a box was being dragged.
     */
    private applyPendingRebuild(): void {
        if ( this.rebuildPending ) {
            this.rebuildPending = false;
            this.buildBoxes();
        }
    }










    /**
     * Reads the monitors again when the system reports a resolution change or the screens are
     * back to normal.
     *
     * @param event The warning that was raised or resolved.
     */
    private onDisplayWarning( event: DialogEventArgs ): void {
        if ( event?.code === 'Renderer:ResolutionChanged' ) {
            this.loadDisplays();
        }
    }










    /**
     * Reads the monitors again unless that happened a moment ago.
     */
    private reloadDisplaysWhenDue(): void {
        if ( Date.now() - this.lastDisplayReload >= displayReloadMilliseconds ) {
            this.loadDisplays();
        }
    }










    /**
     * The monitor's native resolution, with the scaling when it isn't 100%, such as
     * "5120 × 2160 · 125%". The map itself stays in scaled units, which match overlay positions.
     *
     * @param display The monitor to describe.
     */
    public resolutionLabel( display: MapDisplay ): string {
        return buildMonitorResolution( display.bounds.width, display.bounds.height, display.scaleFactor );
    }










    /**
     * Whether another monitor sits right above this one, leaving no room for its label outside.
     *
     * @param display The monitor to check.
     */
    public labelInside( display: MapDisplay ): boolean {
        const reach = this.space.width * 0.045;

        return this.displays.some( other => other !== display
            && other.bounds.x < display.bounds.x + display.bounds.width
            && other.bounds.x + other.bounds.width > display.bounds.x
            && other.bounds.y + other.bounds.height > display.bounds.y - reach
            && other.bounds.y < display.bounds.y );
    }










    /**
     * Reads the monitors and sizes the map to fit all of them.
     */
    private loadDisplays(): void {
        this.lastDisplayReload = Date.now();
        this.ipcService.getAllDisplays().subscribe( displays => {
            const signature = JSON.stringify(
                displays.map( display => [ display.id, display.bounds, display.size, display.scaleFactor ] ) );
            if ( signature === this.displaySignature ) {
                return;
            }

            this.displaySignature = signature;
            const primary = displays.find( display => display.bounds.x === 0 && display.bounds.y === 0 );
            this.displays = displays.map( ( display, index ) => ( {
                id: display.id,
                label: buildMonitorName( display, index, display === primary ),
                bounds: display.bounds,
                size: display.size,
                scaleFactor: display.scaleFactor ?? 1,
            } ) );

            if ( this.displays.length > 0 ) {
                const left = Math.min( ...this.displays.map( display => display.bounds.x ) );
                const top = Math.min( ...this.displays.map( display => display.bounds.y ) );
                const right = Math.max( ...this.displays.map( display => display.bounds.x + display.bounds.width ) );
                const bottom = Math.max( ...this.displays.map( display => display.bounds.y + display.bounds.height ) );
                this.space = { x: left, y: top, width: right - left, height: bottom - top };
                this.updateLayout();
            }

            this.buildBoxes();
        } );
    }










    /**
     * How far the box is currently dragged; zero for every other box.
     *
     * @param box The box to check.
     */
    private dragOffsetFor( box: MapBox ): { x: number, y: number } {
        return this.dragId === box.overlay.overlayId ? this.dragOffset : { x: 0, y: 0 };
    }










    /**
     * Rendered pixels per screen pixel.
     */
    private renderedPixelsPerScreenPixel(): number {
        const width = this.mapArea?.nativeElement?.clientWidth;

        return width > 0 ? width / this.space.width : 1;
    }










    /**
     * Places each overlay on its monitor, falling back to the main one when the saved
     * monitor is gone.
     */
    private buildBoxes(): void {
        if ( this.displays.length === 0 ) {
            this.boxes = [];
            return;
        }

        const primary = this.displays.find( display => display.bounds.x === 0 && display.bounds.y === 0 ) ?? this.displays[ 0 ];
        this.boxes = this.overlayList.map( overlay => {
            const display = this.displays.find( candidate => candidate.id === overlay.displayId )
                ?? this.displays.find( candidate => this.sharesOrigin( candidate, overlay ) )
                ?? primary;

            return {
                overlay: overlay,
                display: display,
                x: overlay.x ?? 0,
                y: overlay.y ?? 0,
                width: overlay.windowWidth > 0 ? overlay.windowWidth : defaultOverlayWidth,
                height: overlay.windowHeight > 0 ? overlay.windowHeight : defaultOverlayHeight,
            };
        } );
    }










    /**
     * Whether the overlay was saved on a monitor with the same top left corner, which survives
     * Windows renumbering the monitor ids.
     *
     * @param display The monitor to compare.
     * @param overlay The overlay to compare.
     */
    private sharesOrigin( display: MapDisplay, overlay: OverlayWindowModel ): boolean {
        const saved = overlay.displayBounds;

        return saved !== null && saved !== undefined && display.bounds.x === saved.x && display.bounds.y === saved.y;
    }

}
