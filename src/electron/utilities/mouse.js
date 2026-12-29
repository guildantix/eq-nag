const { getCurrentWindow, screen } = require( '@electron/remote' );
const { ipcRenderer } = require( 'electron' );
const { mouseZIndex } = require( './constants' );

var mouseEnabled = false;
let trackingDynamicMouse = false;
var origin = { x: 0, y: 0 };
const domRefreshIntervalMs = 5000;
let lastDomRefreshTime = 0;
/** @type {{x: number, y: number} | null} The last cursor position sent by the main process. */
let lastCursorPosition = null;
/** @type {NodeListOf<Element> | undefined} */
var mouseEnabledDoms = undefined;
/** @type {boolean | undefined} The last answer sent to the main process, or undefined. */
let reportedIsCursorNeeded = undefined;









/**
 * Disables mouse events.
 */
function setIgnoreMouseEvents() {
    if ( mouseEnabled ) {
        mouseEnabled = false;
        getCurrentWindow().setIgnoreMouseEvents( true, { forward: false } );
        if ( !trackingDynamicMouse ) {
            trackingDynamicMouse = true;
        }
    }
}










/**
 * Enables mouse events.
 * 
 * @param {boolean | undefined} keepEnabled If true, mouse events will not be disabled dynamically.
 */
function setHandleMouseEvents( keepEnabled ) {
    if ( !mouseEnabled ) {
        mouseEnabled = true;
        getCurrentWindow().setIgnoreMouseEvents( false );
        if ( keepEnabled ) {
            trackingDynamicMouse = false;
        }
    }
}










/**
 * Returns the current mouse screen coordinates.
 * 
 * @returns {{x: number, y: number}} The mouse coordinates.
 */
function getMouseUpdate() {
    const { x, y } = screen.getCursorScreenPoint();
    return { x, y };
}










/**
 * Tells the main process when the need for fast cursor positions starts or stops. Positions are
 * only necessary while the player can click an element.
 */
function reportCursorNeed() {
    // An element without a layout box is not on screen, for example the DPS meter when it is off.
    const isCursorNeeded = Array.from( mouseEnabledDoms ).some( dom => !dom.closest( '.no-mouse' ) && dom.getClientRects().length > 0 );
    if ( isCursorNeeded !== reportedIsCursorNeeded ) {
        reportedIsCursorNeeded = isCursorNeeded;
        ipcRenderer.send( 'renderer:cursor:needed', isCursorNeeded );
    }
}










/**
 * Dynamically tracks the mouse, and enables/disables mouse events based on the mouse's position.
 */
function trackDynamicMouse() {
    if ( lastCursorPosition === null || lastCursorPosition === undefined ) {
        return;
    }
    if ( Date.now() - lastDomRefreshTime > domRefreshIntervalMs ) {
        mouseEnabledDoms = undefined;
    }
    if ( mouseEnabledDoms === null || mouseEnabledDoms === undefined ) {
        mouseEnabledDoms = document.querySelectorAll( '.dynamic-mouse' );
        lastDomRefreshTime = Date.now();
    }
    reportCursorNeed();
    mouseEnabledDoms.forEach( dom => dom.style.zIndex = dom.classList.contains('overlay-container') ? dom.style.zIndex : undefined );
    const mouseCoords = lastCursorPosition;

    // If the mouse is over a dynamic-mouse element, then we want to set the mouse events to be handled.
    let mouseEnabled = false;
    
    for ( let i = 0; i < mouseEnabledDoms.length; i++ ) {
        const dom = mouseEnabledDoms[i];
        // If the dom is a child of .no-mouse, then we want to ignore it.
        if ( dom.closest( '.no-mouse' ) ) {
            continue;
        }
        let rect = dom.getBoundingClientRect();
        if ( (rect.x - origin.x) <= mouseCoords.x && (rect.x - origin.x) + rect.width >= mouseCoords.x && (rect.y - origin.y) <= mouseCoords.y && (rect.y - origin.y) + rect.height >= mouseCoords.y ) {
            setHandleMouseEvents();
            mouseEnabled = true;
            dom.style.zIndex = dom.classList.contains('overlay-container') ? dom.style.zIndex : mouseZIndex;
            break;
        }
    }

    // Otherwise, we want to ignore mouse events.
    if ( mouseEnabled === false ) {
        setIgnoreMouseEvents();
    }
}

// The main process sends the cursor position when it moves, and also every half second. While
// there is nothing to click, it sends the position only every half second.
ipcRenderer.on( 'renderer:cursor', ( event, cursor ) => {
    lastCursorPosition = cursor;
    if ( trackingDynamicMouse ) {
        trackDynamicMouse();
    }
} );










const MouseUtilities = {
    mouseEnabled: mouseEnabled,
    /**
     * Enables dynamic mouse tracking.
     * @param {{x: number, y: number}} screenOrigin The screen coordinates of the origin of the window.
     */
    trackDynamicMouse: ( screenOrigin ) => {
        origin = screenOrigin;
        mouseEnabledDoms = undefined;
        trackingDynamicMouse = true;
        trackDynamicMouse();
    },
    /**
     * Disables dynamic mouse tracking.
     */
    stopTrackingDynamicMouse: () => {
        trackingDynamicMouse = false;
    },
    getMouseUpdate: getMouseUpdate,
    setHandleMouseEvents: setHandleMouseEvents,
    setIgnoreMouseEvents: setIgnoreMouseEvents,
    /**
     * Refreshes the dom elements that are being tracked for mouse events, immediately enabling/disabling mouse events.
     */
    refreshDom: () => {
        mouseEnabledDoms = undefined;
        // Callers can change the elements after this call, so the check runs after them. It must
        // not wait for the next cursor position, which can be half a second away.
        setTimeout( () => {
            if ( trackingDynamicMouse ) {
                trackDynamicMouse();
            }
        }, 0 );
    }
};

module.exports = MouseUtilities;
