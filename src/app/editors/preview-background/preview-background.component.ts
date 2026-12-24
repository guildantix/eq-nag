import { AfterViewInit, Component, ElementRef, EventEmitter, Input, NgZone, OnDestroy, Output, ViewChild } from '@angular/core';
import { PbrBackground, PbrMaps, PbrOptions } from './pbr-background';
import { FractalBackground } from './fractal-background';

/**
 * Every background the preview can show.
 */
export type PreviewBackground = 'dark' | 'light' | 'white' | 'black' | 'colors' | 'cycle' | 'chaos';

/**
 * The backgrounds drawn from texture maps.
 */
type PbrTheme = 'light' | 'dark';

/**
 * The backgrounds drawn by a WebGL renderer.
 */
type WebGlKind = PbrTheme | 'chaos';

/**
 * What the preview needs from a WebGL renderer, so the stone and fractal ones can be swapped.
 */
interface WebGlRenderer {
    start(): void;
    stop(): void;
    destroy(): void;
    setPointer( position: { x: number; y: number } | null ): void;
}










/**
 * The backgrounds the user can pick, in the order of the buttons.
 */
export const PREVIEW_BACKGROUNDS: { value: PreviewBackground; label: string }[] = [
    { value: 'light', label: 'Light texture' },
    { value: 'dark', label: 'Dark texture' },
    { value: 'white', label: 'White' },
    { value: 'black', label: 'Black' },
    { value: 'colors', label: 'Colors' },
    { value: 'cycle', label: 'Cycle' },
    { value: 'chaos', label: 'Chaos' },
];

/**
 * The texture files and look of the two stone backgrounds.
 */
const PBR_THEMES: Record<PbrTheme, { maps: PbrMaps; options: Omit<PbrOptions, 'animate'> }> = {
    dark: {
        maps: {
            color: '/assets/images/bg/bg_t_d01-color.webp',
            normal: '/assets/images/bg/bg_t_d01-normal.webp',
            roughness: '/assets/images/bg/bg_t_d01-roughness.webp',
        },
        options: { tile: 320, duration: 40, exposure: 1 },
    },
    light: {
        maps: {
            color: '/assets/images/bg/bg_t_l01-color.webp',
            normal: '/assets/images/bg/bg_t_l01-normal.webp',
            roughness: '/assets/images/bg/bg_t_l01-roughness.webp',
        },
        options: { tile: 320, duration: 40, exposure: 0.75 },
    },
};










/**
 * Turns any value into a valid background, so old or missing saved data falls back to black.
 *
 * @param value The value to check.
 * @returns The value if it is a known background, otherwise 'black'.
 */
function normalizeBackground( value: unknown ): PreviewBackground {
    const isKnownBackground = PREVIEW_BACKGROUNDS.some( background => background.value === value );
    return isKnownBackground ? value as PreviewBackground : 'black';
}










/**
 * Tells whether a background is drawn by a WebGL renderer.
 *
 * @param background The background to check.
 * @returns True for light, dark and chaos.
 */
function usesWebGl( background: PreviewBackground ): background is WebGlKind {
    return background === 'light' || background === 'dark' || background === 'chaos';
}










/**
 * A box with a selectable background, used to preview how text and effects look in different
 * scenarios. Everything placed inside it is shown on top of the background.
 */
@Component( {
    selector: 'preview-background',
    templateUrl: 'preview-background.component.html',
    styleUrls: [ 'preview-background.component.scss' ],
} )
export class PreviewBackgroundComponent implements AfterViewInit, OnDestroy {

    @ViewChild( 'container', { static: true } ) private containerRef!: ElementRef<HTMLElement>;
    @Output( 'colorChange' ) public colorChange: EventEmitter<PreviewBackground> = new EventEmitter<PreviewBackground>();

    public readonly options = PREVIEW_BACKGROUNDS;

    // Only one WebGL context exists per preview, and only while the preview is on screen.
    private renderer?: WebGlRenderer;
    private activeWebGlKind?: WebGlKind;
    private webGlCanvas?: HTMLCanvasElement;
    private visibilityObserver?: IntersectionObserver;
    private isVisible = false;
    private isViewReady = false;
    private shouldReduceMotion = false;

    // Pointer position in CSS pixels relative to the container, or null when the pointer is away.
    private pointerPosition: { x: number; y: number } | null = null;

    private currentBackground: PreviewBackground = 'black';

    /** Moves the lights when the pointer moves over the preview.
     *
     * @param event The pointer event.
     */
    private readonly pointerMoveListener = ( event: PointerEvent ): void => this.handlePointerMove( event );

    /** Settles the lights when the pointer leaves the preview. */
    private readonly pointerLeaveListener = (): void => this.handlePointerLeave();

    constructor( private zone: NgZone ) { }

    ngAfterViewInit() {
        this.isViewReady = true;
        this.shouldReduceMotion = window.matchMedia( '(prefers-reduced-motion: reduce)' ).matches;
        this.zone.runOutsideAngular( () => {
            this.startVisibilityObserver();
            this.startPointerListeners();
        } );
    }

    ngOnDestroy() {
        const container = this.containerRef.nativeElement;
        container.removeEventListener( 'pointermove', this.pointerMoveListener );
        container.removeEventListener( 'pointerleave', this.pointerLeaveListener );
        this.visibilityObserver?.disconnect();
        this.removeWebGlRenderer();
    }










    /**
     * Sets the background from the parent component (the input of the two-way binding).
     *
     * @param color The background to show.
     */
    @Input( 'color' )
    public set colorProp( color: PreviewBackground ) {
        this.currentBackground = normalizeBackground( color );
        this.updateWebGlRenderer();
    }










    /**
     * Sets the background from the buttons and tells the parent about it.
     *
     * @param value The background to show.
     */
    public set background( value: PreviewBackground ) {
        this.currentBackground = normalizeBackground( value );
        this.colorChange.emit( this.currentBackground );
        this.updateWebGlRenderer();
    }










    /**
     * The background that is currently shown.
     *
     * @returns The current background.
     */
    public get background(): PreviewBackground {
        return this.currentBackground;
    }










    /**
     * Watches whether the preview is on screen. Off screen, it frees the WebGL context and
     * pauses the CSS animations, so hidden previews cost nothing.
     */
    private startVisibilityObserver(): void {
        const container = this.containerRef.nativeElement;

        // Paused until the observer reports that the preview is on screen.
        container.classList.add( 'is-paused' );

        this.visibilityObserver = new IntersectionObserver( entries => {
            this.isVisible = entries[ entries.length - 1 ].isIntersecting;
            container.classList.toggle( 'is-paused', !this.isVisible );
            this.updateWebGlRenderer();
        } );
        this.visibilityObserver.observe( container );
    }










    /**
     * Listens to the pointer so the lights can follow it.
     */
    private startPointerListeners(): void {
        const container = this.containerRef.nativeElement;
        container.addEventListener( 'pointermove', this.pointerMoveListener );
        container.addEventListener( 'pointerleave', this.pointerLeaveListener );
    }










    /**
     * Stores the pointer position and passes it to the CSS light and the WebGL renderer.
     *
     * @param event The pointer event.
     */
    private handlePointerMove( event: PointerEvent ): void {
        if ( this.shouldReduceMotion ) {
            return;
        }

        const container = this.containerRef.nativeElement;
        const bounds = container.getBoundingClientRect();
        const x = event.clientX - bounds.left - container.clientLeft;
        const y = event.clientY - bounds.top - container.clientTop;
        this.pointerPosition = { x, y };

        // These drive the CSS light of the flat backgrounds; CSS transitions smooth the movement.
        container.style.setProperty( '--mx', `${x}px` );
        container.style.setProperty( '--my', `${y}px` );
        container.style.setProperty( '--mi', '1' );

        this.renderer?.setPointer( this.pointerPosition );
    }










    /**
     * Clears the pointer position so the lights go back to their own movement.
     */
    private handlePointerLeave(): void {
        this.pointerPosition = null;
        this.containerRef.nativeElement.style.setProperty( '--mi', '0' );
        this.renderer?.setPointer( null );
    }










    /**
     * Makes the WebGL renderer match the current background and visibility. Creates one only
     * while the preview is on screen and a WebGL background is selected.
     */
    private updateWebGlRenderer(): void {
        if ( !this.isViewReady ) {
            return;
        }

        this.zone.runOutsideAngular( () => {
            const wantedKind = this.isVisible && usesWebGl( this.currentBackground ) ? this.currentBackground : undefined;
            if ( wantedKind === this.activeWebGlKind ) {
                return;
            }

            this.removeWebGlRenderer();
            if ( wantedKind ) {
                this.createWebGlRenderer( wantedKind );
            }
        } );
    }










    /**
     * Creates a canvas and the renderer that draws on it.
     *
     * @param kind The background to draw.
     */
    private createWebGlRenderer( kind: WebGlKind ): void {
        // A canvas whose context was released can't get a new one,
        // so each renderer gets a fresh canvas.
        const canvas = document.createElement( 'canvas' );
        Object.assign( canvas.style, {
            position: 'absolute',
            top: '0',
            left: '0',
            width: '100%',
            height: '100%',
            zIndex: '-1',
            pointerEvents: 'none',
            visibility: 'hidden', // shown once ready; the CSS background shows until then
        } );
        canvas.addEventListener( 'webglcontextlost', event => {
            event.preventDefault();
            canvas.style.visibility = 'hidden'; // back to the CSS background
        } );
        this.containerRef.nativeElement.prepend( canvas );

        try {
            const showCanvas = (): void => {
                if ( this.renderer === renderer ) {
                    canvas.style.visibility = 'visible';
                }
            };
            const renderer: WebGlRenderer = kind === 'chaos'
                ? new FractalBackground( canvas, !this.shouldReduceMotion, showCanvas )
                : new PbrBackground( canvas, PBR_THEMES[ kind ].maps, {
                    ...PBR_THEMES[ kind ].options,
                    animate: !this.shouldReduceMotion,
                }, showCanvas );

            this.renderer = renderer;
            this.webGlCanvas = canvas;
            this.activeWebGlKind = kind;
            renderer.setPointer( this.pointerPosition );
            renderer.start();
        } catch ( error ) {
            canvas.remove();
        }
    }










    /**
     * Destroys the current renderer and removes its canvas, which frees the WebGL context.
     */
    private removeWebGlRenderer(): void {
        this.renderer?.destroy();
        this.webGlCanvas?.remove();
        this.renderer = undefined;
        this.webGlCanvas = undefined;
        this.activeWebGlKind = undefined;
    }

}
