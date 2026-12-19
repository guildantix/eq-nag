import { Component, ElementRef, EventEmitter, Input, OnInit, Output, ViewChild } from '@angular/core';
import { ActionTypeIcons, ActionTypeLabels, ActionTypes, CapturePhrase, OverlayWindowModel, TriggerAction, TriggerFeatures } from 'src/app/core.model';
import { DialogService } from 'src/app/dialogs/dialog.service';
import { IpcService } from 'src/app/ipc.service';
import { MatMenuTrigger } from '@angular/material/menu';
import { applyNewActionDefaults, DefaultOverlayIds } from './new-action-defaults';

@Component( {
    selector: 'app-trigger-actions',
    templateUrl: 'trigger-actions.component.html',
    styleUrls: ['trigger-actions.component.scss', '../../core.scss', '../../modal.scss']
} )
export class TriggerActionsComponent implements OnInit {

    @Input() public actions: TriggerAction[];
    @Output() public actionsChange: EventEmitter<TriggerAction[]> = new EventEmitter<TriggerAction[]>();

    @Input() public isDev: boolean = false;
    @Input() public predefined: boolean = false;
    @Input() public capturePhrases: CapturePhrase[] = [];

    /**
     * Whether this editor renders its own New button. The trigger dialog turns it off because
     * it shows the button in its tab row instead; other hosts, such as the GINA import wizard,
     * keep the default.
     */
    @Input() public showNewButton: boolean = true;

    public actionTypes: typeof ActionTypes = ActionTypes;
    public actionTypeLabels = ActionTypeLabels;
    public actionTypeIcons = ActionTypeIcons;
    public overlays: OverlayWindowModel[] = [];
    private defaultOverlayIds: DefaultOverlayIds = {};
    
    public get alertOverlays(): OverlayWindowModel[] {
        return this.overlays.filter( f => f.overlayType === 'Alert' );
    }

    public get logOverlays(): OverlayWindowModel[] {
        return this.overlays.filter( f => f.overlayType === 'Log' );
    }

    public get timerOverlays(): OverlayWindowModel[] {
        return this.overlays.filter( f => f.overlayType === 'Timer' );
    }

    @ViewChild( 'content', { static: true } ) content: ElementRef<HTMLDivElement>;

    private _scrollTimeoutId: number | undefined = undefined;
    private _scrolling: boolean = false;
    public get scrolling(): boolean {
        return this._scrolling;
    }
    public set scrolling( value: boolean ) {
        this._scrolling = value;
        if ( value ) {
            if ( this._scrollTimeoutId ) {
                window.clearTimeout( this._scrollTimeoutId );
            }
            this._scrollTimeoutId = window.setTimeout( () => {
                this.scrolling = false;
                this.scrollIndex = -1;
            }, 3000 );
        }
    }
    public scrollIndex: number = -1;

    /** The duration filled in for each action at type pick, to tell it from a typed one. */
    private autoFilledDurations: WeakMap<TriggerAction, number> = new WeakMap<TriggerAction, number>();

    constructor( private dialogService: DialogService, private ipcService: IpcService ) { }

    ngOnInit() {
        
        this.ipcService.getOverlayWindows().subscribe( overlays => this.overlays = overlays );
        this.ipcService.getAlertOverlayId().subscribe( id => this.defaultOverlayIds.alertOverlayId = id );
        this.ipcService.getDetrimentalOverlayId().subscribe( id => this.defaultOverlayIds.detrimentalOverlayId = id );
        this.ipcService.getBeneficialOverlayId().subscribe( id => this.defaultOverlayIds.beneficialOverlayId = id );

    }










    /**
     * Returns true if there are no list actions in the actions array, or if 
     * the given action already is a list action.
     * 
     * @param action The action to check.
     */
    public canSelectList( action: TriggerAction ): boolean {
        return !this.actions.some( f => f.actionId !== action.actionId && f.actionType === ActionTypes.List );
    }









    
    /**
     * Adds a new empty action.
     */
    public addNewAction(): void {
        this.actions.push( new TriggerAction() );
        this.actionsChange.emit( this.actions );
    }









    
    /**
     * Deletes the specified action, after confirming with the user.
     * 
     * @param index The index of the action to remove.
     */
    public deleteAction( index: number ): void {
        this.dialogService
            .showConfirmationDialog(
                'Are you certain you want to delete this action?',
                'Click "Yes" to delete the action.',
                'Click "No" to cancel and close this dialog without deleting the action.' )
            .subscribe( confirmed => {
                if ( confirmed ) {
                    this.actions?.splice( index, 1 );
                    this.actionsChange.emit( this.actions );
                }
            } );
    }









    
    /**
     * Returns the name of the feature a Features action runs, for the action's summary line.
     * A missing key is Death Recap; a key this version does not know is shown as is.
     *
     * @param action The Features action to describe.
     */
    public featureLabel( action: TriggerAction ): string {
        const featureKey = action.featureKey ?? '';
        const feature = TriggerFeatures.find( knownFeature => knownFeature.key === featureKey );

        return feature ? feature.label : `Unknown (${featureKey})`;
    }










    /**
     * Returns a list of trigger actions not matching the given id.
     * 
     * @param actionId The action id to exclude.
     */
    public getOtherActions( actionId: string ): TriggerAction[] {
        return this.actions.filter( f => f.actionId !== actionId );
    }









    
    /**
     * Moves the action at the given index up one position.
     * 
     * @param index The index of the action to move up.
     */
    public moveUp( index: number, ev: MouseEvent ): void {

        this.scrolling = true;

        if ( index > 0 ) {
            const action = this.actions[ index ];
            this.actions.splice( index, 1 );
            this.actions.splice( index - 1, 0, action );
            this.actionsChange.emit( this.actions );
            this.scrollIndex = index - 1;
        }
    }









    
    /**
     * Moves the action at the given index down one position.
     * 
     * @param index The index of the action to move down.
     */
    public moveDown( index: number, ev: MouseEvent ): void {

        this.scrolling = true;

        if ( index < this.actions.length - 1 ) {
            const action = this.actions[ index ];
            this.actions.splice( index, 1 );
            this.actions.splice( index + 1, 0, action );
            this.actionsChange.emit( this.actions );
            this.scrollIndex = index + 1;
        }
    }









    /**
     * Updates the actionType for a specific action and closes the menu.
     * 
     * @param action The TriggerAction object to update.
     * @param selectedType The new ActionType to set.
     * @param menuTrigger The MatMenuTrigger instance to close after selection.
     */
    public selectActionType( action: TriggerAction, selectedType: ActionTypes, menuTrigger: MatMenuTrigger ): void {
        action.actionType = selectedType;
        // A new action has no type until it is picked here, so this is also where its defaults go.
        // Only empty fields change, so an overlay or duration that is already set stays.
        // The remembered value is compared with the current one, so a duration the user typed
        // afterwards is not mistaken for the filled one.
        const wasDurationAutoFilled = this.autoFilledDurations.get( action ) === action.duration;
        const isDurationAutoFilled = applyNewActionDefaults( action, this.overlays, this.defaultOverlayIds, wasDurationAutoFilled );
        if ( isDurationAutoFilled ) {
            this.autoFilledDurations.set( action, action.duration );
        } else {
            this.autoFilledDurations.delete( action );
        }
        // A feature key only means something on a Features action. Drop it so it is not
        // exported with another action type and does not return when Features is picked again.
        if ( selectedType !== ActionTypes.Features ) {
            delete action.featureKey;
        }
        this.actionsChange.emit( this.actions ); // Let the parent component react immediately.
        menuTrigger.closeMenu();
    }

}
