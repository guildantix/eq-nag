import { animate, state, style, transition, trigger } from '@angular/animations';
import { FlatTreeControl } from '@angular/cdk/tree';
import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { MatTreeFlatDataSource, MatTreeFlattener } from '@angular/material/tree';
import { customAlphabet } from 'nanoid';
const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const nanoid = customAlphabet( alphabet, 16 );
import { MatSnackBar } from '@angular/material/snack-bar';
import { IpcService } from 'src/app/ipc.service';
import { DialogService } from 'src/app/dialogs/dialog.service';
import { TriggerLibraryService } from '../trigger-library.service';
import { AuthorModel, PackageTrigger, TriggerFolder, TriggerModel, TriggerPackageCategories, TriggerPackageListModel, TriggerPackageMetaModel, TriggerPackageModel, TriggerPackageVersion } from 'src/app/core.model';
import { SettingsService } from 'src/app/settings/settings-http.service';
import * as _ from 'lodash-es';
import { MatTable } from '@angular/material/table';
import { ArrayUtility } from 'src/app/utilities';
import { formatLibraryTimestamp } from 'src/app/utilities/package-history';

enum LibraryPanels {
    browse = 0,
    newTrigger = 1,
    editTrigger = 2,
    viewTrigger = 3,
}

@Component( {
    selector: 'app-trigger-library-window',
    templateUrl: 'trigger-library-window.component.html',
    styleUrls: [ 'trigger-library-window.component.scss', '../../core.scss', '../../modal.scss' ],
    animations: [
        trigger( 'detailExpand', [
            state( 'collapsed', style( { height: '0px', minHeight: '0' } ) ),
            state( 'expanded', style( { height: '*' } ) ),
            transition( 'expanded <=> collapsed', animate( '225ms cubic-bezier(0.4, 0.0, 0.2, 1)' ) ),
        ] ),
    ],
} )
export class TriggerLibraryWindowComponent implements OnInit {

    public loadingLibrary: boolean = true;
    public packages: TriggerPackageListModel[] = [];
    public currentPackage: TriggerPackageMetaModel;
    public author: AuthorModel;
    public trustedAuthor: boolean = false;
    public notes: string;
    public editPackageId: string = null;
    public viewPackageId: string = null;
    public viewVersionId: string = null;
    public categories: string[] = TriggerPackageCategories;
    private category: string = null;
    public tags: string[] = [];
    public installedTriggers: Record<string, boolean> = {};
    public sortColumns: string[] = [ 'name' ];
    public sortDirection: 'asc' | 'desc' = 'asc';

    private panel: LibraryPanels = LibraryPanels.browse;

    public get showBrowse(): boolean {
        return this.panel === LibraryPanels.browse;
    }
    public get showNewTrigger(): boolean {
        return this.panel === LibraryPanels.newTrigger;
    }
    public get showEditTrigger(): boolean {
        return this.panel === LibraryPanels.editTrigger;
    }
    public get showDetailsModel(): boolean {
        return this.panel === LibraryPanels.viewTrigger;
    }
    public get showTagSelector(): boolean {
        return this.category != null;
    }
    private _tagOptions: string[] = null;
    public get tagOptions(): string[] {
        if ( this._tagOptions == null ) {
            this._tagOptions = _.uniq( [].concat.apply( [], this.packages?.filter( f => f.category === this.category || this.category === null ).map( f => f.tags ) ) );;
        }
        return this._tagOptions;
    }

    public visiblePackages: TriggerPackageListModel[] = [];

    public get selectedCategory(): string {
        return this.category === 'installed' ? null : this.category;
    }

    constructor(
        private readonly ipcService: IpcService,
        private readonly dialogService: DialogService,
        private readonly snackBar: MatSnackBar,
        private readonly libraryService: TriggerLibraryService,
        private readonly settingsService: SettingsService,
    ) { }

    ngOnInit() {

        this.loadingLibrary = true;

        this.ipcService.getAuthor().subscribe( author => {
            this.author = author;
            if ( author?.authorId ) {
                this.settingsService.isTrusted( author.authorId ).subscribe( trusted => this.trustedAuthor = trusted );
            }
            this.loadPackages();
        } );

        this.listenForMissingPackageOverlay();
    }










    /**
     * Formats a package's last update for the list, as YYYY-MM-DD HH:mm.
     *
     * @param timestamp The time the package was last updated.
     */
    public formatTimestamp( timestamp: Date | string ): string {
        return formatLibraryTimestamp( timestamp );
    }










    /**
     * Opens the overlay mapping dialog whenever an install needs an overlay the user does not have.
     * Lives in the window, so one listener serves every install, whichever package view started it.
     * The window lives as long as the subscription, so it is never unsubscribed.
     */
    private listenForMissingPackageOverlay(): void {
        this.ipcService.missingPackageOverlayFound().subscribe( packageOverlay => {
            this.libraryService.setBusyStep( 'Waiting for overlay choice…' );
            this.dialogService.showMapPackageOverlayDialog( packageOverlay ).subscribe( overlay => {
                if ( overlay ) {
                    this.libraryService.setBusyStep( 'Saving triggers…' );
                    this.ipcService.packageOverlayMapped( packageOverlay.overlayId, overlay.overlayId );
                } else {
                    // The main process answers the cancel, and the install ends without a message
                    // of its own, so the warning below is the only one.
                    this.ipcService.packageOverlayCancelled( packageOverlay.overlayId );
                    this.dialogService.showWarningDialog( 'Package Install Cancelled', [ 'No overlay selected.', 'The package has not been installed!' ] );
                }
            } );
        } );
    }

    changeSort( column: 'name' | 'author' ) {
        if ( this.sortColumns[ 0 ] === column ) {
            this.sortDirection = this.sortDirection === 'asc' ? 'desc' : 'asc';
        } else {
            this.sortDirection = 'asc';
        }

        this.sortColumns = column === 'name' ? [ column ] : [ column, 'name' ];
        this.packages = this.sortPackages( this.packages );
        this.updateVisiblePackages();
    }










    /**
     * Recomputes the stored list shown in the table. It is stored instead of computed
     * in a getter so the table gets the same array between changes and does not
     * re-diff every row on each change detection pass.
     */
    updateVisiblePackages(): void {
        const packages = this.packages?.filter( f => f.category === this.category || this.category === null || ( this.category === 'installed' && this.installedTriggers[ f.triggerPackageId ] ) );
        if ( this.tags?.length > 0 ) {
            this.visiblePackages = packages.filter( f => ArrayUtility.IsContainedIn( this.tags, f.tags ) );
        } else {
            this.visiblePackages = packages;
        }
    }










    /**
     * Identifies a table row by its package id so unchanged rows are kept
     * when the list is replaced.
     *
     * @param index The row index.
     * @param triggerPackage The package in the row.
     */
    trackByPackageId( index: number, triggerPackage: TriggerPackageListModel ): string {
        return triggerPackage.triggerPackageId;
    }










    /**
     * Sorts packages by the current sort column, comparing numbers inside names
     * by value (Package 2 comes before Package 10).
     * 
     * @param packages The packages to sort.
     */
    private sortPackages( packages: TriggerPackageListModel[] ): TriggerPackageListModel[] {
        const compare = ( a: string, b: string ) => ( a ?? '' ).localeCompare( b ?? '', undefined, { numeric: true, sensitivity: 'base' } );
        const direction = this.sortDirection === 'asc' ? 1 : -1;
        const byAuthor = this.sortColumns[ 0 ] === 'author';

        return packages?.slice().sort( ( a, b ) => {
            if ( byAuthor ) {
                const result = compare( a.author, b.author );
                if ( result !== 0 ) {
                    return result * direction;
                }
                return compare( a.name, b.name );
            }
            return compare( a.name, b.name ) * direction;
        } );
    }










    /**
     * Returns true if the specified tag exists in the selection.
     * 
     * @param tag The tag to check.
     */
    isTagSelected( tag: string ): boolean {
        return this.tags?.indexOf( tag ) > -1;
    }










    /**
     * Toggles the select state on the given tag.
     * 
     * @param tag The tag to toggle.
     */
    toggleTag( tag: string ) {
        this.tags = this.tags?.length > 0 ? this.tags : [];
        let i = this.tags.indexOf( tag );
        if ( i > -1 ) {
            this.tags.splice( i, 1 );
        } else {
            this.tags.push( tag );
        }
        this.updateVisiblePackages();
    }
    









    /**
     * Applies the tags picked in the tag selector. The selector only reports the new value,
     * so the filtered list is rebuilt here after the value is stored instead of relying on
     * the order of the binding's listeners.
     *
     * @param selectedTags The tags now selected.
     */
    onTagsChanged( selectedTags: string[] ): void {
        this.tags = selectedTags;
        this.updateVisiblePackages();
    }










    /**
     * Selects the given category, allowing the fitler to remove packages not in the category.
     * A category click leaves the package view, so it does nothing while that view is locked.
     * 
     * @param category The category to select.
     */
    selectCategory( category: string ) {
        if ( this.libraryService.isLeaveLocked() ) {
            return;
        }
        this._tagOptions = null;
        this.category = this.panel === LibraryPanels.browse && this.isCategorySelected( category ) ? null : category;
        this.panel = LibraryPanels.browse;
        this.updateVisiblePackages();
    }










    /**
     * Returns true if the given category matches the selected category.
     * 
     * @param category The category to compare.
     */
    isCategorySelected( category: string ) {
        return this.category === category;
    }









    
    /**
     * Closes this modal.
     */
    public closeModal(): void {
        this.ipcService.closeThisChild();
    }









    
    /**
     * Shows the new trigger button.
     */
    createNewPackage(): void {
        if ( this.trustedAuthor ) {
            // this.showNewTrigger = true;
            this.panel = LibraryPanels.newTrigger;
        }
    }









    
    /**
     * Reloads the trigger packages when the user makes a change.
     * 
     * @param triggerPackage The new trigger package.
     */
    onNewPackage( triggerPackage: TriggerPackageMetaModel ): void {

        if ( triggerPackage != null ) {
            this.loadPackages();
        }

        this.panel = LibraryPanels.browse;

    }









    
    /**
     * Reloads the trigger packages when the user makes a change.
     * 
     * @param triggerPackage The updated trigger package.
     */
    onSavePackage( triggerPackage: TriggerPackageMetaModel ): void {
        
        if ( triggerPackage != null ) {
            this.loadPackages();
        }
        
        this.panel = LibraryPanels.browse;

    }









    
    /**
     * Shows the details panel on the given trigger package.
     * 
     * @param packageId The id of the desired trigger package.
     * @param versionId The version shown in the list, so the details can be reused from the cache.
     */
    showTriggerDetails( packageId: string, versionId: string ): void {
        this.viewPackageId = packageId;
        this.viewVersionId = versionId;
        this.panel = LibraryPanels.viewTrigger;
    }










    /**
     * Shows the edit package panel for the specified package.
     * 
     * @param packageId The id of the package.
     */
    showEditPackage( packageId: string ): void {
        this.editPackageId = packageId;
        this.panel = LibraryPanels.editTrigger;
    }









    
    /**
     * Loads the available packages from the server.
     */
    loadPackages() {
        this.loadingLibrary = true;
        this.refreshPackages( () => this.loadingLibrary = false );
    }










    /**
     * Turns the installed package list into a lookup by package id, so one call answers
     * the installed question for every package instead of one call per package.
     *
     * @param installed The installed package versions.
     */
    private buildInstalledMap( installed: TriggerPackageVersion[] ): Record<string, boolean> {
        const installedMap: Record<string, boolean> = {};
        installed?.forEach( installedPackage => installedMap[ installedPackage.packageId ] = true );
        return installedMap;
    }










    /**
     * Fetches the installed packages and the server list and shows them. Shared by the
     * loading path with a spinner and the silent refresh after Back to List.
     *
     * @param onRefreshed Called once the new list is applied.
     */
    private refreshPackages( onRefreshed?: () => void ): void {
        this.ipcService.getInstalledPackages().subscribe( installed => {
            this.libraryService.getPackagesList( this.author?.authorId, installed.map( f => f.packageId ) ).subscribe( packages => {
                this.installedTriggers = this.buildInstalledMap( installed );
                this.packages = this.sortPackages( packages.filter( f => f.name?.length > 0 ) );
                this.updateVisiblePackages();
                if ( onRefreshed !== undefined ) {
                    onRefreshed();
                }
            } );
        } );
    }
    








    
    /**
     * Shows the browse panel at once with the list already loaded, then refreshes the list
     * in the background without a spinner. The server list may have changed, and the user may
     * have installed or uninstalled the package in the details view.
     */
    showBrowsePackages() {
        this.panel = LibraryPanels.browse;
        this.refreshPackages();
    }










    /**
     * Reloads the whole list after a package was deleted, since it is gone from the server.
     */
    onPackageDeletedFromDetails(): void {
        this.panel = LibraryPanels.browse;
        this.loadPackages();
    }









}
