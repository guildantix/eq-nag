/** @typedef {import( '../data/models/common' ).NConditionalModel} NConditionalModel */
/**
 * @typedef {import( '../data/models/common' ).NConditionalOperationModel}
 *     NConditionalOperationModel
 */
/** @typedef {import( '../data/models/common' ).VConditionalModel} VConditionalModel */
/**
 * @typedef {import( '../data/models/common' ).VConditionalOperationModel}
 *     VConditionalOperationModel
 */
/** @typedef {import( '../data/models/common' ).LConditionalModel} LConditionalModel */
/**
 * @typedef {import( '../data/models/common' ).LConditionalOperationModel}
 *     LConditionalOperationModel
 */
/** @typedef {import( '../data/models/common' ).SConditionalModel} SConditionalModel */
/**
 * @typedef {import( '../data/models/common' ).SConditionalOperationModel}
 *     SConditionalOperationModel
 */
const { nagId } = require( "./nag-id" );










/**
 * Formats the given string like the c# equivalent.
 * 
 * @returns {string} Returns the formated string.
 * 
 * @param {string} format The format string
 * @param {any[]} args Any number of arguments.
 */
function format( format, args ) {
    return format.replace( /{(\d+)}/g, function ( match, number ) {
        return typeof args[ number ] != 'undefined' ? args[ number ] : match;
    } );
}










/**
 * Compares the two strings.
 * 
 * @param {string} a 
 * @param {string} b 
 * @param {boolean} caseSensitive If false, ignores case. (default: true)
 */
function compare( a, b, caseSensitive ) {
    let aNil = isNullOrWhitespace( a );
    let bNil = isNullOrWhitespace( b );
    
    if ( ( aNil && bNil ) ) {
        return true;
    } else if ( ( !aNil && bNil ) || ( aNil && !bNil ) ) {
        return false;
    }

    caseSensitive = caseSensitive === false ? false : true;

    if ( caseSensitive ) {
        return a === b;
    } else {
        return a.toLowerCase() === b.toLowerCase();
    }
}










/**
 * Returns true if the given value is null, undefined, or contains only whitespace.
 * 
 * @param {string} value The value to evaluate.
 */
function isNullOrWhitespace( value ) {
    if ( value === null || value === undefined || value.trim().length === 0 ) {
        return true;
    }
}










/**
 * Parses the given string, inserting stored variables where matched with ${name_of_var}.
 * 
 * @example
 *      storedVariables['SpellBeingCast'] = ['Envenomed Bolt', 'Pyre of Mori']
 *      ${SpellBeingCast} => (?<SpellBeingCast>Envenomed Bolt|Pyre of Mori)
 * 
 * @param {string} value The string value to parse.
 * @param {Record<string, string[]>} storedVariables The dictionary of stored variables.
 */
function parseStoredVariablesToRegex(value, storedVariables) {
    // \${(.[^}]*)}     Your ${SpellBeingCast} spell is interrupted.
    //                      Full match	47-63	{SpellBeingCast}
    //                      Group 1.	n/a	SpellBeingCast
    let result = /\${(.[^}]*)}/g.exec( value );
    
    if ( result?.length > 1 ) {
        for ( let i = 1; i < result.length; i++ ) {
            let values = storedVariables[ result[ i ] ];
            //value = value.replace(/\${SpellBeingCast}/g, '(?:Envenomed Bolt|Pyre of Mori)');
            if ( values?.length > 0 ) {

                let captureGroupRgx = '(?<' + result[ i ] + '>' + getEscapedString( values[ 0 ] );
                for ( let i = 1; i < values.length; i++ ) {
                    captureGroupRgx += '|' + getEscapedString( values[ i ] );
                }
                captureGroupRgx += ')';
                
                value = value.replace( RegExp( `\\\${${result[ i ]}}`, 'g' ), captureGroupRgx );
            }
        }
    }
    return value;
}

/**
 * Parses the given string, inserting regular expression named groups where matched with ?{name_of_var}.
 * 
 * @returns {VConditionalModel} Returns an VConditionalModel object.
 * 
 * @param {string} value The string value to parse.
 * @param {boolean} ignoreCase Whether the phrase ignores case, so stored values match any case.
 */
function parseStoredVariablesToRegexConditional( value, ignoreCase ) {
    const output = {
        value: value,
        operations: [],
    };
    // A named group can only be declared once, so a variable used again in the same phrase
    // becomes a backreference to the first one's group, and so must match the same text.
    /** @type {Record<string, VConditionalOperationModel>} */
    const operationsByKey = {};

    // \${(.[^}]*)}     Your ${SpellBeingCast} spell is interrupted.
    //                      Full match: {SpellBeingCast}
    //                      Group 1: SpellBeingCast
    output.value = value.replace( /\${(.[^}]*)}/g, ( fullMatch, variableName ) => {
        if ( operationsByKey[ variableName ] ) {
            return `\\k<${operationsByKey[ variableName ].name}>`;
        }

        // What this will do is create a random name for the capture group and build a
        // validator function that will check the stored variables for a match.
        // ex:
        //      storedVariables['SpellBeingCast'] = ['Envenomed Bolt', 'Pyre of Mori']
        //      ${SpellBeingCast} => (?<a1b2c3d4e5f6g7>.+?)
        //      vConditional.key = 'SpellBeingCast'
        //      vConditional.name = 'a1b2c3d4e5f6g7'
        //      vConditional.value = value.replace( /\${SpellBeingCast}/g,
        //          '(?<a1b2c3d4e5f6g7>.+?)' );
        //
        // The validator function will then check the stored variables for a match.
        // If a1b2c3d4e5f6g7 is in SpellBeingCast, it will return true.

        /** @type {VConditionalOperationModel} */
        const vConditional = {};

        vConditional.key = variableName;
        vConditional.name = 'nag_' + nagId();

        vConditional.validatorFn = ( match, storedVariables ) => {
            // A group in an alternation branch the match did not take has nothing to check.
            if ( match?.groups !== undefined && match.groups[ vConditional.name ] === undefined ) {
                return true;
            }
            if ( match?.groups[ vConditional.name ] ) {
                const values = getStoredValueList( storedVariables, vConditional.key );
                if ( values.length > 0 ) {
                    // The game capitalises the first word of a line ("A frog hits YOU"). A value
                    // stored from it must still match the same text mid-line when the phrase
                    // ignores case. The stored spelling is what the group is set to, and
                    // an exact spelling wins over a case variant stored before it.
                    // This runs per matched line, so the exact pass uses plain comparisons and
                    // the case pass lower-cases the captured text once and skips other lengths.
                    const capturedText = match.groups[ vConditional.name ];
                    const isCapturedTextBlank = isNullOrWhitespace( capturedText );
                    for ( let valueIndex = 0; valueIndex < values.length; valueIndex++ ) {
                        const isExactMatch = isCapturedTextBlank
                            ? compare( capturedText, values[ valueIndex ] )
                            : capturedText === values[ valueIndex ];
                        if ( isExactMatch ) {
                            // Update the match group, adding a value for the key.
                            match.groups[ vConditional.key ] = values[ valueIndex ];
                            return true;
                        }
                    }
                    if ( ignoreCase === true && !isCapturedTextBlank ) {
                        const lowerCapturedText = capturedText.toLowerCase();
                        for ( let valueIndex = 0; valueIndex < values.length; valueIndex++ ) {
                            const storedValue = values[ valueIndex ];
                            if ( typeof storedValue === 'string' && storedValue.length === capturedText.length
                                && storedValue.toLowerCase() === lowerCapturedText ) {
                                match.groups[ vConditional.key ] = storedValue;
                                return true;
                            }
                        }
                    }
                }
            }
            return false;
        };

        // We are adding a sequential validator function to the vConditional object here
        // because it's already processed the ${name} and cannot do this again.
        // The difference is the sequential validator function will check the match against
        // the sequentialMatch value, which is another RegExpExecArray.
        // So, the name is what matched in the log entry, and the key is what matched in a
        // previous log entry on the same sequential trigger.
        vConditional.seqValidatorFn = ( match, sequentialMatch ) => {
            // A group in an alternation branch the match did not take has nothing to check.
            if ( match?.groups !== undefined && match.groups[ vConditional.name ] === undefined ) {
                return true;
            }
            if ( match?.groups[ vConditional.name ] ) {
                const value = sequentialMatch?.groups[ vConditional.key ];
                if ( compare( match.groups[ vConditional.name ], value, ignoreCase !== true ) ) {
                    // Update the match group, adding a value for the key.
                    match.groups[ vConditional.key ] = value;
                    return true;
                }
            }
            return false;
        }

        output.operations.push( vConditional );
        operationsByKey[ variableName ] = vConditional;
        return `(?<${vConditional.name}>.+?)`;
    } );

    return output;
}










/**
 * Returns the given value with escaped regex characters.
 * 
 * @param {string} value The value to escape.
 */
function getEscapedString( value ) {
    return value.replace( /[-\/\\^$*+?.()|[\]{}]/g, '\\$&' );
}










/**
 * Returns a stored variable's values as a list. A legacy restored cache can hold a plain
 * string, which counts as one value; a number, an object or nothing counts as no value, so
 * the phrase can't match.
 *
 * @param {Record<string, string[]>} storedVariables The dictionary of stored variables.
 * @param {string} variableName The name of the variable.
 * @returns {string[]} The values, empty when there are none.
 */
function getStoredValueList( storedVariables, variableName ) {
    const storedValue = storedVariables[ variableName ];
    if ( Array.isArray( storedValue ) ) {
        return storedValue;
    }
    return typeof storedValue === 'string' && storedValue.length > 0 ? [ storedValue ] : [];
}










/**
 * Lists the texts a variable's group may match: its stored values plus, for a sequential
 * trigger, the value an earlier phrase of the sequence captured for it.
 *
 * @param {VConditionalOperationModel} operation The variable operation the group belongs to.
 * @param {Record<string, string[]>} storedVariables The dictionary of stored variables.
 * @param {Record<string, string>} sequentialGroups Groups an earlier sequential phrase matched.
 * @returns {string[]} The distinct candidate texts, longest first.
 */
function getStoredVariableCandidates( operation, storedVariables, sequentialGroups ) {
    const candidates = [ ...getStoredValueList( storedVariables, operation.key ) ];

    const sequentialValue = sequentialGroups?.[ operation.key ];
    if ( typeof sequentialValue === 'string' ) {
        candidates.push( sequentialValue );
    }

    // Longest first, so a value that starts with another stored value is still found whole.
    // A Set drops the duplicates in one pass; a list scan per value is quadratic for big lists.
    return [ ...new Set( candidates ) ]
        .filter( candidate => typeof candidate === 'string' && candidate.length > 0 )
        .sort( ( first, second ) => second.length - first.length );
}










/**
 * Replaces the lazy placeholder group of each stored variable in a phrase with a group that can
 * only match the variable's current values. A lazy group captures the shortest text that lets the
 * pattern match, which is one character for a trailing variable and a wrong start for a leading
 * one, so the values must be part of the pattern. The group keeps its name, so the validators
 * still find it.
 *
 * @example
 *      storedVariables['Mob'] = ['Mob', 'Big Mob']
 *      exact:       ^(?<nag_x>.+?) is slain$ => ^(?<nag_x>(?-i:Big Mob|Mob)) is slain$
 *      Ignore Case: ^(?<nag_x>.+?) is slain$ => ^(?<nag_x>(?:Big Mob|Mob)) is slain$
 *
 * @param {string} renderedPhrase The phrase after parseStoredVariablesToRegexConditional.
 * @param {VConditionalOperationModel[]} operations The variable operations of the phrase.
 * @param {Record<string, string[]>} storedVariables The dictionary of stored variables.
 * @param {Record<string, string>} sequentialGroups Groups an earlier sequential phrase matched.
 * @param {boolean} ignoreCase Whether the phrase ignores case, so values match any letter case.
 * @returns {string} The phrase with the current values in place.
 */
function insertStoredVariableValues( renderedPhrase, operations, storedVariables, sequentialGroups, ignoreCase ) {
    let output = renderedPhrase;
    operations.forEach( operation => {
        const candidates = getStoredVariableCandidates( operation, storedVariables, sequentialGroups );
        const escapedAlternation = candidates.map( candidate => getEscapedString( candidate ) ).join( '|' );
        // Without Ignore Case, (?-i: ) is only a guard: the values stay exact even if the
        // regex gets an 'i' flag elsewhere. With Ignore Case the phrase's own 'i' flag applies.
        // A value stored from a capitalised line then still matches the same text mid-line, and
        // the validators accept the case variant.
        // With nothing to match, the group must fail, as an unset variable never matches.
        let alternation = '(?!)';
        if ( candidates.length > 0 ) {
            const caseFlagGroup = ignoreCase === true ? '(?:' : '(?-i:';
            alternation = caseFlagGroup + escapedAlternation + ')';
        }
        output = output.split( `(?<${operation.name}>.+?)` ).join( `(?<${operation.name}>${alternation})` );
    } );
    return output;
}










/**
 * Builds a cheap text that changes whenever a value an earlier sequential phrase captured for
 * one of the operations' keys changes, so the caller knows when the phrase regex needs compiling
 * again.  Stored values are not part of it; the log watcher counts those changes per variable.
 *
 * @param {{key: string}[]} operations The variable and sequential operations of the phrase.
 * @param {Record<string, string>} sequentialGroups Groups an earlier sequential phrase matched.
 * @returns {string} The version key.
 */
function getSequentialGroupsVersionKey( operations, sequentialGroups ) {
    let versionKey = '';
    for ( let operationIndex = 0; operationIndex < operations.length; operationIndex++ ) {
        versionKey += '\u0001' + ( sequentialGroups?.[ operations[ operationIndex ].key ] ?? '' );
    }
    return versionKey;
}










/**
 * Replaces the lazy placeholder group of each sequential key whose value an earlier phrase already
 * captured with a group that can only match that value. A lazy group captures the shortest text
 * that lets the pattern match, which is too little for a trailing key and a wrong start for a
 * leading one. A key without a known value keeps the lazy group.
 *
 * @example
 *      sequentialGroups.target = 'Big Mob'
 *      exact:       ^(?<nag_x>.+?) is slain$ => ^(?<nag_x>(?-i:Big Mob)) is slain$
 *      Ignore Case: ^(?<nag_x>.+?) is slain$ => ^(?<nag_x>(?:Big Mob)) is slain$
 *
 * @param {string} renderedPhrase The phrase after parseSequentialGroupsToRegexConditionals.
 * @param {SConditionalOperationModel[]} operations The sequential operations of the phrase.
 * @param {Record<string, string>} sequentialGroups Groups an earlier sequential phrase matched.
 * @param {boolean} ignoreCase Whether the phrase ignores case, so known values match any case.
 * @returns {string} The phrase with the known values in place.
 */
function insertSequentialGroupValues( renderedPhrase, operations, sequentialGroups, ignoreCase ) {
    let output = renderedPhrase;
    operations.forEach( operation => {
        const knownValue = sequentialGroups?.[ operation.key ];
        if ( typeof knownValue === 'string' && knownValue.length > 0 ) {
            // Same reason as insertStoredVariableValues: exact unless the phrase ignores case.
            const caseFlagGroup = ignoreCase === true ? '(?:' : '(?-i:';
            output = output.split( `(?<${operation.name}>.+?)` )
                .join( `(?<${operation.name}>${caseFlagGroup}${getEscapedString( knownValue )}))` );
        }
    } );
    return output;
}










/**
 * Parses the given string, inserting stored variables where matched with ${name_of_var}.
 * 
 * @example
 *      storedVariables['SpellBeingCast'] = 'Minor Shielding'
 *      ${SpellBeingCast} => Minor Shielding
 * 
 * @param {string} value The string value to parse.
 * @param {Record<string, string[]>} storedVariables The dictionary of stored variables.
 */
function parseStoredVariablesToLiteral( value, storedVariables ) {
    if ( isNullOrWhitespace( value ) ) {
        return value;
    }

    // \${(.[^}]*)}     Your ${SpellBeingCast} spell is interrupted.
    //                      Full match	47-63	{SpellBeingCast}
    //                      Group 1.	n/a	SpellBeingCast
    let namedResults = [ ...value.matchAll( /\${(.[^}]*)}/g ) ];
    
    if ( namedResults?.length > 0 ) {
        for ( let m = 0; m < namedResults.length; m++ ) {
            let key = namedResults[ m ][ 1 ];
            let values = storedVariables[ key ];
            if ( values?.length > 0 ) {
                let text = values[ 0 ];
                
                for ( let i = 1; i < values.length; i++ ) {
                    text += ',' + values[ i ];
                }
            
                value = value.replace( RegExp( `\\\${${key}}`, 'g' ), text );
            }
        }
    }

    return parseVariableModifiersToLiteral( value, name => {
        const values = getStoredValueList( storedVariables, name );
        return values.length > 0 ? values.join( ',' ) : undefined;
    } );
}










/**
 * Transforms the given phrase, replacing matching named conditions to the values those conditions matched when the trigger was executed.
 * 
 * @description 
 *  For a dot timer, the SpellBeingCast variable may have the value of 
 *  'Envenomed Bolt'.  That value may not exist in the saved variables any 
 *  longer, but that was the value of that variable at the time the trigger was 
 *  executed and that value is stored in the conditionResults dictionary.
 * 
 * @param {string} value The phrase to transform.
 * @param {Record<string, string>} conditionResults The values of conditions(s) when the trigger condition(s) were passed.
 */
function parseConditionResultsToLiteral( value, conditionResults ) {
    // \${(.[^}]*)}     Your ${SpellBeingCast} spell is interrupted.
    //                      Full match	47-63	{SpellBeingCast}
    //                      Group 1.	n/a	SpellBeingCast
    let result = /\${(.[^}]*)}/g.exec( value );
    
    if ( result?.length > 1 ) {
        for ( let i = 1; i < result.length; i++ ) {
            //value = value.replace(/\${SpellBeingCast}/g, 'Envenomed Bolt');
            if ( conditionResults[ result[ i ] ] ) {
                value = value.replace( RegExp( `\\\${${result[ i ]}}`, 'g' ), conditionResults[ result[ i ] ] );
            }
        }
    }

    return parseVariableModifiersToLiteral( value, name => conditionResults[ name ] || undefined );
}










/**
 * Parses counter values to the given display text.
 * 
 * @param {string} value The original string value
 * @param {Record<string, {value: number, lastUpdate: Date, resetDelay: number, _parse: (logEntry: string) => boolean}>} counters The counters object.
 */
function parseCountersToLiteral( value, counters ) {
    if ( isNullOrWhitespace( value ) ) {
        return value;
    }

    let indexedResults = [ ...value.matchAll( /\+{(.[^}]*)}/g ) ];

    if ( indexedResults?.length > 0 ) {
        for ( let i = 0; i < indexedResults.length; i++ ) {
            // ex: counters['Total Count'] = {..., value: 12, ...}
            //  when given the phrase
            //      Total count: +{Total Count}!
            //  the result will be
            //      Total count: 12
            let key = indexedResults[ i ][ 1 ];
            if ( counters[ key ] != null ) {
                value = value.replace( RegExp( `\\\+{${key}}`, 'g' ), counters[ key ].value );
            }
        }
    }
    
    return value;
}










/**
 * Transforms values in the given string based on the given phonetic transforms.
 * 
 * @param {string} value The phrase to transform.
 * @param {Record<string, string>} phoneticTransforms The phonetic transforms.
 */
function parsePhoneticTransformsToLiteral( value, phoneticTransforms ) {
    if ( phoneticTransforms ) {
        for ( let key of Object.keys( phoneticTransforms ) ) {
            // Escape the regex values in the key
            let rgx = new RegExp( key.replace( /[.*+?^${}()|[\]\\]/g, '\\$&' ), 'gi' );
            value = value.replace( rgx, phoneticTransforms[ key ] );
        }
    }

    // This next part will parse roman numerals into words.
    // For example: https://regex101.com/r/xx1bHM/1

    /** @type {Record<string, string>} */
    let romanNumerals = {
        'I': 'one',
        'II': 'two',
        'III': 'three',
        'IV': 'four',
        'V': 'five',
        'VI': 'six',
        'VII': 'seven',
        'VIII': 'eight',
        'IX': 'nine',
        'X': 'ten',
    };
    // // I is special.  We change all except for lonely I.
    // value = value.replace( /(\s)i([\.|!|,|?])/gi, '$1one$2' );

    for ( let key of Object.keys( romanNumerals ) ) {
        let rgx = new RegExp( `(\\s)${key}([\\.|!|,|?|\\s])`, 'gi' );
        value = value.replace( rgx, `$1${romanNumerals[ key ]}$2` );
    }
    return value;
}










/**
 * Replaces named group matches in the given string from the dictionary.
 * 
 * @param {string} value The value that may contain references to regex named groups.
 * @param {Record<string, string>} groups The named groups dictionary.
 */
function parseSequentialGroups( value, groups ) {
    if ( isNullOrWhitespace( value ) ) {
        return value;
    }
    // \${(.[^}]*)}     Your ${SpellBeingCast} spell is interrupted.
    //                      Full match	47-63	{SpellBeingCast}
    //                      Group 1.	n/a	SpellBeingCast
    let namedResults = [ ...value.matchAll( /\?{(.[^}]*)}/g ) ];

    if ( namedResults?.length > 0 && groups != null ) {
        for ( let m = 0; m < namedResults.length; m++ ) {
            // ex: groups.player == 'Soandso'
            //  when given the phrase
            //      ${target} has been slain by ${player}!
            //  matches the log entry
            //      (?<target>Mob Name A) has been slain by (?<player>Soandso)!
            let key = namedResults[ m ][ 1 ];

            if ( groups[ key ] != null ) {
                value = value.replace( RegExp( `\\\?{${key}}`, 'g' ), `(?<${key}>${groups[ key ]})` );
            }
        }
    }
    
    return value;
}

/**
 * Replaces named group matches in the given string from the dictionary, using static regex named groups and conditionals.
 * 
 * @returns {SConditionalModel} Returns an SConditionalModel object.
 * 
 * @param {string} value The value that may contain references to regex named groups.
 * @param {boolean} ignoreCase Whether the phrase ignores case, so known values match any case.
 */
function parseSequentialGroupsToRegexConditionals( value, ignoreCase ) {
    /** @type {SConditionalModel} */
    const output = {
        value: value,
        operations: [],
    };

    // Sequential values are only known at runtime, once an earlier phrase has matched, so the
    // placeholder group below is swapped for the known value by insertSequentialGroupValues, and
    // the phrase is compiled again whenever that value changes.
    // ex: the phrase 'Soandso hits ?{target}' becomes 'Soandso hits (?<nag_x>.+?)' here, and
    //     'Soandso hits (?<nag_x>(?-i:Big Mob))' once target was captured as 'Big Mob'.
    // A named group can only be declared once, so a key used again in the same phrase becomes
    // a backreference to the first one's group, and so must match the same text.
    /** @type {Record<string, SConditionalOperationModel>} */
    const operationsByKey = {};

    // \?{(.[^}]*)}     ?{target} has been slain by ?{player}!
    //                      Full match: ?{target}
    //                      Group 1: target
    // (?<nag_x>.+?) is the placeholder; the validator then checks the captured text against the
    // sequential groups. This happens after the regex has been executed.
    output.value = value.replace( /\?{(.[^}]*)}/g, ( fullMatch, key ) => {
        if ( operationsByKey[ key ] ) {
            return `\\k<${operationsByKey[ key ].name}>`;
        }

        // The validator below reads the group name and key from this object.
        /** @type {SConditionalOperationModel} */
        const sConditional = {};

        sConditional.key = key;
        sConditional.name = 'nag_' + nagId();

        sConditional.validatorFn = ( match, sequentialMatch ) => {
            // A group in an alternation branch the match did not take has nothing to check.
            if ( match?.groups !== undefined && match.groups[ sConditional.name ] === undefined ) {
                return true;
            }
            if ( match?.groups[ sConditional.name ] ) {
                // The first phrase of a sequence has no captured groups yet, so it can't match.
                const value = sequentialMatch?.groups?.[ sConditional.key ];
                if ( compare( match.groups[ sConditional.name ], value, ignoreCase !== true ) ) {
                    // Update the match group, adding a value for the key.
                    match.groups[ sConditional.key ] = value;
                    return true;
                }
            }
            return false;
        }

        output.operations.push( sConditional );
        operationsByKey[ key ] = sConditional;
        return `(?<${sConditional.name}>.+?)`;
    } );

    return output;
}










/**
 * Parses the given value as a dictionary literal.
 * 
 * @returns {string[]}
 * 
 * @description
 *  ex: PlayerCastTimes[Eryndhel][Curavita Rk. II] => ['Eryndhel', 'Curavita Rk. II']
 *  https://regex101.com/r/QdKUba/1
 * 
 * @param {string} value The value to parse.
 */
function parseDictionaryKeys( value ) {
    /** @type {RegExpExecArray[]} */
    let keys = [ ...value.matchAll( /(?<=\[)(.*?)(?=\])/g ) ];
    /** @type {string[]} */
    let output = [];
    for ( let i = 0; i < keys?.length ?? 0; i++ ) {
        let key = keys[ i ][ 1 ];
        if ( key ) {
            output.push( key );
        }
    }

    return output;
}










/**
 * Parses the given string, inserting values according to the provided regular 
 * expression exec array.
 * 
 * @description
 *  Named groups will match against ${name_of_group} and indexed results will 
 *  match against #{index}
 * 
 * @param {string} value The string value to parse.
 * @param {RegExpExecArray} matches The regular expression results.
 * @param {number} deltaTime The change in time, in milliseconds, since the previous sequential capture.
 */
function parseMatchesToLiteral( value, matches, deltaTime ) {
    if ( isNullOrWhitespace( value ) || matches == null ) {
        return value;
    }

    // \${(.[^}]*)}     Your ${SpellBeingCast} spell is interrupted.
    //                      Full match	47-63	{SpellBeingCast}
    //                      Group 1.	n/a	SpellBeingCast
    let namedResults = [ ...value.matchAll( /\${(.[^}]*)}/g ) ];// /\${(.[^}]*)}/g.exec( value );
    
    if ( namedResults?.length > 0 && matches?.groups != null ) {
        for ( let m = 0; m < namedResults.length; m++ ) {
            // ex: matches.groups.player == 'Soandso'
            //  when given the phrase
            //      ${target} has been slain by ${player}!
            //  matches the log entry
            //      Mob Name A has been slain by Soandso!
            let key = namedResults[ m ][ 1 ];

            if ( key === 'deltaTime' ) {
                value = value.replace( RegExp( `\\\${${key}}`, 'g' ), deltaTime );
            } else if ( matches.groups[ key ] != null ) {
                value = value.replace( RegExp( `\\\${${key}}`, 'g' ), matches.groups[ key ] );
            }
        }
    }

    value = parseVariableModifiersToLiteral( value, name => name === 'deltaTime' ? deltaTime : matches.groups?.[ name ] );

    // #{([0-9]+?)}     This is a test #{1} so that testing can #{2}.
    //
    //                      Match 1
    //                      Full match	15-19	#{1}
    //                      Group 1.	17-18	1
    //
    //                      Match 2
    //                      Full match	40-44	#{2}
    //                      Group 1.	42-43	2
    //
    // Having alternate syntax including ${1} and {1}.
    let indexedResults = [ ...value.matchAll( /(:?#|\$)?{([0-9]+?)}/g ) ];

    if ( indexedResults?.length > 0 ) {
        for ( let i = 0; i < indexedResults.length; i++ ) {
            // ex: matches[2] == 'Soandso'
            //  when given the phrase
            //      (.+?) has been slain by (.+?)!
            //  matches the log entry
            //      Mob Name A has been slain by Soandso!
            let index = +indexedResults[ i ][ indexedResults[ i ].length - 1 ];
            if ( matches[ index ] != null ) {
                if ( indexedResults[ i ][ 1 ] === '$' || indexedResults[ i ][ 1 ] === '#' ) {
                    value = value.replace( RegExp( `(#|\\$)\\{${index}\\}`, 'g' ), matches[ index ] );
                } else {
                    value = value.replace( RegExp( `\\{${index}\\}`, 'g' ), matches[ index ] );
                }
            }
        }
    }

    return value;
}










/**
 * The most literals one plain capture phrase may expand to.  It bounds the combinations
 * so many multi-valued variables can't run away, and the log watcher's warning uses it
 * to say how many are kept.
 */
const maximumStoredVariableLiteralCount = 1000;










/**
 * Lists the distinct stored variable names a phrase uses, in order of first use, so a
 * caller can tell when the stored values the phrase depends on have changed.
 *
 * @example
 *      ${Target} casts ${Spell} on ${Target}. => [ 'Target', 'Spell' ]
 *
 * @param {string} value The phrase to read the variable names from.
 */
function getStoredVariableNames( value ) {
    // Splitting on a capture group puts text at even indexes and variable names at odd ones.
    // \${(.[^}]*)}     ${Target} casts ${Spell}.
    //                      Group 1: Target, Spell
    const parts = value.split( /\${(.[^}]*)}/ );
    const variableNames = [];

    for ( let partIndex = 1; partIndex < parts.length; partIndex += 2 ) {
        if ( !variableNames.includes( parts[ partIndex ] ) ) {
            variableNames.push( parts[ partIndex ] );
        }
    }

    return variableNames;
}










/**
 * Parses stored variable values into every literal phrase they can produce, so a plain
 * (non-regex) capture phrase can be searched for in a log line.  Every ${name} is
 * expanded, and a phrase with several of them yields one literal per combination of
 * values.  A variable used twice in the phrase takes the same value both times, like the
 * regex path's backreference.  Empty and non-text stored values are skipped, because an
 * empty one would make the phrase match every line.  A variable with no usable stored
 * value yields no literals, because the phrase can't match until it has one; the regex
 * path leaves the ${name} text in that case, which can't match either.
 * 
 * @example
 *      storedVariables['Target'] = ['Soandso', 'Someone']
 *      storedVariables['Spell'] = ['Minor Shielding']
 *      ${Target} casts ${Spell}. => [ 'Soandso casts Minor Shielding.',
 *          'Someone casts Minor Shielding.' ]
 * 
 * @param {string} value The phrase to parse.
 * @param {Record<string, any>} storedVariables The stored variables.
 * @param {() => void} [onLiteralCapReached] Called when combinations were dropped at the cap.
 */
function parseStoredVariablesToLiteralArray( value, storedVariables, onLiteralCapReached ) {
    // Splitting on a capture group puts text at even indexes and variable names at odd ones.
    // \${(.[^}]*)}     ${Target} casts ${Spell}.
    //                      Group 1: Target, Spell
    const parts = value.split( /\${(.[^}]*)}/ );
    const variableNames = getStoredVariableNames( value );
    const usableValuesByName = {};

    for ( const variableName of variableNames ) {
        // Stored values are appended without checking, so the same one can be there many times.
        const usableValues = new Set( ( storedVariables[ variableName ] ?? [] )
            .filter( storedValue => typeof storedValue === 'string' && storedValue.length > 0 ) );
        if ( usableValues.size === 0 ) {
            return [];
        }
        usableValuesByName[ variableName ] = [ ...usableValues ];
    }

    const literals = [];
    const chosenValues = {};
    let hasReachedCap = false;

    /**
     * Picks a value for the variable at the given position, then for the ones after it,
     * and adds the finished literal once every variable has one.
     *
     * @param {number} variableIndex The position in variableNames to pick a value for.
     */
    const expandFrom = variableIndex => {
        if ( variableIndex === variableNames.length ) {
            if ( literals.length >= maximumStoredVariableLiteralCount ) {
                hasReachedCap = true;
                return;
            }
            literals.push( parts.map( ( part, partIndex ) => partIndex % 2 === 0 ? part : chosenValues[ part ] ).join( '' ) );
            return;
        }

        for ( const usableValue of usableValuesByName[ variableNames[ variableIndex ] ] ) {
            chosenValues[ variableNames[ variableIndex ] ] = usableValue;
            expandFrom( variableIndex + 1 );
            if ( hasReachedCap ) {
                return;
            }
        }
    };

    expandFrom( 0 );

    if ( hasReachedCap ) {
        onLiteralCapReached?.();
    }

    return literals;
}










/**
 * Gets the current local time as HH:mm:ss, for a log line that has no time stamp.
 * 
 * @returns {string} The time, like 21:04:37.
 */
function getCurrentClockTime() {
    const now = new Date();
    return [ now.getHours(), now.getMinutes(), now.getSeconds() ]
        .map( part => String( part ).padStart( 2, '0' ) ).join( ':' );
}










/**
 * @type {Intl.NumberFormat | null} The formatter of the .number modifier. Created on first use,
 *       because a new formatter is slow and most triggers never use the modifier.
 */
let shortCodeNumberFormatter = null;
/** @type {string | undefined} The locale tag of the player's Windows region setting. */
let shortCodeNumberLocale = undefined;
/**
 * Finds a short code with 1 to 3 modifiers.  The code is S, S1, N, N1, C or TS, with up to 3
 * digits.  The pattern is bounded, so it cannot run for a long time on odd text.  A plain {S1}
 * has no dot and never matches.  Example: in "{S1.lower.capitalize} is slowed" the code is
 * "S1" and the modifiers are ".lower.capitalize".
 */
const shortCodeModifierPattern = /\{(S[0-9]{0,3}|N[0-9]{0,3}|C|TS)((?:\.(?:number|upper|lower|capitalize)){1,3})\}/gi;
/**
 * Finds a stored variable or named group with 1 to 3 modifiers.  Example: in
 * "${Target.lower.capitalize} is slowed" the name is "Target" and the modifiers are
 * ".lower.capitalize".  A plain ${Target} has no dot modifier and never matches.
 */
const variableModifierPattern = /\$\{([^{}]+?)((?:\.(?:number|upper|lower|capitalize)){1,3})\}/gi;
/** Matches a whole number, with optional sign and decimals, like -1234 or 1234.5. */
const shortCodeNumberTextPattern = /^-?[0-9]+(?:\.[0-9]+)?$/;










/**
 * Sets the locale that the .number short code modifier uses for its digit groups.  The main
 * process reads the Windows region setting, because the log watcher window cannot read it.
 *
 * @param {string | undefined} localeTag A locale tag like en-US.  An unknown tag selects the
 *        default locale.
 */
function setShortCodeNumberLocale( localeTag ) {
    shortCodeNumberLocale = localeTag || undefined;
    shortCodeNumberFormatter = null;
}










/**
 * Formats a captured number with digit group separators and no decimals, for the .number modifier.
 * Text that is not a number stays as it is. A number with more than 15 digits uses BigInt,
 * because a normal number would lose its last digits.
 *
 * @param {string} text The captured value, like 1234567.
 * @returns {string} The formatted value, like 1,234,567 in the en-US locale.
 */
function formatShortCodeNumber( text ) {
    const trimmedText = text.trim();
    if ( !shortCodeNumberTextPattern.test( trimmedText ) ) {
        return text;
    }

    if ( shortCodeNumberFormatter === null ) {
        try {
            shortCodeNumberFormatter = new Intl.NumberFormat( shortCodeNumberLocale, { maximumFractionDigits: 0 } );
        } catch ( error ) {
            shortCodeNumberFormatter = new Intl.NumberFormat( undefined, { maximumFractionDigits: 0 } );
        }
    }

    const dotIndex = trimmedText.indexOf( '.' );
    const wholeText = dotIndex === -1 ? trimmedText : trimmedText.substring( 0, dotIndex );
    const wholeDigitCount = wholeText.startsWith( '-' ) ? wholeText.length - 1 : wholeText.length;
    if ( wholeDigitCount > 15 ) {
        // Round half away from zero, the same as Intl does for the normal path.
        let wholeValue = BigInt( wholeText );
        if ( dotIndex !== -1 && trimmedText.charCodeAt( dotIndex + 1 ) >= 53 ) {
            wholeValue += wholeText.startsWith( '-' ) ? -1n : 1n;
        }
        return shortCodeNumberFormatter.format( wholeValue );
    }

    const number = Number( trimmedText );
    // Without this, -0.4 would show as "-0".
    return shortCodeNumberFormatter.format( Math.abs( number ) < 0.5 ? 0 : number );
}










/**
 * Applies the modifiers of a short code to its value, from left to right.
 *
 * @param {string} value The value the plain short code gives.
 * @param {string} modifierText The modifiers with their dots, like .lower.capitalize.
 * @returns {string} The changed value.
 */
function applyShortCodeModifiers( value, modifierText ) {
    const modifiers = modifierText.toLowerCase().split( '.' );
    for ( const modifier of modifiers ) {
        if ( modifier === 'number' ) {
            value = formatShortCodeNumber( value );
        } else if ( modifier === 'upper' ) {
            value = value.toUpperCase();
        } else if ( modifier === 'lower' ) {
            value = value.toLowerCase();
        } else if ( modifier === 'capitalize' ) {
            value = value.charAt( 0 ).toUpperCase() + value.substring( 1 );
        }
    }

    return value;
}










/**
 * Replaces short codes that have modifiers, like {S1.upper}, with their changed values.
 * It runs before the {L} code is inserted, so a log line that contains such text stays as typed.
 *
 * @param {string} value The string literal.
 * @param {string} characterName The name of the current character.
 * @param {number} duration The duration in seconds.
 * @param {Record<string, string>} groups The named groups dictionary.
 * @returns {string} The string with the modified short codes replaced.
 */
function parseShortCodeModifiersToLiteral( value, characterName, duration, groups ) {
    return value.replace( shortCodeModifierPattern, ( token, code, modifierText ) => {
        code = code.toUpperCase();
        let plainValue;
        if ( code === 'C' ) {
            plainValue = characterName;
        } else if ( code === 'TS' ) {
            plainValue = getDurationLabel( duration );
        } else if ( groups && code in groups ) {
            plainValue = groups[ code ];
        } else {
            // The group is not in this match, so the code stays as typed.
            return token;
        }

        return applyShortCodeModifiers( plainValue === undefined || plainValue === null ? '' : String( plainValue ), modifierText );
    } );
}










/**
 * Replaces variables that have modifiers, like ${Target.upper}, with their changed values.  Call
 * it after the plain names, so a variable whose full name is "Target.upper" wins.
 *
 * @param {string} value The string literal.
 * @param {( name: string ) => any} getPlainValue Gives the value of a name, or undefined if the
 *        name has no value.
 * @returns {string} The string with the modified variables replaced.
 */
function parseVariableModifiersToLiteral( value, getPlainValue ) {
    // Most texts have no variable with a modifier, so they skip the pattern.
    if ( !value || value.indexOf( '.' ) === -1 || value.indexOf( '${' ) === -1 ) {
        return value;
    }

    return value.replace( variableModifierPattern, ( token, name, modifierText ) => {
        const plainValue = getPlainValue( name );
        if ( plainValue === undefined || plainValue === null ) {
            return token;
        }

        return applyShortCodeModifiers( String( plainValue ), modifierText );
    } );
}










/**
 * Transforms the given string so that the matched short code values are rendered into the string.
 * 
 * @param {string} value The string literal.
 * @param {string} characterName The name of the current character.
 * @param {number} duration The duration in seconds.
 * @param {Record<string, string>} groups The named groups dictionary.
 * @param {string} logEntry The whole log line without its timestamp, for the {L} short code. Not
 *        just the part the pattern matched; that part is ${0}.
 * @param {string | undefined} logTime The HH:mm:ss time of the log line, for the {LOGTIME} short
 *        code. Without it, the current local time is used.
 */
function parseShortCodeValuesToLiteral( value, characterName, duration, groups, logEntry, logTime ) {
    if ( value ) {
        // A dot is needed for a modifier, so most texts skip this step.
        if ( value.indexOf( '.' ) !== -1 ) {
            value = parseShortCodeModifiersToLiteral( value, characterName, duration, groups );
        }
        value = value.replace( /{TS}/gi, getDurationLabel( duration ) );
        value = value.replace( /{C}/gi, characterName );
        // Before {L}, so a "{LOGTIME}" typed inside the log line stays as typed.
        value = value.replace( /{LOGTIME}/gi, () => logTime ?? getCurrentClockTime() );
        // A function replacer keeps "$&", "$1" and "$$" in the line as typed.
        value = value.replace( /{L}/gi, () => logEntry );
        // value = value.replace( /{COUNTER}/gi, counterValue ); // These will have to be converted if pulled from gina.  A single trigger could have multiple counters which necessitates that the counter name be used in nag format: +{CounterName}
        if ( groups ) {
            for ( let key of Object.keys( groups ) ) {
                if ( key.match( /^[N|S][0-9]{0,}$/gi ) ) {
                    let rgx = new RegExp( `{${key}}`, 'gi' );
                    value = value.replace( rgx, () => groups[ key ] );
                }
            }
        }
    }

    return value;
}










// TODO: Why is this commented out?
// /**
//  * Transforms the given string so that the matched short code values are rendered into the string.
//  * 
//  * @param {string} value The string literal.
//  * @param {string} characterName The name of the current character.
//  * @param {number} counterValue The counter value.
//  * @param {number} duration The duration in seconds.
//  * @param {string[]} nValues Matched {N#} values, having {N} # == 0.
//  * @param {string[]} sValues Matched {S#} values, having {S} # == 0.
//  */
// function parseShortCodeValuesToLiteral( value, characterName, counterValue, duration, nValues, sValues ) {
//     if ( value ) {
//         value = value.replace( /{TS}/gi, getDurationLabel( duration ) );
//         value = value.replace( /{C}/gi, characterName );
//         value = value.replace( /{COUNTER}/gi, counterValue );
//         nValues?.forEach( n, i => {
//             let rgx = new RegExp( `{N${i == 0 ? '0{0,1}' : i}}`, 'gi' );
//             value = value.replace( rgx, n );
//         } );
//         sValues?.forEach( s, i => {
//             let rgx = new RegExp( `{S${i == 0 ? '0{0,1}' : i}}`, 'gi' );
//             value = value.replace( rgx, n );
//         } );
//     }
// }










/**
 * Returns the given duration as a human readable number.
 * 
 * @example
 *  123 => '2m 3s'
 * 
 * @param {number} seconds The duration in seconds.
 */
function getDurationLabel( seconds ) {

    if ( seconds > 0 ) {
        let hours = Math.floor( seconds / 3600 );
        let mins = Math.floor( ( seconds % 3600 ) / 60 );
        let secs = seconds % 60; // Simplified from 'seconds % 3600 % 60' (mathematically equivalent, but cleaner)

        let label = '';

        if ( hours > 0 ) {
            label += `${hours}h `;
        }
        if ( mins > 0 ) {
            label += `${mins}m `;
        }
        if ( secs > 0 ) {
            label += `${secs}s `;
        }

        return label;

    } else if (seconds) {
        return `${seconds}s`;

    } else {
        return 'unknown';
    }

}










/**
 * Returns the number of seconds in the given duration label.
 * 
 * @example
 *  '1m 2s' => 62
 * 
 * @param {string} label The duration label.
 */
function getDurationFromLabel( label ) {
    if ( label ) {
        let matches = [ ...label.matchAll( /(?<hours>[0-9]+(?:\.[0-9]+)?)\s*h|(?<minutes>[0-9]+(?:\.[0-9]+)?)\s*m|(?<seconds>[0-9]+(?:\.[0-9]+)?)\s*s/gi ) ];
        if ( matches?.length > 0 ) {
            let duration = 0;

            matches.forEach( m => {
                if ( m.groups.hours ) {
                    duration += parseFloat( m.groups.hours ) * 3600;
                } else if ( m.groups.minutes ) {
                    duration += parseFloat( m.groups.minutes ) * 60;
                } else if ( m.groups.seconds ) {
                    duration += parseFloat( m.groups.seconds );
                }
            } );

            return duration;
        }
        // Fixed: Wrap hours and its colon together in optional group to prevent mismatching.
        // Before:   (?<hours>[0-9]+)?:?  would match '9' as hours in '90:00' (treating '0' as the optional colon)
        // After: (?:(?<hours>[0-9]+):)?  requires the colon to be present with hours, so '90:00' correctly matches as MM:SS
        let milMatches = /(?:(?<hours>[0-9]+):)?(?<minutes>[0-9]+):(?<seconds>[0-9]+)/gi.exec( label );
        if ( milMatches?.length > 0 ) {
            let duration = 0;
            
            if ( milMatches.groups.hours ) {
                duration += parseInt( milMatches.groups.hours ) * 3600;
            }
            if ( milMatches.groups.minutes ) {
                duration += parseInt( milMatches.groups.minutes ) * 60;
            }
            if ( milMatches.groups.seconds ) {
                duration += parseInt( milMatches.groups.seconds );
            }

            return duration;
        }
    }

    return parseFloat( label );
}










/**
 * Replaces {C} and ${Character} with the character name, the way the regex
 * compiler does.  The trigger prefilter calls this too, so the literals it reads
 * are the text the compiler builds.  The name goes in as raw text (no escaping),
 * and the replacement is a plain string, so both sides stay byte for byte equal.
 * An empty or missing name is substituted as it always was (nothing, or the text
 * null), because the compiler must build the same regex as before.
 *
 * @example
 *      {C} is hit with a silk => Soandso is hit with a silk
 *
 * @param {string} value The phrase.
 * @param {string} characterName The current character's name.
 * @returns {string} The phrase with the name filled in.
 */
function fillCharacterName( value, characterName ) {
    return value.replace( /{C}/gi, characterName ).replace( /\${Character}/gi, characterName );
}










/**
 * Parses the given string and converts shortcodes into proper regular expressions or simple text.
 * 
 * @example
 *      {S2} => (?<S2>.+?)
 *      {C} => Eryndhel
 * 
 * @param {string} value The phrase to search.
 * @param {string} characterName The current character's name.
 * @returns 
 */
function parseShortCodesToRegex( value, characterName ) {
    // Keep these patterns in sync with src/app/utilities/regex-highlighter.utilities.ts.

    if ( value ) {
        // {LN} => list name
        // https://regex101.com/r/BpKeMw/1
        value = value.replace( /{LN}/gi, `(?<nag_listname>.+?)` );

        // {TS} => timer duration (hours, minutes, seconds, or time formats)
        // https://regex101.com/r/rsx53o/1
        // Linearized: (?<timerDuration>(?:\b[0-9]+:[0-9]+(?::[0-9]+)?\b|\b[0-9]+(?:\.[0-9]+)?\s*(?:(?:h(?:ou)?r|min(?:ute)?|sec(?:ond)?)(?:[(]s[)]|s)?|[hms])(?![A-Za-z])(?:\s*[0-9]+(?:\.[0-9]+)?\s*(?:(?:h(?:ou)?r|min(?:ute)?|sec(?:ond)?)(?:[(]s[)]|s)?|[hms])(?![A-Za-z]))*(?:\s*[0-9]+(?:\.[0-9]+)?\b)?|\b[0-9]+(?:\.[0-9]+)?\b))
        // Order of alternation matters here. 1) Time format. 2) Unit based. 3) Plain number.
        // Matches timer durations in these formats:
        //  - HH:MM(:SS) with 1+ digits per unit, e.g. "1:23", "12:34:56"
        //  - Unit-based: "<num><unit>" with optional decimals, spaces, repeats
        //      e.g. "5h", "10 min", "2.5hours", "1min(s) 30s", "2h30m"
        //  - Supports plural "s" or "(s)" for hours/minutes/seconds
        //  - Single-letter units h/m/s (not pluralized)
        //  - Plain numbers allowed, e.g. "120", for seconds. Optional decimals.
        const UNIT_PATTERN = 
            '(?:' +
                '(?:h(?:ou)?r|min(?:ute)?|sec(?:ond)?)' + // hr, hour | min, minute | sec, second
                '(?:[(]s[)]|s)?' + // character classes for parenthesis, avoid double escaping, that is just a source for errors 
            '|' +
                '[hms]' + // single char units can not be pluralized. Checked separately.
            ')' +
            '(?![A-Za-z])'; // Not followed by a letter, so "19 more" isn't read as "19 m" but "1h30m" still works.

        value = value.replace(
            /{TS}/i,
            '(?<timerDuration>' +
                '(?:' +
                    
                    // HH:MM:SS or MM:SS format, open for 1+ digit per unit, as the parser accepts that.
                    '\\b' +
                    '[0-9]+' +
                    ':' +
                    '[0-9]+' +
                    '(?:' +
                        ':' +
                        '[0-9]+' +
                    ')?' +
                    '\\b' +
                    
                '|' +
                    
                    // Unit-based formats
                    '\\b' +
                    '[0-9]+' +
                    '(?:' +
                        '\\.' +
                        '[0-9]+' +
                    ')?' +
                    '\\s*' +
                    UNIT_PATTERN +
                    '(?:' + 
                        '\\s*' +
                        '[0-9]+' +
                        '(?:' +
                            '\\.' +
                            '[0-9]+' +
                        ')?' +
                        '\\s*' +
                        UNIT_PATTERN +
                    ')*' +  // '*' repeat instead of {,2} allows for some fun styling: Mike tells the guild, 'Timer: 1m 2m 3m 4m ten minute break'
                    // A trailing number without a unit, e.g. "1h30". These matched before
                    // this pattern was rewritten; the number is ignored when the
                    // duration is calculated, as it was then.
                    '(?:' +
                        '\\s*' +
                        '[0-9]+' +
                        '(?:' +
                            '\\.' +
                            '[0-9]+' +
                        ')?' +
                        '\\b' +
                    ')?' +
                    
                '|' +
                    
                    // Plain numbers
                    '\\b' +
                    '[0-9]+' +
                    '(?:' +
                        '\\.' +
                        '[0-9]+' +
                    ')?' +
                    '\\b' +
                    
                ')' +
            ')'
        );


        // {C} and ${Character} => current character name
        value = fillCharacterName( value, characterName );

        // {S}, {S1}, {S2}, etc. => lazy captures
        // https://regex101.com/r/k4eq0f/1
        value = value.replace( /{S([0-9]*?)}/gi, '(?<S$1>.+?)' );

        // {N}, {N1}, {N2}, etc. => greedy numeric captures
        value = value.replace( /{N([0-9]*?)}/gi, '(?<N$1>[0-9]+)' );

        /*
        // We may add this in the future, just not sure how to accomplish this.  WE use counter names instead of just {COUNTER} however.
        value = value.replace( /{COUNTER}/gi, '' );
        */
    }

    return value;
}










/**
 * Updates the given phrase, replacing matching list values with the list 
 * values by 1-based index.
 * 
 * @description https://regex101.com/r/jsiqH1/1
 * 
 * @param {string} value The phrase to search.
 * @param {string[] | undefined} list The list of values to search for.
 * @param {string} myCharacterName The name of the current character.
 */
function parseListCodesToLiteral( value, list, myCharacterName ) {

    if ( list != undefined ) {
        let listMatches = [ ...value.matchAll( /{L([0-9]*?)}/gi ) ];

        if ( listMatches?.length > 0 ) {
            for ( let i = listMatches.length - 1; i >= 0; i-- ) {
                let valueIndex = +listMatches[ i ][ 1 ] - 1;
                let strIndex = listMatches[ i ].index;
                let length = listMatches[ i ].length + 2;
                var v = list[ valueIndex ] ?? '';

                if ( v.toLowerCase() == myCharacterName.toLowerCase() ) {
                    v = `(?:y|Y)(?:o|O)(?:u|U)`;
                }

                value = value.substring( 0, strIndex ) + ( v ) + value.substring( strIndex + length );
            }
        }
    }
    
    return value;
}

/**
 * Parses the given phrase and converts any list codes into proper regex conditionals.  If a conversion occurs, a list of validation functions will be included in the result.
 * 
 * @returns {LConditionalModel} Returns an VConditionalModel object.
 * 
 * @param {string} value The phrase to search.
 */
function parseListCodesToRegexConditionals( value ) {
    /** @type {LConditionalModel} */
    const output = {
        value: value,
        operations: [],
    };

    let listMatches = [ ...value.matchAll( /{L([0-9]*?)}/gi ) ];

    if ( listMatches?.length > 0 ) {
        for ( let i = listMatches.length - 1; i >= 0; i-- ) {
            // let valueIndex = +listMatches[ i ][ 1 ] - 1;
            // let strIndex = listMatches[ i ].index;
            // let length = listMatches[ i ].length + 2;
            // var v = list[ valueIndex ] ?? '';

            // if ( v.toLowerCase() == myCharacterName.toLowerCase() ) {
            //     v = `(?:y|Y)(?:o|O)(?:u|U)`;
            // }

            // value = value.substring( 0, strIndex ) + ( v ) + value.substring( strIndex + length );

            /** @type {LConditionalOperationModel} */
            const lConditional = {};

            lConditional.index = +listMatches[ i ][ 1 ] - 1;
            lConditional.name = 'nag_' + nagId();

            const captureGroupRgx = `(?<${lConditional.name}>.+?)`;
            output.value = value.replace( RegExp( `{L${lConditional.index + 1}}`, 'g' ), captureGroupRgx );

            lConditional.validatorFn = ( match, list, myCharacterName ) => {
                if ( match?.groups[ lConditional.name ] ) {
                    const value = list[ lConditional.index ];
                    // If the value is the same as the character name, we want to match it as a "you" value.
                    if ( value.toLowerCase() == myCharacterName.toLowerCase() ) {
                        if ( compare( match.groups[ lConditional.name ], 'you', false ) ) {
                            // Update the match group, adding a value for the key.
                            match.groups[ 'L' + ( lConditional.index + 1 ) ] = 'you';
                            return true;
                        }
                    } else if ( value != null ) {
                        // Otherwise, we want to compare the value to the match.
                        if ( compare( match.groups[ lConditional.name ], value ) ) {
                            // Update the match group, adding a value for the key.
                            match.groups[ 'L' + ( lConditional.index + 1 ) ] = value;
                            return true;
                        }
                    }
                }
                return false;
            };
                
            output.operations.push( lConditional );
        }
    }

    return output;
}










/**
 * Parses the given phrase and converts any conditional n values into proper regular expressions.  If a conversion occurs, a list of validation functions will be included in the result.
 * 
 * @returns {NConditionalModel | undefined} 
 * 
 * @param {string} value The phrase to search.
 */
function parseNConditionalCodesToRegex( value ) {
    if ( isNullOrWhitespace( value ) ) {
        return undefined;
    }
    
    // Functional matches:
    // {N>=9000} => (?<N>[0-9]+?), with a validation function.

    /** @type {NConditionalModel} */
    let output = {};
    let ginaMatches = [ ...value.matchAll( /{N([0-9]*?)(>|>=|<|<=|=|!=)([0-9]*?)}/gi ) ];

    if ( ginaMatches?.length > 0 ) {
        output.value = value.replace( /{N([0-9]*?)(>|>=|<|<=|=|!=)([0-9]*?)}/gi, '(?<N$1>-?[0-9]+)' );
        output.operations = [];
        ginaMatches.forEach( m => {
            let operator = m[ 2 ];
            let opVal = +m[ 3 ];
            /** @type {NConditionalOperationModel} */
            let operation = {
                nIndex: +m[ 1 ] > 0 ? +m[ 1 ] : undefined,
                validateFns: [],
            };

            if ( operator === '>' ) {
                operation.validateFns.push( ( nValue ) => {
                    return nValue > opVal;
                } );
            } else if ( operator === '>=' ) {
                operation.validateFns.push( ( nValue ) => {
                    return nValue >= opVal;
                } );
            } else if ( operator === '<' ) {
                operation.validateFns.push( ( nValue ) => {
                    return nValue < opVal;
                } );
            } else if ( operator === '<=' ) {
                operation.validateFns.push( ( nValue ) => {
                    return nValue <= opVal;
                } );
            } else if ( operator === '=' ) {
                operation.validateFns.push( ( nValue ) => {
                    return nValue == opVal;
                } );
            } else if ( operator === '!=' ) {
                operation.validateFns.push( ( nValue ) => {
                    return nValue != opVal;
                } );
            }

            output.operations.push( operation );
        } );
        return output;
    }

    let nagMatches = [ ...value.matchAll( /{N([0-9]*?)(\[|\()(.*?),(.*?)(\]|\))}/gi ) ];
    
    if ( nagMatches?.length > 0 ) {
        output.value = value.replace( /{N([0-9]*?)(\[|\()(.*?),(.*?)(\]|\))}/gi, '(?<N$1>-?[0-9]+)' );
        output.operations = [];
        nagMatches.forEach( m => {
            let nIndex = +m[ 1 ];
            let leftHandeOp = m[ 2 ];
            let opVal1 = m[ 3 ].match( /[A-z]+/ ) || m[ 3 ] === '' ? undefined : +m[ 3 ];
            let opVal2 = m[ 4 ].match( /[A-z]+/ ) || m[ 4 ] === '' ? undefined : +m[ 4 ];
            let rightHandeOp = m[ 5 ];

            /** @type {NConditionalOperationModel} */
            let operation = {
                nIndex: nIndex > 0 ? nIndex : undefined,
                validateFns: [],
            };

            if ( leftHandeOp === '[' ) {
                operation.validateFns.push( ( nValue ) => {
                    return opVal1 === undefined || nValue >= opVal1;
                } );
            } else if ( leftHandeOp === '(' ) {
                operation.validateFns.push( ( nValue ) => {
                    return opVal1 === undefined || nValue > opVal1;
                } );
            }

            if ( rightHandeOp === ']' ) {
                operation.validateFns.push( ( nValue ) => {
                    return opVal2 === undefined || nValue <= opVal2;
                } );
            } else if ( rightHandeOp === ')' ) {
                operation.validateFns.push( ( nValue ) => {
                    return opVal2 === undefined || nValue < opVal2;
                } );
            }

            output.operations.push( operation );
        } );
        return output;
    }

    return undefined;
}










// greater than: https://regex101.com/r/cs0xI3/1
// less than: https://regex101.com/r/pWPL4Y/1, https://regex101.com/r/pWPL4Y/2 

/**
 * Returns a regular expression to evaluate numbers greater than the given value.
 * 
 * @param {string} nval The value.
 */
function _getGreaterThanRegex( nval ) {
    let rgx = '';
    if ( nval?.length > 0 ) {
        let len = nval.length;
        rgx = `\\d{${len + 1},}`;
        for ( let i = 0; i < len; i++ ) {
            let str = nval.substring( 0, i );
            let block = `[${+nval[ i ] + 1}-9]`;
            let remain = len - i - 1;
            if ( remain > 0 ) {
                block += '\\d';
                block += `{${remain},${remain}}`;
            }
            rgx = rgx + '|' + str + block;
        }
    }
    return rgx;
}










/**
 * Returns a regular express to evaluate numbers less than the given value.
 * 
 * @param {string} nval The value.
 */
function _getLessThanRegex( nval ) {
    let rgx = '';
    if ( nval?.length > 1 ) {
        let len = nval.length;
        rgx = `[0-9]{1,${len - 1}}|`;
        for ( let i = 0; i < len - 1; i++ ) {
            rgx += `[0-${nval[ i ]}]`;
        }
        rgx += `[0-${+( nval[ len - 1 ] ) - 1}]`;
    } else if ( nval?.length === 1 ) {
        rgx = `[0-${+nval - 1}]`;
    }
    return rgx;
}










let StringUtilities = {
    format: format,
    isNullOrWhitespace: isNullOrWhitespace,
    parseStoredVariablesToRegex: parseStoredVariablesToRegex,
    parseStoredVariablesToRegexConditional: parseStoredVariablesToRegexConditional,
    insertStoredVariableValues: insertStoredVariableValues,
    getSequentialGroupsVersionKey: getSequentialGroupsVersionKey,
    insertSequentialGroupValues: insertSequentialGroupValues,
    parseStoredVariablesToLiteral: parseStoredVariablesToLiteral,
    parseStoredVariablesToLiteralArray: parseStoredVariablesToLiteralArray,
    getStoredVariableNames: getStoredVariableNames,
    maximumStoredVariableLiteralCount: maximumStoredVariableLiteralCount,
    parseConditionResultsToLiteral: parseConditionResultsToLiteral,
    parseMatchesToLiteral: parseMatchesToLiteral,
    parseCountersToLiteral: parseCountersToLiteral,
    parseSequentialGroups: parseSequentialGroups,
    parsePhoneticTransformsToLiteral: parsePhoneticTransformsToLiteral,
    parseShortCodeValuesToLiteral: parseShortCodeValuesToLiteral,
    setShortCodeNumberLocale: setShortCodeNumberLocale,
    getEscapedString: getEscapedString,
    parseShortCodesToRegex: parseShortCodesToRegex,
    fillCharacterName: fillCharacterName,
    parseListCodesToLiteral: parseListCodesToLiteral,
    parseSequentialGroupsToRegexConditionals: parseSequentialGroupsToRegexConditionals,
    parseListCodesToRegexConditionals: parseListCodesToRegexConditionals,
    parseNConditionalCodesToRegex: parseNConditionalCodesToRegex,
    getDurationFromLabel: getDurationFromLabel,
    compare: compare,
    parseDictionaryKeys: parseDictionaryKeys,
};

module.exports = StringUtilities;

// \${(.[^}]*)}     Your ${SpellBeingCast} spell is interrupted.
//                      Full match	47-63	{SpellBeingCast}
//                      Group 1.	n/a	SpellBeingCast
// \${SpellBeingCast}
// `{${storedVariables[matches[1]]}}`
