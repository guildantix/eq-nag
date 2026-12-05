import DOMPurify from 'dompurify';
import { sanitizeConfig, checkAttribute, dropImageWithoutSource } from '../../electron/utilities/sanitize-rules';

let hookInstalled = false;

/**
 * Removes everything but simple formatting from the given HTML.  The rules are
 * shared with src/electron/utilities/html.js.  Do not use it on the app's own
 * markup; sanitize the text that goes into it instead.
 *
 * @param html The html to sanitize.
 */
export function sanitizeHtml( html: string ): string {
    if ( html === null || html === undefined || html === '' ) {
        return '';
    }
    if ( !hookInstalled ) {
        DOMPurify.addHook( 'uponSanitizeAttribute', checkAttribute as any );
        DOMPurify.addHook( 'afterSanitizeAttributes', dropImageWithoutSource as any );
        hookInstalled = true;
    }
    return DOMPurify.sanitize( String( html ), sanitizeConfig as any ) as unknown as string;
}










/**
 * The rules for a scraped web page.  The page is only read by the scraper, never shown, so only
 * what can run code is removed; the scraper still needs the page's meta tags, ids and images.
 * FORCE_BODY keeps a leading meta tag, which the parser would otherwise move out of the body.
 * ADD_URI_SAFE_ATTR keeps values such as "og:title" and "Spell: Name", which look like a URL
 * scheme and would otherwise be dropped.
 */
const scrapeConfig = {
    FORBID_TAGS: [ 'style', 'form', 'input', 'button', 'textarea', 'select', 'option', 'dialog' ],
    ADD_TAGS: [ 'meta' ],
    ADD_ATTR: [ 'property', 'content' ],
    ADD_URI_SAFE_ATTR: [ 'property', 'content' ],
    FORCE_BODY: true,
};










/**
 * A separate DOMPurify instance, so the scrape rules are not affected by the attribute hook that
 * sanitizeHtml installs on the shared instance.
 */
let scrapePurifier: typeof DOMPurify | null = null;











/**
 * Removes anything that can run code from a scraped web page before the page is put in a
 * element.  Assigning unsanitized text to innerHTML runs handlers such as an img onerror, even
 * when the element is never attached.
 *
 * @param html The html of the scraped page.
 */
export function sanitizeScrapedHtml( html: string ): string {
    if ( html === null || html === undefined || html === '' ) {
        return '';
    }
    scrapePurifier = scrapePurifier ?? DOMPurify( window );
    return scrapePurifier.sanitize( String( html ), scrapeConfig as any ) as unknown as string;
}










/**
 * Escapes the given text so it is shown as-is when inserted as HTML.
 * 
 * @param text The text to escape.
 */
export function escapeHtml( text: string ): string {
    return String( text ?? '' ).replace( /&/g, '&amp;' ).replace( /</g, '&lt;' ).replace( />/g, '&gt;' ).replace( /"/g, '&quot;' ).replace( /'/g, '&#39;' );
}
