/**
 * @typedef {object} ValueToStore
 * @property {boolean} shouldStore False when the action has a value text that rendered empty.
 * @property {any} value The value to store. Not set when shouldStore is false.
 */










/**
 * Returns whether the action keeps only its newest value. Shared triggers are untrusted, so
 * only the boolean true counts. A number, an object or the text 'true' mean "append".
 *
 * @param {{alwaysReplaceValue?: any}} action The Store Variable action.
 * @returns {boolean}
 */
function shouldReplaceValue( action ) {
    return action?.alwaysReplaceValue === true;
}










/**
 * Chooses the value that a Store Variable action saves in a local variable. With no value
 * text, it keeps the old behavior: the first capture group, or the whole match when the
 * phrase has no capture group. With a value text, it renders the text the same way as the
 * Clipboard action and skips an empty result, so a missing capture group does not clear or
 * fill the variable.
 *
 * @param {any[]} matchResult The regular expression result of the parsed phrase.
 * @param {{storeValueText?: any}} action The Store Variable action.
 * @param {( text: string ) => string} renderText Renders shortcodes, variables and matches in
 *     the text. The log watcher passes the same renderer that the Clipboard action uses.
 * @returns {ValueToStore}
 */
function pickValueToStore( matchResult, action, renderText ) {
    const valueText = action?.storeValueText;

    if ( typeof valueText !== 'string' || valueText.trim() === '' ) {
        return { shouldStore: true, value: matchResult.length === 1 ? matchResult[ 0 ] : matchResult[ 1 ] };
    }

    const renderedValue = renderText( valueText );

    if ( typeof renderedValue !== 'string' || renderedValue === '' ) {
        return { shouldStore: false };
    }

    return { shouldStore: true, value: renderedValue };
}










module.exports = { shouldReplaceValue, pickValueToStore };
