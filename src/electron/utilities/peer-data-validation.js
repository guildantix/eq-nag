const path = require( 'path' );

/** Largest raw message accepted from a peer, in characters.  Real encounters are far smaller. */
const maxRawMessageLength = 2 * 1024 * 1024;

/** Longest character, server or class name accepted from a peer. */
const maxNameLength = 64;

/** Longest free-text chat message accepted from a peer. */
const maxChatMessageLength = 500;

/** Longest id (peer, encounter or chat room) accepted. */
const maxIdLength = 128;

/** Most npc names accepted in one encounter. */
const maxNpcCount = 500;

/** Most log lines accepted in one encounter. */
const maxLogLineCount = 20000;

/** Longest log line accepted.  EverQuest log lines are shorter than this. */
const maxLogLineLength = 1000;

/** Most per-target damage entries accepted in one player's stats. */
const maxDpsEntryCount = 500;

/** Most pets accepted in one damage entry. */
const maxPetCount = 50;

/** Biggest damage, healing or time value accepted. */
const maxStatNumber = 1e12;

/** The message types a peer may send; anything else is dropped. */
const messageTypes = [ 'message', 'combatStatistics', 'encounter', 'disconnect', 'handshake', 'character' ];

/**
 * Ids are plain tokens.  The service may use a GUID with braces or base64 text, so those
 * characters are allowed.  The extra rule against two dots keeps "../" tricks out.
 * Matches: abcd1234, {3F2504E0-4F89-11D3-9A0C-0305E82C3301}, Zm9v+YmFy/Zg==  Refused: ../x, a b
 */
const idPattern = /^[A-Za-z0-9_.{}+/=-]+$/;

/**
 * Names Windows does not allow as file names.
 * Matches: CON, lpt1, Com3  Refused: Soandso, CONSOLE
 */
const reservedWindowsNamePattern = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/**
 * Characters kept in a displayed name: letters, digits, space, underscore, hyphen, and the
 * backtick and apostrophe of pet names.
 * Example: "Soandso`s pet" stays as it is, "Soandso<b>" becomes "Soandsob".
 */
const displayNameRemovePattern = /[^A-Za-z0-9 _`'-]/g;

/**
 * Characters kept in a file name part: the display name set without backtick and apostrophe.
 * Example: "Soandso`s pet" becomes "Soandsos pet".
 */
const fileNameRemovePattern = /[^A-Za-z0-9 _-]/g;










/**
 * Cleans a name from a peer so it can be shown: only letters, digits, space, underscore, hyphen,
 * backtick and apostrophe stay.  A name that is empty afterwards is refused.  File names are made
 * separately with toSafeFileNamePart.
 *
 * @returns {string | undefined} The clean name, or undefined when it cannot be used.
 *
 * @param {any} value The value the peer sent.
 */
function cleanPeerName( value ) {
    if ( typeof value !== 'string' ) {
        return undefined;
    }

    // Cut first so a huge string is never run through the replace.
    const cleaned = value.substring( 0, maxNameLength * 2 ).replace( displayNameRemovePattern, '' ).trim().substring( 0, maxNameLength );

    // Names that are keys of Object.prototype (constructor, __proto__) would hit the objects
    // they index.
    if ( cleaned.length === 0 || cleaned in Object.prototype ) {
        return undefined;
    }

    return cleaned;
}










/**
 * Checks an id (peer, encounter or chat room) from a peer or the signalling server.
 *
 * @returns {string | undefined} The id, or undefined when it is not a safe id.
 *
 * @param {any} value The value received.
 */
function cleanPeerId( value ) {
    if ( typeof value !== 'string' || value.length === 0 || value.length > maxIdLength || !idPattern.test( value ) ) {
        return undefined;
    }

    // Dot segments would walk up a URL path; keys of Object.prototype would hit the objects
    // that ids index.
    if ( value.includes( '..' ) || value in Object.prototype ) {
        return undefined;
    }

    return value;
}










/**
 * Turns a number from a peer into a finite, bounded number.
 *
 * @returns {number} The number, or 0 when it is not a finite number.
 *
 * @param {any} value The value the peer sent.
 */
function cleanStatNumber( value ) {
    if ( typeof value !== 'number' || !Number.isFinite( value ) ) {
        return 0;
    }

    return Math.min( Math.max( value, 0 ), maxStatNumber );
}










/**
 * Turns a date value from a peer (JSON sends dates as text) into a Date.
 *
 * @returns {Date | undefined} The date, or undefined when it is not a valid date.
 *
 * @param {any} value The value the peer sent.
 */
function cleanPeerDate( value ) {
    if ( typeof value !== 'string' || value.length > 40 ) {
        return undefined;
    }

    const date = new Date( value );

    return Number.isNaN( date.getTime() ) ? undefined : date;
}










/**
 * Cleans a list of strings from a peer.  A value that is not an array gives an empty list.
 * Extra entries are dropped, long entries are cut, and non-text entries are skipped.
 *
 * @returns {string[]} The clean list.
 *
 * @param {any} value The value the peer sent.
 * @param {number} maxCount Most entries to keep.
 * @param {number} maxLength Longest entry to keep.
 */
function cleanStringList( value, maxCount, maxLength ) {
    const output = [];

    if ( !Array.isArray( value ) ) {
        return output;
    }

    const count = Math.min( value.length, maxCount );
    for ( let index = 0; index < count; index++ ) {
        if ( typeof value[ index ] === 'string' ) {
            output.push( value[ index ].substring( 0, maxLength ) );
        }
    }

    return output;
}










/**
 * Cleans one damage entry (also used for pets) from a peer's combat statistics.
 *
 * @returns {object} The clean entry.
 *
 * @param {any} entry The entry the peer sent.
 * @param {boolean} includePets True to keep the pets of the entry (pets do not have pets).
 */
function cleanDpsEntry( entry, includePets ) {
    const source = entry !== null && typeof entry === 'object' ? entry : {};
    const clean = {
        name: cleanPeerName( source.name ),
        npcName: typeof source.npcName === 'string' ? source.npcName.substring( 0, maxNameLength ) : undefined,
        otherPlayerName: typeof source.otherPlayerName === 'string' ? source.otherPlayerName.substring( 0, maxNameLength ) : undefined,
        class: cleanPeerName( source.class ),
        dps: cleanStatNumber( source.dps ),
        hps: cleanStatNumber( source.hps ),
        damage: cleanStatNumber( source.damage ),
        healing: cleanStatNumber( source.healing ),
        time: cleanStatNumber( source.time ),
        start: cleanPeerDate( source.start ),
        end: cleanPeerDate( source.end ),
        pets: [],
    };

    if ( includePets && Array.isArray( source.pets ) ) {
        const petCount = Math.min( source.pets.length, maxPetCount );
        for ( let index = 0; index < petCount; index++ ) {
            clean.pets.push( cleanDpsEntry( source.pets[ index ], false ) );
        }
    }

    return clean;
}










/**
 * Cleans the per-encounter statistics of a player received from a peer.
 *
 * @returns {object | undefined} The clean statistics, or undefined when they are not an object.
 *
 * @param {any} stats The statistics the peer sent.
 * @param {string} characterName The clean character name of the peer, from its handshake.
 */
function cleanPlayerEncounterStats( stats, characterName ) {
    if ( stats === null || typeof stats !== 'object' ) {
        return undefined;
    }

    const clean = {
        name: characterName,
        class: cleanPeerName( stats.class ),
        playerDpsOutgoing: [],
        playerDpsIncoming: [],
        encounterStart: cleanPeerDate( stats.encounterStart ),
        lastEncounterEvent: cleanPeerDate( stats.lastEncounterEvent ),
    };

    const listNames = [ 'playerDpsOutgoing', 'playerDpsIncoming' ];
    for ( const listName of listNames ) {
        if ( Array.isArray( stats[ listName ] ) ) {
            const entryCount = Math.min( stats[ listName ].length, maxDpsEntryCount );
            for ( let index = 0; index < entryCount; index++ ) {
                clean[ listName ].push( cleanDpsEntry( stats[ listName ][ index ], true ) );
            }
        }
    }

    return clean;
}










/**
 * Parses and cleans one raw message from a peer.  The message is validated once here, so the
 * per-line combat code never sees untrusted shapes.  The sender identity is always the peer id
 * of the connection.  The code ignores anything the message claims about who sent it.
 *
 * @returns {object | undefined} The clean message, or undefined when it must be dropped.
 *
 * @param {any} rawData The data received on the connection (text or bytes).
 * @param {string} senderPeerId The peer id the connection was set up with.
 * @param {(reason: string, details: string) => void} [reportDrop] Called when the message is
 *        dropped or cut short, with a fixed reason and the sizes involved.  Never receives
 *        message contents, so the caller can log it as it is.
 */
function parsePeerMessage( rawData, senderPeerId, reportDrop ) {
    let text = rawData;
    let details = 'unknown size';

    if ( typeof text !== 'string' ) {
        if ( rawData === null || rawData === undefined || typeof rawData.length !== 'number' ) {
            reportDrop?.( 'data is not text or bytes', details );
            return undefined;
        }

        details = `${rawData.length} characters`;

        if ( rawData.length > maxRawMessageLength ) {
            reportDrop?.( 'message over the size limit', details );
            return undefined;
        }
        text = rawData.toString();
    }

    details = `${text.length} characters`;

    if ( text.length > maxRawMessageLength ) {
        reportDrop?.( 'message over the size limit', details );
        return undefined;
    }

    let parsed;
    try {
        parsed = JSON.parse( text );
    } catch ( error ) {
        reportDrop?.( 'message is not valid JSON', details );
        return undefined;
    }

    const reportWithSize = reportDrop === undefined ? undefined : ( reason, extraDetails ) => reportDrop( reason, extraDetails ?? details );

    return cleanPeerMessage( parsed, senderPeerId, reportWithSize );
}










/**
 * Cleans an already parsed message from a peer.
 *
 * @returns {object | undefined} The clean message, or undefined when it must be dropped.
 *
 * @param {any} parsed The parsed message.
 * @param {string} senderPeerId The peer id the connection was set up with.
 * @param {(reason: string, details?: string) => void} [reportDrop] Called when the message is
 *        dropped or cut short.  Only fixed reasons and counts are passed, never contents.
 */
function cleanPeerMessage( parsed, senderPeerId, reportDrop ) {
    if ( parsed === null || typeof parsed !== 'object' || !messageTypes.includes( parsed.type ) ) {
        reportDrop?.( 'message type is missing or unknown' );
        return undefined;
    }

    const type = parsed.type;
    const payload = parsed.payload !== null && typeof parsed.payload === 'object' ? parsed.payload : {};

    if ( type === 'message' ) {
        if ( typeof parsed.message !== 'string' ) {
            reportDrop?.( 'chat message has no text' );
            return undefined;
        }

        return { type: type, message: parsed.message.substring( 0, maxChatMessageLength ) };
    }

    if ( type === 'disconnect' ) {
        return { type: type, payload: { peerId: senderPeerId } };
    }

    if ( type === 'handshake' || type === 'character' ) {
        const characterName = cleanPeerName( payload.characterName );

        if ( characterName === undefined ) {
            reportDrop?.( `${type} has no usable character name` );
            return undefined;
        }

        const serverName = cleanPeerName( payload.serverName ) ?? 'Unknown';
        const version = typeof payload.version === 'string' ? payload.version.substring( 0, 16 ) : '';

        return { type: type, payload: { peerId: senderPeerId, characterName: characterName, serverName: serverName, version: version } };
    }

    const encounterId = cleanPeerId( payload.encounterId );

    if ( encounterId === undefined ) {
        reportDrop?.( `${type} has no usable encounter id` );
        return undefined;
    }

    if ( type === 'combatStatistics' ) {
        // The name inside the stats is replaced by the receiver with the handshake name.
        const encounterStats = cleanPlayerEncounterStats( payload.encounterStats, '' );

        if ( encounterStats === undefined ) {
            reportDrop?.( 'combatStatistics has no statistics object' );
            return undefined;
        }

        return { type: type, payload: { encounterId: encounterId, encounterStats: encounterStats } };
    }

    if ( Array.isArray( payload.logs ) && payload.logs.length > maxLogLineCount ) {
        reportDrop?.( 'encounter log lines cut to the line limit', `${payload.logs.length} lines` );
    }

    return {
        type: type,
        payload: {
            encounterId: encounterId,
            npcs: cleanStringList( payload.npcs, maxNpcCount, maxNameLength ),
            logs: cleanStringList( payload.logs, maxLogLineCount, maxLogLineLength ),
        },
    };
}










/**
 * Makes a value usable as part of a file name.  Only letters, digits, space, underscore and
 * hyphen stay.  The length is capped.  Names that Windows reserves get an underscore in front.
 *
 * @returns {string} The safe file name part (never empty).
 *
 * @param {any} value The value to make safe.
 */
function toSafeFileNamePart( value ) {
    let safe = String( value ?? '' ).substring( 0, maxNameLength * 2 ).replace( fileNameRemovePattern, '' ).trim().substring( 0, maxNameLength );

    if ( safe.length === 0 ) {
        safe = 'Unknown';
    }

    if ( reservedWindowsNamePattern.test( safe ) ) {
        safe = `_${safe}`;
    }

    return safe;
}










/**
 * Joins a file name to a folder and refuses the result when it is not inside that folder.
 *
 * @returns {string | undefined} The full path, or undefined when it would leave the folder.
 *
 * @param {string} folderPath The folder the file must stay in.
 * @param {string} fileName The file name.
 */
function resolveInsideFolder( folderPath, fileName ) {
    const folder = path.resolve( folderPath );
    const fullPath = path.resolve( folder, fileName );

    if ( !fullPath.startsWith( folder + path.sep ) ) {
        return undefined;
    }

    return fullPath;
}










module.exports = {
    maxRawMessageLength,
    maxLogLineCount,
    cleanPeerName,
    cleanPeerId,
    cleanPlayerEncounterStats,
    parsePeerMessage,
    cleanPeerMessage,
    toSafeFileNamePart,
    resolveInsideFolder,
};
