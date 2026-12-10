import { HttpClient } from '@angular/common/http';
import { AfterViewInit, Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

const releaseUrl: string = 'https://api.github.com/repos/guildantix/eq-nag/releases';

interface IReleaseInfo {
    html_url: string;
    published_at: Date;
    body: string;
    name: string;
}










/**
 * Shows the release notes of a Nag version, loaded from GitHub.
 */
@Component( {
    selector: 'app-update-notes-window',
    templateUrl: 'update-notes-window.component.html',
    styleUrls: [ './update-notes-window.component.scss', '../../core.scss', '../../modal.scss' ]
} )
export class UpdateNotesWindowComponent implements OnInit, AfterViewInit, OnDestroy {

    public updateNotes: string;
    public updateLink: string;
    public updateTimestamp: Date;
    public versionNumber: string;

    @ViewChild( 'notesContainer', { static: true } ) private notesContainer: ElementRef<HTMLElement>;

    /**
     * Hides an image that failed to load, so its width and height attributes do not leave a big
     * empty box in the notes.
     *
     * @param event The error event caught on the notes container.
     */
    private hideFailedImage = ( event: Event ): void => {
        const target = event.target as HTMLElement;
        if ( target.tagName === 'IMG' ) {
            target.style.display = 'none';
        }
    };

    constructor(
        private httpClient: HttpClient,
        private readonly route: ActivatedRoute,
    ) {
    }

    ngOnInit() {
        this.route.params.subscribe( params => {
            let tag = params[ 'tag' ] ? `tags/${params[ 'tag' ]}` : 'latest';

            this.httpClient.get<IReleaseInfo>( `${releaseUrl}/${tag}` ).subscribe( data => {
                this.updateNotes = data.body;
                this.updateLink = data.html_url;
                this.updateTimestamp = data.published_at;
                this.versionNumber = data.name;
            } );
        } );
    }

    ngAfterViewInit() {
        // Image error events do not bubble, so the capture phase is the only way to see them here.
        this.notesContainer.nativeElement.addEventListener( 'error', this.hideFailedImage, true );
    }

    ngOnDestroy() {
        this.notesContainer.nativeElement.removeEventListener( 'error', this.hideFailedImage, true );
    }










    public close() {
        if ( this.versionNumber ) {
            window.api.setVersionNumberViewed( this.versionNumber );
        }
        window.api.close();
    }

}
