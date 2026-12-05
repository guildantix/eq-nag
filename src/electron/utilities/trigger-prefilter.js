// Trigger prefilter: answers only "this trigger can't match this log line".
//
// Every phrase gives one required literal (or a few, one per top-level
// alternative of a regex).  A phrase whose literal isn't in the line can't
// match it, so its trigger doesn't need to run.  Anything that can't be
// reduced to a literal for sure is never filtered out: a candidate list may
// have extra triggers but must never miss one.
//
// Literals are compared in lower case and cut to maxLiteralLength characters
// (a prefix of a required literal is also required).  A literal that directly
// follows a leading ^ must start the line, so it is looked up in a prefix trie
// that is walked once per line instead of in the automaton.

const minRegexLiteralLength = 3;
const maxLiteralLength = 32;
// An anchored literal this long is picked over a longer one elsewhere in the phrase.
const anchoredPreferredLength = 8;
// Matches a numeric quantifier such as {2} or {0,3} at the sticky position, but
// not a shortcode such as {C}.  Example phrase: ^You gain (\d+) exp{2,4}\.$
const braceQuantifier = /\{(\d+)(?:,\d*)?\}/y;
// The only letter escapes that take no arguments.  Every other letter or digit escape
// (\x, \u, \c, \k, \p, \1, ...) can read characters after it, and without the u flag
// its meaning depends on them, so the phrase is never filtered.
const argumentFreeEscape = /[dDwWsSbBnrtfv]/;
// Matches a shortcode such as {C}, {N1}, {N>5} or {N(1,5)} at the sticky position.
const braceShortcode = /\{[A-Za-z][^{}|]*\}/y;

/**
 * Returns the literal a plain phrase needs in the log line, in lower case, or
 * null if the phrase can't be filtered (empty, or uses stored variables).
 *
 * @param {string} phrase The phrase.
 * @returns {string|null}
 */
function extractPlainLiteral( phrase ) {
    if ( typeof phrase !== 'string' || phrase.length === 0 || phrase.includes( '${' ) ) {
        return null;
    }

    return phrase.toLowerCase().slice( 0, maxLiteralLength );
}










/**
 * Returns the index after the group that starts at the given index, or -1 if
 * it isn't closed.
 *
 * @param {string} source The regex source.
 * @param {number} start The index of the opening parenthesis.
 * @returns {number} The index after the closing parenthesis, or -1.
 */
function skipGroup( source, start ) {
    let depth = 0;
    let position = start;

    while ( position < source.length ) {
        const character = source[ position ];

        if ( character === '\\' ) {
            position += 2;
        } else if ( character === '[' ) {
            position = skipClass( source, position );
            if ( position < 0 ) {
                return -1;
            }
        } else if ( character === '(' ) {
            depth++;
            position++;
        } else if ( character === ')' ) {
            depth--;
            position++;
            if ( depth === 0 ) {
                return position;
            }
        } else {
            position++;
        }
    }

    return -1;
}










/**
 * Returns the index after the character class that starts at the given index,
 * or -1 if it isn't closed.
 *
 * @param {string} source The regex source.
 * @param {number} start The index of the opening bracket.
 * @returns {number} The index after the closing bracket, or -1.
 */
function skipClass( source, start ) {
    let position = start + 1;

    if ( source[ position ] === '^' ) {
        position++;
    }

    while ( position < source.length ) {
        if ( source[ position ] === '\\' ) {
            position += 2;
        } else if ( source[ position ] === ']' ) {
            return position + 1;
        } else {
            position++;
        }
    }

    return -1;
}










/**
 * Picks what one top-level alternative of a regex phrase needs in the line.
 * A literal at the very start of the line (after a leading caret) is only a
 * candidate when it is a prefix of the line, which removes the candidates a
 * name or phrase in the middle of a sentence would add.  It wins when it is
 * the longest run, long enough on its own, or at least half as long as the
 * longest run elsewhere; otherwise the longer run elsewhere is more selective.
 *
 * @param {string} anchoredRun The literal that starts the alternative after a caret, or ''.
 * @param {string} floatingRun The longest literal that isn't anchored, or ''.
 * @returns {{literal: string, anchored: boolean}|null} The choice, or null if both are too short.
 */
function chooseBranchLiteral( anchoredRun, floatingRun ) {
    const isAnchoredUsable = anchoredRun.length >= minRegexLiteralLength;
    const isFloatingUsable = floatingRun.length >= minRegexLiteralLength;

    if ( isAnchoredUsable ) {
        const isAnchoredPreferred = !isFloatingUsable ||
            anchoredRun.length >= floatingRun.length ||
            anchoredRun.length >= anchoredPreferredLength ||
            anchoredRun.length * 2 >= floatingRun.length;

        if ( isAnchoredPreferred ) {
            return { literal: anchoredRun.slice( 0, maxLiteralLength ).toLowerCase(), anchored: true };
        }
    }

    if ( isFloatingUsable ) {
        return { literal: floatingRun.slice( 0, maxLiteralLength ).toLowerCase(), anchored: false };
    }

    return null;
}










/**
 * Returns what each top-level alternative of a regex phrase needs in the line,
 * in lower case, or null if any alternative has no usable literal (or the source
 * can't be scanned), in which case the phrase can't be filtered.  Only literal
 * text that every match must contain is used: shortcodes, groups, classes,
 * anchors, optional characters and non-ASCII characters all end a literal.  An
 * alternative counts as anchored only when a caret is its first character and a
 * literal follows it directly, so the literal must start the line.
 *
 * @example
 *      ^Soandso is hit with a silk => { literal: 'soandso is hit with a silk', anchored: true }
 *
 * @param {string} source The phrase, after the character name was filled in.
 * @returns {{literal: string, anchored: boolean}[]|null}
 */
function extractRegexEntries( source ) {
    if ( typeof source !== 'string' || source.length === 0 ) {
        return null;
    }










    /** @type {{literal: string, anchored: boolean}[]} */
    const entries = [];
    let bestLiteral = '';
    let anchoredRun = '';
    let run = '';
    let isRunAnchored = false;
    let isCaretPending = false;
    let branchStart = 0;
    let atBranchStart = true;
    let position = 0;

    const endCurrentRun = () => {
        if ( isRunAnchored ) {
            anchoredRun = run;
        } else if ( run.length > bestLiteral.length ) {
            bestLiteral = run;
        }
        run = '';
        isRunAnchored = false;
    };

    const finishBranch = () => {
        endCurrentRun();
        const choice = chooseBranchLiteral( anchoredRun, bestLiteral );
        anchoredRun = '';
        bestLiteral = '';
        return choice;
    };

    while ( position < source.length ) {
        const character = source[ position ];

        if ( character === '|' ) {
            const choice = finishBranch();
            if ( choice === null ) {
                return null;
            }
            entries.push( choice );
            atBranchStart = true;
            isCaretPending = false;
            position++;
            branchStart = position;
            continue;
        }

        if ( character === '{' ) {
            // A shortcode such as {C} is skipped.  Any other brace group, for example
            // {foo|bar}, can't be read for sure, so the phrase always runs.  A numeric
            // quantifier never gets here: it is taken together with its atom below.
            braceShortcode.lastIndex = position;
            const match = braceShortcode.exec( source );
            endCurrentRun();
            atBranchStart = false;
            isCaretPending = false;
            if ( match ) {
                position += match[ 0 ].length;
            } else if ( source.indexOf( '}', position ) < 0 ) {
                // Never closed, so it is plain text in a regex.
                position++;
            } else {
                return null;
            }
            continue;
        }

        if ( character === '*' || character === '+' || character === '?' ) {
            if ( atBranchStart ) {
                return null;
            }
            endCurrentRun();
            isCaretPending = false;
            position++;
            continue;
        }

        if ( character === ')' ) {
            return null;
        }










        /** @type {string|null} */
        let literal = null;
        let next = position + 1;

        if ( character === '\\' ) {
            if ( position + 1 >= source.length ) {
                return null;
            }
            const escaped = source[ position + 1 ];
            next = position + 2;
            if ( /[A-Za-z0-9]/.test( escaped ) ) {
                if ( !argumentFreeEscape.test( escaped ) ) {
                    return null;
                }
            } else if ( escaped.charCodeAt( 0 ) < 128 ) {
                literal = escaped;
            }
        } else if ( character === '(' ) {
            next = skipGroup( source, position );
            if ( next < 0 ) {
                return null;
            }
        } else if ( character === '[' ) {
            next = skipClass( source, position );
            if ( next < 0 ) {
                return null;
            }
        } else if ( character.charCodeAt( 0 ) < 128 && !'^$.]}'.includes( character ) ) {
            literal = character;
        }

        atBranchStart = false;
        // Only the atom right after a leading caret can start an anchored run.
        const isRightAfterCaret = isCaretPending;
        isCaretPending = false;

        // Take the quantifier that follows the atom, if any.
        let quantifier = null;
        const quantifierCharacter = source[ next ];
        if ( quantifierCharacter === '*' || quantifierCharacter === '+' || quantifierCharacter === '?' ) {
            quantifier = quantifierCharacter;
            next++;
            if ( source[ next ] === '?' ) {
                next++;
            }
            if ( source[ next ] === '*' || source[ next ] === '+' || source[ next ] === '?' ) {
                return null;
            }
        } else if ( quantifierCharacter === '{' ) {
            // A numeric quantifier; other braces are shortcodes, which the main loop skips.
            braceQuantifier.lastIndex = next;
            const match = braceQuantifier.exec( source );
            if ( match ) {
                quantifier = +match[ 1 ] === 0 ? '*' : '+';
                next += match[ 0 ].length;
                if ( source[ next ] === '?' ) {
                    next++;
                }
            }
        }

        // A caret that begins the alternative and isn't quantified is the line start.
        if ( character === '^' && position === branchStart && quantifier === null ) {
            isCaretPending = true;
        }

        if ( literal === null ) {
            endCurrentRun();
        } else if ( quantifier === '*' || quantifier === '?' ) {
            endCurrentRun();
        } else if ( quantifier === '+' ) {
            isRunAnchored = isRunAnchored || ( run.length === 0 && isRightAfterCaret );
            run += literal;
            endCurrentRun();
        } else {
            isRunAnchored = isRunAnchored || ( run.length === 0 && isRightAfterCaret );
            run += literal;
        }

        position = next;
    }

    const lastChoice = finishBranch();
    if ( lastChoice === null ) {
        return null;
    }
    entries.push( lastChoice );

    return entries;
}










/**
 * Returns one required literal per top-level alternative of a regex phrase, in
 * lower case, or null if the phrase can't be filtered.  Same as
 * extractRegexEntries without the anchor flag.
 *
 * @param {string} source The phrase, after the character name was filled in.
 * @returns {string[]|null}
 */
function extractRegexLiterals( source ) {
    const entries = extractRegexEntries( source );

    return entries === null ? null : entries.map( entry => entry.literal );
}










/**
 * Builds the lookup a trie needs to step through it: nodes with one child keep
 * a char code and a target (16 bytes), only branching nodes keep a Map.
 *
 * @param {Map<number, number>[]} children The children of each node, by char code.
 * @returns {{step: ( node: number, code: number ) => number}} The compact trie; step returns
 *     the child of a node for a char code, or -1.
 */
function compactTrie( children ) {
    const count = children.length;
    // singleChar: -1 no children, -2 branching, else the code of the only child.
    const singleChar = new Int32Array( count ).fill( -1 );
    const singleNext = new Int32Array( count );
    /** @type {(Map<number, number>|undefined)[]} */
    const branches = new Array( count );

    for ( let nodeIndex = 0; nodeIndex < count; nodeIndex++ ) {
        const childNodes = children[ nodeIndex ];
        if ( childNodes.size === 1 ) {
            const [ code, next ] = childNodes.entries().next().value;
            singleChar[ nodeIndex ] = code;
            singleNext[ nodeIndex ] = next;
        } else if ( childNodes.size > 1 ) {
            singleChar[ nodeIndex ] = -2;
            branches[ nodeIndex ] = childNodes;
        }
    }

    const step = ( node, code ) => {
        const singleChildCode = singleChar[ node ];
        if ( singleChildCode === code ) {
            return singleNext[ node ];
        }
        if ( singleChildCode === -2 ) {
            const next = branches[ node ].get( code );
            if ( next !== undefined ) {
                return next;
            }
        }
        return -1;
    };

    return { step };
}










/**
 * Builds a prefix trie over literals that must start the line.  It has no
 * failure links: a line is walked once from the root, for at most
 * maxLiteralLength characters, and every literal passed on the way is a prefix.
 *
 * @param {{literal: string, key: number}[]} entries The anchored literals, each with the
 *     key to mark when it's found.
 * @returns {{
 *     nodeCount: number,
 *     candidates: ( lowerLine: string, marks: {[key: number]: number}, stamp: number ) => void
 * }} The trie.
 */
function buildPrefixTrie( entries ) {
    /** @type {Map<number, number>[]} */
    const children = [ new Map() ];
    /** @type {(number[]|undefined)[]} */
    const keysAt = [ undefined ];

    entries.forEach( entry => {
        let node = 0;
        for ( let characterIndex = 0; characterIndex < entry.literal.length; characterIndex++ ) {
            const code = entry.literal.charCodeAt( characterIndex );
            let child = children[ node ].get( code );
            if ( child === undefined ) {
                child = children.length;
                children.push( new Map() );
                keysAt.push( undefined );
                children[ node ].set( code, child );
            }
            node = child;
        }

        ( keysAt[ node ] ??= [] ).push( entry.key );
    } );

    const count = children.length;
    const { step } = compactTrie( children );
    children.length = 0;

    return {
        nodeCount: count,

        /**
         * Sets marks[ key ] = stamp for every literal that is a prefix of the line.
         *
         * @param {string} lowerLine The log line, in lower case.
         * @param {{[key: number]: number}} marks The marks, indexed by key.
         * @param {number} stamp The value to mark with.
         */
        candidates( lowerLine, marks, stamp ) {
            const limit = Math.min( lowerLine.length, maxLiteralLength );
            let node = 0;

            for ( let characterIndex = 0; ; characterIndex++ ) {
                const keys = keysAt[ node ];
                if ( keys !== undefined ) {
                    for ( let keyIndex = 0; keyIndex < keys.length; keyIndex++ ) {
                        marks[ keys[ keyIndex ] ] = stamp;
                    }
                }

                if ( characterIndex >= limit ) {
                    return;
                }
                node = step( node, lowerLine.charCodeAt( characterIndex ) );
                if ( node < 0 ) {
                    return;
                }
            }
        },
    };
}










/**
 * Builds an Aho-Corasick automaton over the given literals.
 *
 * @param {{literal: string, key: number, anchored?: boolean}[]} entries The literals, each
 *     with the key to mark when it's found.  An anchored literal must be a prefix of the line
 *     and goes to a prefix trie instead.
 * @returns {{nodeCount: number, anchoredNodeCount: number, candidates: Function}} The automaton.
 */
function build( entries ) {
    // Plain trie first.
    /** @type {Map<number, number>[]} */
    const children = [ new Map() ];
    /** @type {(number[]|undefined)[]} */
    const keysAt = [ undefined ];

    const anchoredEntries = entries.filter( entry => entry.anchored && entry.literal );
    const prefixTrie = anchoredEntries.length > 0 ? buildPrefixTrie( anchoredEntries ) : null;

    entries.forEach( entry => {
        if ( !entry.literal || entry.anchored ) {
            return;
        }

        let node = 0;
        for ( let i = 0; i < entry.literal.length; i++ ) {
            const code = entry.literal.charCodeAt( i );
            let child = children[ node ].get( code );
            if ( child === undefined ) {
                child = children.length;
                children.push( new Map() );
                keysAt.push( undefined );
                children[ node ].set( code, child );
            }
            node = child;
        }

        ( keysAt[ node ] ??= [] ).push( entry.key );
    } );

    const count = children.length;
    const failureLinks = new Int32Array( count );
    const outputLinks = new Int32Array( count );

    // Single-child nodes keep one char code and one target; only branching
    // nodes get a Map.  singleChar: -1 no children, -2 branching, else the code.
    const singleChar = new Int32Array( count ).fill( -1 );
    const singleNext = new Int32Array( count );
    /** @type {(Map<number, number>|undefined)[]} */
    const branches = new Array( count );

    for ( let n = 0; n < count; n++ ) {
        const childNodes = children[ n ];
        if ( childNodes.size === 1 ) {
            const [ code, next ] = childNodes.entries().next().value;
            singleChar[ n ] = code;
            singleNext[ n ] = next;
        } else if ( childNodes.size > 1 ) {
            singleChar[ n ] = -2;
            branches[ n ] = childNodes;
        }
    }

    const step = ( node, code ) => {
        const singleChildCode = singleChar[ node ];
        if ( singleChildCode === code ) {
            return singleNext[ node ];
        }
        if ( singleChildCode === -2 ) {
            const next = branches[ node ].get( code );
            if ( next !== undefined ) {
                return next;
            }
        }
        return -1;
    };

    // Failure links, breadth first.
    const queue = [];
    children[ 0 ].forEach( child => queue.push( child ) );

    for ( let queueIndex = 0; queueIndex < queue.length; queueIndex++ ) {
        const node = queue[ queueIndex ];

        children[ node ].forEach( ( child, code ) => {
            let failureNode = failureLinks[ node ];
            let target = step( failureNode, code );
            while ( target < 0 && failureNode !== 0 ) {
                failureNode = failureLinks[ failureNode ];
                target = step( failureNode, code );
            }
            failureLinks[ child ] = target < 0 ? 0 : target;
            outputLinks[ child ] = keysAt[ failureLinks[ child ] ] ? failureLinks[ child ] : outputLinks[ failureLinks[ child ] ];
            queue.push( child );
        } );
    }

    children.length = 0;

    return {
        nodeCount: count,
        anchoredNodeCount: prefixTrie?.nodeCount ?? 0,

        /**
         * Sets marks[ key ] = stamp for every literal found in the line.
         *
         * @param {string} lowerLine The log line, in lower case.
         * @param {{[key: number]: number}} marks The marks, indexed by key.
         * @param {number} stamp The value to mark with.
         */
        candidates( lowerLine, marks, stamp ) {
            prefixTrie?.candidates( lowerLine, marks, stamp );

            let state = 0;

            for ( let i = 0; i < lowerLine.length; i++ ) {
                const code = lowerLine.charCodeAt( i );
                let next = step( state, code );
                while ( next < 0 && state !== 0 ) {
                    state = failureLinks[ state ];
                    next = step( state, code );
                }
                state = next < 0 ? 0 : next;

                let out = keysAt[ state ] ? state : outputLinks[ state ];
                while ( out > 0 ) {
                    const keys = keysAt[ out ];
                    for ( let k = 0; k < keys.length; k++ ) {
                        marks[ keys[ k ] ] = stamp;
                    }
                    out = outputLinks[ out ];
                }
            }
        },
    };
}

module.exports = { extractPlainLiteral, extractRegexLiterals, extractRegexEntries, build, minRegexLiteralLength, maxLiteralLength };
