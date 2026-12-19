// The rules that decide what trigger text, package text and log text may
// contain.  Shared by the electron utilities and the app, so both sanitize the
// same way.  Formatting is allowed freely.  This includes a long list of tags and
// attributes and images that carry their own data.  It also includes a list of text
// styles whose values match a fixed grammar.  Only sizes are capped, against rendering freezes.
// Everything else, including links, svg, forms, classes, positioning and every
// other kind of url (so no css url() anywhere), is removed.

const allowedTags = [
    'p', 'div', 'span', 'b', 'strong', 'i', 'em', 'u', 's', 'small', 'big', 'strike', 'del', 'ins', 'sub', 'sup', 'br', 'hr', 'mark', 'font', 'center', 'code', 'pre', 'blockquote',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'img',
    'bdi', 'bdo', 'caption', 'col', 'colgroup', 'kbd', 'marquee', 'nobr', 'q', 'rb', 'rp', 'rt', 'rtc', 'ruby',
    'samp', 'tfoot', 'tt', 'var', 'wbr',
];
const allowedAttributes = [
    'style', 'title', 'color', 'face', 'size', 'src', 'alt', 'width', 'height',
    'dir', 'span', 'colspan', 'rowspan', 'behavior', 'direction', 'loop',
    'scrollamount', 'scrolldelay', 'truespeed', 'bgcolor', 'hspace', 'vspace',
];
// DOMPurify drops an attribute value that is not a data image, unless the attribute is listed
// here.  So every plain-value attribute above is listed.  plainAttributePatterns below then checks
// each value.
const sanitizeConfig = {
    ALLOWED_TAGS: allowedTags,
    ALLOWED_ATTR: allowedAttributes,
    ALLOWED_URI_REGEXP: /^data:image\/(png|jpe?g|gif|webp);base64,/i,
    ADD_URI_SAFE_ATTR: [
        'color', 'face', 'size', 'width', 'height',
        'dir', 'span', 'colspan', 'rowspan', 'behavior', 'direction', 'loop',
        'scrollamount', 'scrolldelay', 'truespeed', 'bgcolor', 'hspace', 'vspace',
    ],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
};
// The values the plain-value attributes may have.  They are listed as URI safe above, so a value
// such as "javascript:x" would not be stopped by DOMPurify; these patterns stop it.  A Map, so an
// attribute named "constructor" is not found.
const plainAttributePatterns = new Map( [
    [ 'dir', /^(?:ltr|rtl|auto)$/i ], // e.g. rtl
    [ 'span', /^\d{1,4}$/ ], // e.g. 2
    [ 'colspan', /^\d{1,4}$/ ], // e.g. 2
    [ 'rowspan', /^\d{1,4}$/ ], // e.g. 2
    [ 'behavior', /^(?:scroll|slide|alternate)$/i ], // e.g. alternate
    [ 'direction', /^(?:left|right|up|down)$/i ], // e.g. up
    [ 'loop', /^-?\d{1,4}$/ ], // e.g. -1
    [ 'scrollamount', /^\d{1,4}$/ ], // e.g. 5
    [ 'scrolldelay', /^\d{1,5}$/ ], // e.g. 60
    [ 'truespeed', /^(?:truespeed)?$/i ], // e.g. truespeed
    [ 'bgcolor', /^(?:#[0-9a-f]{3,8}|[a-z]{3,30})$/i ], // e.g. #ff0000
    [ 'hspace', /^\d{1,4}$/ ], // e.g. 4
    [ 'vspace', /^\d{1,4}$/ ], // e.g. 4
] );

const paddingProperties = [ 'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left' ];
const boxSizeProperties = [ 'width', 'height', 'min-width', 'min-height', 'max-width', 'max-height' ];
const borderWidthProperties = [
    'border', 'border-width', 'border-top', 'border-right', 'border-bottom', 'border-left',
    'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
];
const borderOtherProperties = [
    'border-style', 'border-color',
    'border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style',
    'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
];
const radiusProperties = [
    'border-radius', 'border-top-left-radius', 'border-top-right-radius',
    'border-bottom-right-radius', 'border-bottom-left-radius',
];
const lengthProperties = [
    'font-size', 'letter-spacing', 'text-shadow', 'line-height', 'vertical-align',
    'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
    ...paddingProperties,
    ...boxSizeProperties,
    ...borderWidthProperties,
    ...radiusProperties,
];
const allowedStyleProperties = [
    'color', 'background-color', 'background', 'font-weight', 'font-style', 'font-family', 'text-decoration', 'text-align',
    'text-transform', 'white-space', 'opacity', 'display',
    ...borderOtherProperties,
    ...lengthProperties,
];
// Only plain layout keywords; positioned and floated layouts stay blocked.
const allowedDisplayValues = [ 'block', 'inline', 'inline-block', 'flex', 'inline-flex', 'none' ];
const styleValuePattern = /^(?:[a-z0-9 #,.%'"-]|(?:rgba?|hsla?)\(\s*[0-9., %/]+\s*\))+$/i;
// The pattern above already refuses any other function or url; this names the dangerous ones so
// a later edit of the pattern can't reopen them.
const blockedValuePattern = /(?:url|image|image-set|expression|element|paint|src|var|calc)\s*\(|javascript|@import|\\/i;
const imageSourcePattern = /^data:image\/(?:png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]*$/i;
// One generous cap against rendering freezes: a huge blur or box makes an always-on overlay slow to
// paint.  The pixel cap fits an 8K screen.  The caps also apply to margins and box sizes, and
// nothing limits them further: trigger content can be placed or sized anywhere on the screen.
// The owner accepted that risk.
const maxPixels = 8000;
const maxEms = 500;
const maxPercent = 1000;
const maxLineHeight = 500;
const maxShadows = 10;
const maxImageSize = 8000;










/**
 * Returns true if every length in the given value is under the freeze guard.
 *
 * @param {string} property The css property.
 * @param {string} value The css value.
 * @returns {boolean} True if no length is over the limit.
 */
function withinSizeLimits( property, value ) {
    const rest = value.replace( /#[0-9a-f]+/gi, '' ).replace( /(?:rgba?|hsla?)\([^)]*\)/gi, '' );
    if ( property === 'text-shadow' && rest.split( ',' ).length > maxShadows ) {
        return false;
    }
    for ( const match of rest.matchAll( /(-?\d*\.?\d+)([a-z%]*)/gi ) ) {
        const amount = Math.abs( parseFloat( match[ 1 ] ) );
        const unit = match[ 2 ].toLowerCase();
        if ( unit === '' ) {
            if ( property === 'line-height' && amount > maxLineHeight ) {
                return false;
            }
        } else if ( unit === 'px' || unit === 'pt' ) {
            if ( amount > maxPixels ) {
                return false;
            }
        } else if ( unit === 'em' || unit === 'rem' ) {
            if ( amount > maxEms ) {
                return false;
            }
        } else if ( unit === '%' ) {
            if ( amount > maxPercent ) {
                return false;
            }
        } else {
            return false;
        }
    }
    return true;
}










/**
 * Returns true if every quote in the given value is closed, so a value can't
 * swallow the declarations after it.
 *
 * @param {string} value The css value.
 * @returns {boolean} True if the quotes are balanced.
 */
function hasBalancedQuotes( value ) {
    return ( value.match( /'/g ) ?? [] ).length % 2 === 0 && ( value.match( /"/g ) ?? [] ).length % 2 === 0;
}










/**
 * Returns the given style with only the allowed declarations, or null when no
 * declaration is allowed.  A !important flag is removed.
 *
 * @param {string} style The value of a style attribute.
 * @returns {string|null} The style, or null when it must be removed.
 */
function cleanStyle( style ) {
    const declarations = [];
    for ( const declaration of String( style ).split( ';' ) ) {
        const colon = declaration.indexOf( ':' );
        if ( colon < 1 ) {
            continue;
        }
        const property = declaration.slice( 0, colon ).trim().toLowerCase();
        const value = declaration.slice( colon + 1 ).replace( /\s*!\s*important\s*$/i, '' ).trim();
        if ( !allowedStyleProperties.includes( property ) || !styleValuePattern.test( value ) || !hasBalancedQuotes( value ) ) {
            continue;
        }
        if ( blockedValuePattern.test( value ) ) {
            continue;
        }
        if ( property === 'display' && !allowedDisplayValues.includes( value.toLowerCase() ) ) {
            continue;
        }
        if ( lengthProperties.includes( property ) && !withinSizeLimits( property, value ) ) {
            continue;
        }
        declarations.push( `${property}: ${value}` );
    }
    return declarations.length > 0 ? declarations.join( '; ' ) : null;
}










/**
 * Keeps only allowed styles, embedded raster images, image sizes under the freeze guard and
 * valid values for the plain-value attributes.
 *
 * @param {Element} node The node the attribute belongs to.
 * @param {{ attrName: string, attrValue: string, keepAttr: boolean }} data The attribute being
 *     sanitized.
 */
function checkAttribute( node, data ) {
    const value = data.attrValue ?? '';
    if ( data.attrName === 'style' ) {
        const style = cleanStyle( value );
        if ( style === null ) {
            data.keepAttr = false;
        } else {
            data.attrValue = style;
        }
    } else if ( data.attrName === 'src' ) {
        if ( !imageSourcePattern.test( value ) ) {
            data.keepAttr = false;
        }
    } else if ( data.attrName === 'width' || data.attrName === 'height' ) {
        if ( !/^\d{1,4}$/.test( value ) || +value > maxImageSize ) {
            data.keepAttr = false;
        }
    } else if ( plainAttributePatterns.has( data.attrName ) ) {
        if ( !plainAttributePatterns.get( data.attrName ).test( value ) ) {
            data.keepAttr = false;
        }
    }
}










/**
 * Removes an image that has no source left.  checkAttribute strips a source that is not an
 * embedded image, and what remains would show as a broken-image icon in the text.
 *
 * @param {Element} node The node whose attributes were just sanitized.
 */
function dropImageWithoutSource( node ) {
    if ( node.nodeName === 'IMG' && !node.hasAttribute( 'src' ) ) {
        node.parentNode?.removeChild( node );
    }
}










module.exports = {
    sanitizeConfig,
    checkAttribute,
    dropImageWithoutSource,
    cleanStyle,
    imageSourcePattern,
    allowedTags,
    allowedAttributes,
    allowedStyleProperties,
    styleValuePattern,
};
