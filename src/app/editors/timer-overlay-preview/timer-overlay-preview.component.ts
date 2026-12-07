import { ChangeDetectionStrategy, ChangeDetectorRef, Component, HostBinding, Input, NgZone, OnDestroy, OnInit } from '@angular/core';
import { OverlayWindowModel, TimerSortTypes } from 'src/app/core.model';

/** How long each sample timer runs, in seconds. */
const sampleTimerSeconds = 10;

/** How often a new sample timer starts; with a 10 s timer, up to three bars are visible. */
const sampleStartEveryMilliseconds = 4000;

/** The overlay's own ticker runs every 250 ms, so the preview moves at the same pace. */
const sampleTickMilliseconds = 250;

/** Time left on the three bars of the first frame, oldest first (they start 90%, 50%, 10% full). */
const sampleSeedSecondsRemaining = [ 1, 5, 9 ];










/** A sample timer that is running. */
interface SampleTimerState {
    /** Counts up from one, so a row keeps its identity while it moves in the list. */
    id: number;
    /** The sample name shown on the bar, such as "Dot 01". */
    name: string;
    /** When the sample timer started, in milliseconds since the epoch. */
    startedAt: number;
}










/** What one sample timer shows right now. */
interface SampleTimerView {
    /** The id of the sample timer this row belongs to. */
    id: number;
    /** The sample name shown on the bar. */
    name: string;
    /** The width of the bar, from 0 to 1. */
    fraction: number;
    /** The "(4s) " text before the name. */
    label: string;
}










/**
 * A look-alike of the Timer overlay for the overlay editor, fed with sample timers. It shares
 * no code with the overlay window (renderer.html), so its styles mirror the ones there. Its
 * loop and redraws stay inside this component, so the editor is not checked on every tick.
 */
@Component( {
    selector: 'app-timer-overlay-preview',
    templateUrl: 'timer-overlay-preview.component.html',
    styleUrls: [ 'timer-overlay-preview.component.scss' ],
    changeDetection: ChangeDetectionStrategy.OnPush,
} )
export class TimerOverlayPreviewComponent implements OnInit, OnDestroy {

    /** The overlay being edited; edited in place, so each tick re-reads it. */
    @Input() public model: OverlayWindowModel;
    /** The font as a quoted CSS value, so names such as "Press Start 2P" are valid. */
    @Input() public fontFamily: string | null = null;
    /** The tint behind each bar, derived from the bar colour. */
    @Input() public timerBackground: string | null = null;
    /** The overlay's background colour as CSS, or null for none. */
    @Input() public background: string | null = null;
    /** The overlay's border as CSS, or null for none. */
    @Input() public border: string | null = null;
    /** The line height as a CSS value. */
    @Input() public lineHeight: string = '0.9em';
    /** The group header font size in pixels, already limited to fit the preview. */
    @Input() public groupHeaderSize: number = 16;

    /** The bars shown right now, ordered like the overlay lists them. */
    public sampleTimers: SampleTimerView[] = [];

    private _sampleTimerLoopId: number = null;
    private _sampleTimers: SampleTimerState[] = [];
    private _nextSampleStartAt: number = 0;
    private _sampleStartCount: number = 0;
    private _destroyed: boolean = false;

    constructor(
        private ngZone: NgZone,
        private changeDetector: ChangeDetectorRef,
    ) { }

    ngOnInit() {
        this.startSampleTimerLoop();
    }

    ngOnDestroy() {
        this._destroyed = true;
        this.stopSampleTimerLoop();
    }










    /**
     * Whether the group layout is used; the host element is narrower when it is not.
     */
    @HostBinding( 'class.grouped' ) public get isGrouped(): boolean {
        return !!this.model?.groupByTarget;
    }










    /**
     * Whether the bars stack up from the bottom edge, like a reversed overlay.
     */
    public get isReversed(): boolean {
        return !!this.model?.reverse;
    }










    /**
     * Keeps the preview rows in place between ticks, so only their bars and labels change.
     *
     * @param index The position of the sample timer in the list.
     * @param sample The sample timer.
     */
    public trackSampleTimer( index: number, sample: SampleTimerView ): number {
        return sample.id;
    }










    /**
     * Starts the sample timers, so the preview moves like the real overlay. It runs outside the
     * zone so a tick redraws only this component, not the whole editor.
     */
    private startSampleTimerLoop(): void {
        if ( this._destroyed || this._sampleTimerLoopId !== null ) {
            return;
        }

        // Staggered starts, so the first frame already shows bars at different stages.
        const startedAt = Date.now();
        this._sampleTimers = [];
        this._sampleStartCount = 0;
        for ( const secondsRemaining of sampleSeedSecondsRemaining ) {
            this.addSampleTimer( startedAt - ( sampleTimerSeconds - secondsRemaining ) * 1000 );
        }
        this._nextSampleStartAt = startedAt + sampleStartEveryMilliseconds - 1000;
        this.refreshSampleTimers( startedAt );

        this.ngZone.runOutsideAngular( () => {
            this._sampleTimerLoopId = window.setInterval( () => this.tickSampleTimers(), sampleTickMilliseconds );
        } );
    }










    /**
     * Stops the sample timers, so nothing keeps redrawing a preview that is gone.
     */
    private stopSampleTimerLoop(): void {
        if ( this._sampleTimerLoopId !== null ) {
            window.clearInterval( this._sampleTimerLoopId );
            this._sampleTimerLoopId = null;
        }
    }










    /**
     * Adds one sample timer, named in a cycle of three so the names stay unique while visible.
     *
     * @param startedAt When the sample timer started, in milliseconds.
     */
    private addSampleTimer( startedAt: number ): void {
        this._sampleStartCount++;
        this._sampleTimers.push( {
            id: this._sampleStartCount,
            name: `Dot 0${( ( this._sampleStartCount - 1 ) % 3 ) + 1}`,
            startedAt,
        } );
    }










    /**
     * Starts a sample timer when one is due, drops the ones that ran out and redraws the preview.
     */
    private tickSampleTimers(): void {
        if ( this._destroyed ) {
            return;
        }

        const now = Date.now();

        if ( now >= this._nextSampleStartAt ) {
            this.addSampleTimer( now );
            this._nextSampleStartAt = now + sampleStartEveryMilliseconds;
        }

        this._sampleTimers = this._sampleTimers.filter( timer => now - timer.startedAt < sampleTimerSeconds * 1000 );
        this.refreshSampleTimers( now );
        this.changeDetector.detectChanges();
    }










    /**
     * Works out what each sample timer shows right now: its bar and its "(4s) " label, in the
     * order the sort option picks.
     *
     * @param now The current time in milliseconds.
     */
    private refreshSampleTimers( now: number ): void {
        const views = this._sampleTimers.map( timer => {
            const secondsRemaining = Math.max( 0, sampleTimerSeconds - ( now - timer.startedAt ) / 1000 );

            return {
                id: timer.id,
                name: timer.name,
                // A Timer or DoT bar fills up as time passes; only Countdown bars shrink.
                fraction: 1 - secondsRemaining / sampleTimerSeconds,
                label: `(${this.getDurationLabel( secondsRemaining )}) `,
            };
        } );

        // The overlay puts the shortest time remaining on top for Ascending and the longest for
        // Descending; the fraction grows as the time remaining shrinks. The sort is stable, so
        // None keeps the order of arrival.
        if ( this.model?.timerSortType === TimerSortTypes.Ascending ) {
            views.sort( ( first, second ) => second.fraction - first.fraction );
        } else if ( this.model?.timerSortType === TimerSortTypes.Descending ) {
            views.sort( ( first, second ) => first.fraction - second.fraction );
        }

        this.sampleTimers = views;
    }










    /**
     * Formats a time remaining like the overlay does for durations under a minute. The samples
     * run at most ten seconds, so the minute and hour formats never apply here.
     *
     * @param secondsRemaining The time remaining in seconds.
     */
    private getDurationLabel( secondsRemaining: number ): string {
        return `${Math.ceil( secondsRemaining )}s`;
    }

}
