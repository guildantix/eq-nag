/**
 * Cleans the triggers and folders that arrive from outside the app (server quick
 * shares, trigger packages, and later shared files) before they are stored. A share
 * is written by a stranger, so a field can hold the wrong type (a number or object
 * where text is expected), which would crash the watcher, the renderer or the UI.
 *
 * Each trigger is rebuilt from a list of known fields. Known fields with a safe
 * type slip (a number where text is expected) are converted, fields with an unusable
 * type and unknown fields are dropped, and so are keys such as __proto__, because
 * they are never on the list. Fields that are missing or null are left alone, as
 * older versions exported triggers without many of them. A trigger that can not work
 * (no id, no name) is skipped. A trigger with no capture phrase is not damaged: authors use
 * them as dividers in a list, so it is installed as it is. Nothing here ever throws.
 *
 * Every change that alters what a trigger means, or removes something the author wrote, is
 * recorded with the field and the reason. Then the install can show the user a report. Changes
 * that only tidy the data keep the meaning, so they are made without a word. Examples are a
 * number written as text, a field this version does not know, and a missing phrase id.
 */

const { ActionTypes, legacyPushRecapActionType, pushRecapFeatureKey } = require( '../data/models/trigger' );
const { nagId } = require( './nag-id' );
const { serverShareLimits, fileShareLimits } = require( './share-limits' );
const { maxReportItems, limitReportText } = require( './share-report' );

/** The most folder levels a share may nest, matching the limit of a shared file. */
const maxFolderDepth = 50;
/**
 * The most triggers one share may carry. The largest real libraries hold about 1,500, so this
 * only stops a crafted share from making the install run for minutes.
 */
const maxSharedTriggers = 10000;
/** The most actions one trigger may carry. Real triggers have a handful, long ones a few dozen. */
const maxActionsPerTrigger = 200;
/** The most entries any other list may carry (capture phrases, exclusions, hotkeys, folders). */
const maxListEntries = 1000;
/** The most overlays one share may carry. */
const maxSharedOverlays = 200;
/** The longest trigger name or folder path that is reported back. */
const maxReportedNameLength = 120;
/**
 * The highest action type number, read from the ActionTypes model so a new action type is
 * accepted by shares as soon as it is added there, with no second list to keep in step.
 */
const highestActionType = Math.max( ...Object.values( ActionTypes ).filter( value => typeof value === 'number' ) );
/**
 * The shape of a feature key: lowercase words joined by hyphens, as in 'push-recap'. Unknown keys
 * are kept, because a newer Nag may know them, but they never run here.
 */
const featureKeyPattern = /^[a-z0-9-]{1,40}$/;
/**
 * Replaces a feature key that is not a text of that shape. Examples are an object, a list, a
 * number, a boolean, null or a badly formed text. The action stays on the Features type with a key
 * that nothing runs. A damaged key can then never fall back to opening Death Recap. A missing or
 * empty key is not damaged: it means Death Recap.
 */
const unusableFeatureKey = 'unknown';
/** Returned by a field cleaner when the value can not be kept. */
const dropField = Symbol( 'dropField' );
/** The code of the report entry for a capture phrase that was removed because it had no text. */
const emptyCapturePhraseCode = 'emptyCapturePhrase';
/**
 * The tally the clean functions share while they clean one trigger (or one share part).
 *
 * @typedef {object} RepairTally
 * @property {number} repairCount How many changes were made, reported or not.
 * @property {{ field: string, reason: string, code?: string }[]} [reports] The changes worth
 * reporting. Leave it out where nothing is reported, such as overlays.
 * @property {string} [currentField] The name of the field being cleaned, set by cleanKnownFields.
 * @property {string[]} [scope] The kinds of entry the cleaning is inside, such as 'Action'.
 * @property {string} [skipReason] Why the trigger was skipped, set by cleanTrigger.
 */
/**
 * Action fields that hold text. phraseId is a field of old exports (one phrase per action) that
 * the data migration still turns into the phrases list, so it must survive.
 */
const actionTextFields = [
    'phraseId',
    'actionId',
    'featureKey',
    'overlayId',
    'name',
    'displayText',
    'storageDuration',
    'variableName',
    'storeLiteralDefinition',
    'overrideTimerColor',
    'timerBackgroundColor',
    'timerIconDef',
    'variableStorageType',
    'endingSoonColor',
    'endingSoonBackgroundColor',
    'endingSoonTextOverlayId',
    'endingSoonText',
    'endingSoonSpeakPhrase',
    'endingClipboardText',
    'endingPlayAudioFileId',
    'endedTextOverlayId',
    'endedText',
    'endedSpeakPhrase',
    'endedClipboardText',
    'endedPlayAudioFileId',
    'endedColor',
    'endedBackgroundColor',
    'audioFileId',
    'textFont',
    'textColor',
    'textBorderColor',
    'textGlowColor',
    'listRegexVarName',
    'autoEnumerateListTimerName',
    'listEnrollmentSkipPhrase',
    'listEnrollmentSkipVarName',
    'listEnrollmentRemovePhrase',
    'listEnrollmentRemoveVarName',
    'listEnrollmentAddPhrase',
    'listEnrollmentAddVarName',
    'listEnumerateBeginPhrase',
    'listEnumerateEndPhrase',
    'listManualEnumeratePhrase',
    'listActionTrackingVarName',
    'listTimerActionId',
    'listBoxName',
    'listEnrollmentDeactivatePhrase',
    'listEnrollmentActivatePhrase',
];
/** Action fields that hold a number. */
const actionNumberFields = [
    'duration',
    'repeatCount',
    'ticks',
    'restartBehavior',
    'speechVolume',
    'speechRate',
    'castTime',
    'endingDuration',
    'endingSoonTextDuration',
    'remainDuration',
    'endedTextDuration',
    'audioVolume',
    'textSize',
    'textSpacing',
    'textWeight',
    'textBorderIntensity',
    'textGlowIntensity',
    'textGlowSize',
    'listTopTimerDuration',
    'listBottomTimerDuration',
];
/**
 * Action fields that hold true or false. restartOnDuplicate is a field of old exports, migrated
 * at load.
 */
const actionBooleanFields = [
    'restartOnDuplicate',
    'showRemainingDuration',
    'showDuration',
    'repeatTimer',
    'onlyStoreUsedValues',
    'loopBackForValue',
    'onlyExecuteInDev',
    'useCustomColor',
    'interruptSpeech',
    'hideTimer',
    'speakNext',
    'onlyUseAaBeneficialFocus',
    'skipBenCastingTimeFocus',
    'flash',
    'storeDuration',
    'ifEndingSoon',
    'endingSoonShowTimer',
    'endingSoonChangeColor',
    'endingSoonDisplayText',
    'endingClipboard',
    'endingPlayAudio',
    'endingSoonSpeak',
    'endingSoonInterruptSpeech',
    'remainAfterEnded',
    'notifyWhenEnded',
    'remainUnlessEndedEarly',
    'endedDisplayText',
    'endedSpeak',
    'endedInterruptSpeech',
    'endedClipboard',
    'endedPlayAudio',
    'endedChangeColor',
    'textUseCustomFont',
    'textUseCustomSize',
    'textUseCustomWeight',
    'textUseCustomColor',
    'textUseCustomBorder',
    'textUseCustomGlow',
    'autoEnumerateList',
    'manualEnumerateList',
    'autoEnumerateSpecifyTime',
    'autoEnumerateUseVariable',
    'enableListEnrollment',
    'listEnrollmentShowTimer',
    'listEnableActionTracking',
    'useBackground',
    'listEnableTopTimer',
    'listTopTimerEnum',
    'listTopTimerClearOnDeactivate',
    'listTopHide',
    'listEnableBottomTimer',
    'listBottomTimerEnum',
    'listBottomTimerClearOnDeactivate',
    'listBottomHide',
];
/** Action fields that hold a list of text. */
const actionTextListFields = [
    'phrases',
    'secondaryPhrases',
    'createListPhrases',
    'listActionTrackingPhrase',
    'listTopTimerPhrase',
    'listBottomTimerPhrase',
];
/** Action fields that hold a list of phrases. */
const actionPhraseListFields = [
    'excludeTargets',
    'endEarlyPhrases',
    'resetCounterPhrases',
];
/** Action fields that hold a list of conditions. */
const actionConditionListFields = [
    'hideConditions',
];
/** Action fields that hold a list of sub-actions. */
const actionSubActionListFields = [
    'endingSoonSubActions',
    'endedSubActions',
];

/** Trigger fields and how each one is cleaned. A key not listed here is dropped. */
const triggerFieldTypes = {
    triggerId: 'text',
    folderId: 'text',
    packageId: 'text',
    name: 'text',
    comments: 'text',
    captureMethod: 'text',
    allakhazamUrl: 'text',
    importIdentifier: 'text',
    sequentialRestartBehavior: 'text',
    externalSource: 'text',
    useRegEx: 'boolean',
    predefined: 'boolean',
    onlyExecuteInDev: 'boolean',
    useCooldown: 'boolean',
    enabled: 'boolean',
    cooldownDuration: 'number',
    importType: 'number',
    capturePhrases: 'phraseList',
    actions: 'actionList',
    conditions: 'conditionList',
    classLevels: 'classLevelList',
    hotkeys: 'hotkeyList',
};










/** Phrase fields and how each one is cleaned. */
const phraseFieldTypes = {
    phraseId: 'text',
    phrase: 'text',
    useRegEx: 'boolean',
    ignoreCase: 'boolean',
    dynamic: 'boolean',
    requirePreviousPhrase: 'boolean',
    duration: 'number',
};










/** Condition fields and how each one is cleaned. */
const conditionFieldTypes = {
    conditionId: 'text',
    conditionType: 'number',
    operatorType: 'number',
    variableName: 'text',
    variableValue: 'text',
};










/** Class level fields and how each one is cleaned. */
const classLevelFieldTypes = {
    class: 'text',
    level: 'number',
};










/** Hotkey fields and how each one is cleaned. */
const hotkeyFieldTypes = {
    hotkeyId: 'text',
    name: 'text',
    description: 'text',
    lines: 'textList',
    simpleCommand: 'boolean',
    quickAction: 'boolean',
};










/** Sub-action fields and how each one is cleaned. */
const subActionFieldTypes = {
    actionId: 'text',
    variableValues: 'variableAssignmentList',
};










/** Variable assignment fields and how each one is cleaned. */
const variableAssignmentFieldTypes = {
    name: 'text',
    value: 'text',
};










/** Folder fields and how each one is cleaned. Children are cleaned separately. */
const folderFieldTypes = {
    folderId: 'text',
    name: 'text',
};










/** Overlay fields that hold text. */
const overlayTextFields = [
    'overlayId',
    'name',
    'description',
    'overlayType',
    'fontFamily',
    'horizontalAlignment',
    'verticalAlignment',
    'fontColor',
    'backgroundColor',
    'borderColor',
    'timerColor',
    'timerBackgroundColor',
    'displayLabel',
    'textBorderColor',
    'textGlowColor',
    'groupHeaderColor',
];










/** Overlay fields that hold a number. */
const overlayNumberFields = [
    'windowHeight',
    'windowWidth',
    'x',
    'y',
    'fontSize',
    'lineHeight',
    'fontWeight',
    'fontTransparency',
    'backgroundTransparency',
    'borderTransparency',
    'timerSortType',
    'displayId',
    'textBorderIntensity',
    'textGlowIntensity',
    'textGlowSize',
    'groupHeaderSize',
    'groupHeaderWeight',
    'groupMinWidth',
];










/** Overlay fields that hold true or false. */
const overlayBooleanFields = [
    'showTextBorder',
    'showTextGlow',
    'groupByTarget',
    'showTimeRemaining',
    'hideTargetLabel',
    'reverse',
];










/** Text overflow fields and how each one is cleaned. */
const textOverflowFieldTypes = {
    whiteSpace: 'text',
    overflow: 'text',
    textOverflow: 'text',
};










/** Overlay fields and how each one is cleaned, built from the field lists above. */
const overlayFieldTypes = {
    displayBounds: 'rectangle',
    position: 'rectangle',
    textOverflow: 'textOverflow',
};
overlayTextFields.forEach( fieldName => overlayFieldTypes[ fieldName ] = 'text' );
overlayNumberFields.forEach( fieldName => overlayFieldTypes[ fieldName ] = 'number' );
overlayBooleanFields.forEach( fieldName => overlayFieldTypes[ fieldName ] = 'boolean' );
/** Action fields and how each one is cleaned, built from the field lists above. */
const actionFieldTypes = {
    staticPosition: 'rectangle',
    actionType: 'number',
};

actionFieldTypes.timerIcon = 'icon';
actionTextFields.forEach( fieldName => actionFieldTypes[ fieldName ] = 'text' );
actionNumberFields.forEach( fieldName => actionFieldTypes[ fieldName ] = 'number' );
actionBooleanFields.forEach( fieldName => actionFieldTypes[ fieldName ] = 'boolean' );
actionTextListFields.forEach( fieldName => actionFieldTypes[ fieldName ] = 'textList' );
actionPhraseListFields.forEach( fieldName => actionFieldTypes[ fieldName ] = 'phraseList' );
actionConditionListFields.forEach( fieldName => actionFieldTypes[ fieldName ] = 'conditionList' );
actionSubActionListFields.forEach( fieldName => actionFieldTypes[ fieldName ] = 'subActionList' );










/**
 * Every field table above, by the model it describes. The drift check in tools compares these
 * with the model classes, so a field added to a model can not be silently stripped from shares.
 */
const shareFieldAllowlists = {
    trigger: triggerFieldTypes,
    action: actionFieldTypes,
    phrase: phraseFieldTypes,
    condition: conditionFieldTypes,
    classLevel: classLevelFieldTypes,
    subAction: subActionFieldTypes,
    variableAssignment: variableAssignmentFieldTypes,
    folder: folderFieldTypes,
    overlay: overlayFieldTypes,
};










/**
 * The words shown for a field in the report when the plain spelling of its name would read badly.
 * Any other field is shown by its name split into words (displayText becomes 'Display text').
 */
const reportFieldLabels = {
    duration: 'Timer duration',
    timerIcon: 'Timer icon',
    timerIconDef: 'Timer icon',
    phrase: 'Capture phrase',
    useRegEx: 'Use regular expression',
    allakhazamUrl: 'Allakhazam URL',
    onlyUseAaBeneficialFocus: 'Only use AA beneficial focus',
    skipBenCastingTimeFocus: 'Skip beneficial casting time focus',
};










/** What each list of objects holds, shown in front of the field of an entry ('Action: Name'). */
const reportEntryLabels = {
    capturePhrases: 'Capture phrase',
    actions: 'Action',
    conditions: 'Condition',
    classLevels: 'Class level',
    hotkeys: 'Hotkey',
    hideConditions: 'Hide condition',
    endingSoonSubActions: 'Ending soon sub-action',
    endedSubActions: 'Ended sub-action',
    excludeTargets: 'Exclude target',
    endEarlyPhrases: 'End early phrase',
    resetCounterPhrases: 'Counter reset phrase',
    variableValues: 'Variable value',
};










/**
 * Returns a field name as words for the report: 'endingSoonText' becomes 'Ending soon text'.
 *
 * @returns {string} The words.
 *
 * @param {string} fieldName The field name in camel case.
 */
function describeFieldName( fieldName ) {
    if ( hasOwnKey( reportFieldLabels, fieldName ) ) {
        return reportFieldLabels[ fieldName ];
    }

    // Many fields name a variable with 'VarName', which reads better in full.
    const words = fieldName.replace( /([a-z0-9])([A-Z])/g, '$1 $2' ).toLowerCase().replace( /\bvar name$/, 'variable name' );

    return words.charAt( 0 ).toUpperCase() + words.slice( 1 );
}










/**
 * Returns the label the report shows for the field that is being cleaned. When the field is
 * inside a list, the label starts with the kind of entry ('Action: Timer duration').
 *
 * @returns {string} The label.
 *
 * @param {{ currentField?: string, scope?: string[] }} tally The tally of the trigger being
 * cleaned.
 */
function describeCurrentField( tally ) {
    const scope = tally.scope ?? [];
    const fieldName = tally.currentField ?? '';

    // The text of a capture phrase is the capture phrase itself, so the label is not doubled.
    if ( scope.length > 0 && fieldName === 'phrase' ) {
        return scope.join( ': ' );
    }

    return scope.concat( [ describeFieldName( fieldName ) ] ).join( ': ' );
}










/**
 * Counts a change that was made to the data. A change that matters to the user is also kept, with
 * the field it was made to and why, so the install can report it.
 *
 * @param {RepairTally} tally Counts each change made, and keeps the ones to report.
 * @param {string} reason Why the change was made, as a short sentence. Leave it out for a change
 * that keeps the meaning of the data, which is not reported.
 * @param {string} [code] A name for the kind of change, for the places that need to find it again.
 */
function recordRepair( tally, reason, code ) {
    tally.repairCount++;

    if ( reason === undefined || !Array.isArray( tally.reports ) ) {
        return;
    }

    const field = describeCurrentField( tally );

    // A list of fifty actions with the same flaw is one finding, not fifty.
    if ( !tally.reports.some( report => report.field === field && report.reason === reason ) ) {
        tally.reports.push( { field: field, reason: reason, code: code } );
    }
}










/**
 * Returns the whole number with a comma between each three digits, so a limit reads well.
 *
 * @returns {string} The number as text.
 *
 * @param {number} value The number.
 */
function formatLimit( value ) {
    return String( value ).replace( /\B(?=(\d{3})+(?!\d))/g, ',' );
}










/**
 * Returns true when the value is a plain object (not null, not a list).
 *
 * @param {any} value The value to test.
 */
function isPlainObject( value ) {
    return typeof value === 'object' && value !== null && !Array.isArray( value );
}










/**
 * Returns true when the object has the key as its own property, so inherited names
 * such as constructor never count as a known field.
 *
 * @param {object} owner The object to look in.
 * @param {string} key The key to look for.
 */
function hasOwnKey( owner, key ) {
    return Object.prototype.hasOwnProperty.call( owner, key );
}










/**
 * Returns true when the value is neither null nor undefined.
 *
 * @param {any} value The value to test.
 */
function isPresent( value ) {
    return value !== null && value !== undefined;
}










/**
 * Cleans a text value. Numbers and booleans become text, long text is cut, the rest is dropped.
 *
 * @param {any} value The value to clean.
 * @param {RepairTally} tally Counts each change made.
 * @param {{ maxTextLength: number, maxIconLength: number }} limits The size caps to apply.
 */
function cleanText( value, tally, limits ) {
    if ( typeof value === 'string' && value.length <= limits.maxTextLength ) {
        return value;
    }

    if ( typeof value === 'string' ) {
        recordRepair( tally, `The text was longer than ${formatLimit( limits.maxTextLength )} characters and was cut.` );
        return value.slice( 0, limits.maxTextLength );
    }

    // A number written where text belongs keeps its meaning as text, so it is not reported.
    if ( ( typeof value === 'number' && Number.isFinite( value ) ) || typeof value === 'boolean' ) {
        recordRepair( tally );
        return String( value );
    }

    recordRepair( tally, 'The value was not text and was removed.' );

    return dropField;
}










/**
 * Cleans an icon value. An icon is kept whole or dropped, never cut, because a cut data URL
 * still looks like an image but installs as a broken one.
 *
 * @param {any} value The value to clean.
 * @param {RepairTally} tally Counts each change made.
 * @param {{ maxTextLength: number, maxIconLength: number }} limits The size caps to apply.
 */
function cleanIcon( value, tally, limits ) {
    if ( typeof value === 'string' && value.length <= limits.maxIconLength ) {
        return value;
    }

    recordRepair( tally, typeof value === 'string' ? 'The icon was too large to share and was removed.' : 'The icon was not valid and was removed.' );

    return dropField;
}










/**
 * Returns true when the text can not be an id, because ids are used as keys of plain objects and
 * a name that plain objects already have (constructor, toString, __proto__) would read an
 * inherited member instead of a missing entry. 'prototype' is not inherited but stays blocked,
 * as it always was, because it is a trap for code that copies objects.
 *
 * @param {any} value The value to test.
 */
function isForbiddenId( value ) {
    return typeof value === 'string' && ( value in Object.prototype || value === 'prototype' );
}










/**
 * Cleans a number value. Text that holds a number becomes a number, anything else is dropped.
 *
 * @param {any} value The value to clean.
 * @param {RepairTally} tally Counts each change made.
 */
function cleanNumber( value, tally ) {
    if ( typeof value === 'number' && Number.isFinite( value ) ) {
        return value;
    }

    // A number written as text keeps its meaning as a number, so it is not reported.
    if ( typeof value === 'string' && value.trim() !== '' && Number.isFinite( Number( value ) ) ) {
        recordRepair( tally );
        return Number( value );
    }

    recordRepair( tally, 'The value was not a number and was removed.' );

    return dropField;
}










/**
 * Cleans a true or false value. The words true and false become true and false. The numbers 1 and
 * 0, as older versions wrote them, also become true and false. Anything else is dropped.
 *
 * @param {any} value The value to clean.
 * @param {RepairTally} tally Counts each change made.
 */
function cleanBoolean( value, tally ) {
    if ( typeof value === 'boolean' ) {
        return value;
    }

    // Written as 1 or 0 or as a word, the meaning is the same, so it is not reported.
    const writtenValue = String( value ).trim().toLowerCase();

    if ( ( typeof value === 'string' || typeof value === 'number' ) && [ 'true', 'false', '1', '0' ].includes( writtenValue ) ) {
        recordRepair( tally );
        return writtenValue === 'true' || writtenValue === '1';
    }

    recordRepair( tally, 'The value was not true or false and was removed.' );

    return dropField;
}










/**
 * Cleans a screen rectangle, keeping only its four numbers.
 *
 * @param {any} value The value to clean.
 * @param {RepairTally} tally Counts each change made.
 */
function cleanRectangle( value, tally ) {
    const rectangleKeys = [ 'x', 'y', 'width', 'height' ];

    if ( !isPlainObject( value ) ) {
        recordRepair( tally, 'The position was not valid and was removed.' );
        return dropField;
    }

    const rectangle = {};

    Object.keys( value ).forEach( key => {
        if ( rectangleKeys.includes( key ) && typeof value[ key ] === 'number' && Number.isFinite( value[ key ] ) ) {
            rectangle[ key ] = value[ key ];
        } else if ( rectangleKeys.includes( key ) ) {
            recordRepair( tally, `The position value "${key}" was not a number and was removed.` );
        } else {
            recordRepair( tally );
        }
    } );

    return rectangle;
}










/**
 * Cleans a list of text. Entries that are not text are converted or removed.
 *
 * @param {any} value The value to clean.
 * @param {RepairTally} tally Counts each change made.
 * @param {{ maxTextLength: number, maxIconLength: number }} limits The size caps to apply.
 */
function cleanTextList( value, tally, limits ) {
    if ( !Array.isArray( value ) ) {
        recordRepair( tally, 'The list was not valid and was cleared.' );
        return [];
    }

    const cleanedList = [];

    if ( value.length > maxListEntries ) {
        recordRepair( tally, `The list had more than ${formatLimit( maxListEntries )} entries, so the rest were removed.` );
    }

    value.slice( 0, maxListEntries ).forEach( entry => {
        const cleanedEntry = cleanText( entry, tally, limits );
        if ( cleanedEntry !== dropField ) {
            cleanedList.push( cleanedEntry );
        }
    } );

    return cleanedList;
}










/**
 * Cleans a list of objects with the given cleaner. Entries the cleaner drops are removed.
 *
 * @param {any} value The value to clean.
 * @param {( entry: any, tally: RepairTally, limits: { maxTextLength: number,
 * maxIconLength: number } ) => object | null} cleanEntry Cleans one entry, returns null to drop it.
 * @param {RepairTally} tally Counts each change made.
 * @param {{ maxTextLength: number, maxIconLength: number }} limits The size caps to apply.
 * @param {number} [maxEntries] The most entries that are kept.
 * @param {string} [removedEntryReason] Why an entry the cleaner drops is reported as removed.
 */
function cleanObjectList( value, cleanEntry, tally, limits, maxEntries = maxListEntries, removedEntryReason = 'An entry was not valid and was removed.' ) {
    if ( !Array.isArray( value ) ) {
        recordRepair( tally, 'The list was not valid and was cleared.' );
        return [];
    }

    const cleanedList = [];
    const listField = tally.currentField;

    if ( value.length > maxEntries ) {
        recordRepair( tally, `The list had more than ${formatLimit( maxEntries )} entries, so the rest were removed.` );
    }

    value.slice( 0, maxEntries ).forEach( entry => {
        // The fields of an entry are named after the kind of entry they are in, such as 'Action'.
        const hasEntryLabel = Array.isArray( tally.scope ) && hasOwnKey( reportEntryLabels, listField );

        if ( hasEntryLabel ) {
            tally.scope.push( reportEntryLabels[ listField ] );
        }

        let cleanedEntry = null;

        try {
            cleanedEntry = cleanEntry( entry, tally, limits );
        } finally {
            if ( hasEntryLabel ) {
                tally.scope.pop();
            }
            tally.currentField = listField;
        }

        if ( cleanedEntry === null ) {
            // A trigger left with no capture phrase at all is not reported for it. The code on this
            // report lets Nag find it later and remove it again.
            recordRepair( tally, removedEntryReason, listField === 'capturePhrases' ? emptyCapturePhraseCode : undefined );
        } else {
            cleanedList.push( cleanedEntry );
        }
    } );

    return cleanedList;
}










/**
 * Cleans one field value according to its type name.
 *
 * @param {string} fieldType The type name from one of the field tables.
 * @param {any} value The value to clean.
 * @param {RepairTally} tally Counts each change made.
 * @param {{ maxTextLength: number, maxIconLength: number }} limits The size caps to apply.
 */
function cleanFieldValue( fieldType, value, tally, limits ) {
    if ( fieldType === 'text' ) {
        return cleanText( value, tally, limits );
    }
    if ( fieldType === 'icon' ) {
        return cleanIcon( value, tally, limits );
    }
    if ( fieldType === 'number' ) {
        return cleanNumber( value, tally );
    }
    if ( fieldType === 'boolean' ) {
        return cleanBoolean( value, tally );
    }
    if ( fieldType === 'rectangle' ) {
        return cleanRectangle( value, tally );
    }
    if ( fieldType === 'textOverflow' ) {
        return cleanKnownFields( value, textOverflowFieldTypes, tally, limits ) ?? dropField;
    }
    if ( fieldType === 'textList' ) {
        return cleanTextList( value, tally, limits );
    }
    if ( fieldType === 'phraseList' ) {
        return cleanObjectList( value, cleanPhrase, tally, limits, maxListEntries, 'The phrase had no text and was removed.' );
    }
    if ( fieldType === 'actionList' ) {
        return cleanObjectList( value, cleanAction, tally, limits, maxActionsPerTrigger, 'The action had an unknown type and was removed.' );
    }
    if ( fieldType === 'conditionList' ) {
        return cleanObjectList( value, cleanCondition, tally, limits );
    }
    if ( fieldType === 'classLevelList' ) {
        return cleanObjectList( value, cleanClassLevel, tally, limits );
    }
    if ( fieldType === 'hotkeyList' ) {
        return cleanObjectList( value, cleanHotkey, tally, limits );
    }
    if ( fieldType === 'subActionList' ) {
        return cleanObjectList( value, cleanSubAction, tally, limits );
    }
    if ( fieldType === 'variableAssignmentList' ) {
        return cleanObjectList( value, cleanVariableAssignment, tally, limits );
    }

    return dropField;
}










/**
 * Rebuilds an object from the known fields of a table, in the order they arrived.
 * Missing and null fields are kept as they are, so older exports come through as written.
 *
 * @returns {object | null} The cleaned object, or null when the input is not an object.
 *
 * @param {any} source The object to clean.
 * @param {Record<string, string>} fieldTypes The known fields and their type names.
 * @param {RepairTally} tally Counts each change made.
 * @param {{ maxTextLength: number, maxIconLength: number }} limits The size caps to apply.
 */
function cleanKnownFields( source, fieldTypes, tally, limits ) {
    if ( !isPlainObject( source ) ) {
        return null;
    }

    const cleaned = {};

    Object.keys( source ).forEach( key => {
        // A field this version does not know is left out without a word. Older versions wrote
        // fields that no longer exist. A newer version may write fields that do not exist yet.
        if ( !hasOwnKey( fieldTypes, key ) ) {
            recordRepair( tally );
            return;
        }

        const value = source[ key ];

        if ( value === null ) {
            cleaned[ key ] = null;
            return;
        }

        if ( value === undefined ) {
            return;
        }

        tally.currentField = key;

        const cleanedValue = cleanFieldValue( fieldTypes[ key ], value, tally, limits );

        // Ids are used as keys of plain objects, so a name like __proto__ is never an id.
        if ( key.endsWith( 'Id' ) && isForbiddenId( cleanedValue ) ) {
            recordRepair( tally, 'The id was not valid and was removed.' );
            return;
        }

        if ( cleanedValue !== dropField ) {
            cleaned[ key ] = cleanedValue;
        }
    } );

    return cleaned;
}










/**
 * Cleans one phrase. A phrase without text is dropped, and one without a usable id gets a new one.
 *
 * @param {any} phrase The phrase to clean.
 * @param {RepairTally} tally Counts each change made.
 * @param {{ maxTextLength: number, maxIconLength: number }} limits The size caps to apply.
 */
function cleanPhrase( phrase, tally, limits ) {
    const cleaned = cleanKnownFields( phrase, phraseFieldTypes, tally, limits );

    if ( cleaned === null || typeof cleaned.phrase !== 'string' ) {
        return null;
    }

    // The log watcher caches each phrase's compiled pattern by phraseId, so two phrases that
    // share a missing or rejected id would both match with the first one's pattern.
    if ( typeof cleaned.phraseId !== 'string' || cleaned.phraseId === '' ) {
        cleaned.phraseId = nagId();
        recordRepair( tally );
    }

    return cleaned;
}










/**
 * Cleans one condition.
 *
 * @param {any} condition The condition to clean.
 * @param {RepairTally} tally Counts each change made.
 * @param {{ maxTextLength: number, maxIconLength: number }} limits The size caps to apply.
 */
function cleanCondition( condition, tally, limits ) {
    return cleanKnownFields( condition, conditionFieldTypes, tally, limits );
}










/**
 * Cleans one class level.
 *
 * @param {any} classLevel The class level to clean.
 * @param {RepairTally} tally Counts each change made.
 * @param {{ maxTextLength: number, maxIconLength: number }} limits The size caps to apply.
 */
function cleanClassLevel( classLevel, tally, limits ) {
    return cleanKnownFields( classLevel, classLevelFieldTypes, tally, limits );
}










/**
 * Cleans one hotkey.
 *
 * @param {any} hotkey The hotkey to clean.
 * @param {RepairTally} tally Counts each change made.
 * @param {{ maxTextLength: number, maxIconLength: number }} limits The size caps to apply.
 */
function cleanHotkey( hotkey, tally, limits ) {
    return cleanKnownFields( hotkey, hotkeyFieldTypes, tally, limits );
}










/**
 * Cleans one sub-action.
 *
 * @param {any} subAction The sub-action to clean.
 * @param {RepairTally} tally Counts each change made.
 * @param {{ maxTextLength: number, maxIconLength: number }} limits The size caps to apply.
 */
function cleanSubAction( subAction, tally, limits ) {
    return cleanKnownFields( subAction, subActionFieldTypes, tally, limits );
}










/**
 * Cleans one variable assignment.
 *
 * @param {any} assignment The variable assignment to clean.
 * @param {RepairTally} tally Counts each change made.
 * @param {{ maxTextLength: number, maxIconLength: number }} limits The size caps to apply.
 */
function cleanVariableAssignment( assignment, tally, limits ) {
    return cleanKnownFields( assignment, variableAssignmentFieldTypes, tally, limits );
}










/**
 * Cleans one action. An action without a known action type is dropped, because the
 * watcher can not run it. The Push Recap action (type 16, in 0.2.30 and 0.2.31) is first turned
 * into the Features action with the push-recap feature. It is then not dropped as an unknown type.
 *
 * @param {any} action The action to clean.
 * @param {RepairTally} tally Counts each change made.
 * @param {{ maxTextLength: number, maxIconLength: number }} limits The size caps to apply.
 */
function cleanAction( action, tally, limits ) {
    const cleaned = cleanKnownFields( action, actionFieldTypes, tally, limits );

    if ( cleaned !== null && cleaned.actionType === legacyPushRecapActionType ) {
        cleaned.actionType = ActionTypes.Features;
        cleaned.featureKey = pushRecapFeatureKey;
        tally.repairCount++;
    } else if ( cleaned !== null && cleaned.actionType !== ActionTypes.Features ) {
        if ( cleaned.featureKey !== undefined ) {
            delete cleaned.featureKey;
            tally.repairCount++;
        }
    } else if ( cleaned !== null ) {
        // The key is read from the source: the field cleaner turns numbers into text and keeps
        // null.
        const sourceKey = action.featureKey;
        const isWellFormedKey = typeof sourceKey === 'string' && featureKeyPattern.test( sourceKey );

        if ( sourceKey !== undefined && sourceKey !== '' && !isWellFormedKey ) {
            cleaned.featureKey = unusableFeatureKey;
            tally.repairCount++;
        }
    }

    if ( cleaned === null || !Number.isInteger( cleaned.actionType ) || cleaned.actionType < 0 || cleaned.actionType > highestActionType ) {
        return null;
    }

    return cleaned;
}










/**
 * Cleans one trigger. A trigger with no id or no name is dropped, because it would replace
 * another trigger or could not be told apart in a list. A trigger with no capture phrase is
 * kept: it never fires, which is what authors want from a divider in their list.
 *
 * @returns {object | null} The cleaned trigger, or null when it can not be used. The reason is
 * then in tally.skipReason.
 *
 * @param {any} trigger The trigger to clean.
 * @param {RepairTally} tally Counts each change made, and keeps the ones to report.
 * @param {{ maxTextLength: number, maxIconLength: number }} limits The size caps to apply.
 */
function cleanTrigger( trigger, tally, limits ) {
    const cleaned = cleanKnownFields( trigger, triggerFieldTypes, tally, limits );

    if ( cleaned === null ) {
        tally.skipReason = 'It is not a trigger.';
        return null;
    }

    const hasId = typeof cleaned.triggerId === 'string' && cleaned.triggerId.trim() !== '';
    const hasName = typeof cleaned.name === 'string' && cleaned.name.trim() !== '';

    if ( !hasName ) {
        tally.skipReason = 'It has no name.';
        return null;
    }

    if ( !hasId ) {
        tally.skipReason = 'It has no id.';
        return null;
    }

    // The install code loops over these two lists, so they must exist.
    cleaned.capturePhrases = cleaned.capturePhrases ?? [];
    cleaned.actions = cleaned.actions ?? [];

    // An empty phrase would match every log line.
    const usablePhrases = cleaned.capturePhrases.filter( capturePhrase => capturePhrase.phrase.trim() !== '' );

    if ( usablePhrases.length < cleaned.capturePhrases.length ) {
        tally.currentField = 'capturePhrases';
        recordRepair( tally, 'The phrase had no text and was removed.', emptyCapturePhraseCode );
    }

    cleaned.capturePhrases = usablePhrases;

    // A trigger whose phrases were all empty is the same as a divider with none. The author lost
    // nothing, so the trigger is not reported.
    if ( usablePhrases.length === 0 ) {
        tally.reports = tally.reports.filter( report => report.code !== emptyCapturePhraseCode );
    }

    return cleaned;
}










/**
 * Returns the name to show for a skipped trigger, or 'unnamed' when it has none.
 *
 * @returns {string} The name, cut when it is long.
 *
 * @param {any} trigger The trigger that was skipped.
 */
function describeSkippedTrigger( trigger ) {
    try {
        if ( isPlainObject( trigger ) && typeof trigger.name === 'string' && trigger.name.trim() !== '' ) {
            return limitReportText( trigger.name.trim(), maxReportedNameLength );
        }
    } catch ( error ) {
        return 'unnamed';
    }

    return 'unnamed';
}










/**
 * Returns the folders a trigger is in, as a path such as 'Raid / Stage 2'. The result is an empty
 * text when the trigger is in none of the folders of the share.
 *
 * @returns {string} The folder path, cut when it is long.
 *
 * @param {any} folderId The id of the folder the trigger says it is in.
 * @param {Map<string, string>} folderPathById The path of every folder of the share, by folder id.
 */
function describeFolderPath( folderId, folderPathById ) {
    if ( typeof folderId !== 'string' || !folderPathById.has( folderId ) ) {
        return '';
    }

    return limitReportText( folderPathById.get( folderId ), maxReportedNameLength * 2 );
}










/**
 * Returns the path of every folder of a share, by folder id, so the report can show where a
 * trigger is. Each path names the folders from the top: 'Raid / Stage 2'.
 *
 * @returns {Map<string, string>} The path of each folder, by folder id.
 *
 * @param {{ folderId: string, name: string, children?: any[] }[]} folders The cleaned folders.
 * @param {string} [parentPath] The path of the folder the list is in, empty at the top.
 * @param {Map<string, string>} [folderPathById] The map to fill, a new one when left out.
 */
function buildFolderPaths( folders, parentPath = '', folderPathById = new Map() ) {
    folders.forEach( folder => {
        const folderPath = parentPath === '' ? folder.name : `${parentPath} / ${folder.name}`;

        folderPathById.set( folder.folderId, folderPath );
        buildFolderPaths( folder.children ?? [], folderPath, folderPathById );
    } );

    return folderPathById;
}










/**
 * Adds an item to the report of cleaning a list of triggers. When the report is full, it only
 * counts the item. A share of thousands of flawed triggers then cannot make the report grow
 * without a limit.
 *
 * @param {{ items: object[], omittedItemCount: number }} result The result being built.
 * @param {object} item The report item.
 */
function addReportItem( result, item ) {
    if ( result.items.length < maxReportItems ) {
        result.items.push( item );
    } else {
        result.omittedItemCount++;
    }
}










/**
 * Cleans a list of shared triggers.
 *
 * @returns {{ triggers: object[], correctedCount: number, skippedCount: number, items: object[],
 * omittedItemCount: number }} The usable triggers. Then the number of them that had a change worth
 * reporting, and the number that were skipped. Then one report item for each skipped trigger and
 * each reported change. The list holds the first maxReportItems items, and omittedItemCount
 * counts the rest.
 *
 * @param {any} triggers The shared triggers.
 * @param {{ maxTextLength: number, maxIconLength: number }} [limits] The size caps to apply, the
 * server caps when left out.
 * @param {Map<string, string>} [folderPathById] The path of each folder of the share, so each item
 * can say where its trigger is.
 */
function normalizeSharedTriggers( triggers, limits = serverShareLimits, folderPathById = new Map() ) {
    const result = { triggers: [], correctedCount: 0, skippedCount: 0, items: [], omittedItemCount: 0 };

    if ( !Array.isArray( triggers ) ) {
        return result;
    }

    // Reading a hostile list can throw (a getter or a proxy), and the install must go on.
    try {
        // Triggers past the limit are never looked at, only counted as skipped.
        if ( triggers.length > maxSharedTriggers ) {
            const extraCount = triggers.length - maxSharedTriggers;

            result.skippedCount += extraCount;
            addReportItem( result, {
                kind: 'skipped',
                triggerName: `${extraCount} more triggers`,
                folderPath: '',
                reason: `A share can hold at most ${formatLimit( maxSharedTriggers )} triggers.`,
            } );
        }

        triggers.slice( 0, maxSharedTriggers ).forEach( trigger => {
            const tally = { repairCount: 0, reports: [], scope: [], currentField: '', skipReason: '' };
            let cleaned = null;

            try {
                cleaned = cleanTrigger( trigger, tally, limits );
            } catch ( error ) {
                tally.skipReason = 'It could not be read.';
                cleaned = null;
            }

            if ( cleaned === null ) {
                result.skippedCount++;

                let rawFolderId = null;

                try {
                    rawFolderId = isPlainObject( trigger ) ? trigger.folderId : null;
                } catch ( error ) {
                    rawFolderId = null;
                }

                addReportItem( result, {
                    kind: 'skipped',
                    triggerName: describeSkippedTrigger( trigger ),
                    folderPath: describeFolderPath( rawFolderId, folderPathById ),
                    reason: tally.skipReason,
                } );
            } else {
                result.triggers.push( cleaned );

                if ( tally.reports.length > 0 ) {
                    result.correctedCount++;
                }

                tally.reports.forEach( report => addReportItem( result, {
                    kind: 'corrected',
                    triggerId: cleaned.triggerId,
                    triggerName: limitReportText( cleaned.name.trim(), maxReportedNameLength ),
                    folderPath: describeFolderPath( cleaned.folderId, folderPathById ),
                    field: report.field,
                    reason: report.reason,
                } ) );
            }
        } );
    } catch ( error ) {
        result.skippedCount++;
    }

    return result;
}










/**
 * Cleans a list of shared folders and their children. Folders without an id or a
 * name are dropped, and folders nested deeper than the limit are cut off.
 *
 * @param {any} folders The shared folders.
 * @param {{ maxTextLength: number, maxIconLength: number }} [limits] The size caps to apply, the
 * server caps when left out.
 * @param {number} [depth] The level of the list, 1 for the top level.
 */
function normalizeSharedFolders( folders, limits = serverShareLimits, depth = 1 ) {
    if ( !Array.isArray( folders ) || depth > maxFolderDepth ) {
        return [];
    }

    const cleanedFolders = [];

    // Reading a hostile list can throw (a getter or a proxy), and the install must go on.
    try {
        folders.slice( 0, maxListEntries ).forEach( folder => {
            const cleaned = cleanKnownFields( folder, folderFieldTypes, { repairCount: 0 }, limits );

            const hasId = cleaned !== null && typeof cleaned.folderId === 'string' && cleaned.folderId.trim() !== '';
            const hasName = cleaned !== null && typeof cleaned.name === 'string' && cleaned.name.trim() !== '';

            if ( !hasId || !hasName ) {
                return;
            }

            cleaned.children = normalizeSharedFolders( folder.children, limits, depth + 1 );
            cleanedFolders.push( cleaned );
        } );
    } catch ( error ) {
        return cleanedFolders;
    }

    return cleanedFolders;
}










/**
 * Cleans one overlay. An overlay without a usable id is dropped, because triggers use the id.
 *
 * @param {any} overlay The overlay to clean.
 * @param {RepairTally} tally Counts each change made.
 * @param {{ maxTextLength: number, maxIconLength: number }} limits The size caps to apply.
 */
function cleanOverlay( overlay, tally, limits ) {
    const cleaned = cleanKnownFields( overlay, overlayFieldTypes, tally, limits );

    if ( cleaned === null || typeof cleaned.overlayId !== 'string' || cleaned.overlayId.trim() === '' ) {
        return null;
    }

    return cleaned;
}










/**
 * Cleans a list of shared overlays.
 *
 * @param {any} overlays The shared overlays.
 * @param {{ maxTextLength: number, maxIconLength: number }} [limits] The size caps to apply, the
 * server caps when left out.
 */
function normalizeSharedOverlays( overlays, limits = serverShareLimits ) {
    try {
        return cleanObjectList( overlays, cleanOverlay, { repairCount: 0 }, limits, maxSharedOverlays );
    } catch ( error ) {
        return [];
    }
}










/**
 * Cleans the size of the display a share was made on. A size without a positive width and height is
 * dropped, because the overlay placement divides by it.
 *
 * @returns {{ width: number, height: number } | undefined} The size, or undefined when unusable.
 *
 * @param {any} displaySize The shared display size.
 */
function normalizeSharedDisplaySize( displaySize ) {
    const cleaned = cleanKnownFields( displaySize, { width: 'number', height: 'number' }, { repairCount: 0 }, serverShareLimits );

    if ( cleaned === null || !( cleaned.width > 0 ) || !( cleaned.height > 0 ) ) {
        return undefined;
    }

    return { width: cleaned.width, height: cleaned.height };
}










/**
 * Cleans an overlay id. Anything that is not a usable id becomes undefined.
 *
 * @returns {string | undefined} The id, or undefined when unusable.
 *
 * @param {any} overlayId The shared overlay id.
 * @param {{ maxTextLength: number, maxIconLength: number }} [limits] The size caps to apply, the
 * server caps when left out.
 */
function normalizeSharedOverlayId( overlayId, limits = serverShareLimits ) {
    const cleaned = cleanText( overlayId, { repairCount: 0 }, limits );

    if ( typeof cleaned !== 'string' || cleaned.trim() === '' || isForbiddenId( cleaned ) ) {
        return undefined;
    }

    return cleaned;
}










/**
 * Cleans the overlay part of a share: the packaged overlays, the display size and the default
 * overlay ids. Missing values stay missing, as older packages leave some of them out.
 *
 * @param {any} packageOverlays The shared overlays.
 * @param {any} defaultOverlayIds The shared default overlay ids.
 * @param {any} primaryDisplaySize The shared display size.
 * @param {{ maxTextLength: number, maxIconLength: number }} [limits] The size caps to apply, the
 * server caps when left out.
 */
function normalizeSharedOverlayInput( packageOverlays, defaultOverlayIds, primaryDisplaySize, limits = serverShareLimits ) {
    const cleanedIds = {};

    [ 'detrimentalOverlayId', 'beneficialOverlayId', 'textOverlayId' ].forEach( idName => {
        cleanedIds[ idName ] = isPlainObject( defaultOverlayIds )
            ? normalizeSharedOverlayId( defaultOverlayIds[ idName ], limits )
            : undefined;
    } );

    return {
        packageOverlays: isPresent( packageOverlays ) ? normalizeSharedOverlays( packageOverlays, limits ) : packageOverlays,
        defaultOverlayIds: cleanedIds,
        primaryDisplaySize: isPresent( primaryDisplaySize ) ? normalizeSharedDisplaySize( primaryDisplaySize ) : undefined,
    };
}










/**
 * Returns the result of cleaning a share that can not be installed.
 *
 * @returns {object} The result, in the shape normalizeSharedModel returns.
 *
 * @param {string} failureReason Why the share can not be used.
 * @param {number} receivedCount How many triggers the share held.
 * @param {number} skippedCount How many triggers were skipped.
 * @param {object[]} items The report items.
 */
function describeUnusableShare( failureReason, receivedCount, skippedCount, items ) {
    return {
        isUsable: false,
        failureReason: failureReason,
        receivedCount: receivedCount,
        installedCount: 0,
        correctedCount: 0,
        skippedCount: skippedCount,
        items: items,
        omittedItemCount: 0,
    };
}










/**
 * Cleans the triggers, folders and overlays of a share or package model in place, so the install
 * code only ever sees known fields of the right type.
 *
 * @returns {{ isUsable: boolean, failureReason: string, receivedCount: number,
 * installedCount: number, correctedCount: number, skippedCount: number, items: object[],
 * omittedItemCount: number }} isUsable is false, and nothing should be installed, when the model
 * is not an object. It is also false when the model had triggers and none of them survived.
 * failureReason gives the cause ('notAnObject', 'noUsableTriggers' or 'unreadable'). The other
 * values give the number of triggers the share held and the number left to install. They also
 * give the number with a change worth reporting and the number skipped. The report items say
 * which ones and why.
 *
 * @param {{ triggers?: any, folders?: any }} model The package or quick share model.
 * @param {{ maxTextLength: number, maxIconLength: number }} [limits] The size caps to apply. Server
 * shares use the default, a shared file passes fileShareLimits.
 */
function normalizeSharedModel( model, limits = serverShareLimits ) {
    if ( !isPlainObject( model ) ) {
        return describeUnusableShare( 'notAnObject', 0, 0, [] );
    }

    // The model's own properties can be getters that throw, so the reads are guarded too.
    try {
        // A share with folders or overlays only is fine, but one that had triggers and lost
        // every one of them is damaged.
        const receivedCount = Array.isArray( model.triggers ) ? model.triggers.length : 0;
        const hadTriggers = receivedCount > 0;

        // The folders come first, so the report can say which folders a trigger is in.
        model.folders = normalizeSharedFolders( model.folders, limits );

        const triggerResult = normalizeSharedTriggers( model.triggers, limits, buildFolderPaths( model.folders ) );

        model.triggers = triggerResult.triggers;

        if ( isPresent( model.overlays ) ) {
            model.overlays = normalizeSharedOverlays( model.overlays, limits );
        }

        const overlayInput = normalizeSharedOverlayInput( model.packageOverlays, model, model.primaryDisplaySize, limits );

        model.packageOverlays = overlayInput.packageOverlays;
        model.primaryDisplaySize = overlayInput.primaryDisplaySize;
        model.detrimentalOverlayId = overlayInput.defaultOverlayIds.detrimentalOverlayId;
        model.beneficialOverlayId = overlayInput.defaultOverlayIds.beneficialOverlayId;
        model.textOverlayId = overlayInput.defaultOverlayIds.textOverlayId;

        const hasNoUsableTriggers = hadTriggers && triggerResult.triggers.length === 0;

        return {
            isUsable: !hasNoUsableTriggers,
            failureReason: hasNoUsableTriggers ? 'noUsableTriggers' : '',
            receivedCount: receivedCount,
            installedCount: triggerResult.triggers.length,
            correctedCount: triggerResult.correctedCount,
            skippedCount: triggerResult.skippedCount,
            items: triggerResult.items,
            omittedItemCount: triggerResult.omittedItemCount,
        };
    } catch ( error ) {
        model.triggers = [];
        model.folders = [];

        return describeUnusableShare( 'unreadable', 1, 1, [ { kind: 'skipped', triggerName: 'The share', folderPath: '', reason: 'It could not be read.' } ] );
    }
}










module.exports = {
    serverShareLimits,
    fileShareLimits,
    shareFieldAllowlists,
    normalizeSharedTriggers,
    normalizeSharedFolders,
    normalizeSharedOverlays,
    normalizeSharedOverlayInput,
    normalizeSharedModel,
};
