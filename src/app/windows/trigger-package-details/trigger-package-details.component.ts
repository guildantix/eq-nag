import { Component, EventEmitter, Input, OnChanges, OnDestroy, OnInit, Output, ViewChild } from '@angular/core';
import { MatTable } from '@angular/material/table';
import { PackageFileModel, PackageFolder, PackageTrigger, TriggerPackageMetaModel, ShareInstallResult } from 'src/app/core.model';
import { DialogService } from 'src/app/dialogs/dialog.service';
import { IpcService } from 'src/app/ipc.service';
import * as _ from 'lodash-es';
import { PackageBusyState, TriggerLibraryService } from '../trigger-library.service';
import { SettingsService } from 'src/app/settings/settings-http.service';
import { concat, Observable, of, Subscription, timer } from 'rxjs';
import { catchError, finalize, switchMap, tap, toArray } from 'rxjs/operators';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ColoredString } from 'src/app/dialogs/dialog.model';
import { buildFileIdMap, buildSkippedSoundItems, findSoundTotalProblem, getSkippedSounds, remapAudioFileIds, toSkippedSound } from 'src/app/utilities/package-file-ids';
import { ShareInstallReportService } from 'src/app/dialogs/share-install-report-dialog/share-install-report.service';
import { formatLibraryTimestamp, sortHistoryNewestFirst } from 'src/app/utilities/package-history';

/**
 * One line of a package's edit history, ready to show.
 */
interface HistoryLine {
    timestampText: string;
    notes: string;
}










/**
 * Shows one library package with its triggers and lets the user install or uninstall it.
 */
@Component( {
    selector: 'app-trigger-package-details',
    templateUrl: 'trigger-package-details.component.html',
    styleUrls: [ 'trigger-package-details.component.scss', '../../core.scss', '../../modal.scss' ]
} )
export class TriggerPackageDetailsComponent implements OnInit, OnChanges, OnDestroy {
    
    public package: TriggerPackageMetaModel = null;
    public triggerFamilies: Record<string, string> = {};
    @Input() public packageId: string;
    @Input() public versionId: string;
    public notes: string;
    public historyLines: HistoryLine[] = [];
    public titleDetails: string = '';
    public isAuthor: boolean = false;
    public isInstalled: boolean = false;
    public get showHistory(): boolean {
        return _.some( this.package.versionHistory, f => f.notes != null ) || this.isAuthor;
    }










    /** The install or removal in progress, or undefined. */
    public get busyState(): PackageBusyState | undefined {
        return this.libraryService.getBusyState();
    }










    /** True while a package installs or uninstalls. */
    public get isBusy(): boolean {
        return this.busyState !== undefined;
    }










    /** True while the user can not go back, because the operation can not be cancelled. */
    public get isLeaveLocked(): boolean {
        return this.libraryService.isLeaveLocked();
    }










    public authorId: string;
    public trustedAuthor: boolean = false;
    @Output() public editPackageId: EventEmitter<string> = new EventEmitter<string>();
    @Output() public backRequested: EventEmitter<void> = new EventEmitter<void>();
    @Output() public onPackageDeleted: EventEmitter<void> = new EventEmitter<void>();
    @ViewChild( 'newTriggersTable', { static: true } ) newTriggersTable: MatTable<PackageTrigger>;
    private installSubscription: Subscription;

    constructor(
        private ipcService: IpcService,
        private dialogService: DialogService,
        private libraryService: TriggerLibraryService,
        private settingsService: SettingsService,
        private snackBar: MatSnackBar,
        private shareInstallReportService: ShareInstallReportService,
    ) { }

    ngOnInit() {
        this.ipcService.getAuthor().subscribe( author => {
            if ( author ) {
                this.authorId = author.authorId;
                this.settingsService.isTrusted( author.authorId ).subscribe( trusted => {
                    this.trustedAuthor = trusted;
                    if ( this.package ) {
                        this.libraryService.isAuthor( this.package.triggerPackageId, this.authorId )
                            .subscribe( isAuth => this.isAuthor = isAuth && this.trustedAuthor );
                    }
                } );
            }
        } );
    }

    ngOnChanges() {
        this.loadPackage( this.packageId, this.versionId );
    }

    ngOnDestroy() {
        // The user left the view, with Back or a category.
        this.cancelInstall();
    }









    
    /**
     * Cancels an install that did not yet start to save the triggers. It aborts the download and
     * stops the sound imports that did not start. Sounds that are saved stay.
     */
    private cancelInstall(): void {
        if ( this.busyState?.isCancellable !== true ) {
            return;
        }
        this.installSubscription.unsubscribe();
        this.libraryService.endBusy();
        this.snackBar.open( 'Install cancelled.', 'dismiss', { duration: 5000 } );
    }










    /**
     * Reads the installed state again after a failure, because the main process may have changed
     * some data before it failed.
     *
     * @param packageId The id of the package.
     */
    private readInstalledState( packageId: string ): void {
        this.ipcService.isPackageInstalled( packageId ).subscribe( installed => this.isInstalled = installed );
    }










    /**
     * Fetches the package (from the window's cache when the version matches)
     * and fills in the view state. It is called from ngOnChanges instead of an input setter
     * because both inputs must be set first, or the version could be missing.
     *
     * @param packageId The id of the package to show.
     * @param versionId The version listed for the package, used to validate the cached copy.
     */
    private loadPackage( packageId: string, versionId: string ): void {
        this.package = null;

        this.libraryService.getPackageDetails( packageId, versionId ).subscribe( loadedPackage => {
            if ( loadedPackage !== null && loadedPackage !== undefined ) {
                this.package = loadedPackage;
                this.triggerFamilies = this.buildTriggerFamilies( loadedPackage );
                this.historyLines = this.buildHistoryLines( loadedPackage );
                this.titleDetails = this.buildTitleDetails( loadedPackage );

                // A cached package can load before the author is known; ngOnInit checks later.
                if ( this.authorId ) {
                    this.libraryService.isAuthor( this.package.triggerPackageId, this.authorId )
                        .subscribe( isAuth => this.isAuthor = isAuth && this.trustedAuthor );
                }
                this.ipcService.isPackageInstalled( this.package.triggerPackageId ).subscribe( installed => {
                    this.isInstalled = installed;
                } );

                const version = this.package.versionHistory?.find( f => f.versionId === this.package.versionId );
                this.notes = version.notes;
            }
        } );
    }










    /**
     * Lists the edit notes of a package, newest first, with their dates. Each line break in a note
     * becomes a Markdown line break, so notes written as plain lines keep their lines as before.
     *
     * @param loadedPackage The package whose history is listed.
     */
    private buildHistoryLines( loadedPackage: TriggerPackageMetaModel ): HistoryLine[] {
        return sortHistoryNewestFirst( loadedPackage.versionHistory )
            .filter( version => version.notes !== null && version.notes !== undefined )
            .map( version => ( {
                timestampText: formatLibraryTimestamp( version.timestamp ),
                notes: version.notes.replace( /\r?\n/g, '  \n' ),
            } ) );
    }










    /**
     * Builds the line under the package name, for example "Updated 2026-12-04 18:30 · 64 triggers".
     *
     * @param loadedPackage The package to describe.
     */
    private buildTitleDetails( loadedPackage: TriggerPackageMetaModel ): string {
        const parts: string[] = [];
        const updatedText = formatLibraryTimestamp( loadedPackage.timestamp );
        if ( updatedText !== '' ) {
            parts.push( `Updated ${updatedText}` );
        }
        const triggerCount = loadedPackage.model?.triggers?.length ?? 0;
        parts.push( `${triggerCount} ${triggerCount === 1 ? 'trigger' : 'triggers'}` );
        return parts.join( ' \u00b7 ' );
    }










    /**
     * Computes the folder breadcrumb of every trigger once, so the table does not
     * search the folder tree on each change detection pass.
     *
     * @param loadedPackage The package whose triggers are listed.
     */
    private buildTriggerFamilies( loadedPackage: TriggerPackageMetaModel ): Record<string, string> {
        const families: Record<string, string> = {};
        loadedPackage.model?.triggers?.forEach( trigger => {
            families[ trigger.triggerId ] = this.getTriggerFamily( trigger );
        } );
        return families;
    }










    /**
     * Returns the list of folder parents, including, the specified folder id.
     * 
     * @param folderId The id of the end folder.
     * @param folders The list of folders to search.
     * @param names The current list of folder names found in the hierarchy.
     * @returns 
     */
    private getFolderFamilyNames( folderId: string, folders: PackageFolder[], names: string[] ): string[] {
        
        for ( let i = 0; i < folders?.length; i++ ) {

            if ( folders[ i ].folderId === folderId ) {
                return names.concat( [ folders[ i ].name ] );

            } else if ( folders[ i ]?.children?.length > 0 ) {
                
                let d = this.getFolderFamilyNames( folderId, folders[ i ].children, names.concat( [ folders[ i ].name ] ) );

                if ( d?.length > 0 ) {
                    return d;
                }

            }

        }
    }









    
    /**
     * Returns breadcrumbs for the given trigger's folder/name structure.
     * 
     * @param trigger The desired trigger.
     */
    getTriggerFamily( trigger: PackageTrigger ): string {

        let folderFamilyNames = this.getFolderFamilyNames( trigger.folderId, this.package.model.folders, [] );
        if ( folderFamilyNames?.length > 0 ) {
            let name = `\\${folderFamilyNames[ 0 ]}`;
            for ( let i = 1; i < folderFamilyNames.length; i++ ) {
                name += `\\${folderFamilyNames[ i ]}`;
            }
            return name;
        } else {
            return null;
        }

    }









    
    /**
     * Updates the list of triggers in this package.
     */
    updateList(): void {
        this.package.model.triggers = _.orderBy( this.package.model.triggers, f => this.getTriggerFamily( f ) );
    }









    
    /**
     * Saves changes to the package.
     */
    onUpdatePackageClick() {
        this.editPackageId.emit( this.package.triggerPackageId );
    }









    
    /**
     * Uninstalls the selected package, after confirmation.
     */
    uninstallPackage() {
        this.dialogService.showConfirmDialog(
            'Are you sure you want to uninstall this package?', 'Click "Yes" to uninstall this package', 'Click "No" to close this modal without uninstalling the trigger package.',
            confirmed => {
                if ( confirmed ) {
                    const removedPackageId = this.package.triggerPackageId;
                    this.libraryService.startBusy( 'remove' );
                    this.ipcService
                        .uninstallTriggerPackage( removedPackageId )
                        .pipe( finalize( () => this.libraryService.endBusy() ) )
                        .subscribe( completed => {
                            if ( completed === false ) {
                                this.readInstalledState( removedPackageId );
                                this.snackBar.open( 'Remove failed. Try again.', 'dismiss', { duration: 5000 } );
                                return;
                            }
                            this.snackBar.open( 'Package uninstalled!', 'dismiss', { duration: 2500 } );
                            this.ipcService.requestTick();
                            this.isInstalled = false;
                        }, error => {
                            console.error( 'Could not remove a package.', error );
                            this.readInstalledState( removedPackageId );
                            this.snackBar.open( 'Remove failed. Try again.', 'dismiss', { duration: 5000 } );
                        } );
                }
            } );

    }









    
    /**
     * Installs the selected package.
     */
    installPackage() {
        // Cloned because the install remaps audio file ids in place,
        // and a reinstall must start from the server copy.
        const triggerPackage = _.cloneDeep( this.package );
        this.libraryService.startBusy( 'install' );
        this.installSubscription = this.libraryService
            .getPackageFiles( triggerPackage.triggerPackageId )
            .subscribe( packageFiles => {
                this.installTriggerPackage( triggerPackage, packageFiles );
            }, error => {
                // The files are fetched before anything is saved, so no change was made.
                console.error( 'Could not get the files of a package.', error );
                this.libraryService.endBusy();
                this.snackBar.open( 'Install failed. Nothing was changed. Try again.', 'dismiss', { duration: 5000 } );
            } );
        
    }









    
    /**
     * Installs the given trigger package.
     * 
     * @param triggerPackage The trigger package to install.
     * @param packageFiles The files attached to this package.
     */
    installTriggerPackage( triggerPackage: TriggerPackageMetaModel, packageFiles: PackageFileModel[] ): void {
        const packageId = triggerPackage.triggerPackageId;
        const sizeProblem = findSoundTotalProblem( packageFiles );
        if ( sizeProblem ) {
            this.libraryService.endBusy();
            this.snackBar.open( `${sizeProblem} The package was not installed.`, 'dismiss', { duration: 8000 } );
            return;
        }

        // Adding a timer makes the following easier and I'm being lazy today.
        let importTasks: Observable<any>[] = [ timer( 1 ) ];

        // The sounds are saved one by one, so a cancel stops the imports that did not start.
        const soundCount = packageFiles?.length ?? 0;
        let savedSoundCount = 0;
        if ( soundCount > 0 ) {
            this.libraryService.setBusyStep( `Saving sounds 0 of ${soundCount}` );
        }

        packageFiles?.forEach( file => {
            const skipOnError = catchError( error => of( toSkippedSound( file, error ) ) );
            const countSavedSound = tap( () => {
                savedSoundCount++;
                this.libraryService.setBusyStep( `Saving sounds ${savedSoundCount} of ${soundCount}` );
            } );
            importTasks.push( this.ipcService.importPackageFile( file ).pipe( skipOnError, countSavedSound ) );
        } );
        
        // The two failures need different messages: a sound failure happens before the install
        // starts, and an install failure can happen after the main process changed some data.
        let isSavingSounds = true;

        this.installSubscription = concat( ...importTasks ).pipe(
            toArray(),
            switchMap( results => {
                isSavingSounds = false;
                this.libraryService.startSavingTriggers();

                // The users of a skipped sound are found before the remap clears its id from them.
                const soundItems = buildSkippedSoundItems( getSkippedSounds( results.slice( 1 ) ), triggerPackage.model?.triggers );

                // Files that collided with a different local file were stored under new ids.
                // Skipped files are removed from the actions that use them.
                remapAudioFileIds( triggerPackage.model?.triggers, buildFileIdMap( packageFiles, results.slice( 1 ) ) );

                // Missing package overlays are asked for in the library window, which also
                // reports a cancelled choice.
                return this.ipcService.installTriggerPackage( triggerPackage ).pipe(
                    tap( installResult => {
                        ShareInstallResult.addSoundItems( installResult, soundItems );
                        this.shareInstallReportService.showOutcome( triggerPackage.name, installResult, 'Package install complete!' );
                        this.ipcService.requestTick();
                        this.isInstalled = installResult.installComplete;
                    } ) );
            } ),
            finalize( () => this.libraryService.endBusy() )
        ).subscribe( {
            error: error => {
                if ( isSavingSounds ) {
                    console.error( 'Could not save a sound from a package.', error );
                    this.snackBar.open( 'A sound from this package could not be saved, so it was not installed.', 'dismiss', { duration: 5000 } );
                    return;
                }
                // Data may have changed before the failure, so the message does not say otherwise.
                console.error( 'Could not install a package.', error );
                this.readInstalledState( packageId );
                this.snackBar.open( 'Install failed. Try again.', 'dismiss', { duration: 5000 } );
            }
        } );
    }










    /**
     * Creates and copies the quick share code for the current package.
     */
    copyQuickSharePackage() {
        const fn = () => {
            let code = `{NAG:package/${this.package.triggerPackageId}}`;
            this.ipcService.sendTextToClipboard( code );
            this.snackBar.open( 'Package quick share code copied to clipboard', 'Dismiss', { duration: 5000 } );
        };

        if ( this.package?.privatePackage === true ) {
            this.dialogService.showConfirmationDialog( [
                    new ColoredString( 'This package is marked as private.', '#f06969', true ),
                    'Are you sure you want to share this package?' ], 
                'Click "Yes" to share this package.', 
                'Click "No" to cancel.', 
            ).subscribe( confirmed => {
                if ( confirmed ) {
                    fn();
                }
            } );

        } else {
            fn();
        }
        
    }










    /**
     * Deletes the specified trigger package.
     * 
     * @param package The package to delete.
     */
    deletePackage() {
        if ( this.isAuthor && this.trustedAuthor && this.package != null && this.package.triggerPackageId != null ) {
            this.dialogService.showConfirmationDialog( `Are you sure you want to delete the ${this.package.name} package?`, 'Click "Yes" to delete this package', 'Click "No" to close this dialog without deleting this package.' ).subscribe( result => {
                if ( result === true ) {
                    this.libraryService.deleteTriggerPackage( this.package.triggerPackageId, this.authorId ).subscribe( () => {
                        this.snackBar.open( 'Package deleted.', 'OK', { duration: 3000 } );
                        this.onPackageDeleted.emit();
                    } );
                }
            } );
        }
    }










    // TODO: Overlay selection/new overlays when installing new trigger packages.
    // TODO: Fix the auto updater.

    // Things the installer must do.
    // ~Pull down the latest version.~
    // Configure auto-updates.
    // ~Setup missing overlays.
    // ~Pull down sound files.~
    // ~Pull down custom icons.~ -- These are base64 encoded into the trigger meta.
    // ~Pull down eq icons, pulling from the eq directory as normal. ~ The images are stored as data URLs, not file references.  This is done automatically with the import.

    // Things we need to get this done:
    //      ~Wizard-style overlay builder.
    //      Auto-updater system.

}
