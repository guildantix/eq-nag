
// Testing

// Notes:
// If you set initiator as true, then when you create the Peer a signal will be emitted within roughly 80ms.  This "signal" is special, and begins the process.
// The receiving peer will use p.signal(...) and then that peer will emit a "signal".  This signal will need to be entered into the initiating peer's p.signal(...) method.

// "Chat room" is labeled a chat room for the purposes of Nag clients connecting
// to each other.  It's the clients that are chatting, not the users.

// steps
// 1. User creates a new chat room, and receive a chat room id and their peer id.
// 2. User then puts a tag in /raid/guild/say/whatever {NAG:p2p/abcd1234}
// 3. User waits for other users to connect to the chat room.
// 4. New users start by clicking a UI button to join the chat room, Nag will join them to the
//    chat room and they will receive a peer id.
//      i. Allow users to block specific users chat room invites, as well as
//         block all chat room invites.
// 5. New user will receive a list of all peer ids in the chat room.
// 6. New user will create a single Peer for each peer id, as an initiator, and then send their
//    offer to the chat room attached to their peer id and the recipient peer id.
// 7. Any users already in the chat room will create a new Peer and signal the new user's offer.
// 8. Each peer will be responsible for sending their own messages/data to the other peers.

// TODO: Synchronize encounters between peers.  Keep encounters active while other peers are sending synchronization data.
//          We could send an "encounter ended" message to all peers when the encounter is over, and only end the encounter when all peers have responded with their own ended event.
//          If an encounter is kicked up again with the same NPCs as the previous encounter, then we can merge the encounters together.
//          ! We can keep a map of peer encounter ids mapped to my encounter id, allowing any peer to continue submitting data to an encounter I have closed.

// TODO: Keep log watcher active while connected to a chat room.
// TODO: Move the peer to peer stuff into a thread, maybe? Damnit, yes.

// Troubleshooting
//  1. If a peer is unable to connect, delete the peer, create a new one as the initiator,
//     and send the signal to the other peer.

// const p = new Peer( {
//     initiator: location.hash === '#1',
//     trickle: false
// } );

// p.on( 'error', err => console.log( 'error', err ) );

// p.on( 'signal', data => {
//     console.log( 'SIGNAL', JSON.stringify( data ) )
//     document.querySelector( '#outgoing' ).textContent = JSON.stringify( data )
// } );

// document.querySelector( 'form' ).addEventListener( 'submit', ev => {
//     ev.preventDefault()
//     p.signal( JSON.parse( document.querySelector( '#incoming' ).value ) )
// } );

// p.on( 'connect', () => {
//     console.log( 'CONNECT' )
//     p.send( 'whatever' + Math.random() )
// } );

// p.on( 'data', data => {
//     console.log( 'data: ' + data )
// } );

const { CharacterModel } = require( "../data/models/character" );
const { ipcRenderer, ipcMain } = require( 'electron' );
const { DpsMeterSettings, LogRecord, EncounterResetEventArgs, EncounterModel, ExternalEncounterModel, PlayerDps } = require( "../data/models/combat-parser" );
const { OverlayWindow } = require( "../data/models/overlay-window" );
const { ErrorMessages, TriggerParseHistoryModel, getActionLabel, LogTypes } = require( "../data/models/trigger" );
const { CombatParser, minifyCombatLogs } = require( "../utilities/combat-parser" );
const { TakpCombatParser } = require( "../utilities/combat-parser-takp" );
const { ThjCombatParser } = require( "../utilities/combat-parser-thj" );
const customAlphabet = require( 'nanoid' ).customAlphabet;
const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const nanoid = customAlphabet( alphabet, 16 );
const fs = require( 'fs' );
const { LogSync, createChatRoomLink, parseChatRoomLink, PeerDataPackageModel, CombatStatisticsPayloadModel, CombatEncounterPayloadModel, HandshakePayloadModel } = require( "../utilities/peer-to-peer" );
const { nagException, nagLog } = require( "../utilities/nag-console" );
const FileMonitor = require( "../utilities/file-monitor" );
const perf = require( "../utilities/perf" );
const { FctModel } = require( "../data/models/fct" );

/**
 * Sends to the main thread to log the message.
 * 
 * @param {string} message The message to log.
 * @param {any | undefined} payload The payload to log.
 * @param {string | undefined} label The label to log.
 */
const log = ( message, payload, label ) => {
    nagLog( {
        label: label ?? 'Chat Room',
        message: message,
        payload: payload,
    } );
}

/**
 * Sends the given message to the user's server log.
 * 
 * @param {string} message The message to log.
 * @param {undefined | 'red' | 'blue' | 'green' | 'yellow' | 'orange'} color The color of message.
 */
const serverLog = ( message, color ) => {
    ipcRenderer.send( 'chat-room:server-log', {
        message: message,
        color: color,
    } );
}

/**
 * Sends server message to the main process.
 * 
 * @param {'handshake' | 'disconnect'} type The type of message.
 * @param {any|undefined} payload The payload.
 */
const serverMessage = ( type, payload ) => {
    ipcRenderer.send( 'chat-room:server-event', {
        type: type,
        payload: payload,
    } );
}

/** @type {CharacterModel} */
let charModel = null;
/** @type {string} */
let characterName = null;
/** @type {string} */
let characterId = null;
/** @type {boolean} */
let dpsTrackingEnabled = false;
/** @type {boolean} */
let dpsTransmitEnabled = false;
/** @type {boolean} */
let recordEncounters = false;
/** @type {Date} */
let lastDpsTransmit = null;
/** @type {number} */
const dpsTransmitIntervalMs = 6 * 1000;
/** @type {number} */
const saveEncounterIntervalMs = 24 * 1000; // Generally twice as long as the transmit interval.
/** @type {DpsMeterSettings} */
let dpsMeterSettings = new DpsMeterSettings();

/** @type {boolean} */
let backupStarted = false;

/** @type {string} */
let logFilePath = null;
/** @type {number} */
let logParseTimeoutId = null;
const logParseTimer = 50;
/** @type {boolean} */
let changingLogFile = false;

let simStoppedFileMonitor = false;

/** @type {number} */
let currentPosition = null;
let watcher = null;
let enableFct = false;
let isDev = false;
/** @type {OverlayWindow} */
let overlays = [];
/** @type {LogSync | null} */
let logSync = null;
/** @type {HandshakePayloadModel[]} */
let playerPeers = [];
/** @type {FileMonitor} */
let fileMonitor = null;
let logPosition = 0;

/**
 * Sends the error information to the main thread for logging.
 * 
 * @param {any} err The error object.
 * @param {string} raw The log entry currently processing.
 * @param {boolean} simulating True if we're simulating a log file.
 * @param {number} padTime The number of seconds to add to log time.
 */
const logParseError = ( err, raw, simulating, padTime ) => {
    if ( raw ) {
        nagException( {
            source: 'combat-watcher.js',
            error: err,
            logEntry: raw,
            simulating: simulating === true,
            padTime: padTime === undefined ? 'undefined' :
                padTime === null ? 'null' :
                    padTime,
        } );
    } else {
        nagException( err );
    }
};










/**
 * Sends the error information to the main thread for logging.
 * 
 * @param {any} err The error object.
 * @param {string} raw The log entry currently processing.
 * @param {boolean} simulating True if we're simulating a log file.
 * @param {number} padTime The number of seconds to add to log time.
 */
const logError = ( err, raw, simulating, padTime ) => {
    logParseError( err, raw, simulating, padTime );
};

/** @type {CombatParser | TakpCombatParser | ThjCombatParser | undefined} */
let myCombatParser = undefined;

/** @type {string[]} */
let myCombatParserCache = [];

/** @type {number|undefined} */
let lastTransmitTimestamp = undefined;

const sendDpsToRenderer = async () => {

    // Notes: We send the updated encounter stats to
    // the renderer, not just the current state of things.  This must come 
    // with an encounter id.  When an encounter ends, we send the renderer the 
    // last bucket of updated stats instead of a copy of the entire encounter.
    // The renderer will then choose which encounters to display based on the
    // player selected encounter settings.  This should be simple, if the 
    // encounter start time - last encounter end time < value, then we display
    // both encounters. Extrapolate for more than 2 at a time.
    // Ideally, we would not need an encounter ended event.

    let e = myCombatParser?.getCurrentEncounterStats();

    if ( e?.encounter?.active === true ) {
        
        let encounterNpcs = [ null, ...e.encounter.npcs ];

        for ( let i = 0; i < e.verifiedPlayers.length; i++ ) {
            const playerEvents = e.encounter.playerEvents[ e.verifiedPlayers[ i ] ];

            if ( !playerEvents ) {
                continue;
            }

            for ( let iNpc = 0; iNpc < encounterNpcs.length; iNpc++ ) {
                const npcName = encounterNpcs[ iNpc ];
                const playerDps = new PlayerDps();

                playerDps.characterName = e.verifiedPlayers[ i ];
                playerDps.name = e.verifiedPlayers[ i ];
                playerDps.class = playerEvents.class;
                playerDps.dps = 0;
                playerDps.hps = 0;
                playerDps.damage = 0;
                playerDps.healing = 0;
                playerDps.time = 0;
                playerDps.pets = [];
                playerDps.npcName = npcName ?? undefined;
                
                const outgoingDps = playerEvents.playerDpsOutgoing.filter( f => !npcName || f.npcName === npcName );
                for ( let iDps = 0; iDps < outgoingDps.length; iDps++ ) {
                    const event = outgoingDps[ iDps ];

                    playerDps.damage += event.damage;
                    playerDps.healing += event.healing;
                    playerDps.time += event.time;

                    if ( event.pets ) {
                        for ( let iPet = 0; iPet < event.pets.length; iPet++ ) {
                            const pet = event.pets[ iPet ];
                            let petDps = playerDps.pets.find( p => p.name === pet.name );

                            if ( petDps == null ) {
                                petDps = {
                                    name: pet.name,
                                    dps: 0,
                                    damage: 0,
                                    time: 0,
                                };
                                playerDps.pets.push( petDps );
                            }

                            petDps.damage += pet.damage;
                            petDps.healing += pet.healing;
                            petDps.time += pet.time;
                        }
                    }

                    // Calculate the DPS and HPS.
                    playerDps.dps = playerDps.damage / ( playerDps.time > 0 ? playerDps.time : 1 );
                    playerDps.hps = playerDps.healing / ( playerDps.time > 0 ? playerDps.time : 1 );

                    playerDps.pets.forEach( p => {
                        p.dps = p.damage / ( p.time > 0 ? p.time : 1 );
                        p.hps = p.healing / ( p.time > 0 ? p.time : 1 );
                    } );
                }

                e.playerDps.push( playerDps );
            }

        }

        e.encounter.playerEvents = [];

        ipcRenderer.send( 'renderer:current-encounter', { ...e, characterName: characterName } );
    }
    
};

const _transmitEncounterStats = () => {
    if ( logSync == null || myCombatParser == null )
        return;

    let myStats = myCombatParser.getCharacterStatistics( characterName );

    if ( myStats ) {
        let timestamp = myStats.playerStats.lastEncounterEvent ?? new Date();
        if ( lastTransmitTimestamp != timestamp.getTime() ) {

            serverLog( `Transmitting combat statistics for ${characterName}.` );
            
            logSync.sendToAll( {
                type: 'combatStatistics',
                timestamp: timestamp,
                payload: {
                    characterName: characterName,
                    encounterStats: myStats.playerStats,
                    chatTimeStamp: new Date(),
                    encounterId: myStats.encounterId,
                }
            } );

            lastTransmitTimestamp = timestamp.getTime();
        }
    }
}

let dpsTransmitTimeoutId = null;
const transmitEncounterStats = () => {
    if ( dpsTransmitTimeoutId == null ) {
        dpsTransmitTimeoutId = window.setTimeout( () => {
            _transmitEncounterStats();
            dpsTransmitTimeoutId = null;
        }, dpsTransmitIntervalMs );
    }
}

const startDpsTransmit = () => {
    nagLog( `Enabling combat statistics sharing for ${characterName}.` );
    dpsTransmitEnabled = true;
};

const stopDpsTransmit = () => {
    nagLog( `Combat statistics sharing for ${characterName} has been disabled.` );
    dpsTransmitEnabled = false;
};

const startDpsTracking = () => {
    dpsTrackingEnabled = true;
};

/** @type {EncounterModel[]} */
let myEncounters = [];

/** @type {CombatEncounterPayloadModel[]} */
let externalEncounters = [];

/** Most players shown in the chat room.  A raid is 72 players. */
const maxPlayerPeerCount = 100;

/** Shortest time between two "too many players" warnings. */
const playerPeerCapWarningIntervalMs = 60 * 1000;

/** @type {number} */
let lastPlayerPeerCapWarningAt = 0;

/** Most received encounters kept while waiting for the matching local encounter. */
const maxCachedExternalEncounters = 20;

/** Most log lines kept in all cached received encounters together. */
const maxCachedExternalLogLines = 100000;

/** @type {boolean} */
let hasWarnedAboutEncounterCache = false;

/** @type {Record<string, number>} */
let myEncounterSaveIntervalIds = {};

/**
 * Executes when the encounter is reset.
 * 
 * @param {EncounterResetEventArgs} e The events from the encounter.
 */
const onEncounterReset = ( e ) => {

    myEncounters.push( {
        encounterId: e.encounterId,
        characterName: characterName,
        serverName: charModel.server,
        logRecords: e.logRecords,
        externalEncounterIds: e.externalEncounterIds,
        externalEncounterIdCharacters: e.externalEncounterIdCharacters,
        externalEncounterInfos: [],
        npcs: e.npcs,
        logs: e.logs,
    } );

    ipcRenderer.send( 'renderer:encounter-reset', { character: characterName, encounter: e.encounter } );

    if ( logSync?.connected ) {
        submitEncounter( e );
        processReceivedEncounters( e.encounterId );
        scheduleSaveEncounter( e.encounterId );
    } else {
        saveEncounter( e.encounterId );
    }
    
    // TODO: Send the full encounter log to disk.  I think that this should work differently than the current db structure.
    //          I think the best way is to have a local directory to store a .json file for each encounter.
    //          Filename format: {characterName}_{serverName}_{timestamp}.json
}

/**
 * Saves the encounter to disk.
 * 
 * @param {string} encounterId The id of the encounter to save.
 */
const saveEncounter = ( encounterId ) => {
    let encounterIndex = myEncounters.findIndex( e => e.encounterId === encounterId );

    if ( encounterIndex >= 0 ) {

        if ( !recordEncounters ) {
            myEncounters = myEncounters.filter( e => e.encounterId !== encounterId );

            nagLog( {
                label: 'Encounter Reset',
                message: `Encounter will not be saved for ${characterName}.`,
            } );
            
        } else {
            const encounter = myEncounters.splice( encounterIndex, 1 )[ 0 ];

            ipcRenderer.invoke( 'log:save-encounter', encounter ).then( () => {
                myEncounters = myEncounters.filter( e => e.encounterId !== encounterId );

                nagLog( {
                    label: 'Encounter Save',
                    message: `Encounter saved for ${characterName}.`,
                } );
            } );
        }
    }
}

/**
 * Saves the specified encounter immediately and does not wait for the interval.
 * 
 * @param {string} encounterId The encounter id.
 */
const saveEncounterNow = ( encounterId ) => {
    saveEncounter( encounterId );
    
    if ( myEncounterSaveIntervalIds[ encounterId ] > 0 ) {
        window.clearTimeout( myEncounterSaveIntervalIds[ encounterId ] );
        delete myEncounterSaveIntervalIds[ encounterId ];
    }
};

/**
 * Schedules the encounter to be saved.
 * 
 * @param {string} encounterId The encounter id.
 */
const scheduleSaveEncounter = ( encounterId ) => {
    if ( myEncounterSaveIntervalIds[ encounterId ] > 0 ) {
        window.clearTimeout( myEncounterSaveIntervalIds[ encounterId ] );
    }

    myEncounterSaveIntervalIds[ encounterId ] = window.setTimeout( () => {
        saveEncounter( encounterId );
        delete myEncounterSaveIntervalIds[ encounterId ];
    }, saveEncounterIntervalMs );
};

/**
 * Submits the encounter to all peers.
 * 
 * @param {EncounterResetEventArgs} e The encounter reset event args.
 */
const submitEncounter = ( e ) => {
    logSync.sendToAll( {
        type: 'encounter',
        timestamp: e.timestamp,
        payload: Object.assign( new CombatEncounterPayloadModel(), {
            characterName: characterName,
            logs: e.myOwnedLogs,
            timestamp: e.timestamp,
            encounterId: e.encounterId,
            npcs: e.npcs,
        } ),
    } );

    nagLog( {
        label: 'Encounter Sync',
        message: `Encounter sent to all peers for ${characterName}.`,
    } );
};

/**
 * Processes any received encounters.
 * 
 * @param {string} encounterId The encounter id of my encounter.
 */
const processReceivedEncounters = ( encounterId ) => {
    const myEncounter = myEncounters.find( e => e.encounterId === encounterId );

    if ( myEncounter ) {
        for ( let i = 0; i < myEncounter.externalEncounterIds.length; i++ ) {
            const exIndex = externalEncounters.findIndex( e => e.encounterId === myEncounter.externalEncounterIds[ i ] );

            if ( exIndex > -1 ) {
                /** @type {CombatEncounterPayloadModel} */
                const externalEncounter = externalEncounters[ exIndex ];
            
                if ( externalEncounter ) {
                    myEncounter.externalEncounterInfos.push( {
                        encounterId: externalEncounter.encounterId,
                        characterName: externalEncounter.characterName,
                        npcs: externalEncounter.npcs,
                        logs: externalEncounter.logs,
                    } );
                    externalEncounters.splice( exIndex, 1 );
                }
            }
        }

        if ( myEncounter.externalEncounterInfos.length === myEncounter.externalEncounterIds.length ) {
            saveEncounterNow( encounterId );
        } else {
            // If there are more encounters we are waiting on, then schedule the save again.  But we won't wait forever.
            scheduleSaveEncounter( encounterId );
        }
    }
};

/**
 * Receives the encounter log from the peer.  If my encounter is ready, it is 
 * added to the encounter.  Otherwise it is cached until my encounter is ready.
 * 
 * @param {CombatEncounterPayloadModel} externalEncounter The external encounter received.
 */
const receiveEncounterLog = ( externalEncounter ) => {
    const myEncounter = myEncounters.find( e => e.externalEncounterIds.includes( externalEncounter.encounterId ) );

    if ( myEncounter == null ) {
        // Cache the external encounter.  The cache is capped because peers can send encounters that
        // never match one of ours; the oldest are dropped first.
        externalEncounters.push( externalEncounter );

        let cachedLogLines = externalEncounters.reduce( ( total, e ) => total + e.logs.length, 0 );
        while ( externalEncounters.length > 1 &&
                ( externalEncounters.length > maxCachedExternalEncounters || cachedLogLines > maxCachedExternalLogLines ) ) {
            cachedLogLines -= externalEncounters.shift().logs.length;

            if ( !hasWarnedAboutEncounterCache ) {
                hasWarnedAboutEncounterCache = true;
                serverLog( 'Many received encounters are waiting, the oldest are dropped.', 'yellow' );
            }
        }

    } else if ( myEncounter.externalEncounterInfos.some( info => info.encounterId === externalEncounter.encounterId ) ) {
        // A peer sent the same encounter again; keeping both would write its log twice.
        return;

    } else {
        myEncounter.externalEncounterInfos.push( {
            encounterId: externalEncounter.encounterId,
            characterName: externalEncounter.characterName,
            npcs: externalEncounter.npcs,
            logs: externalEncounter.logs,
        } );

        scheduleSaveEncounter( myEncounter.encounterId );

    }
};

const stopDpsTracking = () => {
    dpsTrackingEnabled = false;
};

/** @type {string | undefined} */
var lastCombatLogEntry = undefined;
/**
 * Starts parsing and watching log file changes for the specified file.
 * 
 * @param {string} logPath The file path to the log file.
 * @param {number} startLogPosition If a value is provided, will start parsing the log file at the given position.
 */
async function startParsingLogFile( logPath, startLogPosition ) {

    fileMonitor.monitorLines( ( lines ) => {
        // let start = performance.now();
        let fcts = [];

        lines.forEach( ( line, index ) => {
            if ( line && line.length > 0 ) {
                let prevLog = index === 0 ? lastCombatLogEntry : lines[ index - 1 ];
                let nextLog = index < lines.length - 1 ? lines[ index + 1 ] : undefined;
                let fct = parseLogEntries( line, false, 0, prevLog, nextLog );
                if ( fct ) {
                    fcts = fcts.concat( fct );
                }
            }
        } );

        lastCombatLogEntry = lines[ lines.length - 1 ];
        
        dpsTrackingEnabled === true && sendDpsToRenderer();

        if ( fcts.length > 0 && enableFct ) {
            ipcRenderer.send( 'overlay:send:fct-component', fcts );
        }

        if ( dpsTransmitEnabled ) {
            transmitEncounterStats();
        }

        // console.log( 'done processing lines, total time', performance.now() - start );
    }, startLogPosition )
        .then( () => {
            log( `Monitoring log file: ${logPath}`, undefined, 'Combat Watcher' );
        } )
        .catch( error => {
            log( `Error monitoring log file: ${logPath}`, error, 'Combat Watcher' );
        } );
    
}

/**
 * Parses the given log entry.
 * 
 * @returns {FctModel[]} Returns the FCT Models.
 * 
 * @param {string} raw The raw log entry.
 * @param {boolean} simulating If true, only simulates executing triggers via a consol.log call.
 * @param {padTime} padTime The amount of time to add to the timestamps of log entries.
 * @param {string | undefined} prevLog The previous log entry.
 * @param {string | undefined} nextLog The next log entry.
 */
function parseLogEntries( raw, simulating, padTime, prevLog, nextLog ) {
    try {
        /** @type {FctModel[]} */
        let output = [];

        simulating = simulating === true ? true : false;

        // This could be optimized better.
        // TODO: This should be checked in the bootstrap.
        if ( myCombatParser?.loaded && (dpsMeterSettings.show || enableFct) ) {
            
            if ( myCombatParserCache?.length > 0 ) {
                // Add cached log entries to the combat tracker.
                myCombatParserCache.forEach( ( c, i, a ) => {
                    let fctModel = myCombatParser?.addCombatEvent( c, padTime, i > 0 ? a[ i - 1 ] : undefined, i < a.length - 1 ? a[ i + 1 ] : undefined );

                    if ( fctModel ) {
                        output.push( fctModel );
                    }

                    // if ( fctModel && enableFct && !simulating ) {
                    //     ipcRenderer.send( 'overlay:send:fct-component', fctModel );
                    // }
                } );
                myCombatParserCache = [];
            }

            // Add to the combat tracker.
            const perfStart = perf.enabled ? perf.now() : 0;
            let fctModel = myCombatParser?.addCombatEvent( raw, padTime, prevLog, nextLog );
            perf.enabled && perf.record( 'combat-watcher: line', perfStart );

            if ( fctModel ) {
                output.push( fctModel );
            }

            // if ( fctModel && enableFct && !simulating ) {
            //     ipcRenderer.send( 'overlay:send:fct-component', fctModel );
            // }

        } else if ( (dpsMeterSettings.show || enableFct) ) {

            // Add to the combat tracker cache.
            myCombatParserCache.push( raw );

        }

        return output;

    } catch ( error ) {
        logError( error, raw, simulating, padTime );
    }
}

/**
 * Initializes the combat watcher.
 */
function CombatWatcher() {

    ipcRenderer
        .invoke( 'settings:get', { key: 'dpsMeterSettings', subscribe: true } )
        .then( data => {
            dpsMeterSettings = data ?? new DpsMeterSettings();
        } );
    
    ipcRenderer.on( 'combat-database:add:pet',
        /**
         * Handles the add-pet event.
         * 
         * @param {Electron.IpcRendererEvent} event The event args.
         * @param {{petName: string, ownerName: string, forcePet: boolean}} data The data.
         */
        ( event, data ) => {
            if ( myCombatParser != null && data?.petName ) {
                myCombatParser.addPet( data.petName, data.ownerName, data.forcePet );
            }
        } );
    
    ipcRenderer.on( 'log:character:changed',
        /**
         * Handles the changing of the parse character.
         * 
         * @param {Electron.IpcRendererEvent} event The event args.
         * @param {{character: CharacterModel, logPosition: number | undefined}} data The character model.
         */
        async ( event, data ) => {
            if ( data && data.character?.characterId ) {
                
                if ( logSync != null ) {
                    logSync.changeCharacter( data.character.name, data.character.server );
                    serverLog( `Changed character to ${data.character.name} [${data.character.server}].`, 'orange' );
                }

                stopDpsTracking();

                characterName = data.character.name;
                charModel = data.character;
                characterId = data.character.characterId;

                myCombatParser = charModel.takp ? new TakpCombatParser( characterName, charModel.server ) :
                    charModel.thj ? new ThjCombatParser( characterName, charModel.server ) :
                    new CombatParser( characterName, charModel.server );
                myCombatParser.onEncounterReset = onEncounterReset;
                myCombatParser.reportClassChanges = true;
                startDpsTracking();

                logFilePath = data.character.logFile;
                logPosition = data.logPosition;

                let fn = async () => {
                    fileMonitor = new FileMonitor( logFilePath );
                    await startParsingLogFile( logFilePath, logPosition >= 0 ? logPosition : null );
                }
    
                if ( fileMonitor != null )
                    fileMonitor.stopMonitoringLogFile().then( () => fn() );
                else
                    fn();
            
            } else if ( data.character == null ) {
                // Stop watching combat stats.
                stopDpsTracking();

                let fn = () => {
                    characterName = null;
                    charModel = null;
                    characterId = null;

                    myCombatParser = undefined;

                    logFilePath = null;
                    logPosition = 0;

                    fileMonitor = null;
                }

                if ( fileMonitor ) {
                    fileMonitor.stopMonitoringLogFile().then( () => fn() );
                } else {
                    fn();
                }
            } else {

            }
        } );
    
    ipcRenderer.on( 'log:combat:unload', async () => {

        await disconnectChatRoom();

        ipcRenderer.send( 'log:combat:unloaded', null );

    } );
    
    ipcRenderer.on( 'chat-room:disconnect', async ( event, data ) => {
        if ( logSync != null ) {
            await disconnectChatRoom();
        } else {
            nagException( 'Not in a chat room.' );
        }
    } );
    
    ipcRenderer.on( 'chat-room:start-chat-room', async ( event, data ) => {
        try {

            if ( charModel == null ) {
                throw new Error( 'The combat watcher has not been loaded yet.  Login or add a character to connect to a server.' );
            }

            if ( logSync?.connected ) {
                throw new Error( 'Already connected to a server.' );
            }

            logSync = new LogSync( charModel.name, charModel.server );
        
            await logSync.initialize();
            let success = await logSync.createChatRoom();
    
            if ( success ) {
                ipcRenderer.send( 'chat-room:connected', logSync.chatRoomId );
                let link = createChatRoomLink( logSync.chatRoomId );

                serverLog( `Chat room created: ${link}.`, 'green' );
                serverLog( `My peer id: ${logSync.peerId}` );

                startDpsTransmit();
                logSync.onDataReceived( async () => {
                    await processChatRoom();
                } );

            } else {
                stopDpsTransmit();
                throw new Error( 'Failed to create chat room.' );
    
            }

        } catch ( error ) {
            logError( error, 'Failed to create chat room', false, 0 );
            serverLog( `Failed to create chat room.`, 'red' );
            serverLog( `Check the console for more information.` );

        }
    } );

    ipcRenderer.on( 'chat-room:join-chat-room', async ( event, data ) => {
        try {
            
            if ( charModel == null ) {
                throw new Error( 'The combat watcher has not been loaded yet.  Login or add a character to connect to a server.' );
            }

            if ( logSync?.connected ) {
                throw new Error( 'Already connected to a server.' );
            }

            logSync = new LogSync( charModel.name, charModel.server );

            await logSync.initialize();
            let linkId = parseChatRoomLink( data );
            let success = linkId && await logSync.joinChatRoom( linkId );

            if ( success ) {
                ipcRenderer.send( 'chat-room:connected', logSync.chatRoomId );
                serverLog( `Joined chat room: ${data}.`, 'green' );
                serverLog( `My peer id: ${logSync.peerId}` );

                startDpsTransmit();
                logSync.onDataReceived( async () => {
                    await processChatRoom();
                } );

            } else {
                stopDpsTransmit();
                throw new Error( 'Failed to create chat room.' );
    
            }

        } catch ( error ) {
            logError( error, 'Faile to join chat room', false, 0 );
            serverLog( `Failed to join chat room: ${data}.`, 'red' );
            serverLog( `Check the console for more information.` );

        }
    } );
    
    ipcRenderer.on( 'settings:get:dpsMeterSettings:generic',
        /**
         * 
         * @param {Electron.IpcRendererEvent} event The event args
         * @param {boolean} data True if enabled.
         */
        async ( event, data ) => {
            let prevShow = dpsMeterSettings.show;
            dpsMeterSettings = data ?? new DpsMeterSettings();

            if ( dpsMeterSettings.show && !prevShow ) {
                startDpsTracking();

            } else if ( !dpsMeterSettings.show && prevShow ) {
                stopDpsTracking();

                await disconnectChatRoom();
            }

        } );
    
    ipcRenderer.on( 'log:backup-started',
        /**
         * @param {Electron.IpcRendererEvent} event The event args.
         */
        function ( event ) {
            backupStarted = true;
        } );

    ipcRenderer.on( 'log:changed',
        /**
         * Handles the log:changed event.
         * 
         * @param {Electron.IpcRendererEvent} event The event args.
         * @param {string} data The log file path.
         */
        async ( event, data ) => {
            
            logFilePath = data;

            let fn = async () => {
                fileMonitor = new FileMonitor( logFilePath );
                await startParsingLogFile( logFilePath, logPosition >= 0 ? logPosition : null );
            }

            if ( fileMonitor != null )
                fileMonitor.stopMonitoringLogFile().then( () => fn() );
            else
                fn();
        
        } );

    ipcRenderer.on( 'log:simulate:file', function ( event, data ) {
        throw new Error( 'Not implemented' );
    } );


    ipcRenderer.on( 'log:simulate:begin',
        /**
         * @param {Electron.IpcRendererEvent} event 
         * @param {any} data 
         */
        async ( event, data ) => {
            stopDpsTracking();

            myCombatParser?.resetEncounter();

            if ( fileMonitor != null ) {
                // We only want to start the file monitor if we stopped it.
                // The 'log:change' event waits for a sim to end on its own 
                // before starting the file monitor again.
                simStoppedFileMonitor = true;
                await fileMonitor.stopMonitoringLogFile();
            }
        } );

    ipcRenderer.on( 'log:simulate:end',
        /**
         * @param {Electron.IpcRendererEvent} event 
         * @param {any} data 
         */
        async ( event, data ) => {
            if ( simStoppedFileMonitor ) {
                let logStats = await fs.promises.stat( logFilePath );
                await startParsingLogFile( logFilePath, logStats ? logStats.size : Number.MAX_SAFE_INTEGER );
                startDpsTracking();
            }
        } );

    ipcRenderer.on( 'log:simulate:lines',
        /**
         * 
         * @param {Electron.IpcRendererEvent} event 
         * @param {{lines: string[], padTime: number}} data 
         */
        ( event, data ) => {

            // Simulations do not render FCT.
            // TODO: Enable FCT for simulations.
            data.lines.forEach( line => parseLogEntries( line, true, data.padTime ) );
        
            sendDpsToRenderer();
        } );

    ipcRenderer.on( 'tick', function ( event, data ) {

        enableFct = data.enableFct;
        isDev = data.isDev;
        charModel = data.characterModel ? data.characterModel : charModel;
        overlays = data.overlays;

    } );
    
    ipcRenderer.on( 'combat:record-encounters',
        /**
         * 
         * @param {import("electron").IpcRendererEvent} event The event args.
         * @param {{recordEncounters: boolean}} data The data.
         */
        function ( event, data ) {
            recordEncounters = data.recordEncounters;
        } );

}










/**
 * Handles one clean message from a peer.  The peer id is the identity of the connection and is
 * the only identity used; names a message carries are only for display.
 *
 * @param {string} peerId The peer id of the connection that sent the message.
 * @param {any} message The message, cleaned by the peer to peer layer.
 */
const handlePeerMessage = ( peerId, message ) => {
    const playerPeer = playerPeers.find( p => p.peerId === peerId );
    const displayName = playerPeer?.characterName ?? 'Unknown Player';

    if ( message.type === 'message' ) {
        serverLog( `${displayName}: ${message.message}` );

    } else if ( message.type === 'handshake' ) {
        if ( playerPeer === undefined && playerPeers.length >= maxPlayerPeerCount ) {
            // Players that left without a goodbye (a crash) would fill the table for the session.
            const staleIndex = playerPeers.findIndex( p => !logSync?.isPeerConnected( p.peerId ) );

            if ( staleIndex >= 0 ) {
                playerPeers.splice( staleIndex, 1 );
            } else if ( Date.now() - lastPlayerPeerCapWarningAt >= playerPeerCapWarningIntervalMs ) {
                lastPlayerPeerCapWarningAt = Date.now();
                serverLog( 'Too many players, a new player was ignored.', 'yellow' );
            }
        }

        if ( playerPeer === undefined && playerPeers.length < maxPlayerPeerCount ) {
            const newPeer = {
                version: message.payload.version,
                peerId: peerId,
                characterName: message.payload.characterName,
                serverName: message.payload.serverName,
            };

            playerPeers.push( newPeer );
            serverLog( `${newPeer.characterName} has joined the server.`, 'blue' );
            serverMessage( 'handshake', newPeer );
        }

    } else if ( playerPeer === undefined ) {
        // Everything below needs a name from the peer's handshake.
        // A peer that closes before its handshake is not a player yet, so its goodbye is no news.
        if ( message.type !== 'disconnect' ) {
            serverLog( `Received ${message.type} from unknown player, ignoring.`, 'yellow' );
        }

    } else if ( message.type === 'combatStatistics' ) {
        serverLog( `Updating stats for ${displayName}.` );

        const encounterStats = { ...message.payload.encounterStats, name: playerPeer.characterName };
        myCombatParser.importPlayerEncounterStats( playerPeer.characterName, encounterStats, message.payload.encounterId );

    } else if ( message.type === 'encounter' ) {
        receiveEncounterLog( {
            encounterId: message.payload.encounterId,
            characterName: playerPeer.characterName,
            npcs: message.payload.npcs,
            logs: message.payload.logs,
        } );
        serverLog( `Received full encounter from ${displayName}.` );

    } else if ( message.type === 'character' ) {
        serverLog( `${playerPeer.characterName} [${playerPeer.serverName}] has changed to ${message.payload.characterName} [${message.payload.serverName}].`, 'orange' );

        playerPeer.characterName = message.payload.characterName;
        playerPeer.serverName = message.payload.serverName;
        serverMessage( 'character', playerPeer );

    } else if ( message.type === 'disconnect' ) {
        playerPeers = playerPeers.filter( p => p.peerId !== peerId );
        serverLog( `${displayName} has disconnected from the server.`, 'orange' );
        serverMessage( 'disconnect', message.payload );

    }
};










const processChatRoom = async () => {
    if ( logSync?.hasData ) {
        const data = logSync.flushData();

        // A batch of only goodbyes (connections that ended) is not worth a line of its own.
        const hasOtherMessages = Object.values( data ).some( messages => messages.some( message => message.type !== 'disconnect' ) );

        if ( hasOtherMessages ) {
            serverLog( `Received ${Object.keys( data ).length} messages.`, 'blue' );
        }

        for ( const peerId in data ) {
            data[ peerId ].forEach( message => handlePeerMessage( peerId, message ) );
        }
                    
        dpsTrackingEnabled === true && sendDpsToRenderer();

    }
}

function cleanUpChatRoom() {
    // this used to be a function that would clean up the chat room, but now it's just a placeholder.
}

const disconnectChatRoom = async () => {

    if ( logSync != null ) {
        stopDpsTransmit();
        await logSync.dispose();
        cleanUpChatRoom();
        playerPeers = [];
        serverLog( `Left chat room ${logSync.chatRoomId}.`, 'yellow' );
        logSync = null;

        ipcRenderer.send( 'chat-room:disconnected', 'User closed connection.' );
    }
}

module.exports = CombatWatcher;
