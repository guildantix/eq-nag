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










/** How many different targets the sample timers use, so the grouped preview shows two groups. */
const sampleTargetCount = 2;










/** How many different spell names the sample timers cycle through. */
const sampleSpellCount = 3;










/** Target names the preview picks from. They are EverQuest NPC names, so the preview looks real. */
const sampleTargetNames: string[] = [
    'a bat', 'a skeleton', 'a spectre', 'a spider', 'Ambassador D`Vinn', 'Ancient Cyclops', 'Ankhefenmut',
    'Basher Sklama', 'Bilge Farfathom', 'Bixie Drone', 'Bouncer Hurd', 'Brownie Noble', 'Captain Krasnok', 'Cazel',
    'Choon', 'Cragbeast Queen', 'Dorn B\'Dynn', 'Emperor Crush', 'Fippy Darkpaw', 'Greater Werewolf', 'Grimfeather',
    'Jetsam', 'Kizdean Gix', 'Lockjaw', 'Meldrath the Malignant', 'Minotaur Lord', 'Peg Leg', 'Pixie Trickster',
    'Pyzjn', 'Quillmane', 'Sandgiant Hadden', 'Sergeant Slate', 'Terrorantula',
];










/** Damage over time spell names the preview picks from, so the bars look like real DoT timers. */
const sampleSpellNames: string[] = [
    'Asphyxiate', 'Asystole', 'Bane of Nife', 'Boil Blood', 'Bond of Death', 'Breath of Ro', 'Cascading Darkness',
    'Cessation of Cor', 'Chords of Dissonance', 'Clinging Darkness', 'Creeping Crud', 'Devouring Darkness',
    'Disease Cloud', 'Dooming Darkness', 'Drifting Death', 'Drones of Doom', 'Engulfing Darkness', 'Envenomed Bolt',
    'Flame Lick', 'Funeral Pyre of Kelador', 'Heat Blood', 'Ignite Blood', 'Immolate', 'Plague', 'Pox of Bertoxxulous',
    'Pyrocruor', 'Scourge', 'Splurt', 'Stinging Swarm', 'Venom of the Snake', 'Vexing Mordinia', 'Winged Death',
];










/**
 * Picks different random names from a list, so one preview never shows the same name twice.
 *
 * @param names The names to pick from.
 * @param count How many names to pick.
 */
function pickRandomNames( names: string[], count: number ): string[] {
    const remainingNames = [ ...names ];
    const pickedNames: string[] = [];

    while ( pickedNames.length < count && remainingNames.length > 0 ) {
        const index = Math.floor( Math.random() * remainingNames.length );
        pickedNames.push( remainingNames.splice( index, 1 )[ 0 ] );
    }

    return pickedNames;
}










/** A sample timer that is running. */
interface SampleTimerState {
    /** Counts up from one, so a row keeps its identity while it moves in the list. */
    id: number;
    /** The spell name shown on the bar. */
    name: string;
    /** The target the sample timer runs on. */
    target: string;
    /** When the sample timer started, in milliseconds since the epoch. */
    startedAt: number;
}










/** The sample timers of one target, shown under one header. */
interface SampleGroupView {
    /** The target name, or null when the overlay does not group by target. */
    target: string | null;
    /** The sample timers of this group, in the order the sort option picks. */
    timers: SampleTimerView[];
}










/** What one sample timer shows right now. */
interface SampleTimerView {
    /** The id of the sample timer this row belongs to. */
    id: number;
    /** The spell name shown on the bar. */
    name: string;
    /** The target the sample timer runs on. */
    target: string;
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

    /** The bars shown now: one group per target, or one group for all bars when not grouped. */
    public sampleGroups: SampleGroupView[] = [];

    private _sampleTimerLoopId: number = null;
    private _sampleTimers: SampleTimerState[] = [];
    private _sampleTargets: string[] = [];
    private _sampleSpellNames: string[] = [];
    private _nextSampleStartAt: number = 0;
    private _sampleStartCount: number = 0;
    private _destroyed: boolean = false;

    constructor(
        private ngZone: NgZone,
        private changeDetector: ChangeDetectorRef,
    ) { }

    ngOnInit() {
        // Picked once per preview, so the names do not change on every tick or option change.
        this._sampleTargets = pickRandomNames( sampleTargetNames, sampleTargetCount );
        this._sampleSpellNames = pickRandomNames( sampleSpellNames, sampleSpellCount );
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
     * Keeps the group elements in place between ticks, so a group header does not redraw.
     *
     * @param index The position of the group in the list.
     * @param group The group of sample timers.
     */
    public trackSampleGroup( index: number, group: SampleGroupView ): string | null {
        return group.target;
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
     * Adds one sample timer. The spell names cycle in three and the targets alternate, so the
     * names stay unique while visible and every target has timers.
     *
     * @param startedAt When the sample timer started, in milliseconds.
     */
    private addSampleTimer( startedAt: number ): void {
        this._sampleStartCount++;
        this._sampleTimers.push( {
            id: this._sampleStartCount,
            name: this._sampleSpellNames[ ( this._sampleStartCount - 1 ) % this._sampleSpellNames.length ],
            target: this._sampleTargets[ ( this._sampleStartCount - 1 ) % this._sampleTargets.length ],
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
                target: timer.target,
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

        // The overlay keeps its groups in creation order and sorts only inside a group.
        if ( this.isGrouped ) {
            this.sampleGroups = this._sampleTargets
                .map( target => ( { target, timers: views.filter( view => view.target === target ) } ) )
                .filter( group => group.timers.length > 0 );
        } else {
            this.sampleGroups = [ { target: null, timers: views } ];
        }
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
