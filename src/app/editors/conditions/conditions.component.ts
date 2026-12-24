import { Component, EventEmitter, Input, OnInit, Output, ViewChild } from '@angular/core';
import { MatTable } from '@angular/material/table';
import { OperatorTypes, TriggerCondition, TriggerConditionTypes } from 'src/app/core.model';
import { DialogService } from 'src/app/dialogs/dialog.service';
import { IpcService } from 'src/app/ipc.service';

@Component({
    selector: 'app-conditions',
    templateUrl: 'conditions.component.html',
    styleUrls: ['conditions.component.scss', '../../core.scss']
})

export class ConditionsComponent implements OnInit {

    @Input() public conditions: TriggerCondition[];
    @Input() public lighter: boolean = false;
    @Output() public conditionsChange: EventEmitter<TriggerCondition[]> = new EventEmitter<TriggerCondition[]>();

    public triggerConditionTypes: typeof TriggerConditionTypes = TriggerConditionTypes;
    public operatorTypes: typeof OperatorTypes = OperatorTypes;
    public storedVariables: string[] = [];
    public counters: string[] = [];
    private haveVariablesLoaded: boolean = false;
    private haveCountersLoaded: boolean = false;
    public conditionTableColumns = [ 'variable', 'operator', 'value', 'delete' ];

    @ViewChild( 'conditionsTable' ) private conditionsTable: MatTable<any>;

    constructor( private ipcService: IpcService, private dialogService: DialogService ) { }

    ngOnInit() {
        this.ipcService.getStoredVariables().subscribe( variables => this.onStoredVariablesLoaded( variables ) );
        this.ipcService.getCounterNames().subscribe( counters => this.onCountersLoaded( counters ) );
    }










    /**
     * Keeps the stored variable names for the picker, then checks the conditions.
     * @param variables The stored variable names, which may contain repeats.
     */
    private onStoredVariablesLoaded( variables: string[] ): void {
        this.storedVariables = this.getUniqueSortedNames( variables );
        this.haveVariablesLoaded = true;
        this.correctMismatchedConditionTypes();
    }










    /**
     * Keeps the counter names for the picker, then checks the conditions.
     * @param counters The counter names, which may contain repeats.
     */
    private onCountersLoaded( counters: string[] ): void {
        this.counters = this.getUniqueSortedNames( counters );
        this.haveCountersLoaded = true;
        this.correctMismatchedConditionTypes();
    }










    /**
     * Fixes older conditions whose stored type disagrees with the kind their name has, once
     * both lists are known.  The picker shows a condition under its stored type, so a wrong
     * type would show an empty picker, and the watcher would read the wrong kind.  The change
     * is emitted only when something was fixed, so the parent editor holds the same
     * conditions that the picker shows and they are saved with the trigger.
     */
    private correctMismatchedConditionTypes(): void {
        if ( !this.haveVariablesLoaded || !this.haveCountersLoaded ) {
            return;
        }
        let wasAnyCorrected = false;
        for ( const condition of this.conditions ?? [] ) {
            const isVariable = condition.conditionType === TriggerConditionTypes.VariableValue;
            const isCounter = condition.conditionType === TriggerConditionTypes.CounterValue;
            const isVariableName = this.storedVariables.includes( condition.variableName );
            const isCounterName = this.counters.includes( condition.variableName );
            if ( isVariable && isCounterName && !isVariableName ) {
                condition.conditionType = TriggerConditionTypes.CounterValue;
                wasAnyCorrected = true;
            } else if ( isCounter && isVariableName && !isCounterName ) {
                condition.conditionType = TriggerConditionTypes.VariableValue;
                wasAnyCorrected = true;
            }
        }
        if ( wasAnyCorrected ) {
            this.conditionsChange.emit( this.conditions );
        }
    }










    /**
     * Removes repeated names and sorts the rest case-insensitively.  Variables and counters
     * stay in separate lists, since a name can be both kinds.  Names that are not text are
     * left out, because a Store Variable action without a name saves a null one and sorting
     * it would throw.
     * @param names Stored names that may contain repeats.
     */
    private getUniqueSortedNames( names: string[] ): string[] {
        const usableNames = ( names ?? [] ).filter( name => typeof name === 'string' && name.length > 0 );
        return Array.from( new Set( usableNames ) ).sort( ( a, b ) => a.localeCompare( b, undefined, { sensitivity: 'base' } ) );
    }










    public addNewCondition(): void {
        let condition: TriggerCondition = new TriggerCondition();
        condition.conditionType = TriggerConditionTypes.VariableValue;
        this.conditions.push( condition );
        this.conditionsChange.emit( this.conditions );
        this.conditionsTable?.renderRows();
    }

    public deleteCondition( index: number ): void {
        this.dialogService.showConfirmationDialog(
            'Are you certain you want to delete this condition?',
            'Click "Yes" to delete the condition.',
            'Click "No" to cancel and close this dialog without deleting the condition.' )
            .subscribe( confirmed => {
                if ( confirmed ) {
                    this.doDeleteCondition( index );
                }
            } );
    }

    private doDeleteCondition( index: number ): void {
        this.conditions?.splice( index, 1 );
        this.onConditionChange();
        this.conditionsTable?.renderRows();
    }










    /**
     * Builds the picker key for a condition, so a name that is both a variable and a counter
     * highlights only the block matching the condition's stored type.
     * @param condition The condition shown in the picker row.
     */
    public getPickerKey( condition: TriggerCondition ): string {
        if ( condition.variableName === null || condition.variableName === undefined ) {
            return null;
        }
        const isCounter = condition.conditionType === TriggerConditionTypes.CounterValue;
        return ( isCounter ? 'counter:' : 'variable:' ) + condition.variableName;
    }










    /**
     * Stores the picked name and takes the condition type from the block it was picked in.
     * @param condition The condition being edited.
     * @param pickerKey The chosen option key, 'variable:' or 'counter:' followed by the name.
     */
    public onVariablePicked( condition: TriggerCondition, pickerKey: string ): void {
        const isCounter = pickerKey.startsWith( 'counter:' );
        condition.variableName = pickerKey.substring( pickerKey.indexOf( ':' ) + 1 );
        condition.conditionType = isCounter ? TriggerConditionTypes.CounterValue : TriggerConditionTypes.VariableValue;
        this.onConditionChange();
    }










    /**
     * Tells the parent trigger editor that the conditions changed.
     */
    public onConditionChange(): void {
        this.conditionsChange.emit( this.conditions );
    }

}
