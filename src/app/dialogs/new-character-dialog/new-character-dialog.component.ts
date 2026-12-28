import { Component, OnInit, Inject, ElementRef, ViewChild } from '@angular/core';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { CharacterModel, NewCharacterOptionModel } from 'src/app/core.model';
import { IpcService } from 'src/app/ipc.service';
import { customAlphabet } from 'nanoid';
import { MatSelectChange } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import * as _ from 'lodash-es';

const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const nanoid = customAlphabet( alphabet, 16 );

@Component( {
    selector: 'app-new-character-dialog',
    templateUrl: 'new-character-dialog.component.html',
    styleUrls: [ '../dialog.styles.scss', '../../core.scss', '../../modal.scss', 'new-character-dialog.component.scss' ]
} )
export class NewCharacterDialogComponent implements OnInit {

    public url: string;
    public eqFolder: string = undefined;
    public model: CharacterModel | undefined = undefined;
    public serverOptions: NewCharacterOptionModel[] = [];
    public server: NewCharacterOptionModel;
    public existingCharacters: CharacterModel[] = [];
    public panel: 'missingInstallFolder' | 'selectCharacter' | 'modelReview' | 'manualInput' = 'selectCharacter';
    public selectedService: string | null = null;
    public readonly serviceOptions: { value: string, label: string }[] = [
        { value: 'daybreak', label: 'Daybreak' },
        { value: 'p99', label: 'P1999' },
        { value: 'takp', label: 'TAKP / Quarm' },
        { value: 'other', label: 'Other' },
    ];
    public otherServiceName: string = '';

    @ViewChild( 'fileSelector' ) private fileSelector: ElementRef<HTMLInputElement>;

    constructor(
        public dialogRef: MatDialogRef<NewCharacterDialogComponent>,
        @Inject( MAT_DIALOG_DATA ) public data: any,
        public ipcService: IpcService,
        private snackBar: MatSnackBar,
    ) { }

    ngOnInit(): void {
        // The EverQuest folder lookup decides what the dialog shows.
        this.ipcService.getCharacters().subscribe( characters => {
            this.existingCharacters = characters;
        } );
        this.ipcService.getEqInstallFolder().subscribe( folder => {
            // The lookup reports a missing folder as null, but undefined would
            // leave the search spinner up forever.
            this.eqFolder = folder ?? null;
            if ( this.eqFolder !== null ) {
                this.populateCharacterOptions();
            }

            if (this.eqFolder == undefined) {
                this.panel = 'missingInstallFolder';
            }
        } );
    }









    
    /**
     * Retrieves and populates the character options.
     */
    populateCharacterOptions(): void {
        
        let logsPath: string = this.eqFolder + '\\Logs';

        this.ipcService.getCharacterOptions( logsPath ).subscribe( options => {
            for ( let key in options ) {
                if ( options.hasOwnProperty( key ) ) {
                    let option: NewCharacterOptionModel = new NewCharacterOptionModel();
                    option.server = key;
                    option.options = options[ key ];
                    
                    this.serverOptions.push( option );
                }
            }
        } );
        
    }









    
    /**
     * Returns the character id of the character specified by their log file.
     * 
     * @param logFile The log file for the desired character.
     */
    findCharacterId( logFile: string ): string {
        
        if ( logFile ) {
            for ( let i = 0; i < this.existingCharacters?.length; i++ ) {
                if ( this.existingCharacters[ i ].logFile?.toLowerCase() === logFile?.toLowerCase() ) {
                    return this.existingCharacters[ i ].characterId;
                }
            }
        }

        return null;
    }









    
    /**
     * 
     * @param e The mat select change event args.
     * @param p99 If true, the selected character is on the p99 service.
     * @param daybreak If  true, the selected character is on the daybreak service.
     */
    selectModel( e: MatSelectChange, p99: boolean = false, daybreak: boolean = false ): void {
        this.selectedService = null;
        this.model = e.value;
        this.model.p99 = p99 === true;
        this.model.thj = e.value.thj === true;
        this.model.daybreak = daybreak === true || this.server?.service === 'Daybreak';

        // console.log( 'Selected model:', this.model );
        // console.log( 'Selected server:', this.server );
        // this.model.thj = true;
    }









    
    /**
     * Sets the service flags of the new character from the choice of the player.
     * 
     * @param service The service that the player picked.
     */
    selectService( service: string ): void {
        this.selectedService = service;
        this.model.daybreak = service === 'daybreak';
        this.model.p99 = service === 'p99';
        this.model.takp = service === 'takp';
        // The THJ server does not exist now, so a new character is never on it.
        this.model.thj = false;
    }










    /**
     * Changes the selected server.
     * 
     * @param e The mat select change event args.
     */
    selectServerModel( e: MatSelectChange ): void {
        this.server = e.value;
        console.log( 'Selected server:', e.value );
    }









    
    /**
     * Submits the current model to the service to create the character.
     */
    create(): void {
        this.ipcService.createCharacter( this.model ).subscribe( characterId => {
            if ( characterId != null ) {
                this.snackBar.open( 'Character added!', 'Dismiss', { duration: 2500 } );
                this.dialogRef.close( characterId );
            }
        } );
    }









    
    /**
     * Shows the file selector dialog.
     */
    showFileSelector() {
        this.fileSelector.nativeElement.click();
    }









    
    /**
     * Clears the selected character.
     */
    cancelCharacter() {
        this.model = undefined;
        this.selectedService = null;
        this.fileSelector.nativeElement.value = null;
        this.panel = this.eqFolder == null ? 'missingInstallFolder' : 'selectCharacter';
    }










    /**
     * Uses manual user input to create a character model.
     */
    createManualModel() {
        this.model.server = this.model.server?.toLowerCase() || '';
        this.panel = 'modelReview';
    }










    /**
     * Handles the file select event and parses the selected log file for character import.
     * 
     * @param e The event args.
     */
    fileSelected( e: any ) {
        if ( this.fileSelector.nativeElement.files?.length > 0 ) {
            const characterLogPath = window.api.getPathForFile( this.fileSelector.nativeElement.files[ 0 ] );
            const eqInstallFolder: string = characterLogPath.split( '\\Logs' )[ 0 ];
            this.selectedService = null;

            // eqlog_Erythor_thj.txt
            let thj = /eqlog_(?<Character>.*)_thj\.txt$/gi.exec( characterLogPath );
            if ( thj != null && thj?.groups?.Character != null ) {

                let option: CharacterModel = new CharacterModel();

                option.name = thj.groups.Character;
                option.server = 'The Heroes Journey';
                option.logFile = `${characterLogPath}`;
                option.takp = false;
                option.p99 = false;
                option.daybreak = false;
                option.thj = true;

                this.model = option;

            }

            let results = /eqlog_(?<Character>.*)_(?<Server>[a-z]*)\.txt$/gi.exec( characterLogPath );
            if ( results != null && results?.groups?.Character != null && results?.groups?.Server != null ) {

                let option: CharacterModel = new CharacterModel();

                option.name = results.groups.Character;
                option.server = results.groups.Server;
                option.logFile = `${characterLogPath}`;
                option.takp = false;
                option.p99 = false;
                option.daybreak = true;
                option.thj = false;

                this.model = option;

                this.ipcService.setEqInstallFolder( eqInstallFolder );
            }

            let p99Results = /eqlog_(?<Character>.*)_P1999(?<Server>[a-z]*)\.txt$/gi.exec( characterLogPath );
            if ( p99Results != null && p99Results?.groups?.Character != null && p99Results?.groups?.Server != null ) {

                let option: CharacterModel = new CharacterModel();

                option.name = p99Results.groups.Character;
                option.server = p99Results.groups.Server;
                option.logFile = `${characterLogPath}`;
                option.takp = false;
                option.p99 = true;
                option.daybreak = false;
                option.thj = false;

                this.model = option;

            }
            
            let p99Special = /eqlog_(?<Character>.*)_project1999\.txt$/gi.exec( characterLogPath );
            if ( p99Special != null && p99Special?.groups?.Character != null ) {

                let option: CharacterModel = new CharacterModel();

                option.name = p99Special.groups.Character;
                option.server = 'project1999';
                option.logFile = `${characterLogPath}`;
                option.takp = false;
                option.p99 = true;
                option.daybreak = false;
                option.thj = false;

                this.model = option;

            }

            // eqlog_Testname_pq.proj.txt
            let quarm = /eqlog_(?<Character>.*)_pq\.proj\.txt$/gi.exec( characterLogPath );
            if ( quarm != null && quarm?.groups?.Character != null ) {

                let option: CharacterModel = new CharacterModel();

                option.name = quarm.groups.Character;
                option.server = 'quarm'; // TODO: Find where this is used to display a value.
                option.logFile = `${characterLogPath}`;
                option.takp = true;
                option.p99 = false;
                option.daybreak = false;
                option.thj = false;

                this.model = option;

            }

            if ( this.model == undefined ) {
                this.model = new CharacterModel();
                this.model.logFile = `${characterLogPath}`;
                this.panel = 'manualInput';
            } else {
                this.panel = 'modelReview';
            }
        }
    }
    
}
