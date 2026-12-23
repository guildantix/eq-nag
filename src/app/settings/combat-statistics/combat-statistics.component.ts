import { AfterViewInit, ChangeDetectorRef, Component, Input, OnDestroy, OnInit } from '@angular/core';
import { PageEvent } from '@angular/material/paginator';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';
import { CharacterClassNames, DpsMeterSettings, PlayerInfo, ServerCombatModel, SettingsKeys } from 'src/app/core.model';
import { DialogService } from 'src/app/dialogs/dialog.service';
import { IpcService } from 'src/app/ipc.service';

interface IPlayerGridInfo {
    
    name: string;
    level: number;
    className: string;
    raceName: string;

}

interface IPetGridInfo {
    
    name: string;
    ownerName: string;

}

const pageSize = 10;



@Component( {
    selector: 'combat-statistics',
    templateUrl: 'combat-statistics.component.html',
    styleUrls: [ '../settings-component/settings.component.scss', '../../core.scss', './combat-statistics.component.scss' ],
    // This pane also opens in its own window, outside the Settings tab, so it carries its own copy.
    providers: [ { provide: MAT_FORM_FIELD_DEFAULT_OPTIONS, useValue: { floatLabel: 'always' } } ],
} )
export class CombatStatisticsComponent implements OnInit {

    public showCombatDatabase: boolean = false;

    private _showMinimalInterface: boolean = false;
    @Input() public get showMinimalInterface(): boolean {
        return this._showMinimalInterface;
    }
    public set showMinimalInterface( v: boolean ) {
        this._showMinimalInterface = v;
        this.showCombatDatabase = !v;
    }

    private _dpsMeterSettings: DpsMeterSettings = new DpsMeterSettings();
    private _dpsPlayerDelayIntervalId: number = null;
    private _dpsPlayerDelayRestoreValue: number | undefined = undefined;
    
    public get pageSize(): number {
        return pageSize;
    }

    public get dpsShow(): boolean {
        return this._dpsMeterSettings.show;
    }
    public set dpsShow( v: boolean ) {
        this._dpsMeterSettings.show = v;
        this.updateSetting( SettingsKeys.dpsMeterSettings, this._dpsMeterSettings, 0 );
    }
    
    public get dpsAutoFade(): boolean {
        return this._dpsMeterSettings.autoFade;
    }
    public set dpsAutoFade( v: boolean ) {
        this._dpsMeterSettings.autoFade = v;
        this.updateSetting( SettingsKeys.dpsMeterSettings, this._dpsMeterSettings, 500 );
    }
    
    public get dpsShowOnlyInCombat(): boolean {
        return this._dpsMeterSettings.showOnlyInCombat;
    }
    public set dpsShowOnlyInCombat( v: boolean ) {
        this._dpsMeterSettings.showOnlyInCombat = v;
        this.updateSetting( SettingsKeys.dpsMeterSettings, this._dpsMeterSettings, 500 );
    }

    public get dpsOnlyShowWhenFocused(): boolean {
        return !this._dpsMeterSettings.keepOnScreen;
    }
    public set dpsOnlyShowWhenFocused( v: boolean ) {
        this._dpsMeterSettings.keepOnScreen = !v;
        this.updateSetting( SettingsKeys.dpsMeterSettings, this._dpsMeterSettings, 0 );
    }

    // TODO: This is going to take some effort on the animation side of things, mixing with mouseenter/mouseleave events.
    // TODO: https://developer.mozilla.org/en-US/docs/Web/API/Element/animationend_event

    // public get dpsFadeDelaySec() : number {
    //     return this._dpsMeterSettings.fadeDelayMs / 1000;
    // }
    // public set dpsFadeDelaySec(v : number) {
    //     this._dpsMeterSettings.fadeDelayMs = v * 1000;
    //     this.updateSetting( SettingsKeys.dpsMeterSettings, this._dpsMeterSettings, 500 );
    // }
    
    // public get dpsFadeDurationSec() : number {
    //     return this._dpsMeterSettings.fadeDurationMs / 1000;
    // }
    // public set dpsFadeDurationSec(v : number) {
    //     this._dpsMeterSettings.fadeDurationMs = v * 1000;
    //     this.updateSetting( SettingsKeys.dpsMeterSettings, this._dpsMeterSettings, 500 );
    // }
    
    // public get dpsFadeOpacity() : number {
    //     return this._dpsMeterSettings.fadeOpacity;
    // }
    // public set dpsFadeOpacity(v : number) {
    //     this._dpsMeterSettings.fadeOpacity = v;
    //     this.updateSetting( SettingsKeys.dpsMeterSettings, this._dpsMeterSettings, 500 );
    // }
    
    public get encounterMinimumDamage(): number {
        return this._dpsMeterSettings.encounterMinimumDamage;
    }
    public set encounterMinimumDamage( v: number ) {
        this._dpsMeterSettings.encounterMinimumDamage = v;
        this.updateSetting( SettingsKeys.dpsMeterSettings, this._dpsMeterSettings, 500 );
    }

    public get highlightMyName(): boolean {
        return this._dpsMeterSettings.highlightMyName;
    }
    public set highlightMyName( v: boolean ) {
        this._dpsMeterSettings.highlightMyName = v;
        this.updateSetting( SettingsKeys.dpsMeterSettings, this._dpsMeterSettings, 500 );
    }

    public updatedSettings: string[] = [];

    public playerNames: Record<string, string[]> = {};
    public playerPageIndices: Record<string, number> = {};
    public petPageIndices: Record<string, number> = {};
    public npcPageIndices: Record<string, number> = {};
    public serverSearchText: Record<string, string> = {};
    public verifiedPlayersGridData: Record<string, IPlayerGridInfo[]> = {};
    public verifiedPetsGridData: Record<string, IPetGridInfo[]> = {};
    public verifiedNpcsGridData: Record<string, string[]> = {};
    public playersDataLength: Record<string, number> = {};
    public petDataLength: Record<string, number> = {};
    public npcDataLength: Record<string, number> = {};

    private _combatDatabases: ServerCombatModel[] = [];
    public get combatDatabases(): ServerCombatModel[] {
        return this._combatDatabases;
    }
    public set combatDatabases( v: ServerCombatModel[] ) {
        this._combatDatabases = v;
        this.playerNames = {};
        for ( const db of v ) {
            this.playerNames[ db.server ] = ( Object.keys( db.verifiedPlayers ) ?? [] ).sort();
            this.playerPageIndices[ db.server ] = 0;
            this.petPageIndices[ db.server ] = 0;
            this.npcPageIndices[ db.server ] = 0;
            this.serverSearchText[ db.server ] = null;
        }
        this.refreshLists();
    }

    constructor(
        private readonly ipcService: IpcService,
        private readonly dialogService: DialogService,
        private readonly changeDetectorRef: ChangeDetectorRef,
    ) { }

    ngOnInit() {
        this.loadSettings();
    }












    /**
     * Load settings from the main process.
     */
    loadSettings() {
        this.ipcService.watchSetting<DpsMeterSettings>( SettingsKeys.dpsMeterSettings ).subscribe( f => {
            this._dpsMeterSettings = f;
            this._dpsPlayerDelayRestoreValue = f.playerInactiveDelayMs / 1000;
        } );
        this.ipcService.getCombatDatabases().subscribe( f => this.combatDatabases = f );
    }









    
    /**
     * Generic setting update function.
     * 
     * @param key The setting key.
     * @param value The setting value.
     * @param delay Wait the given milliseconds before submitting changes.  If another change for the same key comes, the timeout is restarted.
     */
    public updateSetting<T>( key: SettingsKeys, value: T, delay: number = null, onExecuted: () => void = null ) {
        this.ipcService.updateSetting( key, value, delay, onExecuted );
        this.updatedSettings.push( key );
    }










    /**
     * Updates the player inactive delay.
     * 
     * @description This is a special case because it has a confirmation dialog if the user chooses a value below the recommended value.
     * 
     * @param v The player inactive delay.
     */
    public updatePlayerInactiveDelay( v: number ) {

        if ( v < 1 ) {
            v = 1;
        }

        if ( this._dpsPlayerDelayIntervalId > 0 ) {
            window.clearTimeout( this._dpsPlayerDelayIntervalId );
        }

        // this._dpsPlayerDelayRestoreValue = this._dpsPlayerDelayRestoreValue ?? this._dpsMeterSettings.playerInactiveDelayMs / 1000;
        this._dpsMeterSettings.playerInactiveDelayMs = v * 1000;
        this.updateSetting( SettingsKeys.dpsMeterSettings, this._dpsMeterSettings, 500, () => this._dpsPlayerDelayRestoreValue = this._dpsPlayerDelayRestoreValue ?? v );

        if ( v < 7 ) {
            this._dpsPlayerDelayIntervalId = window.setTimeout( () => {
                this.dialogService.showConfirmationDialog(
                    [ 'This value should not be less than 7 seconds to account for classes that primarily use damage over time spells.', `Are you sure you want to set this value to ${v} seconds?` ],
                    `Click "Yes" to set the delay to ${v} seconds.`,
                    'Click "Default" to change the delay to 7 seconds.',
                    `Click "Cancel" to close and reset the value back to ${this._dpsPlayerDelayRestoreValue} seconds.`,
                    'normal', null,
                    {
                        'No': 'Default, set to 7 seconds',
                    }
                ).subscribe( confirmed => {
                    if ( confirmed === true ) {
                        this._dpsMeterSettings.playerInactiveDelayMs = v * 1000;
                        this.updateSetting( SettingsKeys.dpsMeterSettings, this._dpsMeterSettings, 500 );
                    } else if ( confirmed === false ) {
                        this._dpsMeterSettings.playerInactiveDelayMs = 7 * 1000;
                        this.updateSetting( SettingsKeys.dpsMeterSettings, this._dpsMeterSettings, 500 );
                    } else {
                        this._dpsMeterSettings.playerInactiveDelayMs = this._dpsPlayerDelayRestoreValue * 1000;
                        this.updateSetting( SettingsKeys.dpsMeterSettings, this._dpsMeterSettings, 500 );
                    }
                    this._dpsPlayerDelayRestoreValue = undefined;
                    this.changeDetectorRef.detectChanges();
                } );
            }, 2500 );
        } else {
            // this._dpsPlayerDelayRestoreValue = undefined;
        }
    }










    /**
     * Updates the player page index for the given server.
     * 
     * @param server The server to page.
     * @param event The page event args.
     */
    public handlePlayerPageEvent( server: string, event: PageEvent ): void {
        this.playerPageIndices[ server ] = event.pageIndex;
        this.refreshLists();
    }










    /**
     * Updates the pet page index for the given server.
     * 
     * @param server The server to page.
     * @param event The page event args.
     */
    public handlePetPageEvent( server: string, event: PageEvent ): void {
        this.petPageIndices[ server ] = event.pageIndex;
        this.refreshLists();
    }










    /**
     * Updates the npc page index for the given server.
     * 
     * @param server The server to page.
     * @param event The page event args.
     */
    public handleNpcPageEvent( server: string, event: PageEvent ): void {
        this.npcPageIndices[ server ] = event.pageIndex;
        this.refreshLists();
    }










    /**
     * Updates the lists for each server list, filtering and paging the data.
     * 
     * @param server The server to page and filter.
     */
    public pageAndFilterServerLists( server: string ): void {
        const players = this.combatDatabases.find( f => f.server === server )?.verifiedPlayers ?? {};
        const search = this.serverSearchText[ server ]?.toLowerCase()?.trim();

        let filteredData: IPlayerGridInfo[] = [];
        for ( let i = 0; i < this.playerNames[ server ].length; i++ ) {
            let p = players[ this.playerNames[ server ][ i ] ] as IPlayerGridInfo;
            p.name = this.playerNames[ server ][ i ];
            if ( search != null && search.length > 0 && p.name.toLowerCase().indexOf( search ) < 0 && p.className.toLowerCase().indexOf( search ) < 0 ) {
                continue;
            }
            filteredData.push( p );
        }
        this.playersDataLength[ server ] = filteredData.length;

        const skip = this.playerPageIndices[ server ] * pageSize;
        const take = skip + pageSize > filteredData.length ? filteredData.length : skip + pageSize;
        const result: IPlayerGridInfo[] = [];
        for ( let i = skip; i < take; i++ ) {
            result.push( filteredData[ i ] );
        }

        this.verifiedPlayersGridData[ server ] = result;

        const pets = this.combatDatabases.find( f => f.server === server )?.verifiedPets?.sort() ?? [];
        const petOwners = this.combatDatabases.find( f => f.server === server )?.petOwners ?? {};
        let filteredPetData: IPetGridInfo[] = [];
        for ( let i = 0; i < pets.length; i++ ) {
            let petName = pets[ i ];
            let ownerName = petOwners[ petName ];
            if ( search != null && search.length > 0 && petName.toLowerCase().indexOf( search ) < 0 && ( ownerName?.toLowerCase()?.indexOf( search ) ?? -1 ) < 0 ) {
                continue;
            }
            let namedPet = petName.indexOf( '`' ) > 0;
            if ( !namedPet ) {
                filteredPetData.push( { name: petName, ownerName: ownerName } );
            }
        }
        this.petDataLength[ server ] = filteredPetData.length;

        const skipPet = this.petPageIndices[ server ] * pageSize;
        const takePet = skipPet + pageSize > filteredPetData.length ? filteredPetData.length : skipPet + pageSize;
        const resultPet: IPetGridInfo[] = [];
        for ( let i = skipPet; i < takePet; i++ ) {
            resultPet.push( filteredPetData[ i ] );
        }
        this.verifiedPetsGridData[ server ] = resultPet;


        const npcs = this.combatDatabases.find( f => f.server === server )?.verifiedNpcs?.sort() ?? [];
        let filteredNpcData: string[] = npcs.filter( f => search == null || search.length === 0 || f.toLowerCase().indexOf( search ) >= 0 );
        this.npcDataLength[ server ] = filteredNpcData.length;

        const skipNpc = this.npcPageIndices[ server ] * pageSize;
        const takeNpc = skipNpc + pageSize > filteredNpcData.length ? filteredNpcData.length : skipNpc + pageSize;
        const resultNpc: string[] = [];
        for ( let i = skipNpc; i < takeNpc; i++ ) {
            resultNpc.push( filteredNpcData[ i ] );
        }
        this.verifiedNpcsGridData[ server ] = resultNpc;
        
    }










    /**
     * Refreshes all server lists.
     */
    public refreshLists() {
        for ( const db of this.combatDatabases ) {
            this.pageAndFilterServerLists( db.server );
        }
    }










    /**
     * Updates the search text for the given server, and refreshes and filters 
     * all server lists.
     * 
     * @param server The server to search.
     */
    public handleSearchTextChange( server: string ): void {
        
        this.refreshLists();

        // If the index is greater than the number of pages, set it to the last page.
        let playerIndex = this.playerPageIndices[ server ];
        if ( playerIndex > Math.floor( this.playersDataLength[ server ] / pageSize ) ) {
            playerIndex = Math.floor( this.playersDataLength[ server ] / pageSize );
        }

        let petIndex = this.petPageIndices[ server ];
        if ( petIndex > Math.floor( this.petDataLength[ server ] / pageSize ) ) {
            petIndex = Math.floor( this.petDataLength[ server ] / pageSize );
        }

        let npcIndex = this.npcPageIndices[ server ];
        if ( npcIndex > Math.floor( this.npcDataLength[ server ] / pageSize ) ) {
            npcIndex = Math.floor( this.npcDataLength[ server ] / pageSize );
        }

        // If we've changed the index, then we need to refresh the lists again.
        if ( playerIndex !== this.playerPageIndices[ server ] || petIndex !== this.petPageIndices[ server ] || npcIndex !== this.npcPageIndices[ server ] ) {
            this.playerPageIndices[ server ] = playerIndex;
            this.petPageIndices[ server ] = petIndex;
            this.npcPageIndices[ server ] = npcIndex;
            this.refreshLists();
        }
    }










    /**
     * Moves the specified player or npc to the pets list.
     * 
     * @param server The name of the server.
     * @param name The name of the player or npc.
     * @param type The type of the entity.
     */
    public moveToPets( server: string, name: string, type: 'player' | 'npc' ): void {
        const db = this.combatDatabases.find( f => f.server === server );
        
        if ( db == null ) {
            return;
        }

        if ( type === 'player' ) {
            let player = db.verifiedPlayers[ name ] as IPlayerGridInfo;
            if ( player != null ) {
                delete db.verifiedPlayers[ name ];

                this.playerNames[ db.server ] = ( Object.keys( db.verifiedPlayers ) ?? [] ).sort();
            }
        } else if ( type === 'npc' ) {
            let npc = db.verifiedNpcs.find( f => f === name );
            if ( npc != null ) {
                db.verifiedNpcs.splice( db.verifiedNpcs.findIndex( f => f === name ), 1 );
            }
        }

        let pet = db.verifiedPets.find( f => f === name );
        if ( pet == null ) {
            db.verifiedPets.push( name );
        }

        this.saveChanges( server );
        this.refreshLists();
    }










    /**
     * Moves the specified player or pet to the npcs list.
     * 
     * @param server The name of the server.
     * @param name The name of the player or pet.
     * @param type The type of the entity.
     */
    public moveToNpcs( server: string, name: string, type: 'player' | 'pet' ): void {
        const db = this.combatDatabases.find( f => f.server === server );
        
        if ( db == null ) {
            return;
        }

        if ( type === 'player' ) {
            let player = db.verifiedPlayers[ name ] as IPlayerGridInfo;
            if ( player != null ) {
                delete db.verifiedPlayers[ name ];

                this.playerNames[ db.server ] = ( Object.keys( db.verifiedPlayers ) ?? [] ).sort();
            }
        } else if ( type === 'pet' ) {
            let pet = db.verifiedPets.find( f => f === name );
            if ( pet != null ) {
                db.verifiedPets.splice( db.verifiedPets.findIndex( f => f === name ), 1 );
            }
        }

        let npc = db.verifiedNpcs.find( f => f === name );
        if ( npc == null ) {
            db.verifiedNpcs.push( name );
        }

        this.saveChanges( server );
        this.refreshLists();
    }










    /**
     * Moves the specified pet or npc to the players list.
     * 
     * @param server The name of the server.
     * @param name The name of the pet or npc.
     * @param type The type of the entity.
     */
    public moveToPlayers( server: string, name: string, type: 'pet' | 'npc' ): void {
        const db = this.combatDatabases.find( f => f.server === server );
        
        if ( db == null ) {
            return;
        }

        if ( type === 'pet' ) {
            let pet = db.verifiedPets.find( f => f === name );
            if ( pet != null ) {
                db.verifiedPets.splice( db.verifiedPets.findIndex( f => f === name ), 1 );
            }
        } else if ( type === 'npc' ) {
            let npc = db.verifiedNpcs.find( f => f === name );
            if ( npc != null ) {
                db.verifiedNpcs.splice( db.verifiedNpcs.findIndex( f => f === name ), 1 );
            }
        }

        let player = db.verifiedPlayers[ name ] as IPlayerGridInfo;
        if ( player == null ) {
            db.verifiedPlayers[ name ] = { level: 0, className: '', raceName: '' };
            this.playerNames[ db.server ] = ( Object.keys( db.verifiedPlayers ) ?? [] ).sort();
        }

        this.saveChanges( server );
        this.refreshLists();
    }










    /**
     * Opens a dialog to allow the user to select the class for the specified 
     * user.
     * 
     * @param server The name of the server.
     * @param name The name of the player to select the class for.
     * @returns 
     */
    public selectPlayerClass( server: string, name: string ) {
        const db = this.combatDatabases.find( f => f.server === server );
        if ( db == null ) {
            return;
        }
        const player = db.verifiedPlayers[ name ] as IPlayerGridInfo;
        if ( player == null ) {
            return;
        }
        this.dialogService
            .showAutocompleteDialog( 'Select Player Class', [], CharacterClassNames, undefined, `Select the class for ${name}`, true )
            .subscribe( className => {
                if ( CharacterClassNames.includes( className ) ) {
                    player.className = className;
                    this.saveChanges( server );
                    this.refreshLists();
                }
            } );
    }










    /**
     * Opens a dialog to allow the user enter the level for the specified 
     * player.
     * 
     * @param server The name of the server.
     * @param name The name of the player to enter the level for.
     * @returns 
     */
    public enterPlayerLevel( server: string, name: string ) {
        const db = this.combatDatabases.find( f => f.server === server );
        if ( db == null ) {
            return;
        }
        const player = db.verifiedPlayers[ name ] as IPlayerGridInfo;
        if ( player == null ) {
            return;
        }
        this.dialogService
            .showInputDialog( 'Enter Player Level', [], undefined, `Enter the level for ${name}`, player.level > 0 ? player.level.toString() : '', false )
            .subscribe( level => {
                if ( +level > 0 ) {
                    player.level = +level;
                    this.saveChanges( server );
                    this.refreshLists();
                }
            } );
    }










    /**
     * Opens a dialog to allow the user to enter the name of the pet owner.
     * 
     * @param server The name of the server.
     * @param petName The name of the pet to assign an owner to.
     * @returns 
     */
    public assignPetOwner( server: string, petName: string ) {
        const db = this.combatDatabases.find( f => f.server === server );
        if ( db == null ) {
            return;
        }
        const pet = db.verifiedPets.find( f => f === petName );
        if ( pet == null ) {
            return;
        }
        
        let ownerOptions = Array.prototype.concat( [], this.playerNames[ server ] );
        ownerOptions.push( 'None' );

        this.dialogService
            .showAutocompleteDialog( 'Select Pet Owner', [], ownerOptions, undefined, `Select the owner for ${petName}` )
            .subscribe( ownerName => {
                if ( this.playerNames[ server ].includes( ownerName ) ) {
                    db.petOwners[ petName ] = ownerName;
                    this.saveChanges( server );
                    this.refreshLists();
                } else if ( ownerName === 'None' || ownerName === undefined ) {
                    delete db.petOwners[ petName ];
                    this.saveChanges( server );
                    this.refreshLists();
                }
            } );
    }










    /**
     * Removes the specified player from the players list.
     * 
     * @param server The name of the server.
     * @param name The name of the player to remove.
     */
    public removePlayer( server: string, name: string ) {
        const db = this.combatDatabases.find( f => f.server === server );
        if ( db == null ) {
            return;
        }
        const player = db.verifiedPlayers[ name ] as IPlayerGridInfo;
        if ( player == null ) {
            return;
        }
        this.dialogService
            .showConfirmationDialog(
                [ `Are you sure you want to remove ${name} from the players list?` ],
                `Click "Yes" to remove ${name} from the players list.`,
                'Click "No" to close and leave the player in the players list.'
            ).subscribe( confirmed => {
                if ( confirmed === true ) {
                    delete db.verifiedPlayers[ name ];
                    this.playerNames[ db.server ] = ( Object.keys( db.verifiedPlayers ) ?? [] ).sort();
                    this.saveChanges( server );
                    this.refreshLists();
                }
            } );
    }










    /**
     * Removes the specified pet from the pets list.
     * 
     * @param server The name of the server.
     * @param name The name of the pet to remove.
     */
    public removePet( server: string, name: string ) {
        const db = this.combatDatabases.find( f => f.server === server );
        if ( db == null ) {
            return;
        }
        const pet = db.verifiedPets.find( f => f === name );
        if ( pet == null ) {
            return;
        }
        this.dialogService
            .showConfirmationDialog(
                [ `Are you sure you want to remove ${name} from the pets list?` ],
                `Click "Yes" to remove ${name} from the pets list.`,
                'Click "No" to close and leave the pet in the pets list.'
            ).subscribe( confirmed => {
                if ( confirmed === true ) {
                    db.verifiedPets.splice( db.verifiedPets.findIndex( f => f === name ), 1 );
                    this.saveChanges( server );
                    this.refreshLists();
                }
            } );
    }










    /**
     * Removes the specified npc from the npcs list.
     * 
     * @param server The name of the server.
     * @param name The name of the npc to remove.
     */
    public removeNpc( server: string, name: string ) {
        const db = this.combatDatabases.find( f => f.server === server );
        if ( db == null ) {
            return;
        }
        const npc = db.verifiedNpcs.find( f => f === name );
        if ( npc == null ) {
            return;
        }
        this.dialogService
            .showConfirmationDialog(
                [ `Are you sure you want to remove ${name} from the npcs list?` ],
                `Click "Yes" to remove ${name} from the npcs list.`,
                'Click "No" to close and leave the npc in the npcs list.'
            ).subscribe( confirmed => {
                if ( confirmed === true ) {
                    db.verifiedNpcs.splice( db.verifiedNpcs.findIndex( f => f === name ), 1 );
                    this.saveChanges( server );
                    this.refreshLists();
                }
            } );
    }










    /**
     * Updates the database for the specified server.
     * 
     * @param server The server to update.
     */
    public saveChanges( server: string ): void {
        const db = this.combatDatabases.find( f => f.server === server );
        console.warn( 'Not Yet Implemented', 'CombatStatisticsComponent.saveChanges' );
        console.log( 'saving db', db );

        // TODO: Save the database.
        if ( db ) {
            this.ipcService.saveCombatDatabase( db );
        }
    }










    /**
     * Starts the process of adding a new pet.
     * 
     * @param server The server to add the pet to.
     */
    public addPet( server: string ): void {
        const combatDbIndex = this.combatDatabases.findIndex( f => f.server === server );
        if ( combatDbIndex < 0 || combatDbIndex >= this.combatDatabases.length ) {
            this.dialogService.showErrorDialog( 'Invalid Database', 'The specified combat database index is invalid.' );
            return;
        }

        // Start by asking the user for the name of the pet.
        this.dialogService
            .showInputDialog( 'Add New Pet', [ 'Note: Adding a pet in this manner will bypass any checks for charm pet and move the name, if found in the NPCs list, to the Pets list.' ], undefined, 'Enter the name of the pet', '', false )
            .subscribe( petName => {
                if ( petName ) {
                    // Next we need the name of the owner.
                    this.dialogService
                        .showAutocompleteDialog( 'Select Pet Owner', [], this.playerNames[ this.combatDatabases[ combatDbIndex ].server ], undefined, `Enter the owner name for ${petName}` )
                        .subscribe( ownerName => {
                            if ( ownerName && ownerName !== 'None' ) {
                                this.ipcService
                                    .addPetToCombatServer( petName, ownerName, this.combatDatabases[ combatDbIndex ].server )
                                    .subscribe( success => {
                                        if ( success ) {
                                            this.combatDatabases[ combatDbIndex ].verifiedPets.push( petName );
                                            this.combatDatabases[ combatDbIndex ].petOwners[ petName ] = ownerName;

                                            this.refreshLists();
                                        }
                                    } );
                            } else {
                                this.dialogService.showErrorDialog( 'Invalid Owner', `You must enter an owner name to continue.` );
                            }
                        } );
                }
            } );
    }

}
