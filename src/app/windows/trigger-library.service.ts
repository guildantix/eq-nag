import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import * as _ from 'lodash-es';
import { environment } from 'src/environments/environment';
import { PackageFileModel, TriggerPackageListModel, TriggerPackageMetaModel, TriggerPackageModel, TriggerPackageTransferModel, TriggerPackageVersionInfoModel } from '../core.model';
import { catchError, map, tap } from 'rxjs/operators';
import { DialogService } from '../dialogs/dialog.service';
import { IpcService } from '../ipc.service';

/**
 * The install or removal in progress, and the step it is on. The user can cancel it, and leave the
 * package view, only while isCancellable is true.
 */
export interface PackageBusyState {
    operation: 'install' | 'remove';
    stepText: string;
    isCancellable: boolean;
}

@Injectable()
export class TriggerLibraryService {

    private readonly packageDetailsCache: Record<string, TriggerPackageMetaModel> = {};
    private busyState: PackageBusyState | undefined;

    constructor( private httpClient: HttpClient, private dialogService: DialogService, private ipcService: IpcService ) { }
    









    /**
     * Marks an install or a removal as in progress. The state is here because the overlay choice
     * dialog of the library window also changes the step text. An install starts as cancellable.
     * A removal is one step in the main process, so the user can not cancel it.
     *
     * @param operation The operation that starts.
     */
    public startBusy( operation: 'install' | 'remove' ): void {
        const isInstall = operation === 'install';
        this.busyState = { operation, stepText: isInstall ? 'Installing…' : 'Removing…', isCancellable: isInstall };
    }










    /**
     * Changes the step text of the operation in progress.
     *
     * @param stepText The text of the new step.
     */
    public setBusyStep( stepText: string ): void {
        if ( this.busyState !== undefined ) {
            this.busyState.stepText = stepText;
        }
    }










    /**
     * Starts the step that saves the triggers. The main process can not stop this step, so the
     * user can not cancel the install from here on.
     */
    public startSavingTriggers(): void {
        if ( this.busyState !== undefined ) {
            this.busyState.isCancellable = false;
            this.busyState.stepText = 'Saving triggers…';
        }
    }










    /**
     * Clears the busy state. Every end of an operation must call this, or the buttons stay
     * disabled.
     */
    public endBusy(): void {
        this.busyState = undefined;
    }










    /**
     * Returns the operation in progress, or undefined when there is none.
     */
    public getBusyState(): PackageBusyState | undefined {
        return this.busyState;
    }










    /**
     * Returns true when the user must stay on the package view, because the operation in progress
     * can not be cancelled.
     */
    public isLeaveLocked(): boolean {
        return this.busyState !== undefined && !this.busyState.isCancellable;
    }










    /**
     * Returns all trigger packages.
     */
    getPackagesList( authorId: string, installedPackageIds: string[] ): Observable<TriggerPackageListModel[]> {
        return this.httpClient.post<TriggerPackageListModel[]>( `${environment.shareServiceUrl}/triggers/library/list`, { authorId, installedPackageIds } )
            .pipe( catchError( error => this.handleError( error ) ) );
    }









    
    /**
     * Returns the latest version information for the given package(s).
     * 
     * @param packageIds The id of the desired package(s).
     * @returns 
     */
    getLatestVersionInfo(packageIds: string[]): Observable<TriggerPackageVersionInfoModel[]> {
        return this.httpClient.post<TriggerPackageVersionInfoModel[]>( `${environment.shareServiceUrl}/triggers/version-info`, packageIds )
            .pipe( catchError( error => this.handleError( error ) ) );
    }









    
    /**
     * Returns true if the specified author is the author of the specified 
     * package.
     * 
     * @param packageId The id of the package.
     * @param authorId The id of the author.
     */
    isAuthor( packageId: string, authorId: string ): Observable<boolean> {
        return this.httpClient.get<boolean>( `${environment.shareServiceUrl}/triggers/${packageId}/is-author/${authorId}` )
            .pipe( catchError( error => this.handleError( error ) ) );
    }









    
    /**
     * Creates a new trigger package on the server.
     * 
     * @param authorId The id of the author.
     * @param meta The package meta data.
     * @param notes The update notes.
     */
    createPackage( authorId: string, meta: TriggerPackageMetaModel, notes: string ): Observable<TriggerPackageMetaModel> {
        let data = new TriggerPackageTransferModel();

        data.model = meta.model;
        data.files = meta.files;
        data.name = meta.name;
        data.notes = notes;
        data.description = meta.description;
        data.category = meta.category;
        data.tags = meta.tags;
        data.privatePackage = meta.privatePackage === true;

        return this.httpClient.post<TriggerPackageMetaModel>( `${environment.shareServiceUrl}/triggers/${authorId}`, data )
            .pipe(
                catchError( error => this.handleError( error ) )
            );
    }









    
    /**
     * Updates the trigger package.
     * 
     * @param authorId The id of the author.
     * @param meta The updated package meta data.
     * @param notes The update notes describing this update.
     */
    updatePackage( authorId: string, meta: TriggerPackageMetaModel, notes: string ): Observable<TriggerPackageMetaModel> {
        let data = new TriggerPackageTransferModel();

        data.model = meta.model;
        data.files = meta.files;
        data.name = meta.name;
        data.notes = notes;
        data.description = meta.description;
        data.category = meta.category;
        data.tags = meta.tags;

        return this.httpClient.put<TriggerPackageMetaModel>( `${environment.shareServiceUrl}/triggers/${authorId}/update/${meta.triggerPackageId}`, data )
            .pipe(
                tap( () => delete this.packageDetailsCache[ meta.triggerPackageId ] ),
                catchError( error => this.handleError( error ) )
            );
    }









    
    /**
     * Returns the details of the specified package(s).
     * 
     * @param packageId The id of the desired package(s).
     */
    getPackage( packageId: string | string[] ): Observable<TriggerPackageMetaModel[]> {
        
        packageId = Array.isArray( packageId ) ? packageId : [ packageId ];
        
        return this.httpClient.get<TriggerPackageMetaModel[]>( `${environment.shareServiceUrl}/triggers?packageIds=${packageId.join( ',' )}` )
            .pipe( catchError( error => this.handleError( error ) ) );
    }









    
    /**
     * Returns the details of one package, reusing the copy fetched earlier in this
     * window when it is still the same version, because the server needs several
     * seconds to build the details.
     * Callers get a deep clone so they cannot change the cached copy.
     * The cache holds one full package per package viewed, for the lifetime of the library
     * window, which is short-lived.
     *
     * @param packageId The id of the desired package.
     * @param versionId The version the caller expects (from the package list).
     * When missing, the package is always fetched.
     */
    getPackageDetails( packageId: string, versionId: string ): Observable<TriggerPackageMetaModel> {

        const cached = this.packageDetailsCache[ packageId ];
        if ( versionId !== null && versionId !== undefined && cached?.versionId === versionId ) {
            return of( _.cloneDeep( cached ) );
        }

        return this.getPackage( packageId ).pipe(
            map( packages => {
                const details = packages?.length > 0 ? packages[ 0 ] : null;
                if ( details !== null ) {
                    this.packageDetailsCache[ packageId ] = _.cloneDeep( details );
                }
                return details;
            } ) );
    }










    /**
     * Returns the files to install with the specified package.
     * 
     * @param packageId The id of the desired package.
     */
    getPackageFiles( packageId: string ): Observable<PackageFileModel[]> {
        
        return this.httpClient.get<PackageFileModel[]>( `${environment.shareServiceUrl}/triggers/${packageId}/files` )
            .pipe( catchError( error => this.handleError( error ) ) );
    }










    /**
     * Deletes the specified package.
     * 
     * @returns Returns true if the package was successfully deleted.
     * 
     * @param packageId The id of the desired package.
     * @param authorId The id of the author.
     */
    deleteTriggerPackage( packageId: string, authorId: string ): Observable<boolean> {
        return this.httpClient.delete( `${environment.shareServiceUrl}/triggers/${authorId}/${packageId}`, { observe: 'response' } )
            .pipe(
                map( response => {
                    if ( response.status === 204 ) {
                        return true;
                    } else {
                        return false;
                    }
                } ),
                tap( deleted => {
                    if ( deleted ) {
                        delete this.packageDetailsCache[ packageId ];
                    }
                } ),
                catchError( error => this.handleError( error ) ) );
    }










    /**
     * Logs the error to the console and the log file, displays the error to the user, then throws an observable error.
     * 
     * @param error The captured error.
     */
    private handleError( error: HttpErrorResponse ) {

        // Log the error to the user log file.
        this.ipcService.logException( error.error );

        if ( error.status === 0 ) {
            // A client-side or network error occurred. Handle it accordingly.
            console.error( 'An error occurred:', error.error );
            
            this.dialogService.showErrorDialog( 'Unknown Error', [ 'An error occurred:', error.error.Message ] );

        } else {
            // The backend returned an unsuccessful response code.
            // The response body may contain clues as to what went wrong.
            console.error(
                `Backend returned code ${error.status}, ` +
                `body was:`, error.error );
            
            this.dialogService.showErrorDialog( `[${error.status}] Error`, [ 'An error was thrown while attempting the request.', error.error.Message ] );
        }

        // Return an observable with a user-facing error message.
        return throwError(
            'Something bad happened; please try again later.' );
    }
    
}
