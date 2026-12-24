import { Component, Inject } from '@angular/core';
import { MatSnackBarRef, MAT_SNACK_BAR_DATA } from '@angular/material/snack-bar';

/**
 * The message after an install that skipped or changed something. It has two buttons, because the
 * plain snack bar has room for only one: Details opens the install report and Dismiss closes the
 * message.
 */
@Component( {
    selector: 'app-share-install-snack-bar',
    template: `
        <span class="message">{{data.message}}</span>
        <span class="buttons">
            <button mat-button (click)="showDetails()">Details</button>
            <button mat-button (click)="dismiss()">Dismiss</button>
        </span>
    `,
    styles: [ `
        :host {
            display: flex;
            align-items: center;
            gap: 8px;
        }

        .message {
            flex: 1 1 auto;
        }

        .buttons {
            flex: 0 0 auto;
            display: flex;
        }
    ` ],
} )
export class ShareInstallSnackBarComponent {

    constructor(
        @Inject( MAT_SNACK_BAR_DATA ) public data: { message: string },
        private snackBarRef: MatSnackBarRef<ShareInstallSnackBarComponent>,
    ) { }










    /**
     * Closes the message and tells the opener that Details was pressed.
     */
    public showDetails(): void {
        this.snackBarRef.dismissWithAction();
    }










    /**
     * Closes the message.
     */
    public dismiss(): void {
        this.snackBarRef.dismiss();
    }

}
