import { Component, DoCheck, ElementRef, HostListener, NgZone, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { IpcService } from '../ipc.service';
import * as _ from 'lodash-es';
import { ConsoleListComponent } from './console-list.component';
import { ResizeableDirective } from '../core/resizeable.directive';

/**
 * The debug console panel: the search box, filters, command input and scrolling around the list.
 */
@Component( {
    selector: 'app-debug-console',
    templateUrl: 'debug-console.component.html',
    styleUrls: [ 'debug-console.component.scss' ],
} )
export class DebugConsoleComponent implements OnInit, OnDestroy, DoCheck {

    /** The height the console occupies when it is collapsed to its title bar. */
    private static readonly collapsedHeight: number = 24;
    /** Same floor as the drag handle, so a restored height is always one the user could drag to. */
    private static readonly minHeight: number = ResizeableDirective.minimumSize;
    /** The share of the window height the console may take up. */
    private static readonly maxHeightRatio: number = 0.8;

    private _show: boolean = DebugConsoleComponent.loadOpen();
    @ViewChild( 'consoleList', { static: false } ) consoleList: ConsoleListComponent;
    private _container: ElementRef<HTMLDivElement>;
    private _resizeObserver: ResizeObserver;
    private _savedHeight: number | null = null;
    public showInput: boolean = true;
    public consoleCommand: string | undefined = undefined;
    public showTriggerHistory: boolean = false;
    public characterId: string = null;
    // public parseType: 'successful' | 'failed' = 'successful';
    public searchText: string = null;
    /** The search text applied to the filter after the typing delay. */
    public appliedSearchText: string = null;
    /** The timeout id of the pending search text update. */
    private _searchTimeoutId: any = null;
    public scrolling: boolean = false;
    public characterOptions: { id: string, name: string, server: string }[] = [];
    private _atBottom: boolean = true;










    /** Whether the console is open; the state is remembered across restarts. */
    public get show(): boolean {
        return this._show;
    }










    /**
     * Opens or closes the console and remembers the choice.
     *
     * @param value True to open the console.
     */
    public set show( value: boolean ) {
        this._show = value;
        DebugConsoleComponent.store( 'nagConsoleOpen', value ? 'true' : 'false' );
    }










    public get atBottom(): boolean {
        return this._atBottom;
    }
    public get showBottomTools(): boolean {
        return !this.atBottom;
    }










    /**
     * Restores the saved height and publishes the console's height as the container appears or
     * disappears, so the tabs above can end where the console starts.
     *
     * @param value The console container, or undefined when the console is collapsed.
     */
    @ViewChild( 'container', { static: false } ) set container( value: ElementRef<HTMLDivElement> ) {
        this._resizeObserver?.disconnect();
        this._container = value;

        if ( value?.nativeElement ) {
            const savedHeight = DebugConsoleComponent.loadHeight();
            if ( savedHeight ) {
                value.nativeElement.style.height = `${savedHeight}px`;
            }

            this.publishHeight( value.nativeElement.offsetHeight );
            this.ngZone.runOutsideAngular( () => {
                this._resizeObserver = new ResizeObserver( () => this.publishHeight( value.nativeElement.offsetHeight ) );
                this._resizeObserver.observe( value.nativeElement );
            } );
        } else {
            this.publishHeight( DebugConsoleComponent.collapsedHeight );
        }
    }










    /** The console container element, if the console is open. */
    get container(): ElementRef<HTMLDivElement> {
        return this._container;
    }

    constructor(
        private readonly ipcService: IpcService,
        private readonly ngZone: NgZone,
    ) { }

    ngOnInit() {
        this.ipcService.getCharacters().subscribe( options => {
            this.characterOptions = _.orderBy( options.map( x => ( { id: x.characterId, name: x.name, server: x.server } ) ), [ 'server', 'name' ] );
        } );

    }

    ngOnDestroy(): void {
        clearTimeout( this._searchTimeoutId );
        this._resizeObserver?.disconnect();
        document.documentElement.style.removeProperty( '--nag-console-height' );
    }

    ngDoCheck(): void {
        if ( this.container?.nativeElement ) {
            const element = this.container.nativeElement;
            this._atBottom = element.scrollTop >= element.scrollHeight - element.offsetHeight;
        }
    }










    /**
     * Shows or hides the debug console when F12 is released.
     *
     * @param event The keyboard event.
     */
    @HostListener( 'document:keyup', [ '$event' ] ) onKeydownHandler( event: KeyboardEvent ) {
        if ( event.key === 'F12' ) {
            this.show = !this.show;
        }
    }










    /**
     * Tracks whether the user has scrolled up from the bottom, so new messages don't pull the
     * view down.
     *
     * @param event The wheel event.
     */
    @HostListener( 'wheel', [ '$event' ] ) onScroll( event: Event ) {
        if ( !this.container?.nativeElement ) {
            return;
        }

        if ( this.container.nativeElement.scrollTop >= this.container.nativeElement.scrollHeight - this.container.nativeElement.offsetHeight ) {
            this.scrolling = false;
        } else {
            this.scrolling = true;
        }
        
    }










    /**
     * Remembers the console height after the user dragged the resize handle, so it is restored on
     * the next start. Called only after a real drag, not on every click in the app.
     */
    public onResizeEnd(): void {
        if ( this.container?.nativeElement ) {
            const height = this.container.nativeElement.offsetHeight;
            if ( height !== this._savedHeight ) {
                this._savedHeight = height;
                DebugConsoleComponent.store( 'nagConsoleHeight', `${height}` );
            }
        }
    }










    /**
     * Applies the search text to the list after the user stops typing.
     *
     * @param value The current search text.
     */
    public onSearchTextChanged( value: string ): void {
        this.searchText = value;
        clearTimeout( this._searchTimeoutId );
        this._searchTimeoutId = setTimeout( () => this.appliedSearchText = this.searchText, 150 );
    }










    /**
     * Publishes the height the console currently occupies at the bottom of the window.
     *
     * @param height The height in pixels.
     */
    private publishHeight( height: number ): void {
        document.documentElement.style.setProperty( '--nag-console-height', `${height}px` );
    }










    /**
     * Returns the persisted open state of the console.
     */
    private static loadOpen(): boolean {
        try {
            return localStorage.getItem( 'nagConsoleOpen' ) === 'true';
        } catch {
            // localStorage can be unavailable, so start closed.
            return false;
        }
    }










    /**
     * Returns the persisted console height clamped to the allowed range, or null when none is
     * stored.
     */
    private static loadHeight(): number | null {
        try {
            const height = parseInt( localStorage.getItem( 'nagConsoleHeight' ), 10 );
            if ( isNaN( height ) ) {
                return null;
            }

            const maxHeight = window.innerHeight * DebugConsoleComponent.maxHeightRatio;

            return Math.max( DebugConsoleComponent.minHeight, Math.min( height, maxHeight ) );
        } catch {
            // localStorage can be unavailable, so fall back to the default height.
            return null;
        }
    }










    /**
     * Stores a value in local storage, ignoring failures.
     *
     * @param key The storage key.
     * @param value The value to store.
     */
    private static store( key: string, value: string ): void {
        try {
            localStorage.setItem( key, value );
        } catch {
            // localStorage can be unavailable; the console still works, it just won't remember.
        }
    }










    /**
     * Sends the entered console command to the server.
     */
    sendConsoleCommand(): void {
        if ( this.consoleCommand ) {
            this.ipcService.sendConsoleCommand( this.consoleCommand );
            this.consoleCommand = undefined;
        }
    }









    
    /**
     * Clears all trigger history.
     */
    public clear() {
        this.ipcService.clearTriggerHistory();
        this.consoleList.clear();
    }









    
    /**
     * Changes the view back to the full history.
     */
    public hideTriggerHistory() {
        this.consoleList.hideTriggerHistory();
    }









    
    /**
     * Opens the trigger editor dialog.
     */
    public showEditTriggerDialog() {
        this.consoleList.showEditTriggerDialog();
    }









    
    /**
     * Filters the console list by the given parse type.
     * 
     * @param parseType The type of parse to show.
     */
    public setParseType( parseType: 'successful' | 'failed' ) {
        this.consoleList.setParseType( parseType );
    }









    
    /**
     * Scrolls to the bottom of the console when the list is updated.
     */
    public onListUpdated( scrollBottom: boolean ): void {
        if ( scrollBottom ) {
            if ( !this.scrolling && this.container?.nativeElement ) {
                this.container.nativeElement.scrollTop = this.container.nativeElement.scrollHeight;
            }
        }
    }










    /**
     * Scrolls to the bottom of the console and sets the scrolling flag to false.
     */
    public scrollToBottom(): void {
        this.scrolling = false;
        this.container.nativeElement.scrollTop = this.container.nativeElement.scrollHeight;
    }









    
}
