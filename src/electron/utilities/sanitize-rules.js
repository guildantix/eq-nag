// The rules that decide what trigger text, package text and log text may
// contain.  Shared by the electron utilities and the app, so both sanitize the
// same way.  Only simple formatting is allowed: a short list of tags and
// attributes, images that carry their own data, and a short list of text
// styles whose values match a fixed grammar and stay below fixed sizes.
// Everything else, including links, svg, forms, classes, positioning and every
// other kind of url (so no css url() anywhere), is removed.

const allowedTags = [
    'p', 'div', 'span', 'b', 'strong', 'i', 'em', 'u', 's', 'small', 'big', 'strike', 'del', 'ins', 'sub', 'sup', 'br', 'hr', 'mark', 'font', 'center', 'code', 'pre', 'blockquote',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'img',
];
const allowedAttributes = [ 'style', 'title', 'color', 'face', 'size', 'src', 'alt', 'width', 'height' ];
const sanitizeConfig = {
    ALLOWED_TAGS: allowedTags,
    ALLOWED_ATTR: allowedAttributes,
    ALLOWED_URI_REGEXP: /^data:image\/(png|jpe?g|gif|webp);base64,/i,
    ADD_URI_SAFE_ATTR: [ 'color', 'face', 'size', 'width', 'height' ],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
};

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
// Only layout keywords that cannot place content outside its own box.
const allowedDisplayValues = [ 'block', 'inline', 'inline-block', 'flex', 'inline-flex', 'none' ];
const styleValuePattern = /^(?:[a-z0-9 #,.%'"-]|(?:rgba?|hsla?)\(\s*[0-9., %/]+\s*\))+$/i;
// The pattern above already refuses any other function or url; this names the dangerous ones so
// a later edit of the pattern can't reopen them.
const blockedValuePattern = /(?:url|image|image-set|expression|element|paint|src|var|calc)\s*\(|javascript|@import|\\/i;
const imageSourcePattern = /^data:image\/(?:png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]*$/i;
const maxPixels = 200;
const maxEms = 20;
const maxPercent = 300;
const maxPaddingPixels = 50;
const maxPaddingEms = 5;
const maxPaddingPercent = 100;
// Wide enough for a normal text box, too small to cover a screen.
const maxBoxPixels = 600;
const maxBoxEms = 60;
const maxBorderPixels = 20;
const maxBorderEms = 2;
const maxBorderPercent = 100;
const maxLineHeight = 20;
const maxShadows = 4;
const maxImageSize = 1000;










/**
 * Returns the largest allowed pixel, em and percent amounts for a css property.  Padding, borders
 * and box sizes get their own limits because the shared ones would be too big for padding and
 * borders and too small for a text box.
 *
 * @param {string} property The css property.
 * @returns {{ pixels: number, ems: number, percent: number }} The limits.
 */
function limitsFor( property ) {
    if ( paddingProperties.includes( property ) ) {
        return { pixels: maxPaddingPixels, ems: maxPaddingEms, percent: maxPaddingPercent };
    }
    if ( boxSizeProperties.includes( property ) ) {
        return { pixels: maxBoxPixels, ems: maxBoxEms, percent: maxPercent };
    }
    if ( borderWidthProperties.includes( property ) ) {
        return { pixels: maxBorderPixels, ems: maxBorderEms, percent: maxBorderPercent };
    }
    return { pixels: maxPixels, ems: maxEms, percent: maxPercent };
}










/**
 * Returns true if every length in the given value is small enough.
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
    const limits = limitsFor( property );
    for ( const match of rest.matchAll( /(-?\d*\.?\d+)([a-z%]*)/gi ) ) {
        const amount = Math.abs( parseFloat( match[ 1 ] ) );
        const unit = match[ 2 ].toLowerCase();
        if ( unit === '' ) {
            if ( property === 'line-height' && amount > maxLineHeight ) {
                return false;
            }
        } else if ( unit === 'px' || unit === 'pt' ) {
            if ( amount > limits.pixels ) {
                return false;
            }
        } else if ( unit === 'em' || unit === 'rem' ) {
            if ( amount > limits.ems ) {
                return false;
            }
        } else if ( unit === '%' ) {
            if ( amount > limits.percent ) {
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
 * Keeps only allowed styles, embedded raster images and small image sizes.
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
