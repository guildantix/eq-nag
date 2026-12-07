import { Component, DoCheck, HostListener, NgZone, OnDestroy, OnInit } from '@angular/core';
import { IpcService } from 'src/app/ipc.service';
import { OverlayBoundsChangedEventArgs, OverlayWindowModel, TextOverflowModel, TriggerAction, TimerSortTypes, StylePropertiesModel, getFontWeights } from 'src/app/core.model';
import { ActivatedRoute } from '@angular/router';
import { ThemePalette } from '@angular/material/core';
import { AbstractControl, FormControl } from '@angular/forms';
import { ColorUtility, Color } from '../../utilities';
import { canSendOverlayTest, sendOverlayTest } from 'src/app/overlays/overlay-test';
import { getOverlayTypeClass, getOverlayTypeLabel, getWeightSliderIndex, isListedFont, resolveWeightToSave, toCssFontFamily } from 'src/app/overlays/overlay-types';
import { MonitorSelectDialogComponent } from '../monitor-select-dialog/monitor-select-dialog.component';
import { MatDialog } from '@angular/material/dialog';
import { DialogService } from '../dialog.service';
// import { Color } from '@angular-material-components/color-picker';
// import { NgForm } from '@angular/forms';

/**
 * The overlay editor window: a live preview next to the settings, with Save and Cancel.
 */
@Component( {
    selector: 'app-overlay-editor-dialog',
    templateUrl: 'overlay-editor-dialog.component.html',
    styleUrls: [ 'overlay-editor-dialog.component.scss', '../../core.scss', '../../modal.scss' ],
} )
export class OverlayEditorDialogComponent implements OnInit, DoCheck, OnDestroy {

    public model: OverlayWindowModel;
    public phraseTableColumns = [ 'number', 'phrase', 'regEx', 'delete' ];
    public overlayId: string = null;
    public fontWeightIndex: number = 0;
    public dotGroupHeaderWeightIndex: number = 0;
    public color: ThemePalette = 'primary';
    public fontColor: Color = new Color( 255, 255, 255, 1 );
    public fontTransparency: number = 100;
    public backgroundTransparency: number = 0;
    public borderTransparency: number = 0;
    public _noChangesModel: OverlayWindowModel;
    public timerSortTypes: typeof TimerSortTypes = TimerSortTypes;
    public textBorderIntensity: number = 100;
    public textBorderColor: string = '#000000';
    public textGlowIntensity: number = 100;
    public textGlowColor: string = '#000000';
    public enterDescription: boolean;
    public showColoredBackground: boolean = false;
    private _baseline: string = null;
    /** Whether the model differs from the baseline; refreshed shortly after a change. */
    public hasUnsavedChanges: boolean = false;
    /** True once Save, Cancel or Close is closing the editor, so the unload handler stays out. */
    private _finished: boolean = false;
    private _unsavedCheckTimer: number = null;
    
    /**
     * The weights offered for the current font, or undefined when Nag has no list for it.
     */
    public get fontWeights(): number[] | undefined {
        return getFontWeights( this.model?.fontFamily );
    }










    /**
     * Whether the current font is one of the fonts Nag lists.
     */
    public get isListedFont(): boolean {
        return isListedFont( this.model?.fontFamily );
    }










    /**
     * The current font as a quoted CSS value for the preview, so names such as
     * "Press Start 2P" are valid.
     */
    public get previewFontFamily(): string | null {
        return toCssFontFamily( this.model?.fontFamily );
    }










    /**
     * Whether the weight slider has anything to pick; it is disabled for a font without a
     * weight list, which keeps its stored weight.
     */
    public get hasFontWeights(): boolean {
        return this.fontWeights !== undefined;
    }










    /**
     * The highest index of the weight slider.
     */
    public get maxFontWeightIndex(): number {
        const weights = this.fontWeights;

        return weights === undefined ? 1 : weights.length - 1;
    }










    /**
     * The weight the preview shows: the slider's pick, or the stored weight when the stored
     * weight is not in the font's list.
     */
    public get fontWeight(): string {
        const picked = resolveWeightToSave( this.fontWeights, this.fontWeightIndex, this.model.fontWeight );

        return picked === null || picked === undefined ? null : `${picked}`;
    }










    public get textShadow(): string {
        let shdw = null;
        if ( this.model.showTextBorder && this.textBorderColor ) {
            let textBorderColor = ColorUtility.FromHex( this.textBorderColor ).toHexString( this.model.textBorderIntensity );
            shdw = shdw ? shdw : '';
            shdw += `0px 0px 1px ${textBorderColor}, -1px -1px 0 ${textBorderColor}, 1px -1px 0 ${textBorderColor}, -1px 1px 0 ${textBorderColor}, 1px 1px 0 ${textBorderColor}`;
        }

        if ( this.model.showTextGlow && this.textGlowColor && this.textGlowIntensity ) {
            let textGlowColor = ColorUtility.FromHex( this.textGlowColor ).toHexString( this.model.textGlowIntensity );
            shdw = shdw ? shdw + ',' : '';
            shdw += `0px 0px ${this.model.textGlowSize}px ${textGlowColor}, -1px -1px ${this.model.textGlowSize}px ${textGlowColor}, 1px -1px ${this.model.textGlowSize}px ${textGlowColor}, -1px 1px ${this.model.textGlowSize}px ${textGlowColor}, 1px 1px ${this.model.textGlowSize}px ${textGlowColor}`;
        }
        
        return shdw;
    }

    public get backgroundColor(): string {
        if ( this.backgroundTransparency > 0 && this.model.backgroundColor ) {
            const backgroundColor = ColorUtility.FromHex( this.model.backgroundColor ).toHexString( this.backgroundTransparency / 100 );
            return backgroundColor;
        } else {
            return null;
        }
    }

    public get border(): string {
        if ( this.borderTransparency > 0 && this.model.borderColor ) {
            const borderColor = ColorUtility.FromHex( this.model.borderColor ).toHexString( this.borderTransparency / 100 );
            return `3px solid ${borderColor}`;
        } else {
            return null;
        }
    }

    public get lineHeight(): string {
        return `${( this.model.lineHeight > 10 ? this.model.lineHeight : 90 ) / 100}em`;
    }

    public get previewFontColor(): string {
        if ( this.fontTransparency > 0 ) {
            return ColorUtility.FromHex( this.model.fontColor ).toHexString( this.fontTransparency / 100 );
        } else {
            return this.model.fontColor;
        }
        
    }










    /**
     * The bars shown in the timer preview.
     */
    public readonly sampleTimers = [
        { name: 'Dot 01', percent: 85, time: '0:41' },
        { name: 'Dot 02', percent: 55, time: '0:16' },
        { name: 'Dot 03', percent: 25, time: '0:13' },
    ];










    /**
     * The flex alignment that places the preview text like the overlay does.
     */
    public get previewVerticalAlign(): string {
        if ( this.model.verticalAlignment === 'top' ) {
            return 'flex-start';
        }

        if ( this.model.verticalAlignment === 'bottom' ) {
            return 'flex-end';
        }

        return 'center';
    }










    /**
     * The background color of the timer bars in the preview.
     */
    public get previewTimerBackground(): string {
        if ( this.model.timerColor?.length > 0 ) {
            return ColorUtility.FromHex( this.model.timerColor ).darken( 0.93 ).toString( 0.75 );
        }

        return null;
    }










    /**
     * The group header size in the preview, capped so it fits the panel.
     */
    public get previewGroupHeaderSize(): number {
        return Math.min( this.model.groupHeaderSize, 24 );
    }










    /**
     * Whether there is a sample to show on this overlay type.
     */
    public get canSendTest(): boolean {
        return canSendOverlayTest( this.model.overlayType );
    }










    /**
     * The plain-English name of the overlay type.
     */
    public get typeLabel(): string {
        return getOverlayTypeLabel( this.model.overlayType, 'Other' );
    }










    /**
     * The css class that colors the type chip, matching the map.
     */
    public get typeClass(): string {
        return getOverlayTypeClass( this.model.overlayType );
    }










    /**
     * Explains what the overlay type shows. The type is fixed at creation because
     * the overlay renders differently for each type.
     */
    public get typeDescription(): string {
        const fixedTypeNote = 'The type is chosen when the overlay is created and cannot be changed.';

        if ( this.model.overlayType === 'Timer' ) {
            return `Shows countdown bars from Timer, Countdown and DoT actions. ${fixedTypeNote}`;
        }

        if ( this.model.overlayType === 'Alert' ) {
            return `Shows the text from "Show text" actions. ${fixedTypeNote}`;
        }

        if ( this.model.overlayType === 'FCT' ) {
            return `Shows floating combat text, such as damage and healing numbers. ${fixedTypeNote}`;
        }

        return fixedTypeNote;
    }

    constructor(
        private ipcService: IpcService,
        private route: ActivatedRoute,
        private dialog: MatDialog,
        private dialogService: DialogService,
        private ngZone: NgZone,
    ) { }

    ngOnInit() {
        this.model = new OverlayWindowModel();

        this.route.params.subscribe( params => {
            
            this.overlayId = params[ 'id' ];

            if ( this.overlayId != null ) {
                this.ipcService.getOverlayWindow( this.overlayId ).subscribe( overlay => {
                    
                    this.ipcService.enableOverlayEditMode( this.overlayId );
                    this._noChangesModel = JSON.parse( JSON.stringify( overlay ) );
                    this.model = overlay;
                    this.enterDescription = this.model.description?.length > 0;

                    this.model.textOverflow = Object.assign( new TextOverflowModel(), this.model.textOverflow );
                    this.model.fontColor = this.model.fontColor ? this.model.fontColor : '#ffffff';
                    this.model.backgroundColor = this.model.backgroundColor ? this.model.backgroundColor : '#000000';
                    this.model.borderColor = this.model.borderColor ? this.model.borderColor : '#000000';
                    this.model.textBorderColor = this.model.textBorderColor ? this.model.textBorderColor : '#000000';
                    this.model.textGlowColor = this.model.textGlowColor ? this.model.textGlowColor : '#000000';
                    this.model.fontTransparency = this.model.fontTransparency ?? 1;
                    this.model.backgroundTransparency = this.model.backgroundTransparency ?? 0;
                    this.model.borderTransparency = this.model.borderTransparency ?? 0;
                    this.model.fontFamily = this.model.fontFamily ? this.model.fontFamily : 'Roboto';
                    this.model.textBorderIntensity = this.model.textBorderIntensity ?? 1;
                    this.model.textGlowIntensity = this.model.textGlowIntensity ?? 1;
                    this.model.fontSize = this.model.fontSize > 0 ? this.model.fontSize : 14;
                    this.model.lineHeight = this.model.lineHeight > 0 ? this.model.lineHeight : 90;
                    this.model.fontWeight = this.model.fontWeight > 100 ? this.model.fontWeight : 400;
                    this.fontWeightIndex = getWeightSliderIndex( this.fontWeights, this.model.fontWeight );
                    this.fontTransparency = Math.round( this.model.fontTransparency * 100 );
                    this.backgroundTransparency = Math.round( this.model.backgroundTransparency * 100 );
                    this.borderTransparency = Math.round( this.model.borderTransparency * 100 );
                    this.textBorderColor = ColorUtility.FromHex( this.model.textBorderColor ).toHexString( 1 );
                    this.textGlowColor = ColorUtility.FromHex( this.model.textGlowColor ).toHexString( 1 );
                    this.textBorderIntensity = ColorUtility.FromHex( this.model.textBorderColor ).a * 100;
                    this.textGlowIntensity = ColorUtility.FromHex( this.model.textGlowColor ).a * 100;
                    this.dotGroupHeaderWeightIndex = getWeightSliderIndex( this.fontWeights, this.model.groupHeaderWeight );
                    window.setTimeout( () => this._baseline = JSON.stringify( this.model ) );
                } );

                this.ipcService.overlayBoundsChanged().subscribe( e => {
                    if ( e.overlayId === this.overlayId ) {
                        this.model.x = e.bounds.x;
                        this.model.y = e.bounds.y;
                        this.model.windowWidth = e.bounds.width;
                        this.model.windowHeight = e.bounds.height;
                        this.model.displayBounds = e.displayBounds;
                        this.model.displayId = e.displayId;
                        if ( e.persisted === true ) {
                            this.keepSavedBounds( e );
                        }
                    }
                } );
            }
     
        } );
        
    }

    ngDoCheck() {
        this.scheduleUnsavedChangesCheck();
    }

    ngOnDestroy() {
        window.clearTimeout( this._unsavedCheckTimer );
    }









    
    /**
     * Sets the font family and broadcasts the model.
     */
    public onChangeFontFamily(): void {
        const weights = this.fontWeights;
        this.fontWeightIndex = -1;
        this.dotGroupHeaderWeightIndex = -1;

        // A font without a weight list keeps the stored weight and shows no selection.
        if ( weights === undefined ) {
            this.broadcastModel();
            return;
        }

        const fi: number = weights.indexOf( this.model.fontWeight );

        if ( fi > -1 ) {
            this.fontWeightIndex = fi;
            this.dotGroupHeaderWeightIndex = fi;
        } else {

            for ( let i = 100; i < 500; i += 100 ) {
                const lfi: number = weights.indexOf( this.model.fontWeight - i );
                const ufi: number = weights.indexOf( this.model.fontWeight + i );
                if ( lfi > -1 ) {
                    this.fontWeightIndex = lfi;
                    this.dotGroupHeaderWeightIndex = lfi;
                    break;
                } else if ( ufi > -1 ) {
                    this.fontWeightIndex = ufi;
                    this.dotGroupHeaderWeightIndex = ufi;
                    break;
                }
            }
            
        }

        this.fontWeightIndex = this.fontWeightIndex > -1 ? this.fontWeightIndex : 0;
        this.dotGroupHeaderWeightIndex = this.dotGroupHeaderWeightIndex > -1 ? this.dotGroupHeaderWeightIndex : 0;

        this.broadcastModel();
    }









    
    /**
     * Sets the font border intensity and broadcasts the model.
     */
    public onChangeTextBorderIntensity(): void {
        this.model.textBorderIntensity = this.textBorderIntensity / 100;
        this.broadcastModel();
    }









    
    /**
     * Sets the text glow intensity and broadcasts the model.
     */
    public onChangeTextGlowIntensity(): void {
        this.model.textGlowIntensity = this.textGlowIntensity / 100;
        this.broadcastModel();
    }









    
    /**
     * Sets the font transparency and broadcasts the model.
     */
    public onChangeFontTransparency(): void {
        this.model.fontTransparency = this.fontTransparency / 100;
        this.broadcastModel();
    }









    
    /**
     * Sets the background transparency and broadcasts the model.
     */
    public onChangeBackgroundTransparency(): void {
        this.model.backgroundTransparency = this.backgroundTransparency / 100;
        this.broadcastModel();
    }









    
    /**
     * Sets the border transparency and broadcasts the model.
     */
    public onChangeBorderTransparency(): void {
        this.model.borderTransparency = this.borderTransparency / 100;
        this.broadcastModel();
    }









    
    /**
     * Sets the font color and broadcasts the model.
     */
    public onChangeFontColor(): void {
        this.model.fontColor = this.fontColor.toHex();
        this.broadcastModel();
    }









    
    /**
     * Broadcasts the model to the overlay.
     */
    public broadcastModel(): void {
        // An index of -1 means the stored weight is not in the font's list; keep it.
        this.model.fontWeight = resolveWeightToSave( this.fontWeights, this.fontWeightIndex, this.model.fontWeight );
        this.model.groupHeaderWeight = resolveWeightToSave(
            this.fontWeights, this.dotGroupHeaderWeightIndex, this.model.groupHeaderWeight );
        this.model.textBorderColor = ColorUtility.FromHex( this.textBorderColor ).toHexString( this.model.textBorderIntensity );
        this.model.textGlowColor = ColorUtility.FromHex( this.textGlowColor ).toHexString( this.model.textGlowIntensity );
        this.ipcService.broadcastOverlayModel( this.model );
    }
    








    
    /**
     * Broadcasts the model to the overlay.
     * 
     * @param style The style that changed.
     */
    public styleChange( style: StylePropertiesModel ) {
        // TODO: Wat?
        this.broadcastModel();
    }









    
    /**
     * Closes the editor window by any route other than Save, Cancel or Close, such as Alt+F4,
     * and puts back the overlay's saved look, since the preview already changed the live overlay.
     */
    @HostListener( 'window:beforeunload' ) public onBeforeUnload(): void {
        if ( !this._finished && this.refreshHasUnsavedChanges() ) {
            this.ipcService.updateOverlayWindow( this._noChangesModel ).subscribe( success => { } );
        }
        this.ipcService.disableOverlayEditMode( this.overlayId );
    }










    /**
     * Makes a position that main already saved part of what Cancel and Alt+F4 revert to, and of
     * the unsaved-changes baseline, so only the editor's own edits are ever undone.
     *
     * @param e The bounds the main process saved.
     */
    private keepSavedBounds( e: OverlayBoundsChangedEventArgs ): void {
        const baseline = JSON.parse( this._baseline ?? 'null' );
        for ( const target of [ this._noChangesModel, baseline ] ) {
            if ( target !== null && target !== undefined ) {
                target.x = e.bounds.x;
                target.y = e.bounds.y;
                target.windowWidth = e.bounds.width;
                target.windowHeight = e.bounds.height;
                target.displayBounds = e.displayBounds;
                target.displayId = e.displayId;
            }
        }
        if ( baseline !== null ) {
            this._baseline = JSON.stringify( baseline );
        }
    }










    /**
     * Compares the model with how it looked once it loaded and remembers the answer.
     */
    public refreshHasUnsavedChanges(): boolean {
        this.hasUnsavedChanges = this._baseline !== null && this._baseline !== undefined && JSON.stringify( this.model ) !== this._baseline;

        return this.hasUnsavedChanges;
    }










    /**
     * Schedules one comparison shortly after the view was last checked, so the unsaved-changes
     * note follows edits without comparing the whole model on every change detection pass.
     */
    private scheduleUnsavedChangesCheck(): void {
        if ( this._unsavedCheckTimer !== null ) {
            return;
        }

        this.ngZone.runOutsideAngular( () => {
            this._unsavedCheckTimer = window.setTimeout( () => {
                this._unsavedCheckTimer = null;
                const before = this.hasUnsavedChanges;
                // Only a changed answer needs another view update.
                if ( this.refreshHasUnsavedChanges() !== before ) {
                    this.ngZone.run( () => { } );
                }
            }, 250 );
        } );
    }










    /**
     * Cancels the overlay editor, asking first when there are unsaved changes.
     */
    public requestClose(): void {
        if ( !this.refreshHasUnsavedChanges() ) {
            this.closeModal();
            return;
        }
        this.dialogService
            .showConfirmationDialog(
                'Close without saving?',
                'Click "Discard" to close the editor and lose your changes.',
                'Click "Keep editing" to go back to the editor.',
                null, 'normal', null,
                { Yes: 'Discard', No: 'Keep editing' } )
            .subscribe( discard => {
                if ( discard ) {
                    this.cancel();
                }
            } );
    }










    /**
     * Cancels the overlay editor, reverting any changes made.
     */
    public cancel(): void {
        this._finished = true;
        this.ipcService.updateOverlayWindow( this._noChangesModel ).subscribe( success => { } );
        this.closeModal();
    }









    
    /**
     * Closes the modal.
     */
    public closeModal(): void {
        this._finished = true;
        this.ipcService.closeThisChild();
    }









    
    /**
     * Saves the overlay.
     */
    public save(): void {
        if ( this.overlayId == null ) {
            this.closeModal();
        } else {
            if ( this.model.timerColor?.length > 0 ) {
                this.model.timerBackgroundColor = ColorUtility.FromHex( this.model.timerColor ).darken( 0.93 ).toString( 0.75 );
            }
            this.ipcService.updateOverlayWindow( this.model ).subscribe( success => { } );
            this.closeModal();
        }
    }









    
    /**
     * Sends the overlay to the origin of the user selected display.
     */
    sendToOrigin() {
        this.dialog.open<MonitorSelectDialogComponent, any, number|null>( MonitorSelectDialogComponent, {
            width: '750px',
            data: {
                message: [ 'Select which monitor to move this overlay to.' ],
                displayId: this.model.displayId ?? null,
            },
            panelClass: 'app-dialog',
        } ).afterClosed().subscribe( displayId => {
            if ( displayId !== null ) {
                window.api.logger.info( `[OverlayEditor:sendToOrigin] Sending overlay ${this.overlayId} to display ${displayId}` );
                this.ipcService.sendOverlayToOrigin( this.overlayId, displayId );
            }
        } );
    }
    








    
    /**
     * Sends a test display text to the overlay.
     */
    public sendDisplayTextTest(): void {
        sendOverlayTest( this.ipcService, this.model );
    }










}
