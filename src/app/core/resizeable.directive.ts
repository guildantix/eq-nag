import { DOCUMENT } from '@angular/common';
import { Directive, ElementRef, EventEmitter, HostListener, Inject, Input, NgZone, OnDestroy, OnInit, Output, Renderer2 } from '@angular/core';

/**
 * Adds a drag handle on one edge of the host element so the user can resize it.
 */
@Directive( {
    selector: '[nagResizeable]',
} )
export class ResizeableDirective implements OnInit, OnDestroy {

    /** The smallest size in pixels a drag can shrink the host to. */
    public static readonly minimumSize: number = 50;

    /** Emits when a drag ends, so the host can save the new size. */
    @Output() resizeEnd: EventEmitter<void> = new EventEmitter<void>();

    private _dragElement: HTMLDivElement;

    /** Keeps the handle on the host's edge when the host resizes without a window resize. */
    private _hostResizeObserver: ResizeObserver | undefined = undefined;
    private _userSelectValue: string | undefined = undefined;

    private _heightMax: number | undefined = undefined;
    private _widthMax: number | undefined = undefined;
    private _maxRatio: number | undefined = undefined;

    private _dragging: boolean = false;

    /**
     * The handle is placed in viewport pixels, so it must follow the host when the window resizes.
     * A percent maximum shrinks with the window, so the host is re-clamped too. Registered outside
     * Angular's zone so resizing the window doesn't run change detection.
     */
    private readonly _windowResizeListener = () => {
        this.updateMax();
        this.clampToMax();
        this.setPosition();
    };










    /** Bound once so the same function can be added and removed around a drag. */
    private readonly _mouseupListener = () => this.onMouseupHandler();










    /**
     * Bound once so the same function can be added and removed around a drag.
     *
     * @param event The mousemove event.
     */
    private readonly _mousemoveListener = ( event: MouseEvent ) => this.onMousemoveHandler( event );











    @Input('resizeMax') set max( value: number | string ) {

        if ( typeof value === 'string' ) {
            if ( value.indexOf( '%' ) > -1 ) {
                value = parseInt( value.replace( '%', '' ), 10 );
                value = value / 100;

                this._maxRatio = value;
                this.updateMax();

            } else if ( value.indexOf( 'px' ) > -1 ) {
                value = parseInt( value.replace( 'px', '' ), 10 );
                this._maxRatio = undefined;
                
                this._heightMax = value;
                this._widthMax = value;

            } else {
                value = parseInt( value, 10 );

                this._maxRatio = undefined;
                this._heightMax = value;
                this._widthMax = value;

            }
        }

    }

    private _location: 'top' | 'bottom' | 'left' | 'right' = 'top';
    @Input( 'resizeLocation' ) set location( value: 'top' | 'bottom' | 'left' | 'right' ) {
        this._location = value;

        this.createDragElement();
    }
    get location(): 'top' | 'bottom' | 'left' | 'right' {
        return this._location;
    }
    private _visibility: 'hidden' | 'visible' = 'hidden';
    @Input( 'resizeVisibility' ) set visibility( value: 'hidden' | 'visible' ) {
        
        if ( !this._dragElement ) {
            return;
        }

        this.renderer.setStyle( this._dragElement, 'opacity', value === 'hidden' ? 0 : 1 );

        this._visibility = value;
    }
    public get visibility(): 'hidden' | 'visible' {
        return this._visibility;
    }

    constructor(
        private elementRef: ElementRef<HTMLElement>,
        private renderer: Renderer2,
        @Inject( DOCUMENT ) private document: Document,
        private ngZone: NgZone
    ) { }

    ngOnInit() {
        this.makeHostPositioned();
        this.createDragElement();
        this.observeHostResize();
        this.ngZone.runOutsideAngular( () => window.addEventListener( 'resize', this._windowResizeListener ) );
    }

    ngOnDestroy() {
        window.removeEventListener( 'resize', this._windowResizeListener );
        this.removeDragListeners();
        this.stopObservingHostResize();
        this.removeDragElement();
    }

    @HostListener( 'document:mousedown', [ '$event' ] ) onMousedownHandler( event: MouseEvent ) {
        if ( this._dragging ) {
            return;
        }
        
        if ( event.target === this._dragElement ) {
            this._userSelectValue = this.elementRef.nativeElement.style.userSelect;
            this.elementRef.nativeElement.style.userSelect = 'none';
            this._dragging = true;
            this.updateMax();

            this.ngZone.runOutsideAngular( () => {
                this.document.addEventListener( 'mousemove', this._mousemoveListener );
                this.document.addEventListener( 'mouseup', this._mouseupListener );
            } );
        }
    }










    /**
     * Ends a drag when the window loses focus mid-drag (alt-tab), which sends no mouseup, so the
     * panel doesn't stay unselectable and keep following the mouse.
     */
    @HostListener( 'window:blur' ) onWindowBlurHandler() {
        this.onMouseupHandler();
    }










    /**
     * Ends a drag: restores text selection on the panel and moves the handle to its new edge. The
     * document mouseup listener only exists during a drag, so ordinary clicks never reach it.
     * Emits resizeEnd so the host reads the new size only after a real drag.
     */
    private onMouseupHandler() {
        if ( !this._dragging ) {
            return;
        }
        this.removeDragListeners();
        this.elementRef.nativeElement.style.userSelect = this._userSelectValue;
        this._dragging = false;
        this.setPosition();
        this.resizeEnd.emit();
    }










    /**
     * Resizes the host while a drag is in progress. Only listened to during a drag, outside
     * Angular's zone, so moving the mouse doesn't run change detection.
     *
     * @param event The mousemove event.
     */
    private onMousemoveHandler( event: MouseEvent ) {
        if ( !this._dragging ) {
            return;
        }
        
        if ( this._location === 'top' ) {
            this.renderer.setStyle( this.elementRef.nativeElement, 'height', `${this.elementRef.nativeElement.offsetHeight - event.movementY}px` );

            if ( this.elementRef.nativeElement.offsetHeight < ResizeableDirective.minimumSize ) {
                this.renderer.setStyle( this.elementRef.nativeElement, 'height', `${ResizeableDirective.minimumSize}px` );
            } else if ( this._heightMax > 0 && this.elementRef.nativeElement.offsetHeight > this._heightMax ) {
                this.renderer.setStyle( this.elementRef.nativeElement, 'height', `${this._heightMax}px` );
            }

        } else if ( this._location === 'bottom' ) {
            this.renderer.setStyle( this.elementRef.nativeElement, 'height', `${this.elementRef.nativeElement.offsetHeight + event.movementY}px` );
        } else if ( this._location === 'left' ) {
            this.renderer.setStyle( this.elementRef.nativeElement, 'width', `${this.elementRef.nativeElement.offsetWidth - event.movementX}px` );

            if ( +this.elementRef.nativeElement.offsetWidth > this._widthMax ) {
                this.renderer.setStyle( this.elementRef.nativeElement, 'width', `${this._widthMax}px` );
            }

        } else if ( this._location === 'right' ) {
            this.renderer.setStyle( this.elementRef.nativeElement, 'width', `${this.elementRef.nativeElement.offsetWidth + event.movementX}px` );
        }

    }
    










    /**
     * The handle is positioned from the host's rectangle, which only works once the host is itself
     * positioned, so make a static host relative.
     */
    private makeHostPositioned() {
        let computedStyle = this.document.defaultView.getComputedStyle( this.elementRef.nativeElement );

        if ( !computedStyle.position || computedStyle.position === 'static' ) {
            this.renderer.setStyle( this.elementRef.nativeElement, 'position', 'relative' );
        }
    }










    /**
     * Keeps the handle on the host's edge when the host resizes without a window resize.
     */
    private observeHostResize() {
        if ( typeof ResizeObserver !== 'undefined' ) {
            this.ngZone.runOutsideAngular( () => {
                this._hostResizeObserver = new ResizeObserver( () => this.setPosition() );
                this._hostResizeObserver.observe( this.elementRef.nativeElement );
            } );
        }
    }










    /**
     * The handle lives on document.body, outside the host, so the observer must be released with
     * the directive or it leaks.
     */
    private stopObservingHostResize() {
        if ( this._hostResizeObserver ) {
            this._hostResizeObserver.disconnect();
            this._hostResizeObserver = undefined;
        }
    }










    /**
     * Drops the drag-only document listeners, so a destroyed directive can't keep resizing.
     */
    private removeDragListeners() {
        this.document.removeEventListener( 'mousemove', this._mousemoveListener );
        this.document.removeEventListener( 'mouseup', this._mouseupListener );
    }










    /**
     * Pulls the host back inside the maximum after the window shrank.
     */
    private clampToMax() {
        const element = this.elementRef.nativeElement;

        if ( this._location === 'top' && this._heightMax > 0 && element.offsetHeight > this._heightMax ) {
            this.renderer.setStyle( element, 'height', `${this._heightMax}px` );
        } else if ( this._location === 'left' && this._widthMax > 0 && element.offsetWidth > this._widthMax ) {
            this.renderer.setStyle( element, 'width', `${this._widthMax}px` );
        }
    }










    /**
     * Recomputes a percent maximum from the current window size.
     */
    private updateMax() {
        if ( this._maxRatio !== undefined ) {
            this._heightMax = this.document.defaultView.innerHeight * this._maxRatio;
            this._widthMax = this.document.defaultView.innerWidth * this._maxRatio;
        }
    }










    /**
     * Removes the handle from document.body if it is there.
     */
    private removeDragElement() {
        if ( this._dragElement ) {
            this._dragElement.remove();
            this._dragElement = undefined;
        }
    }










    /**
     * Creates the handle on document.body, replacing any earlier one so none is orphaned.
     */
    private createDragElement() {
        this.removeDragElement();

        // Create the drag element
        this._dragElement = this.renderer.createElement( 'div' );
        this._dragElement.style.userSelect = 'none';

        // Add the classes
        this.renderer.addClass( this._dragElement, 'resize-handle' );
        this.renderer.addClass( this._dragElement, `resize-${this._location}` );
        
        // Add the element to the parent
        this.renderer.appendChild( document.body, this._dragElement );

        this.setPosition();

        // Set the visibility
        this.renderer.setStyle( this._dragElement, 'opacity', this.visibility === 'hidden' ? 0 : 1 );

    }










    /**
     * Places the handle on the host's edge using the host's current viewport rectangle.
     */
    private setPosition() {
        if ( !this._dragElement ) {
            return;
        }

        let ownerRect = this.elementRef.nativeElement.getBoundingClientRect();

        if ( ownerRect ) {
            if ( this._location === 'top' ) {
                this.renderer.setStyle( this._dragElement, 'top', `${ownerRect.top}px` );
                this.renderer.setStyle( this._dragElement, 'left', `${ownerRect.left}px` );
                this.renderer.setStyle( this._dragElement, 'width', `${ownerRect.width}px` );
                this.renderer.setStyle( this._dragElement, 'height', `5px` );
            } else if ( this._location === 'bottom' ) {
                this.renderer.setStyle( this._dragElement, 'top', `${ownerRect.bottom - 5}px` );
                this.renderer.setStyle( this._dragElement, 'left', `${ownerRect.left}px` );
                this.renderer.setStyle( this._dragElement, 'width', `${ownerRect.width}px` );
                this.renderer.setStyle( this._dragElement, 'height', `5px` );
            } else if ( this._location === 'left' ) {
                this.renderer.setStyle( this._dragElement, 'top', `${ownerRect.top}px` );
                this.renderer.setStyle( this._dragElement, 'left', `${ownerRect.left}px` );
                this.renderer.setStyle( this._dragElement, 'width', `5px` );
                this.renderer.setStyle( this._dragElement, 'height', `${ownerRect.height}px` );
            } else if ( this._location === 'right' ) {
                this.renderer.setStyle( this._dragElement, 'top', `${ownerRect.top}px` );
                this.renderer.setStyle( this._dragElement, 'left', `${ownerRect.right - 5}px` );
                this.renderer.setStyle( this._dragElement, 'width', `5px` );
                this.renderer.setStyle( this._dragElement, 'height', `${ownerRect.height}px` );
            }
        
        }
    }


}
