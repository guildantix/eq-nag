/**
 * Feeds the text style cleaner of the HTML allowlist a set of safe and unsafe style attributes. The
 * safe formatting has to survive and every style that loads a url, positions content, runs script
 * or is over the freeze guard has to be dropped. Runs without Electron.
 *
 * Run from the repository root: node tools/sanitize-rules-check.mjs
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire( import.meta.url );
const repositoryRoot = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const { cleanStyle, checkAttribute, sanitizeConfig, allowedTags, allowedAttributes } = require( path.join( repositoryRoot, 'src/electron/utilities/sanitize-rules.js' ) );

const problems = [];
let checkCount = 0;










/**
 * Records a problem when the condition is false.
 *
 * @param {boolean} condition Whether the check passed.
 * @param {string} description What was checked.
 */
function expectThat( condition, description ) {

    checkCount++;

    if ( !condition ) {
        problems.push( description );
    }

}










/**
 * Checks that a style comes through unchanged apart from spacing.
 *
 * @param {string} style The style attribute to clean.
 */
function expectKept( style ) {

    expectThat( cleanStyle( style ) === style, `kept: ${style} (got ${cleanStyle( style )})` );

}










/**
 * Checks that a style is removed completely.
 *
 * @param {string} style The style attribute to clean.
 */
function expectDropped( style ) {

    expectThat( cleanStyle( style ) === null, `dropped: ${style} (got ${cleanStyle( style )})` );

}

expectKept( 'color: #ff0000' );
expectKept( 'background-color: rgba(0, 0, 0, 0.5)' );
expectKept( 'background: red' );
expectKept( 'background: transparent' );
expectKept( 'border: 1px solid white' );
expectKept( 'border-top: 2px dashed #ccc' );
expectKept( 'border-left-color: red' );
expectKept( 'border-bottom-width: 3px' );
expectKept( 'border-radius: 4px' );
expectKept( 'border-top-left-radius: 50%' );
expectKept( 'display: inline-block' );
expectKept( 'display: block' );
expectKept( 'width: 120px' );
expectKept( 'height: 50%' );
expectKept( 'min-width: 10px' );
expectKept( 'max-height: 300px' );
expectKept( 'padding: 2px 6px' );
expectKept( 'margin: 0 auto' );
expectKept( 'text-align: center' );
expectKept( 'text-transform: uppercase' );
expectKept( 'line-height: 1.5' );
expectKept( 'opacity: 0.9' );
expectKept( 'font-weight: bold' );

expectThat( cleanStyle( 'color: red; background: red; border: 1px solid white' ) === 'color: red; background: red; border: 1px solid white', 'several declarations survive together' );
expectThat( cleanStyle( 'color: red; position: fixed' ) === 'color: red', 'only the unsafe declaration is dropped' );
expectThat( cleanStyle( 'color: red !important' ) === 'color: red', 'important flag is removed' );

expectDropped( 'background: url(https://example.invalid/a.png)' );
expectDropped( 'background: red url(https://example.invalid/a.png)' );
expectDropped( 'background-image: url(https://example.invalid/a.png)' );
expectDropped( 'background: url(data:image/png;base64,AAAA)' );
expectDropped( 'border-image: url(https://example.invalid/a.png) 1' );
expectDropped( 'list-style-image: url(x)' );
expectDropped( 'background: URL (x)' );
expectDropped( 'background: u\\72l(x)' );
expectDropped( 'background: image-set(x 1x)' );
expectDropped( 'background: var(--x)' );
expectDropped( 'width: calc(100% + 5000px)' );
expectDropped( 'width: expression(window.name)' );
expectDropped( 'background: javascript:alert(1)' );
expectDropped( 'behavior: url(x.htc)' );
expectDropped( 'position: fixed' );
expectDropped( 'position: absolute' );
expectDropped( 'top: 0' );
expectDropped( 'z-index: 99999' );
expectDropped( 'float: left' );
expectDropped( 'display: grid' );
expectDropped( 'display: table' );
expectDropped( 'content: "x"' );
expectDropped( 'width: 100000px' );
expectDropped( 'height: 8001px' );
expectDropped( 'border: 8001px solid red' );
expectDropped( 'padding: 8001px' );
expectDropped( 'margin: -8001px' );
expectDropped( "font-family: 'a; background: url(x)" );
expectDropped( 'color: red } body { background: red' );

// The one freeze guard: values at the cap pass, values just over it fail.
expectKept( 'width: 8000px' );
expectKept( 'height: 5000px' );
expectKept( 'border: 500px solid red' );
expectKept( 'padding: 400px' );
expectKept( 'margin: -5000px' );
expectKept( 'text-shadow: 0 0 8000px red' );
expectDropped( 'text-shadow: 0 0 8001px red' );
expectKept( 'font-size: 500em' );
expectDropped( 'font-size: 501em' );
expectKept( 'font-size: 500rem' );
expectDropped( 'font-size: 501rem' );
expectKept( 'width: 1000%' );
expectDropped( 'width: 1001%' );
expectKept( 'line-height: 500' );
expectDropped( 'line-height: 501' );
expectKept( 'font-size: 8000pt' );
expectDropped( 'font-size: 8001pt' );
const tenShadows = Array( 10 ).fill( '1px 1px 2px red' ).join( ', ' );
expectKept( `text-shadow: ${tenShadows}` );
expectDropped( `text-shadow: ${tenShadows}, 1px 1px 2px red` );

/**
 * Runs the attribute hook on one attribute and returns whether the attribute is kept.
 *
 * @param {string} attrName The attribute name.
 * @param {string} attrValue The attribute value.
 * @returns {boolean} True if the attribute is kept.
 */
function isAttributeKept( attrName, attrValue ) {
    const data = { attrName, attrValue, keepAttr: true };
    checkAttribute( {}, data );
    return data.keepAttr;
}

for ( const tag of [ 'bdi', 'bdo', 'caption', 'col', 'colgroup', 'kbd', 'marquee', 'nobr', 'q', 'rb', 'rp', 'rt', 'rtc', 'ruby', 'samp', 'tfoot', 'tt', 'var', 'wbr' ] ) {
    expectThat( allowedTags.includes( tag ), `tag allowed: ${tag}` );
}
expectThat( !allowedTags.includes( 'script' ) && !allowedTags.includes( 'a' ) && !allowedTags.includes( 'svg' ), 'script, a and svg stay blocked' );
expectThat( !allowedAttributes.includes( 'class' ) && !allowedAttributes.includes( 'href' ) && !allowedAttributes.includes( 'cite' ), 'class, href and cite stay blocked' );
expectThat( !allowedAttributes.some( name => name.startsWith( 'on' ) ), 'no event handler attribute is allowed' );
for ( const name of [ 'dir', 'span', 'colspan', 'rowspan', 'behavior', 'direction', 'loop', 'scrollamount', 'scrolldelay', 'truespeed', 'bgcolor', 'hspace', 'vspace' ] ) {
    expectThat( allowedAttributes.includes( name ) && sanitizeConfig.ADD_URI_SAFE_ATTR.includes( name ), `attribute allowed and URI safe: ${name}` );
}

for ( const [ name, value ] of [
    [ 'dir', 'rtl' ], [ 'dir', 'auto' ], [ 'span', '2' ], [ 'colspan', '3' ], [ 'rowspan', '2' ], [ 'behavior', 'alternate' ],
    [ 'direction', 'up' ], [ 'loop', '-1' ], [ 'loop', '3' ], [ 'scrollamount', '5' ], [ 'scrolldelay', '60' ], [ 'truespeed', '' ],
    [ 'bgcolor', '#ff0000' ], [ 'bgcolor', 'red' ], [ 'hspace', '4' ], [ 'vspace', '4' ], [ 'width', '8000' ], [ 'height', '10' ],
] ) {
    expectThat( isAttributeKept( name, value ), `attribute value kept: ${name}="${value}"` );
}
for ( const [ name, value ] of [
    [ 'dir', 'javascript:alert(1)' ], [ 'span', 'url(x)' ], [ 'colspan', 'javascript:x' ], [ 'behavior', 'url(x)' ],
    [ 'direction', 'javascript:x' ], [ 'loop', 'javascript:x' ], [ 'scrollamount', 'url(https://example.invalid)' ],
    [ 'scrolldelay', 'javascript:x' ], [ 'bgcolor', 'url(x)' ], [ 'bgcolor', 'javascript:x' ], [ 'hspace', 'javascript:x' ],
    [ 'width', '8001' ], [ 'height', 'url(x)' ], [ 'src', 'https://example.invalid/a.png' ], [ 'truespeed', 'javascript:x' ],
] ) {
    expectThat( !isAttributeKept( name, value ), `attribute value dropped: ${name}="${value}"` );
}
expectThat( isAttributeKept( 'constructor', 'x' ), 'an attribute named constructor does not crash the hook' );

if ( problems.length > 0 ) {
    problems.forEach( problem => console.error( `FAIL: ${problem}` ) );
    console.error( `sanitize-rules-check: ${problems.length} of ${checkCount} checks failed.` );
    process.exit( 1 );
}

console.log( `sanitize-rules-check: ${checkCount} of ${checkCount} checks passed.` );
