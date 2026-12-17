import { VersionHistory } from '../core.model';

/**
 * Turns a package timestamp into a date, or null when it is missing or not a real date.
 * The server sends the timestamps as text, so they are not always Date objects.
 *
 * @param value The timestamp to read.
 */
function readTimestamp( value: Date | string | number | null | undefined ): Date | null {
    if ( value === null || value === undefined || value === '' ) {
        return null;
    }
    const date = value instanceof Date ? value : new Date( value );
    return isNaN( date.getTime() ) ? null : date;
}










/**
 * Formats a package timestamp as YYYY-MM-DD HH:mm in the local time zone. This format is only for
 * the Trigger Library; the rest of Nag keeps its own date formats.
 *
 * @param value The timestamp to format.
 * @returns The formatted text, or an empty string when the timestamp is missing or invalid.
 */
export function formatLibraryTimestamp( value: Date | string | number | null | undefined ): string {
    const date = readTimestamp( value );
    if ( date === null ) {
        return '';
    }
    const pad = ( part: number ): string => String( part ).padStart( 2, '0' );
    return `${date.getFullYear()}-${pad( date.getMonth() + 1 )}-${pad( date.getDate() )} ${pad( date.getHours() )}:${pad( date.getMinutes() )}`;
}










/**
 * Sorts the edit history of a package, newest first. Entries without a valid date go last and
 * keep their original order, as do entries with the same date. The given list is not changed.
 *
 * @param history The edit history of the package.
 */
export function sortHistoryNewestFirst( history: VersionHistory[] | null | undefined ): VersionHistory[] {
    if ( history === null || history === undefined ) {
        return [];
    }
    const decorated = history.map( ( entry, position ) => {
        const date = readTimestamp( entry?.timestamp );
        return { entry, position, time: date === null ? null : date.getTime() };
    } );
    decorated.sort( ( first, second ) => {
        if ( first.time === null && second.time === null ) {
            return first.position - second.position;
        }
        if ( first.time === null ) {
            return 1;
        }
        if ( second.time === null ) {
            return -1;
        }
        if ( first.time !== second.time ) {
            return second.time - first.time;
        }
        return first.position - second.position;
    } );
    return decorated.map( item => item.entry );
}
