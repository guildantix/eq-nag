/**
 * The search of the Triggers tab, and the score filter that the trigger searches use. It is
 * separate from the trigger database, so that a check can run it without Electron.
 */
const _ = require( 'lodash' );
const Fuse = require( 'fuse.js' );

/** @type {Fuse.fuseOptions_tags} */
const fuseOptions_tags = {
    // isCaseSensitive: false,
    includeScore: true,
    // shouldSort: true,
    // includeMatches: false,
    // findAllMatches: false,
    // minMatchCharLength: 1,
    // location: 0,
    // threshold: 0.6,
    // distance: 100,
    // useExtendedSearch: false,
    // ignoreLocation: false,
    // ignoreFieldNorm: false,
    keys: [
        { name: 'name', weight: 1.0 },
        { name: 'actions.displayText', weight: 1.0 },
        { name: 'actions.endingSoonText', weight: 1.0 },
        { name: 'actions.endingSoonSpeakPhrase', weight: 1.0 },
        { name: 'actions.endingClipboardText', weight: 1.0 },
        { name: 'actions.endedText', weight: 1.0 },
        { name: 'actions.endedClipboardText', weight: 1.0 },
        { name: 'actions.endedSpeakPhrase', weight: 1.0 },
        { name: 'comments', weight: 0.9 },
        { name: 'allakhazamUrl', weight: 0.9 },
        { name: 'capturePhrases.phrase', weight: 0.9 },
        // We provide low weights on the id fields to enforce an exact match.
        { name: 'triggerId', weight: 0.01 },
        { name: 'folderId', weight: 0.01 },
    ]
};

// An id is random text, so a short word is often part of it by chance. Only a whole id counts.
const wholeValueKeys = [ 'triggerId', 'folderId' ];
const partialValueKeys = _.difference( _.map( fuseOptions_tags.keys, 'name' ), wholeValueKeys );










/**
 * Splits the search term into the words that a trigger must contain.
 *
 * @param {string} term The text that the player typed.
 * @returns {string[]} The words in lower case. Empty for a term with only spaces.
 */
function splitSearchWords( term ) {
    return String( term ?? '' ).toLowerCase().split( /\s+/ ).filter( word => word !== '' );
}










/**
 * Reads all texts at a key path. A list on the path, such as the actions, gives one text for
 * each item.
 *
 * @param {any} value The object, list or text at the current step of the path.
 * @param {string[]} pathParts The property names that are left, such as [ 'actions', 'endedText' ].
 * @returns {string[]} The texts in lower case. A missing value gives no text.
 */
function getFieldTexts( value, pathParts ) {
    if ( Array.isArray( value ) ) {
        return value.flatMap( item => getFieldTexts( item, pathParts ) );
    }

    if ( pathParts.length === 0 ) {
        return typeof value === 'string' ? [ value.toLowerCase() ] : [];
    }

    return getFieldTexts( value?.[ pathParts[ 0 ] ], pathParts.slice( 1 ) );
}










/**
 * Tells whether each word is somewhere in the searchable fields of the trigger. The words can
 * be in different fields.
 *
 * @param {object} trigger The trigger to examine.
 * @param {string[]} words The search words in lower case.
 * @returns {boolean}
 */
function containsEveryWord( trigger, words ) {
    const partialTexts = partialValueKeys.flatMap( key => getFieldTexts( trigger, key.split( '.' ) ) );
    const wholeTexts = wholeValueKeys.flatMap( key => getFieldTexts( trigger, key.split( '.' ) ) );

    return words.every( word => wholeTexts.includes( word ) || partialTexts.some( text => text.includes( word ) ) );
}










/**
 * Finds the triggers that contain each word. Triggers with all the words in the name come
 * first. Each of the two groups keeps the stored order.
 *
 * @param {object[]} triggers The triggers to search.
 * @param {string[]} words The search words in lower case.
 * @returns {object[]}
 */
function findExactMatches( triggers, words ) {
    const matches = triggers.filter( trigger => containsEveryWord( trigger, words ) );
    const [ nameMatches, otherMatches ] = _.partition(
        matches,
        trigger => words.every( word => getFieldTexts( trigger, [ 'name' ] ).some( name => name.includes( word ) ) )
    );

    return nameMatches.concat( otherMatches );
}










/**
 * Returns the triggers of the fuzzy results that are good enough. A lower score is a better
 * match. The score stays on the result, because a value on the trigger gets saved in the
 * player's file.
 *
 * @param {{item: object, score: number}[]} fuseResults The results of a fuzzy search.
 * @param {number} scoreLimit The highest score that counts as a match.
 * @returns {object[]}
 */
function getTriggersWithinScoreLimit( fuseResults, scoreLimit ) {
    return fuseResults.filter( result => result.score <= scoreLimit ).map( result => result.item );
}










/**
 * Finds triggers that are similar to the term, so that a typing mistake still gives results.
 * The better the best result is, the stricter the score limit is.
 *
 * @param {object[]} triggers The triggers to search.
 * @param {string} term The text that the player typed.
 * @returns {object[]} The matches, best match first.
 */
function findFuzzyMatches( triggers, term ) {
    const results = new Fuse( triggers, fuseOptions_tags ).search( term );
    const bestScore = _.min( _.map( results, 'score' ) );
    let scoreLimit = 0.85;

    if ( bestScore < 0.35 ) {
        scoreLimit = 0.35;
    } else if ( bestScore < 0.50 ) {
        scoreLimit = 0.50;
    }

    return getTriggersWithinScoreLimit( results, scoreLimit );
}










/**
 * Keeps the triggers that are in one of the folders.
 *
 * @param {object[]} triggers The triggers to filter.
 * @param {string[]} [folderIds] The folder ids. With no ids, all triggers stay.
 * @returns {object[]}
 */
function keepTriggersInFolders( triggers, folderIds ) {
    if ( !folderIds?.length ) {
        return triggers;
    }

    return triggers.filter( trigger => folderIds.includes( trigger.folderId ) );
}










/**
 * Searches the triggers for the text that the player typed. Triggers that contain all the words
 * win. The fuzzy search is used only when the selected folders contain no such trigger. The
 * search does not change the triggers.
 *
 * @param {object[]} triggers All stored triggers.
 * @param {string} term The text that the player typed.
 * @param {string[]} [folderIds] If provided, only triggers in one of these folders come back.
 * @returns {object[]}
 */
function searchTriggersByTerm( triggers, term, folderIds ) {
    const words = splitSearchWords( term );

    // A term with no words would be in every trigger, so only the fuzzy search handles it.
    if ( words.length > 0 ) {
        const exactMatches = findExactMatches( keepTriggersInFolders( triggers, folderIds ), words );

        if ( exactMatches.length > 0 ) {
            return exactMatches;
        }
    }

    return keepTriggersInFolders( findFuzzyMatches( triggers, term ), folderIds );
}










module.exports = {
    getTriggersWithinScoreLimit,
    searchTriggersByTerm,
};
